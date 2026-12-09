import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { createNote, fetchNotes, noteKeys } from "../../api/notes";
import { QueryState } from "../../components/QueryState";
import { draftKeys } from "../../lib/drafts";
import { usePlayer } from "../video/useVideoProgress";
import { NoteForm } from "./NoteForm";
import { NoteItem } from "./NoteItem";

export function NotesSection({ bookId }: { bookId: string }) {
  const queryClient = useQueryClient();
  const player = usePlayer();
  // Keyed by book: a slow response for a previous book lands in that book's
  // cache entry and can never show up here.
  const notes = useQuery({
    queryKey: noteKeys.list(bookId),
    queryFn: ({ signal }) => fetchNotes(bookId, signal),
  });

  const [announcement, setAnnouncement] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);

  const refresh = useCallback(
    () => queryClient.invalidateQueries({ queryKey: noteKeys.list(bookId) }),
    [queryClient, bookId],
  );
  const pendingAnnouncement = useRef<number | undefined>(undefined);
  /** Clears the status line, including a message that is about to appear. */
  const clearAnnouncement = useCallback(() => {
    window.clearTimeout(pendingAnnouncement.current);
    setAnnouncement("");
  }, []);
  /** Clear, then set, so the same message twice is still announced. */
  const announce = useCallback(
    (message: string) => {
      clearAnnouncement();
      pendingAnnouncement.current = window.setTimeout(
        () => setAnnouncement(message),
        50,
      );
    },
    [clearAnnouncement],
  );
  useEffect(() => () => window.clearTimeout(pendingAnnouncement.current), []);

  return (
    <section className="notes" aria-labelledby="notes-heading">
      <h2 id="notes-heading" ref={headingRef} tabIndex={-1}>
        My notes
      </h2>
      <p role="status" className="status-line">
        {announcement}
      </p>

      <NoteForm
        storageKey={draftKeys.newNote(bookId)}
        initialText=""
        label="New note"
        submitLabel="Add note"
        onSave={async ({ text, idempotencyKey, pinnedAtSec }) => {
          await createNote(bookId, text, idempotencyKey, pinnedAtSec);
          await refresh();
        }}
        onSaveStart={clearAnnouncement}
        onSaved={() => announce("Note saved.")}
        {...(player ? { getVideoTime: player.getCurrentTime } : {})}
      />

      <QueryState query={notes} label="notes">
        {(list) =>
          list.length === 0 ? (
            <p className="muted">No notes yet.</p>
          ) : (
            <ul className="note-list">
              {list.map((note) => (
                <NoteItem
                  key={note.id}
                  bookId={bookId}
                  note={note}
                  refresh={refresh}
                  announce={announce}
                  clearAnnouncement={clearAnnouncement}
                  onDeleted={() => headingRef.current?.focus()}
                />
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}
