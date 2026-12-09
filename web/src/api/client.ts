import type { ErrorBody, ErrorCode } from "@bcn/shared";

/** Server error codes, plus the failures that happen on the way to it. */
export type ClientErrorCode =
  ErrorCode | "NETWORK_ERROR" | "OFFLINE" | "TIMEOUT" | "UNEXPECTED_RESPONSE";

/**
 * How long a request may take, response body included, before it is aborted.
 * Aborting matters as much as the message: the browser drops the request, so
 * one stuck in a queue (bad signal, airplane mode) can't go out later behind
 * the reader's back. A request the server did receive before the abort is
 * covered by the Idempotency-Key: the retry gets the same note back.
 */
export const REQUEST_TIMEOUT_MS = 10_000;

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
  /** Defaults to REQUEST_TIMEOUT_MS. */
  timeoutMs?: number;
}

const isOffline = () =>
  typeof navigator !== "undefined" && navigator.onLine === false;

const offlineError = () =>
  new ApiError(0, "OFFLINE", "You're offline. Check your connection.");

const networkError = () =>
  new ApiError(
    0,
    "NETWORK_ERROR",
    "Can't reach the server. Check your connection and try again.",
  );

const unexpected = (status: number) =>
  new ApiError(
    status,
    "UNEXPECTED_RESPONSE",
    `The server sent an unexpected response (${status}).`,
  );

/**
 * Same-origin JSON fetch. Resolves with the parsed body (undefined for 204);
 * rejects with an ApiError for HTTP errors, network failures, being offline,
 * timeouts and non-JSON responses. A caller's own abort is passed through
 * untouched.
 */
export async function apiFetch<T>(
  path: string,
  request: ApiRequest = {},
): Promise<T> {
  const {
    method = "GET",
    json,
    headers = {},
    signal,
    keepalive,
    timeoutMs = REQUEST_TIMEOUT_MS,
  } = request;

  // Fail at once instead of waiting for a request that can't go anywhere.
  if (isOffline()) throw offlineError();

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener("abort", forwardAbort);

  const init: RequestInit = {
    method,
    headers: {
      Accept: "application/json",
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
    signal: controller.signal,
    ...(keepalive ? { keepalive } : {}),
  };

  try {
    return await send<T>(path, init);
  } catch (err) {
    if (timedOut) {
      throw new ApiError(0, "TIMEOUT", "The server took too long to answer.");
    }
    if (signal?.aborted) throw err; // the caller cancelled: not a failure
    if (err instanceof ApiError) throw err;
    throw isOffline() ? offlineError() : networkError();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

/** The request itself. Any non-ApiError rejection is a network failure or abort. */
async function send<T>(path: string, init: RequestInit): Promise<T> {
  // Absolute URL so the same code works in the browser and in tests.
  const response = await fetch(new URL(path, window.location.origin), init);
  if (response.status === 204) return undefined as T;

  let body: unknown;
  try {
    body = await untilAborted(response.json(), init.signal);
  } catch (err) {
    if (init.signal?.aborted) throw err; // timed out while reading the body
    throw unexpected(response.status);
  }

  if (!response.ok) throw toApiError(response.status, body);
  return body as T;
}

function toApiError(status: number, body: unknown): ApiError {
  if (isErrorBody(body)) {
    const { code, message, field } = body.error;
    return new ApiError(status, code, message, field ?? null);
  }
  return unexpected(status);
}

/**
 * Start a streamed POST (the AI summary). Resolves with the response once it
 * is 200, so the caller can read its body as it arrives; an error status is
 * turned into an ApiError like apiFetch does. No overall timeout here: the
 * server bounds the stream (50 s), and the caller can abort.
 */
export async function openStream(
  path: string,
  { signal, accept }: { signal: AbortSignal; accept: string },
): Promise<Response> {
  if (isOffline()) throw offlineError();
  let response: Response;
  try {
    response = await fetch(new URL(path, window.location.origin), {
      method: "POST",
      headers: { Accept: `${accept}, application/json` },
      signal,
    });
  } catch (err) {
    if (signal.aborted) throw err;
    throw isOffline() ? offlineError() : networkError();
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw toApiError(response.status, body);
  }
  return response;
}

/**
 * Rejects as soon as the signal aborts. Browsers already fail a body read when
 * its fetch is aborted, but not every fetch implementation does, so the
 * timeout covers a body that stops arriving halfway everywhere.
 */
function untilAborted<T>(
  promise: Promise<T>,
  signal: AbortSignal | null | undefined,
): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () =>
      reject(new DOMException("The request was aborted.", "AbortError"));
    if (signal.aborted) return onAbort();
    signal.addEventListener("abort", onAbort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}
