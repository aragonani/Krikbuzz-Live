import mongoose from "mongoose";
import { User } from "../modules/users/user.model";
import { Match, ensureDemoMatch } from "../modules/matches/match.model";
import { Ball } from "../modules/balls/ball.model";
import { Chat } from "../modules/chat/chat.model";
import { Prediction } from "../modules/predictions/prediction.model";
import { InningsSummary } from "../modules/ai/inningsSummary.model";
import { PushSubscription } from "../modules/notifications/pushSubscription.model";

export async function connectDatabase(uri: string, dbName?: string) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, dbName });
  await Promise.all(
    [User, Match, Ball, Chat, Prediction, InningsSummary, PushSubscription].map((model) =>
      model.init(),
    ),
  );
  await ensureDemoMatch();
}

export async function disconnectDatabase() {
  await mongoose.disconnect();
}

export function databaseConnected() {
  return mongoose.connection.readyState === 1;
}
