import type { Progress } from "@bcn/shared";
import type { ProgressDoc } from "../../db/collections";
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
      await books.assertBookExists(bookId);
      const applied = await repo.saveIfNewer(
        readerId,
        bookId,
        positionSec,
        clientTs,
        now(),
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
