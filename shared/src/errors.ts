/**
 * The error contract shared by the API and the web client.
 * Every error response body is exactly: { "error": { code, message, field } }.
 * Codes are stable identifiers clients can switch on; messages are for humans.
 */
export const ERROR_CODES = [
  "BOOK_NOT_FOUND",
  "NOTE_EMPTY",
  "NOTE_TOO_LONG",
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "DATABASE_UNAVAILABLE",
  "MALFORMED_JSON",
  "PAYLOAD_TOO_LARGE",
  "RATE_LIMITED",
  "IDEMPOTENCY_KEY_REUSED",
  "INTERNAL_ERROR",
  // AI summary
  "AI_NOT_CONFIGURED",
  "NO_NOTES",
  "AI_LIMIT_REACHED",
  "AI_BUSY",
  "AI_UNAVAILABLE",
  "AI_REFUSED",
  "AI_TIMEOUT",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    /** The offending input field (e.g. "text"), or null when not field-specific. */
    field: string | null;
  };
}
