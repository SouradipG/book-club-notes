import {
  IDEMPOTENCY_KEY_HEADER,
  type Note,
  type NoteListResponse,
  type NoteResponse,
  type UpdateNoteRequest,
} from "@bcn/shared";
import { ApiError, apiFetch } from "./client";

export const noteKeys = {
  list: (bookId: string) => ["notes", bookId] as const,
};

const notesPath = (bookId: string) =>
  `/api/books/${encodeURIComponent(bookId)}/notes`;
const notePath = (bookId: string, noteId: string) =>
  `${notesPath(bookId)}/${encodeURIComponent(noteId)}`;

export async function fetchNotes(
  bookId: string,
  signal?: AbortSignal,
): Promise<Note[]> {
  const body = await apiFetch<NoteListResponse>(notesPath(bookId), {
    ...(signal ? { signal } : {}),
  });
  return body.notes;
}

/**
 * The Idempotency-Key makes a retry of the same save return the note the first
 * attempt created, instead of creating a duplicate.
 */
export async function createNote(
  bookId: string,
  text: string,
  idempotencyKey: string,
  pinnedAtSec: number | null = null,
): Promise<Note> {
  const body = await apiFetch<NoteResponse>(notesPath(bookId), {
    method: "POST",
    json: pinnedAtSec === null ? { text } : { text, pinnedAtSec },
    headers: { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey },
  });
  return body.note;
}

export async function updateNote(
  bookId: string,
  noteId: string,
  changes: UpdateNoteRequest,
): Promise<Note> {
  const body = await apiFetch<NoteResponse>(notePath(bookId, noteId), {
    method: "PATCH",
    json: changes,
  });
  return body.note;
}

/** A note that is already gone counts as deleted (e.g. a retried delete). */
export async function deleteNote(
  bookId: string,
  noteId: string,
): Promise<void> {
  try {
    await apiFetch<void>(notePath(bookId, noteId), { method: "DELETE" });
  } catch (err) {
    if (
      err instanceof ApiError &&
      err.status === 404 &&
      err.code === "NOT_FOUND"
    )
      return;
    throw err;
  }
}
