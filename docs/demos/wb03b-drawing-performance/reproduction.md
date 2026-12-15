# WB-03B — Reproduction Instructions

## 0. Prerequisites

- Node 24, npm
- ffmpeg (7.x), a Playwright chromium build (`npx playwright install chromium` once)
- espeak-ng (narration synthesis)
- No provider keys, no network: every gate is local.

## 1. The tree

The milestone lives on branch `feat/whiteboard-wb03b-drawing-performance`, cut
from the WB-03A head `2d2db23765c238ae4666afb29872de968f206548` (which is cut
from remote main `00b19bb6ffacf3cefb228073910458d1bd99bc9b` — the WB-01 PR
#111 merge). If the branch is not on the remote, import it from the delivery
bundle:

```bash
git fetch wb03b-commit.bundle feat/whiteboard-wb03b-drawing-performance:wb03b-drawing-performance
git checkout wb03b-drawing-performance
npm install
```

The WB-03A prerequisite is verified during baseline integration: the WB-03A
commits `60bc5557` + `2d2db237` were NOT integrated into remote main at
milestone start (checked `git merge-base --is-ancestor` against the fetched
`origin/main`), so the supplied WB-03A bundle was imported and reconciled —
its head sits exactly on the current main tip (a clean fast-forward
relationship, no divergence).

## 2. The gates, in the order the milestone runs them

```bash
# a. the WB-03B drawing-performance battery (50 pins, real Chromium)
npm run test:whiteboard-wb03b-drawing-performance   # 50 passed / 0 failed

# b. the regression law (the frozen baselines must hold on this tree)
npm run test:whiteboard-wb01-production-contract    # 113 passed / 0 failed
npm run test:whiteboard-wb03a-registered-ink        # 70 passed / 0 failed
npm run test:whiteboard-quality-profile             # 54 passed / 0 failed
npm run test:drawable-ir                            # 21/0
npm run test:compiled-stroke-ir                     # 22/0
npm run test:stroke-choreography                    # 26/0
npm run test:whiteboard-smoke-render                # 7/0

# c. typecheck + lint + the registration drift law
npm run typecheck
npm run lint
npm run test:ci-registration                        # PASSED (the WB-03B
                                                    # battery rides the
                                                    # check chain)
```

## 3. The benchmark (the four arms + every receipt)

The render environment's chromium has a finite memory budget, so the four
720-frame renders run as separate processes (the benchmark supports phased
execution; the narration wav is synthesized ONCE and reused by every arm —
espeak-ng is not byte-deterministic across runs):

```bash
node --import tsx scripts/wb03b-benchmark.mts --arms=a,b
node --import tsx scripts/wb03b-benchmark.mts --arms=c,d
node --import tsx scripts/wb03b-benchmark.mts --evidence
```

(A single full run — `node --import tsx scripts/wb03b-benchmark.mts` — is
equivalent when the host has the headroom.)

Outputs land in `docs/demos/wb03b-drawing-performance/` exactly as committed:

- `house-artwork.svg` — the unchanged WB-03A artwork (deterministic
  generator: `scripts/wb03a-house-fixture.mts`)
- `narration.wav` + the frozen narration text (inside `manifest.json`)
- `coverage-receipt.json` — the §9 certification (the render gate)
- `variant-{a,b,c,d}/final.mp4` — 1920×1080, 24 fps, exactly 720 frames each
- `variant-{a,b,c,d}/receipt.json`, `metrics.json`, `contact-sheet.png`
- `tip-error-report.json` — the §4 pen-tip registration evidence
- `velocity-traces.json` + `velocity-traces.svg` — the §5 law traces
- `occlusion-measurements.json` — the §7 footprint/occlusion evidence
- `frame-parity.json` — the preview ≡ export evidence
- `final-frame-comparison.json` + `final-frame-arm-{a,d}.png` — the §11
  hold evidence (zero hand pixels in D's final presentation)
- `baseline-identity.json` — arm A pixel-identity vs the WB-03A delivery
- `completion-behavior.md` — the §11 investigation receipt
- `comparison.md` — the before/after reading
- `manifest.json` + `SHA256SUMS.txt`

## 4. Verify the delivery

```bash
sha256sum -c SHA256SUMS.txt
ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames,duration variant-d/final.mp4
# → nb_frames=720, duration=30.0
```

## 5. Known environment notes

- The narration is synthesized locally (espeak-ng) — no TTS provider key
  exists in the render environment; ONE wav rides every arm.
- The battery + evidence runs are local; CI was not re-executed in this
  environment (recorded in `manifest.json.knownLimitations`).
- The §7 occlusion proposal (P95 ≤ 10%) is unmet at the calibrated
  photo-hand scale (measured envelope in `occlusion-measurements.json`).
