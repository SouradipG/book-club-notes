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

_Added in phase 1._

## Test

```powershell
npm run typecheck   # strict type check across all packages
npm test            # all test suites (Vitest)
npm run lint
npm run format:check
```

## Known limitations

_Kept up to date as trade-offs are made._

- **Note length is counted in grapheme clusters** (`Intl.Segmenter`), so a browser with an older Unicode/ICU version may count a very new emoji differently from the server. The server's count is final.
- **Only whitespace is trimmed.** Invisible non-whitespace characters such as a zero-width space (U+200B) count as content, so a note containing only those is accepted.

## Credits

The intro video is a clip from _Big Buck Bunny_ © Blender Foundation, licensed CC BY 3.0 (added in phase 2).
