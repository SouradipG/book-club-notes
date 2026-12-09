import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiError } from "../api/client";

export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

interface ErrorWithRetryProps {
  error: unknown;
  onRetry: () => void;
  retrying?: boolean;
}

export function ErrorWithRetry({
  error,
  onRetry,
  retrying = false,
}: ErrorWithRetryProps) {
  return (
    <div role="alert" className="error-box">
      <p>{errorMessage(error)}</p>
      <button type="button" onClick={onRetry} disabled={retrying}>
        {retrying ? "Retrying..." : "Try again"}
      </button>
    </div>
  );
}

interface QueryStateProps<T> {
  query: UseQueryResult<T>;
  /** What is loading, for the status message, e.g. "books". */
  label: string;
  children: (data: T) => ReactNode;
}

/** The three states every loaded thing has: loading, error with retry, data. */
export function QueryState<T>({ query, label, children }: QueryStateProps<T>) {
  if (query.isPending) {
    return (
      <p role="status" className="muted loading">
        Loading {label}...
      </p>
    );
  }
  if (query.isError) {
    return (
      <ErrorWithRetry
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  return <>{children(query.data)}</>;
}
