/**
 * The summary allowance resets at midnight India Standard Time: the reviewers
 * are in India, so "resets at midnight" means what they expect. IST is UTC+5:30
 * all year (India has no daylight saving), so a fixed offset is exact. This is
 * the one place the day boundary is defined.
 */
export const SUMMARY_DAY_UTC_OFFSET_MINUTES = 330;

const OFFSET_MS = SUMMARY_DAY_UTC_OFFSET_MINUTES * 60_000;

/** The allowance day `now` falls in ("2026-12-09"), and when the next one starts. */
export function summaryDay(now: Date): { day: string; resetsAt: Date } {
  const local = new Date(now.getTime() + OFFSET_MS);
  const nextLocalMidnight = Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + 1,
  );
  return {
    day: local.toISOString().slice(0, 10),
    resetsAt: new Date(nextLocalMidnight - OFFSET_MS),
  };
}
