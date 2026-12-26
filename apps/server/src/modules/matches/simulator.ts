import { EventEmitter } from "node:events";
import type { BallMessage, Delivery } from "@krikbuzz/shared";
import { applyDelivery, scoreboard, type State } from "../../cricket/scoring";
import { logger } from "../../lib/logger";
import { Ball } from "../balls/ball.model";
import { Match } from "./match.model";

export const deliveries = new EventEmitter<{ ball: [BallMessage] }>();

function randomDelivery(match: State): Delivery {
  const roll = Math.floor(Math.random() * 100);
  const dot = { runs: 0, extras: 0, isWicket: false };
  if (roll < 3) return { ...dot, extraType: "wide", extras: 1 };
  if (roll < 5) return { ...dot, extraType: "no-ball", extras: 1 };
  if (roll < 7) return { ...dot, extraType: roll === 5 ? "bye" : "leg-bye", extras: 1 };
  if (roll < 12)
    return { ...dot, isWicket: !match.card?.freeHit || scoreboard(match).inningsComplete };
  if (roll < 35) return dot;
  if (roll < 72) return { ...dot, runs: 1 };
  if (roll < 82) return { ...dot, runs: 2 };
  if (roll < 83) return { ...dot, runs: 3 };
  if (roll < 95) return { ...dot, runs: 4 };
  return { ...dot, runs: 6 };
}

async function advance(matchId: string) {
  const previous = await Match.findById(matchId).lean();
  if (!previous) return null;
  // Recover a delivery persisted just before an interrupted checkpoint write.
  const saved = await Ball.findOne({ matchId, seq: previous.seq + 1 }).lean();
  const { state, event } = applyDelivery(previous, saved ?? randomDelivery(previous));
  const { createdAt } = saved ?? (await Ball.create(event));
  const { seq, cycle, innings, legalBalls, runs, wickets, card, target } = state;
  const result = await Match.updateOne(
    { _id: matchId, seq: previous.seq },
    { $set: { seq, cycle, innings, legalBalls, runs, wickets, card, target: target ?? null } },
  );
  if (!result.matchedCount) throw new Error("Match advanced by another writer");
  deliveries.emit("ball", { ...event, card, createdAt: createdAt.toISOString() });
  return event;
}

// ponytail: One API process owns the demo clock. Elect a single writer before scaling out.
let pending = Promise.resolve();
export function advanceMatch(matchId: string) {
  const next = pending.then(() => advance(matchId));
  pending = next.then(
    () => {},
    () => {},
  );
  return next;
}

export function startDemo() {
  let busy = false;
  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await advanceMatch("demo");
    } catch {
      logger.error("Demo delivery failed. Retrying on the next tick.");
    } finally {
      busy = false;
    }
  }
  void tick();
  const clock = setInterval(tick, 2500);
  return () => {
    clearInterval(clock);
    return pending;
  };
}
