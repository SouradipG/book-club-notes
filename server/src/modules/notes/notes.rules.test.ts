import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { AppError } from "../../errors/AppError";
import {
  createFingerprint,
  orderNotes,
  requireValidNoteText,
} from "./notes.rules";

const note = (
  label: string,
  pinnedAtSec: number | null,
  createdAtMs: number,
  id?: string,
) => ({
  _id: new ObjectId(
    id ?? ObjectId.createFromTime(createdAtMs / 1000).toHexString(),
  ),
  label,
  pinnedAtSec,
  createdAt: new Date(createdAtMs),
});

const labels = (notes: { label: string }[]) => notes.map((n) => n.label);

describe("orderNotes", () => {
  it("puts pinned notes first in video order, then the rest newest first", () => {
    const notes = [
      note("unpinned-old", null, 1_000),
      note("pinned-90s", 90, 2_000),
      note("unpinned-new", null, 5_000),
      note("pinned-10s", 10, 3_000),
      note("unpinned-mid", null, 4_000),
      note("pinned-0s", 0, 6_000),
    ];
    expect(labels(orderNotes(notes))).toEqual([
      "pinned-0s",
      "pinned-10s",
      "pinned-90s",
      "unpinned-new",
      "unpinned-mid",
      "unpinned-old",
    ]);
  });

  it("treats a pin at 0 seconds as pinned (not as falsy)", () => {
    const ordered = orderNotes([
      note("unpinned", null, 9_000),
      note("pinned-0", 0, 1_000),
    ]);
    expect(labels(ordered)).toEqual(["pinned-0", "unpinned"]);
  });

  it("orders notes pinned to the same second oldest first", () => {
    const ordered = orderNotes([
      note("later", 30, 2_000),
      note("earlier", 30, 1_000),
    ]);
    expect(labels(ordered)).toEqual(["earlier", "later"]);
  });

  it("breaks exact ties by id so the order is stable", () => {
    const a = note("a", null, 1_000, "000000000000000000000001");
    const b = note("b", null, 1_000, "000000000000000000000002");
    expect(labels(orderNotes([a, b]))).toEqual(["b", "a"]); // newer id first
    expect(labels(orderNotes([b, a]))).toEqual(["b", "a"]);
  });

  it("does not mutate its input", () => {
    const input = [note("x", null, 1_000), note("y", 5, 2_000)];
    const copy = [...input];
    orderNotes(input);
    expect(input).toEqual(copy);
  });
});

describe("requireValidNoteText", () => {
  it("returns the normalised text", () => {
    expect(requireValidNoteText("  hello  ")).toBe("hello");
  });

  it("throws NOTE_EMPTY on the text field", () => {
    const err = catchError(() => requireValidNoteText("   "));
    expect(err).toMatchObject({
      status: 400,
      code: "NOTE_EMPTY",
      message: "Note text can't be empty.",
      field: "text",
    });
  });

  it("throws NOTE_TOO_LONG with the count", () => {
    const err = catchError(() => requireValidNoteText("a".repeat(2001)));
    expect(err).toMatchObject({
      status: 400,
      code: "NOTE_TOO_LONG",
      message:
        "Note text can be at most 2,000 characters (this one has 2,001).",
      field: "text",
    });
  });
});

describe("createFingerprint", () => {
  it("is the same for the same request and different when anything changes", () => {
    const base = createFingerprint("walden", "hi", null);
    expect(createFingerprint("walden", "hi", null)).toBe(base);
    expect(createFingerprint("meditations", "hi", null)).not.toBe(base);
    expect(createFingerprint("walden", "hi!", null)).not.toBe(base);
    expect(createFingerprint("walden", "hi", 0)).not.toBe(base);
  });
});

function catchError(fn: () => unknown): AppError {
  try {
    fn();
  } catch (err) {
    if (err instanceof AppError) return err;
    throw err;
  }
  throw new Error("expected an AppError");
}
