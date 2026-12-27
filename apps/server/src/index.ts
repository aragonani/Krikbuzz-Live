import "dotenv/config";
import { connectDatabase, disconnectDatabase, databaseConnected } from "./config/database";
import { logger } from "./lib/logger";
import { createApp } from "./app";
import { readEnv } from "./config/env";
import { startDemo } from "./modules/matches/simulator";
import { attachMatchHub } from "./modules/matches/hub";
import { startCommentary } from "./modules/ai/commentary";
import { startSummaries } from "./modules/ai/summary";
import { startPush } from "./modules/notifications/push";
import { createRelay } from "./modules/matches/redisRelay";

let phase = "env";

function redactMessage(message: string) {
  return message.replace(/(?:mongodb(?:\+srv)?|rediss?):\/\/[^\s]+/gi, "[redacted-uri]");
}

async function main() {
  const env = readEnv(process.env);
  phase = "mongodb";
  await connectDatabase(env.MONGODB_URI);
  logger.info("Connected to MongoDB");
  if (!env.GROQ_API_KEY)
    logger.warn("Using local commentary, match questions and the basic chat filter without Groq");
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  const isWriter = env.SIMULATOR_ENABLED === "true";
  phase = "push";
  const stopPush =
    isWriter && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
      ? startPush(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
      : undefined;
  phase = "redis";
  const relay = env.REDIS_URL ? await createRelay(env.REDIS_URL) : undefined;
  phase = "http";
  const server = createApp(
    env.CLIENT_ORIGIN,
    env.JWT_SECRET,
    env.GROQ_API_KEY,
    VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT ? VAPID_PUBLIC_KEY : undefined,
    isWriter,
    () => databaseConnected() && (!relay || relay.isReady()),
  ).listen(env.PORT);
  phase = "hub";
  const stopHub = attachMatchHub(server, relay);
  phase = "workers";
  const stopSummaries = isWriter && startSummaries(env.GROQ_API_KEY);
  const stopCommentary = isWriter && startCommentary(env.GROQ_API_KEY);
  const stopDemo = isWriter ? startDemo() : () => Promise.resolve();
  phase = "ready";
  server.once("listening", () => logger.info({ port: env.PORT }, "API listening"));
  const shutdown = () => {
    const drained = stopDemo();
    if (stopCommentary) stopCommentary();
    stopHub();
    if (stopSummaries) stopSummaries();
    stopPush?.();
    void relay?.close();
    server.close(() => {
      void drained.then(disconnectDatabase).finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

main().catch((error: unknown) => {
  // Connection errors may include credentials, so redact URIs before logging.
  if (error instanceof Error && error.message.startsWith("Invalid environment")) {
    logger.error(error.message);
  } else {
    logger.error(
      {
        phase,
        name: error instanceof Error ? error.name : undefined,
        message: error instanceof Error ? redactMessage(error.message) : undefined,
      },
      "Failed to start API",
    );
  }
  process.exit(1);
});
