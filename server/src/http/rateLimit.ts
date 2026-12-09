import type { RequestHandler } from "express";
import {
  rateLimit,
  type RateLimitExceededEventHandler,
} from "express-rate-limit";
import { AppError } from "../errors/AppError";

export interface RateLimitOptions {
  windowMs: number;
  /** Max API requests per client IP per window. */
  generalLimit: number;
  /** Max state-changing requests (POST/PUT/PATCH/DELETE) per client IP per window. */
  writeLimit: number;
  /**
   * Max AI summary requests per client IP per window. The 10-a-day allowance
   * is shared by every visitor, so this stops one visitor using it all up in
   * a few seconds.
   */
  summaryLimit: number;
}

/**
 * Generous for one person using the app (video progress saves every ~5 s are
 * ~12 writes a minute), tight enough to stop a script hammering the API.
 */
export const DEFAULT_RATE_LIMITS: RateLimitOptions = {
  windowMs: 60_000,
  generalLimit: 300,
  writeLimit: 120,
  summaryLimit: 3,
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Hand the rejection to the central error handler so 429s have the standard shape. */
const rejectWithStandardError: RateLimitExceededEventHandler = (
  _req,
  _res,
  next,
) => {
  next(
    new AppError(
      429,
      "RATE_LIMITED",
      "Too many requests. Please wait a moment and try again.",
    ),
  );
};

/**
 * In-memory counters: correct for a single process, per-instance on a
 * serverless host (a known limitation; see README).
 */
export function createRateLimiters(
  options: RateLimitOptions,
): RequestHandler[] {
  const common = {
    windowMs: options.windowMs,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rejectWithStandardError,
  } as const;

  return [
    rateLimit({ ...common, limit: options.generalLimit, identifier: "api" }),
    rateLimit({
      ...common,
      limit: options.writeLimit,
      identifier: "writes",
      skip: (req) => SAFE_METHODS.has(req.method),
    }),
  ];
}

/** Only on the summary endpoint, on top of the general and write limits. */
export function createSummaryRateLimiter(
  options: RateLimitOptions,
): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.summaryLimit,
    identifier: "summary",
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: rejectWithStandardError,
  });
}
