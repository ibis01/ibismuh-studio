# WB-SPRINT-01B-R6 — Reproduction

Every deliverable regenerates from the tree with no secrets and no network
(the whiteboard render sandbox aborts all routes by design).

## Prerequisites

```bash
npm ci                      # the postinstall bootstraps SQLite + Prisma
npx playwright install chromium
ffmpeg --version            # the distro ffmpeg is the source of truth
espeak-ng --version         # the synthetic-VO channel
```

## The hand raster regeneration (deterministic, sha-pinned)

The R6 photographic hand carries an authored garment sleeve in place of the
R5 defocused ribbon tube. The surgery reproduces from the repo alone:

```bash
python3 scripts/wb-r6-hand-sleeve-surgery.py            # reads the committed module, writes the R6 raster
node --import tsx scripts/wb-r6-regen-hand-raster-module.mjs   # swaps the module's data + provenance
```

Expected: `pngSha256 0f14fd72911ae7ce4774af02fdb66b666a44f615e8ea9ccb3f3ce4623434c6d7`,
canvas 2500×1166, nib untouched (`nibPx {x:53.49975, y:143.12971}` — the
calibration fields are byte-identical). Receipt: `hand-surgery.json`.

NOTE: run this BEFORE applying `hand-engine.patch` (the patch's
`photo-hand-raster.ts` hunks assume the R5 base) — or check out the R5
module state first. The engine patch itself does not touch the base64.

## The four productions

```bash
node --import tsx scripts/wb-r6-solar-benchmark.mts                    # → solar/   (79.3 s)
node --import tsx scripts/wb-r6-productions.mts --profile handwriting  # → handwriting/ (163.5 s)
node --import tsx scripts/wb-r6-productions.mts --profile water        # → water-cycle/ (38.0 s)
node --import tsx scripts/wb-r6-productions.mts --profile circuit      # → circuit/ (37.5 s)
```

Each run OWNS its output directory (clean start), synthesizes the narration
(espeak-ng, the recorded determinism caveat: audio bytes may diverge across
platforms — the video stream is deterministic, the pure frame plan), renders
through the ONE production pipeline (`renderWhiteboard`, Chromium + FFmpeg),
and writes the receipts. The solar benchmark additionally emits the
composition report, the 24 visual-gate verdicts, and `SHA256SUMS.txt`
(written LAST, self-excluded).

## The batteries

```bash
npm run test:whiteboard-wb03b-drawing-performance   # 50 pins — tip lockstep, phases, payloads
npm run test:whiteboard-wb04a-centerline-handwriting # 44 pins — the table (× ÷ ± ° included), layout, real renders
npm run test:whiteboard-visual-gates                 # the b014372-class battery
npm run test:whiteboard-r6-visual-quality            # 28 checks — Q1–Q5 + the R5 negative controls
node --import tsx scripts/check-ci-registration.mts  # the registration drift law
```

The R6 battery's negative controls REQUIRE the R5-defect constants: the
ribbon arm art (wrist 26 → crop 36 units, linear growth), the R5 small-subject
share (0.28), the detached-caption geometry, and the full-image reveal share
(0.6). They assert those shapes FAIL the new laws.

## The evidence set

```bash
node --import tsx scripts/wb-r6-assemble-evidence.mts
```

Produces `evidence/`: the before/after contact sheets (matched beats, R5 vs
R6), the hand close-up comparison frames, 8 full-resolution representative
frames, the mobile 540 px frames, the 720p re-encode, and the audio/AV
receipt.

## Checksums

`docs/demos/wb-r6/SHA256SUMS.txt` pins every file under `docs/demos/wb-r6`
(written LAST, self-excluded, `sha256sum -c` ready).

## The video determinism contract

The frame plan is PURE (`timing.ts`): the same project + the same asset
bytes render byte-identical video streams (the WB-03B battery pins payload
byte-stability). The narration WAVs ride espeak-ng — duration-identical,
byte-divergent on some platforms (the recorded honest limitation). The
MP4 container therefore carries the exact scheduled frames; the audio mix
normalizes to the delivery profile.
