/**
 * The single source of truth for note text rules, used by the API (validation)
 * and the web app (live character counter), so the two can never disagree.
 *
 * Rules:
 *  - Text is normalised to Unicode NFC and trimmed. That normalised form is what
 *    gets counted and what gets stored.
 *  - Missing (null/undefined) or whitespace-only text is empty.
 *  - Length is counted in grapheme clusters ("characters as a person sees them"):
 *    "é", "😀", "👍🏽", "🇮🇳" and "👨‍👩‍👧" each count as 1.
 *  - At most MAX_NOTE_CHARS graphemes, and additionally at most
 *    MAX_NOTE_UTF16_LENGTH UTF-16 code units. The second cap stops a "Zalgo"
 *    note (one grapheme carrying thousands of combining marks) from being
 *    unbounded in size while still counting as only a few characters.
 */

export const MAX_NOTE_CHARS = 2000;

/**
 * Safety cap on the stored string size. Ten UTF-16 units per grapheme on
 * average is well above any real text (ZWJ family emoji, the longest common
 * case, are 8–11 units), so a person typing normally will only ever meet
 * the 2,000-character limit.
 */
export const MAX_NOTE_UTF16_LENGTH = 20_000;

export type NoteTextResult =
  | { ok: true; text: string; length: number }
  | { ok: false; code: "NOTE_EMPTY" | "NOTE_TOO_LONG"; length: number };

// Grapheme segmentation (Unicode UAX #29) does not vary by locale; the locale
// is fixed only so the result never depends on the host's default settings.
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

/** NFC-normalise and trim. Missing text becomes "". Idempotent. */
export function normalizeNoteText(raw: string | null | undefined): string {
  return (raw ?? "").normalize("NFC").trim();
}

/** Number of characters the rules count for this input (after normalising). */
export function countNoteChars(raw: string | null | undefined): number {
  return Array.from(graphemes.segment(normalizeNoteText(raw))).length;
}

/** Apply every note text rule. On success, `text` is the value to store. */
export function validateNoteText(
  raw: string | null | undefined,
): NoteTextResult {
  const text = normalizeNoteText(raw);
  const length = countNoteChars(text);

  if (length === 0) return { ok: false, code: "NOTE_EMPTY", length };
  if (length > MAX_NOTE_CHARS || text.length > MAX_NOTE_UTF16_LENGTH) {
    return { ok: false, code: "NOTE_TOO_LONG", length };
  }
  return { ok: true, text, length };
}
