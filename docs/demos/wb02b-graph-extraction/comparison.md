# WB-02B — junction-aware graph extraction: comparison and decision report

Agent B — Drawing Geometry · base `2b24700d` (PR #109, the WB-02A candidate
foundation) · branch `feat/whiteboard-wb02b-graph-extraction-rebased` ·
2026-12-15

## 1. The prerequisite, completed first (spec §2)

Every outstanding WB-02A acceptance item was completed and re-verified in
this session BEFORE any WB-02B code was written:

| Requirement | Result |
|---|---|
| Confirm current CI results | Actions run **49468126270** at PR #109 head `2b24700d`: **8 success + 1 by-design skip** (Docker smoke — its ci.yml condition is push-to-main ∨ dispatch ∨ label; the skip is recorded, never hidden). Verified via the checks API, not asserted. |
| Register the dedicated battery | `test:whiteboard-wb02a-thinning` is now registered in package.json, rides the local `npm run check` chain, and carries its `check-chain-local` exclusion row in `scripts/check-ci-registration.mts` (the exact follow-up WB-02A's videos/README.md recorded). `npm run test:ci-registration` — **PASSED** (131 registered, 0 unexplained, 0 dead steps). CI-widening remains an operator decision, recorded where it would be made. |
| Deliver actual A/B/C/D benchmark videos | All four WB-02A videos were re-rendered through the native renderer from the committed scripts, **cross-session byte-identical** to the WB-02A §12 pins — A `c9c8c8b7d2d6da9c…`, B `696a7afedbf3ccf9…`, C `0c422e6713042dd1…`, D `8c87a752142e1661…` (19.13/17.79/13.46/17.79 s, 1920×1080@24 h264). The digests are the standing record on PR #109; the WB-02B videos (§9 below) are a NEW frozen-equal-duration comparison. |
| Correct reproduction command ordering | The committed order (checkout → `npm ci` → `npx playwright install chromium` → benchmark → render → contact sheets → math gates) was executed verbatim and works from a clean clone — this session IS the proof (the sandbox was recycled mid-session and the environment was rebuilt from the committed scripts alone). |
| Preserve the canonical thinning oracle evidence | The pinned cv2 **5.1.0** oracle evidence (`oracle-manifest.json` + scripts) is preserved verbatim on this branch (it descends from `2b24700d`). |
| Math gates at the branch bytes | WB-02A battery **36/36** (incl. the hard **1,024/1,024** scalar-vs-LUT gate), production trace battery **31/31**, `tsc --noEmit` clean, eslint clean. |

The WB-02A verdict stands: **READY FOR INDEPENDENT REVIEW**. WB-02B therefore
builds ON TOP of it — this branch descends from `2b24700d`, and PR #109 is
left untouched.

## 2. Reconciliation (spec §3)

| Branch / PR | State | Disposition |
|---|---|---|
| `feat/whiteboard-wb02a-canonical-thinning` (#109) | OPEN, head `2b24700d`, mergeable_state clean (main moved ahead via #111; still clean) | **The canonical foundation** — reused, not re-implemented |
| `feat/m1-p1-stroke-refinement-2026-12-14` | M1 refinement merged to main earlier (PR #103 lineage) | `mergeStrokeFragments`/`smoothStrokeToQuads` reused through trace.ts exports |
| `fix/m1c-skeleton-safeguard-2026-12-14` (#106) | Merged into the M1 feature branch (branch-only vs main) | The safeguard is **vendored** as `scripts/wb02b-m1c-safeguard.reference.mts` for the §17 measurement ONLY — never wired as a policy |
| `audit/m1c-acceptance-2026-12-15` (#108) | OPEN | Its **four-arm geometry law** is ported into the WB-02B battery against the new pipeline; the audit PR itself is untouched |
| `feat/whiteboard-wb02b-graph-extraction` @ a3ae7df8 | An earlier false start (main-based, one file) | **SUPERSEDED** by `feat/whiteboard-wb02b-graph-extraction-rebased` (this branch, created FROM `2b24700d`); the operator may delete the stale branch |

No historical branch was merged wholesale; one production skeletonization
policy exists (WB-02A's canonical module).

## 3. The attribution experiment — verified BEFORE fixing (spec §4)

The six §13 stage receipts re-measure per-arm coverage at EVERY stage with
the FROZEN corpus tolerance law (Chebyshev 2 — the WB-02A fixture-manifest
law the battery enforces). Result on both benchmarks, both algorithms:
**every certified arm measures 1.00 at every stage A–F** (measured at every
stage — ledger-pinned; the per-stage rows regenerate via the battery).

The recorded WB-02A closure numbers (`wall-right@0.92`,
`resistor-drop@0.88`, `wire-left@0.93`, `ground-drop@0.91`) were produced by
that session's stage-analysis tool under a **stricter law than the frozen
corpus law** (point-to-segment EUCLIDEAN ≤ 2 instead of the corpus Chebyshev
≤ 2). Under the frozen law the same geometry covers every arm — the one
sample that differs (the house's bottom-right corner (51,54)) sits 2.24 px
EUCLIDEAN but 2.0 px CHEBYSHEV from its nearest extracted point. Both laws
are now reported side by side; nothing is hidden. The genuinely structural
defect the closure receipts also named — DP ε=1.2 endpoint trimming — is
eliminated at the design level by the §11 protected-anchor law (displacement
0.00, `stage-receipts/*-endpoints-before-after.json`).

## 4. What the junction-aware pipeline changes (the measured result)

All four §16 variants measured with the SAME frozen Chebyshev-2 arm law on
the same two benchmark illustrations (`variant-comparison.json`, committed):

| Fixture | Variant | Pipeline | Strokes | Closed | Worst arm | Mean arm | Endpoint disp. | Support |
|---|---|---|---|---|---|---|---|---|
| house | A | production (legacy + followCenterlines + DP) | 58 | 0 | 1.00 | 1.000 | 0 | 1.0 |
| house | B | canonical ZS + existing extraction | 48 | 0 | 1.00 | 1.000 | 0 | 1.0 |
| house | C | canonical ZS + junction-aware graph extraction | **11** | 1 | 1.00 | 1.000 | 0 | 1.0 |
| house | D | junction-aware + protected-anchor refinement | **8** | 2 | 1.00 | 1.000 | **0** | 1.0 |
| circuit | A | production | 56 | 0 | 1.00 | 1.000 | 0 | 1.0 |
| circuit | B | canonical + existing extraction | 57 | 0 | 1.00 | 1.000 | 0 | 1.0 |
| circuit | C | junction-aware | **12** | 0 | 1.00 | 1.000 | 0 | 1.0 |
| circuit | D | junction-aware + protected-anchor | **11** | 0 | 1.00 | 1.000 | **0** | 1.0 |

Reading:

1. **No structural arm is lost anywhere** — including the production
   baseline A (the §3 finding). WB-02B's §14 targets are met with margin:
   every certified arm ≥ 95% required, **100% measured**.
2. **Drawing continuity is the real gain**: the same geometry draws with
   **8 strokes instead of 58** (house) and **11 instead of 56** (circuit).
   The junction-aware traversal + continuation collapses the junction-
   fragmentation that the legacy pixel-walk produces (the house's 15 raw
   junction clusters contract to 8 regions; the circuit's 10 to 5), while
   the §10 gates keep X-junctions as two crossing strokes, T crossbars
   joined with stems separate, plus-junctions as two crossing strokes, and
   Y-junctions fully separate (ambiguity preserved, never forced).
3. **Zero unaccounted graph edges** on every fixture (dev + held-out, both
   algorithms) — the §9 accounting law holds corpus-wide.
4. Isolated punctuation dots survive as their own strokes (never deleted);
   rings close; the endpoint displacement of the refined geometry is
   exactly 0.

## 5. The implementation (spec §5–§12)

Ten new pure modules under `src/lib/ibismuh/whiteboard/skeleton-graph/`
(graph, junction, traversal, continuation, anchors, refine, receipts,
extract, adapter, index). Highlights and the honest deviations:

- **Diagonal suppression** (§7.2): a diagonal edge is suppressed exactly
  when an orthogonal bridge exists (either common corner foreground). A
  pure 1px staircase keeps its diagonals (the thin-linework class); a 2px
  band honestly becomes a ladder graph whose degree-3 remnant contracts
  into ONE junction region with the four row-end ports — documented in the
  battery, not hidden.
- **Junction contraction** (§8) preserves arms, boundary points, mask
  support and component identity; the representative is a member pixel
  (nearest-centroid, deterministic tie), never an off-ink centroid.
- **Traversal** (§9) never passes THROUGH a junction region — chains end at
  port boundary pixels; region-internal edges are owned by the region and
  RECORDED (not silently dropped); unvisited edges are reported (zero
  everywhere).
- **Continuation** (§10): tangents skip the 2px region-boundary wiggle and
  measure over a 6px arc-length window; continuity = dot(u,v) with a 0.5
  floor and a 0.2 ambiguity margin; every pair passes the §10 gates
  (connectivity, mask support of the junction hop, no lost arm, no new
  branch, no invalid merge). Ambiguous junctions keep separate branches.
- **Protected anchors** (§11): DP runs BETWEEN consecutive protected
  anchors; anchors survive EXACTLY; self-crossing segments re-simplify at
  ε/2 (the production 6-step ladder).
- **Guarded refinement** (§12): the merge is a per-pair re-derivation of
  the production merger's laws PLUS two new gates the battery motivated —
  the junction hop is bounded (≤3px Chebyshev; the battery caught the
  production cluster law drawing a 5px off-ink chord across a gap) and
  support is measured over SAMPLED SEGMENTS, not just vertices. The
  battery's adversarial T (crossbar halves 5px apart around a stem) is now
  rejected with a recorded reason instead of silently drawing new
  geometry.
- **Held-out discipline** (§15.7): six new fixtures (roof-junction,
  dense-illustration + four held-out variants) were annotated, then
  CORRECTED twice before freezing when the battery's self-consistency pin
  caught annotation errors (a dot merged into a frame line; roof samples
  on a 4px brush edge instead of the 3px centerline — the corrections are
  recorded in the fixture source). No threshold was tuned after held-out
  evaluation; the frozen 0.95 floor and Chebyshev-2 tolerance are reused
  verbatim from WB-02A.

## 6. Fixtures (spec §15)

38 dev + 15 held-out fixtures: the WB-02A corpus VERBATIM (36 + 11,
generator `wb02a-fixtures-1.0.0`) plus the §15 classes it lacked —
`roof-junction` (ridge corner + chimney X-on-incline), `dense-illustration`
(closed frame + hatch + zigzag + frame-overlapping ring + isolated dots),
and held-out jittered variants (`heldout-roof-junction`,
`heldout-dense-illustration`, `heldout-y-4px`, `heldout-closed-rect`). The
antialiased-diagonal class remains the binarized 2px double-staircase at
mask level (the collapse lives upstream in binarization — WB-02A
comparison.md §6); the pure-binary fixture extracts at 100%.

## 7. Tests (spec §14)

`scripts/test-whiteboard-wb02b-graph-extraction.mts` — **25/25 PASS**:
degree classification; deterministic edge identities; the suppression law
(incl. the honest 2px-band ladder + one-region contraction); suppression
never splits components (corpus-wide); junction consolidation (plus → 1
region/4 ports; the 12px-disk junction consolidates EVERY high-degree
pixel); **zero unaccounted edges on the whole corpus + held-out, both
algorithms** (chain edges + region-internal edges == graph edges, every
graph component covered by a chain); loop detection + isolated dots never
deleted; continuation behavior (X → two crossing strokes with the four-arm
law, T → crossbar only, plus → two crossing strokes, Y → three separate,
ring-with-branch → closed ring + separate branch); anchor classification +
exact survival; refinement guardrails (budget rejections recorded with
reasons; the merge endpoint-multiset law); the §4 attribution experiment on
both benchmarks at every stage; the corpus certified sweep (arms ≥ 95%
Chebyshev, cycleRank ≥ required holes, no lost components); double-run
byte-identical guides; variant D endpoint displacement; the M1-C inline
synthetic X + thin-diagonal regressions; the held-out sweep; the §18
adapter (WB_ID_RE-valid ids, one `<path>` per guide).

Registered: `test:whiteboard-wb02b-graph-extraction` in package.json + the
check chain + its exclusion row (`test:ci-registration` PASSED).

Regression walls stay green at the branch bytes: WB-02A battery 36/36,
production trace battery 31/31, `tsc --noEmit` clean.

## 8. Performance (spec §17)

Staged, 1 warmup + 7 runs, median/p95 — full data regenerates via
`node --import tsx scripts/wb02b-benchmark.mts` and rides the ledger-pinned
replay (`performance-results.json`) — THIS session's machine:

| Case | Thinning | Graph build | Contraction | Traversal | Contin.+assembly | Anchors+DP | Merge+smooth | **Total graph→F** |
|---|---|---|---|---|---|---|---|---|
| 256² sparse | 1.48 ms | 2.0 | 0.16 | 0.47 | 0.19 | 0.27 | 0.37 | ≈ 3.9 ms |
| 1024² sparse | 22.8 ms | 7.4 | 0.54 | 0.85 | 0.12 | 0.18 | 0.41 | ≈ 9.5 ms |
| 1024² dense | 19.2 ms | **228.3** | 16.5 | 93.2 | 4.7 | 8.3 | 10.5 | ≈ 361 ms |

- No quadratic all-pairs search anywhere: every stage is linear in the
  skeleton size (spec §17.5). The dense 45°-hatch mask is a deliberate
  stress case (~15% skeleton density at the production 1024 cap); real
  line art behaves like the sparse rows (≈10 ms end-to-end at 1024²).
- The dense graph-construction cost (228 ms median this run; 346 ms on an
  earlier run of the same code — run-to-run GC variance, both recorded) is
  the honest weak spot — object/Map allocation per vertex/edge. It is
  bounded, linear, and small against a multi-second video render; a CSR
  (typed-array) layout is the recorded optimization follow-up, NOT done
  here to keep the module reviewable.
- **The M1-C safeguard measured under equivalent conditions** (vendored
  reference copy, §17.4): 2.97 ms (1024² sparse) → 21.6 ms (1024² dense) —
  i.e. ≈ the cost of one thinning pass, consistent with its
  component-scan + conditional re-thin design. WB-02B's pipeline does not
  add the safeguard as a second policy; the measurement satisfies the §17.4
  requirement and confirms the canonical thinning + junction-aware route
  stays within the same performance envelope.

## 9. Rendered comparison (spec §16)

Four videos through the EXISTING native renderer (`render.ts` — real
Playwright Chromium + FFmpeg, web-1080p 1920×1080@24), both benchmark
illustrations per video, with the §16 frozen conditions: identical
narration, hand, placements and scene order, camera-free boards, and — the
delta from WB-02A — **explicit EQUAL durations frozen across all variants**
(12 s per scene, 24 s total; `durationMs` set per scene, overriding the
derived clock). The geometry gate parses every variant's paths back
against the `overlays/<fixture>-variant-<V>-extracted-paths.svg` the
benchmark writes (M/L/Q exact, including the D-variant quad controls) and
refuses to render on any mismatch:

| Variant | Pipeline | Duration | Frames | Bytes | SHA-256 (first 16) |
|---|---|---|---|---|---|
| A | production (legacy + followCenterlines + DP) | 24.00 s | 576 | 5,675,425 | `c4963025715f4690` |
| B | canonical ZS + existing extraction | 24.00 s | 576 | 5,659,060 | `51a5279eef032c3d` |
| C | junction-aware graph extraction | 24.00 s | 576 | 5,562,311 | `c7939402c7ab50d0` |
| D | junction-aware + protected-anchor refinement | 24.00 s | 576 | 5,570,331 | `a8f2b916ee231611` |

Contact sheets (per variant + combined), render receipts
(`render-summary.json`), digests, reproduction commands: `videos/README.md`
+ `artifacts-ledger.json`. MP4/PNG bytes ride the channel-limited replay
(the PR #104/#109 ledger precedent): digests pinned, regeneration from the
committed scripts verified by execution in this session.

## 10. Agent A integration contract (spec §18)

`DrawingGuide` carries: stable `sg-NNNN` path identity (double-run pinned),
pen-ordered geometry (+ optional quad controls), `comp-<id>` object
identity, the source coordinate system (raster px, w×h), the §11 protected
anchors, per-arm coverage evidence (`attachCoverageEvidence`), and
source-mask provenance (component pixel count; the node-side caller sets
the mask SHA-256 — the pure modules cannot import node:crypto).
`guidesToAssetFragment` emits the existing bare-path-fragment upload
convention (WB_ID_RE-valid ids, single-subpath), so the future
registered-ink renderer consumes guides with ZERO renderer changes. Agent
A's renderer and mask representation are untouched.

## 11. Remaining structural defects (honest)

1. **The antialiased-diagonal collapse class is UNCHANGED** — upstream in
   binarization (M1-C's finding, outside both WB-02A's and WB-02B's module
   scope). Preserved as a known defect; NOT concealed with graph repair.
2. **Graph construction allocation cost** on dense skeletons (228 ms median
   at 1024² dense this run; 346 ms on an earlier run — run-to-run GC
   variance) — linear and bounded, but the first optimization target (CSR
   layout) if extraction ever joins a hot path.
3. **Continuation threshold sensitivity**: the 0.5 floor / 0.2 margin were
   frozen from the corpus BEFORE held-out evaluation and never tuned; a
   pathological junction shape outside the corpus could still join or
   separate unexpectedly — the receipts record every decision with its
   continuity and reason, so review can audit any single choice.
4. **The reference research's merge/smoothing stages** (whiteboard-video-
   engine) remain deliberately NOT adopted: they cannot establish the
   strict topology/source-support guarantees (spec §5); the §12 guardrails
   implemented here are the substitute.

## 12. Decision report (spec §20)

- Branch: `feat/whiteboard-wb02b-graph-extraction-rebased` @ the WB-02B
  head (created FROM PR #109 head `2b24700d`; the earlier main-based
  `feat/whiteboard-wb02b-graph-extraction` @ a3ae7df8 is superseded — one
  file — and may be deleted by the operator).
- Tests executed: WB-02B battery 25/25; WB-02A battery 36/36 (incl.
  1,024/1,024); production trace battery 31/31; `test:ci-registration`
  PASSED (131 registered, 0 unexplained); `tsc --noEmit` clean; eslint
  clean.
- CI status: PR #109 head run 49468126270 — 8 success + 1 by-design skip;
  the WB-02B branch's own CI run is the standing gate on the new PR (the
  repo's established pattern: local receipts are reported as local, never
  passed off as remote CI).
- Rendered evidence: four §16 videos (frozen equal durations), geometry-
  gated against the benchmark's overlays; contact sheets + digests; the
  full artifacts ledger.
- Stop condition honored: no WB-02C, no adaptive reveal radius, no
  registered-ink rendering, no hand redesign, no AI Director work. No
  production activation, no main merge — the PR is review input, not a
  release approval.

**Outcome: GO for independent review of WB-02B** — all §14 acceptance
targets measured and met on the corpus and held-out set (zero unaccounted
edges, 100% certified-arm coverage at every stage, zero lost
components/cycles, zero unintended merges, protected endpoints exact,
deterministic output, no M1-C fixture regression), with the rendered §16
comparison delivered through the native renderer. The two recorded
non-blocking weaknesses (§11) are optimization/research follow-ups, not
acceptance failures.
