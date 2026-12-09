import { BOOK_FILTERS, type BookCategory, type BookFilter } from "@bcn/shared";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router";
import { bookKeys, fetchBooks } from "../api/books";
import { QueryState } from "../components/QueryState";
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

const filterHref = (filter: BookFilter) =>
  filter === "all" ? "/" : `/?category=${filter}`;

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

  return (
    <section>
      <h1>Books</h1>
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

      <QueryState query={books} label="books">
        {(list) =>
          list.length === 0 ? (
            <p>No books in this category.</p>
          ) : (
            <ul className="book-list">
              {list.map((book) => (
                <li key={book.id}>
                  <Link to={`/books/${book.id}`} className="book-card">
                    <span className="book-title">{book.title}</span>
                    <span className="muted">{book.author}</span>
                    <CategoryTag category={book.category} />
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}

export function CategoryTag({ category }: { category: BookCategory }) {
  return <span className="tag">{CATEGORY_LABELS[category]}</span>;
}
