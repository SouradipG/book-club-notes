import { PinIcon } from "../../components/Icons";
import { SkeletonLines } from "../../components/QueryState";
import { QueryState } from "../../components/QueryState";
import { NoteItem } from "./NoteItem";
import type { NotesController } from "./useNotes";

export function NotesList({ ctl }: { ctl: NotesController }) {
  const count = ctl.notes.data?.length;
  return (
    <section className="notes" aria-labelledby="notes-heading">
      <div className="notes-heading-row">
        <h2 id="notes-heading" ref={ctl.headingRef} tabIndex={-1}>
          My notes
        </h2>
        {count !== undefined && count > 0 && (
          <span className="count-badge">
            {count} {count === 1 ? "note" : "notes"}
          </span>
        )}
      </div>

      <QueryState query={ctl.notes} label="notes" skeleton={<NoteSkeletons />}>
        {(list) =>
          list.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon">
                <PinIcon size={28} />
              </span>
              <p className="empty-title">No notes yet.</p>
              <p className="muted">
                Pause the video at a moment worth remembering, write what you
                think, and switch on the pin to save the moment with your note.
              </p>
            </div>
          ) : (
            <ul className="note-list">
              {list.map((note) => (
                <NoteItem
                  key={note.id}
                  bookId={ctl.bookId}
                  note={note}
                  refresh={ctl.refresh}
                  announce={ctl.announce}
                  clearAnnouncement={ctl.clearAnnouncement}
                  onDeleted={() => ctl.headingRef.current?.focus()}
                />
              ))}
            </ul>
          )
        }
      </QueryState>
    </section>
  );
}

function NoteSkeletons() {
  return (
    <div className="note-list">
      {[0, 1].map((i) => (
        <div key={i} className="note note-skeleton">
          <span className="skeleton skeleton-chip" />
          <SkeletonLines lines={2} />
        </div>
      ))}
    </div>
  );
}
