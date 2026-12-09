// Smoke test for a running app (used by CI against `docker compose up`), with
// plain HTTP calls only. Needs Node 24+; no dependencies.
//
//   node scripts/smoke-test.mjs [baseUrl]             full check, leaves one note
//   node scripts/smoke-test.mjs [baseUrl] --persisted  that note is still there
//
// baseUrl defaults to http://localhost:3000. The note created by the full run
// is remembered in .smoke-note.json (gitignored), so the --persisted run after
// a restart can look for it.
/* global console, fetch */
import { Buffer } from "node:buffer";
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";

const args = process.argv.slice(2);
const base = (
  args.find((a) => !a.startsWith("--")) ?? "http://localhost:3000"
).replace(/\/$/, "");
const persisted = args.includes("--persisted");
const STATE_FILE = ".smoke-note.json";

let passed = 0;
function check(name, condition, details) {
  if (!condition) {
    console.error(`FAIL  ${name}`);
    if (details !== undefined) console.error(JSON.stringify(details, null, 2));
    process.exit(1);
  }
  passed++;
  console.log(`ok    ${name}`);
}

async function call(method, path, { json, headers = {} } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });
  const type = res.headers.get("content-type") ?? "";
  const body = type.includes("application/json")
    ? await res.json()
    : type.startsWith("text/")
      ? await res.text()
      : Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body };
}

/** The API's one error shape: { error: { code, message, field } }. */
const isError = (body, code) =>
  body?.error?.code === code &&
  typeof body.error.message === "string" &&
  "field" in body.error &&
  Object.keys(body).length === 1;

if (persisted) {
  const { bookId, noteId, text } = JSON.parse(
    await readFile(STATE_FILE, "utf8"),
  );
  const health = await call("GET", "/api/health");
  check("health is ok after the restart", health.status === 200, health);
  const list = await call("GET", `/api/books/${bookId}/notes`);
  const found = list.body?.notes?.find((n) => n.id === noteId);
  check(
    "the note created before the restart is still there",
    found?.text === text,
    list.body,
  );
} else {
  // Health and books
  const health = await call("GET", "/api/health");
  check(
    "GET /api/health is ok",
    health.status === 200 && health.body.status === "ok",
    health.body,
  );

  const all = await call("GET", "/api/books");
  check(
    "there are 5 books",
    all.status === 200 && all.body.books?.length === 5,
    all.body,
  );

  const fiction = await call("GET", "/api/books?category=fiction");
  check(
    "the fiction filter returns only the 2 fiction books",
    fiction.body.books?.length === 2 &&
      fiction.body.books.every((b) => b.category === "fiction"),
    fiction.body,
  );
  const nonfiction = await call("GET", "/api/books?category=nonfiction");
  check(
    "the nonfiction filter returns only the 3 nonfiction books",
    nonfiction.body.books?.length === 3 &&
      nonfiction.body.books.every((b) => b.category === "nonfiction"),
    nonfiction.body,
  );

  // Notes
  const text = `Smoke test note ${new Date().toISOString()}`;
  const created = await call("POST", "/api/books/walden/notes", {
    json: { text },
  });
  check(
    "creating a note returns 201 with the note",
    created.status === 201 && created.body.note?.text === text,
    created,
  );
  const list = await call("GET", "/api/books/walden/notes");
  check(
    "the note reads back from the list",
    list.body.notes?.some(
      (n) => n.id === created.body.note.id && n.text === text,
    ),
    list.body,
  );
  await writeFile(
    STATE_FILE,
    JSON.stringify({ bookId: "walden", noteId: created.body.note.id, text }),
  );

  const empty = await call("POST", "/api/books/walden/notes", {
    json: { text: "   " },
  });
  check(
    "an empty note is rejected: 400 NOTE_EMPTY in the error shape",
    empty.status === 400 &&
      isError(empty.body, "NOTE_EMPTY") &&
      empty.body.error.field === "text",
    empty,
  );
  const unknown = await call("POST", "/api/books/moby-dick/notes", {
    json: { text: "Hello" },
  });
  check(
    "an unknown book is rejected: 404 BOOK_NOT_FOUND in the error shape",
    unknown.status === 404 && isError(unknown.body, "BOOK_NOT_FOUND"),
    unknown,
  );

  // Video
  const range = await call("GET", "/videos/intro.mp4", {
    headers: { Range: "bytes=0-99" },
  });
  check(
    "a Range request for the intro video returns 206 with 100 bytes",
    range.status === 206 &&
      /^bytes 0-99\/\d+$/.test(range.headers.get("content-range") ?? "") &&
      range.body.length === 100,
    { status: range.status, contentRange: range.headers.get("content-range") },
  );

  // A book page: the web app, with the security headers
  const page = await call("GET", "/books/walden");
  const csp = page.headers.get("content-security-policy") ?? "";
  check(
    "a book page returns the app's HTML",
    page.status === 200 &&
      (page.headers.get("content-type") ?? "").startsWith("text/html") &&
      String(page.body).includes('<div id="root">'),
    { status: page.status, type: page.headers.get("content-type") },
  );
  check(
    "the page has the strict CSP and the other security headers",
    csp.includes("default-src 'self'") &&
      csp.includes("script-src 'self'") &&
      !csp.includes("unsafe-inline") &&
      page.headers.get("x-content-type-options") === "nosniff" &&
      page.headers.get("x-frame-options") === "DENY" &&
      page.headers.get("referrer-policy") === "no-referrer",
    Object.fromEntries(page.headers),
  );

  // AI summary without a key
  const summary = await call("POST", "/api/books/walden/summary");
  check(
    "the summary reports AI not configured: 503 AI_NOT_CONFIGURED in the error shape",
    summary.status === 503 && isError(summary.body, "AI_NOT_CONFIGURED"),
    summary,
  );
  const usage = await call("GET", "/api/summary/usage");
  check(
    "usage says AI isn't configured",
    usage.body.usage?.configured === false,
    usage.body,
  );
}

console.log(
  `\nAll ${passed} checks passed against ${base}${persisted ? " (after restart)" : ""}.`,
);
