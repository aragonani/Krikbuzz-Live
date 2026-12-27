import type { BallMessage, SummaryMessage } from "@krikbuzz/shared";
import { z } from "zod";
import { logger } from "../../lib/logger";
import { deliveries } from "../matches/simulator";
import { groqJson } from "./groq";
import { InningsSummary } from "./inningsSummary.model";

export async function buildSummary(ball: BallMessage, key?: string): Promise<SummaryMessage> {
  const { card, score, matchId, cycle, innings } = ball;
  if (!card || !score.inningsComplete) throw new Error("Expected a completed innings card");
  const best = [...card.batters].sort((a, b) => b.runs - a.runs)[0];
  const bowler = [...card.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const boundaries = card.batters.reduce((sum, b) => sum + b.fours + b.sixes, 0);
  const facts = [
    `${best.name} scored ${best.runs} off ${best.balls} balls.`,
    `${bowler.name} finished with ${bowler.wickets}/${bowler.runs}.`,
    `Boundaries hit — ${boundaries}.`,
    `Extras — ${card.extras}.`,
    `Final run rate — ${score.runRate.toFixed(2)}.`,
  ];
  const total = `${score.runs}/${score.wickets}`;
  const outcome = score.result ?? score.bowlingTeam + " need " + (score.runs + 1) + " to win";
  const summary = `${score.battingTeam} finished on ${total} after ${score.overs} overs. ${outcome}.`;
  const recap: SummaryMessage = {
    type: "summary",
    matchId,
    cycle,
    innings,
    summary,
    highlights: facts.slice(0, 3),
    source: "local",
  };
  if (!key) return recap;
  try {
    // Only allow the model to assemble the recap from verified facts.
    const { lead, picks } = await groqJson(
      key,
      'Write a cricket recap. Return JSON {"lead":"TEAM posted SCORE in OVERS overs.","picks":[0,1,2]}. Write the opening sentence with literal placeholders TEAM, SCORE, OVERS. Use posted, reached, finished on or closed on, followed by SCORE and in or after OVERS overs. Select the three most significant facts in order of importance using three different zero-based indices into facts.',
      JSON.stringify({ summary, facts }),
      z
        .object({
          lead: z
            .string()
            .regex(
              /^TEAM (?:posted|reached|finished on|closed on) SCORE (?:in|after) OVERS overs\.$/,
            ),
          picks: z
            .array(
              z
                .number()
                .int()
                .min(0)
                .max(facts.length - 1),
            )
            .length(3)
            .refine((a) => new Set(a).size === 3),
        })
        .strict(),
    );
    const opening = lead
      .replace("SCORE", total)
      .replace("OVERS", score.overs)
      .replace("TEAM", score.battingTeam);
    return {
      ...recap,
      summary: opening + " " + outcome + ".",
      highlights: picks.map((i) => facts[i]),
      source: "groq",
    };
  } catch {
    return recap;
  }
}

export function startSummaries(key?: string) {
  async function onBall(ball: BallMessage) {
    if (!ball.score.inningsComplete) return;
    try {
      const recap = await buildSummary(ball, key);
      const { matchId, cycle, innings, summary, highlights, source } = recap;
      await InningsSummary.updateOne(
        { matchId, cycle, innings },
        { $set: { summary, highlights, source } },
        { upsert: true, runValidators: true },
      );
      deliveries.emit("summary", recap);
    } catch {
      logger.error({ seq: ball.seq }, "Could not save innings recap");
    }
  }
  deliveries.on("ball", onBall);
  return () => deliveries.off("ball", onBall);
}
