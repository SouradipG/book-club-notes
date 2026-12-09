import type { Db } from "mongodb";
import { aiUsageCollection } from "../../db/collections";
import { isDuplicateKeyError } from "../../db/indexes";

const UNIQUE_INDEX = "ai_usage_reader_day_unique";

export interface UsageRepo {
  /**
   * Take one of today's summaries if fewer than `limit` are used. Atomic: two
   * requests at the same moment can never both take the last one.
   */
  reserve(
    readerId: string,
    day: string,
    limit: number,
    expiresAt: Date,
  ): Promise<boolean>;
  /** Give one back (never below zero). */
  release(readerId: string, day: string): Promise<void>;
  used(readerId: string, day: string): Promise<number>;
}

export function createUsageRepo(db: Db): UsageRepo {
  const usage = aiUsageCollection(db);
  return {
    async reserve(readerId, day, limit, expiresAt) {
      // Matches only a day with room left; adds 1, or creates the day at 1.
      const filter = { readerId, day, count: { $lt: limit } };
      try {
        await usage.updateOne(
          filter,
          { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
          { upsert: true },
        );
        return true;
      } catch (err) {
        // The day exists but didn't match, so the upsert tried to create a
        // second record and the unique index refused: either the day is full,
        // or two first requests of the day raced. Retry without the upsert:
        // the same atomic condition decides.
        if (!isDuplicateKeyError(err, UNIQUE_INDEX)) throw err;
      }
      const retry = await usage.updateOne(filter, { $inc: { count: 1 } });
      return retry.matchedCount === 1;
    },

    async release(readerId, day) {
      await usage.updateOne(
        { readerId, day, count: { $gt: 0 } },
        { $inc: { count: -1 } },
      );
    },

    async used(readerId, day) {
      return (await usage.findOne({ readerId, day }))?.count ?? 0;
    },
  };
}
