# Runbook — the Whiteboard Productization review environment

The reproducible environment the whiteboard productization milestone
(`docs/audits/whiteboard-productization-baseline.md` and every benchmark
receipt that follows) is recorded against. Record THESE versions in every
benchmark receipt — an environment failure must never be confused with a
renderer failure.

## Required toolchain

| Tool | Version this milestone was verified against |
| --- | --- |
| Node | v24.23.0 (the production contract is Node 24 — the receipts pin `nodeContractSatisfied`) |
| npm | 11.21.3 |
| Prisma CLI | bundled (`npx prisma`) — generate with the repo schema |
| FFmpeg | 7.1.5 (Debian) — on PATH as `ffmpeg` |
| Playwright Chromium | headless-shell v1255 (Chrome Headless Shell 159.0.8154.6) — install on first use |
| TypeScript | 5.x (repo-pinned) |

## Clean-checkout setup

```bash
npm ci
npx prisma generate --schema prisma/schema.prisma
# local SQLite (the battery convention):
#   .env → DATABASE_URL=file:../db/custom.db
npm run setup:local
npm run typecheck
npm run lint
```

Playwright's Chromium downloads on first launch failure:

```bash
npx playwright install chromium
```

## Focused whiteboard batteries

```bash
npm run test:whiteboard-semantic-groups   # the semantic stamps (17)
npm run test:whiteboard-behaviours        # the behaviour specs (15)
npm run test:whiteboard-timeline-edit     # the timing ops (15)
npm run test:whiteboard-path-authoring    # the draw-map engine (17)
npm run test:whiteboard-scene-recipes     # the recipe applier laws (20)
npm run test:scene-recipe-route           # the recipe PRODUCT route (36 — real handlers, real tenancy)
npm run test:whiteboard-recipes           # the beat-plan recipe lane (10)
npm run test:whiteboard-placement         # placement editing (27)
npm run test:whiteboard-compounds         # the compound registry (55)
npm run test:whiteboard-narrative         # the narrative director (41)
npm run test:draw-timeline                # the draw timeline model (31)
npm run test:drawable-ir                  # the stroke IR (21)
npm run test:plan-contracts               # the plan contracts (19)
npm run test:catalog                      # the catalog manifest gate (31)
npm run test:anchors-parity               # preview ≡ render anchor ladder
npm run test:whiteboard-trace             # the frame-plan trace
```

## Benchmark rendering

```bash
# the E2 sample (60s 1080p MP4, the standing engineering sample):
npm run whiteboard:e2-sample

# the W1 perceptual baseline (five fixed scenes × three aspects, QC +
# receipts + optional blind kit):
node --import tsx scripts/w1-whiteboard-benchmark.mts
node --import tsx scripts/w1-whiteboard-benchmark.mts --aspects 16:9
node --import tsx scripts/w1-whiteboard-benchmark.mts --no-repeat --no-blind
```

Receipts land in `validation/` (gitignored — binaries never ride the
repo); the committed baselines are the DELIBERATE frozen JSONs under
`docs/baselines/`. Record in every receipt: node/ffmpeg/playwright
versions, the commit hash, per-aspect wall time and decoded-frame count,
and the QC verdict.

## The full gate

```bash
npm run check   # typecheck + lint + the whole battery chain (CI runs this)
```
