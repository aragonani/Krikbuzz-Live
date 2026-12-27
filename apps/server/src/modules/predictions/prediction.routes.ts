import { nextPrediction, predictionSchema } from "@krikbuzz/shared";
import { Router } from "express";
import { scoreboard } from "../../cricket/scoring";
import { requireUser } from "../../middleware/auth";
import { Ball } from "../balls/ball.model";
import { Match } from "../matches/match.model";
import { queueWrite } from "../matches/writeQueue";
import { Prediction } from "./prediction.model";
import { standings } from "./predictions";

export function predictionRouter(secret: string, writer = true) {
  const router = Router();
  const fan = requireUser(secret, "fan");

  router.post("/:id/predictions", fan, async (req, res) => {
    if (!writer)
      return res
        .status(503)
        .json({ error: "Predictions must be submitted to the simulator instance" });
    const parsed = predictionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid innings, over or bucket" });
    const { cycle, innings, over, bucket } = parsed.data;
    const matchId = String(req.params.id);
    return queueWrite(async () => {
      const match = await Match.findById(matchId).lean();
      if (!match) return res.status(404).json({ error: "Match not found" });
      const target = nextPrediction(scoreboard(match));
      if (
        !target ||
        target.innings !== innings ||
        target.over !== over ||
        (cycle !== undefined && target.cycle !== cycle) ||
        // A first delivery can be durable before a failed checkpoint is recovered.
        (await Ball.exists({ matchId, ...target }))
      ) {
        return res.status(409).json({ error: "Only the next unstarted over is open" });
      }
      const prediction = { ...target, bucket };
      try {
        await Prediction.create({ ...prediction, matchId, userId: res.locals.user.id });
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === 11000)
          return res.status(409).json({ error: "You already picked this over" });
        throw error;
      }
      return res.status(201).json({ prediction });
    });
  });

  router.get("/:id/predictions", fan, async (req, res) => {
    const matchId = String(req.params.id);
    const match = await Match.findById(matchId).select("cycle").lean();
    if (!match) return res.status(404).json({ error: "Match not found" });
    const predictions = await Prediction.find({
      matchId,
      userId: res.locals.user.id,
      cycle: { $gte: match.cycle },
    })
      .sort({ cycle: -1, innings: -1, over: -1 })
      .select("cycle innings over bucket points actualRuns voided -_id")
      .lean();
    return res.set("Cache-Control", "private, no-store").json({ predictions });
  });

  router.get("/:id/leaderboard", async (req, res) => {
    const match = await Match.findById(req.params.id).select("cycle seq").lean();
    if (!match) return res.status(404).json({ error: "Match not found" });
    return res.json(await standings(match._id, match.cycle, match.seq));
  });
  return router;
}
