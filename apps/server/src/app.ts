import cors from "cors";
import express from "express";
import { healthRouter } from "./modules/health/health.routes";
import { handleError } from "./middleware/error";
import { authRouter } from "./modules/auth/auth.routes";
import { matchRouter } from "./modules/matches/match.routes";
import { chatRouter } from "./modules/chat/chat.routes";
import { pushRouter } from "./modules/notifications/push";

export function createApp(
  clientOrigin: string,
  secret: string,
  groqKey?: string,
  pushKey?: string,
  writer = true,
  ready: () => boolean = () => true,
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: clientOrigin }));
  app.use(express.json({ limit: "16kb" }));
  app.get("/api/ready", (_req, res) =>
    ready() ? res.json({ status: "ok" }) : res.status(503).json({ status: "unavailable" }),
  );
  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter(secret));
  app.use("/api/matches", matchRouter(secret, groqKey, writer));
  app.use("/api/matches", chatRouter(secret, groqKey));
  app.use("/api/matches", pushRouter(secret, pushKey));
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(handleError);
  return app;
}
