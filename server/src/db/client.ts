import { MongoClient } from "mongodb";

export interface MongoClientOptions {
  /** How long an operation waits for a reachable server before failing. */
  serverSelectionTimeoutMS?: number;
}

/**
 * Create the app's single MongoClient. The client manages a connection pool and
 * is meant to be created once and reused for the life of the process (or, on a
 * serverless host, cached at module scope across warm invocations).
 *
 * The short timeouts make a down database surface as a 503 within ~3 s instead
 * of requests hanging for the driver's 30 s default.
 */
export function createMongoClient(
  uri: string,
  options: MongoClientOptions = {},
): MongoClient {
  return new MongoClient(uri, {
    appName: "book-club-notes",
    serverSelectionTimeoutMS: options.serverSelectionTimeoutMS ?? 3000,
    connectTimeoutMS: 3000,
    maxPoolSize: 10,
  });
}
