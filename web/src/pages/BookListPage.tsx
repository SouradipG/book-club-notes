import {
  BOOK_FILTERS,
  type Book,
  type BookCategory,
  type BookFilter,
} from "@bcn/shared";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Link, useSearchParams } from "react-router";
import { bookKeys, fetchBooks } from "../api/books";
import { fetchNotes, noteKeys } from "../api/notes";
import { fetchProgress } from "../api/progress";
import { BookCover } from "../components/BookCover";
import { QueryState, SkeletonLines } from "../components/QueryState";
import { formatVideoTime } from "../lib/format";
import { useDocumentTitle } from "../lib/useDocumentTitle";

export const CATEGORY_LABELS: Record<BookFilter, string> = {
  all: "All",
  fiction: "Fiction",
  nonfiction: "Nonfiction",
};

/** The filter lives in the URL (?category=), so a refresh or a shared link keeps it. */
export function parseFilter(raw: string | null): BookFilter {
  return (BOOK_FILTERS as readonly string[]).includes(raw ?? "")
    ? (raw as BookFilter)
    : "all";
}

export const filterHref = (filter: BookFilter) =>
  filter === "all" ? "/" : `/?category=${filter}`;

/**
 * Router state a book link carries, so the book page's back link returns to
 * the same filter. Read back with parseFilter, so it is only ever a known one.
 */
export interface FromListState {
  fromFilter: BookFilter;
}

export function filterFromState(state: unknown): BookFilter {
  const raw =
    typeof state === "object" && state !== null
      ? (state as { fromFilter?: unknown }).fromFilter
      : undefined;
  return parseFilter(typeof raw === "string" ? raw : null);
}

export function BookListPage() {
  const [searchParams] = useSearchParams();
  const filter = parseFilter(searchParams.get("category"));
  useDocumentTitle(
    filter === "all" ? "Books" : `${CATEGORY_LABELS[filter]} books`,
  );

  const books = useQuery({
    queryKey: bookKeys.list(filter),
    queryFn: ({ signal }) => fetchBooks(filter, signal),
  });
  const summaries = useBookSummaries(books.data ?? []);
  const resume = latestStarted(books.data ?? [], summaries);

  return (
    <section>
      <div className="hero">
        <div className="hero-text">
          <p className="eyebrow">The reading room</p>
          <h1>Books</h1>
          <p className="hero-lede">
            Five classics, each with a short intro video. Watch, pause, and keep
            your thoughts pinned to the moment they came to you.
          </p>
        </div>
        {resume && (
          <Link
            to={`/books/${resume.book.id}`}
            state={{ fromFilter: filter } satisfies FromListState}
            className="resume-card"
          >
            <BookCover book={resume.book} />
            <span className="resume-text">
              <span className="eyebrow">Pick up where you left off</span>
              <span className="resume-title">{resume.book.title}</span>
              <span className="muted">
                Stopped at {formatVideoTime(resume.positionSec)}
              </span>
            </span>
          </Link>
        )}
      </div>

      <nav aria-label="Filter by category">
        <ul className="filter">
          {BOOK_FILTERS.map((f) => (
            <li key={f}>
              <Link
                to={filterHref(f)}
                aria-current={f === filter ? "page" : undefined}
              >
                {CATEGORY_LABELS[f]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <QueryState query={books} label="books" skeleton={<BookCardSkeletons />}>
        {(list) =>
          list.length === 0 ? (
            <div className="empty-state">
              <p className="empty-title">No books in this category.</p>
              <Link to="/" className="button-link">
                Show all books
              </Link>
            </div>
          ) : (
            <ul className="book-list">
              {list.map((book) => (
                <li key={book.id}>
                  <BookCard
                    book={book}
                    filter={filter}
                    summary={summaries.get(book.id)}
                  />
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}

interface BookSummary {
  noteCount?: number;
  positionSec?: number;
  updatedAt?: string | null;
}

/**
 * Note count and saved position for each listed book, from the existing
 * endpoints. The notes share the book page's cache entry (so opening a book
 * shows its notes at once); progress uses its own key, so the book page's
 * restore always reads a fresh position.
 */
function useBookSummaries(books: readonly Book[]): Map<string, BookSummary> {
  const notes = useQueries({
    queries: books.map((b) => ({
      queryKey: noteKeys.list(b.id),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchNotes(b.id, signal),
    })),
  });
  const progress = useQueries({
    queries: books.map((b) => ({
      queryKey: ["progress-summary", b.id] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        fetchProgress(b.id, signal),
      staleTime: 0,
    })),
  });
  const map = new Map<string, BookSummary>();
  books.forEach((b, i) => {
    const n = notes[i]?.data;
    const p = progress[i]?.data;
    map.set(b.id, {
      ...(n ? { noteCount: n.length } : {}),
      ...(p ? { positionSec: p.positionSec, updatedAt: p.updatedAt } : {}),
    });
  });
  return map;
}

function latestStarted(
  books: readonly Book[],
  summaries: Map<string, BookSummary>,
): { book: Book; positionSec: number } | null {
  let best: { book: Book; positionSec: number; at: string } | null = null;
  for (const book of books) {
    const s = summaries.get(book.id);
    if (!s?.positionSec || !s.updatedAt) continue;
    if (!best || s.updatedAt > best.at) {
      best = { book, positionSec: s.positionSec, at: s.updatedAt };
    }
  }
  return best && { book: best.book, positionSec: best.positionSec };
}

function BookCard({
  book,
  filter,
  summary,
}: {
  book: Book;
  filter: BookFilter;
  summary: BookSummary | undefined;
}) {
  const titleId = useId();
  const metaId = useId();
  const { noteCount, positionSec } = summary ?? {};
  const loaded = noteCount !== undefined && positionSec !== undefined;

  return (
    <Link
      to={`/books/${book.id}`}
      state={{ fromFilter: filter } satisfies FromListState}
      className="book-card"
      aria-labelledby={titleId}
      aria-describedby={metaId}
    >
      <BookCover book={book} />
      <span className="book-card-body">
        <CategoryTag category={book.category} />
        <span id={titleId} className="book-title">
          {book.title}
        </span>
        <span className="book-author">by {book.author}</span>
        <span className="book-blurb">{book.description}</span>
        <span id={metaId} className="book-meta">
          {loaded ? (
            <>
              <span>
                {noteCount === 0
                  ? "No notes yet"
                  : `${noteCount} ${noteCount === 1 ? "note" : "notes"}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {positionSec > 0
                  ? `Stopped at ${formatVideoTime(positionSec)}`
                  : "Not started"}
              </span>
            </>
          ) : (
            <span className="skeleton skeleton-meta" aria-hidden="true" />
          )}
        </span>
      </span>
    </Link>
  );
}

function BookCardSkeletons() {
  return (
    <div className="book-list">
      {[0, 1, 2].map((i) => (
        <div key={i} className="book-card book-card-skeleton">
          <span className="skeleton cover cover-sm" />
          <span className="book-card-body">
            <span className="skeleton skeleton-title" />
            <SkeletonLines lines={3} />
          </span>
        </div>
      ))}
    </div>
  );
}

export function CategoryTag({ category }: { category: BookCategory }) {
  return (
    <span className={`tag tag-${category}`}>{CATEGORY_LABELS[category]}</span>
  );
}
