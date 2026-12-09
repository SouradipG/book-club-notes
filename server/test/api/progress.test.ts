import request from "supertest";
import { describe, expect, it } from "vitest";
import { progressCollection } from "../../src/db/collections";
import { DEMO_READER_ID } from "../../src/http/readerContext";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

const PROGRESS = "/api/books/walden/progress";

const put = (body: unknown, path = PROGRESS) =>
  request(ctx.app)
    .put(path)
    .set("Content-Type", "application/json")
    .send(typeof body === "string" ? body : JSON.stringify(body));

const errorBody = (code: string, message: string, field: string | null) => ({
  error: { code, message, field },
});

describe("GET /api/books/:bookId/progress", () => {
  it("is 0 with no timestamp before anything is saved", async () => {
    const res = await request(ctx.app).get(PROGRESS);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ progress: { positionSec: 0, updatedAt: null } });
  });

  it("returns 404 BOOK_NOT_FOUND for an unknown book", async () => {
    const res = await request(ctx.app).get("/api/books/moby-dick/progress");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BOOK_NOT_FOUND");
  });
});

describe("PUT /api/books/:bookId/progress", () => {
  it("saves the position, which a later GET (e.g. after a refresh) returns", async () => {
    const saved = await put({ positionSec: 42.5, clientTs: 1000 });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({
      progress: { positionSec: 42.5, updatedAt: expect.any(String) },
      applied: true,
    });

    const read = await request(ctx.app).get(PROGRESS);
    expect(read.body.progress.positionSec).toBe(42.5);

    const docs = await progressCollection(ctx.db).find().toArray();
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({
      readerId: DEMO_READER_ID,
      bookId: "walden",
      positionSec: 42.5,
      clientTs: 1000,
    });
  });

  it("overwrites with a newer save", async () => {
    await put({ positionSec: 10, clientTs: 1000 });
    const res = await put({ positionSec: 20, clientTs: 2000 });
    expect(res.body).toMatchObject({
      progress: { positionSec: 20 },
      applied: true,
    });
  });

  it("ignores a save that arrives out of order, and reports the stored position", async () => {
    await put({ positionSec: 50, clientTs: 2000 });
    const late = await put({ positionSec: 5, clientTs: 1000 });
    expect(late.status).toBe(200);
    expect(late.body).toMatchObject({
      progress: { positionSec: 50 },
      applied: false,
    });
    expect(
      (await request(ctx.app).get(PROGRESS)).body.progress.positionSec,
    ).toBe(50);
  });

  it("ignores a save with the same timestamp as the stored one", async () => {
    await put({ positionSec: 50, clientTs: 2000 });
    const dup = await put({ positionSec: 60, clientTs: 2000 });
    expect(dup.body).toMatchObject({
      progress: { positionSec: 50 },
      applied: false,
    });
  });

  it("keeps the newest save when many arrive at once in random order", async () => {
    const saves = Array.from({ length: 12 }, (_, i) => ({
      positionSec: i * 10,
      clientTs: i + 1,
    }));
    const shuffled = [...saves].sort(() => Math.random() - 0.5);
    await Promise.all(shuffled.map((s) => put(s)));

    const docs = await progressCollection(ctx.db).find().toArray();
    expect(docs).toHaveLength(1); // never a duplicate record
    expect(docs[0]).toMatchObject({ positionSec: 110, clientTs: 12 });
  });

  it("keeps one record and the newest value when two first-ever saves are sent together", async () => {
    // Best-effort end-to-end check. Whether the two inserts truly overlap is up
    // to timing; the exact losing interleaving is reproduced deterministically
    // in test/db/progress-race.test.ts.
    for (let round = 0; round < 5; round++) {
      await progressCollection(ctx.db).deleteMany({});
      await Promise.all([
        put({ positionSec: 1, clientTs: 100 }),
        put({ positionSec: 2, clientTs: 200 }),
      ]);
      const docs = await progressCollection(ctx.db).find().toArray();
      expect(docs).toHaveLength(1);
      expect(docs[0]).toMatchObject({ positionSec: 2, clientTs: 200 });
    }
  });

  it("keeps progress separate per book", async () => {
    await put({ positionSec: 30, clientTs: 1 });
    await put(
      { positionSec: 70, clientTs: 1 },
      "/api/books/meditations/progress",
    );
    expect(
      (await request(ctx.app).get(PROGRESS)).body.progress.positionSec,
    ).toBe(30);
    expect(
      (await request(ctx.app).get("/api/books/meditations/progress")).body
        .progress.positionSec,
    ).toBe(70);
  });

  it("never reads or overwrites another reader's progress", async () => {
    await progressCollection(ctx.db).insertOne({
      readerId: "another-reader",
      bookId: "walden",
      positionSec: 999,
      clientTs: 9_999_999,
      updatedAt: new Date(),
    });
    expect(
      (await request(ctx.app).get(PROGRESS)).body.progress.positionSec,
    ).toBe(0);
    await put({ positionSec: 15, clientTs: 1 });
    const theirs = await progressCollection(ctx.db).findOne({
      readerId: "another-reader",
    });
    expect(theirs?.positionSec).toBe(999);
  });

  describe("validation", () => {
    const POSITION =
      "positionSec must be a number of seconds between 0 and 86400.";
    const CLIENT_TS =
      "clientTs must be a positive whole number of milliseconds since the epoch.";

    it.each([
      [
        "a negative position",
        { positionSec: -1, clientTs: 1 },
        POSITION,
        "positionSec",
      ],
      [
        "a position over 24 hours",
        { positionSec: 86_401, clientTs: 1 },
        POSITION,
        "positionSec",
      ],
      [
        "a string position",
        { positionSec: "10", clientTs: 1 },
        POSITION,
        "positionSec",
      ],
      ["a missing position", { clientTs: 1 }, POSITION, "positionSec"],
      ["a missing clientTs", { positionSec: 1 }, CLIENT_TS, "clientTs"],
      [
        "a fractional clientTs",
        { positionSec: 1, clientTs: 1.5 },
        CLIENT_TS,
        "clientTs",
      ],
      [
        "a zero clientTs",
        { positionSec: 1, clientTs: 0 },
        CLIENT_TS,
        "clientTs",
      ],
    ])("rejects %s", async (_label, body, message, field) => {
      const res = await put(body);
      expect(res.status).toBe(400);
      expect(res.body).toEqual(errorBody("VALIDATION_ERROR", message, field));
      expect(await progressCollection(ctx.db).countDocuments()).toBe(0);
    });

    it("rejects an infinite position (1e999 parses to Infinity)", async () => {
      const res = await put('{"positionSec": 1e999, "clientTs": 1}');
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        field: "positionSec",
      });
    });

    it("rejects unexpected fields", async () => {
      const res = await put({ positionSec: 1, clientTs: 1, readerId: "x" });
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "VALIDATION_ERROR",
          'Unexpected field "readerId".',
          "readerId",
        ),
      );
    });

    describe("a clientTs ahead of the server clock", () => {
      const NOW = new Date("2026-12-09T10:00:00.000Z");
      const LIMIT_MS = 5 * 60 * 1000;
      const putAt = (clientTs: number) =>
        request(ctx.makeApp({ now: () => NOW }))
          .put(PROGRESS)
          .send({ positionSec: 12, clientTs });

      it("accepts a clientTs exactly 5 minutes ahead", async () => {
        const res = await putAt(NOW.getTime() + LIMIT_MS);
        expect(res.status).toBe(200);
        expect(res.body.applied).toBe(true);
      });

      it("rejects a clientTs 1 ms more than 5 minutes ahead, and stores nothing", async () => {
        const res = await putAt(NOW.getTime() + LIMIT_MS + 1);
        expect(res.status).toBe(400);
        expect(res.body).toEqual(
          errorBody(
            "VALIDATION_ERROR",
            "clientTs can't be more than 5 minutes ahead of the server clock.",
            "clientTs",
          ),
        );
        expect(await progressCollection(ctx.db).countDocuments()).toBe(0);
      });

      it("rejects the largest safe integer, so one bad save can't freeze the position", async () => {
        const res = await putAt(Number.MAX_SAFE_INTEGER);
        expect(res.status).toBe(400);
        const next = await putAt(NOW.getTime());
        expect(next.body).toMatchObject({
          progress: { positionSec: 12 },
          applied: true,
        });
      });
    });

    it("returns 404 BOOK_NOT_FOUND for an unknown book", async () => {
      const res = await put(
        { positionSec: 1, clientTs: 1 },
        "/api/books/moby-dick/progress",
      );
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("BOOK_NOT_FOUND");
    });
  });
});
