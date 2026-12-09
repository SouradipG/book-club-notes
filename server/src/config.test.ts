import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "./config";

const URI = "mongodb://localhost:27017";

describe("loadConfig", () => {
  it("applies defaults when only the required value is set", () => {
    expect(loadConfig({ MONGODB_URI: URI })).toEqual({
      port: 3000,
      logLevel: "info",
      mongodbUri: URI,
      mongodbDb: "book-club-notes",
      trustProxyHops: 0,
      geminiApiKey: undefined,
      geminiModel: "gemini-3.5-flash-lite",
    });
  });

  it("reads and coerces every variable", () => {
    expect(
      loadConfig({
        PORT: "8080",
        LOG_LEVEL: "warn",
        MONGODB_URI:
          "mongodb+srv://user:pass@cluster0.example.net/?retryWrites=true",
        MONGODB_DB: "bcn_prod",
        TRUST_PROXY: "1",
        GEMINI_API_KEY: "test-key-123",
        GEMINI_MODEL: "gemini-3.8-flash",
      }),
    ).toEqual({
      port: 8080,
      logLevel: "warn",
      mongodbUri:
        "mongodb+srv://user:pass@cluster0.example.net/?retryWrites=true",
      mongodbDb: "bcn_prod",
      trustProxyHops: 1,
      geminiApiKey: "test-key-123",
      geminiModel: "gemini-3.8-flash",
    });
  });

  it("fails fast with a readable message when MONGODB_URI is missing", () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(/MONGODB_URI is required/);
  });

  it.each([
    ["a non-numeric port", { PORT: "abc" }, /PORT/],
    ["an out-of-range port", { PORT: "70000" }, /PORT/],
    ["a non-Mongo URI", { MONGODB_URI: "http://localhost" }, /mongodb:\/\//],
    ["an unsafe database name", { MONGODB_DB: "a/b" }, /MONGODB_DB/],
    ["a non-numeric proxy count", { TRUST_PROXY: "true" }, /TRUST_PROXY/],
  ])("rejects %s", (_label, overrides, message) => {
    expect(() => loadConfig({ MONGODB_URI: URI, ...overrides })).toThrow(
      message,
    );
  });

  it("treats an empty or blank GEMINI_API_KEY as not set (as in .env.example)", () => {
    expect(
      loadConfig({ MONGODB_URI: URI, GEMINI_API_KEY: "" }).geminiApiKey,
    ).toBeUndefined();
    expect(
      loadConfig({ MONGODB_URI: URI, GEMINI_API_KEY: "   " }).geminiApiKey,
    ).toBeUndefined();
  });

  it("rejects a GEMINI_MODEL that isn't a model id", () => {
    expect(() =>
      loadConfig({ MONGODB_URI: URI, GEMINI_MODEL: "../../evil" }),
    ).toThrow(/GEMINI_MODEL must be a model id/);
  });
});
