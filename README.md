# Book Club Notes

A small full-stack app for keeping notes on five seeded books, each with an intro video whose playback position is saved on the server.

**Stack:** Node 24 · Express · MongoDB · React · TypeScript (strict)

> Work in progress: this README is kept current as each phase lands.

## Repository layout

| Path       | What it is                                                        |
| ---------- | ----------------------------------------------------------------- |
| `shared/`  | Code used by both server and web (error contract, note-text rule) |
| `server/`  | Express API _(phase 1)_                                           |
| `web/`     | React app _(phase 2)_                                             |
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
npm run dev -w server          # API on http://localhost:3000, restarts on file changes
```

On start, the server connects, seeds the five books (idempotently) and listens. Try:

```powershell
curl.exe http://localhost:3000/api/health
curl.exe "http://localhost:3000/api/books?category=fiction"
curl.exe http://localhost:3000/api/books/walden
```

### API so far

| Method | Path                                           | Notes                                           |
| ------ | ---------------------------------------------- | ----------------------------------------------- |
| GET    | `/api/health`                                  | `{ status: "ok" }`, or 503 if the DB is down    |
| GET    | `/api/books?category=all\|fiction\|nonfiction` | `{ books: Book[] }`, sorted by title            |
| GET    | `/api/books/:bookId`                           | `{ book: Book }`; unknown or malformed id → 404 |

Every error has the shape `{ "error": { "code", "message", "field" } }`. Current codes are `BOOK_NOT_FOUND`, `VALIDATION_ERROR`, `NOT_FOUND`, `MALFORMED_JSON`, `PAYLOAD_TOO_LARGE`, `DATABASE_UNAVAILABLE` and `INTERNAL_ERROR`.

## Test

```powershell
npm run typecheck   # strict type check across all packages
npm test            # all test suites (Vitest)
npm run lint
npm run format:check
```

API tests run against a real MongoDB (`mongodb-memory-server`), not mocks. One in-memory `mongod` is started per test run and each test file gets its own database.

**The first test run downloads the `mongod` binary (about 780 MB on Windows)** into `node_modules/.cache`. It can take a few minutes, and the first launch can be slow while antivirus scans the new binary. Later runs take about 15 seconds.

## Known limitations

_Kept up to date as trade-offs are made._

- **Unknown query parameters are rejected (400),** including cache-busters like `?_=123`. This is deliberate, to match the rule that unexpected input is refused rather than ignored.
- **A database that is down when the server starts stops the process** (exit code 1). It doesn't start in a degraded state. If the database goes down while the server is running, requests get 503 `DATABASE_UNAVAILABLE` after about 3 s.

- **Note length is counted in grapheme clusters** (`Intl.Segmenter`), so a browser with an older Unicode/ICU version may count a very new emoji differently from the server. The server's count is final.
- **Only whitespace is trimmed.** Invisible non-whitespace characters such as a zero-width space (U+200B) count as content, so a note containing only those is accepted.

## Credits

The intro video is a clip from _Big Buck Bunny_ © Blender Foundation, licensed CC BY 3.0 (added in phase 2).
