import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../../app";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { User } from "../users/user.model";
import { seedAccounts } from "../users/seedAccounts";
import { Match } from "../matches/match.model";
import { Ball } from "../balls/ball.model";
import { Prediction } from "../predictions/prediction.model";

const secret = randomBytes(32).toString("hex");
const api = request(createApp("http://localhost:3000", secret));
const simulate = "/api/matches/demo/simulate";
const credentials = { name: "Fan", email: "Fan@Example.org", password: randomUUID() };

test("rejects invalid and truncated credentials before accessing MongoDB", async () => {
  for (const body of [
    { name: " " },
    { password: "short" },
    { password: "🏏".repeat(19) },
    { email: "bad" },
  ]) {
    await api
      .post("/api/auth/signup")
      .send({ ...credentials, ...body })
      .expect(400);
  }
  await api
    .post("/api/auth/login")
    .send({ email: { $ne: null }, password: "anything" })
    .expect(400);
});

test("admin route requires a valid, unexpired Bearer token", async () => {
  const sub = new mongoose.Types.ObjectId().toString();
  await api.post(simulate).expect(401);
  for (const token of [
    "invalid",
    jwt.sign({ sub }, secret, { expiresIn: -1 }),
    jwt.sign({ sub }, randomUUID(), { expiresIn: "1h" }),
  ]) {
    await api.post(simulate).auth(token, { type: "bearer" }).expect(401);
  }
});

const uri = process.env.TEST_MONGODB_URI;
test("MongoDB integration", { skip: !uri && "Set TEST_MONGODB_URI to enable" }, async (t) => {
  const dbName = "krikbuzz_test_" + randomUUID();
  t.after(async () => {
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await disconnectDatabase();
    }
  });
  await connectDatabase(uri!, dbName);

  await t.test(
    "concurrent signup creates one fan, then login verifies the stored password",
    async () => {
      const attempts = await Promise.all(
        [credentials.email, " fan@example.org "].map((email) =>
          api.post("/api/auth/signup").send({ ...credentials, email, role: "admin" }),
        ),
      );
      assert.deepEqual(attempts.map((r) => r.status).sort(), [201, 409]);
      const { token, user } = attempts.find((r) => r.status === 201)!.body;
      assert.deepEqual(user, { id: user.id, name: "Fan", email: "fan@example.org", role: "fan" });
      const stored = await User.findById(user.id).select("+passwordHash").orFail();
      assert.notEqual(stored.passwordHash, credentials.password);
      await api.get("/api/auth/me").auth(token, { type: "bearer" }).expect(200, { user });
      await api.post(simulate).auth(token, { type: "bearer" }).expect(403);
      const login = await api.post("/api/auth/login").send(credentials).expect(200);
      assert.deepEqual(login.body.user, user);
      await api
        .get("/api/auth/me")
        .auth(login.body.token, { type: "bearer" })
        .expect(200, { user });
      const wrong = await api
        .post("/api/auth/login")
        .send({ ...credentials, password: randomUUID() })
        .expect(401);
      await api
        .post("/api/auth/login")
        .send({ ...credentials, email: "unknown@example.org" })
        .expect(401, wrong.body);
    },
  );

  await t.test("admin is seeded explicitly and access follows the current role", async () => {
    const password = randomUUID();
    const email = "admin@krikbuzz.test";
    await seedAccounts(randomUUID(), password);
    const { body } = await api.post("/api/auth/login").send({ email, password }).expect(200);
    const { token, user } = body;
    assert.equal(user.role, "admin");
    const listing = await api.get("/api/matches").expect(200);
    assert.equal(listing.body.matches[0].id, "demo");
    await api.post("/api/matches/missing/simulate").auth(token, { type: "bearer" }).expect(404);
    const delivery = await api.post(simulate).auth(token, { type: "bearer" }).expect(202);
    assert.equal(delivery.body.ball.seq, 1);
    assert.equal((await Match.findById("demo").orFail()).seq, 1);
    await User.updateOne({ email }, { role: "fan" });
    await assert.rejects(seedAccounts(randomUUID(), password), { code: 11000 });
    await api.post(simulate).auth(token, { type: "bearer" }).expect(403);
    await User.deleteOne({ email });
    await api.get("/api/auth/me").auth(token, { type: "bearer" }).expect(401);
  });

  await t.test(
    "replay sequence spans cycles while prediction uniqueness resets each cycle",
    async () => {
      const user = await User.findOne({ email: credentials.email }).orFail();
      const over = { matchId: "demo", cycle: 1, innings: 1, over: 0 };
      const ball = await Ball.findOne({ matchId: "demo", seq: 1 }).select("-_id").lean().orFail();
      await assert.rejects(Ball.create({ ...ball, cycle: 2 }), { code: 11000 });
      const pick = { ...over, userId: user._id, bucket: "6-10" } as const;
      await Prediction.create(pick);
      await assert.rejects(Prediction.create({ ...pick, bucket: "11+" }), { code: 11000 });
      await Prediction.create({ ...pick, cycle: 2 });
      const invalid = new Prediction(pick);
      invalid.set("bucket", "anything");
      await assert.rejects(invalid.validate(), { name: "ValidationError" });
    },
  );
});
