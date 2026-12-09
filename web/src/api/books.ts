import type {
  Book,
  BookFilter,
  BookListResponse,
  BookResponse,
} from "@bcn/shared";
import { apiFetch } from "./client";

export const bookKeys = {
  list: (filter: BookFilter) => ["books", filter] as const,
  detail: (bookId: string) => ["book", bookId] as const,
};

export async function fetchBooks(
  filter: BookFilter,
  signal?: AbortSignal,
): Promise<Book[]> {
  const query = new URLSearchParams({ category: filter });
  const body = await apiFetch<BookListResponse>(
    `/api/books?${query.toString()}`,
    {
      ...(signal ? { signal } : {}),
    },
  );
  return body.books;
}

export async function fetchBook(
  bookId: string,
  signal?: AbortSignal,
): Promise<Book> {
  const body = await apiFetch<BookResponse>(
    `/api/books/${encodeURIComponent(bookId)}`,
    {
      ...(signal ? { signal } : {}),
    },
  );
  return body.book;
}
