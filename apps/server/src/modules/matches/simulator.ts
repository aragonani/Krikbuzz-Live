import { EventEmitter } from "node:events";
import type {
  BallMessage,
  CommentaryMessage,
  Delivery,
  Leaderboard,
  SummaryMessage,
} from "@krikbuzz/shared";
import { applyDelivery, scoreboard, type State } from "../../cricket/scoring";
import { logger } from "../../lib/logger";
import { Ball } from "../balls/ball.model";
import { Match } from "./match.model";
import { drainWrites, queueWrite } from "./writeQueue";
import { settleOver } from "../predictions/predictions";

export const deliveries = new EventEmitter<{
  ball: [BallMessage];
  leaderboard: [Leaderboard];
  commentary: [CommentaryMessage];
  summary: [SummaryMessage];
}>();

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

async function finishSettlement(event: Parameters<typeof settleOver>[0]) {
  const board = await settleOver(event);
  if (board) deliveries.emit("leaderboard", board);
  await Match.updateOne(
    { _id: event.matchId, seq: event.seq },
    { $unset: { pendingSettlement: 1 } },
  );
}

async function advance(matchId: string) {
  const previous = await Match.findById(matchId).lean();
  if (!previous) return null;
  if (previous.pendingSettlement) {
    await finishSettlement(await Ball.findOne({ matchId, seq: previous.seq }).lean().orFail());
  }
  // Recover a delivery persisted just before an interrupted checkpoint write.
  const saved = await Ball.findOne({ matchId, seq: previous.seq + 1 }).lean();
  const { state, event } = applyDelivery(previous, saved ?? randomDelivery(previous));
  const { createdAt } = saved ?? (await Ball.create(event));
  const { seq, cycle, innings, legalBalls, runs, wickets, card, target } = state;
  const pendingSettlement = (event.isLegal && event.ball === 6) || event.score.inningsComplete;
  const result = await Match.updateOne(
    { _id: matchId, seq: previous.seq },
    {
      $set: {
        seq,
        cycle,
        innings,
        legalBalls,
        runs,
        wickets,
        card,
        target: target ?? null,
        pendingSettlement,
      },
    },
  );
  if (!result.matchedCount) throw new Error("Match advanced by another writer");
  deliveries.emit("ball", { ...event, card, createdAt: createdAt.toISOString() });
  if (pendingSettlement) {
    try {
      await finishSettlement(event);
    } catch {
      logger.error("Prediction settlement failed. Retrying before the next delivery.");
    }
  }
  return event;
}

export function advanceMatch(matchId: string) {
  return queueWrite(() => advance(matchId));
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
    return drainWrites();
  };
}
