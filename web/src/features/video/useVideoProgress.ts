import { MAX_VIDEO_POSITION_SEC } from "@bcn/shared";
import { useQuery } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { fetchProgress, progressKeys, saveProgress } from "../../api/progress";
import {
  isWorthSaving,
  nextClientTs,
  positionToSave,
  resumePosition,
  SAVE_INTERVAL_MS,
} from "./videoProgress";

/** HTMLMediaElement.HAVE_METADATA: duration is known and seeking works. */
const HAVE_METADATA = 1;

/** What the notes need from the video. */
export interface Player {
  getCurrentTime(): number;
  seekTo(seconds: number): void;
}

export const PlayerContext = createContext<Player | null>(null);
export const usePlayer = (): Player | null => useContext(PlayerContext);

/**
 * Restores the saved position and keeps it saved.
 *
 * Two rules protect the reader's place:
 *  1. Nothing is saved until the saved position has been restored. Otherwise
 *     the 0 the video starts at would overwrite it on page load.
 *  2. Restoring waits for the video's metadata, because seeking before then
 *     is ignored by browsers.
 * Saves: every 5 s while playing, on pause, seek and end, when the tab is
 * hidden or closed, and when leaving the page.
 */
export function useVideoProgress(bookId: string) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const progress = useQuery({
    queryKey: progressKeys.detail(bookId),
    queryFn: ({ signal }) => fetchProgress(bookId, signal),
    // Always read fresh on arrival: a cached value could be older than the
    // save made when the reader last left this page.
    staleTime: 0,
    gcTime: 0,
  });

  const restored = useRef(false);
  const lastSavedSec = useRef<number | null>(null);
  const lastSaveAt = useRef(0);
  const lastClientTs = useRef(0);

  /**
   * Takes the element explicitly: on unmount React has already cleared
   * videoRef by the time effect cleanups run, so the final save would
   * otherwise silently do nothing.
   */
  const save = useCallback(
    (video: HTMLVideoElement, keepalive = false) => {
      if (!restored.current) return; // rule 1
      const position = positionToSave(video);
      if (position === null || !isWorthSaving(position, lastSavedSec.current))
        return;

      const now = Date.now();
      const clientTs = nextClientTs(lastClientTs.current, now);
      lastClientTs.current = clientTs;
      lastSavedSec.current = position;
      lastSaveAt.current = now;
      saveProgress(
        bookId,
        { positionSec: Math.min(position, MAX_VIDEO_POSITION_SEC), clientTs },
        { keepalive },
      ).catch(() => {
        // Not fatal: forget it so the next trigger sends the position again.
        if (lastSavedSec.current === position) lastSavedSec.current = null;
      });
    },
    [bookId],
  );

  // Restore once both the saved position and the metadata are available (rule 2).
  useEffect(() => {
    const video = videoRef.current;
    const saved = progress.data;
    if (!video || !saved || restored.current) return;

    const restore = () => {
      if (restored.current) return; // e.g. the reader already jumped to a pin
      const start = resumePosition(saved.positionSec, video.duration);
      if (Math.abs(video.currentTime - start) > 0.01) video.currentTime = start;
      lastSavedSec.current = start; // restoring isn't a change worth saving
      lastSaveAt.current = Date.now();
      restored.current = true;
    };
    if (video.readyState >= HAVE_METADATA) {
      restore();
      return;
    }
    video.addEventListener("loadedmetadata", restore);
    return () => video.removeEventListener("loadedmetadata", restore);
  }, [progress.data]);

  // Save triggers.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onTimeUpdate = () => {
      if (!video.paused && Date.now() - lastSaveAt.current >= SAVE_INTERVAL_MS)
        save(video);
    };
    const onChange = () => save(video);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") save(video, true);
    };
    const onPageHide = () => save(video, true);

    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("pause", onChange);
    video.addEventListener("seeked", onChange);
    video.addEventListener("ended", onChange);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("pause", onChange);
      video.removeEventListener("seeked", onChange);
      video.removeEventListener("ended", onChange);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      save(video, true); // leaving the page within the app
    };
  }, [save]);

  const player = useMemo<Player>(
    () => ({
      getCurrentTime: () => {
        const t = videoRef.current?.currentTime ?? 0;
        return Number.isFinite(t) ? t : 0;
      },
      seekTo: (seconds) => {
        const video = videoRef.current;
        if (!video) return;
        restored.current = true; // the reader's choice wins over restoring
        const go = () => {
          video.currentTime = seconds;
        };
        if (video.readyState >= HAVE_METADATA) go();
        else video.addEventListener("loadedmetadata", go, { once: true });
        const reduceMotion = window.matchMedia?.(
          "(prefers-reduced-motion: reduce)",
        ).matches;
        video.scrollIntoView?.({
          block: "nearest",
          behavior: reduceMotion ? "auto" : "smooth",
        });
        video.focus({ preventScroll: true });
      },
    }),
    [],
  );

  return {
    videoRef,
    player,
    restoreStatus: progress.isError
      ? "error"
      : progress.isPending
        ? "loading"
        : "ready",
    retryRestore: () => void progress.refetch(),
  } as const;
}
