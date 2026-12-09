import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { createNote, fetchNotes, noteKeys } from "../../api/notes";
import { QueryState } from "../../components/QueryState";
import { draftKeys } from "../../lib/drafts";
import { NoteForm } from "./NoteForm";
import { NoteItem } from "./NoteItem";

export function NotesSection({ bookId }: { bookId: string }) {
  const queryClient = useQueryClient();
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
  /** Clear, then set, so the same message twice is still announced. */
  const announce = useCallback((message: string) => {
    setAnnouncement("");
    window.setTimeout(() => setAnnouncement(message), 50);
  }, []);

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
        onSave={async (text, key) => {
          await createNote(bookId, text, key);
          await refresh();
        }}
        onSaved={() => announce("Note saved.")}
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
