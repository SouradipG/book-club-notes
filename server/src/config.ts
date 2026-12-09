import { z } from "zod";

/**
 * All configuration comes from environment variables and is read and validated
 * here, once. Invalid config fails fast at startup with a readable message.
 * (Spring equivalent: @ConfigurationProperties + @Validated.)
 */
/**
 * Stable and free for new API keys (checked against Google's models and pricing
 * pages, December 2026). Change it with GEMINI_MODEL.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

const EnvSchema = z.object({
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
  // Optional: without it the app works and the AI summary says it isn't set up.
  // An empty value (as in .env.example) counts as not set.
  GEMINI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : undefined)),
  GEMINI_MODEL: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9.-]{0,63}$/, "GEMINI_MODEL must be a model id")
    .default(DEFAULT_GEMINI_MODEL),
});

export interface Config {
  port: number;
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  mongodbUri: string;
  mongodbDb: string;
  trustProxyHops: number;
  /** Server-side only: never logged, never sent to the browser. */
  geminiApiKey: string | undefined;
  geminiModel: string;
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
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    mongodbUri: e.MONGODB_URI,
    mongodbDb: e.MONGODB_DB,
    trustProxyHops: e.TRUST_PROXY,
    geminiApiKey: e.GEMINI_API_KEY,
    geminiModel: e.GEMINI_MODEL,
  };
}
