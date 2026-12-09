import type { BookListResponse, BookResponse } from "@bcn/shared";
import { Router } from "express";
import { parseInput } from "../../http/validate";
import { BookListQuery, parseBookId } from "./books.schemas";
import type { BooksService } from "./books.service";

/** Thin HTTP layer: validate input, call the service, shape the response. */
export function createBooksRouter(service: BooksService): Router {
  const router = Router();

  router.get("/books", async (req, res) => {
    const { category } = parseInput(BookListQuery, req.query);
    const body: BookListResponse = { books: await service.listBooks(category) };
    res.json(body);
  });

  router.get("/books/:bookId", async (req, res) => {
    const bookId = parseBookId(req.params.bookId);
    const body: BookResponse = { book: await service.getBook(bookId) };
    res.json(body);
  });

  return router;
}
