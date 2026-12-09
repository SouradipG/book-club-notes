import type { AnyBulkWriteOperation, Db } from "mongodb";
import { type BookDoc, booksCollection } from "./collections";

const INTRO_VIDEO = "/videos/intro.mp4";

export const SEED_BOOKS: readonly BookDoc[] = [
  {
    _id: "walden",
    title: "Walden",
    author: "Henry David Thoreau",
    category: "nonfiction",
    description:
      "Two years in a cabin by a pond, and what simple living taught him.",
    videoUrl: INTRO_VIDEO,
  },
  {
    _id: "pride-and-prejudice",
    title: "Pride and Prejudice",
    author: "Jane Austen",
    category: "fiction",
    description:
      "Elizabeth Bennet, Mr Darcy, and first impressions that turn out wrong.",
    videoUrl: INTRO_VIDEO,
  },
  {
    _id: "frankenstein",
    title: "Frankenstein",
    author: "Mary Shelley",
    category: "fiction",
    description: "A scientist builds a living being and then abandons it.",
    videoUrl: INTRO_VIDEO,
  },
  {
    _id: "the-art-of-war",
    title: "The Art of War",
    author: "Sun Tzu",
    category: "nonfiction",
    description:
      "An ancient treatise on strategy, conflict and knowing when not to fight.",
    videoUrl: INTRO_VIDEO,
  },
  {
    _id: "meditations",
    title: "Meditations",
    author: "Marcus Aurelius",
    category: "nonfiction",
    description:
      "A Roman emperor's private notes to himself on Stoic discipline.",
    videoUrl: INTRO_VIDEO,
  },
];

/**
 * Idempotent: safe to run on every start, by any number of instances at once.
 * Each book is an upsert keyed on its readable _id, so the unique _id index makes
 * duplicates impossible (concurrent upserts on the same _id are retried by the
 * server rather than inserting twice). Catalog fields are $set, so edits to the
 * seed data propagate on the next start.
 */
export async function seedBooks(db: Db): Promise<void> {
  const ops: AnyBulkWriteOperation<BookDoc>[] = SEED_BOOKS.map(
    ({ _id, ...fields }) => ({
      updateOne: { filter: { _id }, update: { $set: fields }, upsert: true },
    }),
  );
  await booksCollection(db).bulkWrite(ops, { ordered: false });
}
