import { describe, expect, it } from "vitest";
import {
  MAX_NOTE_CHARS,
  MAX_NOTE_UTF16_LENGTH,
  countNoteChars,
  normalizeNoteText,
  validateNoteText,
} from "./noteText";

// Escapes keep the exact code points visible and immune to editor/encoding changes.
const E_ACUTE_COMPOSED = "\u{E9}"; // é as one code point
const E_ACUTE_DECOMPOSED = "e\u{301}"; // e + combining acute accent
const GRINNING = "\u{1F600}"; // 😀: 1 code point, 2 UTF-16 units
const THUMBS_UP_MEDIUM = "\u{1F44D}\u{1F3FD}"; // 👍🏽: 2 code points
const FLAG_INDIA = "\u{1F1EE}\u{1F1F3}"; // 🇮🇳: 2 regional-indicator code points
const FAMILY = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}"; // 👨‍👩‍👧: 5 code points, 8 UTF-16 units

describe("empty text", () => {
  it.each([
    ["undefined (missing)", undefined],
    ["null", null],
    ["empty string", ""],
    ["spaces", "     "],
    ["tabs and newlines", "\t\n \r\n\t"],
    ["non-breaking and ideographic spaces", "\u{A0}\u{3000}\u{2003}"],
  ])("rejects %s as NOTE_EMPTY", (_label, input) => {
    expect(validateNoteText(input)).toEqual({
      ok: false,
      code: "NOTE_EMPTY",
      length: 0,
    });
  });
});

describe("normalisation", () => {
  it("trims surrounding whitespace and returns the trimmed text", () => {
    expect(validateNoteText("  \n hello world \t\n")).toEqual({
      ok: true,
      text: "hello world",
      length: 11,
    });
  });

  it("keeps whitespace inside the text", () => {
    expect(validateNoteText(" line one\n\nline two ")).toMatchObject({
      text: "line one\n\nline two",
    });
  });

  it("stores decomposed characters in composed (NFC) form", () => {
    const result = validateNoteText(`caf${E_ACUTE_DECOMPOSED}`);
    expect(result).toEqual({
      ok: true,
      text: `caf${E_ACUTE_COMPOSED}`,
      length: 4,
    });
  });

  it("is idempotent", () => {
    const once = normalizeNoteText(`  caf${E_ACUTE_DECOMPOSED}  `);
    expect(normalizeNoteText(once)).toBe(once);
  });
});

describe("character counting (graphemes)", () => {
  it.each([
    ["composed é", E_ACUTE_COMPOSED],
    ["decomposed é", E_ACUTE_DECOMPOSED],
    ["basic emoji", GRINNING],
    ["emoji with skin tone", THUMBS_UP_MEDIUM],
    ["flag", FLAG_INDIA],
    ["ZWJ family emoji", FAMILY],
  ])("counts %s as one character", (_label, input) => {
    expect(countNoteChars(input)).toBe(1);
  });

  it("counts a mixed string the way a person would", () => {
    expect(countNoteChars(`Hi ${FAMILY}${FLAG_INDIA}!`)).toBe(6);
  });

  it("counts CRLF as one character", () => {
    expect(countNoteChars("a\r\nb")).toBe(3);
  });

  it("does not count surrounding whitespace", () => {
    expect(countNoteChars("  abc  \n")).toBe(3);
  });

  it("matches the length reported by validateNoteText", () => {
    const input = ` ${GRINNING} note ${FAMILY} `;
    expect(validateNoteText(input).length).toBe(countNoteChars(input));
  });
});

describe("2,000 character limit", () => {
  it("allows exactly 2,000 characters", () => {
    const input = "a".repeat(MAX_NOTE_CHARS);
    expect(validateNoteText(input)).toEqual({
      ok: true,
      text: input,
      length: 2000,
    });
  });

  it("rejects 2,001 characters as NOTE_TOO_LONG", () => {
    expect(validateNoteText("a".repeat(MAX_NOTE_CHARS + 1))).toEqual({
      ok: false,
      code: "NOTE_TOO_LONG",
      length: 2001,
    });
  });

  it("allows 2,000 characters plus surrounding whitespace", () => {
    const result = validateNoteText(`\n  ${"a".repeat(MAX_NOTE_CHARS)}  \n`);
    expect(result).toMatchObject({ ok: true, length: 2000 });
  });

  it("allows 2,000 emoji even though the string is far longer in UTF-16 units", () => {
    const input = FAMILY.repeat(MAX_NOTE_CHARS);
    expect(input.length).toBe(16_000); // proves the rule is not String.length
    expect(validateNoteText(input)).toMatchObject({ ok: true, length: 2000 });
  });

  it("rejects 2,001 emoji", () => {
    expect(validateNoteText(GRINNING.repeat(MAX_NOTE_CHARS + 1))).toMatchObject(
      {
        ok: false,
        code: "NOTE_TOO_LONG",
        length: 2001,
      },
    );
  });

  it("allows 2,000 decomposed accented characters (counted after NFC)", () => {
    const result = validateNoteText(E_ACUTE_DECOMPOSED.repeat(MAX_NOTE_CHARS));
    expect(result).toMatchObject({ ok: true, length: 2000 });
  });
});

describe("raw size cap", () => {
  it("rejects a few characters carrying a huge number of combining marks", () => {
    // One visible character with 25,000 combining overlays: 1 grapheme, far too big.
    const zalgo = `a${"\u{336}".repeat(25_000)}`;
    const result = validateNoteText(zalgo);
    expect(result).toEqual({ ok: false, code: "NOTE_TOO_LONG", length: 1 });
  });

  it("allows text right at the cap", () => {
    // 1 base character + combining marks, totalling exactly the cap in UTF-16 units.
    const atCap = `a${"\u{336}".repeat(MAX_NOTE_UTF16_LENGTH - 1)}`;
    expect(atCap.length).toBe(MAX_NOTE_UTF16_LENGTH);
    expect(validateNoteText(atCap)).toMatchObject({ ok: true, length: 1 });
  });
});
