import { predictionBuckets } from "@krikbuzz/shared";
import { model, Schema } from "mongoose";

const predictionSchema = new Schema(
  {
    matchId: { type: String, ref: "Match", required: true },
    cycle: { type: Number, required: true, min: 1, validate: Number.isSafeInteger },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 0, validate: Number.isSafeInteger },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    bucket: { type: String, enum: predictionBuckets, required: true },
    // Missing points means unsettled. Zero is a scored prediction.
    points: { type: Number, enum: [0, 3, 10] },
    actualRuns: { type: Number, min: 0 },
    voided: Boolean,
  },
  { timestamps: true },
);

predictionSchema.index({ matchId: 1, cycle: 1, innings: 1, over: 1, userId: 1 }, { unique: true });
export const Prediction = model("Prediction", predictionSchema);
