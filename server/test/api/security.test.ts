import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { useTestApp, VIDEO_DIR } from "../helpers";

const ctx = useTestApp();

describe("security headers", () => {
  it("sends a strict same-origin Content-Security-Policy with no inline allowances", async () => {
    const res = await request(ctx.app).get("/api/health");
    const csp = res.headers["content-security-policy"] as string;
    const directives = Object.fromEntries(
      csp.split(";").map((d) => {
        const [name, ...values] = d.trim().split(/\s+/);
        return [name, values.join(" ")];
      }),
    );
    expect(directives).toEqual({
      "default-src": "'self'",
      "script-src": "'self'",
      "script-src-attr": "'none'",
      "style-src": "'self'",
      "img-src": "'self' data:",
      "font-src": "'self'",
      "media-src": "'self'",
      "connect-src": "'self'",
      "object-src": "'none'",
      "base-uri": "'self'",
      "form-action": "'self'",
      "frame-ancestors": "'none'",
    });
    expect(csp).not.toContain("unsafe-inline");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("sends the other protective headers, on errors too", async () => {
    for (const path of ["/api/health", "/api/does-not-exist"]) {
      const res = await request(ctx.app).get(path);
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("DENY");
      expect(res.headers["referrer-policy"]).toBe("no-referrer");
      expect(res.headers["strict-transport-security"]).toMatch(/max-age=\d+/);
      expect(res.headers["x-powered-by"]).toBeUndefined();
    }
  });
});

describe("rate limiting", () => {
  const RATE_LIMITED = {
    error: {
      code: "RATE_LIMITED",
      message: "Too many requests. Please wait a moment and try again.",
      field: null,
    },
  };

  it("returns 429 RATE_LIMITED in the standard shape after the general limit", async () => {
    const app = ctx.makeApp({
      rateLimits: {
        windowMs: 60_000,
        generalLimit: 3,
        writeLimit: 100,
        summaryLimit: 100,
      },
    });
    for (let i = 0; i < 3; i++) {
      const ok = await request(app).get("/api/books");
      expect(ok.status).toBe(200);
      expect(ok.headers["ratelimit-policy"]).toBeDefined();
    }
    const limited = await request(app).get("/api/books");
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual(RATE_LIMITED);
  });

  it("has a tighter limit for writes that doesn't block reads", async () => {
    const app = ctx.makeApp({
      rateLimits: {
        windowMs: 60_000,
        generalLimit: 100,
        writeLimit: 2,
        summaryLimit: 100,
      },
    });
    const write = () =>
      request(app).post("/api/books/walden/notes").send({ text: "hi" });

    expect((await write()).status).toBe(201);
    expect((await write()).status).toBe(201);
    const third = await write();
    expect(third.status).toBe(429);
    expect(third.body).toEqual(RATE_LIMITED);

    expect((await request(app).get("/api/books/walden/notes")).status).toBe(
      200,
    );
  });

  it("counts each client separately behind a trusted proxy (TRUST_PROXY=1)", async () => {
    const app = ctx.makeApp({
      trustProxyHops: 1,
      rateLimits: {
        windowMs: 60_000,
        generalLimit: 1,
        writeLimit: 100,
        summaryLimit: 100,
      },
    });
    const from = (ip: string) =>
      request(app).get("/api/books").set("X-Forwarded-For", ip);

    expect((await from("203.0.113.1")).status).toBe(200);
    expect((await from("203.0.113.1")).status).toBe(429);
    // A different visitor behind the same proxy is not blocked.
    expect((await from("203.0.113.2")).status).toBe(200);
  });

  it("does not rate-limit the video", async () => {
    const app = ctx.makeApp({
      rateLimits: {
        windowMs: 60_000,
        generalLimit: 1,
        writeLimit: 1,
        summaryLimit: 100,
      },
    });
    for (let i = 0; i < 3; i++) {
      expect(
        (await request(app).get("/videos/intro.mp4").buffer(true)).status,
      ).toBe(200);
    }
  });
});

describe("intro video", () => {
  const file = readFileSync(join(VIDEO_DIR, "intro.mp4"));

  it("is served as video/mp4 and advertises range support", async () => {
    const res = await request(ctx.app).get("/videos/intro.mp4").buffer(true);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toBe("video/mp4");
    expect(res.headers["accept-ranges"]).toBe("bytes");
    expect(Number(res.headers["content-length"])).toBe(file.length);
  });

  it("answers a Range request with 206 and exactly those bytes (needed for seeking)", async () => {
    const res = await request(ctx.app)
      .get("/videos/intro.mp4")
      .set("Range", "bytes=100-199")
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => done(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(206);
    expect(res.headers["content-range"]).toBe(`bytes 100-199/${file.length}`);
    expect(Buffer.compare(res.body as Buffer, file.subarray(100, 200))).toBe(0);
  });

  it.each([
    ["a missing file", "/videos/nope.mp4"],
    ["an encoded path traversal", "/videos/..%2F..%2Fpackage.json"],
    ["a dotfile", "/videos/.env"],
  ])("returns the standard 404 for %s", async (_label, path) => {
    const res = await request(ctx.app).get(path);
    expect(res.status).toBe(404);
    expect(res.headers["content-type"]).toMatch(/application\/json/);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
