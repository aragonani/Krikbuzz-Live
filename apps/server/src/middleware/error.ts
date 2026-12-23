import type { ErrorRequestHandler } from "express";
import { logger } from "../lib/logger";

export const handleError: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  void _next;
  if (error instanceof SyntaxError && "status" in error && error.status === 400) {
    res.status(400).json({ error: "Invalid JSON" });
    return;
  }
  if (error instanceof Error && "status" in error && error.status === 413) {
    res.status(413).json({ error: "Request body too large" });
    return;
  }
  logger.error(
    { errorType: error instanceof Error ? error.name : "UnknownError" },
    "Request failed",
  );
  res.status(500).json({ error: "Internal server error" });
};
