import type { BallEvent } from "@krikbuzz/shared";
import { z } from "zod";
import { deliveryLine } from "../../cricket/deliveryLine";
import { logger } from "../../lib/logger";
import { Ball } from "../balls/ball.model";
import { deliveries } from "../matches/simulator";
import { Match } from "../matches/match.model";
import { groqJson, GroqError } from "./groq";

// Keep commentary grounded even when a model imagines a shot, a milestone or a player.
function vocabulary(ball: BallEvent) {
  if (ball.isWicket)
    return "bowler strikes wicket stumps hit bowled breakthrough falls batter out gone";
  if (ball.extras) return "bonus extra extras added total batting side gains";
  if (ball.runs === 0)
    return "bowler keeps tight tidy bowling dot ball denied batter quiet score unchanged";
  if (ball.runs === 6) return "big huge hit maximum clears rope ropes boundary six";
  if (ball.runs === 4) return "boundary finds reaches rope ropes four shot";
  return "running between wickets batters keep moving scoreboard ticking adds total batting side";
}

export async function generateReactions(ball: BallEvent, key: string) {
  const { runs, extras, extraType, isWicket } = ball;
  const words =
    "a an the what that this is it for to by from on and of with at here there well played done fine great brilliant smart good lovely superb " +
    vocabulary(ball);
  const { reactions } = await groqJson(
    key,
    'Write four alternative short English cricket commentary reactions to this delivery only. The outcome and players are already displayed. Return JSON {"reactions":["...", "...", "...", "..."]}. Each must have 2 to 8 words and a final ! or . Use ONLY these words, in any case: ' +
      words,
    JSON.stringify({ runs, extras, extraType, isWicket }),
    z.object({ reactions: z.array(z.string()).min(1).max(4) }).strict(),
  );
  const allowed = new Set(words.split(" "));
  const valid = reactions.filter(
    (line) =>
      /^[a-z]+(?: [a-z]+){1,7}[.!]$/i.test(line) &&
      line
        .slice(0, -1)
        .toLowerCase()
        .split(" ")
        .every((word) => allowed.has(word)),
  );
  if (!valid.length) throw new GroqError("invalid_response");
  return valid;
}

export function startCommentary(key: string) {
  // Share generated wording only for identical outcomes, never names or scorecards.
  const cache = new Map<string, Promise<string[]>>();
  let active = 0;
  let retryAt = 0;
  let scanning = false;
  let stopped = false;
  async function enrich(ball: BallEvent) {
    const outcome = deliveryLine(ball);
    let reactions = cache.get(outcome);
    if (!reactions) {
      if (active >= 2 || Date.now() < retryAt) return;
      active++;
      reactions = generateReactions(ball, key)
        .catch((error) => {
          cache.delete(outcome);
          retryAt = Date.now() + (error instanceof GroqError && error.status ? 60000 : 10000);
          throw error;
        })
        .finally(() => {
          active--;
        });
      cache.set(outcome, reactions);
    }
    const { matchId, seq } = ball;
    try {
      const lines = await reactions;
      const commentary = outcome + " " + lines[seq % lines.length];
      const saved = await Ball.updateOne(
        { matchId, seq },
        { $set: { commentary, commentarySource: "groq" } },
      );
      if (saved.matchedCount)
        deliveries.emit("commentary", { type: "commentary", matchId, seq, commentary });
    } catch (error) {
      const status = error instanceof GroqError ? error.status : undefined;
      logger.warn(
        { matchId, seq, status, reason: error instanceof GroqError ? error.reason : "storage" },
        "Keeping local commentary",
      );
    }
  }
  deliveries.on("ball", enrich);
  async function retryPending() {
    if (scanning || stopped || Date.now() < retryAt || active >= 2) return;
    scanning = true;
    try {
      for (const match of await Match.find().select("_id seq").lean()) {
        const pending = await Ball.find({
          matchId: match._id,
          seq: { $lte: match.seq },
          commentarySource: { $ne: "groq" },
        })
          .sort({ seq: 1 })
          .limit(100)
          .lean();
        for (const ball of pending) {
          if (stopped || Date.now() < retryAt) break;
          await enrich(ball as BallEvent);
        }
      }
    } catch {
      logger.error("Could not retry pending commentary");
    } finally {
      scanning = false;
    }
  }
  const timer = setInterval(() => {
    void retryPending();
  }, 5000);
  void retryPending();
  return () => {
    stopped = true;
    clearInterval(timer);
    deliveries.off("ball", enrich);
  };
}
