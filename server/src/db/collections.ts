import type { BookCategory } from "@bcn/shared";
import type { Collection, Db } from "mongodb";

/** Stored shape of a book. The catalog is shared, so it has no readerId. */
export interface BookDoc {
  _id: string;
  title: string;
  author: string;
  category: BookCategory;
  description: string;
  videoUrl: string;
}

export const booksCollection = (db: Db): Collection<BookDoc> =>
  db.collection<BookDoc>("books");
