import type { ErrorCode } from "@bcn/shared";

/**
 * An expected, client-facing failure. Anything thrown that is NOT an AppError
 * (or a recognised framework/DB error) becomes a 500 INTERNAL_ERROR, and its
 * message never reaches the client.
 */
export class AppError extends Error {
  override name = "AppError";
  readonly status: number;
  readonly code: ErrorCode;
  readonly field: string | null;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    field: string | null = null,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export const bookNotFound = (): AppError =>
  new AppError(404, "BOOK_NOT_FOUND", "Book not found.", "bookId");
