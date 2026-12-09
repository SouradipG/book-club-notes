import type {
  Book,
  ErrorBody,
  ErrorCode,
  Note,
  SummaryEvent,
  SummaryUsage,
} from "@bcn/shared";
import { http, HttpResponse } from "msw";
import { beforeEach } from "vitest";
import { server } from "./server";

/**
 * An in-memory stand-in for the real API at the network boundary, with the same
 * response shapes. The real API's behaviour is tested against a real database
 * in the server package; these tests are about what the UI does with it.
 */

export const BOOKS: Book[] = [
  {
    id: "frankenstein",
    title: "Frankenstein",
    author: "Mary Shelley",
    category: "fiction",
    description: "A scientist builds a living being and then abandons it.",
    videoUrl: "/videos/intro.mp4",
  },
  {
    id: "meditations",
    title: "Meditations",
    author: "Marcus Aurelius",
    category: "nonfiction",
    description:
      "A Roman emperor's private notes to himself on Stoic discipline.",
    videoUrl: "/videos/intro.mp4",
  },
  {
    id: "pride-and-prejudice",
    title: "Pride and Prejudice",
    author: "Jane Austen",
    category: "fiction",
    description:
      "Elizabeth Bennet, Mr Darcy, and first impressions that turn out wrong.",
    videoUrl: "/videos/intro.mp4",
  },
  {
    id: "the-art-of-war",
    title: "The Art of War",
    author: "Sun Tzu",
    category: "nonfiction",
    description:
      "An ancient treatise on strategy, conflict and knowing when not to fight.",
    videoUrl: "/videos/intro.mp4",
  },
  {
    id: "walden",
    title: "Walden",
    author: "Henry David Thoreau",
    category: "nonfiction",
    description:
      "Two years in a cabin by a pond, and what simple living taught him.",
    videoUrl: "/videos/intro.mp4",
  },
];

export const errorJson = (
  status: number,
  code: ErrorCode,
  message: string,
  field: string | null = null,
) =>
  HttpResponse.json<ErrorBody>({ error: { code, message, field } }, { status });

export interface RecordedRequest {
  method: string;
  path: string;
  body: unknown;
  idempotencyKey: string | null;
  keepalive: boolean;
}

export interface StoredProgress {
  positionSec: number;
  clientTs: number;
  updatedAt: string;
}

export interface FakeApi {
  notes: (Note & { idempotencyKey?: string })[];
  /** Saved video position per book. */
  progress: Record<string, StoredProgress>;
  requests: RecordedRequest[];
  /** What GET /api/summary/usage returns; POST /summary updates it. */
  summaryUsage: SummaryUsage;
  /** Bullets the default summary handler streams. */
  summaryBullets: string[];
  addNote(bookId: string, text: string, pinnedAtSec?: number | null): Note;
  /** What POST /notes does: create, or replay the note already created with this key. */
  create(
    bookId: string,
    text: string,
    key?: string,
    pinnedAtSec?: number | null,
  ): { note: Note; replayed: boolean };
  /** Requests matching method and path suffix. */
  requestsTo(method: string, pathEnd: string): RecordedRequest[];
}

