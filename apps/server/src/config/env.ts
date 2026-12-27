import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  JWT_SECRET: z.string().trim().min(32),
  GROQ_API_KEY: z.string().trim().optional(),
  REDIS_URL: z.string().trim().optional(),
  SIMULATOR_ENABLED: z.enum(["true", "false"]).default("true"),
  VAPID_PUBLIC_KEY: z.string().trim().optional(),
  VAPID_PRIVATE_KEY: z.string().trim().optional(),
  VAPID_SUBJECT: z.string().trim().optional(),
  MONGODB_URI: z
    .string()
    .min(1)
    .refine((value) => /^mongodb(\+srv)?:\/\//.test(value), "Must be a MongoDB connection URI"),
  CLIENT_ORIGIN: z.url().default("http://localhost:3000"),
});

export function readEnv(env: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    // Avoid logging environment values, which can contain credentials.
    throw new Error(
      `Invalid environment configuration: ${result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(", ")}`,
    );
  }
  return result.data;
}
