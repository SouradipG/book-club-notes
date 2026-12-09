import type { Book } from "@bcn/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { bookKeys, fetchBook } from "../api/books";
import { ApiError } from "../api/client";
import { QueryState } from "../components/QueryState";
import { NotesSection } from "../features/notes/NotesSection";
import {
  PlayerContext,
  useVideoProgress,
} from "../features/video/useVideoProgress";
import { VideoPlayer } from "../features/video/VideoPlayer";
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
      {/* Keyed by book: switching books starts with fresh video, note state and drafts. */}
      <QueryState query={book} label="book">
        {(b) => <BookDetail key={b.id} book={b} />}
      </QueryState>
    </>
  );
}

function BookDetail({ book }: { book: Book }) {
  const video = useVideoProgress(book.id);

  return (
    <PlayerContext.Provider value={video.player}>
      <article>
        <header className="book-header">
          <h1>{book.title}</h1>
          <p className="muted">
            {book.author} <CategoryTag category={book.category} />
          </p>
          <p>{book.description}</p>
        </header>
        <div className="book-layout">
          <VideoPlayer
            src={book.videoUrl}
            title={book.title}
            videoRef={video.videoRef}
            restoreStatus={video.restoreStatus}
            onRetryRestore={video.retryRestore}
          />
          <NotesSection bookId={book.id} />
        </div>
      </article>
    </PlayerContext.Provider>
  );
}
