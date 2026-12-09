import type { Progress } from "@bcn/shared";
import type { ProgressDoc } from "../../db/collections";
import { AppError } from "../../errors/AppError";
import type { BooksService } from "../books/books.service";
import type { ProgressRepo } from "./progress.repo";

export interface ProgressService {
  getProgress(readerId: string, bookId: string): Promise<Progress>;
  saveProgress(
    readerId: string,
    bookId: string,
    positionSec: number,
    clientTs: number,
  ): Promise<{ progress: Progress; applied: boolean }>;
}

export interface ProgressServiceDeps {
  repo: ProgressRepo;
  books: Pick<BooksService, "assertBookExists">;
  now?: () => Date;
}

/**
 * How far ahead of the server clock a clientTs may be. Every visitor shares one
 * demo reader, so a single far-future clientTs (a bad request, or a phone whose
 * clock is wrong) would otherwise win every later comparison and freeze the
 * position for everyone. Five minutes allows ordinary clock drift.
 */
export const MAX_CLIENT_TS_AHEAD_MS = 5 * 60 * 1000;

export const CLIENT_TS_AHEAD_MESSAGE =
  "clientTs can't be more than 5 minutes ahead of the server clock.";

const NOTHING_SAVED: Progress = { positionSec: 0, updatedAt: null };

const toProgress = (doc: ProgressDoc | null): Progress =>
  doc
    ? { positionSec: doc.positionSec, updatedAt: doc.updatedAt.toISOString() }
    : NOTHING_SAVED;

export function createProgressService({
  repo,
  books,
  now = () => new Date(),
}: ProgressServiceDeps): ProgressService {
  return {
    async getProgress(readerId, bookId) {
      await books.assertBookExists(bookId);
      return toProgress(await repo.get(readerId, bookId));
    },

    async saveProgress(readerId, bookId, positionSec, clientTs) {
      const serverNow = now();
      if (clientTs > serverNow.getTime() + MAX_CLIENT_TS_AHEAD_MS) {
        throw new AppError(
          400,
          "VALIDATION_ERROR",
          CLIENT_TS_AHEAD_MESSAGE,
          "clientTs",
        );
      }
      await books.assertBookExists(bookId);
      const applied = await repo.saveIfNewer(
        readerId,
        bookId,
        positionSec,
        clientTs,
        serverNow,
      );
      // Return what is stored either way, so a client whose save was ignored
      // learns the newer position.
      return {
        progress: toProgress(await repo.get(readerId, bookId)),
        applied,
      };
    },
  };
}
