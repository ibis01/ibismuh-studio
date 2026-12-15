# WB-03A — Reproduction Instructions

## 0. Prerequisites

- Node 24, npm
- ffmpeg (7.x), a Playwright chromium build (`npx playwright install chromium` once)
- espeak-ng (narration synthesis)
- No provider keys, no network: every gate is local.

## 1. The tree

The milestone lives on branch `feat/whiteboard-wb03a-registered-ink`, cut from
`00b19bb6ffacf3cefb228073910458d1bd99bc9b` (remote main after WB-01's PR #111).
If the branch is not on the remote, import it from the delivery bundle:

```bash
git fetch wb03a-commit.bundle feat/whiteboard-wb03a-registered-ink:wb03a-registered-ink
git checkout wb03a-registered-ink
npm install
```

## 2. The gates, in the order the milestone runs them

```bash
# a. the representation + engine battery (20 spec tests + pins, real Chromium)
npm run test:whiteboard-wb03a-registered-ink     # 70 passed / 0 failed

# b. the legacy regression (the WB-01 contract must stay 113/0 on this tree)
npm run test:whiteboard-wb01-production-contract # 113 passed / 0 failed
npm run test:drawable-ir                          # 21/0
npm run test:compiled-stroke-ir                   # 22/0
npm run test:whiteboard-smoke-render              # 7/0

# c. typecheck + lint + the registration drift law
npm run typecheck
npm run lint
npm run test:ci-registration                      # PASSED (both WB batteries on the check chain)
```

## 3. The benchmark (the four arms + every receipt)

```bash
node --import tsx scripts/wb03a-benchmark.mts
# ~8 minutes wall (4 × 720-frame renders + the certification probe + parity evidence)
```

Outputs land in `docs/demos/wb03a-registered-ink/` exactly as committed:

- `house-artwork.svg` — the original source artwork (deterministic generator:
  `scripts/wb03a-house-fixture.mts` — pure arithmetic, no external image)
- `house-guides.svg` / `house-masks.svg` — the guide map and the capsule map
  over the artwork (static review aids)
- `coverage-receipt.json` — the §9 certification for both arms (the gate that
  must pass BEFORE any render launches)
- `variant-{a,b,c,d}/final.mp4` — 1920×1080, 24 fps, exactly 720 frames each
- `variant-{a,b,c,d}/receipt.json`, `metrics.json`, `contact-sheet.png`
- `frame-parity.json`, `manifest.json`, `SHA256SUMS.txt`

## 4. Verify the delivery

```bash
cd docs/demos/wb03a-registered-ink
sha256sum -c SHA256SUMS.txt                       # 25/25 OK
ffprobe -v error -select_streams v \
  -show_entries stream=width,height,r_frame_rate,nb_frames \
  variant-c/final.mp4                             # 1920×1080, 24/1, 720
```

## 5. The fixture's margin law (why zero leakage holds by construction)

`scripts/wb03a-house-fixture.mts` is self-verifying: before emitting anything it
measures EVERY cross-object geometry pair (artwork strokes AND fill sweeps,
segment-to-segment over 2-unit resampled chains) and REFUSES to emit unless

- distinct objects keep ≥ 13 units of centerline clearance, except
- the two DECLARED demo pairs hug inside [5, 8] (§8's "explicitly authored"
  cross-object reveal — the foliage cloud × roof rake, the bush × wall base).

With the capsule pad at 3 and the demo hugs at 7.5, foreign ink is reachable by
the shared arm (leaking — the comparison's substance) but never inside the
neighbor's capsule (the object arm shows zero). Changing any coordinate that
violates the law fails the generator, the battery, and the certification — the
same refusal surfaces at all three gates.

## 6. Where the capability lives (for reviewers)

- `src/lib/ibismuh/whiteboard/registered-ink.ts` — the representation, the
  fail-closed registration validator, the resource bounds, the identity row
- `src/lib/ibismuh/whiteboard/registered-ink-certify.ts` — the §9 coverage
  metrics + the Chromium probe (the same stroked geometry the compose renders)
- `src/lib/ibismuh/whiteboard/assets.ts` — the load-time registration gate +
  the drawable-unit law (guides replace artwork paths in the extracted set)
- `src/lib/ibismuh/whiteboard/wb-page.ts` — the compose branch (defs+use+capsule
  masks+nested reveal) and the applier's registered-ink guard
- `src/lib/ibismuh/whiteboard/production-identity.ts` + `render.ts` — the §13
  identity binding (source artwork hash + masks + guides + renderer version)
- `scripts/wb03a-house-fixture.mts` — the benchmark artwork, guides, masks,
  and the margin audit
- `scripts/wb03a-benchmark.mts` — the four arms and every receipt
- `scripts/test-whiteboard-wb03a-registered-ink.mts` — the 70-assertion battery

## 7. Ownership boundaries respected

No file under `src/lib/ibismuh/whiteboard/reconstruction/` was touched; the
canonical thinning, skeleton graph extraction and stroke refinement algorithms
are untouched; `compiled-stroke-ir.ts` and `stroke-choreography.ts` are
consumed read-only (the P2B opt-in path is unchanged). The milestone does not
merge into main and does not authorize production activation: registered ink
renders only for assets that explicitly carry the `registeredInk` document.
