import type { z } from "zod";
import { AppError } from "../errors/AppError";

/**
 * Validate untrusted input (query, params or body) at the edge of a route.
 * Returns the parsed, typed value or throws a 400 VALIDATION_ERROR naming the
 * first offending field. Schemas should be strict objects, so unexpected keys
 * (e.g. a smuggled "readerId") are rejected rather than ignored.
 */
export function parseInput<S extends z.ZodType>(
  schema: S,
  input: unknown,
): z.output<S> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;

  const issue = result.error.issues[0];
  if (!issue) throw new AppError(400, "VALIDATION_ERROR", "Invalid request.");

  if (issue.code === "unrecognized_keys") {
    const key = issue.keys[0] ?? null;
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      `Unexpected field "${key}".`,
      key,
    );
  }
  const field = issue.path.length > 0 ? issue.path.join(".") : null;
  throw new AppError(400, "VALIDATION_ERROR", issue.message, field);
}
