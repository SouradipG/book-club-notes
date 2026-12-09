import type { BookCategory } from "@bcn/shared";
import type { Collection, Db, ObjectId } from "mongodb";

/** Stored shape of a book. The catalog is shared, so it has no readerId. */
export interface BookDoc {
  _id: string;
  title: string;
  author: string;
  category: BookCategory;
  description: string;
  videoUrl: string;
}

export interface NoteDoc {
  _id: ObjectId;
  readerId: string;
  bookId: string;
  /** NFC-normalised and trimmed. */
  text: string;
  pinnedAtSec: number | null;
  /** Present only when the create request sent an Idempotency-Key. */
  idempotencyKey?: string;
  /** Hash of the original create request, to detect a key reused for different content. */
  idempotencyFingerprint?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProgressDoc {
  readerId: string;
  bookId: string;
  positionSec: number;
  /** Client time of the save that produced this state (ms since epoch). */
  clientTs: number;
  updatedAt: Date;
}

export const booksCollection = (db: Db): Collection<BookDoc> =>
  db.collection<BookDoc>("books");

export const notesCollection = (db: Db): Collection<NoteDoc> =>
  db.collection<NoteDoc>("notes");

export const progressCollection = (db: Db): Collection<ProgressDoc> =>
  db.collection<ProgressDoc>("progress");
