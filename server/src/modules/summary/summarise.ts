import { SUMMARY_MAX_BULLETS } from "@bcn/shared";
import { AppError } from "../../errors/AppError";
import { BulletParser } from "./bullets";
import {
  type SummaryModel,
  SummaryModelError,
  type SummaryRequest,
} from "./model";

export interface SummaryTimeouts {
  /** No bullet within this long: give up (nothing has been sent yet). */
  firstBulletTimeoutMs: number;
  /** The whole answer must arrive within this long. Keep under the host's limit (60 s on Vercel). */
  totalTimeoutMs: number;
}

export const DEFAULT_SUMMARY_TIMEOUTS: SummaryTimeouts = {
  // Measured on the free tier: the wait before Google's first output ranged
  // from 0.4 s to 15 s on the same settings, so the first bullet gets plenty
  // of headroom. Both stay under Vercel's 60 s function limit.
  firstBulletTimeoutMs: 35_000,
  totalTimeoutMs: 50_000,
};

/**
 * What happened during one model call, for the log line (never note text):
 * milliseconds from the start to the first chunk and the first bullet (null if
 * none arrived), chunks received, bullets produced, and the model's finish reason.
 */
export interface SummaryStats {
  msToFirstChunk: number | null;
  msToFirstBullet: number | null;
  totalMs: number | null;
  chunks: number;
  bullets: number;
  finishReason: string | null;
  /** The provider's HTTP status and message (key removed), if it failed. */
  providerStatus: number | null;
  providerDetail: string | null;
}

export const emptyStats = (): SummaryStats => ({
  msToFirstChunk: null,
  msToFirstBullet: null,
  totalMs: null,
  chunks: 0,
  bullets: 0,
  finishReason: null,
  providerStatus: null,
  providerDetail: null,
});

export const aiError = {
  busy: () =>
    new AppError(
      503,
      "AI_BUSY",
      "The AI service is busy right now. Please try again in a minute.",
    ),
  unavailable: () =>
    new AppError(
      502,
      "AI_UNAVAILABLE",
      "The AI service isn't responding right now. Please try again later.",
    ),
  refused: () =>
    new AppError(
      502,
      "AI_REFUSED",
      "The AI couldn't make a summary from these notes. Try again, or add more detail to your notes.",
    ),
  timeout: () =>
    new AppError(
      504,
      "AI_TIMEOUT",
      "The AI took too long to answer. Please try again.",
    ),
};

function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof SummaryModelError) return aiError[err.kind]();
  return aiError.unavailable();
}

/** Resolves with the promise, or rejects as soon as the signal aborts. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

/**
 * Bullets from the model, as each one is complete: at most SUMMARY_MAX_BULLETS
 * (the model call is stopped once enough have arrived), within the timeouts.
 * Failures become reader-facing AppErrors (AI_TIMEOUT, AI_BUSY, ...). If
 * `signal` aborts (the reader left), the model call is stopped and the abort
 * is rethrown as is.
 */
export async function* summarise(
  model: SummaryModel,
  request: SummaryRequest,
  signal: AbortSignal,
  timeouts: SummaryTimeouts = DEFAULT_SUMMARY_TIMEOUTS,
  /** Filled in as the call goes, so the caller can log it. */
  stats: SummaryStats = emptyStats(),
): AsyncGenerator<string> {
  const startedAt = Date.now();
  const elapsed = () => Date.now() - startedAt;
  const stop = new AbortController();
  let timedOut = false;
  const onTimeout = () => {
    timedOut = true;
    stop.abort();
  };
  const firstTimer = setTimeout(onTimeout, timeouts.firstBulletTimeoutMs);
  const totalTimer = setTimeout(onTimeout, timeouts.totalTimeoutMs);
  const forwardAbort = () => stop.abort();
  if (signal.aborted) stop.abort();
  signal.addEventListener("abort", forwardAbort);

  const iterator = model.stream(request, stop.signal)[Symbol.asyncIterator]();
  const parser = new BulletParser();
  let sent = 0;
  try {
    for (;;) {
      // Raced against the abort, so even a model that ignores its signal
      // can't hold the request open past a timeout or a cancel.
      const next = await untilAborted(iterator.next(), stop.signal);
      if (!next.done) {
        stats.chunks++;
        stats.msToFirstChunk ??= elapsed();
        if (next.value.finishReason)
          stats.finishReason = next.value.finishReason;
      }
      const bullets = next.done
        ? parser.finish()
        : parser.push(next.value.text);
      for (const bullet of bullets) {
        clearTimeout(firstTimer);
        stats.msToFirstBullet ??= elapsed();
        stats.bullets++;
        yield bullet;
        sent++;
        if (sent === SUMMARY_MAX_BULLETS) return; // enough: finally stops the model
      }
      if (next.done) break;
    }
    if (sent === 0) throw aiError.refused();
  } catch (err) {
    if (err instanceof SummaryModelError) {
      const { finishReason, status, detail } = err.details;
      if (finishReason) stats.finishReason = finishReason;
      if (status !== undefined) stats.providerStatus = status;
      if (detail) stats.providerDetail = detail;
    }
    if (timedOut) throw aiError.timeout();
    if (signal.aborted) throw err;
    throw toAppError(err);
  } finally {
    stats.totalMs = elapsed();
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
    signal.removeEventListener("abort", forwardAbort);
    stop.abort();
    void Promise.resolve(iterator.return?.()).catch(() => {});
  }
}
