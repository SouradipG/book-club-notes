import { ObjectId } from "mongodb";
import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { notesCollection } from "../../src/db/collections";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

const NOTES = "/api/books/walden/notes";
const UNKNOWN_ID = "0123456789abcdef01234567";

const errorBody = (code: string, message: string, field: string | null) => ({
  error: { code, message, field },
});

let noteId: string;
let createdAt: string;

beforeEach(async () => {
  const res = await request(ctx.app).post(NOTES).send({ text: "Original" });
  noteId = res.body.note.id;
  createdAt = res.body.note.createdAt;
});

const patch = (body: unknown, id = noteId, book = "walden") =>
  request(ctx.app)
    .patch(`/api/books/${book}/notes/${id}`)
    .set("Content-Type", "application/json")
    .send(JSON.stringify(body));

const stored = () =>
  notesCollection(ctx.db).findOne({ _id: new ObjectId(noteId) });

describe("PATCH /api/books/:bookId/notes/:noteId", () => {
  it("edits the text and bumps updatedAt, keeping createdAt", async () => {
    const res = await patch({ text: "  Edited  " });
    expect(res.status).toBe(200);
    expect(res.body.note).toMatchObject({
      id: noteId,
      text: "Edited",
      createdAt,
    });
    expect(Date.parse(res.body.note.updatedAt)).toBeGreaterThanOrEqual(
      Date.parse(createdAt),
    );
    expect((await stored())?.text).toBe("Edited");
  });

  it("applies the same text rules as create", async () => {
    const empty = await patch({ text: "   " });
    expect(empty.status).toBe(400);
    expect(empty.body).toEqual(
      errorBody("NOTE_EMPTY", "Note text can't be empty.", "text"),
    );
    const invisible = await patch({ text: "\u{200B}\u{200B}" });
    expect(invisible.status).toBe(400);
    expect(invisible.body.error.code).toBe("NOTE_EMPTY");
    expect((await stored())?.text).toBe("Original");

    expect((await patch({ text: "a".repeat(2000) })).status).toBe(200);
    const tooLong = await patch({ text: "a".repeat(2001) });
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.error.code).toBe("NOTE_TOO_LONG");

    expect((await stored())?.text).toBe("a".repeat(2000)); // failed edits changed nothing
  });

  describe("pins", () => {
    it("pins, re-pins and unpins a note", async () => {
      const pinned = await patch({ pinnedAtSec: 42 });
      expect(pinned.body.note).toMatchObject({
        pinnedAtSec: 42,
        text: "Original",
      });

      const moved = await patch({ pinnedAtSec: 7.25 });
      expect(moved.body.note.pinnedAtSec).toBe(7.25);

      const unpinned = await patch({ pinnedAtSec: null });
      expect(unpinned.status).toBe(200);
      expect(unpinned.body.note.pinnedAtSec).toBeNull();
      expect((await stored())?.pinnedAtSec).toBeNull();
    });

    it("can pin at exactly 0 seconds", async () => {
      const res = await patch({ pinnedAtSec: 0 });
      expect(res.body.note.pinnedAtSec).toBe(0);
    });

    it("changes text and pin together", async () => {
      const res = await patch({ text: "Both", pinnedAtSec: 3 });
      expect(res.body.note).toMatchObject({ text: "Both", pinnedAtSec: 3 });
    });

    it("moves a newly pinned note to the top of the list", async () => {
      await request(ctx.app).post(NOTES).send({ text: "Newer" });
      await patch({ pinnedAtSec: 99 });
      const list = await request(ctx.app).get(NOTES);
      expect(list.body.notes.map((n: { text: string }) => n.text)).toEqual([
        "Original",
        "Newer",
      ]);
    });

    it("rejects an invalid pin", async () => {
      const res = await patch({ pinnedAtSec: -5 });
      expect(res.status).toBe(400);
      expect(res.body.error).toMatchObject({
        code: "VALIDATION_ERROR",
        field: "pinnedAtSec",
      });
    });
  });

  it("rejects an empty patch", async () => {
    const res = await patch({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual(
      errorBody(
        "VALIDATION_ERROR",
        "Provide text and/or pinnedAtSec to update.",
        null,
      ),
    );
  });

  it.each([
    ["readerId", { readerId: "someone-else" }],
    ["bookId (moving a note)", { text: "x", bookId: "meditations" }],
  ])("rejects an attempt to change %s", async (_label, body) => {
    const res = await patch(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect((await stored())?.text).toBe("Original");
  });

  it.each(["not-an-id", "123", "zzzzzzzzzzzzzzzzzzzzzzzz", "aaaaaaaaaaaa"])(
    "treats a malformed note id (%s) as a client bug: 400",
    async (id) => {
      const res = await patch({ text: "x" }, id);
      expect(res.status).toBe(400);
      expect(res.body).toEqual(
        errorBody(
          "VALIDATION_ERROR",
          "noteId must be a 24-character hexadecimal id.",
          "noteId",
        ),
      );
    },
  );

  it("returns 404 NOT_FOUND for a well-formed id that doesn't exist", async () => {
    const res = await patch({ text: "x" }, UNKNOWN_ID);
    expect(res.status).toBe(404);
    expect(res.body).toEqual(
      errorBody("NOT_FOUND", "Note not found.", "noteId"),
    );
  });

  it("returns 404 when the note belongs to a different book than the URL", async () => {
    const res = await patch({ text: "x" }, noteId, "meditations");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect((await stored())?.text).toBe("Original");
  });

  it("returns 404 for another reader's note and leaves it unchanged", async () => {
    const theirs = new ObjectId();
    await notesCollection(ctx.db).insertOne({
      _id: theirs,
      readerId: "another-reader",
      bookId: "walden",
      text: "theirs",
      pinnedAtSec: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const res = await patch({ text: "hijacked" }, theirs.toHexString());
    expect(res.status).toBe(404);
    expect((await notesCollection(ctx.db).findOne({ _id: theirs }))?.text).toBe(
      "theirs",
    );
  });

  it("returns 404 BOOK_NOT_FOUND for an unknown book", async () => {
    const res = await patch({ text: "x" }, noteId, "moby-dick");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("BOOK_NOT_FOUND");
  });
});

describe("DELETE /api/books/:bookId/notes/:noteId", () => {
  const del = (id = noteId, book = "walden") =>
    request(ctx.app).delete(`/api/books/${book}/notes/${id}`);

  it("deletes the note: 204, then it's gone from the list and the database", async () => {
    const res = await del();
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect((await request(ctx.app).get(NOTES)).body.notes).toEqual([]);
    expect(await stored()).toBeNull();
  });

  it("returns 404 NOT_FOUND when deleting again", async () => {
    await del();
    const again = await del();
    expect(again.status).toBe(404);
    expect(again.body).toEqual(
      errorBody("NOT_FOUND", "Note not found.", "noteId"),
    );
  });

  it("does not delete through another book's URL", async () => {
    const res = await del(noteId, "meditations");
    expect(res.status).toBe(404);
    expect(await stored()).not.toBeNull();
  });

  it("rejects a malformed note id with 400", async () => {
    const res = await del("nope");
    expect(res.status).toBe(400);
    expect(res.body.error.field).toBe("noteId");
  });
});
