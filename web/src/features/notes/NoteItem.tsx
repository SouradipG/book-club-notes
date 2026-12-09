import type { Note } from "@bcn/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { deleteNote, updateNote } from "../../api/notes";
import { errorMessage } from "../../components/QueryState";
import { clearDraft, draftKeys, loadDraft } from "../../lib/drafts";
import { formatDateTime, formatVideoTime } from "../../lib/format";
import { usePlayer } from "../video/useVideoProgress";
import { NoteForm } from "./NoteForm";

interface NoteItemProps {
  bookId: string;
  note: Note;
  /** Refreshes the list; resolves when it's up to date. */
  refresh: () => Promise<unknown>;
  announce: (message: string) => void;
  /** Called as an action starts, so an old status message doesn't linger. */
  clearAnnouncement: () => void;
  onDeleted: () => void;
}

const roundPin = (seconds: number) => Math.round(seconds * 10) / 10;

export function NoteItem({
  bookId,
  note,
  refresh,
  announce,
  clearAnnouncement,
  onDeleted,
}: NoteItemProps) {
  const textId = useId();
  const player = usePlayer();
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
    onMutate: clearAnnouncement,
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

  // Setting the pin is idempotent (same value, same result), so a retry is safe.
  const pin = useMutation({
    onMutate: clearAnnouncement,
    mutationFn: async (pinnedAtSec: number | null) => {
      await updateNote(bookId, note.id, { pinnedAtSec });
      await refresh();
    },
    onSuccess: (_data, pinnedAtSec) =>
      announce(
        pinnedAtSec === null
          ? "Pin removed."
          : `Pinned at ${formatVideoTime(pinnedAtSec)}.`,
      ),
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
          onSaveStart={clearAnnouncement}
          onSave={async ({ text }) => {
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

  const busy = remove.isPending || pin.isPending;
  const error = remove.error ?? pin.error;

  return (
    <li className="note">
      {note.pinnedAtSec !== null && (
        <button
          type="button"
          className="pin-jump"
          onClick={() => player?.seekTo(note.pinnedAtSec ?? 0)}
          disabled={!player}
          aria-describedby={textId}
        >
          Jump to {formatVideoTime(note.pinnedAtSec)}
        </button>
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
              disabled={busy}
              aria-describedby={textId}
            >
              {remove.isPending ? "Deleting..." : "Yes, delete"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={busy}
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
              disabled={busy}
              aria-describedby={textId}
            >
              Edit
            </button>
            {player && (
              <button
                type="button"
                onClick={() => pin.mutate(roundPin(player.getCurrentTime()))}
                disabled={busy}
                aria-describedby={textId}
              >
                {note.pinnedAtSec === null
                  ? "Pin to current time"
                  : "Move pin to current time"}
              </button>
            )}
            {note.pinnedAtSec !== null && (
              <button
                type="button"
                onClick={() => pin.mutate(null)}
                disabled={busy}
                aria-describedby={textId}
              >
                Unpin
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              disabled={busy}
              aria-describedby={textId}
            >
              Delete
            </button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {errorMessage(error)}
        </p>
      )}
    </li>
  );
}
