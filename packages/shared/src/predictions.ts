import { z } from "zod";
import type { LiveMatch } from "./cricket";

export const predictionBuckets = ["0-5", "6-10", "11+"] as const;
export const predictionSchema = z.object({
  innings: z.union([z.literal(1), z.literal(2)]),
  over: z.number().int().nonnegative(),
  bucket: z.enum(predictionBuckets),
  cycle: z.number().int().positive().optional(),
});
export type PickInput = z.infer<typeof predictionSchema>;
export type PickTarget = Pick<Required<PickInput>, "cycle" | "innings" | "over">;
export type FanPick = Required<PickInput> & {
  points?: number;
  actualRuns?: number;
  voided?: boolean;
};
export type Leaderboard = {
  matchId: string;
  cycle: number;
  seq: number;
  leaderboard: { userId: string; name: string; points: number; correct: number; played: number }[];
};

// The first wide or no-ball starts an over even when legalBalls is unchanged.
export function nextPrediction(match: LiveMatch): PickTarget | null {
  const { cycle, innings, card, inningsComplete, oversPerInnings } = match;
  if (match.seq === 0) return { cycle, innings: 1, over: 0 };
  if (card.lastOver == null) return null;
  if (inningsComplete || card.lastOver + 1 >= oversPerInnings) {
    return innings === 1
      ? { cycle, innings: 2, over: 0 }
      : { cycle: cycle + 1, innings: 1, over: 0 };
  }
  return { cycle, innings: innings === 1 ? 1 : 2, over: card.lastOver + 1 };
}
