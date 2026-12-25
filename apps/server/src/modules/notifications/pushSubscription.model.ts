import { model, Schema } from "mongoose";

const subscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    matchId: { type: String, ref: "Match", required: true },
    endpoint: { type: String, required: true, select: false },
    keys: {
      p256dh: { type: String, required: true, select: false },
      auth: { type: String, required: true, select: false },
    },
  },
  { timestamps: true },
);
subscriptionSchema.index({ matchId: 1, endpoint: 1 }, { unique: true });
export const PushSubscription = model("PushSubscription", subscriptionSchema);
