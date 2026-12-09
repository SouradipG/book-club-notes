import type { Note } from "@bcn/shared";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { deleteNote, updateNote } from "../../api/notes";
import { errorMessage } from "../../components/QueryState";
import { clearDraft, draftKeys, loadDraft } from "../../lib/drafts";
import {
  EditIcon,
  NoteIcon,
  PinIcon,
  PlayIcon,
  TrashIcon,
  UnpinIcon,
} from "../../components/Icons";
import { type MenuAction, MoreMenu } from "../../components/MoreMenu";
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
  const keepButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(editing);
  const wasConfirming = useRef(false);

  useEffect(() => {
    // Asking to delete moves focus to the safe choice; backing out returns it
    // to the note's Edit button.
    if (confirmingDelete) keepButton.current?.focus();
    else if (wasConfirming.current) editButton.current?.focus();
    wasConfirming.current = confirmingDelete;
  }, [confirmingDelete]);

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
      <li className="note note-editing">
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
  const pinned = note.pinnedAtSec !== null;

  const actions: MenuAction[] = [];
  if (player) {
    actions.push({
      label: pinned ? "Move pin to current time" : "Pin to current time",
      icon: <PinIcon size={18} />,
      onSelect: () => pin.mutate(roundPin(player.getCurrentTime())),
    });
  }
  if (pinned) {
    actions.push({
      label: "Unpin",
      icon: <UnpinIcon size={18} />,
      onSelect: () => pin.mutate(null),
    });
  }
  actions.push({
    label: "Delete",
    icon: <TrashIcon size={18} />,
    onSelect: () => setConfirmingDelete(true),
    danger: true,
  });

  return (
    <li className="note" data-pinned={pinned}>
      <div className="note-head">
        {pinned ? (
          <button
            type="button"
            className="time-chip"
            onClick={() => player?.seekTo(note.pinnedAtSec ?? 0)}
            disabled={!player}
            aria-describedby={textId}
          >
            <PlayIcon size={14} />
            <span className="visually-hidden">Jump to</span>{" "}
            {formatVideoTime(note.pinnedAtSec ?? 0)}
          </button>
        ) : (
          <span className="note-kind">
            <NoteIcon size={16} />
            Note
          </span>
        )}
        {!confirmingDelete && (
          <div className="note-tools">
            <button
              type="button"
              ref={editButton}
              className="quiet"
              onClick={() => setEditing(true)}
              disabled={busy}
              aria-describedby={textId}
            >
              <EditIcon size={16} />
              Edit
            </button>
            <MoreMenu actions={actions} describedBy={textId} disabled={busy} />
          </div>
        )}
      </div>
      <p id={textId} className="note-text">
        {note.text}
      </p>
      <p className="note-date">
        <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
        {note.updatedAt !== note.createdAt && " (edited)"}
        {pin.isPending && " · Saving pin..."}
      </p>
      {confirmingDelete && (
        <div className="confirm-row" role="group" aria-label="Confirm delete">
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
            ref={keepButton}
            onClick={() => setConfirmingDelete(false)}
            disabled={busy}
          >
            Keep it
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="field-error">
          {errorMessage(error)}
        </p>
      )}
    </li>
  );
}
