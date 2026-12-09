import { MongoMemoryServer } from "mongodb-memory-server";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/**
 * Starts ONE real mongod (in memory) for the whole test run and shares its URI
 * with every test file. Starting it once keeps runs fast on Windows, where
 * process start-up is slow.
 */
export default async function setup(project: TestProject) {
  // Generous launch timeout: the first launch of a freshly downloaded mongod.exe
  // on Windows can exceed the 10 s default while antivirus scans it.
  const mongod = await MongoMemoryServer.create({
    instance: { launchTimeout: 60_000 },
  });
  project.provide("mongoUri", mongod.getUri());
  return async () => {
    await mongod.stop();
  };
}
