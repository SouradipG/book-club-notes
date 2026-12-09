import type { Note } from "@bcn/shared";
import { ObjectId } from "mongodb";
import type { NoteDoc } from "../../db/collections";
import { isDuplicateKeyError } from "../../db/indexes";
import { AppError } from "../../errors/AppError";
import type { BooksService } from "../books/books.service";
import type { NoteChanges, NotesRepo } from "./notes.repo";
import {
  createFingerprint,
  orderNotes,
  requireValidNoteText,
  toNote,
} from "./notes.rules";

const IDEMPOTENCY_INDEX = "notes_idempotency_key_unique";

const noteNotFound = () =>
  new AppError(404, "NOT_FOUND", "Note not found.", "noteId");

export interface CreateNoteInput {
  readerId: string;
  bookId: string;
  text: string | null | undefined;
  pinnedAtSec: number | null | undefined;
  idempotencyKey: string | undefined;
}

export interface UpdateNoteInput {
  readerId: string;
  bookId: string;
  noteId: ObjectId;
  text: string | undefined;
  pinnedAtSec: number | null | undefined;
}

export interface NotesService {
  listNotes(readerId: string, bookId: string): Promise<Note[]>;
  /** `replayed` is true when an earlier request with the same Idempotency-Key created it. */
  createNote(
    input: CreateNoteInput,
  ): Promise<{ note: Note; replayed: boolean }>;
  updateNote(input: UpdateNoteInput): Promise<Note>;
  deleteNote(readerId: string, bookId: string, noteId: ObjectId): Promise<void>;
}

export interface NotesServiceDeps {
  repo: NotesRepo;
  books: Pick<BooksService, "assertBookExists">;
  now?: () => Date;
}

export function createNotesService({
  repo,
  books,
  now = () => new Date(),
}: NotesServiceDeps): NotesService {
  return {
    async listNotes(readerId, bookId) {
      await books.assertBookExists(bookId);
      return orderNotes(await repo.listForBook(readerId, bookId)).map(toNote);
    },

    async createNote({
      readerId,
      bookId,
      text: rawText,
      pinnedAtSec,
      idempotencyKey,
    }) {
      await books.assertBookExists(bookId);
      const text = requireValidNoteText(rawText);
      const pin = pinnedAtSec ?? null;
      const timestamp = now();
      const fingerprint = idempotencyKey
        ? createFingerprint(bookId, text, pin)
        : undefined;

      const doc: NoteDoc = {
        _id: new ObjectId(),
        readerId,
        bookId,
        text,
        pinnedAtSec: pin,
        createdAt: timestamp,
        updatedAt: timestamp,
        ...(idempotencyKey && fingerprint
          ? { idempotencyKey, idempotencyFingerprint: fingerprint }
          : {}),
      };

      try {
        await repo.insert(doc);
        return { note: toNote(doc), replayed: false };
      } catch (err) {
        // The unique index rejected a second note with this key: this is a retry
        // (double tap, network retry). Return the note the first request created.
        if (!idempotencyKey || !isDuplicateKeyError(err, IDEMPOTENCY_INDEX))
          throw err;
        const existing = await repo.findByIdempotencyKey(
          readerId,
          idempotencyKey,
        );
        if (!existing) throw err; // deleted in between: vanishingly rare, surfaces as 500
        if (existing.idempotencyFingerprint !== fingerprint) {
          throw new AppError(
            409,
            "IDEMPOTENCY_KEY_REUSED",
            "This Idempotency-Key was already used to create a different note.",
            "Idempotency-Key",
          );
        }
        return { note: toNote(existing), replayed: true };
      }
    },

    async updateNote({ readerId, bookId, noteId, text, pinnedAtSec }) {
      await books.assertBookExists(bookId);
      const changes: NoteChanges = { updatedAt: now() };
      if (text !== undefined) changes.text = requireValidNoteText(text);
      if (pinnedAtSec !== undefined) changes.pinnedAtSec = pinnedAtSec;

      const updated = await repo.update(readerId, bookId, noteId, changes);
      if (!updated) throw noteNotFound();
      return toNote(updated);
    },

    async deleteNote(readerId, bookId, noteId) {
      await books.assertBookExists(bookId);
      if (!(await repo.delete(readerId, bookId, noteId))) throw noteNotFound();
    },
  };
}
