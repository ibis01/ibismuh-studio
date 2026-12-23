# Reproduction — WB-03B-S

Baseline: WB-03B-R commit `a50e40233f153e4c36ca6624067a75ff5cac87ab`
(import: `git fetch wb03br-commit.bundle feat/whiteboard-wb03b-drawing-performance:wb03br-closure`).

## Environment

Node 24, the repo's devDependencies (`npm install`), Playwright Chromium
(`npx playwright install chromium`), ffmpeg + espeak-ng on PATH. All renders
run through the existing native Chromium + FFmpeg pipeline
(`renderWhiteboard`) — no new rendering subsystem.

## The schedule (the capacity contract, deterministic)

```bash
node --import tsx scripts/wb03bs-capacity-probe.mts
# → the house required clock (154,202 ms), the arm-B typed conflict
#   (261/319 over the ceiling), the arm-C feasible natural schedule.
```

Pure functions, no clock, no randomness: same inputs → the same schedule
byte-for-byte (pinned by the battery).

## The renders

```bash
node --import tsx scripts/wb03bs-benchmark.mts                 # the full clean run (renders + evidence)
node --import tsx scripts/wb03bs-benchmark.mts --arms=c,d      # per-arm renders (the finite memory budget)
node --import tsx scripts/wb03bs-benchmark.mts --evidence      # the receipt bundle over the rendered arms
```

Arms:
- **a** — the WB-03B-R directed production reconstructed from the recovered
  baseline (the house narration reuses the DELIVERED committed
  `docs/demos/wb03b-drawing-performance/narration.wav` bytes — the
  frozen-narration law; the MP4 must come out byte-identical,
  `fb959931…`).
- **b** — the capacity-aware house at the frozen 30 s clock (no extension →
  the typed conflict).
- **c** — the capacity-aware house at the CONVERGED natural clock
  (the walk: the packing probe → lastEnd + 2.8 s, feasibility re-verified
  at every step; landed at 154,202 ms / 3,701 frames).
- **d** — the four §7 fixtures at their converged natural clock
  (43,359 ms / 1,041 frames; the hold floors at 3,727 ms — REPORTED).

## The batteries

```bash
node --import tsx --test scripts/test-whiteboard-wb03bs-capacity.mts      # 25/0
node --import tsx --test scripts/test-whiteboard-wb03b-drawing-performance.mts  # 50/0
node --import tsx --test scripts/test-whiteboard-wb03a-registered-ink.mts       # 70/0
node --import tsx --test scripts/test-whiteboard-wb01-production-contract.mts   # 113/0
node --import tsx --test scripts/test-whiteboard-quality-profile.mts            # 55/0
node --import tsx --test scripts/test-unit.mts                                  # 1150/0
node --import tsx --test scripts/test-whiteboard-smoke-render.mts               # 7/0
node --import tsx --test scripts/test-p2b-choreography-integration.mts          # 24/0
npx tsc --noEmit -p tsconfig.json                                               # clean
```

## Integrity

```bash
cd docs/demos/wb03bs-capacity-scheduler && sha256sum -c SHA256SUMS.txt
```
