# Book Club Notes

A small full-stack app for keeping notes on five seeded books, each with an intro video whose playback position is saved on the server.

**Stack:** Node 24 · Express · MongoDB · React · TypeScript (strict)

> Work in progress: this README is kept current as each phase lands.

## Repository layout

| Path       | What it is                                                        |
| ---------- | ----------------------------------------------------------------- |
| `shared/`  | Code used by both server and web (error contract, note-text rule) |
| `server/`  | Express API (Node, Express, MongoDB driver, Zod)                  |
| `web/`     | React app (Vite, React Router, TanStack Query)                    |
| `ai-logs/` | Unedited AI session exports and a note on an AI mistake           |

## Setup

Requirements: Node 24+ and npm 11+.

```powershell
npm install
Copy-Item .env.example .env   # then edit values as needed
```

## Run

The API needs a MongoDB instance. Locally, the quickest option is Docker (a `docker compose` setup comes in a later phase):

```powershell
docker run -d --name bcn-mongo -p 27017:27017 mongo:8.0
npm run dev -w server          # terminal 1: API on http://localhost:3000, restarts on changes
npm run dev -w web             # terminal 2: app on http://localhost:5173
```

Open http://localhost:5173. Vite forwards `/api` and `/videos` to the API, so the browser only ever talks to one origin, as in production (no CORS). To try it on a phone on the same Wi-Fi, run `npm run dev -w web -- --host` and open the "Network" URL it prints.

On start, the server connects, creates its indexes, seeds the five books (idempotently) and listens. Try:

```powershell
curl.exe http://localhost:3000/api/health
curl.exe "http://localhost:3000/api/books?category=fiction"
curl.exe -H "Content-Type: application/json" -d '{\"text\":\"My first note\"}' http://localhost:3000/api/books/walden/notes
curl.exe http://localhost:3000/api/books/walden/notes
```

### API

All responses are JSON. All reader data (notes, progress) is stored with the reader's id. That id is set by one middleware (`readerContext`) for the single demo reader, never taken from the request.

| Method | Path                                           | Body / notes                                                                                    |
| ------ | ---------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| GET    | `/api/health`                                  | `{ status: "ok" }`, or 503 if the DB is down                                                    |
| GET    | `/api/books?category=all\|fiction\|nonfiction` | `{ books }`, sorted by title                                                                    |
| GET    | `/api/books/:bookId`                           | `{ book }`. An unknown or malformed id returns 404 `BOOK_NOT_FOUND`                             |
| GET    | `/api/books/:bookId/notes`                     | `{ notes }`: pinned first in video order, then newest first                                     |
| POST   | `/api/books/:bookId/notes`                     | `{ text, pinnedAtSec? }`. Returns 201 `{ note }`. Optional `Idempotency-Key` header (see below) |
| PATCH  | `/api/books/:bookId/notes/:noteId`             | `{ text?, pinnedAtSec? }`; `pinnedAtSec: null` unpins. A malformed note id returns 400          |
| DELETE | `/api/books/:bookId/notes/:noteId`             | 204, or 404 if the note doesn't exist                                                           |
| GET    | `/api/books/:bookId/progress`                  | `{ progress: { positionSec, updatedAt } }`. Returns 0 and `null` before anything is saved       |
| PUT    | `/api/books/:bookId/progress`                  | `{ positionSec, clientTs }`. Saves older than the stored one are ignored (`applied: false`)     |
| GET    | `/videos/intro.mp4`                            | The intro video, with Range support for seeking                                                 |

**Note text rules:** text is trimmed and Unicode-normalised. Empty or missing text returns `NOTE_EMPTY`. The limit is 2,000 characters as a person sees them (an emoji counts as one); over that returns `NOTE_TOO_LONG`.

**Idempotent creates:** if a create request is retried with the same `Idempotency-Key`, the API returns the original note (200, `Idempotent-Replayed: true`) instead of creating a duplicate. Reusing a key for different content returns 409 `IDEMPOTENCY_KEY_REUSED`. A unique index enforces this, so it holds even when retries arrive at the same moment.

Every error has the shape `{ "error": { "code", "message", "field" } }`. The codes are `BOOK_NOT_FOUND`, `NOTE_EMPTY`, `NOTE_TOO_LONG`, `VALIDATION_ERROR`, `NOT_FOUND`, `IDEMPOTENCY_KEY_REUSED`, `MALFORMED_JSON`, `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `DATABASE_UNAVAILABLE` and `INTERNAL_ERROR`.

### Security

- **Content Security Policy:** strict, with everything same-origin and no `unsafe-inline` for scripts or styles. Helmet also sets the other standard protective headers.
- **Request limits:** a 64 kb JSON body limit, which fits the largest legitimate note.
- **Rate limits** per client IP, counted per minute: 300 API requests and 120 writes.
- **Strict input validation:** unknown fields are rejected and inputs are type-checked before any query, so request values can't become MongoDB operators.

## Test

```powershell
npm run typecheck   # strict type check across all packages
npm test            # all test suites (Vitest)
npm run lint
npm run format:check
```

Frontend tests render the whole app (React Testing Library) against a fake of the API at the network boundary (MSW). They cover loading, error and retry states, the URL filter, the not-found pages, stale responses when switching books, drafts that survive failures and reloads, and double submits.

API tests run against a real MongoDB (`mongodb-memory-server`), not mocks. One in-memory `mongod` is started per test run and each test file gets its own database.

**The first test run downloads the `mongod` binary (about 780 MB on Windows)** into `node_modules/.cache`. It can take a few minutes, and the first launch can be slow while antivirus scans the new binary. Later runs take about 15 seconds.

## Known limitations

_Kept up to date as trade-offs are made._

- **Unknown query parameters are rejected (400),** including cache-busters like `?_=123`. This is deliberate, to match the rule that unexpected input is refused rather than ignored.
- **A database that is down when the server starts stops the process** (exit code 1). It doesn't start in a degraded state. If the database goes down while the server is running, requests get 503 `DATABASE_UNAVAILABLE` after about 3 s.
- **Rate-limit counters are kept in memory per process.** That's fine for one server, but on a serverless host each instance counts separately.
- **Note edits are last-write-wins.** Editing the same note in two tabs keeps whichever save arrives last. There's no version check.
- **Retrying a create after deleting the note creates it again.** The idempotency key is removed with the note.
- **No pagination on the notes list.** That's fine for one reader's notes on a book.
- **Progress order uses the client's clock** (`clientTs`). Saves are compared within one device, but if a device's clock was far ahead and is then corrected, its new saves are ignored until the clock catches up.
- **Unsaved drafts are stored in this browser only** (`localStorage`). They don't follow you to another device. If storage is unavailable (some private modes), the app still works without that safety net.
- **The production build isn't served by Express yet.** Locally the app runs through the Vite dev server; serving `web/dist` from Express (same origin, with an `index.html` fallback for app routes) comes with the Docker and deploy phases.
- **Video positions and pins are capped at 24 hours.** The server doesn't know each video's real length.

- **Note length is counted in grapheme clusters** (`Intl.Segmenter`), so a browser with an older Unicode/ICU version may count a very new emoji differently from the server. The server's count is final.
- **Only whitespace is trimmed.** Invisible non-whitespace characters such as a zero-width space (U+200B) count as content, so a note containing only those is accepted.

## Credits

The intro video is a clip from _Big Buck Bunny_ © Blender Foundation, licensed CC BY 3.0 (added in phase 2).
