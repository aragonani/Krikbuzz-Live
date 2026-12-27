import { test } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { healthResponseSchema } from "@krikbuzz/shared";
import { createApp } from "./app";
import { randomBytes } from "node:crypto";

const app = createApp("http://localhost:3000", randomBytes(32).toString("hex"));

test("health contract returns status ok", async () => {
  const response = await request(app).get("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { status: "ok" });
  assert.equal(healthResponseSchema.safeParse(response.body).success, true);
});

test("readiness reports unavailable dependencies without changing liveness", async () => {
  let ready = false;
  const api = request(
    createApp(
      "http://localhost:3000",
      randomBytes(32).toString("hex"),
      undefined,
      undefined,
      true,
      () => ready,
    ),
  );
  await api.get("/api/ready").expect(503, { status: "unavailable" });
  await api.get("/api/health").expect(200, { status: "ok" });
  ready = true;
  await api.get("/api/ready").expect(200, { status: "ok" });
});

test("malformed JSON and oversized bodies return client errors", async () => {
  const malformed = await request(app)
    .post("/api/missing")
    .set("Content-Type", "application/json")
    .send("{");
  assert.equal(malformed.status, 400);
  const oversized = await request(app)
    .post("/api/missing")
    .send({ text: "x".repeat(17000) });
  assert.equal(oversized.status, 413);
});

test("unknown endpoints return JSON 404", async () => {
  const response = await request(app).get("/api/missing");
  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { error: "Not found" });
});
