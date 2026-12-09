import { createNote } from "../../api/notes";
import { draftKeys } from "../../lib/drafts";
import { usePlayer } from "../video/useVideoProgress";
import { NoteForm } from "./NoteForm";
import type { NotesController } from "./useNotes";

export function NewNote({ ctl }: { ctl: NotesController }) {
  const player = usePlayer();
  const { bookId } = ctl;
  return (
    <div className="composer">
      <NoteForm
        storageKey={draftKeys.newNote(bookId)}
        initialText=""
        label="New note"
        placeholder="What stood out? Pause the video, jot it down, and pin the moment."
        submitLabel="Add note"
        onSave={async ({ text, idempotencyKey, pinnedAtSec }) => {
          await createNote(bookId, text, idempotencyKey, pinnedAtSec);
          await ctl.refresh();
        }}
        onSaveStart={ctl.clearAnnouncement}
        onSaved={() => ctl.announce("Note saved.")}
        {...(player ? { getVideoTime: player.getCurrentTime } : {})}
      />
    </div>
  );
}
