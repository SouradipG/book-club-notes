import type { Db } from "mongodb";
import { type ProgressDoc, progressCollection } from "../../db/collections";
import { isDuplicateKeyError } from "../../db/indexes";

const UNIQUE_INDEX = "progress_reader_book_unique";

export interface ProgressRepo {
  get(readerId: string, bookId: string): Promise<ProgressDoc | null>;
  /**
   * Store the position unless a save with the same or a later clientTs is
   * already stored. Returns whether this save was applied.
   */
  saveIfNewer(
    readerId: string,
    bookId: string,
    positionSec: number,
    clientTs: number,
    now: Date,
  ): Promise<boolean>;
}

export function createProgressRepo(db: Db): ProgressRepo {
  const progress = progressCollection(db);
  return {
    get: (readerId, bookId) => progress.findOne({ readerId, bookId }),

    async saveIfNewer(readerId, bookId, positionSec, clientTs, now) {
      // The filter only matches a record that is OLDER than this save.
      const filter = { readerId, bookId, clientTs: { $lt: clientTs } };
      const update = { $set: { positionSec, clientTs, updatedAt: now } };

      try {
        // Updates an older record, or inserts the first one.
        await progress.updateOne(filter, update, { upsert: true });
        return true;
      } catch (err) {
        // A record exists that the filter didn't match (it's the same age or
        // newer), so the upsert tried to insert a second one and the unique
        // index refused. This also happens when two first saves race.
        if (!isDuplicateKeyError(err, UNIQUE_INDEX)) throw err;
      }
      // The record definitely exists now: apply this save only if it is still
      // newer. Same atomic condition, no upsert, no read-then-write.
      const result = await progress.updateOne(filter, update);
      return result.matchedCount === 1;
    },
  };
}
