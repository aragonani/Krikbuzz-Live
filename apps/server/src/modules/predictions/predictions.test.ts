import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { predictionBuckets, type Delivery, type Role } from "@krikbuzz/shared";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { WebSocket } from "ws";
import { createApp } from "../../app";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { applyDelivery } from "../../cricket/scoring";
import { Ball } from "../balls/ball.model";
import { attachMatchHub } from "../matches/hub";
import { Match } from "../matches/match.model";
import { advanceMatch } from "../matches/simulator";
import { User } from "../users/user.model";
import { Prediction } from "./prediction.model";
import { pointsFor } from "./predictions";

test("inclusive bucket boundaries and adjacent awards", () => {
  for (const runs of [0, 5, 6, 10, 11, 36]) {
    assert.deepEqual(
      predictionBuckets.map((bucket) => pointsFor(bucket, runs)),
      runs <= 5 ? [10, 3, 0] : runs <= 10 ? [3, 10, 3] : [0, 3, 10],
    );
  }
});

const uri = process.env.TEST_MONGODB_URI;
test(
  "fan predictions lock, settle once and stream per-cycle standings",
  {
    skip: !uri && "Set TEST_MONGODB_URI to enable",
    timeout: 20000,
  },
  async (t) => {
    const dbName = "krikbuzz_test_" + randomUUID();
    await connectDatabase(uri!, dbName);
    const secret = randomUUID();
    const server = createApp("http://localhost:3000", secret).listen(0, "127.0.0.1");
    const stopHub = attachMatchHub(server);
    t.after(async () => {
      stopHub();
      server.close();
      try {
        if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      } finally {
        await disconnectDatabase();
      }
    });
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const api = request(server);
    const picks = "/api/matches/demo/predictions";
    const board = "/api/matches/demo/leaderboard";
    async function account(name: string, role: Role = "fan") {
      const user = await User.create({
        name,
        email: name + "@example.test",
        role,
        passwordHash: randomUUID(),
      });
      return "Bearer " + jwt.sign({}, secret, { subject: user.id, expiresIn: "1h" });
    }
    const [a, b, c, admin] = await Promise.all([
      account("Ana"),
      account("Ben"),
      account("Cam"),
      account("Admin", "admin"),
    ]);
    const pick = { innings: 1, over: 0, bucket: "0-5" };
    const submit = (token: string, change = {}) =>
      api
        .post(picks)
        .set("Authorization", token)
        .send({ ...pick, ...change });
    const history = async (token: string) =>
      (await api.get(picks).set("Authorization", token).expect(200)).body.predictions;
    await Match.updateOne({ _id: "demo" }, { oversPerInnings: 2 });
    await api.post(picks).send(pick).expect(401);
    await api.get(picks).expect(401);
    await api.get("/api/matches/unknown/leaderboard").expect(404);
    await submit(admin).expect(403);
    await submit(a, { bucket: "6+" }).expect(400);
    await submit(a, { over: 1.5 }).expect(400);
    await submit(a, { over: 1 }).expect(409);
    await submit(a, { cycle: 2 }).expect(409);
    const attempts = await Promise.all([submit(a), submit(a)]);
    assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
    await submit(b, { bucket: "6-10" }).expect(201);
    assert.deepEqual(await history(c), []);
    await submit(c, { bucket: "11+" }).expect(201);

    const socket = new WebSocket("ws://127.0.0.1:" + address.port + "/ws?matchId=demo&since=0");
    await once(socket, "open");
    const dot = { runs: 0, extras: 0, isWicket: false };
    const wide = { ...dot, extraType: "wide", extras: 1 } as const;
    // Stage deterministic deliveries through the simulator's interrupted-write recovery path.
    async function stage(delivery: Delivery) {
      const previous = await Match.findById("demo").lean().orFail();
      await Ball.create(applyDelivery(previous, delivery).event);
    }
    async function bowl(delivery: Delivery = dot) {
      await stage(delivery);
      await advanceMatch("demo");
    }
    await bowl(wide);
    await submit(a).expect(409);
    await submit(a, { over: 1, bucket: "11+" }).expect(201);
    for (let i = 0; i < 5; i++) await bowl();
    await bowl({ ...dot, extraType: "no-ball", extras: 1, runs: 2 });
    assert.deepEqual((await api.get(board).expect(200)).body.leaderboard, []);
    const live = new Promise<unknown>((resolve) =>
      socket.on("message", (raw) => {
        const frame = JSON.parse(raw.toString());
        if (frame.type === "leaderboard") resolve(frame);
      }),
    );
    await bowl({ ...dot, runs: 1 });
    const snapshot = (await api.get(board).expect(200)).body;
    assert.deepEqual(await live, { type: "leaderboard", ...snapshot });
    socket.close();
    assert.equal(snapshot.seq, 8);
    assert.deepEqual(
      snapshot.leaderboard.map(({ name, points, correct, played }: Record<string, unknown>) => [
        name,
        points,
        correct,
        played,
      ]),
      [
        ["Ana", 10, 1, 1],
        ["Ben", 3, 0, 1],
        ["Cam", 0, 0, 1],
      ],
    );
    assert.ok(!JSON.stringify(snapshot).includes("email"));
    assert.equal((await history(a))[1].actualRuns, 5);

    // Replay an already scored checkpoint and close the next over on a saved wide.
    await Match.updateOne({ _id: "demo" }, { pendingSettlement: true });
    await stage(wide);
    await submit(b, { over: 1 }).expect(409);
    await advanceMatch("demo");
    assert.equal((await api.get(board)).body.leaderboard[0].points, 10);
    await submit(b, { over: 1 }).expect(409);
    await submit(a, { innings: 2 }).expect(201);
    for (let i = 0; i < 6; i++) await bowl();
    await bowl();
    await submit(a, { innings: 2, over: 1 }).expect(201);
    await bowl({ ...dot, runs: 6 });
    await bowl(wide);
    const results = await history(a);
    assert.equal(results[0].voided, true);
    assert.equal(results[1].actualRuns, 7);
    assert.equal(results[1].points, 3);
    assert.equal((await api.get(board)).body.leaderboard[0].played, 3);
    await submit(a, { cycle: 2 }).expect(201);
    await bowl();
    assert.deepEqual((await api.get(board)).body.leaderboard, []);
    assert.deepEqual(await history(a), [{ ...pick, cycle: 2 }]);
    assert.equal(await Prediction.countDocuments({ cycle: 1 }), 6);
  },
);
