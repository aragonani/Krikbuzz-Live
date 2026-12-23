import { Router } from "express";
import { healthResponseSchema } from "@krikbuzz/shared";

export const healthRouter = Router();
healthRouter.get("/", (_req, res) => res.json(healthResponseSchema.parse({ status: "ok" })));
