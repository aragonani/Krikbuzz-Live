import type { BallEvent } from "@krikbuzz/shared";
import { z } from "zod";
import { deliveryLine } from "../../cricket/deliveryLine";
import { logger } from "../../lib/logger";
import { Ball } from "../balls/ball.model";
import { deliveries } from "../matches/simulator";
import { Match } from "../matches/match.model";
import { groqJson, GroqError } from "./groq";
import { ReactionCache } from "./reactionCache.model";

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

// Cache by the complete delivery outcome, excluding names and match state.
export function reactionKey(ball: BallEvent) {
  return "v1:" + JSON.stringify([ball.runs, ball.extras, ball.extraType ?? null, ball.isWicket]);
}

export function startCommentary(key?: string) {
  const inFlight = new Map<string, Promise<string[] | null>>();
  let active = 0;
  let retryAt = 0;
  let scanning = false;
  let stopped = false;
  // A persisted global cooldown survives a process restart.
  let ready: Promise<void> | undefined;
  function loadCooldown() {
    return (ready ??= ReactionCache.findById("quota:v1")
      .lean()
      .then((row) => {
        retryAt = Math.max(retryAt, row?.retryAt?.getTime() ?? 0);
      })
      .catch((error) => {
        ready = undefined;
        throw error;
      }));
  }

  async function reactionsFor(ball: BallEvent): Promise<string[] | null> {
    const id = reactionKey(ball);
    const existing = await ReactionCache.findById(id).lean();
    if (existing?.reactions?.length) return existing.reactions;
    if (
      !key ||
      active >= 2 ||
      Date.now() < retryAt ||
      (existing?.retryAt?.getTime() ?? 0) > Date.now()
    )
      return null;
    active++;
    try {
      const reactions = await generateReactions(ball, key);
      await ReactionCache.updateOne(
        { _id: id },
        { $set: { reactions }, $unset: { retryAt: 1, failures: 1 } },
        { upsert: true },
      );
      return reactions;
    } catch (error) {
      const failures = (existing?.failures ?? 0) + 1;
      const backoff = Math.min(300000, 5000 * 2 ** Math.min(failures - 1, 6));
      const delay =
        Math.max(backoff, error instanceof GroqError ? (error.retryAfterMs ?? 0) : 0) +
        Math.floor(Math.random() * 1000);
      const next = new Date(Date.now() + delay);
      if (error instanceof GroqError && error.status === 429) {
        retryAt = Math.max(retryAt, next.getTime());
        await ReactionCache.updateOne(
          { _id: "quota:v1" },
          { $max: { retryAt: new Date(retryAt) } },
          { upsert: true },
        );
      }
      await ReactionCache.updateOne(
        { _id: id },
        { $set: { retryAt: next, failures } },
        { upsert: true },
      );
      logger.warn(
        {
          reason: error instanceof GroqError ? error.reason : "storage",
          status: error instanceof GroqError ? error.status : undefined,
          retryAt: next.toISOString(),
        },
        "Commentary generation deferred",
      );
      return null;
    } finally {
      active--;
    }
  }

  async function enrich(ball: BallEvent) {
    try {
      await loadCooldown();
      if (stopped) return;
      const id = reactionKey(ball);
      let pending = inFlight.get(id);
      if (!pending) {
        pending = reactionsFor(ball).finally(() => inFlight.delete(id));
        inFlight.set(id, pending);
      }
      const lines = await pending;
      if (!lines?.length || stopped) return;
      const commentary = deliveryLine(ball) + " " + lines[ball.seq % lines.length];
      const saved = await Ball.updateOne(
        { matchId: ball.matchId, seq: ball.seq, commentarySource: { $ne: "groq" } },
        { $set: { commentary, commentarySource: "groq" } },
      );
      if (saved.matchedCount)
        deliveries.emit("commentary", {
          type: "commentary",
          matchId: ball.matchId,
          seq: ball.seq,
          commentary,
        });
    } catch {
      logger.warn({ matchId: ball.matchId, seq: ball.seq }, "Commentary update deferred");
    }
  }
  deliveries.on("ball", enrich);

  async function retryPending() {
    if (scanning || stopped) return;
    scanning = true;
    try {
      await loadCooldown();
      for (const match of await Match.find().select("_id seq").lean()) {
        const cursor = Ball.find({
          matchId: match._id,
          seq: { $lte: match.seq },
          commentarySource: { $ne: "groq" },
        })
          .sort({ seq: 1 })
          .lean()
          .cursor({ batchSize: 100 });
        try {
          for await (const ball of cursor) {
            if (stopped) break;
            // Cached outcomes can still be completed during a provider cooldown.
            await enrich(ball as BallEvent);
          }
        } finally {
          await cursor.close();
        }
        if (stopped) break;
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
