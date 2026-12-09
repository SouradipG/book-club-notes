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
  /** True if unsaved text from an earlier visit was restored. */
  restored: boolean;
  setText(text: string): void;
  /** The Idempotency-Key for saving the current text; created once, then reused. */
  ensureKey(): string;
  /** Call only after the server has confirmed the save. */
  clear(): void;
}

/**
 * A note's text, written through to localStorage on every change and removed
 * only by clear(), i.e. once the server has confirmed the save.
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
    restored: initial.restored,
    // New text is a new request: it gets a new key on its first save attempt.
    setText: (text) => update({ text }),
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
    },
  };
}
