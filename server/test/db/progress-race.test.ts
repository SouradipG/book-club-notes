import type { Collection, Db } from "mongodb";
import { describe, expect, it } from "vitest";
import { type ProgressDoc, progressCollection } from "../../src/db/collections";
import { createProgressRepo } from "../../src/modules/progress/progress.repo";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

const READER = "demo-reader";
const BOOK = "walden";

/**
 * Reproduces, deterministically, the race between two FIRST saves for a book.
 *
 * In the real race, our upsert checks for an older record, finds none, and
 * tries to insert; meanwhile a competing save inserts first, so our insert hits
 * the unique index. Over HTTP against a fast local database that interleaving
 * is too rare to test reliably, so this wraps the REAL collection and, on the
 * first upsert, (1) lets the competitor's insert land and (2) performs our
 * insert for real. MongoDB's real unique index raises the real E11000, and the
 * repo code under test handles it unmodified.
 */
function dbWhereFirstUpsertLosesTo(
  competitor: Omit<ProgressDoc, "readerId" | "bookId">,
): Db {
  const real = progressCollection(ctx.db);
  let raced = false;

  const racing = new Proxy(real, {
    get(target, prop) {
      if (prop === "updateOne") {
        return async (
          ...args: Parameters<Collection<ProgressDoc>["updateOne"]>
        ) => {
          const [filter, update, options] = args;
          if (options?.upsert && !raced) {
            raced = true;
            await target.insertOne({
              readerId: READER,
              bookId: BOOK,
              ...competitor,
            });
            const ours = (
              update as { $set: Omit<ProgressDoc, "readerId" | "bookId"> }
            ).$set;
            // What the server's upsert does once it has decided to insert:
            await target.insertOne({ readerId: READER, bookId: BOOK, ...ours });
          }
          return target.updateOne(filter, update, options);
        };
      }
      const value = Reflect.get(target, prop, target) as unknown;
      return typeof value === "function"
        ? (value as () => unknown).bind(target)
        : value;
    },
  });

  return { collection: () => racing } as unknown as Db;
}

const stored = () => progressCollection(ctx.db).find().toArray();

describe("progress saves racing for the first record", () => {
  it("applies our save when the competing first save was OLDER", async () => {
    const repo = createProgressRepo(
      dbWhereFirstUpsertLosesTo({
        positionSec: 1,
        clientTs: 100,
        updatedAt: new Date(),
      }),
    );
    const applied = await repo.saveIfNewer(READER, BOOK, 2, 200, new Date());

    expect(applied).toBe(true);
    const docs = await stored();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ positionSec: 2, clientTs: 200 });
  });

  it("ignores our save when the competing first save was NEWER", async () => {
    const repo = createProgressRepo(
      dbWhereFirstUpsertLosesTo({
        positionSec: 3,
        clientTs: 300,
        updatedAt: new Date(),
      }),
    );
    const applied = await repo.saveIfNewer(READER, BOOK, 2, 200, new Date());

    expect(applied).toBe(false);
    const docs = await stored();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ positionSec: 3, clientTs: 300 });
  });
});
