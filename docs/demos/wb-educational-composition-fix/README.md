# WB-INTEGRATION-02 — the composition-defect determination and the corrected educational benchmark

**Branch:** `bench/wb-educational-composition-2026-12-16` (cut from `integration/wb-unified-2026-12-15` @ `6b11e2dc`, tree `d2558f5b…`, byte-verified)
**Date:** 2026-12-16 · **No engine file is touched by this branch** — the engine stays byte-identical to the verified integration tree.

---

## 1. The WB-03 stop condition (Phase 2 — recorded, not worked around)

The mission's Phase 2 requires importing the supplied WB-03 bundles with the commit lineage
`2d2db237` (WB-03A) → `f50a0c4f` (WB-03B) → `a50e4023` (WB-03B-R), and states: *if the bundles
are unavailable, stop and report the missing artifacts; do not reconstruct the implementation
from descriptions alone.*

**The bundles are unavailable.** Every reachable surface was re-probed on 2026-12-16:

| # | Surface | Probe | Result |
|---|---|---|---|
| 1 | GitHub commit API | `GET /commits/2d2db237`, `f50a0c4f`, `a50e4023` | `No commit found for SHA` ×3 |
| 2 | All remote refs | `git ls-remote origin` (full: heads + tags + all 116 PR refs) | no WB-03 SHA, no WB-03-named ref |
| 3 | Pull requests | newest PR = #116 (the WB-INTEGRATION-01 candidate) | no WB-03 delivery PR |
| 4 | Issues | only #113 (the regression repair order) and #47 (toolchain) | no bundle delivery issue |
| 5 | Releases | only `wb-forensic-20261208` (MP4 + frames zip) | no bundle assets |
| 6 | Owner's other repositories | 15 repos under `ibis01` | none WB-03-related |
| 7 | Local object store | the complete 1,406-commit clone (full-history bundle-fed) | `cat-file` ×3 = not objects |
| 8 | Existing Git bundles | `wb02b-graph-extraction-full.bundle` + delta, heads `d07db373` | no WB-03 objects |
| 9 | Session uploads | 2 text uploads (WB-02A spec + an old transcript), zero `wb-03` mentions | no bundles |
| 10 | Sandbox filesystem | `find` for `*wb03*` / `*wb-03*` / `*.bundle` | nothing beyond the two WB-02B bundles |

**Consequence (per the mission's own boundary):** Phases 3 (WB-03 integration), 5A and 5B (the
WB-03B-R architectural-house benchmark renders) are **BLOCKED — not skipped, not faked**. The
9 WB-03 capabilities (junction-aware graph extraction, registered-ink fidelity, object-isolated
progressive reveals, calibrated raster hand, natural motion profiles, hand exit behavior,
browser recycling, production admission contracts, legacy compatibility) are NOT present in
this branch beyond what the WB-01/02 baseline already carries (WB-02B's junction-aware
extraction, the WB-01 admission contract). Nothing was reconstructed from descriptions.

## 2. Phase 4 — the composition-defect determination

**Symptom:** the WB-INTEGRATION-01 educational integration video shows the five library assets
(open-book, lightbulb, gear, arrow-growth, graduation-cap) rendered as one overlapping,
unreadable pile in the left ~two-thirds of the board, while the board's right/bottom regions
stay empty.

**Determination: the defect originates in the BENCHMARK SCRIPT, not in the production engine.**

The trace (one source of truth per seam):

1. The defective driver `scripts/wb-integration-render-evidence.mts` authored five placements
   at `scale: 5` around five intended centers — but every one of the five library assets is a
   **200×200 viewBox** (`assets.ts`), so each placed asset occupies **1000×1000 board px**
   (52% of the board width, 93% of its height).
2. Five such boxes = 5.00 Mpx² of intended ink area on a 2.07 Mpx² board — **241%
   oversubscription**. No arrangement of those boxes on the board can avoid overlap; the
   layout was arithmetically impossible before the engine ever ran.
3. The script's `Math.max(20, Math.min(width - 20 - w*scale, intended))` clamp **silently
   moved** every box that exceeded the safe area instead of failing: the computed clamp table
   (`phase4-defect-replay.json`) packs all five 1000×1000 boxes into the band
   x ∈ [20, 1900], y ∈ [20, 1060].
