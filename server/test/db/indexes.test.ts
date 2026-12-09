import { describe, expect, it } from "vitest";
import { notesCollection, progressCollection } from "../../src/db/collections";
import { ensureIndexes } from "../../src/db/indexes";
import { useTestApp } from "../helpers";

const ctx = useTestApp(); // runs ensureIndexes once, like server start

describe("ensureIndexes", () => {
  it("creates the unique indexes the app relies on", async () => {
    const notes = await notesCollection(ctx.db).indexes();
    expect(notes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "notes_by_reader_book",
          key: { readerId: 1, bookId: 1, createdAt: -1 },
        }),
        expect.objectContaining({
          name: "notes_idempotency_key_unique",
          key: { readerId: 1, idempotencyKey: 1 },
          unique: true,
          partialFilterExpression: { idempotencyKey: { $type: "string" } },
        }),
      ]),
    );

    const progress = await progressCollection(ctx.db).indexes();
    expect(progress).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "progress_reader_book_unique",
          key: { readerId: 1, bookId: 1 },
          unique: true,
        }),
      ]),
    );
  });

  it("is safe to run again", async () => {
    await expect(ensureIndexes(ctx.db)).resolves.toBeUndefined();
    await expect(ensureIndexes(ctx.db)).resolves.toBeUndefined();
  });
});
