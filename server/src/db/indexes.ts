import { type Db, MongoServerError } from "mongodb";
import {
  aiUsageCollection,
  notesCollection,
  progressCollection,
} from "./collections";

/**
 * Indexes that the app's correctness depends on, not just its speed. Uniqueness
 * is enforced by the database, never by "read, then write" in code.
 * createIndexes is idempotent, so this runs on every start.
 */
export async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    notesCollection(db).createIndexes([
      // Listing a reader's notes for a book.
      {
        key: { readerId: 1, bookId: 1, createdAt: -1 },
        name: "notes_by_reader_book",
      },
      // One note per (reader, Idempotency-Key): a retried create can't insert twice.
      {
        key: { readerId: 1, idempotencyKey: 1 },
        name: "notes_idempotency_key_unique",
        unique: true,
        partialFilterExpression: { idempotencyKey: { $type: "string" } },
      },
    ]),
    progressCollection(db).createIndexes([
      // Exactly one progress record per (reader, book).
      {
        key: { readerId: 1, bookId: 1 },
        name: "progress_reader_book_unique",
        unique: true,
      },
    ]),
    aiUsageCollection(db).createIndexes([
      // One counter per (reader, day): the daily limit is enforced atomically.
      {
        key: { readerId: 1, day: 1 },
        name: "ai_usage_reader_day_unique",
        unique: true,
      },
      // Old days are removed by MongoDB once expiresAt passes.
      { key: { expiresAt: 1 }, name: "ai_usage_ttl", expireAfterSeconds: 0 },
    ]),
  ]);
}

/** True for a duplicate-key error raised by the named unique index. */
export function isDuplicateKeyError(err: unknown, indexName: string): boolean {
  return (
    err instanceof MongoServerError &&
    err.code === 11000 &&
    err.message.includes(indexName)
  );
}
