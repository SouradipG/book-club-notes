import { randomUUID } from "node:crypto";
import type { Note } from "@bcn/shared";
import { ObjectId } from "mongodb";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { notesCollection } from "../../src/db/collections";
import { DEMO_READER_ID } from "../../src/http/readerContext";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

const NOTES = "/api/books/walden/notes";
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const post = (body: unknown, key?: string, path = NOTES) => {
  const req = request(ctx.app)
    .post(path)
    .set("Content-Type", "application/json");
  if (key) req.set("Idempotency-Key", key);
  return req.send(JSON.stringify(body));
};

const errorBody = (code: string, message: string, field: string | null) => ({
  error: { code, message, field },
});

describe("POST /api/books/:bookId/notes", () => {
  it("creates a note, stores it for the demo reader and returns the public shape", async () => {
    const res = await post({ text: "  Simplify, simplify.  " });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      note: {
        id: expect.stringMatching(/^[a-f0-9]{24}$/),
        bookId: "walden",
        text: "Simplify, simplify.",
        pinnedAtSec: null,
        createdAt: expect.stringMatching(ISO),
        updatedAt: expect.stringMatching(ISO),
      },
    });

    // What's really in the database, not just what the API said.
    const stored = await notesCollection(ctx.db).findOne({
      _id: new ObjectId(res.body.note.id as string),
    });
    expect(stored).toMatchObject({
      readerId: DEMO_READER_ID,
      bookId: "walden",
      text: "Simplify, simplify.",
      pinnedAtSec: null,
    });
    expect(stored).not.toHaveProperty("idempotencyKey");
  });

  it("creates a pinned note", async () => {
    const res = await post({ text: "Ice on the pond", pinnedAtSec: 12.5 });
    expect(res.status).toBe(201);
    expect(res.body.note.pinnedAtSec).toBe(12.5);
  });

  it("stores the text NFC-normalised", async () => {
    const res = await post({ text: "cafe\u{301}" });
    expect(res.status).toBe(201);
    expect(res.body.note.text).toBe("caf\u{E9}");
  });

  describe("empty text", () => {
    it.each([
      ["missing text", {}],
      ["null text", { text: null }],
      ["an empty string", { text: "" }],
      ["only whitespace", { text: " \n\t " }],
      ["only zero-width spaces", { text: "\u{200B}\u{200B}\u{200B}" }],
      ["only invisible characters and spaces", { text: " \u{2060} \u{3164} " }],
    ])("rejects %s with 400 NOTE_EMPTY", async (_label, body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody("NOTE_EMPTY", "Note text can't be empty.", "text"),
      );
      expect(await notesCollection(ctx.db).countDocuments()).toBe(0);
    });
  });

  describe("2,000 character limit", () => {
    it("accepts exactly 2,000 characters", async () => {
      const res = await post({ text: "a".repeat(2000) });
      expect(res.status).toBe(201);
      expect(res.body.note.text).toHaveLength(2000);
    });

    it("rejects 2,001 characters with 400 NOTE_TOO_LONG", async () => {
      const res = await post({ text: "a".repeat(2001) });
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "NOTE_TOO_LONG",
          "Note text can be at most 2,000 characters (this one has 2,001).",
          "text",
        ),
      );
      expect(await notesCollection(ctx.db).countDocuments()).toBe(0);
    });

    it("counts emoji as one character each (2,000 allowed, 2,001 rejected)", async () => {
      const family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
      expect((await post({ text: family.repeat(2000) })).status).toBe(201);
      const tooLong = await post({ text: family.repeat(2001) });
      expect(tooLong.status).toBe(400);
      expect(tooLong.body.error.code).toBe("NOTE_TOO_LONG");
    });
  });

  describe("strict input", () => {
    it.each([
      [
        "a smuggled readerId",
        { text: "hi", readerId: "someone-else" },
        "readerId",
      ],
      ["a client-chosen id", { text: "hi", id: "abc" }, "id"],
      [
        "a client-chosen createdAt",
        { text: "hi", createdAt: "2000-01-01" },
        "createdAt",
      ],
    ])("rejects %s as an unexpected field", async (_label, body, field) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody("VALIDATION_ERROR", `Unexpected field "${field}".`, field),
      );
      expect(await notesCollection(ctx.db).countDocuments()).toBe(0);
    });

    it.each([
      ["a number", { text: 42 }],
      ["an object (operator injection attempt)", { text: { $gt: "" } }],
      ["an array", { text: ["a"] }],
    ])(
      "rejects text that is %s with 400 VALIDATION_ERROR",
      async (_label, body) => {
        const res = await post(body);
        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          errorBody("VALIDATION_ERROR", "text must be a string.", "text"),
        );
      },
    );

    it.each([
      ["negative", -1],
      ["over 24 hours", 86_401],
      ["a string", "10"],
    ])("rejects a pin that is %s", async (_label, pinnedAtSec) => {
      const res = await post({ text: "hi", pinnedAtSec });
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "VALIDATION_ERROR",
          "pinnedAtSec must be a number of seconds between 0 and 86400, or null.",
          "pinnedAtSec",
        ),
      );
    });

    it("rejects a JSON array body as not an object", async () => {
      const res = await request(ctx.app)
        .post(NOTES)
        .set("Content-Type", "application/json")
        .send("[]");
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "VALIDATION_ERROR",
          "Request body must be a JSON object.",
          null,
        ),
      );
    });

    it("rejects a bare JSON string body (strict JSON parsing) as MALFORMED_JSON", async () => {
      const res = await request(ctx.app)
        .post(NOTES)
        .set("Content-Type", "application/json")
        .send('"hello"');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("MALFORMED_JSON");
    });

    it("rejects a missing body (no JSON content type)", async () => {
      const res = await request(ctx.app).post(NOTES).send("text=hi");
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "VALIDATION_ERROR",
          "Request body must be a JSON object.",
          null,
        ),
      );
    });
  });

  describe("unknown book", () => {
    it.each(["moby-dick", "Not-A-Slug"])(
      "returns 404 BOOK_NOT_FOUND for %s",
      async (bookId) => {
        const res = await post(
          { text: "hi" },
          undefined,
          `/api/books/${bookId}/notes`,
        );
        expect(res.status).toBe(404);
        expect(res.body).toEqual(
          errorBody("BOOK_NOT_FOUND", "Book not found.", "bookId"),
        );
        expect(await notesCollection(ctx.db).countDocuments()).toBe(0);
      },
    );
  });

  describe("Idempotency-Key", () => {
    it("returns the original note, not a duplicate, when a request is retried", async () => {
      const key = randomUUID();
      const first = await post({ text: "Only once" }, key);
      const retry = await post({ text: "Only once" }, key);

      expect(first.status).toBe(201);
      expect(retry.status).toBe(200);
      expect(retry.headers["idempotent-replayed"]).toBe("true");
      expect(retry.body).toEqual(first.body);
      expect(await notesCollection(ctx.db).countDocuments()).toBe(1);
    });

    it("creates exactly one note when the same request arrives many times at once", async () => {
      const key = randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 8 }, () => post({ text: "Double tap" }, key)),
      );

      const statuses = responses.map((r) => r.status).sort();
      expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
      const ids = new Set(responses.map((r) => r.body.note.id as string));
      expect(ids.size).toBe(1);
      expect(await notesCollection(ctx.db).countDocuments()).toBe(1);
    });

    it("treats a replay with surrounding whitespace as the same request", async () => {
      const key = randomUUID();
      await post({ text: "Same note" }, key);
      const retry = await post({ text: "  Same note \n" }, key);
      expect(retry.status).toBe(200);
    });

    it("rejects the same key reused for a different note with 409", async () => {
      const key = randomUUID();
      await post({ text: "First" }, key);
      const reused = await post({ text: "Something else" }, key);
      expect(reused.status).toBe(409);
      expect(reused.body).toEqual(
        errorBody(
          "IDEMPOTENCY_KEY_REUSED",
          "This Idempotency-Key was already used to create a different note.",
          "Idempotency-Key",
        ),
      );
      expect(await notesCollection(ctx.db).countDocuments()).toBe(1);
    });

    it("still returns the original note after it was edited, when the original create is retried", async () => {
      const key = randomUUID();
      const first = await post({ text: "Draft" }, key);
      await request(ctx.app)
        .patch(`${NOTES}/${first.body.note.id}`)
        .send({ text: "Edited later" });
      const lateRetry = await post({ text: "Draft" }, key);
      expect(lateRetry.status).toBe(200);
      expect(lateRetry.body.note.id).toBe(first.body.note.id);
      expect(lateRetry.body.note.text).toBe("Edited later");
    });

    it("creates separate notes when no key is sent", async () => {
      await post({ text: "Same text" });
      await post({ text: "Same text" });
      expect(await notesCollection(ctx.db).countDocuments()).toBe(2);
    });

    it.each(["short", "has spaces in it", "x".repeat(129)])(
      "rejects a malformed key %#",
      async (key) => {
        const res = await post({ text: "hi" }, key);
        expect(res.status).toBe(400);
        expect(res.body.error).toMatchObject({
          code: "VALIDATION_ERROR",
          field: "Idempotency-Key",
        });
      },
    );
  });
});

