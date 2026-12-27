import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { applyDelivery } from "../../cricket/scoring";
import { Ball } from "../balls/ball.model";
import { Match } from "../matches/match.model";
import { advanceMatch, deliveries } from "../matches/simulator";
import { startCommentary } from "./commentary";
import { ReactionCache } from "./reactionCache.model";
const uri = process.env.TEST_MONGODB_URI;
test(
  "rate limited balls recover from durable history after worker restart",
  { skip: !uri, timeout: 12000 },
  async (t) => {
    const dbName = "krikbuzz_test_" + randomUUID();
    await connectDatabase(uri!, dbName);
    t.after(async () => {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      await disconnectDatabase();
    });
    let ok = false;
    const mock = t.mock.method(globalThis, "fetch", async () => {
      if (!ok) return Response.json({}, { status: 429 });
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ reactions: ["What a hit!"] }) } }],
      });
    });
    const initial = await Match.findById("demo").lean().orFail();
    await Ball.create(applyDelivery(initial, { runs: 6, extras: 0, isWicket: false }).event);
    await advanceMatch("demo");
    const stop = startCommentary("fake");
    while (mock.mock.callCount() < 1) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(
      (await Ball.findOne({ matchId: "demo", seq: 1 }).lean())?.commentarySource,
      "local",
    );
    stop();
    ok = true;
    const stopCooling = startCommentary("fake");
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(mock.mock.callCount(), 1, "provider cooldown must survive a worker restart");
    stopCooling();
    await ReactionCache.updateMany({}, { $set: { retryAt: new Date(0) } });
    const update = once(deliveries, "commentary", { signal: AbortSignal.timeout(4000) });
    const stopRestarted = startCommentary("fake");
    t.after(stopRestarted);
    const [event] = await update;
    assert.equal(event.seq, 1);
    assert.equal(
      (await Ball.findOne({ matchId: "demo", seq: 1 }).lean())?.commentarySource,
      "groq",
    );
  },
);
