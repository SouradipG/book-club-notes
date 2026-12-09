import type { ErrorBody, ErrorCode } from "@bcn/shared";
import type { ErrorRequestHandler, RequestHandler } from "express";
import {
  MongoNetworkError,
  MongoNotConnectedError,
  MongoServerSelectionError,
  MongoTopologyClosedError,
} from "mongodb";
import { AppError } from "../errors/AppError";

interface Mapped {
  status: number;
  code: ErrorCode;
  message: string;
  field: string | null;
}

/** Errors raised by express.json() (body-parser) carry a `type` and `status`. */
function isBodyParserError(
  err: unknown,
): err is { type: string; status: number } {
  return (
    typeof err === "object" &&
    err !== null &&
    typeof (err as { type?: unknown }).type === "string" &&
    typeof (err as { status?: unknown }).status === "number"
  );
}

/** A 4xx status from an http-errors style error (body-parser, serve-static), else null. */
function clientErrorStatus(err: unknown): number | null {
  if (typeof err !== "object" || err === null) return null;
  const { status, statusCode } = err as {
    status?: unknown;
    statusCode?: unknown;
  };
  const value = typeof status === "number" ? status : statusCode;
  return typeof value === "number" && value >= 400 && value < 500
    ? value
    : null;
}

function isDatabaseUnavailable(err: unknown): boolean {
  return (
    err instanceof MongoServerSelectionError ||
    err instanceof MongoNetworkError ||
    err instanceof MongoNotConnectedError ||
    err instanceof MongoTopologyClosedError
  );
}

/** Pure mapping from anything thrown to the public error contract. */
export function mapError(err: unknown): Mapped {
  if (err instanceof AppError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      field: err.field,
    };
  }
  if (isBodyParserError(err)) {
    if (err.type === "entity.parse.failed") {
      return {
        status: 400,
        code: "MALFORMED_JSON",
        message: "Request body is not valid JSON.",
        field: null,
      };
    }
    if (err.type === "entity.too.large") {
      return {
        status: 413,
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large.",
        field: null,
      };
    }
  }
  const status = clientErrorStatus(err);
  if (status === 403 || status === 404) {
    // From static file serving (e.g. a path-traversal attempt): don't reveal which.
    return {
      status: 404,
      code: "NOT_FOUND",
      message: "Not found.",
      field: null,
    };
  }
  if (status !== null) {
    return {
      status,
      code: "VALIDATION_ERROR",
      message: "The request could not be processed.",
      field: null,
    };
  }
  if (isDatabaseUnavailable(err)) {
    return {
      status: 503,
      code: "DATABASE_UNAVAILABLE",
      message: "The database is unavailable. Please try again shortly.",
      field: null,
    };
  }
  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: "Something went wrong on our side.",
    field: null,
  };
}

/**
 * The one place every error becomes a response. Express 5 forwards rejected
 * promises from async handlers here too. Stack traces and internal messages
 * are logged, never sent.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    // Too late to send a JSON error; let Express close the connection.
    next(err);
    return;
  }
  const { status, code, message, field } = mapError(err);
  if (status >= 500) {
    req.log?.error({ err }, "request failed");
  }
  const body: ErrorBody = { error: { code, message, field } };
  res.status(status).json(body);
};

/** Catch-all for routes that don't exist. */
export const notFound: RequestHandler = (req, _res, next) => {
  next(
    new AppError(404, "NOT_FOUND", `No route for ${req.method} ${req.path}.`),
  );
};
