import type { Book, Note } from "@bcn/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router";
import { bookKeys, fetchBook } from "../api/books";
import { ApiError } from "../api/client";
import { QueryState } from "../components/QueryState";
import { BookCover } from "../components/BookCover";
import { ArrowLeftIcon } from "../components/Icons";
import { SkeletonLines } from "../components/QueryState";
import { NewNote } from "../features/notes/NewNote";
import { NotesList } from "../features/notes/NotesList";
import { useNotes } from "../features/notes/useNotes";
import { SummaryCard } from "../features/summary/SummaryCard";
import { PinTimeline } from "../features/video/PinTimeline";
import {
  PlayerContext,
  useVideoProgress,
} from "../features/video/useVideoProgress";
import { VideoPlayer } from "../features/video/VideoPlayer";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import {
  CATEGORY_LABELS,
  CategoryTag,
  filterFromState,
  filterHref,
} from "./BookListPage";
import { NotFoundPage } from "./NotFoundPage";

export function BookPage() {
  const { bookId = "" } = useParams();
  // Back to the filter the reader came from (kept in history state, so it
  // survives a refresh); a direct visit goes back to all books.
  const fromFilter = filterFromState(useLocation().state);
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
      <p className="back-row">
        <Link to={filterHref(fromFilter)} className="back-link">
          <ArrowLeftIcon size={18} />
          {fromFilter === "all"
            ? "Back to all books"
            : `Back to ${CATEGORY_LABELS[fromFilter]} books`}
        </Link>
      </p>
      {/* Keyed by book: switching books starts with fresh video, note state and drafts. */}
      <QueryState query={book} label="book" skeleton={<BookSkeleton />}>
        {(b) => <BookDetail key={b.id} book={b} />}
      </QueryState>
    </>
  );
}

function BookDetail({ book }: { book: Book }) {
  const video = useVideoProgress(book.id);
  const notes = useNotes(book.id);

  return (
    <PlayerContext.Provider value={video.player}>
      <article>
        <header className="book-hero">
          <BookCover book={book} size="lg" />
          <div className="book-hero-text">
            <CategoryTag category={book.category} />
            <h1>{book.title}</h1>
            <p className="book-author">by {book.author}</p>
            <p className="book-description">{book.description}</p>
          </div>
        </header>
        <div className="book-layout">
          {/* Watch, pause, write: the composer sits right under the video. */}
          <div className="book-stage">
            <VideoPlayer
              src={book.videoUrl}
              bookId={book.id}
              title={book.title}
              videoRef={video.videoRef}
              restoreStatus={video.restoreStatus}
              onRetryRestore={video.retryRestore}
            />
            <PinTimeline
              videoRef={video.videoRef}
              notes={notes.notes.data ?? []}
            />
            <NewNote ctl={notes} />
          </div>
          <div className="book-side">
            <SummaryCard
              bookId={book.id}
              notesFingerprint={notesFingerprint(notes.notes.data)}
            />
            <NotesList ctl={notes} />
          </div>
        </div>
        {/* One status message for every note action, shown as a toast. */}
        <p role="status" className="toast">
          {notes.announcement}
        </p>
      </article>
    </PlayerContext.Provider>
  );
}

/** Changes whenever a note is added, edited, (un)pinned or deleted. */
function notesFingerprint(list: readonly Note[] | undefined): string | null {
  return list
    ? list.map((n) => `${n.id}:${n.updatedAt}:${n.pinnedAtSec}`).join("|")
    : null;
}

function BookSkeleton() {
  return (
    <div className="book-hero">
      <span className="skeleton cover cover-lg" />
      <div className="book-hero-text">
        <span className="skeleton skeleton-title" />
        <SkeletonLines lines={3} />
      </div>
    </div>
  );
}
