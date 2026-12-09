import type { Db, ObjectId } from "mongodb";
import { type NoteDoc, notesCollection } from "../../db/collections";

export type NoteChanges = Partial<Pick<NoteDoc, "text" | "pinnedAtSec">> & {
  updatedAt: Date;
};

/**
 * Data access for notes. Every query is scoped by readerId (and bookId), so a
 * reader can only ever see or change their own notes on the book in the URL.
 */
export interface NotesRepo {
  /** @throws MongoServerError 11000 if the Idempotency-Key was already used. */
  insert(doc: NoteDoc): Promise<void>;
  findByIdempotencyKey(readerId: string, key: string): Promise<NoteDoc | null>;
  listForBook(readerId: string, bookId: string): Promise<NoteDoc[]>;
  /** Single atomic update; returns the updated note, or null if it doesn't exist. */
  update(
    readerId: string,
    bookId: string,
    id: ObjectId,
    changes: NoteChanges,
  ): Promise<NoteDoc | null>;
  /** Returns false if there was no such note. */
  delete(readerId: string, bookId: string, id: ObjectId): Promise<boolean>;
}

export function createNotesRepo(db: Db): NotesRepo {
  const notes = notesCollection(db);
  return {
    async insert(doc) {
      await notes.insertOne(doc);
    },
    findByIdempotencyKey: (readerId, key) =>
      notes.findOne({ readerId, idempotencyKey: key }),
    listForBook: (readerId, bookId) =>
      notes.find({ readerId, bookId }).toArray(),
    update: (readerId, bookId, id, changes) =>
      notes.findOneAndUpdate(
        { _id: id, readerId, bookId },
        { $set: changes },
        { returnDocument: "after" },
      ),
    async delete(readerId, bookId, id) {
      const result = await notes.deleteOne({ _id: id, readerId, bookId });
      return result.deletedCount === 1;
    },
  };
}
