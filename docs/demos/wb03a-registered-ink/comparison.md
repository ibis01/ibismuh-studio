# WB-03A — Registered-Ink Representation and Progressive Reveal Engine: Comparison Report

Milestone branch: `feat/whiteboard-wb03a-registered-ink` · baseline `00b19bb6ffacf3cefb228073910458d1bd99bc9b` (WB-01 merged through PR #111)

## 1. What was built

An experimental **registered-ink** rendering capability inside the existing native
Whiteboard engine — not a competing engine. The separation the milestone mandates
is now explicit in the codebase:

| Layer | What it is | Where it lives |
| --- | --- | --- |
| What the viewer sees | the ORIGINAL artwork (`asset.svg`), never repainted — RGB and alpha preserved verbatim | embedded once per placement, revealed through masks |
| How the hand draws | ordered centerline **guide geometry** per semantic object (ink guides + scribble-fill sweeps) | `registeredInk.objects[].guides` (registered-ink.ts) |
| Which pixels show | the deterministic progressive **reveal**: the accumulated union of disks along the guide front, intersected with the object's authorized capsule | `<mask>` strokes driven by the ordinary dash machinery (wb-page.ts) |

The mathematical reveal model (spec §5) is realized literally: a guide stroked at
width `2·revealRadius` with round caps/joins **is** the disk-union
`R(t) = ⋃ P(s), r` for arc length `s ∈ [0, L(t)]` — the renderer's mask stroke and
the model are the same object, not two implementations to drift. Composition is
`V(x,y,t) = A · O · R`: the artwork view carries the object's authorized capsule
(a luminance mask, `maskPad`-wide strokes hugging the object's own ink and fill
sweeps) under the object's reveal mask.

## 2. The arms

Same artwork, same narration (text + WAV), same 30 s scene clock, same cameraless
fallback drift, same hand (marker, right, scale 1), same placement, 1920×1080 @ 24
fps, **exactly 720 frames** per arm (ffprobe-verified, `SHA256SUMS.txt` pins the artifacts):

| Arm | Representation | mp4 | frames |
| --- | --- | --- | --- |
| A | direct stroke — the existing representation (the sketch pass's own treatment of an uploaded illustration) | `variant-a/final.mp4` | 720 |
| B | registered ink, **shared** reveal domain — `V = A·R`, guides drive the reveal, object masks authored but not applied | `variant-b/final.mp4` | 720 |
| C | registered ink, **object-isolated** masks — `V = A·O_i·R_i` | `variant-c/final.mp4` | 720 |
| D | diagnostic — the guide map itself drawn as the ink (green), riding C's exact schedule | `variant-d/final.mp4` | 720 |

## 3. The headline findings

1. **The detailed illustration survives.** Variant C's final board is the authored
   illustration — washes, clapboard, shingle courses, glazing bars, brick courses,
   foliage — at full fidelity (see `variant-c/contact-sheet.png` vs
   `house-artwork.svg`). The wash regions are revealed by authored scribble-fill
   sweeps (the scribe fill convention), not by exposing the source.
2. **Progressive reveal is genuine.** Every guide's progress is a pure function of
   the frame clock (battery 18: shuffled-order evaluation is deep-equal to
   sequential); monotonicity is pinned across the whole scene (battery 3); the
   completion boundary shows no snap — the revealed-ink count grows by a stroke's
   worth across ±400 ms of a window boundary (battery 14).
3. **Object isolation is demonstrated, measured, and structurally guaranteed.**
   The §9 certification (`coverage-receipt.json`) measures, over real Chromium
   rasterization of the SAME stroked geometry the compose renders:
   - object-isolated (C) **shown cross-object reveal: 0 pixels** — every object's
     disks land only inside its own capsule;
   - shared (B) cross-object reach: **368 foreign-ink pixels** at the two DECLARED
     demo proximities (§8's "explicitly authored" cross-object reveal — a foliage
     cloud hugging the roof rake at 7.5 units, a bush hugging the wall base at
     7.5 units) — B genuinely bleeds neighbor ink while drawing; C clips it.
4. **The hand follows the reveal geometry.** The hand and the reveal share ONE
   evaluation (`AssetGeometry` over the guides — the drawable-unit law): the tip
   sits on the guide's arc-length front through any placement transform
   (battery 15/16), crossing and curved guides included (7/8).
5. **Coverage certifies.** Total original ink 87,838 px; reachable 100.00%;
   essential objects ≥ 99.99% (gate 99%); every object ≥ 99.96% (gate 95%);
   unreachable ink 2 px = 0.002% (gate 1%) — and the 2 px are REPORTED, never
   revealed.
6. **Preview ≡ export holds by construction and is verified.** The editor's
   `sceneRuntime` schedule is deep-equal to the render loop's beat schedule
   (`frame-parity.json`), the applied frames ride the ONE compose+applier pair,
   and the battery's rendered comparison measures max channel Δ 0.
7. **Legacy rendering is unchanged.** Battery 20: a legacy compose carries zero
   registered-ink artifacts, the legacy payload key set is exactly the pre-WB-03A
   shape, and the WB-01 battery (113/0), the smoke render, drawable-ir (21/0),
   compiled-stroke-ir (22/0) and whiteboard-proc all pass on this tree.

## 4. Reading the receipts

- `coverage-receipt.json` — per-object ink/reachability/cross-object/regions for
  both arms, plus the pinned thresholds. `sharedArmCrossObjectReach > 0` is the
  B-vs-C finding, not a defect; `objectArmShownCrossObjectReveal == 0` is the gate.
- `variant-*/receipt.json` — each render's production receipt (WB-01 contract:
  config, capability evidence, production identity, artifact sha256). The four
  productionHashes are distinct — four genuinely different renders.
- `frame-parity.json` — the preview≡export evidence rows.
- `SHA256SUMS.txt` — every delivered file (25), `sha256sum -c` clean.

## 5. Honest limitations

- Variant A carries the sketch pass's retrace/hatch derivations — that IS the
  existing representation's treatment; the comparison is faithful to the engine.
- The scene rides the cameraless fallback drift (frozen, identical for all arms).
- The narration is synthesized locally (espeak-ng); no ASR anchors — identical
  fallback for every arm.
- CI re-execution is not available in the render environment; the batteries are
  local runs: `test:whiteboard-wb03a-registered-ink` 70/0,
  `test:whiteboard-wb01-production-contract` 113/0.
- The demo proximities are authored (per §8) — isolation's visible contribution
  concentrates there; elsewhere the fixture's margin law keeps objects ≥ 13 units
  apart, where B and C agree.
