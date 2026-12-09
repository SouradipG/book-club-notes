import { createHash } from "node:crypto";
import { MAX_NOTE_CHARS, type Note, validateNoteText } from "@bcn/shared";
import type { NoteDoc } from "../../db/collections";
import { AppError } from "../../errors/AppError";

/** Small, pure business rules for notes, each testable on its own. */

/** Apply the shared text rules; returns the normalised text to store. */
export function requireValidNoteText(raw: string | null | undefined): string {
  const result = validateNoteText(raw);
  if (result.ok) return result.text;
  if (result.code === "NOTE_EMPTY") {
    throw new AppError(400, "NOTE_EMPTY", "Note text can't be empty.", "text");
  }
  const message =
    result.length > MAX_NOTE_CHARS
      ? `Note text can be at most ${MAX_NOTE_CHARS.toLocaleString("en-US")} characters (this one has ${result.length.toLocaleString("en-US")}).`
      : "Note text is too long.";
  throw new AppError(400, "NOTE_TOO_LONG", message, "text");
}

type Orderable = Pick<NoteDoc, "_id" | "pinnedAtSec" | "createdAt">;

/**
 * Pinned notes first, in video order (ties: oldest first); then unpinned notes,
 * newest first. Ties on time fall back to the id, so the order is total and stable.
 */
export function compareNotes(a: Orderable, b: Orderable): number {
  const aPinned = a.pinnedAtSec !== null;
  const bPinned = b.pinnedAtSec !== null;
  if (aPinned !== bPinned) return aPinned ? -1 : 1;

  const idOrder = a._id.toHexString().localeCompare(b._id.toHexString());
  if (aPinned && bPinned) {
    return (
      (a.pinnedAtSec as number) - (b.pinnedAtSec as number) ||
      a.createdAt.getTime() - b.createdAt.getTime() ||
      idOrder
    );
  }
  return b.createdAt.getTime() - a.createdAt.getTime() || -idOrder;
}

export const orderNotes = <T extends Orderable>(notes: readonly T[]): T[] =>
  [...notes].sort(compareNotes);

/**
 * Identifies what a create request asked for, so a replay with the same
 * Idempotency-Key can be told apart from the key being reused for other content.
 */
export function createFingerprint(
  bookId: string,
  text: string,
  pinnedAtSec: number | null,
): string {
  return createHash("sha256")
    .update(JSON.stringify([bookId, text, pinnedAtSec]))
    .digest("hex");
}

/** Public shape: no readerId, no idempotency internals. */
export const toNote = (doc: NoteDoc): Note => ({
  id: doc._id.toHexString(),
  bookId: doc.bookId,
  text: doc.text,
  pinnedAtSec: doc.pinnedAtSec,
  createdAt: doc.createdAt.toISOString(),
  updatedAt: doc.updatedAt.toISOString(),
});
