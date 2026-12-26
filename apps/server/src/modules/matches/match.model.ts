import { model, Schema } from "mongoose";
import type { InningsCard } from "@krikbuzz/shared";

const cardSchema = new Schema<InningsCard>(
  {
    batters: [
      {
        _id: false,
        name: String,
        runs: Number,
        balls: Number,
        fours: Number,
        sixes: Number,
        out: Boolean,
      },
    ],
    bowlers: [{ _id: false, name: String, legalBalls: Number, wickets: Number, runs: Number }],
    lastBowler: String,
    lastOver: Number,
    striker: Number,
    nonStriker: Number,
    extras: Number,
    partnershipRuns: Number,
    partnershipBalls: Number,
    freeHit: Boolean,
    recent: [String],
  },
  { _id: false },
);

const matchSchema = new Schema(
  {
    _id: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    oversPerInnings: { type: Number, default: 20, min: 1, validate: Number.isSafeInteger },
    cycle: { type: Number, default: 1, min: 1, validate: Number.isSafeInteger },
    seq: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    innings: { type: Number, enum: [1, 2], default: 1 },
    runs: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    wickets: { type: Number, default: 0, min: 0, max: 10, validate: Number.isSafeInteger },
    legalBalls: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
    target: { type: Number, default: null, min: 1 },
    card: cardSchema,
    pendingSettlement: Boolean,
  },
  { timestamps: true, versionKey: false },
);

export const Match = model("Match", matchSchema);

export async function ensureDemoMatch() {
  await Match.updateOne(
    { _id: "demo" },
    {
      $setOnInsert: {
        teamA: "India",
        teamB: "Australia",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true, timestamps: false },
  );
}
