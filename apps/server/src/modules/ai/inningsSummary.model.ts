import { model, Schema } from "mongoose";

const summarySchema = new Schema(
  {
    matchId: { type: String, ref: "Match", required: true },
    cycle: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    innings: { type: Number, required: true, enum: [1, 2] },
    summary: { type: String, required: true, trim: true },
    source: { type: String, enum: ["local", "groq"], default: "local" },
    highlights: {
      type: [{ type: String, required: true, trim: true }],
      validate: (items: string[]) => items.length === 3,
    },
  },
  { timestamps: true },
);
summarySchema.index({ matchId: 1, cycle: 1, innings: 1 }, { unique: true });
export const InningsSummary = model("InningsSummary", summarySchema);
