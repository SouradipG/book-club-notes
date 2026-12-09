import { QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api/client";

/** Retry only failures that might succeed on their own: network and 5xx. */
export function isTransient(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  return error.status === 0 || error.status >= 500;
}

export function createQueryClient(
  options: { retry?: boolean } = {},
): QueryClient {
  const retry = options.retry ?? true;
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) =>
          retry && isTransient(error) && failureCount < 2,
        refetchOnWindowFocus: false,
        staleTime: 30_000,
        // See mutations below. Offline, a load fails with "You're offline"
        // and a Try again button instead of showing "Loading..." forever.
        networkMode: "always",
      },
      mutations: {
        // Saves are never retried automatically: the user retries, and the
        // Idempotency-Key makes that safe.
        retry: false,
        // TanStack's default ("online") PAUSES a mutation while the browser
        // reports offline and replays it when the connection returns: the
        // save sat on "Saving..." and then went through on its own. "always"
        // runs it now, so apiFetch fails fast with OFFLINE and nothing is
        // saved later without the reader asking.
        networkMode: "always",
      },
    },
  });
}
