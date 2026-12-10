import { useCallback, useRef, useState } from "react";
import {
  clearDraft,
  type Draft,
  loadDraft,
  newIdempotencyKey,
  saveDraft,
} from "../../lib/drafts";

export interface DraftState {
  text: string;
  pinnedAtSec: number | null;
  /**
   * True if unsaved text from an earlier visit was restored, until that text
   * (or what it became) is saved: clear() resets it.
   */
  restored: boolean;
  setText(text: string): void;
  setPin(seconds: number | null): void;
  /** The Idempotency-Key for saving the current text and pin; created once, then reused. */
  ensureKey(): string;
  /** Call only after the server has confirmed the save. */
  clear(): void;
}

/** Changing the content makes it a new request, so it drops the old key. */
function withoutKey(draft: Draft): Draft {
  const copy = { ...draft };
  delete copy.idempotencyKey;
  return copy;
}

/**
 * A note's text (and, for new notes, its pin), written through to
 * localStorage on every change and removed only by clear(), i.e. once the
 * server has confirmed the save.
 */
export function useDraft(storageKey: string, initialText: string): DraftState {
  const [initial] = useState(() => {
    const stored = loadDraft(storageKey);
    return {
      draft: stored ?? { text: initialText },
      restored: stored !== null && stored.text !== initialText,
    };
  });
  const [draft, setDraft] = useState<Draft>(initial.draft);
  const [restored, setRestored] = useState(initial.restored);
  // Mirrors state synchronously, so ensureKey works within the same event.
  const current = useRef<Draft>(initial.draft);

  const update = useCallback(
    (next: Draft) => {
      current.current = next;
      setDraft(next);
      if (next.text === initialText && !next.idempotencyKey)
        clearDraft(storageKey);
      else saveDraft(storageKey, next);
    },
    [storageKey, initialText],
  );

  return {
    text: draft.text,
    pinnedAtSec: draft.pinnedAtSec ?? null,
    restored,
    setText: (text) => update({ ...withoutKey(current.current), text }),
    setPin: (seconds) => {
      const next = withoutKey(current.current);
      if (seconds === null) delete next.pinnedAtSec;
      else next.pinnedAtSec = seconds;
      update(next);
    },
    ensureKey: () => {
      const existing = current.current.idempotencyKey;
      if (existing) return existing;
      const key = newIdempotencyKey();
      update({ ...current.current, idempotencyKey: key });
      return key;
    },
    clear: () => {
      clearDraft(storageKey);
      current.current = { text: initialText };
      setDraft(current.current);
      setRestored(false); // the restored text has been saved
    },
  };
}
