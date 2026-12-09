import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { useTestApp } from "../helpers";

const ctx = useTestApp();

// A fake build inside a dot-folder, like .vercel/output: sending files from
// such paths must still work (it didn't at first; see webApp.ts).
const webDir = join(tmpdir(), `.bcn-${randomUUID()}`, "web");
const INDEX_HTML =
  "<!doctype html><title>Book Club Notes</title><div id=root></div>";
mkdirSync(join(webDir, "assets"), { recursive: true });
writeFileSync(join(webDir, "index.html"), INDEX_HTML);
writeFileSync(
  join(webDir, "assets", "index-AbC123xy.js"),
  "console.log('app')",
);
afterAll(() => rmSync(join(webDir, ".."), { recursive: true, force: true }));

const app = () => ctx.makeApp({ webDir });

describe("serving the built web app", () => {
  it.each(["/", "/books/walden", "/books/moby-dick", "/no/such/page"])(
    "returns index.html for the app route %s, with security headers and no caching",
    async (path) => {
      const res = await request(app()).get(path);
      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toMatch(/text\/html/);
      expect(res.text).toBe(INDEX_HTML);
      expect(res.headers["cache-control"]).toBe("no-cache");
      expect(res.headers["content-security-policy"]).toContain(
        "script-src 'self'",
      );
    },
  );

  it("serves hashed assets with long-lived caching", async () => {
    const res = await request(app()).get("/assets/index-AbC123xy.js");
    expect(res.status).toBe(200);
    expect(res.text).toBe("console.log('app')");
    expect(res.headers["cache-control"]).toBe(
      "public, max-age=31536000, immutable",
    );
  });

  it.each([
    ["an unknown API route", "get", "/api/nope"],
    ["a missing file", "get", "/missing.js"],
    ["a non-GET request to an app route", "post", "/books/walden"],
  ] as const)(
    "answers %s with the JSON 404, not index.html",
    async (_label, method, path) => {
      const res = await request(app())[method](path);
      expect(res.status).toBe(404);
      expect(res.headers["content-type"]).toMatch(/application\/json/);
      expect(res.body.error.code).toBe("NOT_FOUND");
    },
  );

  it("still serves the API", async () => {
    const res = await request(app()).get("/api/books/walden");
    expect(res.status).toBe(200);
    expect(res.body.book.id).toBe("walden");
  });
});
