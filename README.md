# Ibismuh Studio

Ibismuh Studio is a multi-user AI video production app. It turns an idea into a finished video through research, scripting, storyboards, voice, music, editing, rendering, quality checks, and export.

The project also includes a native Whiteboard Engine. It draws SVG artwork progressively with a hand, synchronizes visuals to narration, renders frames with Chromium, and assembles MP4 files with FFmpeg.

## Requirements

- Node.js 24 or newer
- FFmpeg and `ffprobe`
- SQLite for local development, or PostgreSQL for production-style work
- An AI provider key for AI features

## Quick start

```bash
npm ci
npm run dev
```

Open <http://localhost:3000>.

For first-time setup, open **Settings → AI Providers**, add a provider key, and test the connection. See [`SETUP.md`](SETUP.md) for database, provider, account, and deployment details.

## Useful commands

```bash
npm run dev                    # Start the development server
npm run typecheck              # Run TypeScript checks
npm run lint                   # Run ESLint
npm run test                   # Run the unit tests
npm run check                  # Run the full local verification chain
npm run test:e2e               # Run Playwright end-to-end tests
npm run test:ci-registration  # Verify CI test registration
```

## Whiteboard Engine

The Whiteboard Engine is a native local rendering mode. It uses hand-drawn SVG assets, deterministic timing, Chromium frame rendering, and FFmpeg. The drawing itself does not require an image-generation API.

Important locations:

- `src/lib/ibismuh/whiteboard/` — planning, timing, assets, rendering, and validation
- `scripts/` — renderers and verification batteries
- `WHITEBOARD_ENGINE_DESIGN.md` — detailed engine design

Run the registered-ink verification battery:

```bash
npm run test:whiteboard-wb03a-registered-ink
```

Render the included photosynthesis example:

```bash
DATABASE_URL='postgresql://test:test@127.0.0.1:5432/test' \
  node --import tsx scripts/render-photosynthesis-explainer.mts
```

The output is written to `validation/photosynthesis-explainer/`.

## Repository layout

| Directory | Purpose |
| --- | --- |
| `src/app/` | Next.js pages and API routes |
| `src/components/` | Studio UI and editor components |
| `src/lib/ibismuh/` | Application, media, rendering, queue, billing, and Whiteboard logic |
| `scripts/` | Tests, renderers, and maintenance tools |
| `prisma/` | Database schema and migrations |
| `e2e/` | Playwright end-to-end tests |
| `docs/` | Runbooks, audits, and design records |

## CI

GitHub Actions runs type checking, linting, tests, CI registration checks, builds, database checks, clean-clone checks, Docker checks, and end-to-end tests.

See [`.github/workflows/ci.yml`](.github/workflows/ci.yml) for the current workflow.

## More documentation

- [`SETUP.md`](SETUP.md) — local, PostgreSQL, provider, and deployment setup
- [`ARCHITECTURE.md`](ARCHITECTURE.md) — system architecture
- [`DEPLOYMENT.md`](DEPLOYMENT.md) — deployment and release steps
- [`SECURITY.md`](SECURITY.md) — security requirements
- [`WHITEBOARD_ENGINE_DESIGN.md`](WHITEBOARD_ENGINE_DESIGN.md) — Whiteboard Engine contracts
- [`docs/INDEX.md`](docs/INDEX.md) — documentation index

## License

Ibismuh Studio is proprietary software. Copyright © 2026 Ismail Ibrahim. All rights reserved.