export function createFakeApi(): {
  api: FakeApi;
  handlers: ReturnType<typeof http.get>[];
} {
  let clock = Date.parse("2026-12-01T10:00:00.000Z");
  let nextId = 1;
  const api: FakeApi = {
    notes: [],
    progress: {},
    requests: [],
    summaryUsage: {
      configured: true,
      limit: 10,
      used: 0,
      remaining: 10,
      resetsAt: "2026-12-01T18:30:00.000Z",
    },
    summaryBullets: ["First point", "Second point"],
    addNote(bookId, text, pinnedAtSec = null) {
      const now = new Date((clock += 60_000)).toISOString();
      const note: Note = {
        id: (nextId++).toString(16).padStart(24, "0"),
        bookId,
        text,
        pinnedAtSec,
        createdAt: now,
        updatedAt: now,
      };
      api.notes.push(note);
      return note;
    },
    create(bookId, text, key, pinnedAtSec = null) {
      const existing = key
        ? api.notes.find((n) => n.idempotencyKey === key)
        : undefined;
      if (existing) return { note: publicNote(existing), replayed: true };
      const note = api.addNote(bookId, text.trim(), pinnedAtSec);
      if (key)
        Object.assign(api.notes[api.notes.length - 1]!, {
          idempotencyKey: key,
        });
      return { note, replayed: false };
    },
    requestsTo: (method, pathEnd) =>
      api.requests.filter(
        (r) => r.method === method && r.path.endsWith(pathEnd),
      ),
  };

  const record = async (request: Request) => {
    const url = new URL(request.url);
    let body: unknown = null;
    if (request.method !== "GET" && request.method !== "DELETE") {
      body = await request
        .clone()
        .json()
        .catch(() => null);
    }
    api.requests.push({
      method: request.method,
      path: url.pathname,
      body,
      idempotencyKey: request.headers.get("Idempotency-Key"),
      keepalive: request.keepalive,
    });
  };

  const findBook = (id: unknown) => BOOKS.find((b) => b.id === id);
  const bookNotFound = () =>
    errorJson(404, "BOOK_NOT_FOUND", "Book not found.", "bookId");
  const noteNotFound = () =>
    errorJson(404, "NOT_FOUND", "Note not found.", "noteId");
  /** Like the real API: the idempotency key is never sent back. */
  const publicNote = (stored: FakeApi["notes"][number]): Note => ({
    id: stored.id,
    bookId: stored.bookId,
    text: stored.text,
    pinnedAtSec: stored.pinnedAtSec,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  });
  const ordered = (bookId: string) =>
    api.notes
      .filter((n) => n.bookId === bookId)
      .sort((a, b) => {
        if ((a.pinnedAtSec === null) !== (b.pinnedAtSec === null)) {
          return a.pinnedAtSec === null ? 1 : -1;
        }
        if (a.pinnedAtSec !== null && b.pinnedAtSec !== null)
          return a.pinnedAtSec - b.pinnedAtSec;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .map(publicNote);

  const handlers = [
    http.get("/api/books", async ({ request }) => {
      await record(request);
      const category =
        new URL(request.url).searchParams.get("category") ?? "all";
      return HttpResponse.json({
        books:
          category === "all"
            ? BOOKS
            : BOOKS.filter((b) => b.category === category),
      });
    }),
    http.get("/api/books/:bookId", async ({ request, params }) => {
      await record(request);
      const book = findBook(params.bookId);
      return book ? HttpResponse.json({ book }) : bookNotFound();
    }),
    http.get("/api/books/:bookId/notes", async ({ request, params }) => {
      await record(request);
      const bookId = String(params.bookId);
      return findBook(bookId)
        ? HttpResponse.json({ notes: ordered(bookId) })
        : bookNotFound();
    }),
    http.post("/api/books/:bookId/notes", async ({ request, params }) => {
      await record(request);
      const bookId = String(params.bookId);
      if (!findBook(bookId)) return bookNotFound();
      const { text, pinnedAtSec = null } = (await request.json()) as {
        text: string;
        pinnedAtSec?: number | null;
      };
      const key = request.headers.get("Idempotency-Key") ?? undefined;
      const { note, replayed } = api.create(bookId, text, key, pinnedAtSec);
      return HttpResponse.json({ note }, { status: replayed ? 200 : 201 });
    }),
    http.get("/api/books/:bookId/progress", async ({ request, params }) => {
      await record(request);
      const bookId = String(params.bookId);
      if (!findBook(bookId)) return bookNotFound();
      const stored = api.progress[bookId];
      return HttpResponse.json({
        progress: stored
          ? { positionSec: stored.positionSec, updatedAt: stored.updatedAt }
          : { positionSec: 0, updatedAt: null },
      });
    }),
    http.put("/api/books/:bookId/progress", async ({ request, params }) => {
      await record(request);
      const bookId = String(params.bookId);
      if (!findBook(bookId)) return bookNotFound();
      const { positionSec, clientTs } = (await request.json()) as {
        positionSec: number;
        clientTs: number;
      };
      const stored = api.progress[bookId];
      const applied = !stored || clientTs > stored.clientTs;
      if (applied) {
        api.progress[bookId] = {
          positionSec,
          clientTs,
          updatedAt: new Date((clock += 1000)).toISOString(),
        };
      }
      const current = api.progress[bookId]!;
      return HttpResponse.json({
        progress: {
          positionSec: current.positionSec,
          updatedAt: current.updatedAt,
        },
        applied,
      });
    }),
    http.get("/api/summary/usage", async ({ request }) => {
      await record(request);
      return HttpResponse.json({ usage: api.summaryUsage });
    }),
    http.post("/api/books/:bookId/summary", async ({ request, params }) => {
      await record(request);
      const bookId = String(params.bookId);
      if (!findBook(bookId)) return bookNotFound();
      const notes = api.notes.filter((n) => n.bookId === bookId);
      if (notes.length === 0) {
        return errorJson(
          422,
          "NO_NOTES",
          "Add a note first, then I can summarise it.",
        );
      }
      const used = api.summaryUsage.used + 1;
      api.summaryUsage = { ...api.summaryUsage, used, remaining: 10 - used };
      return ndjson([
        ...api.summaryBullets.map((text): SummaryEvent => ({
          type: "bullet",
          text,
        })),
        {
          type: "done",
          notesUsed: notes.length,
          notesTotal: notes.length,
          usage: api.summaryUsage,
        },
      ]);
    }),
    http.patch(
      "/api/books/:bookId/notes/:noteId",
      async ({ request, params }) => {
        await record(request);
        const note = api.notes.find(
          (n) => n.id === params.noteId && n.bookId === params.bookId,
        );
        if (!note) return noteNotFound();
        const changes = (await request.json()) as {
          text?: string;
          pinnedAtSec?: number | null;
        };
        if (changes.text !== undefined) note.text = changes.text.trim();
        if (changes.pinnedAtSec !== undefined)
          note.pinnedAtSec = changes.pinnedAtSec;
        note.updatedAt = new Date((clock += 60_000)).toISOString();
        return HttpResponse.json({ note: publicNote(note) });
      },
    ),
    http.delete(
      "/api/books/:bookId/notes/:noteId",
      async ({ request, params }) => {
        await record(request);
        const index = api.notes.findIndex(
          (n) => n.id === params.noteId && n.bookId === params.bookId,
        );
        if (index === -1) return noteNotFound();
        api.notes.splice(index, 1);
        return new HttpResponse(null, { status: 204 });
      },
    ),
  ];

  return { api, handlers };
}

/** Fresh fake API (empty notes) before each test. */
export function useFakeApi(): { readonly current: FakeApi } {
  const ref: { current: FakeApi | null } = { current: null };
  beforeEach(() => {
    const { api, handlers } = createFakeApi();
    ref.current = api;
    server.resetHandlers(...handlers);
  });
  return {
    get current() {
      if (!ref.current) throw new Error("useFakeApi used outside a test");
      return ref.current;
    },
  };
}

/** A 200 NDJSON response with these events, one per line. */
export function ndjson(events: SummaryEvent[]): Response {
  return new HttpResponse(
    events.map((e) => `${JSON.stringify(e)}\u{A}`).join(""),
    { headers: { "Content-Type": "application/x-ndjson; charset=utf-8" } },
  );
}
