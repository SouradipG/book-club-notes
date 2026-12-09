import { SUMMARY_MAX_BULLET_CHARS } from "@bcn/shared";

/**
 * Turns streamed model text into clean bullets, line by line, as soon as each
 * line is complete. Only lines that look like list items count; anything else
 * (a preamble, a heading) is dropped. Markdown is stripped and each bullet is
 * cut to SUMMARY_MAX_BULLET_CHARS, so the page only ever shows short plain text.
 */
const LIST_ITEM = /^\s*(?:[-*\u{2022}\u{2013}]|\d{1,2}[.)])\s+(.+)$/u;

export function cleanBullet(raw: string): string {
  const text = raw
    .replace(/\*\*|__|`/g, "")
    .replace(/^#+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(text);
  return chars.length > SUMMARY_MAX_BULLET_CHARS
    ? `${chars
        .slice(0, SUMMARY_MAX_BULLET_CHARS - 1)
        .join("")
        .trimEnd()}\u{2026}`
    : text;
}

export class BulletParser {
  private buffer = "";
  /** The model said there was nothing to summarise. */
  sawNoSummary = false;

  /** Feed a chunk; returns the bullets completed by it. */
  push(chunk: string): string[] {
    this.buffer += chunk;
    const lines = this.buffer.split(/\r?\n/);
    this.buffer = lines.pop() ?? "";
    return lines.flatMap((line) => this.line(line));
  }

  /** The stream ended: the last line counts even without a newline. */
  finish(): string[] {
    const rest = this.buffer;
    this.buffer = "";
    return this.line(rest);
  }

  private line(line: string): string[] {
    if (line.trim() === "NO_SUMMARY") {
      this.sawNoSummary = true;
      return [];
    }
    const match = LIST_ITEM.exec(line);
    if (!match) return [];
    const bullet = cleanBullet(match[1] ?? "");
    return bullet ? [bullet] : [];
  }
}
