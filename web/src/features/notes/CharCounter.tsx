import { MAX_NOTE_CHARS, type NoteTextResult } from "@bcn/shared";

const fmt = (n: number) => n.toLocaleString("en-US");

/**
 * Uses the exact same rule as the API (shared/noteText): characters as a
 * person sees them, so an emoji counts as one.
 */
export function CharCounter({
  id,
  result,
}: {
  id: string;
  result: NoteTextResult;
}) {
  const over = result.length - MAX_NOTE_CHARS;
  const tooLong = !result.ok && result.code === "NOTE_TOO_LONG";
  let text = `${fmt(result.length)} / ${fmt(MAX_NOTE_CHARS)} characters`;
  if (over > 0) text += `, ${fmt(over)} over the limit`;
  else if (tooLong) text += ", too long to save";
  // Only invisible characters (e.g. zero-width spaces): the box looks empty
  // but the count isn't 0, so say why it can't be saved.
  else if (!result.ok && result.length > 0) text += ", nothing visible to save";

  return (
    <p id={id} className={tooLong ? "counter counter-over" : "counter"}>
      {text}
    </p>
  );
}
