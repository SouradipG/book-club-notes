/**
 * Unsaved note text kept in localStorage until the server confirms the save,
 * so a failed request, a refresh or a closed tab never loses what was typed.
 * Storage failures (private mode, quota) are ignored: the app still works,
 * just without the safety net.
 */
export interface Draft {
  text: string;
  /** Video time a new note will be pinned to, if the reader chose to pin it. */
  pinnedAtSec?: number;
  /**
   * Idempotency-Key of the first attempt to save this exact text and pin.
   * Reused on retry, so a save that succeeded but whose response was lost
   * isn't duplicated.
   */
  idempotencyKey?: string;
}

const PREFIX = "bcn:draft:";

export const draftKeys = {
  newNote: (bookId: string) => `${PREFIX}${bookId}:new`,
  editNote: (bookId: string, noteId: string) => `${PREFIX}${bookId}:${noteId}`,
};

export function loadDraft(key: string): Draft | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { text, idempotencyKey, pinnedAtSec } = parsed as Record<
      string,
      unknown
    >;
    if (typeof text !== "string") return null;
    return {
      text,
      ...(typeof pinnedAtSec === "number" && Number.isFinite(pinnedAtSec)
        ? { pinnedAtSec }
        : {}),
      ...(typeof idempotencyKey === "string" ? { idempotencyKey } : {}),
    };
  } catch {
    return null;
  }
}

export function saveDraft(key: string, draft: Draft): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage unavailable or full: keep working without persistence.
  }
}

export function clearDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore, as above.
  }
}

/**
 * 128 random bits as hex. Uses getRandomValues rather than randomUUID because
 * randomUUID only exists in secure contexts, and testing on a phone against
 * the dev server over the LAN (http://192.168...) is not one.
 */
export function newIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
