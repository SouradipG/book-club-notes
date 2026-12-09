import type { ErrorBody, ErrorCode } from "@bcn/shared";

/** Server error codes, plus the two failures that never reach the server. */
export type ClientErrorCode =
  ErrorCode | "NETWORK_ERROR" | "UNEXPECTED_RESPONSE";

/** Every failed API call becomes one of these, so the UI handles one shape. */
export class ApiError extends Error {
  override name = "ApiError";
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly field: string | null;

  constructor(
    status: number,
    code: ClientErrorCode,
    message: string,
    field: string | null = null,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

function isErrorBody(value: unknown): value is ErrorBody {
  if (typeof value !== "object" || value === null) return false;
  const error = (value as { error?: unknown }).error;
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { code?: unknown }).code === "string" &&
    typeof (error as { message?: unknown }).message === "string"
  );
}

export interface ApiRequest {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Sent as a JSON body. */
  json?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Let the request outlive the page (used when the tab is hidden or closed). */
  keepalive?: boolean;
}

/**
 * Same-origin JSON fetch. Resolves with the parsed body (undefined for 204);
 * rejects with an ApiError for HTTP errors, network failures and non-JSON
 * responses. Aborts (AbortError) are passed through untouched.
 */
export async function apiFetch<T>(
  path: string,
  request: ApiRequest = {},
): Promise<T> {
  const { method = "GET", json, headers = {}, signal, keepalive } = request;
  const init: RequestInit = {
    method,
    headers: {
      Accept: "application/json",
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    ...(signal ? { signal } : {}),
    ...(keepalive ? { keepalive } : {}),
  };

  let response: Response;
  try {
    // Absolute URL so the same code works in the browser and in tests.
    response = await fetch(new URL(path, window.location.origin), init);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Can't reach the server. Check your connection and try again.",
    );
  }

  if (response.status === 204) return undefined as T;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      "UNEXPECTED_RESPONSE",
      `The server sent an unexpected response (${response.status}).`,
    );
  }

  if (!response.ok) {
    if (isErrorBody(body)) {
      const { code, message, field } = body.error;
      throw new ApiError(response.status, code, message, field ?? null);
    }
    throw new ApiError(
      response.status,
      "UNEXPECTED_RESPONSE",
      `The server sent an unexpected response (${response.status}).`,
    );
  }
  return body as T;
}
