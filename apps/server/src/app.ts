import cors from "cors";
import express from "express";
import { healthRouter } from "./modules/health/health.routes";
import { handleError } from "./middleware/error";

export function createApp(clientOrigin: string) {
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: clientOrigin }));
  app.use(express.json({ limit: "16kb" }));
  app.use("/api/health", healthRouter);
  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(handleError);
  return app;
}
