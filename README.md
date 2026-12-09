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

**Production-like run (one process, one origin):** build the web app once, and the server serves it alongside the API.

```powershell
npm run build                  # builds web/dist
npm start                      # app and API on http://localhost:3000
```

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

### Video position and pins

- **Restoring:** the saved position is restored once the video's metadata has loaded; seeking earlier is ignored by some browsers. **Nothing is saved before that restore**, so opening the page can never overwrite your place with 0.
- **Saving:** every 5 s while playing, on pause, seek and end, and when the tab is hidden or closed (`fetch` with `keepalive`) or you leave the page. Each save carries an increasing `clientTs`, so a late save can't move the position backwards.
- **Finishing:** a video stopped within 1.5 s of its end starts again from the beginning next time.
- **Pins:** a note can be pinned to the current time when it's written, or later ("Pin to current time" / "Move pin" / "Unpin"). Its "Jump to m:ss" button seeks the video and moves focus to it.

## Deploy (Vercel + MongoDB Atlas)

`npm run build:vercel` builds the app and writes `.vercel/output` using Vercel's [Build Output API](https://vercel.com/docs/build-output-api). See `scripts/build-vercel.mjs`.

- **CDN:** the hashed JS/CSS and the video are served by Vercel's CDN.
- **One Node function:** everything else (`/api/*` and every app route) goes to the Express app, bundled into a single file with esbuild. Express answers app routes such as `/books/walden` with `index.html`, so the page always gets the security headers (CSP included). The function reuses one MongoDB client between requests, and creates its indexes and seed data once per instance.

The server is bundled rather than deployed as source for two reasons: Vercel ignores `express.static` and doesn't bundle application code, and the server imports `shared/` as TypeScript.

Environment variables (Vercel project, Production and Preview):

| Name          | Value                        | Why                                                                                                        |
| ------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI` | your Atlas connection string | Added by the Atlas integration                                                                             |
| `MONGODB_DB`  | `book-club-notes`            | Database name. Atlas URIs usually don't include one, and without it the app falls back to this name anyway |
| `TRUST_PROXY` | `1`                          | Vercel's proxy sits in front, so each visitor's real IP is used for rate limits                            |
| `LOG_LEVEL`   | `info` (optional)            | `warn` for quieter logs                                                                                    |

## Test

```powershell
npm run typecheck   # strict type check across all packages
npm test            # all test suites (Vitest)
npm run lint
npm run format:check
```

Frontend tests render the whole app (React Testing Library) against a fake of the API at the network boundary (MSW). They cover:

- loading, error and retry states, the URL filter and the not-found pages
- stale responses when switching books, drafts that survive failures and reloads, and double submits
- the video: nothing saved before the restore, the restore waiting for metadata, starting over when finished, every save trigger, and pins
- an automated accessibility check with axe-core on each screen

jsdom has no media playback, so the video tests give the real `<video>` a small stand-in for its properties and fire the events a browser would (`test/fakeVideo.ts`). The stand-in ignores seeks before metadata, as the strictest browsers do.

API tests run against a real MongoDB (`mongodb-memory-server`), not mocks. One in-memory `mongod` is started per test run and each test file gets its own database.

**The first test run downloads the `mongod` binary (about 780 MB on Windows)** into `node_modules/.cache`. It can take a few minutes, and the first launch can be slow while antivirus scans the new binary. Later runs take about 15 seconds.

## Known limitations

_Kept up to date as trade-offs are made._

- **Everyone who opens the live link is the same demo reader.** There's no login, so all visitors share one set of notes and one saved video position per book. Each record still stores its reader id, so adding real accounts later means changing only the `readerContext` middleware.
- **Unknown query parameters are rejected (400),** including cache-busters like `?_=123`. This is deliberate, to match the rule that unexpected input is refused rather than ignored.
- **A database that is down when the server starts stops the process** (exit code 1). It doesn't start in a degraded state. If the database goes down while the server is running, requests get 503 `DATABASE_UNAVAILABLE` after about 3 s.
- **Rate-limit counters are kept in memory per process.** That's fine for one server, but on a serverless host each instance counts separately.
- **Note edits are last-write-wins.** Editing the same note in two tabs keeps whichever save arrives last. There's no version check.
- **Retrying a create after deleting the note creates it again.** The idempotency key is removed with the note.
- **No pagination on the notes list.** That's fine for one reader's notes on a book.
- **Progress order uses the client's clock** (`clientTs`). Saves are compared within one device, but if a device's clock was far ahead and is then corrected, its new saves are ignored until the clock catches up.
- **Unsaved drafts are stored in this browser only** (`localStorage`). They don't follow you to another device. If storage is unavailable (some private modes), the app still works without that safety net.
- **Video positions and pins are capped at 24 hours.** The server doesn't know each video's real length.
- **Leaving a book and quickly coming back can show the older position** if the save made on leaving hasn't reached the server before the page reads it again. A later save corrects it.
- **The video has no captions.** The sample clip has no dialogue. A real course video would need a captions track.
- **On Vercel, the CDN's headers for `/assets` and `/videos` are set in `scripts/build-vercel.mjs`, not by Helmet.** Those files never reach Express. The page itself, which is where the CSP matters, is always served by Express.
- **Colour contrast is checked by hand,** not by the automated axe test (jsdom doesn't compute colours). Every text colour meets WCAG AA: body text 15.8:1, muted text 6.4:1, links and error text 6.4–6.6:1.

- **Note length is counted in grapheme clusters** (`Intl.Segmenter`), so a browser with an older Unicode/ICU version may count a very new emoji differently from the server. The server's count is final.
- **Only whitespace is trimmed.** Invisible non-whitespace characters such as a zero-width space (U+200B) count as content, so a note containing only those is accepted.

## Credits

The intro video is a clip from _Big Buck Bunny_ © Blender Foundation, licensed CC BY 3.0 (https://peach.blender.org). It's hosted with the app at `/videos/intro.mp4`.
