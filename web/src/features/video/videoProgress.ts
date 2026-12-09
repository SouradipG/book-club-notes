/** Pure rules for saving and restoring the video position, tested on their own. */

/** While playing, save at most this often. */
export const SAVE_INTERVAL_MS = 5_000;

/** A position this close to the end counts as "finished": start over next time. */
export const END_THRESHOLD_SEC = 1.5;

/** Positions closer than this to the last save aren't worth another request. */
export const MIN_CHANGE_SEC = 0.5;

/** Where to start playback, given the saved position and the video's length. */
export function resumePosition(savedSec: number, durationSec: number): number {
  const saved = Number.isFinite(savedSec) ? Math.max(0, savedSec) : 0;
  if (!Number.isFinite(durationSec) || durationSec <= 0) return saved; // length unknown
  if (saved >= durationSec - END_THRESHOLD_SEC) return 0; // finished last time
  return saved;
}

/**
 * Client timestamps must strictly increase within a tab, because the server
 * ignores a save whose clientTs isn't newer than the stored one.
 */
export function nextClientTs(previousTs: number, nowMs: number): number {
  return Math.max(nowMs, previousTs + 1);
}

export function isWorthSaving(
  positionSec: number,
  lastSavedSec: number | null,
): boolean {
  return (
    lastSavedSec === null ||
    Math.abs(positionSec - lastSavedSec) >= MIN_CHANGE_SEC
  );
}

/** Position to store: an ended video stores its full length (so it restarts next time). */
export function positionToSave(video: {
  currentTime: number;
  duration: number;
  ended: boolean;
}): number | null {
  const position =
    video.ended && Number.isFinite(video.duration)
      ? video.duration
      : video.currentTime;
  return Number.isFinite(position) && position >= 0
    ? Math.round(position * 1000) / 1000
    : null;
}
