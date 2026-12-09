import { normalizeNoteText, validateNoteText } from "@bcn/shared";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useId } from "react";
import { errorMessage } from "../../components/QueryState";
import { formatVideoTime } from "../../lib/format";
import { CharCounter } from "./CharCounter";
import { useDraft } from "./useDraft";

interface SaveInput {
  text: string;
  idempotencyKey: string;
  pinnedAtSec: number | null;
}

interface NoteFormProps {
  /** localStorage key for the draft. */
  storageKey: string;
  /** "" for a new note, the current text when editing. */
  initialText: string;
  label: string;
  /** A hint inside the empty box (the label still names it). */
  placeholder?: string;
  submitLabel: string;
  /** Must resolve only once the server has confirmed the save. */
  onSave: (input: SaveInput) => Promise<unknown>;
  onSaved: () => void;
  /** Called as a save starts, e.g. to clear an old "Note saved." message. */
  onSaveStart?: () => void;
  onCancel?: () => void;
  /** Offer "pin to the video's current time" (new notes only). */
  getVideoTime?: () => number;
  autoFocus?: boolean;
}

/** Pins are stored to a tenth of a second. */
const roundPin = (seconds: number) => Math.round(seconds * 10) / 10;

export function NoteForm({
  storageKey,
  initialText,
  label,
  placeholder,
  submitLabel,
  onSave,
  onSaved,
  onSaveStart,
  onCancel,
  getVideoTime,
  autoFocus = false,
}: NoteFormProps) {
  const id = useId();
  const draft = useDraft(storageKey, initialText);
  const save = useMutation({ mutationFn: (input: SaveInput) => onSave(input) });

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
    onSaveStart?.();
    try {
      // Same key (and same pin time) for every retry of this draft, so a save
      // that actually succeeded but whose response was lost is never duplicated.
      const idempotencyKey = draft.ensureKey();
      await save.mutateAsync({
        text: draft.text,
        idempotencyKey,
        pinnedAtSec: draft.pinnedAtSec,
      });
      draft.clear(); // only now: the server has the note
      save.reset();
      onSaved();
    } catch {
      // The error is shown below; the text stays in the field and in storage.
    }
  }

  const counterId = `${id}-count`;
  const errorId = `${id}-error`;
  const pinId = `${id}-pin`;

  return (
    <form className="note-form" onSubmit={handleSubmit} noValidate>
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      {draft.restored && <p className="muted">Restored your unsaved text.</p>}
      <textarea
        id={id}
        value={draft.text}
        rows={4}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-describedby={save.isError ? `${counterId} ${errorId}` : counterId}
        aria-invalid={!validation.ok && validation.code === "NOTE_TOO_LONG"}
        onChange={(e) => {
          draft.setText(e.target.value);
          if (save.isError) save.reset();
        }}
      />
      <CharCounter id={counterId} result={validation} />
      {getVideoTime && (
        <label className="checkbox-row pin-toggle">
          <input
            id={pinId}
            type="checkbox"
            className="switch"
            checked={draft.pinnedAtSec !== null}
            disabled={save.isPending}
            onChange={(e) => {
              // The time is captured when ticked, and shown, so the reader sees
              // exactly what will be saved. Untick and tick again to update it.
              draft.setPin(e.target.checked ? roundPin(getVideoTime()) : null);
              if (save.isError) save.reset();
            }}
          />
          <span className="pin-label">
            {draft.pinnedAtSec !== null
              ? `Pin to the video at ${formatVideoTime(draft.pinnedAtSec)}`
              : "Pin to the video's current time"}
          </span>
        </label>
      )}
      {save.isError && (
        <p id={errorId} role="alert" className="field-error">
          {errorMessage(save.error)} Your text has been kept, so you can try
          again.
        </p>
      )}
      <div className="actions form-actions">
        <button type="submit" className="primary" disabled={!canSubmit}>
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
