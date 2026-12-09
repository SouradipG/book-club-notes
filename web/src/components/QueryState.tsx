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
  /** Placeholder shapes shown while loading (decorative). */
  skeleton?: ReactNode;
  children: (data: T) => ReactNode;
}

/** The three states every loaded thing has: loading, error with retry, data. */
export function QueryState<T>({
  query,
  label,
  skeleton,
  children,
}: QueryStateProps<T>) {
  if (query.isPending) {
    return (
      <div role="status" className="loading">
        <span className="visually-hidden">Loading {label}...</span>
        <div aria-hidden="true">{skeleton ?? <SkeletonLines lines={3} />}</div>
      </div>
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

/** Grey bars in the shape of text, shimmering unless reduced motion is on. */
export function SkeletonLines({ lines }: { lines: number }) {
  return (
    <div className="skeleton-lines">
      {Array.from({ length: lines }, (_, i) => (
        <span key={i} className="skeleton skeleton-line" />
      ))}
    </div>
  );
}
