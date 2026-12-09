import { createApp } from "./app";
import { loadConfig } from "./config";
import { createMongoClient } from "./db/client";
import { seedBooks } from "./db/seed";
import { createLogger } from "./logger";

/** Process entry point: connect, prepare the DB, listen, shut down cleanly. */
const config = loadConfig(process.env);
const logger = createLogger(config);
const client = createMongoClient(config.mongodbUri);

try {
  await client.connect();
  const db = client.db(config.mongodbDb);
  await seedBooks(db);

  const server = createApp({ db, logger }).listen(config.port, () => {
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
