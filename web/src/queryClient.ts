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
      },
      // Saves are never retried automatically: the user retries, and the
      // Idempotency-Key makes that safe.
      mutations: { retry: false },
    },
  });
}
