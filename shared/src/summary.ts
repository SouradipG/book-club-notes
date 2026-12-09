import type { ErrorBody } from "./errors";

/**
 * The AI summary contract, shared by the API and the web app.
 *
 * POST /api/books/:bookId/summary (no body). Failures before anything is
 * generated are ordinary JSON errors ({ error: { code, message, field } }).
 * Once the first bullet is ready the response is 200 with
 * Content-Type SUMMARY_CONTENT_TYPE: one JSON SummaryEvent per line
 * ("bullet" events, then exactly one "done" or "error").
 *
 * GET /api/summary/usage returns SummaryUsageResponse.
 */

/** Summaries per day, shared by the whole app (one demo reader). */
export const SUMMARY_DAILY_LIMIT = 10;
/** Enforced by the server whatever the model returns. */
export const SUMMARY_MAX_BULLETS = 5;
export const SUMMARY_MAX_BULLET_CHARS = 240;
export const SUMMARY_CONTENT_TYPE = "application/x-ndjson";

export interface SummaryUsage {
  /** False when the server has no Gemini API key. */
  configured: boolean;
  limit: number;
  used: number;
  remaining: number;
  /** When today's allowance resets (ISO 8601, UTC). */
  resetsAt: string;
}

export interface SummaryUsageResponse {
  usage: SummaryUsage;
}

export type SummaryEvent =
  | { type: "bullet"; text: string }
  | {
      type: "done";
      /** Notes sent to the model, and the book's total (the newest are sent if there are many). */
      notesUsed: number;
      notesTotal: number;
      usage: SummaryUsage;
    }
  | { type: "error"; error: ErrorBody["error"]; usage: SummaryUsage };
