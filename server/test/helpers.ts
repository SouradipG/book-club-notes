import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { Express } from "express";
import type { Db, MongoClient } from "mongodb";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import { type AppDeps, createApp } from "../src/app";
import { createMongoClient } from "../src/db/client";
import { ensureIndexes } from "../src/db/indexes";
import { seedBooks } from "../src/db/seed";

export const VIDEO_DIR = fileURLToPath(
  new URL("../assets/video", import.meta.url),
);

/** Rate limits high enough that only the rate-limit tests ever hit them. */
const TEST_RATE_LIMITS = {
  windowMs: 60_000,
  generalLimit: 10_000,
  writeLimit: 10_000,
  summaryLimit: 10_000,
};

type AppOverrides = Omit<AppDeps, "db" | "logger"> & {
  /** Defaults to a silent logger; pass one to inspect log lines. */
  logger?: AppDeps["logger"];
};

export interface TestContext {
  readonly app: Express;
  readonly db: Db;
  /** Another app on the same database, e.g. with low rate limits or a fixed clock. */
  makeApp(overrides?: AppOverrides): Express;
}

/**
 * Real database per test file (unique name on the shared in-memory mongod), so
 * files can run in parallel. Indexes are created once, exactly as on server
 * start; before each test every collection is emptied (indexes are kept) and
 * the books are re-seeded, so tests never depend on each other's data.
 */
export function useTestApp(): TestContext {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: Express | undefined;

  const makeApp = (overrides: AppOverrides = {}) =>
    createApp({
      db: must(db),
      logger: pino({ level: "silent" }),
      rateLimits: TEST_RATE_LIMITS,
      videoDir: VIDEO_DIR,
      ...overrides,
    });

  beforeAll(async () => {
    client = createMongoClient(inject("mongoUri"));
    await client.connect();
    db = client.db(`test_${randomUUID().replaceAll("-", "")}`);
    await ensureIndexes(db);
    app = makeApp();
  });

  beforeEach(async () => {
    const database = must(db);
    const collections = await database.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
    await seedBooks(database);
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  return {
    get app() {
      return must(app);
    },
    get db() {
      return must(db);
    },
    makeApp,
  };
}

function must<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("Test context used before beforeAll ran");
  return value;
}

/** An app whose database is unreachable (nothing listens on port 1), failing fast. */
export function createAppWithDeadDatabase(): {
  app: Express;
  client: MongoClient;
} {
  const client = createMongoClient("mongodb://127.0.0.1:1", {
    serverSelectionTimeoutMS: 300,
  });
  const app = createApp({
    db: client.db("unreachable"),
    logger: pino({ level: "silent" }),
  });
  return { app, client };
}
