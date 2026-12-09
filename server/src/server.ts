import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createMongoClient } from "./db/client";
import { ensureIndexes } from "./db/indexes";
import { seedBooks } from "./db/seed";
import { createLogger } from "./logger";
import { createGeminiModel } from "./modules/summary/gemini";

/** Process entry point: connect, prepare the DB, listen, shut down cleanly. */
const config = loadConfig(process.env);
const logger = createLogger(config);
const client = createMongoClient(config.mongodbUri);
// Optional: without a key the app works and the summary says AI isn't set up.
const summaryModel = config.geminiApiKey
  ? createGeminiModel({
      apiKey: config.geminiApiKey,
      model: config.geminiModel,
    })
  : null;
const videoDir = fileURLToPath(new URL("../assets/video", import.meta.url));
// Serve the built web app too when it exists (`npm run build`), so one process
// runs the whole thing on one origin. In development Vite serves the app instead.
const builtWebDir = fileURLToPath(new URL("../../web/dist", import.meta.url));
const webDir = existsSync(join(builtWebDir, "index.html"))
  ? builtWebDir
  : undefined;

try {
  await client.connect();
  const db = client.db(config.mongodbDb);
  await ensureIndexes(db);
  await seedBooks(db);

  const app = createApp({
    db,
    logger,
    trustProxyHops: config.trustProxyHops,
    summaryModel,
    videoDir,
    ...(webDir ? { webDir } : {}),
  });
  logger.info(
    summaryModel
      ? `AI summary on (model ${summaryModel.name})`
      : "AI summary off: GEMINI_API_KEY is not set",
  );
  const server = app.listen(config.port, () => {
    logger.info(
      webDir
        ? `App and API on http://localhost:${config.port}`
        : `API listening on http://localhost:${config.port} (web app not built; use Vite in dev)`,
    );
  });

  // Ctrl+C, `docker compose down` and other stop signals: stop taking new
  // connections, close idle keep-alive ones, finish what's in flight, then
  // exit. A long request (an AI summary stream) can't hold the stop up for
  // more than SHUTDOWN_GRACE_MS: Docker's own limit is 10 s.
  const SHUTDOWN_GRACE_MS = 5_000;
  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down");
    setTimeout(() => {
      logger.warn("requests still open after the grace period; exiting");
      process.exit(0);
    }, SHUTDOWN_GRACE_MS).unref();
    server.close(() => {
      void client.close().finally(() => process.exit(0));
    });
    server.closeIdleConnections();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (err) {
  logger.fatal({ err }, "failed to start");
  await client.close();
  process.exitCode = 1;
}
