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
      <p className="not-found-code" aria-hidden="true">
        404
      </p>
      <h1>{title}</h1>
      <p className="muted">{message}</p>
      <Link to="/" className="button-link primary">
        Back to all books
      </Link>
    </section>
  );
}
