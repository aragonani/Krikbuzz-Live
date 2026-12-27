import { model, Schema } from "mongoose";
import { roles, type PublicUser } from "@krikbuzz/shared";

const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      unique: true,
      maxlength: 254,
    },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roles, default: "fan", required: true },
    chatAttempts: { type: [Date], default: undefined, select: false },
  },
  { timestamps: true },
);

export const User = model("User", userSchema);

export function publicUser(user: InstanceType<typeof User>): PublicUser {
  return { id: user._id.toString(), email: user.email, name: user.name, role: user.role };
}
