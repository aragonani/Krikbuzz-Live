import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import type { BallEvent } from "@krikbuzz/shared";
import { createApp } from "../../app";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { applyDelivery } from "../../cricket/scoring";
import { Ball } from "../balls/ball.model";
import { Match } from "./match.model";
import { advanceMatch } from "./simulator";

const api = request(createApp("http://localhost:3000", randomUUID()));
const path = "/api/matches/demo/balls";
test("invalid replay cursors return 400", async () => {
  for (const value of ["", "-1", "0.5", "x", "0&since=1", "9007199254740992"]) {
    await api.get(path + "?since=" + value).expect(400);
  }
});

const uri = process.env.TEST_MONGODB_URI;
test(
  "replay follows the checkpoint and recovers interrupted writes",
  { skip: !uri && "Set TEST_MONGODB_URI to enable" },
  async (t) => {
    const dbName = "krikbuzz_test_" + randomUUID();
    t.after(async () => {
      try {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      } finally {
        await disconnectDatabase();
      }
    });
    await connectDatabase(uri!, dbName);
    await api.get("/api/matches/unknown/balls").expect(404);
    const initial = await Match.findById("demo").lean().orFail();
    const { event } = applyDelivery(initial, { runs: 6, extras: 0, isWicket: false });
    await Ball.create(event);
    await api.get(path).expect(200, { balls: [] });
    assert.deepEqual(await advanceMatch("demo"), event);
    const events = await Promise.all(Array.from({ length: 12 }, () => advanceMatch("demo")));
    assert.deepEqual(
      events.map((e) => e?.seq),
      Array.from({ length: 12 }, (_, i) => i + 2),
    );
    const { body } = await api.get(path + "?since=10").expect(200);
    assert.deepEqual(
      body.balls.map((b: BallEvent) => b.seq),
      [11, 12, 13],
    );
    const listing = await api.get("/api/matches").expect(200);
    assert.equal(listing.body.matches[0].seq, 13);
    assert.equal(listing.body.matches[0].runs, body.balls[2].score.runs);
    assert.equal(listing.body.matches[0].card.recent.length, 6);
    await api.get(path + "?since=13").expect(200, { balls: [] });
    assert.equal(await Ball.countDocuments(), 13);
  },
);
