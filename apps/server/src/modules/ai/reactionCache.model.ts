import { model, Schema } from "mongoose";

// Outcome keys include a version so vocabulary or prompt changes can invalidate old entries.
const schema = new Schema(
  {
    _id: { type: String, required: true },
    reactions: { type: [String], default: undefined },
    retryAt: { type: Date },
    failures: { type: Number, default: 0 },
  },
  { timestamps: true, versionKey: false },
);

export const ReactionCache = model("ReactionCache", schema);