4. The engine's compose seam — `wb-page.ts` `composeScene`, line 129:
   `translate(placement.x, placement.y) rotate(rotateDeg) scale(placement.scale)` — honored
   those placements exactly. The rendered frames match the computed boxes asset by asset
   (the arrow-growth intended at center-x 1560 and clamped to x=900 lands exactly where the
   clamp table predicts). The camera keys array was empty (static full-board framing), so no
   camera transform is involved. No coordinate-transform, bounding-box, camera-framing or
   layout-planner defect exists on this path.

Verdict against the six candidate causes:

| Candidate | Verdict |
|---|---|
| Benchmark fixture placement | **ROOT CAUSE** — impossible sizing (241%) + a silent clamp that packed the band |
| Coordinate-transform defect | Ruled out — compose honors `translate/rotate/scale` in board space exactly |
| Asset bounding-box defect | Ruled out — all five viewBoxes are correct 200×200 values |
| Missing collision detection | Not the cause here (placement is authored, not auto-planned); an engine-side fail-fast guard for authored overlapping placements is recorded as a follow-up suggestion, NOT implemented |
| Camera framing error | Ruled out — empty camera keys, static full-board scene |
| Layout-planner deficiency | Not on this path — the authored-placement contract bypasses planners by design (WB-01 admission contract) |

## 3. The corrected benchmark (the antidote)

`scripts/wb-educational-benchmark-v2.mts` (this branch):

- **Fail-fast layout guard:** computes every box, asserts pairwise separation ≥ 24 px and the
  20 px safe area, dies with the offending-pair table otherwise. The silent-clamp failure mode
  is structurally impossible now.
- **Render C — `educational-illustration-v2`:** the same five assets in the same semantic
  order at scale 2 (400×400 boxes), a verified 3+2 grid with 140 px gutters, plus a journey
  connector pass (4 gutter arrows + the gear→arrow elbow through the row gutter) drawn last —
  distinct visual regions, readable spacing, meaningful relationships.
- **Render D — `educational-diagram`:** a labeled three-node flow (open-book **READ** → gear
  **PRACTICE** → graduation-cap **MASTER**) whose connectors are drawn BETWEEN the nodes in
  dependency order — every draw step matches the narration beat that explains it
  (sequential explanation), with handwriting-mode labels through the engine's glyph table.

Rendered on the verified tree through the ONE production pipeline
(`render.ts` — Playwright Chromium + FFmpeg, `productionIntent: "professional"`,
`whiteboard-premium-v1`, per-scene `strokeChoreography`):

| Video | Duration | Frames | Size | SHA-256 (first 16) |
|---|---|---|---|---|
| `educational-illustration-v2` | 16.00 s | 384 | 6,156 KB | `0396ece0e4076cac` |
| `educational-diagram` | 12.00 s | 288 | 4,170 KB | `a8d711551e02db43` |

The MP4s themselves are NOT committed here (the API transport has a documented large-binary
drift history in this repo); they are delivered alongside the session evidence with the
sha256 receipts above. The full per-render production + choreography receipts (`summary.json`)
ride the session evidence folder the same way; this folder carries the determination (this
README), the defect replay (`phase4-defect-replay.json`) and the regression battery log
(`regression-batteries.txt`).

## 4. Regression + CI receipts

- `test:whiteboard-wb01-production-contract` **113/113**, `test:whiteboard-wb02a-thinning`
  **36/36**, `test:whiteboard-wb02b-graph-extraction` **25/25**, `test:typography-scale`
  **PASS (722 files)**, `test:ci-registration` **PASSED (0 unexplained)** — full logs in
  `regression-batteries.txt`.
- Remote CI (unchanged heads, confirmed 2026-12-16): PR #114 run `49600995190` — 8/8 relevant
  jobs success; PR #116 run `49610922665` — 8/8 relevant jobs success **including E2E
  (completed 2026-12-15T18:22:04Z)**; Docker smoke skipped by design on both.

## 5. What this branch deliberately does NOT do

- No engine redesign — the composition engine is byte-identical to `6b11e2dc`; the defect was
  not the engine's.
- No WB-03 reconstruction, no WB-03C start, no parity claims against VideoScribe/Doodly.
- No merge into main — merge authorization stays with the owner (PR #114 → #116 remain the
  owner's merge-order decision).
