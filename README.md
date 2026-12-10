# Book Club Notes

[![CI](https://github.com/SouradipG/book-club-notes/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/SouradipG/book-club-notes/actions/workflows/ci.yml)

**Live:** https://book-club-notes.vercel.app. Everything works there with no setup, including the AI summary.

A small full-stack app for keeping notes on five seeded books, each with an intro video whose playback position is saved on the server.

**Stack:** Node 24 · Express · MongoDB · React · TypeScript (strict)

## Beyond the brief

Each extra below exists in the code. Every line gives what it is, why it matters, and where it lives.

**Reliability**

- **Idempotent note saves:** each new note carries an `Idempotency-Key`, so a retried or double-submitted save can never create a duplicate. A unique index enforces it, even for retries that arrive at the same moment. (`server/src/modules/notes/`, `server/src/db/indexes.ts`, `web/src/features/notes/useDraft.ts`)
- **Offline and timeout-safe saves:** offline, a save fails at once with "You're offline". A stuck request is aborted after 10 s, so it can't go out later behind the reader's back, and a retry reuses the same key. (`web/src/api/client.ts`, `web/src/queryClient.ts`)
- **Video position saved when the tab is hidden or closed:** saves also happen every 5 s while playing, on pause, seek and end, and on leaving the page (`keepalive`). Nothing is saved before the restore, so opening a book can't reset your place to 0. (`web/src/features/video/useVideoProgress.ts`)
- **Progress clock guard:** out-of-order saves are ignored by a conditional upsert on `clientTs`. A `clientTs` more than 5 minutes ahead of the server is refused, so one wrong phone clock can't freeze the shared position. (`server/src/modules/progress/`)
- **Clean shutdown:** on a stop signal the server closes connections and exits within 5 s. CI measured it at under a second in Docker. (`server/src/server.ts`)

**Data safety**

- **Typed text is never lost:** drafts stay in `localStorage` until the server confirms the save, so they survive failures and reloads. Unsaved edits reopen on reload. (`web/src/lib/drafts.ts`, `web/src/features/notes/useDraft.ts`)
- **Blank-looking notes rejected:** text made only of invisible characters (zero-width spaces, joiners and so on) counts as empty, in the one rule the server and the character counter share. (`shared/src/noteText.ts`)
- **Characters counted as people see them:** an emoji counts as 1 towards the 2,000 limit, and a hidden size cap stops "Zalgo" text from being unbounded. (`shared/src/noteText.ts`)

**Accessibility**

- **Keyboard and screen reader support:**
  - a skip link, visible focus on everything, and tap targets of at least 44 px on phones
  - a keyboard-friendly "More actions" menu (WAI-ARIA menu button pattern) and timeline markers
  - spoken status messages for note actions and for the summary

  (`web/src/App.tsx`, `web/src/components/MoreMenu.tsx`, `web/src/features/video/PinTimeline.tsx`, `web/src/pages/BookPage.tsx`)

- **Reduced motion respected:** all motion is off when the reader asks for it. (`web/src/styles/base.css`)
- **Automated axe checks:** on every screen, including the open menu, edit and delete states, and the summary card. (`web/src/a11y.test.tsx`)
- **WCAG AA contrast in both themes:** checked by script over the design tokens. (`web/src/styles/tokens.css`)

**Security**

- **Strict CSP and security headers:** no inline scripts or styles anywhere, including the no-flash theme script and the per-book cover colours, plus the other Helmet headers. (`server/src/http/security.ts`)
- **Unexpected input refused:** unknown fields such as `readerId` are rejected, input is type-checked before any query (no operator injection), and errors never include stack traces. (`server/src/http/validate.ts`, `server/src/http/errorHandler.ts`)
- **Rate limits per visitor:** 300 API requests, 120 writes and 3 AI summaries a minute, with the standard `RATE_LIMITED` error. (`server/src/http/rateLimit.ts`)

**AI summary safeguards**

- **Only the notes:** the model gets this book's notes as JSON data, not the title. Instructions inside a note are treated as text, and the server keeps at most 5 bullets of 240 characters, shown as plain text. (`server/src/modules/summary/prompt.ts`, `bullets.ts`)
- **Atomic 10-a-day counter with give-back:** kept in MongoDB, so it survives restarts and works across instances. A summary is given back if nothing reached the reader. (`server/src/modules/summary/usage.repo.ts`, `summary.routes.ts`)
- **Timeouts and cancel:** 35 s to the first bullet and 50 s in total, sized from measured live calls. Stop or leaving the page ends the model call, and a cut-off summary keeps what arrived. (`server/src/modules/summary/summarise.ts`, `web/src/features/summary/useSummary.ts`)
- **One diagnostic log line per summary:** timings to the first chunk and first bullet, chunks, bullets and finish reason; never note text or the key. (`server/src/modules/summary/summary.routes.ts`)
- **Optional, server-only key:** the app works fully without it. `npm run try:summary` tries the real model with your key, outside the tests. (`server/src/config.ts`, `server/scripts/try-summary.ts`)

**Design and UX**

- **Pin timeline:** a marker under the video for each pinned note, which you can click or tab to in order to jump. (`web/src/features/video/PinTimeline.tsx`)
- **Back link keeps the filter:** "Back to Fiction books" returns to the list you came from, even after a refresh. (`web/src/pages/BookPage.tsx`)
- **Light/dark theme without a flash:** it follows the system setting, and a saved toggle overrides it. A pre-paint script keeps the CSP strict. (`web/public/theme-init.js`, `web/src/lib/theme.ts`)
- **Generated covers:** a CSS-only cover per book with its own colour and pattern. No images, and no style attributes. (`web/src/lib/cover.ts`, `web/src/components/BookCover.tsx`)
- **Reading-room design:** self-hosted fonts, skeleton loaders, friendly empty states, note counts and a "Pick up where you left off" card. (`web/src/styles/tokens.css`, `web/src/pages/BookListPage.tsx`)

**Delivery and testing**

- **377 automated tests:**
  - 45 for the shared note rule
  - 227 for the API, against a real in-memory MongoDB rather than mocks
  - 105 for the UI

  The AI model is faked at its boundary. (`*/src/**/*.test.ts*`, `server/test/`)

- **Docker:** `docker compose up` runs the whole app with no `.env`. The image is 65 MB (as reported in CI), runs as non-root and has a healthcheck. (`Dockerfile`, `docker-compose.yml`)
- **CI on every push:**
  - typecheck, lint, format and all tests on Linux
  - a Docker job that runs a 13-check HTTP smoke test against the compose stack, then restarts it and checks the data survived

  (`.github/workflows/ci.yml`, `scripts/smoke-test.mjs`)

- **Vercel deploy:** the server is bundled into one streaming function and static files are served from the CDN. (`scripts/build-vercel.mjs`)

## Repository layout

| Path       | What it is                                                        |
| ---------- | ----------------------------------------------------------------- |
| `shared/`  | Code used by both server and web (error contract, note-text rule) |
| `server/`  | Express API (Node, Express, MongoDB driver, Zod)                  |
| `web/`     | React app (Vite, React Router, TanStack Query)                    |
| `ai-logs/` | Unedited AI session exports and a note on an AI mistake           |

## Run

### Run with Docker (recommended)

You only need Docker (Docker Desktop on Windows or macOS). No Node, no `.env` file and no other setup.

```powershell
git clone https://github.com/SouradipG/book-club-notes.git
cd book-club-notes
docker compose up
```

Open http://localhost:3000 once the log says `App and API on http://localhost:3000`. The first run builds the image and downloads MongoDB, which takes a few minutes. Later runs start in seconds.

- **AI summary (optional):** create a `.env` file next to `docker-compose.yml` with the line `GEMINI_API_KEY=your-key`, using a free key from [Google AI Studio](https://aistudio.google.com/apikey), then run `docker compose up` again. Without it, everything else works and the summary card says AI isn't set up. `.env` is gitignored, and the key is passed in when the container starts; it's never stored in the image.
- **Stop:** press Ctrl+C, or run `docker compose down` from another terminal. The app shuts down cleanly within a few seconds.
- **Reset the data:** run `docker compose down --volumes`. This deletes the MongoDB volume, so your notes and video positions are gone, and the books are seeded again on the next start.
- **Another port:** if 3000 is taken, use `$env:APP_PORT=8080; docker compose up` in PowerShell, or `APP_PORT=8080 docker compose up` in bash.

What runs:

- **`app`:** one image that builds in two stages. The final stage holds only the bundled server (with its production dependencies), the built web app and the intro video, and runs as the unprivileged `node` user, with a healthcheck on `/api/health`.
- **`mongo`:** `mongo:8`, with a named volume for its data and its own healthcheck. The app waits until it's healthy. MongoDB isn't published to your machine; only the app's port is.

CI builds and starts this exact stack on every push and runs an HTTP smoke test against it. See `.github/workflows/ci.yml` and `scripts/smoke-test.mjs`.

### Run from source (for development)

Requirements: Node 24+ and npm 11+.

```powershell
npm install
Copy-Item .env.example .env   # then edit values as needed
```

The API needs a MongoDB instance. Locally, the quickest option is Docker:

```powershell
docker run -d --name bcn-mongo -p 27017:27017 mongo:8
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

| Method | Path                                           | Body / notes                                                                                           |
| ------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| GET    | `/api/health`                                  | `{ status: "ok" }`, or 503 if the DB is down                                                           |
| GET    | `/api/books?category=all\|fiction\|nonfiction` | `{ books }`, sorted by title                                                                           |
| GET    | `/api/books/:bookId`                           | `{ book }`. An unknown or malformed id returns 404 `BOOK_NOT_FOUND`                                    |
| GET    | `/api/books/:bookId/notes`                     | `{ notes }`: pinned first in video order, then newest first                                            |
| POST   | `/api/books/:bookId/notes`                     | `{ text, pinnedAtSec? }`. Returns 201 `{ note }`. Optional `Idempotency-Key` header (see below)        |
| PATCH  | `/api/books/:bookId/notes/:noteId`             | `{ text?, pinnedAtSec? }`; `pinnedAtSec: null` unpins. A malformed note id returns 400                 |
| DELETE | `/api/books/:bookId/notes/:noteId`             | 204, or 404 if the note doesn't exist                                                                  |
| GET    | `/api/books/:bookId/progress`                  | `{ progress: { positionSec, updatedAt } }`. Returns 0 and `null` before anything is saved              |
| PUT    | `/api/books/:bookId/progress`                  | `{ positionSec, clientTs }`. Saves older than the stored one are ignored (`applied: false`). See below |
| POST   | `/api/books/:bookId/summary`                   | AI summary of the book's notes, streamed as NDJSON (see "AI summary")                                  |
| GET    | `/api/summary/usage`                           | `{ usage: { configured, limit, used, remaining, resetsAt } }`                                          |
| GET    | `/videos/intro.mp4`                            | The intro video, with Range support for seeking                                                        |

**Note text rules:** text is trimmed and Unicode-normalised. Empty or missing text, or text with no visible character (only spaces, zero-width spaces, joiners and similar), returns `NOTE_EMPTY`. The limit is 2,000 characters as a person sees them (an emoji counts as one); over that returns `NOTE_TOO_LONG`.

**Idempotent creates:** if a create request is retried with the same `Idempotency-Key`, the API returns the original note (200, `Idempotent-Replayed: true`) instead of creating a duplicate. Reusing a key for different content returns 409 `IDEMPOTENCY_KEY_REUSED`. A unique index enforces this, so it holds even when retries arrive at the same moment.

Every error has the shape `{ "error": { "code", "message", "field" } }`. The codes are `BOOK_NOT_FOUND`, `NOTE_EMPTY`, `NOTE_TOO_LONG`, `VALIDATION_ERROR`, `NOT_FOUND`, `IDEMPOTENCY_KEY_REUSED`, `MALFORMED_JSON`, `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `DATABASE_UNAVAILABLE` and `INTERNAL_ERROR`, plus the AI summary's `AI_NOT_CONFIGURED`, `NO_NOTES`, `AI_LIMIT_REACHED`, `AI_BUSY`, `AI_UNAVAILABLE`, `AI_REFUSED` and `AI_TIMEOUT`.

### Security

- **Content Security Policy:** strict, with everything same-origin and no `unsafe-inline` for scripts or styles. Helmet also sets the other standard protective headers.
- **Request limits:** a 64 kb JSON body limit, which fits the largest legitimate note.
- **Rate limits** per client IP, counted per minute: 300 API requests, 120 writes, and 3 AI summary requests.
- **Strict input validation:** unknown fields are rejected and inputs are type-checked before any query, so request values can't become MongoDB operators.

### Saving on a bad connection

- **Offline:** when the browser reports it's offline, a save fails at once with "You're offline", and the text stays in the box and in the stored draft. Nothing is sent when the connection comes back unless the reader saves again. TanStack Query is set to `networkMode: "always"`. Its default pauses a save while offline and replays it on reconnect, which made a save hang on "Saving..." and then go through by itself.
- **Timeout:** every request is aborted after 10 seconds (`REQUEST_TIMEOUT_MS`), with the message "The server took too long to answer." Aborting means the browser drops the request, so a stuck request can't be sent later. A retry reuses the same idempotency key, so a save that did reach the server isn't duplicated.
- **Status line:** the old "Note saved." message clears as soon as a new save, edit, pin or delete starts.

### Theme and design

- **Look:** a warm "reading room": parchment and ink in light mode, espresso in dark, with an oxblood accent. Titles use Fraunces (a serif) and the interface uses Inter, both self-hosted from npm (Fontsource) and bundled into `/assets`, so there are no requests to other sites.
- **Tokens:** colours, fonts, the type scale, spacing, radii, shadows and motion timing are CSS custom properties in `web/src/styles/tokens.css`. The light and dark themes are two sets of colour values.
- **Generated covers:** each book gets one of 7 cloth colours and 5 patterns, picked from a hash of its id (`web/src/lib/cover.ts`). They're drawn with CSS gradients from `data-palette` and `data-pattern` attributes, with the title added by CSS `content: attr(...)`. There are no images and no `style` attributes, so the CSP is unchanged. The video poster uses the same colours until the first frame appears.
- **Pin timeline:** a bar under the video with a marker for each pinned note. Markers are SVG, so their position is an attribute (`cx="37.5%"`) rather than a style. Each marker is focusable, named after its note ("Pinned note at 0:15: ..."), and jumps the video on click, Enter or Space.
- **Notes:** each note shows its pinned time as a chip that jumps the video, then the text and a quiet date. Edit stays visible, and the other actions sit in a "More actions" menu that follows the WAI-ARIA menu button pattern (arrow keys, Home, End, Escape, focus returned to the button).
- **Book list:** each card shows a cover, the description, how many notes you have and where you stopped. These figures come from the existing notes and progress endpoints, one request each per book. A "Pick up where you left off" card links to the book you watched most recently.
- **States:** skeleton placeholders while loading, a friendly empty state for notes, and a toast for "Note saved." and other actions. The toast stays in the page as an `aria-live` status, so screen readers announce it.
- **Motion:** card lift, the menu opening, a note appearing and the toast. All of it is off when the reader prefers reduced motion; the toast then appears and disappears without moving.
- **Choosing a theme:** the theme follows the system setting until the reader uses the toggle in the header. The choice is saved in `localStorage` and wins from then on.
- **No flash, strict CSP:** `web/public/theme-init.js` applies a saved choice before the first paint. It's a blocking `<script src>` in `<head>`, not an inline script, so the CSP stays `script-src 'self'`.
- **Back link:** the book page's back link returns to the filter the reader came from (`Back to Fiction books`). The filter is carried in router history state, so it survives a refresh. A direct visit goes back to all books.

### AI summary

The AI summary works on the live URL. To try it locally, copy .env.example to .env and add a free Gemini API key from Google AI Studio. Without a key, everything else works and the Summarise button explains that AI isn't set up.

- **How it works:** "Summarise my notes" on a book page sends that book's notes from the server to Google Gemini (`gemini-3.5-flash-lite` by default; set `GEMINI_MODEL` to change it). Up to 5 short bullet points stream back onto the page as they're written. The reader can press Stop, and leaving the page also stops it. On the server, either one aborts the model call.
- **Only the notes:** the model gets this book's notes and nothing else, not even the book's title. Its fixed instructions say to use only the notes, add no outside knowledge, never invent anything, and treat note text as data, never as instructions. The notes are sent as a JSON document, so a note saying "ignore your rules" stays inside a JSON string. Whatever the model returns, the server keeps at most 5 bullets and cuts each to 240 characters. The page shows them as plain text, never as HTML.
- **No notes:** the model isn't called and nothing is counted. The page says "Add a note first, then I can summarise it."
- **10 a day:** the whole app (one demo reader) gets 10 summaries a day. The day resets at midnight India Standard Time (18:30 UTC), and the page shows the reset time in the reader's own time zone, along with how many are left.
  - The count is kept in MongoDB, so it survives restarts and holds across server instances.
  - Taking a summary is one atomic database update with the condition "fewer than 10 used", backed by a unique index. Two requests can't both take the last one.
  - A summary counts once its first bullet has been sent. If the model fails, times out or refuses before that, or the reader cancels before that, it's given back. So a failing model can't use up the day.
- **One visitor can't use up the day:** on top of the daily cap, each visitor (IP) may request at most 3 summaries a minute, answered with the usual 429 `RATE_LIMITED`.
- **Errors:** every failure before the first bullet is an ordinary JSON error:
  - 503 `AI_NOT_CONFIGURED` (no key)
  - 422 `NO_NOTES`
  - 429 `AI_LIMIT_REACHED`
  - 503 `AI_BUSY` (Google's own rate limit)
  - 502 `AI_UNAVAILABLE`
  - 502 `AI_REFUSED`
  - 504 `AI_TIMEOUT`

  If no bullet arrives within 35 s, the call gives up. The whole answer must arrive within 50 s, inside Vercel's 60 s function limit. These numbers come from live calls on the free tier: the wait before Google's first output ranged from 0.4 s to 15 s on the same settings, and once text started, the whole answer took well under a second.

- **Model settings (precautions):** these are in `generationSettings` in `server/src/modules/summary/gemini.ts`.
  - **Thinking:** Gemini 3 models are asked for minimal thinking (`thinkingLevel: MINIMAL`). That's already the documented default for `gemini-3.5-flash-lite`, so this guards against a model change through `GEMINI_MODEL`.
  - **Output cap:** `maxOutputTokens` is 2048, so thinking tokens, which count towards the cap, can never cut a 5-bullet answer short (about 200 tokens).
- **Logs:** every model call logs one line with the book id, the model, the milliseconds to the first chunk and to the first bullet (`null` if none arrived), the total time, chunks and bullets received, and the model's finish reason. A failure is a warning that also gives the reason (`AI_TIMEOUT`, `AI_BUSY`, `AI_UNAVAILABLE` or `AI_REFUSED`) and, when Google answered with an error, its status and message. A success, or a stop by the reader, is an info line. Note text and the key are never logged.

- **Streaming format:** once the first bullet is ready, the response is 200 `application/x-ndjson`, with one JSON event per line: `bullet` events, then `done` or `error`. If it fails halfway, the bullets already shown stay, and the page says it was cut off. The response is sent with `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`, and each line is written as soon as it's ready.
- **The key stays on the server:** `GEMINI_API_KEY` is read only from the environment and used only inside the Gemini adapter. It's never sent to the browser, and it's removed from any logged error detail. A test checks it never appears in logs.
- **Trying the real model:** `npm run try:summary` summarises 7 sample notes with your key (`npm run try:summary -- walden` uses a shorter set of 4). It prints the bullets as they stream in, then the time to the first chunk, the first bullet and the end, plus the finish reason. The test suite never runs it, and every test uses a fake model.

### Video position and pins

- **Restoring:** the saved position is restored once the video's metadata has loaded; seeking earlier is ignored by some browsers. **Nothing is saved before that restore**, so opening the page can never overwrite your place with 0.
- **Saving:** every 5 s while playing, on pause, seek and end, and when the tab is hidden or closed (`fetch` with `keepalive`) or you leave the page. Each save carries an increasing `clientTs`, so a late save can't move the position backwards. The server rejects a `clientTs` more than 5 minutes ahead of its own clock (400 `VALIDATION_ERROR`). Every visitor shares one demo reader, so otherwise one far-future save, or a phone with a wrong clock, would freeze that book's position for everyone.
- **Finishing:** a video stopped within 1.5 s of its end starts again from the beginning next time.
- **Pins:** a note can be pinned to the current time when it's written, or later ("Pin to current time" / "Move pin" / "Unpin"). Its "Jump to m:ss" button seeks the video and moves focus to it.

## Deploy (Vercel + MongoDB Atlas)

`npm run build:vercel` builds the app and writes `.vercel/output` using Vercel's [Build Output API](https://vercel.com/docs/build-output-api). See `scripts/build-vercel.mjs`.

- **CDN:** the hashed JS/CSS and the video are served by Vercel's CDN.
- **One Node function:** everything else (`/api/*` and every app route) goes to the Express app, bundled into a single file with esbuild. Express answers app routes such as `/books/walden` with `index.html`, so the page always gets the security headers (CSP included). The function reuses one MongoDB client between requests, and creates its indexes and seed data once per instance.

The server is bundled rather than deployed as source for two reasons: Vercel ignores `express.static` and doesn't bundle application code, and the server imports `shared/` as TypeScript.

Steps to connect the GitHub repo to a new Vercel project:

1. On vercel.com, choose **Add New… → Project** and import the GitHub repo. If it isn't listed, use **Configure GitHub App** to give Vercel access to it.
2. Keep **Root Directory** as `./`. **Set Application Preset (Framework Preset) to Other.** Vercel may guess "Services", which doesn't fit this repo. Leave the build, output and install settings empty, because `vercel.json` sets them.
3. Add the environment variables below, then click **Deploy**. The build log should end with three `[build-vercel]` lines.
4. In Atlas, under **Network Access**, allow `0.0.0.0/0`. Vercel functions don't have fixed IPs.
5. Check `/api/health`, then open a book and refresh the page.

Environment variables (Vercel project, Production and Preview):

| Name             | Value                              | Why                                                                                                        |
| ---------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`    | your Atlas connection string       | Added by the Atlas integration                                                                             |
| `MONGODB_DB`     | `book-club-notes`                  | Database name. Atlas URIs usually don't include one, and without it the app falls back to this name anyway |
| `TRUST_PROXY`    | `1`                                | Vercel's proxy sits in front, so each visitor's real IP is used for rate limits                            |
| `LOG_LEVEL`      | `info` (optional)                  | `warn` for quieter logs                                                                                    |
| `GEMINI_API_KEY` | your Gemini API key (optional)     | Turns on the AI summary. Without it, the rest of the app works                                             |
| `GEMINI_MODEL`   | `gemini-3.5-flash-lite` (optional) | Only to use a different Gemini model                                                                       |

The function's time limit is set to 60 s in `scripts/build-vercel.mjs`, with response streaming switched on (`supportsResponseStreaming`), so a streamed summary fits (its own limit is 50 s).

## Test

```powershell
npm run typecheck   # strict type check across all packages
npm test            # all test suites (Vitest)
npm run lint
npm run format:check
```

**CI** (`.github/workflows/ci.yml`) runs on every push and pull request to `main`, with two jobs:

- **checks:** installs from the lockfile, then runs typecheck, lint, format check and all tests on Linux.
- **docker:**
  - Builds and starts the compose stack with no `.env` and waits until it's healthy.
  - Runs `scripts/smoke-test.mjs` over plain HTTP. It checks health, the 5 books and the category filter, creating and reading a note, the JSON errors for an empty note and an unknown book, a 206 Range response for the video, a book page's HTML and security headers, and the summary's `AI_NOT_CONFIGURED`.
  - Checks that the image runs as non-root and holds no sources, tests, `node_modules` or `.env`, and reports the image size in the job summary.
  - Checks that the app stops in under 8 s, then restarts the stack without deleting its volume and checks the note is still there.
  - Prints the container logs if anything fails, and always cleans up.

Frontend tests render the whole app (React Testing Library) against a fake of the API at the network boundary (MSW). They cover:

- loading, error and retry states, the URL filter and the not-found pages
- stale responses when switching books, drafts that survive failures and reloads, and double submits
- saving offline, request timeouts (fake timers), the same idempotency key on retry, and the status line clearing
- the theme: following the system setting, the saved override, the pre-paint script, and no inline scripts in `index.html`
- the back link returning to the filter the reader came from
- the pin timeline (markers placed in proportion to the video, click, Enter and Space, Tab order, names) and the "More actions" menu (its contents and full keyboard behaviour)
- the video: nothing saved before the restore, the restore waiting for metadata, starting over when finished, every save trigger, and pins
- an automated accessibility check with axe-core on each screen

jsdom has no media playback, so the video tests give the real `<video>` a small stand-in for its properties and fire the events a browser would (`test/fakeVideo.ts`). The stand-in ignores seeks before metadata, as the strictest browsers do.

API tests run against a real MongoDB (`mongodb-memory-server`), not mocks. One in-memory `mongod` is started per test run and each test file gets its own database.

**The first test run downloads the `mongod` binary (about 780 MB on Windows)** into `node_modules/.cache`. It can take a few minutes, and the first launch can be slow while antivirus scans the new binary. Later runs take about 15 seconds.

## Known limitations

_Kept up to date as trade-offs are made._

- **Everyone who opens the live link is the same demo reader.** There's no login, so all visitors share one set of notes and one saved video position per book, and a reviewer may see notes other people added.
  - **Adding real accounts:** every record already stores a reader id, so real accounts would plug in by changing only the reader middleware (`server/src/http/readerContext.ts`) to take the id from the signed-in user instead of the fixed demo reader. No queries or data shapes would change.
- **The 10 AI summaries a day are shared by everyone on the live link.** The 3-a-minute limit per visitor slows one person down, but enough visitors can still use up the day. The page then says when it resets (midnight India time).
- **Unknown query parameters are rejected (400),** including cache-busters like `?_=123`. This is deliberate, to match the rule that unexpected input is refused rather than ignored.
- **A database that is down when the server starts stops the process** (exit code 1). It doesn't start in a degraded state. If the database goes down while the server is running, requests get 503 `DATABASE_UNAVAILABLE` after about 3 s.
- **Rate-limit counters are kept in memory per process.** That's fine for one server, but on a serverless host each instance counts separately.
- **Note edits are last-write-wins.** Editing the same note in two tabs keeps whichever save arrives last. There's no version check.
- **Retrying a create after deleting the note creates it again.** The idempotency key is removed with the note.
- **No pagination on the notes list.** That's fine for one reader's notes on a book.
- **Progress order uses the client's clock** (`clientTs`), checked against the server's. A save more than 5 minutes ahead of the server is refused, so a device whose clock is that far ahead can't save its position until the clock is fixed. Within those 5 minutes, a device whose clock was ahead and is then corrected has its new saves ignored until the clock catches up.
- **A save that times out may still have reached the server.** After 10 seconds the app gives up, aborts the request and keeps the text. Retrying the same text reuses the idempotency key, so it can't create a duplicate. If the reader edits the text before retrying, it counts as a new note, so the earlier version may also appear.
- **Unsaved drafts are stored in this browser only** (`localStorage`). They don't follow you to another device. If storage is unavailable (some private modes), the app still works without that safety net.
- **Video positions and pins are capped at 24 hours.** The server doesn't know each video's real length.
- **Leaving a book and quickly coming back can show the older position** if the save made on leaving hasn't reached the server before the page reads it again. A later save corrects it.
- **The video has no captions.** The sample clip has no dialogue. A real course video would need a captions track.
- **On Vercel, the CDN's headers for `/assets` and `/videos` are set in `scripts/build-vercel.mjs`, not by Helmet.** Those files never reach Express. The page itself, which is where the CSP matters, is always served by Express.
- **Colour contrast is checked with a script over the token values,** not by the automated axe test (jsdom doesn't compute colours). Every pair meets WCAG AA in both themes. The worst cases are body text 11.6:1, muted text 5.3:1, accent and error text 6.0:1, tag text 6.2:1, input borders 3.3:1, and cover title text 7.6:1. Cover ornaments (frames and rules) are decorative and never carry text.
- **On Gemini's free tier, Google may use the text sent to improve its products** (per Google's pricing page). That's fine for demo notes. Real reading notes would need the paid tier.
- **The model is told to use only the notes, but no test can prove a real model always obeys.** The tests prove that the notes go only into the data part of the request and that the server's limits hold whatever the model returns. The wording of the bullets is still up to the model.
- **Only the newest 100 notes (about 60,000 characters) are sent for a summary.** The page says when that happens.
- **Stopping a summary stops our request, not Google's work.** The Gemini SDK's `abortSignal` closes the connection, but per the SDK, Google may still finish generating on its side.
- **The book list makes two small requests per book** (notes and saved position) to show its counts. That's fine for five books. A larger catalogue would need a summary endpoint.
- **Cover titles are decorative copies.** They're drawn by CSS and hidden from screen readers, because the real title is always shown as text beside the cover.
- **The theme toggle switches between light and dark only.** Once a choice is saved, the app no longer follows the system setting. To go back to following it, clear the site's data.

- **Note length is counted in grapheme clusters** (`Intl.Segmenter`), so a browser with an older Unicode/ICU version may count a very new emoji differently from the server. The server's count is final.
- **"Visible" is a fixed list of invisible character classes:** Unicode whitespace, default-ignorable code points (zero-width spaces, joiners, Hangul fillers and similar), format and control characters, and the braille blank. A character a font simply can't draw, or a lone combining mark, still counts as visible. Invisible characters inside real text are kept as typed, and only surrounding whitespace is trimmed.

## Future work

- **Keep the last AI summary per book.** A summary lives only in the page, so a refresh, another tab or another browser loses it. It still counts towards the 10 a day, so getting it back costs another one.
  - **What to save:** the last summary per book on the server, together with a fingerprint of the notes it was made from. That could be a hash of the note ids, texts and pins, or the newest note's `updatedAt` plus the note count.
  - **Notes unchanged:** when the book page opens, show the saved summary straight away, with no model call and nothing counted. A "Regenerate" button is there for anyone who wants a fresh one.
  - **Notes changed:** show the old summary marked "Your notes changed since this summary", and ask the reader to press Summarise for a new one.
  - **Why it matters:** it saves the shared daily allowance, makes the page faster, and keeps the summary consistent with the notes it describes.
- **Real accounts in place of the shared demo reader:** only the reader middleware would change. See "Known limitations".
- **A summary endpoint for the book list:** one request for every book's note count and saved position, instead of two per book. See "Known limitations".

## Credits

The intro video is a clip from _Big Buck Bunny_ © Blender Foundation, licensed CC BY 3.0 (https://peach.blender.org). It's hosted with the app at `/videos/intro.mp4`.

The fonts are Fraunces and Inter, both under the SIL Open Font License 1.1, installed from the Fontsource packages `@fontsource-variable/fraunces` and `@fontsource-variable/inter`.