describe("GET /api/books/:bookId/notes", () => {
  it("starts empty", async () => {
    const res = await request(ctx.app).get(NOTES);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ notes: [] });
  });

  it("lists pinned notes first in video order, then the rest newest first", async () => {
    let clock = Date.parse("2026-01-01T00:00:00Z");
    const app = ctx.makeApp({ now: () => new Date((clock += 1000)) });
    const create = (text: string, pinnedAtSec?: number) =>
      request(app)
        .post(NOTES)
        .send(pinnedAtSec === undefined ? { text } : { text, pinnedAtSec });

    await create("oldest");
    await create("pinned at 40s", 40);
    await create("middle");
    await create("pinned at 5s", 5);
    await create("newest");

    const res = await request(ctx.app).get(NOTES);
    expect(res.body.notes.map((n: Note) => n.text)).toEqual([
      "pinned at 5s",
      "pinned at 40s",
      "newest",
      "middle",
      "oldest",
    ]);
  });

  it("only lists notes for the book in the URL", async () => {
    await post({ text: "walden note" });
    await post(
      { text: "meditations note" },
      undefined,
      "/api/books/meditations/notes",
    );
    const res = await request(ctx.app).get(NOTES);
    expect(res.body.notes.map((n: Note) => n.text)).toEqual(["walden note"]);
  });

  it("never shows another reader's notes", async () => {
    const now = new Date();
    await notesCollection(ctx.db).insertOne({
      _id: new ObjectId(),
      readerId: "another-reader",
      bookId: "walden",
      text: "not yours",
      pinnedAtSec: null,
      createdAt: now,
      updatedAt: now,
    });
    await post({ text: "mine" });

    const res = await request(ctx.app).get(NOTES);
    expect(res.body.notes.map((n: Note) => n.text)).toEqual(["mine"]);
  });

  it("returns 404 BOOK_NOT_FOUND for an unknown book", async () => {
    const res = await request(ctx.app).get("/api/books/moby-dick/notes");
    expect(res.status).toBe(404);
    expect(res.body).toEqual(
      errorBody("BOOK_NOT_FOUND", "Book not found.", "bookId"),
    );
  });
});
