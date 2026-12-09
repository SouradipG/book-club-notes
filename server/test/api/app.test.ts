import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createAppWithDeadDatabase, useTestApp } from "../helpers";

const ctx = useTestApp();

describe("health", () => {
  it("reports ok when the database answers", async () => {
    const res = await request(ctx.app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });
});

describe("unknown routes", () => {
  it.each([
    ["GET", "/api/nope"],
    ["POST", "/api/books"],
    ["GET", "/not-an-api-path"],
  ] as const)("%s %s returns the standard 404 body", async (method, path) => {
    const res = await request(ctx.app)[method === "GET" ? "get" : "post"](path);
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body).toEqual({
      error: {
        code: "NOT_FOUND",
        message: `No route for ${method} ${path}.`,
        field: null,
      },
    });
  });
});

describe("request body handling", () => {
  it("rejects broken JSON with 400 MALFORMED_JSON", async () => {
    const res = await request(ctx.app)
      .post("/api/anything")
      .set("Content-Type", "application/json")
      .send('{"text": "unterminated');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: {
        code: "MALFORMED_JSON",
        message: "Request body is not valid JSON.",
        field: null,
      },
    });
    expect(res.text).not.toMatch(/SyntaxError|stack/);
  });

  it("rejects a JSON body over 64 kb with 413 PAYLOAD_TOO_LARGE", async () => {
    const res = await request(ctx.app)
      .post("/api/anything")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ text: "a".repeat(70 * 1024) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large.",
        field: null,
      },
    });
  });

  it("accepts the largest legitimate note (2,000 family emoji) under the body limit", async () => {
    const family = "\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}";
    const body = JSON.stringify({ text: family.repeat(2000) });
    expect(Buffer.byteLength(body)).toBeGreaterThan(16 * 1024); // would fail a 16 kb limit
    const res = await request(ctx.app)
      .post("/api/anything")
      .set("Content-Type", "application/json")
      .send(body);
    // Parsed fine and reached routing (no such route yet), rather than a 413.
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("does not advertise the framework", async () => {
    const res = await request(ctx.app).get("/api/health");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});

describe("database unavailable", () => {
  const dead = createAppWithDeadDatabase();
  afterAll(() => dead.client.close());

  it("returns 503 DATABASE_UNAVAILABLE quickly instead of hanging", async () => {
    const started = Date.now();
    const res = await request(dead.app).get("/api/health");
    expect(res.status).toBe(503);
    expect(res.body).toEqual({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "The database is unavailable. Please try again shortly.",
        field: null,
      },
    });
    expect(Date.now() - started).toBeLessThan(5000);
  });
});
