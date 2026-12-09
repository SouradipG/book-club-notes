import { BOOK_FILTERS } from "@bcn/shared";
import { z } from "zod";
import { bookNotFound } from "../../errors/AppError";

export const BookListQuery = z.strictObject({
  category: z
    .enum(BOOK_FILTERS, {
      error: `category must be one of: ${BOOK_FILTERS.join(", ")}.`,
    })
    .default("all"),
});

/** Lowercase words joined by single hyphens, e.g. "pride-and-prejudice". */
const BOOK_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BOOK_ID_MAX_LENGTH = 64;

/**
 * To a reader, a malformed book id and an unknown one are the same thing, so
 * both are 404 BOOK_NOT_FOUND. Checking the shape first also means arbitrary
 * input never reaches a query.
 */
export function parseBookId(raw: string): string {
  if (raw.length > BOOK_ID_MAX_LENGTH || !BOOK_ID_PATTERN.test(raw))
    throw bookNotFound();
  return raw;
}
