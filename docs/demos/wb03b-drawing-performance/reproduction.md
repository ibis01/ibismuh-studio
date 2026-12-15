# WB-03B-R — Reproduction Instructions

## 0. Prerequisites

- Node 24, npm
- ffmpeg (7.x), a Playwright chromium build (`npx playwright install chromium` once)
- espeak-ng (narration synthesis)
- No provider keys, no network: every gate is local.

## 1. The tree

The milestone lives on branch `feat/whiteboard-wb03b-drawing-performance`,
cut from the WB-03A head `2d2db23765c238ae4666afb29872de968f206548` (which is
cut from remote main `00b19bb6ffacf3cefb228073910458d1bd99bc9b` — the WB-01
PR #111 merge), and closes the WB-03B acceptance gaps over the WB-03B
delivery commit `f50a0c4f4da3bfeba8bdba156a7d062666dfc318`. If the branch is
not on the remote, import it from the delivery bundle:

```bash
git fetch wb03br-commit.bundle feat/whiteboard-wb03b-drawing-performance:wb03br-closure
git checkout wb03br-closure
npm install
npx playwright install chromium
```

## 2. The gates, in the order the milestone runs them

```bash
# a. the WB-03B drawing-performance battery (50 pins, real Chromium)
npm run test:whiteboard-wb03b-drawing-performance   # 50 passed / 0 failed

# b. the regression law (the frozen baselines must hold on this tree)
npm run test:whiteboard-wb01-production-contract    # 113 passed / 0 failed
npm run test:whiteboard-wb03a-registered-ink        # 70 passed / 0 failed
npm run test:whiteboard-quality-profile             # 54 passed / 0 failed
npm run test:whiteboard-smoke-render                # 7 passed / 0 failed
npm run test:stroke-choreography                    # 26 passed / 0 failed

# c. typecheck + lint
npm run typecheck
npm run lint
```

## 3. The hand asset pipeline (deterministic, seeded)

```bash
python3 scripts/wb03br-hand-stage1.py    # candidate-2.png → keyed art + nib receipt
python3 scripts/wb03br-hand-stage2.py    # pose rotation + forearm extension → hand-raster.png
node --import tsx scripts/wb03br-tip-calibrate.mts   # the closed-loop nib calibration (converged)
```

(The committed `photo-hand-raster.ts` already carries the final bytes — the
pipeline receipts are in `docs/demos/wb03b-drawing-performance/hand-provenance.json`.)

## 4. The benchmark (the four arms + every receipt)

The render environment's chromium has a finite memory budget, so the four
720-frame renders run as separate processes (the narration wav is synthesized
ONCE and reused by every arm — espeak-ng is not byte-deterministic across
runs):

```bash
node --import tsx scripts/wb03b-benchmark.mts --arms=a,b
node --import tsx scripts/wb03b-benchmark.mts --arms=c,d
node --import tsx scripts/wb03b-benchmark.mts --arms=d   # (if a run is interrupted)
node --import tsx scripts/wb03b-benchmark.mts --evidence
```

Outputs land in `docs/demos/wb03b-drawing-performance/` exactly as committed.
The WP6 reliability demonstration (two sequential full renders, byte-identity
check):

```bash
node --import tsx scripts/wb03br-reliability.mts
```

## 5. Verify the delivery

```bash
sha256sum -c SHA256SUMS.txt
ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames,duration variant-d/final.mp4
# → nb_frames=720, duration=30.0
```

## 6. Known environment notes

- The narration is synthesized locally (espeak-ng) — ONE wav rides every arm.
- The occlusion gate (≤ 10% P95 on the original metric) is NOT met by the
  corrected art: the measured envelope is 12.7-12.8% with the comparative
  evidence and the policy-decision request in `comparison.md` (WP2).
- The §5 scheduling conflict (the certified ink mass vs the narration
  window) is REPORTED, not silently compressed:
  `scheduled-velocity-audit.json`.
