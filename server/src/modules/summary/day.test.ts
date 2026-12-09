import { describe, expect, it } from "vitest";
import { SUMMARY_DAY_UTC_OFFSET_MINUTES, summaryDay } from "./day";

describe("summaryDay (midnight India Standard Time)", () => {
  it("is IST, UTC+5:30", () => {
    expect(SUMMARY_DAY_UTC_OFFSET_MINUTES).toBe(330);
  });

  it.each([
    ["2026-12-09T18:29:59.999Z", "2026-12-09", "2026-12-09T18:30:00.000Z"],
    ["2026-12-09T18:30:00.000Z", "2026-12-10", "2026-12-10T18:30:00.000Z"],
    ["2026-12-09T00:00:00.000Z", "2026-12-09", "2026-12-09T18:30:00.000Z"],
    ["2026-12-31T20:00:00.000Z", "2027-01-01", "2027-01-01T18:30:00.000Z"],
    ["2028-02-28T19:00:00.000Z", "2028-02-29", "2028-02-29T18:30:00.000Z"],
  ])("at %s the day is %s and resets at %s", (now, day, resetsAt) => {
    const result = summaryDay(new Date(now));
    expect(result.day).toBe(day);
    expect(result.resetsAt.toISOString()).toBe(resetsAt);
  });
});
