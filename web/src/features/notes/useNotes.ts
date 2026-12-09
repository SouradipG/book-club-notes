import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchNotes, noteKeys } from "../../api/notes";

/**
 * Everything the note composer and the note list share: the list query, a
 * refresh, and the one status message (shown as a toast, read out by screen
 * readers). The composer and the list sit in different columns on desktop.
 */
export function useNotes(bookId: string) {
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
  const pendingAnnouncement = useRef<number | undefined>(undefined);
  /** Clears the status message, including one that is about to appear. */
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

  return {
    bookId,
    notes,
    refresh,
    announcement,
    announce,
    clearAnnouncement,
    headingRef,
  };
}

export type NotesController = ReturnType<typeof useNotes>;
