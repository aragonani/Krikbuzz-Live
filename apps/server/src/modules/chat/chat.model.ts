import { model, Schema } from "mongoose";
import { chatTextLimit } from "@krikbuzz/shared";

const chatSchema = new Schema(
  {
    matchId: { type: String, ref: "Match", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, maxlength: 60 },
    text: { type: String, trim: true, required: true, maxlength: chatTextLimit },
  },
  { timestamps: true },
);
chatSchema.index({ matchId: 1, createdAt: -1, _id: -1 });
export const Chat = model("Chat", chatSchema);
