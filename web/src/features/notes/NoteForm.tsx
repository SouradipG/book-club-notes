import { normalizeNoteText, validateNoteText } from "@bcn/shared";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useId } from "react";
import { errorMessage } from "../../components/QueryState";
import { CharCounter } from "./CharCounter";
import { useDraft } from "./useDraft";

interface NoteFormProps {
  /** localStorage key for the draft. */
  storageKey: string;
  /** "" for a new note, the current text when editing. */
  initialText: string;
  label: string;
  submitLabel: string;
  /** Must resolve only once the server has confirmed the save. */
  onSave: (text: string, idempotencyKey: string) => Promise<unknown>;
  onSaved: () => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}

export function NoteForm({
  storageKey,
  initialText,
  label,
  submitLabel,
  onSave,
  onSaved,
  onCancel,
  autoFocus = false,
}: NoteFormProps) {
  const id = useId();
  const draft = useDraft(storageKey, initialText);
  const save = useMutation({
    mutationFn: ({ text, key }: { text: string; key: string }) =>
      onSave(text, key),
  });
  const validation = validateNoteText(draft.text);
  const unchanged =
    initialText !== "" &&
    normalizeNoteText(draft.text) === normalizeNoteText(initialText);
  const canSubmit = validation.ok && !unchanged && !save.isPending;

  /**
   * Double submits are stopped twice over: React applies `disabled` (isPending)
   * before the next click or Enter is handled, and even if two requests did go
   * out they carry the same Idempotency-Key, so the server creates one note.
   */
  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;
    try {
      // Same key for every retry of this text, so a save that actually
      // succeeded (but whose response was lost) is never duplicated.
      const key = draft.ensureKey();
      await save.mutateAsync({ text: draft.text, key });
      draft.clear(); // only now: the server has the note
      save.reset();
      onSaved();
    } catch {
      // The error is shown below; the text stays in the field and in storage.
    }
  }

  const counterId = `${id}-count`;
  const errorId = `${id}-error`;

  return (
    <form className="note-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor={id}>{label}</label>
      {draft.restored && <p className="muted">Restored your unsaved text.</p>}
      <textarea
        id={id}
        value={draft.text}
        rows={4}
        autoFocus={autoFocus}
        aria-describedby={save.isError ? `${counterId} ${errorId}` : counterId}
        aria-invalid={!validation.ok && validation.code === "NOTE_TOO_LONG"}
        onChange={(e) => {
          draft.setText(e.target.value);
          if (save.isError) save.reset();
        }}
      />
      <CharCounter id={counterId} result={validation} />
      {save.isError && (
        <p id={errorId} role="alert" className="field-error">
          {errorMessage(save.error)} Your text has been kept, so you can try
          again.
        </p>
      )}
      <div className="actions">
        <button type="submit" disabled={!canSubmit}>
          {save.isPending ? "Saving..." : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={save.isPending}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
