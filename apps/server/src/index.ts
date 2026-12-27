import "dotenv/config";
import { connectDatabase, disconnectDatabase } from "./config/database";
import { logger } from "./lib/logger";
import { createApp } from "./app";
import { readEnv } from "./config/env";
import { startDemo } from "./modules/matches/simulator";
import { attachMatchHub } from "./modules/matches/hub";

async function main() {
  const env = readEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  logger.info("Connected to MongoDB");
  if (!env.GROQ_API_KEY)
    logger.warn("Fan chat is using the basic local filter without AI moderation");
  const server = createApp(env.CLIENT_ORIGIN, env.JWT_SECRET, env.GROQ_API_KEY).listen(env.PORT);
  const stopHub = attachMatchHub(server);
  const stopDemo = startDemo();
  server.once("listening", () => logger.info({ port: env.PORT }, "API listening"));
  const shutdown = () => {
    const drained = stopDemo();
    stopHub();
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
