import { MAX_VIDEO_POSITION_SEC } from "@bcn/shared";
import { z } from "zod";

const POSITION_RANGE = `positionSec must be a number of seconds between 0 and ${MAX_VIDEO_POSITION_SEC}.`;
const CLIENT_TS =
  "clientTs must be a positive whole number of milliseconds since the epoch.";

export const SaveProgressBody = z.strictObject(
  {
    positionSec: z
      .number({ error: POSITION_RANGE })
      .min(0, POSITION_RANGE)
      .max(MAX_VIDEO_POSITION_SEC, POSITION_RANGE),
    clientTs: z
      .number({ error: CLIENT_TS })
      .int(CLIENT_TS)
      .min(1, CLIENT_TS)
      .max(Number.MAX_SAFE_INTEGER, CLIENT_TS),
  },
  { error: "Request body must be a JSON object." },
);
