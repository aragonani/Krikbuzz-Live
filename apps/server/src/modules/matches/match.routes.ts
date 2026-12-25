import { Router } from "express";
import { requireUser } from "../../middleware/auth";
import { Match } from "./match.model";

export function matchRouter(secret: string) {
  const router = Router();
  router.get("/", async (_req, res) => {
    const matches = await Match.find().select("-simulationRequestedAt").lean();
    res.json({ matches: matches.map(({ _id, ...match }) => ({ id: _id, ...match })) });
  });

  router.post("/:id/simulate", requireUser(secret, "admin"), async (req, res) => {
    const result = await Match.updateOne(
      { _id: req.params.id },
      { $currentDate: { simulationRequestedAt: true } },
    );
    if (!result.matchedCount) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    res.status(202).json({ status: "requested", matchId: req.params.id });
  });
  return router;
}
