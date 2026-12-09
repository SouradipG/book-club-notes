/** API data shapes shared by the server and the web client. */

export const BOOK_CATEGORIES = ["fiction", "nonfiction"] as const;
export type BookCategory = (typeof BOOK_CATEGORIES)[number];

/** Values accepted by the book list's `?category=` filter. */
export const BOOK_FILTERS = ["all", ...BOOK_CATEGORIES] as const;
export type BookFilter = (typeof BOOK_FILTERS)[number];

export interface Book {
  /** Readable, URL-safe id, e.g. "walden". */
  id: string;
  title: string;
  author: string;
  category: BookCategory;
  description: string;
  /** Same-origin path to the intro video. */
  videoUrl: string;
}

export interface BookListResponse {
  books: Book[];
}

export interface BookResponse {
  book: Book;
}

/**
 * Upper bound for any video position (pins and saved progress), in seconds.
 * The server doesn't know each video's length; this only rejects absurd values.
 */
export const MAX_VIDEO_POSITION_SEC = 24 * 60 * 60;

export interface Note {
  id: string;
  bookId: string;
  text: string;
  /** Video time this note is pinned to, in seconds, or null if not pinned. */
  pinnedAtSec: number | null;
  /** ISO 8601 timestamps. */
  createdAt: string;
  updatedAt: string;
}

export interface CreateNoteRequest {
  text: string;
  pinnedAtSec?: number | null;
}

/** At least one field must be present. `pinnedAtSec: null` removes the pin. */
export interface UpdateNoteRequest {
  text?: string;
  pinnedAtSec?: number | null;
}

export interface NoteListResponse {
  /** Pinned notes first in video order, then the rest newest first. */
  notes: Note[];
}

export interface NoteResponse {
  note: Note;
}

/** Optional request header that makes note creation safe to retry. */
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

export interface Progress {
  positionSec: number;
  /** ISO 8601, or null if nothing has been saved yet. */
  updatedAt: string | null;
}

export interface SaveProgressRequest {
  positionSec: number;
  /**
   * Client time of the save (ms since epoch). Saves older than the stored one
   * are ignored, so out-of-order requests can't move the position backwards.
   */
  clientTs: number;
}

export interface ProgressResponse {
  progress: Progress;
}

export interface SaveProgressResponse {
  progress: Progress;
  /** False when the save was older than the stored one and was ignored. */
  applied: boolean;
}
