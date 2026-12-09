import { Link } from "react-router";
import { useDocumentTitle } from "../lib/useDocumentTitle";

interface NotFoundPageProps {
  title?: string;
  message?: string;
}

export function NotFoundPage({
  title = "Page not found",
  message = "There's nothing at this address.",
}: NotFoundPageProps) {
  useDocumentTitle(title);
  return (
    <section className="not-found">
      <LostBook />
      <p className="eyebrow">Error 404</p>
      <h1>{title}</h1>
      <p className="muted">
        {message} It may have been moved, or the link has a typo.
      </p>
      <div className="not-found-actions">
        <Link to="/" className="button-link primary">
          Back to all books
        </Link>
        <Link to="/?category=fiction" className="button-link">
          Browse fiction
        </Link>
        <Link to="/?category=nonfiction" className="button-link">
          Browse nonfiction
        </Link>
      </div>
    </section>
  );
}

/** An open book with a question mark. Decorative. */
function LostBook() {
  return (
    <svg
      className="not-found-art"
      viewBox="0 0 160 110"
      width="160"
      height="110"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="nf-page"
        d="M80 24c-14-10-38-12-62-8v78c24-4 48-2 62 8V24Z"
      />
      <path
        className="nf-page"
        d="M80 24c14-10 38-12 62-8v78c-24-4-48-2-62 8V24Z"
      />
      <path className="nf-spine" d="M80 24v78" />
      <path className="nf-lines" d="M30 40h34M30 52h30M30 64h34M30 76h24" />
      <text className="nf-mark" x="111" y="74" textAnchor="middle">
        ?
      </text>
    </svg>
  );
}
