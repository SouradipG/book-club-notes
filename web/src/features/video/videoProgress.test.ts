import { describe, expect, it } from "vitest";
import {
  isWorthSaving,
  nextClientTs,
  positionToSave,
  resumePosition,
} from "./videoProgress";

describe("resumePosition", () => {
  it("resumes where the reader stopped", () => {
    expect(resumePosition(42.5, 60)).toBe(42.5);
  });

  it("starts over if the video was finished (saved at or near the end)", () => {
    expect(resumePosition(60, 60)).toBe(0);
    expect(resumePosition(58.6, 60)).toBe(0); // within 1.5 s of the end
    expect(resumePosition(58.4, 60)).toBe(58.4);
  });

  it("starts at 0 when nothing was saved", () => {
    expect(resumePosition(0, 60)).toBe(0);
  });

  it("keeps the saved position when the length is unknown", () => {
    expect(resumePosition(30, Number.NaN)).toBe(30);
    expect(resumePosition(30, Number.POSITIVE_INFINITY)).toBe(30);
  });

  it("never returns a negative or non-finite start", () => {
    expect(resumePosition(-5, 60)).toBe(0);
    expect(resumePosition(Number.NaN, 60)).toBe(0);
  });
});

describe("nextClientTs", () => {
  it("uses the clock when it has moved on", () => {
    expect(nextClientTs(1000, 2000)).toBe(2000);
  });

  it("still increases when two saves happen in the same millisecond or the clock goes back", () => {
    expect(nextClientTs(2000, 2000)).toBe(2001);
    expect(nextClientTs(2000, 1500)).toBe(2001);
  });
});

describe("isWorthSaving", () => {
  it("saves the first time and after a real change, not for tiny ones", () => {
    expect(isWorthSaving(10, null)).toBe(true);
    expect(isWorthSaving(10.2, 10)).toBe(false);
    expect(isWorthSaving(10.5, 10)).toBe(true);
    expect(isWorthSaving(3, 10)).toBe(true);
  });
});

describe("positionToSave", () => {
  it("uses the current time, rounded to milliseconds", () => {
    expect(
      positionToSave({ currentTime: 12.34567, duration: 60, ended: false }),
    ).toBe(12.346);
  });

  it("stores the full length for an ended video", () => {
    expect(
      positionToSave({ currentTime: 59.98, duration: 60, ended: true }),
    ).toBe(60);
  });

  it("refuses positions that can't be saved", () => {
    expect(
      positionToSave({ currentTime: Number.NaN, duration: 60, ended: false }),
    ).toBeNull();
  });
});
