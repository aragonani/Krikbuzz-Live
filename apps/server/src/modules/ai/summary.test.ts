import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import mongoose from "mongoose";
import request from "supertest";
import { WebPushError, type sendNotification } from "web-push";
import { createApp } from "../../app";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { applyDelivery, type State } from "../../cricket/scoring";
import { deliveries } from "../matches/simulator";
import { notifyWicket } from "../notifications/push";
import { PushSubscription } from "../notifications/pushSubscription.model";
import { buildSummary, startSummaries } from "./summary";

function closingBall() {
  let state: State = {
    _id: "demo",
    teamA: "India",
    teamB: "Australia",
    oversPerInnings: 1,
    seq: 0,
    cycle: 1,
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
  };
  for (const runs of [6, 4, 0, 0, 0])
    state = applyDelivery(state, { runs, extras: 0, isWicket: false }).state;
  const last = applyDelivery(state, { runs: 0, extras: 0, isWicket: true });
  return { ...last.event, card: last.state.card, createdAt: new Date().toISOString() };
}
test("recap uses verified facts and falls back on duplicate, fabricated or unavailable highlights", async (t) => {
  const ball = closingBall();
  const local = await buildSummary(ball);
  assert.match(local.summary, /India finished on 10\/1.*Australia need 11/);
  assert.equal(local.highlights.length, 3);
  const lead = "TEAM posted SCORE in OVERS overs.";
  let result: unknown = { lead, picks: [4, 2, 0] };
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify(result) } }] }),
  );
  const recap = await buildSummary(ball, "test");
  assert.equal(recap.source, "groq");
  assert.equal(recap.summary, "India posted 10/1 in 1.0 overs. Australia need 11 to win.");
  assert.deepEqual(recap.highlights, [
    "Final run rate — 10.00.",
    "Boundaries hit — 2.",
    "Rohit Sharma scored 10 off 6 balls.",
  ]);
  for (result of [
    { lead, picks: [0, 0, 1] },
    { lead, picks: [0, 1, 99] },
    { picks: [0, 1, 2], lead: "999 runs" },
    null,
  ]) {
    assert.deepEqual(await buildSummary(ball, "test"), local);
  }
});

const uri = process.env.TEST_MONGODB_URI;
test(
  "recaps persist once and only live wickets notify opted-in fans",
  { skip: !uri, timeout: 20000 },
  async (t) => {
    const dbName = "krikbuzz_test_" + randomUUID();
    await connectDatabase(uri!, dbName);
    const stop = startSummaries();
    t.after(async () => {
      stop();
      try {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      } finally {
        await disconnectDatabase();
      }
    });
    const api = request(createApp("http://localhost:3000", randomUUID(), undefined, "test-public"));
    const ball = closingBall();
    for (let n = 0; n < 2; n++) {
      const done = once(deliveries, "summary");
      deliveries.emit("ball", ball);
      await done;
    }
    const response = await api.get("/api/matches/demo/summaries").expect(200);
    assert.deepEqual(response.body.summaries, [await buildSummary(ball)]);
    const path = "/api/matches/demo/subscriptions";
    const sub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/test",
      keys: { p256dh: "A".repeat(87), auth: "B".repeat(22) },
    };
    await api.post(path).send(sub).expect(401);
    const {
      body: { token },
    } = await api
      .post("/api/auth/signup")
      .send({ name: "Fan", email: "fan@example.com", password: randomUUID() })
      .expect(201);
    for (const endpoint of [
      "https://127.0.0.1/",
      "https://fcm.googleapis.com.evil.example/send",
      "http://fcm.googleapis.com/foo",
    ]) {
      await api
        .post(path)
        .auth(token, { type: "bearer" })
        .send({ ...sub, endpoint })
        .expect(400);
    }
    const subscribe = () => api.post(path).auth(token, { type: "bearer" }).send(sub).expect(204);
    await subscribe();
    await subscribe();
    const other = await api
      .post("/api/auth/signup")
      .send({ name: "Other", email: "other@example.com", password: randomUUID() })
      .expect(201);
    await api.post(path).auth(other.body.token, { type: "bearer" }).send(sub).expect(409);
    await api
      .delete(path)
      .auth(other.body.token, { type: "bearer" })
      .send({ endpoint: sub.endpoint })
      .expect(204);
    assert.equal(await PushSubscription.countDocuments(), 1);
    let expired = false;
    const send = t.mock.fn<typeof sendNotification>(async () => {
      if (expired) throw new WebPushError("expired", 410, {}, "", sub.endpoint);
      return { statusCode: 201, headers: {}, body: "" };
    });
    await notifyWicket({ ...ball, isWicket: false }, send);
    await notifyWicket({ ...ball, matchId: "other" }, send);
    assert.equal(send.mock.callCount(), 0);
    await notifyWicket(ball, send);
    assert.equal(send.mock.callCount(), 1);
    assert.match(String(send.mock.calls[0].arguments[1]), /Rohit Sharma/);
    await api
      .delete(path)
      .auth(token, { type: "bearer" })
      .send({ endpoint: sub.endpoint })
      .expect(204);
    assert.equal(await PushSubscription.countDocuments(), 0);
    await subscribe();
    expired = true;
    await notifyWicket(ball, send);
    assert.equal(await PushSubscription.countDocuments(), 0);
  },
);
