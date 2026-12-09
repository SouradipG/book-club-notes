import type { Book } from "@bcn/shared";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createAppWithDeadDatabase, useTestApp } from "../helpers";

const ctx = useTestApp();

const ids = (books: Book[]) => books.map((b) => b.id);

const WALDEN: Book = {
  id: "walden",
  title: "Walden",
  author: "Henry David Thoreau",
  category: "nonfiction",
  description:
    "Two years in a cabin by a pond, and what simple living taught him.",
  videoUrl: "/videos/intro.mp4",
};

describe("GET /api/books", () => {
  it("lists all five books sorted by title, in the public shape", async () => {
    const res = await request(ctx.app).get("/api/books");
    expect(res.status).toBe(200);
    expect(ids(res.body.books)).toEqual([
      "frankenstein",
      "meditations",
      "pride-and-prejudice",
      "the-art-of-war",
      "walden",
    ]);
    // Public shape: `id`, not Mongo's `_id`, and nothing else leaks.
    expect(res.body.books.find((b: Book) => b.id === "walden")).toEqual(WALDEN);
  });

  it.each([
    [
      "all",
      [
        "frankenstein",
        "meditations",
        "pride-and-prejudice",
        "the-art-of-war",
        "walden",
      ],
    ],
    ["fiction", ["frankenstein", "pride-and-prejudice"]],
    ["nonfiction", ["meditations", "the-art-of-war", "walden"]],
  ])("filters by category=%s", async (category, expected) => {
    const res = await request(ctx.app).get("/api/books").query({ category });
    expect(res.status).toBe(200);
    expect(ids(res.body.books)).toEqual(expected);
    if (category !== "all") {
      expect(res.body.books.every((b: Book) => b.category === category)).toBe(
        true,
      );
    }
  });

  it.each([
    ["an unknown category", "?category=poetry"],
    ["the wrong case", "?category=Fiction"],
    ["an empty value", "?category="],
    ["a repeated parameter", "?category=fiction&category=nonfiction"],
  ])("rejects %s with 400 VALIDATION_ERROR on category", async (_label, qs) => {
    const res = await request(ctx.app).get(`/api/books${qs}`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "category must be one of: all, fiction, nonfiction.",
        field: "category",
      },
    });
  });

  it.each([
    ["a query-operator injection attempt", "?category[$ne]=x", "category[$ne]"],
    ["an unexpected parameter", "?readerId=someone-else", "readerId"],
  ])("rejects %s as an unexpected field", async (_label, qs, field) => {
    const res = await request(ctx.app).get(`/api/books${qs}`);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: `Unexpected field "${field}".`,
        field,
      },
    });
  });
});

describe("GET /api/books/:bookId", () => {
  it("returns one book", async () => {
    const res = await request(ctx.app).get("/api/books/walden");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ book: WALDEN });
  });

  const BOOK_NOT_FOUND = {
    error: {
      code: "BOOK_NOT_FOUND",
      message: "Book not found.",
      field: "bookId",
    },
  };

  it.each([
    ["an unknown but well-formed id", "moby-dick"],
    ["uppercase", "Walden"],
    ["punctuation", "walden!"],
    ["a leading hyphen", "-walden"],
    ["a double hyphen", "the--art-of-war"],
    ["an operator-looking id", "%24where"],
    ["an encoded path traversal", "..%2F..%2Fetc"],
    ["an over-long id", "a".repeat(65)],
  ])("treats %s as 404 BOOK_NOT_FOUND", async (_label, bookId) => {
    const res = await request(ctx.app).get(`/api/books/${bookId}`);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(BOOK_NOT_FOUND);
  });
});

describe("books when the database is down", () => {
  const dead = createAppWithDeadDatabase();
  afterAll(() => dead.client.close());

  it("returns 503 DATABASE_UNAVAILABLE", async () => {
    const res = await request(dead.app).get("/api/books");
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("DATABASE_UNAVAILABLE");
  });
});
