import type { Collection, Db } from "mongodb";
import { describe, expect, it } from "vitest";
import { type AiUsageDoc, aiUsageCollection } from "../../src/db/collections";
import { createUsageRepo } from "../../src/modules/summary/usage.repo";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

const READER = "demo-reader";
const DAY = "2026-12-09";
const EXPIRES = new Date("2026-12-12T00:00:00.000Z");

/**
 * Reproduces, deterministically, two FIRST summaries of the day racing (same
 * technique as progress-race.test.ts). On our first upsert, the competitor's
 * record lands first and then our insert runs for real, so MongoDB's real
 * unique index raises the real E11000 and the repo code handles it unmodified.
 */
function dbWhereFirstUpsertLosesTo(competitorCount: number): Db {
  const real = aiUsageCollection(ctx.db);
  let raced = false;
  const racing = new Proxy(real, {
    get(target, prop) {
      if (prop === "updateOne") {
        return async (
          ...args: Parameters<Collection<AiUsageDoc>["updateOne"]>
        ) => {
          const [filter, update, options] = args;
          if (options?.upsert && !raced) {
            raced = true;
            const base = { readerId: READER, day: DAY, expiresAt: EXPIRES };
            await target.insertOne({ ...base, count: competitorCount });
            // What the server's upsert does once it has decided to insert:
            await target.insertOne({ ...base, count: 1 });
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

const stored = () => aiUsageCollection(ctx.db).find().toArray();

describe("the first summaries of the day racing", () => {
  it("still takes a summary when the competitor left room", async () => {
    const repo = createUsageRepo(dbWhereFirstUpsertLosesTo(1));
    expect(await repo.reserve(READER, DAY, 10, EXPIRES)).toBe(true);
    const docs = await stored();
    expect(docs).toHaveLength(1);
    expect(docs[0]?.count).toBe(2);
  });

  it("refuses when the competitor took the last one", async () => {
    const repo = createUsageRepo(dbWhereFirstUpsertLosesTo(10));
    expect(await repo.reserve(READER, DAY, 10, EXPIRES)).toBe(false);
    expect((await stored())[0]?.count).toBe(10);
  });
});

describe("usage repo", () => {
  it("never gives back below zero", async () => {
    const repo = createUsageRepo(ctx.db);
    await repo.release(READER, DAY);
    expect(await repo.used(READER, DAY)).toBe(0);
    await repo.reserve(READER, DAY, 10, EXPIRES);
    await repo.release(READER, DAY);
    await repo.release(READER, DAY);
    expect(await repo.used(READER, DAY)).toBe(0);
  });
});
