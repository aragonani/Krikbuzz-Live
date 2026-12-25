import "dotenv/config";
import { readEnv } from "../config/env";
import { connectDatabase, disconnectDatabase } from "../config/database";
import { logger } from "../lib/logger";
import { seedAccounts } from "../modules/users/seedAccounts";

async function seed() {
  const env = readEnv(process.env);
  await connectDatabase(env.MONGODB_URI);
  await seedAccounts(process.env.SEED_FAN_PASSWORD, process.env.SEED_ADMIN_PASSWORD);
  logger.info("Test accounts ready. Existing credentials were preserved.");
}

seed()
  .catch(() => {
    logger.error(
      "Seed failed. Check MongoDB, JWT_SECRET, the two distinct seed passwords and existing account roles.",
    );
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
