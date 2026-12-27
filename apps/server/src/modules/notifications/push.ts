import { Router } from "express";
import { sendNotification, WebPushError, setVapidDetails } from "web-push";
import type { BallMessage } from "@krikbuzz/shared";
import { z } from "zod";
import { requireUser } from "../../middleware/auth";
import { logger } from "../../lib/logger";
import { Match } from "../matches/match.model";
import { deliveries } from "../matches/simulator";
import { PushSubscription } from "./pushSubscription.model";

// Browser-provided endpoints become outbound requests. Restrict them to push services.
const endpoint = z
  .string()
  .max(2048)
  .refine((value) => {
    const url = URL.canParse(value) && new URL(value);
    return (
      url &&
      url.href === value &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      /^(?:fcm\.googleapis\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
        url.hostname,
      )
    );
  });
const subscription = z.object({
  endpoint,
  keys: z.object({
    p256dh: z.string().regex(/^[\w-]{87}$/),
    auth: z.string().regex(/^[\w-]{22}$/),
  }),
});

export function pushRouter(secret: string, publicKey?: string) {
  const router = Router();
  router.get("/push-key", (_req, res) => res.json({ publicKey: publicKey ?? null }));
  router.post("/:id/subscriptions", requireUser(secret, "fan"), async (req, res) => {
    if (!publicKey) return res.status(503).json({ error: "Push unavailable" });
    const parsed = subscription.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid push subscription" });
    const matchId = String(req.params.id);
    if (!(await Match.exists({ _id: matchId })))
      return res.status(404).json({ error: "Match not found" });
    const { endpoint, keys } = parsed.data;
    try {
      await PushSubscription.updateOne(
        { matchId, endpoint, userId: res.locals.user.id },
        { $set: { keys } },
        { upsert: true },
      );
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === 11000)
        return res.status(409).json({ error: "Device already subscribed" });
      throw error;
    }
    return res.sendStatus(204);
  });
  router.delete("/:id/subscriptions", requireUser(secret, "fan"), async (req, res) => {
    const parsed = endpoint.safeParse(req.body?.endpoint);
    if (!parsed.success) return res.status(400).json({ error: "Invalid push endpoint" });
    await PushSubscription.deleteOne({
      matchId: req.params.id,
      userId: res.locals.user.id,
      endpoint: parsed.data,
    });
    return res.sendStatus(204);
  });
  return router;
}

export async function notifyWicket(ball: BallMessage, send = sendNotification) {
  if (!ball.isWicket) return;
  const payload = JSON.stringify({
    title: `Wicket! ${ball.batsman} is out`,
    body: `${ball.bowler} strikes · ${ball.score.battingTeam} ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`,
    tag: `${ball.matchId}-${ball.seq}`,
  });
  const subscriptions = PushSubscription.find({ matchId: ball.matchId })
    .select("+endpoint +keys.auth +keys.p256dh")
    .lean();
  await subscriptions.cursor().eachAsync(
    async (row) => {
      const parsed = subscription.safeParse(row);
      if (!parsed.success) return;
      try {
        await send(parsed.data, payload, { TTL: 60, timeout: 5000 });
      } catch (error) {
        const status = error instanceof WebPushError ? error.statusCode : undefined;
        if (status === 404 || status === 410)
          await PushSubscription.deleteOne({ _id: row._id, updatedAt: row.updatedAt });
        else logger.warn({ status }, "Wicket notification failed");
      }
    },
    { parallel: 8 },
  );
}

export function startPush(subject: string, publicKey: string, privateKey: string) {
  setVapidDetails(subject, publicKey, privateKey);
  function onBall(ball: BallMessage) {
    void notifyWicket(ball).catch(() => logger.warn("Could not process wicket alerts"));
  }
  deliveries.on("ball", onBall);
  return () => deliveries.off("ball", onBall);
}
