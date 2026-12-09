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
      <h1>{title}</h1>
      <p>{message}</p>
      <p>
        <Link to="/">Back to all books</Link>
      </p>
    </section>
  );
}
