import { Link, Route, Routes } from "react-router";
import { ThemeToggle } from "./components/ThemeToggle";
import { BookListPage } from "./pages/BookListPage";
import { BookPage } from "./pages/BookPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export function App() {
  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="site-header">
        <div className="site-header-inner">
          <div className="brand">
            <Link to="/" className="site-title">
              <span className="site-mark">
                <BookMark />
              </span>
              Book Club Notes
            </Link>
            <span className="site-tagline">
              A reading room for five classics
            </span>
          </div>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<BookListPage />} />
          <Route path="/books/:bookId" element={<BookPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
    </>
  );
}

function BookMark() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15ZM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
