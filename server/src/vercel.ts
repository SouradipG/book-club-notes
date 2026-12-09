import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createMongoClient } from "./db/client";
import { ensureIndexes } from "./db/indexes";
import { seedBooks } from "./db/seed";
import { createLogger } from "./logger";
import { createGeminiModel } from "./modules/summary/gemini";

/**
 * Vercel Function entry point (bundled by scripts/build-vercel.mjs).
 *
 * Everything at module level runs once per instance and is reused by every
 * request that instance serves: one config, one logger, one MongoClient (with
 * its connection pool), one Express app. Nothing listens on a port; Vercel
 * calls the default export with each request.
 */
const config = loadConfig(process.env);
const logger = createLogger(config);
const client = createMongoClient(config.mongodbUri);
const db = client.db(config.mongodbDb);
const summaryModel = config.geminiApiKey
  ? createGeminiModel({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
      logger,
    })
  : null;

// index.html ships next to this file in the function bundle; the rest of the
// built app and the video are served by Vercel's CDN.
const webDir = fileURLToPath(new URL("./web", import.meta.url));
const app = createApp({
  db,
  logger,
  trustProxyHops: config.trustProxyHops,
  summaryModel,
  webDir,
});

/**
 * Indexes and seed data, once per instance (both are idempotent, so instances
 * starting in parallel are safe). If the database is down, the attempt is
 * forgotten and retried on the next request; meanwhile requests that need the
 * database get the usual 503 DATABASE_UNAVAILABLE.
 */
let prepared: Promise<void> | undefined;
function prepareDatabase(): Promise<void> {
  prepared ??= (async () => {
    await ensureIndexes(db);
    await seedBooks(db);
  })().catch((err: unknown) => {
    prepared = undefined;
    logger.error({ err }, "database preparation failed; will retry");
  });
  return prepared;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  await prepareDatabase(); // never rejects
  app(req, res);
}
