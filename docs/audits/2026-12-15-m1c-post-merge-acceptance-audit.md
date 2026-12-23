# M1-C Post-Merge Acceptance Audit — 2026-12-15

**Branch:** `audit/m1c-acceptance-2026-12-15` (cut from `feat/m1-p1-stroke-refinement-2026-12-14` @ `5fa54bd2`). This audit targets the FEATURE BRANCH only; `main` is untouched and no merge is performed by this audit.

**Mandate:** complete the missing acceptance evidence for the merged M1-C skeletonization safeguard (PR #106, merged 2026-12-14T18:03:34Z by `ibis01` into the feature branch as merge commit `5fa54bd2` — NOT into `main`), per the handoff review that confirmed Findings 1–4 and the governance drift.

**Hard constraints honored:** `main` untouched; no branch merges performed; Zhang–Suen and Guo–Hall implementations untouched; calibration thresholds untouched; no test weakened (every original assert retained); all historical evidence preserved; no acceptance or production-readiness is claimed on the human's behalf.

Evidence classes used below follow the repo's law: `SOURCE_VERIFIED` (code/records read at a pinned blob), `TEST_VERIFIED` (executed in this audit's own environment), `RENDER_VERIFIED` (pixel-level artifacts inspected). `HUMAN_REVIEWED` is NOT claimed anywhere — it remains deliberately outstanding with the operator.

---

## 0. Verdict (honest classification)

| Item | Class | Result |
| --- | --- | --- |
| Battery at the merged head | TEST_VERIFIED | 35/35 local (Node v24.23.0, sharp 0.35.6) |
| Geometry-of-record reproduction | RENDER_VERIFIED | x-junction + thin-diagonal: path-for-path byte-identical (4/4 paths each, delta 0) |
| Regression gate strength | SOURCE_VERIFIED | Finding 2 CONFIRMED (span+count only); FIXED here by the four-arm law |
| Owner SVG fixture registration | SOURCE_VERIFIED | Finding 1 CONFIRMED — fixtures absent from the repo; Phase 1 BLOCKED |
| Safeguard runtime overhead | TEST_VERIFIED | ~319 ms ≈ 43% of the full trace at the 1024 working-size cap (Finding 4 MEASURED) |
| Held-out false re-thins | TEST_VERIFIED | 0 of 9 synthetic fixtures; bilevel Otsu degeneracy reproduced (pre-existing M1-D class) |
| Governance reconciliation | SOURCE_VERIFIED | PR #106 records corrected additively; HUMAN_REVIEWED preserved outstanding |

**Promotion recommendation: NO.** The evidence supports freezing the tracing subsystem on the feature branch until (a) the operator's three SVGs are registered as exact fixtures, (b) CI runs green including the strengthened pins, and (c) the operator's visual verdict (`HUMAN_REVIEWED`) lands. See §9.

---

## 1. Verified repository state (all SOURCE_VERIFIED from the GitHub API, 2026-12-15)

