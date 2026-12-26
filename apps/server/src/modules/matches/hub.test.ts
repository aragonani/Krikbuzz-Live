import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test, type TestContext } from "node:test";
import type { BallMessage, LiveMatch } from "@krikbuzz/shared";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import { createApp } from "../../app";
import { connectDatabase, disconnectDatabase } from "../../config/database";
import { attachMatchHub } from "./hub";
import { advanceMatch, startDemo } from "./simulator";
import { Match } from "./match.model";

const live = process.argv[2] === "--live";
const uri = process.env.TEST_MONGODB_URI;

async function localServer(t: TestContext, automatic: boolean) {
  const dbName = "krikbuzz_test_" + randomUUID();
  await connectDatabase(uri!, dbName);
  const server = createApp("http://localhost:3000", randomUUID()).listen(0, "127.0.0.1");
  const stopHub = attachMatchHub(server);
  const stopDemo = automatic ? startDemo() : undefined;
  t.after(async () => {
    stopHub();
    server.close();
    await stopDemo?.();
    try {
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
    } finally {
      await disconnectDatabase();
    }
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return "http://127.0.0.1:" + address.port;
}

if (!live)
  test(
    "socket validation, match isolation and handoff from replay to live",
    {
      skip: !uri && "Set TEST_MONGODB_URI to enable",
      timeout: 15000,
    },
    async (t) => {
      const url = (await localServer(t, false)).replace("http:", "ws:") + "/ws?";
      for (const query of [
        "since=0",
        "matchId=missing",
        "matchId=demo&since=1",
        "matchId=demo&since=-1",
        "matchId=demo&since=0&since=0",
      ]) {
        const [code] = await once(new WebSocket(url + query), "close");
        assert.equal(code, 1008);
      }
      await Match.create({ _id: "other", teamA: "A", teamB: "B" });
      await advanceMatch("demo");
      await advanceMatch("demo");
      await advanceMatch("other");
      await advanceMatch("other");
      // Hold the checkpoint read while both rooms publish seq 3. This forces
      // the replay/live race even on a fast local database.
      const checkpoint = await Match.findById("demo").lean().orFail();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      t.mock.method(
        Match,
        "findById",
        () => ({
          select: () => ({
            lean: async () => {
              await gate;
              return checkpoint;
            },
          }),
        }),
        { times: 1 },
      );
      const socket = new WebSocket(url + "matchId=demo&since=0");
      const received: BallMessage[] = [];
      socket.on("message", (raw) => received.push(JSON.parse(raw.toString())));
      await once(socket, "open");
      await advanceMatch("other");
      await advanceMatch("demo");
      release();
      while (received.length < 3)
        await once(socket, "message", { signal: AbortSignal.timeout(3000) });
      assert.deepEqual(
        received.map((b) => [b.matchId, b.seq]),
        [
          ["demo", 1],
          ["demo", 2],
          ["demo", 3],
        ],
      );
    },
  );

test(
  "50 fans receive every demo ball under 1s and reconnect in order",
  {
    skip: !live && !uri && "Set TEST_MONGODB_URI to enable",
    timeout: 45000,
  },
  async (t) => {
    const origin = live ? (process.argv[3] ?? "http://localhost:3000") : await localServer(t, true);
    const url = new URL("/ws", origin);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    async function checkpoint() {
      const response = await fetch(new URL("/api/matches", origin), {
        signal: AbortSignal.timeout(8000),
      });
      assert.ok(response.ok);
      const { matches } = (await response.json()) as { matches: LiveMatch[] };
      const match = matches.find((m) => m.id === "demo");
      assert.ok(match);
      return match.seq;
    }
    const sockets = new Set<WebSocket>();
    t.after(() => {
      for (const socket of sockets) socket.terminate();
    });
    function connect(since: number) {
      const socket = new WebSocket(url + "?matchId=demo&since=" + since, {
        handshakeTimeout: 8000,
      });
      sockets.add(socket);
      const frames: { ball: BallMessage; received: number }[] = [];
      socket.on("message", (data) => {
        const received = Date.now();
        const ball = JSON.parse(data.toString()) as BallMessage;
        if (ball.type !== "ball") return;
        frames.push({ ball, received });
      });
      socket.on("error", () => socket.terminate());
      return { socket, frames, open: once(socket, "open") };
    }
    async function through(fan: ReturnType<typeof connect>, since: number, end: number) {
      const signal = AbortSignal.timeout(13000);
      while (fan.frames.length < end - since) {
        assert.equal(fan.socket.readyState, WebSocket.OPEN, "Unexpected disconnect");
        await once(fan.socket, "message", { signal });
      }
      fan.frames.forEach(({ ball }, index) => {
        assert.equal(ball.type, "ball");
        assert.equal(ball.matchId, "demo");
        assert.equal(ball.seq, since + index + 1, "Duplicate, missing or out-of-order ball");
      });
    }

    const since = await checkpoint();
    const fans = Array.from({ length: 50 }, () => connect(since));
    await Promise.all(fans.map((f) => f.open));
    // Measure three complete deliveries after all handshakes, excluding initial replay.
    const start = await checkpoint();
    const end = start + 3;
    await Promise.all(fans.map((f) => through(f, since, end)));
    const latencies = fans
      .flatMap((f) =>
        f.frames.slice(start - since, end - since).map(({ received, ball }, i) => {
          assert.deepEqual(ball, fans[0].frames[start - since + i].ball);
          assert.ok(ball.card);
          return received - Date.parse(ball.createdAt);
        }),
      )
      .sort((a, b) => a - b);
    assert.equal(latencies.length, 150);
    t.diagnostic(
      `seq ${start + 1}–${end}, 150 receipts, p50 ${latencies[74]} ms, p95 ${latencies[142]} ms, max ${latencies[149]} ms`,
    );
    assert.ok(latencies[0] >= 0, "Check server and client clock synchronization");
    assert.ok(latencies[149] < 1000, "A fan waited at least one second");

    fans[0].socket.terminate();
    await through(fans[1], since, end + 2);
    const resumed = connect(end);
    await resumed.open;
    await through(resumed, end, end + 3);
    await through(fans[1], since, end + 3);
    for (let i = 0; i < 3; i++) {
      assert.deepEqual(resumed.frames[i].ball.score, fans[1].frames[end - since + i].ball.score);
    }
    assert.ok(resumed.frames[1].ball.card);
    assert.ok(resumed.frames[2].ball.card);
    t.diagnostic(
      `Resumed after ${end}, replayed ${end + 1} and ${end + 2}, then received ${end + 3}`,
    );
  },
);
