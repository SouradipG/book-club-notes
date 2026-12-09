import { fileURLToPath } from "node:url";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createMongoClient } from "./db/client";
import { ensureIndexes } from "./db/indexes";
import { seedBooks } from "./db/seed";
import { createLogger } from "./logger";

/** Process entry point: connect, prepare the DB, listen, shut down cleanly. */
const config = loadConfig(process.env);
const logger = createLogger(config);
const client = createMongoClient(config.mongodbUri);
const videoDir = fileURLToPath(new URL("../assets/video", import.meta.url));

try {
  await client.connect();
  const db = client.db(config.mongodbDb);
  await ensureIndexes(db);
  await seedBooks(db);

  const app = createApp({
    db,
    logger,
    trustProxyHops: config.trustProxyHops,
    videoDir,
  });
  const server = app.listen(config.port, () => {
    logger.info(`API listening on http://localhost:${config.port}`);
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, "shutting down");
    server.close(() => {
      void client.close().finally(() => process.exit(0));
    });
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (err) {
  logger.fatal({ err }, "failed to start");
  await client.close();
  process.exitCode = 1;
}
