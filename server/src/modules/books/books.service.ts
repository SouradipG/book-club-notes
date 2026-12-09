import type { Book, BookFilter } from "@bcn/shared";
import type { BookDoc } from "../../db/collections";
import { bookNotFound } from "../../errors/AppError";
import type { BooksRepo } from "./books.repo";

export interface BooksService {
  listBooks(filter: BookFilter): Promise<Book[]>;
  /** @throws AppError 404 BOOK_NOT_FOUND */
  getBook(id: string): Promise<Book>;
  /** For other modules acting on a book's data. @throws AppError 404 BOOK_NOT_FOUND */
  assertBookExists(id: string): Promise<void>;
}

export const toBook = ({ _id, ...rest }: BookDoc): Book => ({
  id: _id,
  ...rest,
});

export function createBooksService(repo: BooksRepo): BooksService {
  return {
    async listBooks(filter) {
      const docs = await repo.findAll(filter === "all" ? null : filter);
      return docs.map(toBook);
    },
    async getBook(id) {
      const doc = await repo.findById(id);
      if (!doc) throw bookNotFound();
      return toBook(doc);
    },
    async assertBookExists(id) {
      if (!(await repo.exists(id))) throw bookNotFound();
    },
  };
}
