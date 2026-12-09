import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // One in-memory mongod for the whole run; each test file gets its own database.
    globalSetup: ["./test/globalSetup.ts"],
    // The first run downloads the mongod binary (cached afterwards).
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
