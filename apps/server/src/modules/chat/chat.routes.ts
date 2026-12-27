import { EventEmitter } from "node:events";
import { chatHistoryLimit, chatSchema, type ChatMessage, type PublicUser } from "@krikbuzz/shared";
import { Router } from "express";
import { logger } from "../../lib/logger";
import { requireUser } from "../../middleware/auth";
import { Match } from "../matches/match.model";
import { User } from "../users/user.model";
import { Chat } from "./chat.model";
import { GroqError } from "../ai/groq";
import { obviousAbuse, shouldBlock } from "./moderation";

export const chatEvents = new EventEmitter<{ chat: [ChatMessage] }>();

// Reserve a slot before calling the model. The condition and append are one atomic user update.
export async function reserveChatSlot(userId: string, now = Date.now()) {
  const cutoff = new Date(now - 10000);
  const result = await User.updateOne(
    {
      _id: userId,
      $or: [{ "chatAttempts.4": { $exists: false } }, { "chatAttempts.0": { $lte: cutoff } }],
    },
    { $push: { chatAttempts: { $each: [new Date(now)], $sort: 1, $slice: -5 } } },
    { timestamps: false },
  );
  if (result.matchedCount) return 0;
  const user = await User.findById(userId).select("chatAttempts").lean<{ chatAttempts?: Date[] }>();
  const oldest = user?.chatAttempts?.[0]?.getTime() ?? now;
  return Math.max(1, Math.ceil((oldest + 10000 - now) / 1000));
}

function publicMessage(
  message: Pick<
    InstanceType<typeof Chat>,
    "_id" | "matchId" | "userId" | "name" | "text" | "createdAt"
  >,
): ChatMessage {
  return {
    id: String(message._id),
    matchId: message.matchId,
    userId: String(message.userId),
    name: message.name ?? "Fan",
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

export function chatRouter(secret: string, groqKey?: string) {
  const router = Router();
  router.get("/:id/chat", async (req, res) => {
    const matchId = req.params.id;
    if (!(await Match.exists({ _id: matchId })))
      return res.status(404).json({ error: "Match not found" });
    const messages = await Chat.find({ matchId })
      .sort({ createdAt: -1, _id: -1 })
      .limit(chatHistoryLimit)
      .lean();
    return res.json({
      messages: messages.map(publicMessage),
      moderation: groqKey ? "groq" : "local",
    });
  });

  router.post("/:id/chat", requireUser(secret, "fan"), async (req, res) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success)
      return res.status(400).json({ error: "Enter a message of 1 to 500 characters" });
    const { text } = parsed.data;
    const matchId = String(req.params.id);
    if (!(await Match.exists({ _id: matchId })))
      return res.status(404).json({ error: "Match not found" });
    const user: PublicUser = res.locals.user;
    const retryAfter = await reserveChatSlot(user.id);
    if (retryAfter) {
      return res
        .set("Retry-After", String(retryAfter))
        .status(429)
        .json({ error: "Too many messages", retryAfter });
    }
    try {
      if (await shouldBlock(text, groqKey)) {
        return res.status(422).json({ error: "Please keep the chat respectful" });
      }
    } catch (error) {
      logger.warn(
        {
          reason: error instanceof GroqError ? error.reason : "unknown",
          status: error instanceof GroqError ? error.status : undefined,
        },
        "Chat moderation unavailable",
      );
      return res.status(503).json({ error: "Moderation is temporarily unavailable" });
    }
    const name = obviousAbuse(user.name) ? "Fan" : user.name;
    const message = publicMessage(await Chat.create({ matchId, userId: user.id, name, text }));
    chatEvents.emit("chat", message);
    return res.status(201).json({ message });
  });
  return router;
}
