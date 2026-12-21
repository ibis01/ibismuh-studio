# GFX-SPRINT-03 — Professional Art Direction, Composition and Motion Storytelling

Stacked development branch: `integration/gfx-professional-engine-s3`, cut from the
verified PR #130 head `8270aae982371aebde2f3a6bc30378dc725db54d`. Base of record:
`integration/gfx-professional-engine`. PRs #128/#129/#130 untouched — no merges,
no force-pushes.

## Delivery shape (read this first)

The full implementation rides the CHECKSUMMED PATCH FILE delivered to the owner
(`download/gfx-sprint-03/gfx-sprint-03-code.patch`, applied on top of this branch's
tip with `git am` — see "Apply" below). This branch carries the EVIDENCE TREE:
per-film receipts, QA reports, SHA256SUMS. The receipts-law note: media by hash,
never by bytes; the graphics-doc.json strict-write forms are regenerable
deterministically from the committed builders (`node --import tsx
scripts/gfx-sprint03-render.mts --film <id>` re-derives them and every hash).

Patch checksums (also in the owner's `patch-SHA256SUMS.txt`):

| artifact | sha256 |
|---|---|
| code patch (src/ + scripts/) | `20ff222072c33e4606374e17585096cc8b9db82eb8c055d1bfc779e42d15fa4b` |
| evidence patch (docs/) | `980b034f31f649cb8867d2a08fc6f794cb91b665c835d58a68504f5e77cbb4df` |
| combined | `d3d4db3af98684b0d43c8ddd7ea2b7b952f540ab37ad5b94f59ae85821941b77` |

## What was built (the patch's content)

**Engine deltas — additive only, byte-identical when the new fields are absent:**
- `IconPayload.fill`, `ShapePayload.gradient` (linear-gradient rect fill),
  `CalloutPayload.bubbleColor/textColor`, `BarPayload.valueDecimals/gridlines` —
  parser + strict-write + compose render + junk-drop validation.
- `GRAPHICS_ENCODE_DETERMINISM_FLAGS` (x264 `threads=1` + bitexact muxer/streams)
  on the scene + window encodes; the graphics final concat via an additive
  `bitexact` param on the shared audiomix assembly (whiteboard callers unchanged).
- The compositor-flush double-rAF gate + best-effort warm-up capture in BOTH
  capture lanes (the measured one-frame-stale-surface race fix); the new
  `flush` render gate.

**New authoring-side systems (PURE; the engine core never imports them):**
`art-direction.ts` (three total design contracts + WCAG contrast audit),
`illustrations.ts` (24 original layered vector assets with named anchors,
theme tokens, license manifests), `choreography.ts` (BeatTimeline, energyFlow,
anticipation/settle, camera law, matchArrival + ContinuityLedger),
`composition.ts` (per-aspect board policies, anchored connectors, measured
auto-correction), `data-model.ts` (one-dataset laws + frame-consistency
verifier + forbidden-viewer-term scanner), `typography.ts` (measured wrap/fit),
`visual-qa.ts` (sampled-frame geometry QA), `narration.ts` (phrase timing).

**WP-01h determinism (the Film C hash defect):** x264 THREAD COUNT is a
byte-level nondeterminism input (t-auto/-th1/-th4 → three byte streams, decoded
pixels bit-identical — the bistability was NEVER visual); the muxer's Lavf build
tag varies by host; `--disable-threaded-compositing` MEASURED TO BREAK
`page.screenshot` in this chromium build and stays OUT (documented in
render-kernel/chromium.ts). 13 battery pins hold the fixes. 14 new battery
checks total → battery 57/57; unit suite 1150/1150; typecheck + lint green.

**WP-11 benchmark films (all rendered through the production lane, each
byte-identical across TWO runs at the pinned tree):**

| film | surface | duration | sha256 (16) |
|---|---|---|---|
| film-a "How Solar Energy Powers Your Home" | 1920×1080 | 85.00s (2040f) | `30ae64890714033d` |
| film-b "Understanding Household Solar Energy" | 1920×1080 | 77.00s (1848f) | `7aedcca24a09bf6f` |
| film-c "How a Letter Reaches Your Door" | 1920×1080 | 87.00s (2088f) | `c36e46ab92e55846` |
| film-portrait (independent 9:16 composition) | 1080×1920 | 21.00s (504f) | `a4b7f63964c52cf4` |
| film-square (independent 1:1 composition) | 1080×1080 | 14.00s (336f) | `b32e0fbf338d1e6e` |
| film-rain "How Rain Forms" (unseen subject) | 1920×1080 | 22.00s (528f) | `af705ee8ba0d69c3` |

Every film passes the pre-render QA gate (assets valid, WCAG 0 fail, viewer
language 0 findings, geometry sweep 0 fails). No narration audio — no approved
voice provider in the sandbox; narration copy rides the docs (the honesty law).

## Apply (owner)

```
git checkout integration/gfx-professional-engine-s3
git am /path/to/gfx-sprint-03-code.patch   # or: git apply --index <file>
git am /path/to/gfx-sprint-03-evidence.patch
npm run typecheck && npm run lint && npm run test:gfx-production-quality
node --import tsx scripts/gfx03-qa.mts          # QA gate, all six docs
node --import tsx scripts/gfx-sprint03-render.mts --film a   # two-run determinism receipt
```

The patch series applies cleanly on this branch's tip (the tree this README
commits to). Media artifacts (6 MP4s + contact sheets + before/after sheets)
are delivered alongside the patch, checksummed in `SHA256SUMS.txt`.
