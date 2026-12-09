import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";

const URI = "mongodb://localhost:27017";

describe("loadConfig", () => {
  it("applies defaults when only the required value is set", () => {
    expect(loadConfig({ MONGODB_URI: URI })).toEqual({
      nodeEnv: "development",
      port: 3000,
      logLevel: "info",
      mongodbUri: URI,
      mongodbDb: "book-club-notes",
      trustProxyHops: 0,
    });
  });

  it("reads and coerces every variable", () => {
    expect(
      loadConfig({
        NODE_ENV: "production",
        PORT: "8080",
        LOG_LEVEL: "warn",
        MONGODB_URI:
          "mongodb+srv://user:pass@cluster0.example.net/?retryWrites=true",
        MONGODB_DB: "bcn_prod",
        TRUST_PROXY: "1",
      }),
    ).toEqual({
      nodeEnv: "production",
      port: 8080,
      logLevel: "warn",
      mongodbUri:
        "mongodb+srv://user:pass@cluster0.example.net/?retryWrites=true",
      mongodbDb: "bcn_prod",
      trustProxyHops: 1,
    });
  });

  it("fails fast with a readable message when MONGODB_URI is missing", () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(/MONGODB_URI is required/);
  });

  it.each([
    ["a non-numeric port", { PORT: "abc" }, /PORT/],
    ["an out-of-range port", { PORT: "70000" }, /PORT/],
    ["an unknown NODE_ENV", { NODE_ENV: "staging" }, /NODE_ENV/],
    ["a non-Mongo URI", { MONGODB_URI: "http://localhost" }, /mongodb:\/\//],
    ["an unsafe database name", { MONGODB_DB: "a/b" }, /MONGODB_DB/],
    ["a non-numeric proxy count", { TRUST_PROXY: "true" }, /TRUST_PROXY/],
  ])("rejects %s", (_label, overrides, message) => {
    expect(() => loadConfig({ MONGODB_URI: URI, ...overrides })).toThrow(
      message,
    );
  });
});
