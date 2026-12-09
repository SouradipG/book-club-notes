import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { bookKeys, fetchBook } from "../api/books";
import { ApiError } from "../api/client";
import { QueryState } from "../components/QueryState";
import { NotesSection } from "../features/notes/NotesSection";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { CategoryTag } from "./BookListPage";
import { NotFoundPage } from "./NotFoundPage";

export function BookPage() {
  const { bookId = "" } = useParams();
  const book = useQuery({
    queryKey: bookKeys.detail(bookId),
    queryFn: ({ signal }) => fetchBook(bookId, signal),
  });
  useDocumentTitle(book.data?.title ?? "");

  if (book.error instanceof ApiError && book.error.code === "BOOK_NOT_FOUND") {
    return (
      <NotFoundPage
        title="Book not found"
        message="We don't have a book at this address."
      />
    );
  }

  return (
    <>
      <p>
        <Link to="/">Back to all books</Link>
      </p>
      <QueryState query={book} label="book">
        {(b) => (
          <article>
            <header className="book-header">
              <h1>{b.title}</h1>
              <p className="muted">
                {b.author} <CategoryTag category={b.category} />
              </p>
              <p>{b.description}</p>
            </header>
            {/* Keyed by book: switching books starts with fresh note state and drafts. */}
            <NotesSection key={b.id} bookId={b.id} />
          </article>
        )}
      </QueryState>
    </>
  );
}
