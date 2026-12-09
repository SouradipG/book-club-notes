import type { Note } from "@bcn/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { deleteNote, updateNote } from "../../api/notes";
import { errorMessage } from "../../components/QueryState";
import { clearDraft, draftKeys, loadDraft } from "../../lib/drafts";
import { formatDateTime, formatVideoTime } from "../../lib/format";
import { NoteForm } from "./NoteForm";

interface NoteItemProps {
  bookId: string;
  note: Note;
  /** Refreshes the list; resolves when it's up to date. */
  refresh: () => Promise<unknown>;
  announce: (message: string) => void;
  onDeleted: () => void;
}

export function NoteItem({
  bookId,
  note,
  refresh,
  announce,
  onDeleted,
}: NoteItemProps) {
  const textId = useId();
  const editKey = draftKeys.editNote(bookId, note.id);
  // An unsaved edit from earlier (failed save, refresh) reopens the editor.
  const [editing, setEditing] = useState(() => {
    const draft = loadDraft(editKey);
    return draft !== null && draft.text !== note.text;
  });
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);

  useEffect(() => {
    // Return focus to the Edit button when the editor closes.
    if (wasEditing.current && !editing) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  const remove = useMutation({
    mutationFn: async () => {
      await deleteNote(bookId, note.id);
      await refresh();
    },
    onSuccess: () => {
      clearDraft(editKey);
      announce("Note deleted.");
      onDeleted();
    },
  });

  if (editing) {
    return (
      <li className="note">
        <NoteForm
          storageKey={editKey}
          initialText={note.text}
          label="Edit note"
          submitLabel="Save changes"
          autoFocus
          onSave={async (text) => {
            await updateNote(bookId, note.id, { text });
            await refresh();
          }}
          onSaved={() => {
            setEditing(false);
            announce("Note updated.");
          }}
          onCancel={() => {
            clearDraft(editKey);
            setEditing(false);
          }}
        />
      </li>
    );
  }

  return (
    <li className="note">
      {note.pinnedAtSec !== null && (
        <p className="pin">Pinned at {formatVideoTime(note.pinnedAtSec)}</p>
      )}
      <p id={textId} className="note-text">
        {note.text}
      </p>
      <p className="muted small">
        <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
        {note.updatedAt !== note.createdAt && " (edited)"}
      </p>
      <div className="actions">
        {confirmingDelete ? (
          <>
            <span>Delete this note?</span>
            <button
              type="button"
              className="danger"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              aria-describedby={textId}
            >
              {remove.isPending ? "Deleting..." : "Yes, delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={remove.isPending}
            >
              Keep it
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              ref={editButton}
              onClick={() => setEditing(true)}
              aria-describedby={textId}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              aria-describedby={textId}
            >
              Delete
            </button>
          </>
        )}
      </div>
      {remove.isError && (
        <p role="alert" className="field-error">
          {errorMessage(remove.error)}
        </p>
      )}
    </li>
  );
}
