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

async function main() {
  const env = readEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  logger.info("Connected to MongoDB");
  if (!env.GROQ_API_KEY)
    logger.warn("Using local commentary, match questions and the basic chat filter without Groq");
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  const isWriter = env.SIMULATOR_ENABLED === "true";
  const stopPush =
    isWriter && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT
      ? startPush(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)
      : undefined;
  const relay = env.REDIS_URL ? await createRelay(env.REDIS_URL) : undefined;
  const server = createApp(
    env.CLIENT_ORIGIN,
    env.JWT_SECRET,
    env.GROQ_API_KEY,
    VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && VAPID_SUBJECT ? VAPID_PUBLIC_KEY : undefined,
    isWriter,
    () => databaseConnected() && (!relay || relay.isReady()),
  ).listen(env.PORT);
  const stopHub = attachMatchHub(server, relay);
  const stopSummaries = isWriter && startSummaries(env.GROQ_API_KEY);
  const stopCommentary = isWriter && env.GROQ_API_KEY && startCommentary(env.GROQ_API_KEY);
  const stopDemo = isWriter ? startDemo() : () => Promise.resolve();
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
  // Connection errors may include credentials, so print a generic message.
  logger.error(
    error instanceof Error && error.message.startsWith("Invalid environment")
      ? error.message
      : "Failed to start API or connect to MongoDB",
  );
  process.exit(1);
});
