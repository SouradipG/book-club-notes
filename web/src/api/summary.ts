import {
  type ErrorBody,
  SUMMARY_CONTENT_TYPE,
  type SummaryEvent,
  type SummaryUsage,
  type SummaryUsageResponse,
} from "@bcn/shared";
import { apiFetch, openStream } from "./client";

export const summaryKeys = { usage: ["summary-usage"] as const };

export async function fetchSummaryUsage(
  signal?: AbortSignal,
): Promise<SummaryUsage> {
  const body = await apiFetch<SummaryUsageResponse>("/api/summary/usage", {
    ...(signal ? { signal } : {}),
  });
  return body.usage;
}

export type SummaryOutcome =
  | {
      kind: "done";
      bullets: string[];
      notesUsed: number;
      notesTotal: number;
      usage: SummaryUsage;
    }
  | {
      /** Some bullets arrived, then it broke off. */
      kind: "cutoff";
      bullets: string[];
      error: ErrorBody["error"] | null;
      usage: SummaryUsage | null;
    };

/**
 * Streams a book's summary, calling onBullet as each one arrives. Errors
 * before anything is generated reject with an ApiError (NO_NOTES,
 * AI_LIMIT_REACHED, ...). Aborting the signal stops the request (and the
 * server stops the model) and rejects with an AbortError.
 */
export async function streamSummary(
  bookId: string,
  {
    signal,
    onBullet,
  }: { signal: AbortSignal; onBullet: (text: string) => void },
): Promise<SummaryOutcome> {
  const response = await openStream(
    `/api/books/${encodeURIComponent(bookId)}/summary`,
    { signal, accept: SUMMARY_CONTENT_TYPE },
  );
  const bullets: string[] = [];
  const cutoff = (
    error: ErrorBody["error"] | null,
    usage: SummaryUsage | null,
  ): SummaryOutcome => ({ kind: "cutoff", bullets, error, usage });

  const reader = response.body!.getReader();
  const decoder = new TextDecoder(); // stream mode keeps split characters intact
  // Browsers end a pending read when the fetch is aborted, but not every
  // implementation does; cancelling the reader ends it everywhere.
  const onAbort = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", onAbort, { once: true });
  const aborted = () =>
    new DOMException("The request was aborted.", "AbortError");
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (signal.aborted) throw aborted();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as SummaryEvent;
        if (event.type === "bullet") {
          bullets.push(event.text);
          onBullet(event.text);
        } else if (event.type === "done") {
          return {
            kind: "done",
            bullets,
            notesUsed: event.notesUsed,
            notesTotal: event.notesTotal,
            usage: event.usage,
          };
        } else {
          return cutoff(event.error, event.usage);
        }
      }
    }
  } catch (err) {
    if (signal.aborted) throw err;
    return cutoff(null, null); // the connection broke mid-way
  } finally {
    signal.removeEventListener("abort", onAbort);
    reader.cancel().catch(() => {});
  }
  return cutoff(null, null); // ended without saying it was done
}
