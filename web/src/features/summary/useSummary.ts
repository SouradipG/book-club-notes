import type { SummaryUsage } from "@bcn/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, type ClientErrorCode } from "../../api/client";
import {
  fetchSummaryUsage,
  streamSummary,
  summaryKeys,
} from "../../api/summary";
import { errorMessage } from "../../components/QueryState";

export type SummaryState =
  | { phase: "idle" }
  | { phase: "running"; bullets: string[] }
  | { phase: "done"; bullets: string[]; notesUsed: number; notesTotal: number }
  | { phase: "stopped"; bullets: string[] }
  | { phase: "cutoff"; bullets: string[]; reason: string }
  | { phase: "failed"; code: ClientErrorCode | null; message: string };

/**
 * `notesFingerprint` changes whenever the book's notes change (null while they
 * load). A failure shown in the card (e.g. NO_NOTES, "Add a note first") is
 * about the notes as they were, so when they change it goes back to idle
 * instead of contradicting what's on screen. A summary that succeeded or was
 * cut off is kept.
 */
export function useSummary(bookId: string, notesFingerprint: string | null) {
  const queryClient = useQueryClient();
  const usage = useQuery({
    queryKey: summaryKeys.usage,
    queryFn: ({ signal }) => fetchSummaryUsage(signal),
    staleTime: 0,
  });
  const [state, setState] = useState<SummaryState>({ phase: "idle" });
  const running = useRef<AbortController | null>(null);

  const lastFingerprint = useRef(notesFingerprint);
  useEffect(() => {
    if (notesFingerprint === null) return;
    const previous = lastFingerprint.current;
    lastFingerprint.current = notesFingerprint;
    if (previous !== null && previous !== notesFingerprint) {
      setState((s) => (s.phase === "failed" ? { phase: "idle" } : s));
    }
  }, [notesFingerprint]);

  // Leaving the page (or switching book) stops the request, and with it the
  // model call on the server.
  useEffect(() => () => running.current?.abort(), []);

  const setUsage = useCallback(
    (next: SummaryUsage | null) => {
      if (next) queryClient.setQueryData(summaryKeys.usage, next);
      else void queryClient.invalidateQueries({ queryKey: summaryKeys.usage });
    },
    [queryClient],
  );

  const start = useCallback(async () => {
    if (running.current) return;
    const controller = new AbortController();
    running.current = controller;
    setState({ phase: "running", bullets: [] });
    try {
      const outcome = await streamSummary(bookId, {
        signal: controller.signal,
        onBullet: (text) =>
          setState((s) =>
            s.phase === "running" ? { ...s, bullets: [...s.bullets, text] } : s,
          ),
      });
      if (outcome.kind === "done") {
        setState({
          phase: "done",
          bullets: outcome.bullets,
          notesUsed: outcome.notesUsed,
          notesTotal: outcome.notesTotal,
        });
      } else {
        setState({
          phase: "cutoff",
          bullets: outcome.bullets,
          reason:
            outcome.error?.message ??
            "The connection was lost before it finished.",
        });
      }
      setUsage(outcome.usage);
    } catch (err) {
      if (controller.signal.aborted) {
        setState((s) => ({
          phase: "stopped",
          bullets: s.phase === "running" ? s.bullets : [],
        }));
      } else {
        setState({
          phase: "failed",
          code: err instanceof ApiError ? err.code : null,
          message: errorMessage(err),
        });
      }
      setUsage(null);
    } finally {
      running.current = null;
    }
  }, [bookId, setUsage]);

  const stop = useCallback(() => running.current?.abort(), []);

  return { state, usage, start, stop };
}
