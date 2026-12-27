import { connectDatabase, disconnectDatabase } from "../../config/database";
import { createApp } from "../../app";
import { createRelay } from "./redisRelay";
import { attachMatchHub } from "./hub";
import { advanceMatch } from "./simulator";
import { chatEvents } from "../chat/chat.routes";

async function main() {
  await connectDatabase(process.env.TEST_MONGODB_URI!, process.env.TEST_DB_NAME!);
  const relay = await createRelay(process.env.TEST_REDIS_URI!, process.env.TEST_DB_NAME!);
  const server = createApp(
    "http://localhost:3000",
    "fixture-secret",
    undefined,
    undefined,
    process.env.WRITER === "true",
  ).listen(0, "127.0.0.1");
  const stop = attachMatchHub(server, relay);
  server.on("listening", () => {
    const addr = server.address();
    if (addr && typeof addr !== "string") process.send?.({ port: addr.port });
  });
  process.on("message", async (msg: { action: string }) => {
    if (msg.action === "advance") {
      await advanceMatch("demo");
      process.send?.({ advanced: true });
    }
    if (msg.action === "ready") process.send?.({ ready: relay.isReady() });
    if (msg.action === "chat")
      chatEvents.emit("chat", {
        id: "message",
        matchId: "demo",
        userId: "fixture",
        name: "Fan",
        text: "hello",
        createdAt: new Date().toISOString(),
      });
    if (msg.action === "stop") {
      stop();
      server.close();
      await relay.close();
      await disconnectDatabase();
      process.exit(0);
    }
  });
}
void main().catch(() => process.exit(1));
