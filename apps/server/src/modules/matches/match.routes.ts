import { Router } from "express";
import { z } from "zod";
import { answerQuestion } from "../ai/ask";
import { requireUser } from "../../middleware/auth";
import { Match } from "./match.model";
import { scoreboard } from "../../cricket/scoring";
import { ballHistory, parseSince } from "../balls/ball.model";
import { advanceMatch } from "./simulator";
import { predictionRouter } from "../predictions/prediction.routes";

const askSchema = z.object({ question: z.string().trim().min(1).max(300) });

export function matchRouter(secret: string, groqKey?: string) {
  const router = Router();
  router.use(predictionRouter(secret));
  router.get("/", async (_req, res) => {
    const matches = await Match.find().lean();
    res.json({ matches: matches.map(scoreboard) });
  });

  router.get("/:id/balls", async (req, res) => {
    const since = parseSince(req.query.since);
    if (since === null) {
      res.status(400).json({ error: "since must be a non-negative integer" });
      return;
    }
    const match = await Match.findById(req.params.id).select("seq").lean();
    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    const balls = await ballHistory(req.params.id, since, match.seq);
    res.json({ balls });
  });

  router.post("/:id/ask", async (req, res) => {
    const body = askSchema.safeParse(req.body);
    if (!body.success)
      return res.status(400).json({ error: "Enter a question of 1 to 300 characters" });
    const match = await Match.findById(req.params.id).lean();
    if (!match) return res.status(404).json({ error: "Match not found" });
    const answer = await answerQuestion(scoreboard(match), body.data.question, groqKey);
    return res.json({ answer });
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