- PR #106: merged 2026-12-14T18:03:34Z by `ibis01`, merge commit `5fa54bd2`, base `feat/m1-p1-stroke-refinement-2026-12-14`, head `822b5a84`. Its description still says "NOT MERGED" — stale; corrected additively (§7).
- `main` HEAD = `aa67f2e` (PR #107 Dependabot merge, lucide-react). The M1-C safeguard is NOT on `main`.
- Feature branch is 11 commits ahead of / 7 commits behind `main`; common ancestor `19faa6fa`.
- CI run `49336931108` at the PR head: 8 jobs passed, Docker production smoke skipped by design.
- ALL branches (incl. `main` and the feature branch) report `protected: false` — branch protection is an outstanding owner-settings action.
- `skeleton-safeguard.ts` (8.3 KB, pure, exported `TRACE_SAFEGUARD_THRESHOLDS` fillCeiling 0.5 / supportFloor 0.5) and the wired `trace.ts` (48.6 KB) verified present at the merged head; battery blob `28c0295e` verified byte-exact.

## 2. Phase 1 — exact owner SVG fixtures: BLOCKED (nothing fabricated)

The three owner-supplied SVGs (1. four short strokes forming a small central junction; 2. symmetric four-arm X; 3. asymmetric four-arm X; plus the repeated small-junction duplicate control) are **not present anywhere in the repository**:
- the battery's fixtures are inline synthetic SVGs (`svgX` is literally two 140×14 rects rotated ±45° about (80,80); `svgThinDiagonal` two 2-px crossing lines; plus `svgT` and `svgDiagram`);
- the M1-C receipts (`x-repro-receipt.json`, `remediation-receipt.json`) record the same synthetic 160×160 raster (ink 3754, bbox 25–134);
- issues, investigations and benchmark trees contain no owner-supplied SVG.

**The audit does not invent the missing fixtures.** They must be re-supplied by the operator with exact coordinates, stroke widths, caps, joins and viewBox dimensions preserved.

## 3. Phase 2 — strengthened regression gate (commit `f438aeb`, this PR)

Finding 2 confirmed at the source: the merged X pin asserted `safeguardRethinned === 1`, a bounding-box span (≥85/≥100), and `strokes >= 3` — a two-armed survivor with a large box passes all three.

This PR adds `assertFourArmGeometry()` and applies it to BOTH M1-C geometry pins (X and thin-diagonal):
1. per-quadrant arm survival — each quadrant holds a point ≥ `0.35 × minDim` from the box center (measured margins: arms reach 61.6–64.0 px on the 160 px box; the pre-safeguard collapse's tips stay ≤ 11.7 px);
2. the four quadrant arms are FOUR DISTINCT strokes (never one crossing stroke, never two strokes covering four arms);
3. every arm stroke connects to the common junction (an endpoint within `0.12 × minDim` of the box center; measured junction sits ~2 px off);
4. every non-arm stroke stays junction-local (≤ `0.15 × minDim`) — no unintended branches. The thin-diagonal pin also gains the double-run determinism assert.

All thresholds are scale-free (relative to the trace's own viewBox). The 31 original pins and the other two M1-C pins are byte-unchanged; every original assert is retained. Local: battery **35/35**, eslint clean, `tsc --noEmit` clean.

## 4. Phase 3 — production-pipeline capture (`phaseA-production-pipeline-receipt.json`)

Per-stage capture on the battery's own synthetic fixtures: source SVG → rasterized mask → Zhang–Suen skeleton → safeguarded skeleton → Stroke IR summary → final SVG → receipt → runtime (median of 5). Decisive results:

- **Geometry-of-record reproduction: TRUE** — the local production trace reproduces the committed `x-junction-after.svg` and `thin-diagonal-after.svg` path-for-path (`geometryOfRecordPathGeometryEqual: true`, 4/4 paths each, coordinate delta 0; the committed GOR files are full SVG documents while the trace emits the fragment, so equality is asserted on path geometry).
- **The pipeline caps working size at 1024 px** (receipt `workingSize: 1024×1024` for a 2048² source) — this explains the earlier 2048² anomaly and bounds production safeguard cost (§6).
- t-junction: 3 strokes / junctions 4 with `safeguardRethinned: 0`; diagram: 16 strokes / 27 commands / junctions 378, `safeguardRethinned: 0` — both match the merged evidence's numbers exactly (the healthy-fixture byte-identity no-op holds on the production Otsu mask).
- Honest note: the manual skeleton forensics in the receipt use a fixed grayscale<128 mask (a local aid); production uses Otsu (`thresholdUsed` recorded per receipt), so the manual rethin/support numbers are approximations. The production receipt fields are the authoritative ones.

## 5. Phase 4 — held-out benchmark (`phaseC-heldout-receipt.json`)

Nine synthetic fixtures NOT used in threshold calibration: cursive loops, handwriting caps, math notation, multi-angle diagonals (15/30/60/75° at 2 px and 6 px), dense diagram, intersecting star, noisy antialiased, and a pure bilevel T.

- **Zero false re-thins** (`rethinned: 0` on all 8 traceable fixtures); Zhang–Suen support ≥ 0.84 everywhere; every trace deterministic.
- The pure bilevel T reproduces the **pre-existing Otsu-degeneracy TraceError** (0 strokes, classified blank) — the recorded M1-D class, unchanged by the safeguard, honestly recorded as an open pre-existing limitation.
- **Limits (stated honestly):** these are synthetic fixtures, not real handwriting scans or photos; and none of them reproduces the ±45° antialiased collapse class, so the held-out set demonstrates NO-HARM, not rescue generality. The rescue's generality beyond the calibrated 45° class remains UNPROVEN.

## 6. Runtime overhead (`phaseB-runtime-overhead-receipt.json` — Finding 4 measured)

| Source | Working size (production) | Safeguard (median of 5) | Full trace (median of 5) | Share |
| --- | --- | --- | --- | --- |
| X 160² | 160² | 1.59 ms | 11.2 ms | 14.2% |
| X 512² | 512² | 42.5 ms | 148.9 ms | 28.5% |
| X 1024² | 1024² | 319.3 ms | 742.6 ms | **43.0%** |
| X 2048² (raw mask) | capped to 1024² | 2492.7 ms* | 932.1 ms | 267.4%* |

\* the 2048 row measures the safeguard on the RAW 2048² mask (600 k ink px) and bounds — not equals — production cost: production downscales to the 1024 working-size cap before tracing, so the representative production cost is the x-1024 row (~319 ms ≈ 43% of that trace on the audit machine). The overhead is O(ink × 25) with a heavy constant (the Chebyshev-2 support scan); it is real, measured, and bounded by the working-size cap.

## 7. Governance reconciliation

- PR #106's description states "NOT MERGED. No merge will be performed by this program." — **stale**: the PR was merged into the feature branch on 2026-12-14T18:03:34Z. A reconciliation comment (2026-12-15) records the verified merge facts, preserves `HUMAN_REVIEWED` as deliberately outstanding, and lists the open findings. The original description is preserved as the pre-merge record of intent; nothing was rewritten.
- The feature branch is 7 commits behind `main` — reconcile before any promotion proposal (this audit performs NO merge).
- Branch protection is absent on every branch. Owner-settings action required: required PRs, required CI checks, ≥ 1 approval, conversation resolution, no force-push.

## 8. Defects & risks (open)

- **R1 (blocker):** owner's three SVGs not registered — acceptance cannot complete without them.
- **R2 (measured):** safeguard overhead ≈ 43% of trace time at the 1024 working-size cap on the audit machine; constant-heavy O(ink × 25) support scan. Candidate future optimization (per-component early exit), NOT attempted here (no production-code change is in this audit's mandate).
- **R3 (pre-existing):** bilevel Otsu degeneracy (M1-D) reproduced; unchanged by the safeguard.
- **R4 (calibration margin):** the four-arm law's reach threshold (0.35 × minDim = 56 px) has ≈ 10% margin above the measured arms (61.6–64.0 px) and ≈ 5× below the collapse (≤ 11.7 px). A rasterizer drift (sharp/libvips bump) could move the traced geometry; CI must stay green and margins re-measured on any such bump.
- **R5 (governance):** branch protection absent on all branches.

## 9. Recommendation and sequence

**Do NOT promote the tracing subsystem to `main`/production yet.** Sequence:
1. Operator re-supplies the three exact SVGs (Phase 1 unblock).
2. Register them as fixtures in a follow-up PR into the feature branch (battery pins per fixture, mirroring the four-arm law).
3. CI green including the strengthened pins on this branch.
4. Operator visual review on the committed evidence package → `HUMAN_REVIEWED` (the operator's act; not claimable by any program).
5. Reconcile the feature branch with latest `main`.
6. Only then decide production promotion; the register row for this audit should record TEST_VERIFIED + RENDER_VERIFIED with HUMAN_REVIEWED outstanding.

## Evidence map

- `f438aeb` — battery strengthening (four-arm law), 35/35 local.
- `docs/whiteboard/benchmarks/m1c-acceptance-2026-12-15/` — the three receipts (Phase A pipeline capture, Phase B runtime, Phase C held-out).
- Local audit artifacts (skeleton/mask PNGs, final SVGs) generated by the audit instrument at Node v24.23.0 / sharp 0.35.6; the instrument is reproducible from the receipts' parameters.
- PR #106 reconciliation comment (2026-12-15).
