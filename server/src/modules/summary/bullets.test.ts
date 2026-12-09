import { describe, expect, it } from "vitest";
import { BulletParser, cleanBullet } from "./bullets";

const parseAll = (chunks: string[]) => {
  const parser = new BulletParser();
  const out = chunks.flatMap((c) => parser.push(c));
  return { out: [...out, ...parser.finish()], parser };
};

describe("BulletParser", () => {
  it("emits each bullet once its line is complete, across chunk boundaries", () => {
    const parser = new BulletParser();
    expect(parser.push("- One")).toEqual([]);
    expect(parser.push(" two\n- Thr")).toEqual(["One two"]);
    expect(parser.push("ee\r\n")).toEqual(["Three"]);
    expect(parser.finish()).toEqual([]);
  });

  it("accepts common list markers and keeps a last line without a newline", () => {
    expect(
      parseAll(["* a\n", "\u{2022} b\n", "1. c\n", "2) d\n", "- e"]).out,
    ).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("drops lines that aren't list items (preambles, headings, blanks)", () => {
    expect(
      parseAll(["Here is a summary:\n\n## Points\n- Real point\nThanks!"]).out,
    ).toEqual(["Real point"]);
  });

  it("notices NO_SUMMARY", () => {
    const { out, parser } = parseAll(["NO_SUMMARY"]);
    expect(out).toEqual([]);
    expect(parser.sawNoSummary).toBe(true);
  });
});

describe("cleanBullet", () => {
  it("strips Markdown and squeezes spaces", () => {
    expect(cleanBullet("**Bold**   and `code` and __under__")).toBe(
      "Bold and code and under",
    );
  });

  it("cuts long bullets to 240 characters, counting emoji as one", () => {
    const long = cleanBullet("\u{1F600}".repeat(300));
    expect(Array.from(long)).toHaveLength(240);
    expect(long.endsWith("\u{2026}")).toBe(true);
    expect(cleanBullet("x".repeat(240))).toBe("x".repeat(240));
  });
});
