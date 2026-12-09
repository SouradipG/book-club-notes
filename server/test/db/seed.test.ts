import { describe, expect, it } from "vitest";
import { booksCollection } from "../../src/db/collections";
import { SEED_BOOKS, seedBooks } from "../../src/db/seed";
import { useTestApp } from "../helpers";

const ctx = useTestApp(); // seeds once before each test

const sortById = <T extends { _id: string }>(docs: T[]) =>
  [...docs].sort((a, b) => a._id.localeCompare(b._id));

describe("seedBooks", () => {
  it("stores exactly the five seed books", async () => {
    const docs = await booksCollection(ctx.db).find().toArray();
    expect(sortById(docs)).toEqual(sortById([...SEED_BOOKS]));
  });

  it("seeds 3 nonfiction and 2 fiction books", async () => {
    const books = booksCollection(ctx.db);
    expect(await books.countDocuments({ category: "nonfiction" })).toBe(3);
    expect(await books.countDocuments({ category: "fiction" })).toBe(2);
  });

  it("is idempotent when run again (no duplicates, no changes)", async () => {
    await seedBooks(ctx.db);
    await seedBooks(ctx.db);
    const docs = await booksCollection(ctx.db).find().toArray();
    expect(sortById(docs)).toEqual(sortById([...SEED_BOOKS]));
  });

  it("is safe when several instances seed at the same time", async () => {
    await booksCollection(ctx.db).deleteMany({});
    await Promise.all([
      seedBooks(ctx.db),
      seedBooks(ctx.db),
      seedBooks(ctx.db),
    ]);
    expect(await booksCollection(ctx.db).countDocuments()).toBe(5);
  });

  it("restores catalog fields that drifted from the seed data", async () => {
    await booksCollection(ctx.db).updateOne(
      { _id: "walden" },
      { $set: { title: "Edited" } },
    );
    await seedBooks(ctx.db);
    const walden = await booksCollection(ctx.db).findOne({ _id: "walden" });
    expect(walden?.title).toBe("Walden");
  });
});
