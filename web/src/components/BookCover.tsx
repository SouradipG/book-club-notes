import type { Book } from "@bcn/shared";
import { coverFor } from "../lib/cover";

interface BookCoverProps {
  book: Pick<Book, "id" | "title" | "author">;
  size?: "sm" | "lg";
}

/**
 * A cover drawn with CSS only. Decorative (aria-hidden): the title and author
 * are always shown as real text next to it.
 */
export function BookCover({ book, size = "sm" }: BookCoverProps) {
  const { palette, pattern } = coverFor(book.id);
  return (
    <span
      className={`cover cover-${size}`}
      data-palette={palette}
      data-pattern={pattern}
      aria-hidden="true"
    >
      <span className="cover-art" />
      <span className="cover-text">
        {/* Text drawn by CSS (content: attr(data-text)), so the title and
            author aren't repeated in the page's text. */}
        <span className="cover-title" data-text={book.title} />
        <span className="cover-rule" />
        <span className="cover-author" data-text={book.author} />
      </span>
    </span>
  );
}
