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
