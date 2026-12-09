import { randomUUID } from "node:crypto";
import type { Express } from "express";
import type { Db, MongoClient } from "mongodb";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";
import { createApp } from "../src/app";
import { createMongoClient } from "../src/db/client";
import { seedBooks } from "../src/db/seed";

export interface TestContext {
  readonly app: Express;
  readonly db: Db;
  readonly client: MongoClient;
}

/**
 * Real database per test file (unique name on the shared in-memory mongod), so
 * files can run in parallel. Before each test every collection is emptied and
 * the books are re-seeded, so tests never depend on each other's data.
 */
export function useTestApp(): TestContext {
  let client: MongoClient | undefined;
  let db: Db | undefined;
  let app: Express | undefined;

  beforeAll(async () => {
    client = createMongoClient(inject("mongoUri"));
    await client.connect();
    db = client.db(`test_${randomUUID().replaceAll("-", "")}`);
    app = createApp({ db, logger: pino({ level: "silent" }) });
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
    get client() {
      return must(client);
    },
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
