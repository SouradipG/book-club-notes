import { z } from "zod";

/**
 * All configuration comes from environment variables and is read and validated
 * here, once. Invalid config fails fast at startup with a readable message.
 * (Spring equivalent: @ConfigurationProperties + @Validated.)
 */
const EnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  MONGODB_URI: z
    .string({ error: "MONGODB_URI is required" })
    .regex(
      /^mongodb(\+srv)?:\/\//,
      "MONGODB_URI must start with mongodb:// or mongodb+srv://",
    ),
  MONGODB_DB: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,63}$/, "MONGODB_DB must be a plain database name")
    .default("book-club-notes"),
  // Number of reverse proxies in front of the app (e.g. 1 on Vercel), so the
  // client IP used for rate limiting comes from X-Forwarded-For. 0 = none.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
});

export interface Config {
  nodeEnv: "development" | "test" | "production";
  port: number;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  mongodbUri: string;
  mongodbDb: string;
  trustProxyHops: number;
}

export class ConfigError extends Error {
  override name = "ConfigError";
}

/** Pure: takes the environment as a parameter so it can be tested directly. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = EnvSchema.safeParse(env);
  if (!result.success) {
    throw new ConfigError(
      `Invalid configuration:\n${z.prettifyError(result.error)}`,
    );
  }
  const e = result.data;
  return {
    nodeEnv: e.NODE_ENV,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    mongodbUri: e.MONGODB_URI,
    mongodbDb: e.MONGODB_DB,
    trustProxyHops: e.TRUST_PROXY,
  };
}
