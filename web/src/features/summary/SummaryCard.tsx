import type { SummaryUsage } from "@bcn/shared";
import { SparkleIcon } from "../../components/Icons";
import { SkeletonLines } from "../../components/QueryState";
import { type SummaryState, useSummary } from "./useSummary";

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });
/** The reset moment in the reader's own time zone ("12:00 am" in India). */
const resetTime = (usage: SummaryUsage) =>
  timeFormat.format(new Date(usage.resetsAt));

function usageLabel(usage: SummaryUsage): string {
  if (!usage.configured) return "Not set up";
  if (usage.remaining === 0)
    return `None left today · resets ${resetTime(usage)}`;
  return `${usage.remaining} of ${usage.limit} left today`;
}

/** What screen readers hear (bullets themselves aren't read out one by one). */
function announcement(state: SummaryState): string {
  switch (state.phase) {
    case "running":
      return "Summarising your notes…";
    case "done":
      return `Summary ready: ${state.bullets.length} ${state.bullets.length === 1 ? "point" : "points"}.`;
    case "stopped":
      return "Summary stopped.";
    case "cutoff":
      return "The summary was cut off.";
    default:
      return "";
  }
}

interface SummaryCardProps {
  bookId: string;
  /** Changes when the book's notes change; null while they load. */
  notesFingerprint: string | null;
}

export function SummaryCard({ bookId, notesFingerprint }: SummaryCardProps) {
  const { state, usage, start, stop } = useSummary(bookId, notesFingerprint);
  const running = state.phase === "running";
  const bullets = "bullets" in state ? state.bullets : [];
  const hasResult = state.phase !== "idle" && state.phase !== "failed";

  let failure: string | null = null;
  if (state.phase === "failed") {
    failure =
      state.code === "AI_LIMIT_REACHED" && usage.data
        ? `All ${usage.data.limit} of today's AI summaries have been used. More are available at ${resetTime(usage.data)} (your time).`
        : state.message;
  }

  return (
    <section
      className="summary-card"
      aria-labelledby="summary-heading"
      aria-busy={running}
    >
      <div className="summary-head">
        <h2 id="summary-heading">
          <SparkleIcon size={20} />
          AI summary
        </h2>
        {usage.data && (
          <span className="count-badge">{usageLabel(usage.data)}</span>
        )}
      </div>
      <p className="summary-intro">
        Up to 5 key points, made only from your notes on this book.
      </p>

      {bullets.length > 0 && (
        // Plain text only: whatever the model writes is never treated as HTML.
        <ul className="summary-bullets">
          {bullets.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      )}
      {running && (
        <div className="summary-pending">
          <SkeletonLines lines={bullets.length === 0 ? 2 : 1} />
          <p className="muted small">Summarising your notes…</p>
        </div>
      )}
      {state.phase === "done" && (
        <p className="summary-foot">
          Made only from your{" "}
          {state.notesUsed < state.notesTotal
            ? `newest ${state.notesUsed} of ${state.notesTotal} notes`
            : `${state.notesUsed} ${state.notesUsed === 1 ? "note" : "notes"}`}
          . AI can make mistakes.
        </p>
      )}
      {state.phase === "stopped" && (
        <p className="summary-foot">
          {bullets.length > 0
            ? "Stopped. Showing what arrived."
            : "Stopped before anything arrived."}
        </p>
      )}
      {state.phase === "cutoff" && (
        <p role="alert" className="summary-warning">
          The summary was cut off. {state.reason} Showing what arrived.
        </p>
      )}
      {failure && (
        <p role="alert" className="summary-error">
          {failure}
        </p>
      )}

      <div className="actions">
        {/* One button that becomes Stop, so keyboard focus stays put. */}
        <button
          type="button"
          className={running ? undefined : "primary"}
          onClick={running ? stop : () => void start()}
        >
          {running ? (
            "Stop"
          ) : (
            <>
              <SparkleIcon size={18} />
              {hasResult ? "Summarise again" : "Summarise my notes"}
            </>
          )}
        </button>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {announcement(state)}
      </p>
    </section>
  );
}
