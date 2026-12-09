import type { BookCategory } from "@bcn/shared";
import type { Db } from "mongodb";
import { type BookDoc, booksCollection } from "../../db/collections";

/** Data access for books. (Spring equivalent: a repository over MongoTemplate.) */
export interface BooksRepo {
  findAll(category: BookCategory | null): Promise<BookDoc[]>;
  findById(id: string): Promise<BookDoc | null>;
  exists(id: string): Promise<boolean>;
}

export function createBooksRepo(db: Db): BooksRepo {
  const books = booksCollection(db);
  return {
    findAll: (category) =>
      books
        .find(category ? { category } : {})
        .sort({ title: 1 })
        .toArray(),
    findById: (id) => books.findOne({ _id: id }),
    exists: async (id) =>
      (await books.countDocuments({ _id: id }, { limit: 1 })) > 0,
  };
}
