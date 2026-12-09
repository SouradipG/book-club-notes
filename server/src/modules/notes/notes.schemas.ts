import { MAX_VIDEO_POSITION_SEC } from "@bcn/shared";
import { ObjectId } from "mongodb";
import { z } from "zod";
import { AppError } from "../../errors/AppError";

const BODY_MUST_BE_OBJECT = "Request body must be a JSON object.";
const PIN_RANGE = `pinnedAtSec must be a number of seconds between 0 and ${MAX_VIDEO_POSITION_SEC}, or null.`;

const PinnedAtSec = z
  .number({ error: PIN_RANGE })
  .min(0, PIN_RANGE)
  .max(MAX_VIDEO_POSITION_SEC, PIN_RANGE)
  .nullable();

/**
 * Text is only type-checked here. The note text rules (empty / too long) live in
 * @bcn/shared and are applied by the service, with their own error codes.
 * Missing or null text is allowed through so it can be reported as NOTE_EMPTY.
 */
export const CreateNoteBody = z.strictObject(
  {
    text: z.string({ error: "text must be a string." }).nullable().optional(),
    pinnedAtSec: PinnedAtSec.optional(),
  },
  { error: BODY_MUST_BE_OBJECT },
);

export const UpdateNoteBody = z
  .strictObject(
    {
      text: z.string({ error: "text must be a string." }).optional(),
      pinnedAtSec: PinnedAtSec.optional(),
    },
    { error: BODY_MUST_BE_OBJECT },
  )
  .refine((b) => b.text !== undefined || b.pinnedAtSec !== undefined, {
    error: "Provide text and/or pinnedAtSec to update.",
  });

const NOTE_ID_PATTERN = /^[a-f0-9]{24}$/i;

/**
 * Note ids come from the server, so a malformed one is a client bug: 400, not 404.
 * (ObjectId.isValid is not used because it also accepts any 12-character string.)
 */
export function parseNoteId(raw: string): ObjectId {
  if (!NOTE_ID_PATTERN.test(raw)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "noteId must be a 24-character hexadecimal id.",
      "noteId",
    );
  }
  return new ObjectId(raw);
}

/** Client-generated, e.g. a UUID. Optional; a malformed one is rejected. */
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export function parseIdempotencyKey(
  raw: string | undefined,
): string | undefined {
  if (raw === undefined) return undefined;
  if (!IDEMPOTENCY_KEY_PATTERN.test(raw)) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Idempotency-Key must be 8 to 128 letters, digits, '-' or '_'.",
      "Idempotency-Key",
    );
  }
  return raw;
}
