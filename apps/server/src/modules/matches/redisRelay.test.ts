import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import net from "node:net";
import { test } from "node:test";
import mongoose from "mongoose";
import { WebSocket } from "ws";
import { connectDatabase, disconnectDatabase } from "../../config/database";

const mongo = process.env.TEST_MONGODB_URI,
  redis = process.env.TEST_REDIS_URI;
test(
  "two API processes fan out to 50 clients and replay across instances",
  { skip: (!mongo || !redis) && "Set TEST_MONGODB_URI and TEST_REDIS_URI", timeout: 60000 },
  async (t) => {
    const dbName = "krikbuzz_test_" + randomUUID();
    await connectDatabase(mongo!, dbName);
    const children: ChildProcess[] = [];
    const sockets: WebSocket[] = [];
    const proxySockets = new Set<net.Socket>();
    let blocked = false;
    const redisUrl = new URL(redis!);
    const proxy = net.createServer((incoming) => {
      if (blocked) {
        incoming.destroy();
        return;
      }
      const upstream = net.connect(Number(redisUrl.port || 6379), redisUrl.hostname);
      proxySockets.add(incoming);
      proxySockets.add(upstream);
      incoming.on("error", () => upstream.destroy());
      upstream.on("error", () => incoming.destroy());
      incoming.on("close", () => {
        proxySockets.delete(incoming);
        upstream.destroy();
      });
      upstream.on("close", () => {
        proxySockets.delete(upstream);
        incoming.destroy();
      });
      incoming.pipe(upstream).pipe(incoming);
    });
    proxy.listen(0, "127.0.0.1");
    await once(proxy, "listening");
    const proxyAddress = proxy.address();
    assert.ok(proxyAddress && typeof proxyAddress !== "string");
    const proxyPort = proxyAddress.port;
    t.after(async () => {
      for (const socket of sockets) socket.terminate();
      for (const socket of proxySockets) socket.destroy();
      proxy.close();
      for (const child of children) if (child.connected) child.send({ action: "stop" });
      await Promise.all(
        children.map(async (child) => {
          if (child.exitCode === null) await once(child, "exit");
        }),
      );
      if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase();
      await disconnectDatabase();
    });
    async function start(writer: boolean) {
      const child = fork("src/modules/matches/redisFixture.ts", [], {
        execArgv: ["--import", "tsx"],
        env: {
          ...process.env,
          TEST_DB_NAME: dbName,
          WRITER: String(writer),
          TEST_REDIS_URI: writer ? `redis://127.0.0.1:${proxyPort}` : redis,
        },
        stdio: ["ignore", "ignore", "inherit", "ipc"],
      });
      children.push(child);
      const [msg] = (await once(child, "message", { signal: AbortSignal.timeout(30000) })) as [
        { port: number },
      ];
      return { child, port: msg.port };
    }
    const one = await start(true),
      two = await start(false);
    function connect(port: number, since: number) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=${since}`);
      sockets.push(ws);
      const frames: { seq: number; type: string; createdAt: string }[] = [];
      ws.on("message", (raw) => frames.push(JSON.parse(String(raw))));
      return { ws, frames };
    }
    const fans = Array.from({ length: 50 }, (_, i) => connect(i % 2 ? one.port : two.port, 0));
    await Promise.all(fans.map((f) => once(f.ws, "open")));
    async function bowl() {
      const done = once(one.child, "message", { signal: AbortSignal.timeout(5000) });
      one.child.send!({ action: "advance" });
      await done;
    }
    for (let n = 1; n <= 3; n++) {
      const seen = Promise.all(
        fans.map((f) => once(f.ws, "message", { signal: AbortSignal.timeout(5000) })),
      );
      await bowl();
      const messages = await seen;
      for (const [raw] of messages) {
        const ball = JSON.parse(String(raw));
        assert.equal(ball.seq, n);
        assert.ok(Date.now() - Date.parse(ball.createdAt) < 1000);
      }
    }
    // fans[1] is connected to the writer, then reconnects to the other hub.
    fans[1].ws.terminate();
    for (let n = 4; n <= 5; n++) {
      const seen = once(fans[0].ws, "message", { signal: AbortSignal.timeout(5000) });
      await bowl();
      assert.equal(JSON.parse(String((await seen)[0])).seq, n);
    }
    const replay = connect(two.port, 3);
    await once(replay.ws, "open");
    while (replay.frames.length < 2)
      await once(replay.ws, "message", { signal: AbortSignal.timeout(5000) });
    assert.deepEqual(
      replay.frames.map((x) => x.seq),
      [4, 5],
    );
    while (fans[2].frames.length < 5 || fans[3].frames.length < 5)
      await new Promise((r) => setTimeout(r, 10));
    const live = once(replay.ws, "message", { signal: AbortSignal.timeout(5000) });
    const followerSix = once(fans[2].ws, "message", { signal: AbortSignal.timeout(5000) });
    const writerSix = once(fans[3].ws, "message", { signal: AbortSignal.timeout(5000) });
    await bowl();
    assert.equal(JSON.parse(String((await live)[0])).seq, 6);
    assert.equal(JSON.parse(String((await followerSix)[0])).seq, 6);
    assert.equal(JSON.parse(String((await writerSix)[0])).seq, 6);
    const chat = once(fans[2].ws, "message", { signal: AbortSignal.timeout(5000) });
    // Use a socket on the writer for a chat event from the secondary.
    const writerChat = once(fans[3].ws, "message", { signal: AbortSignal.timeout(5000) });
    two.child.send!({ action: "chat" });
    assert.equal(JSON.parse(String((await chat)[0])).type, "chat");
    assert.equal(JSON.parse(String((await writerChat)[0])).type, "chat");

    const writerClosed = once(fans[3].ws, "close", { signal: AbortSignal.timeout(10000) });
    const remoteClosed = once(replay.ws, "close", { signal: AbortSignal.timeout(15000) });
    blocked = true;
    for (const socket of proxySockets) socket.destroy();
    await writerClosed;
    await bowl();
    await bowl();
    const rejected = connect(one.port, 6);
    const [code] = await once(rejected.ws, "close", { signal: AbortSignal.timeout(5000) });
    assert.equal(code, 1013);
    blocked = false;
    await remoteClosed;
    let ready = false;
    for (let i = 0; i < 100 && !ready; i++) {
      const response = once(one.child, "message", { signal: AbortSignal.timeout(5000) });
      one.child.send!({ action: "ready" });
      const [state] = (await response) as [{ ready: boolean }];
      ready = state.ready;
      if (!ready) await new Promise((r) => setTimeout(r, 100));
    }
    assert.ok(ready, "writer relay recovered");
    const resumed = connect(two.port, 6);
    await once(resumed.ws, "open");
    while (resumed.frames.length < 2)
      await once(resumed.ws, "message", { signal: AbortSignal.timeout(5000) });
    assert.deepEqual(
      resumed.frames.map((x) => x.seq),
      [7, 8],
    );
    const next = once(resumed.ws, "message", { signal: AbortSignal.timeout(5000) });
    await bowl();
    assert.equal(JSON.parse(String((await next)[0])).seq, 9);
  },
);
