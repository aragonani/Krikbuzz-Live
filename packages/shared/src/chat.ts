import { z } from "zod";

export const chatTextLimit = 500;
export const chatHistoryLimit = 50;
export const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1)
    .max(chatTextLimit)
    .regex(/[\p{L}\p{N}\p{P}\p{S}]/u),
});

export type ChatMessage = {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  text: string;
  createdAt: string;
};

export type ChatHistory = { messages: ChatMessage[]; moderation: "local" | "groq" };
