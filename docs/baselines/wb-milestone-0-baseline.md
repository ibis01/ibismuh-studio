# Whiteboard milestone — Phase 0 baseline record (2026-12-08)

**Checkout:** clean clone of `main` @ `7ff522f` (fresh sandbox; the prior
session's local clone was lost to a platform reset — the documented
fresh-clone procedure rebuilt it).

**Environment facts:** Node v24.23.0 · FFmpeg 7.1.5-0+deb13u1 · Debian
(trixie) · Chromium via the pinned Playwright install (`npx playwright
install chromium` — required once per fresh sandbox).

**Fresh-clone procedure that works (recorded, reproducible):**
1. `git clone` → `npm install` (fails at postinstall ONLY if `db/` is
   absent — `mkdir -p db` first);
2. the platform's exported `DATABASE_URL` points at a foreign project —
   every command runs with an explicit
   `export DATABASE_URL="file:<repo>/db/custom.db"`;
3. `npx playwright install chromium` (the sandbox browser cache is not
   part of the clone).

## Baseline commands and results (BEFORE any milestone change)

| Command | Result |
| --- | --- |
| `npm run typecheck` | EXIT 0 (the preflight next-env law created `next-env.d.ts`; no manual generation step needed) |
| `npm run lint` | EXIT 0 |
| `npm run test` (the unit battery) | **1150 passed, 0 failed** |
| `npm run test:scene-recipe-route` | 36 passed, 0 failed |
| `npm run test:draw-map-route` | 26 passed, 0 failed |
| `npm run test:anchors-parity` | ALL CHECKS PASS |

**SQLite/PostgreSQL provider isolation:** the DB-backed batteries run
against the declared SQLite provider (`db/custom.db`) with the explicit
`DATABASE_URL`; the PostgreSQL-only drills (`test:drill:pg`,
`scripts/pg-drill.mts`) are separate commands that the default chain never
invokes. No battery silently upgrades its provider.

**Known non-issues for this milestone:** the platform `DATABASE_URL` leak
(above) is an environment fact, not a repo defect — the repo's own
postinstall provisions secrets unconditionally (67a7adb) and never reads
the foreign URL for its own writes.

**Freeze:** `docs/baselines/wb-milestone-baseline.json` (written by
`scripts/wb-baseline-manifest.mts`, `--check` is the CI tripwire) pins the
authoring sources, the library SVG hash, the glyph-table hash, tool
versions, aspect dimensions, FPS, and the profile roster. The frozen W1/WB-G
corpora are not edited by this milestone; new fixtures are additive.
