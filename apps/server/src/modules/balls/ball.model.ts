import { model, Schema } from "mongoose";
import type { Score } from "@krikbuzz/shared";

const scoreSchema = new Schema<Score>(
  {
    runs: Number,
    wickets: Number,
    legalBalls: Number,
    overs: String,
    runRate: Number,
    battingTeam: String,
    bowlingTeam: String,
    target: Number,
    runsNeeded: Number,
    ballsLeft: Number,
    requiredRunRate: Number,
    inningsComplete: Boolean,
    result: String,
  },
  { _id: false },
);

const ballSchema = new Schema(
  {
    type: { type: String, enum: ["ball"], required: true },
    score: { type: scoreSchema, required: true },
    matchId: { type: String, ref: "Match", required: true },
    seq: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    cycle: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    ball: { type: Number, required: true, min: 1, max: 6, validate: Number.isSafeInteger },
    batsman: { type: String, required: true },
    bowler: { type: String, required: true },
    runs: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    extras: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    extraType: { type: String, enum: ["wide", "no-ball", "bye", "leg-bye"] },
    isWicket: { type: Boolean, default: false },
    isLegal: { type: Boolean, required: true },
    commentary: String,
    commentarySource: { type: String, enum: ["local", "groq"] },
  },
  { timestamps: true },
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });
ballSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1 });
// Supports the background scan for committed balls that still need AI commentary.
ballSchema.index({ matchId: 1, commentarySource: 1, seq: 1 });
export const Ball = model("Ball", ballSchema);

export function parseSince(value: unknown) {
  if (value === undefined) return 0;
  if (typeof value !== "string" || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))
    return null;
  return Number(value);
}

export function ballHistory(matchId: string, since: number, through: number) {
  return Ball.find({ matchId, seq: { $gt: since, $lte: through } })
    .sort({ seq: 1 })
    .select("-_id -__v -updatedAt")
    .lean();
}
