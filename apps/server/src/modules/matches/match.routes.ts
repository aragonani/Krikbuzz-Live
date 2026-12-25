import { Router } from "express";
import { requireUser } from "../../middleware/auth";
import { Match } from "./match.model";
import { scoreboard } from "../../cricket/scoring";
import { Ball } from "../balls/ball.model";
import { advanceMatch } from "./simulator";

export function matchRouter(secret: string) {
  const router = Router();
  router.get("/", async (_req, res) => {
    const matches = await Match.find().lean();
    res.json({ matches: matches.map(scoreboard) });
  });

  router.get("/:id/balls", async (req, res) => {
    const { since = "0" } = req.query;
    if (typeof since !== "string" || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
      res.status(400).json({ error: "since must be a non-negative integer" });
      return;
    }
    const match = await Match.findById(req.params.id).select("seq").lean();
    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    const balls = await Ball.find({
      matchId: req.params.id,
      seq: { $gt: Number(since), $lte: match.seq },
    })
      .sort({ seq: 1 })
      .select("-_id -__v -updatedAt")
      .lean();
    res.json({ balls });
  });

  router.post("/:id/simulate", requireUser(secret, "admin"), async (req, res) => {
    const ball = await advanceMatch(String(req.params.id));
    if (!ball) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    res.status(202).json({ ball });
  });
  return router;
}
