# WB-03C — Automatic Artwork Registration: implementation-ready specification (Agent 2)

- **Date:** 2026-12-16 · **Status:** SPECIFICATION — not implemented; execution requires owner authorization (per the program's standing gate law).
- **Consumes:** `feat/whiteboard-wb03a-registered-ink` lineage @ `2d2db237` (`registered-ink.ts` typed surface, `wb-page.ts:239–242` compose branch, `assets.ts:1002–1011` loud throws), `skeleton-graph/` from the integration tree @ `6b11e2dc`, the trace stage at `trace.ts` (post F-1 repair), and the audit findings F-4 (certification benchmark-only, no producer) from `docs/quality/wb-independent-audit.md`.
- **Delivers:** the missing *producer* — turning an arbitrary uploaded raster/vector illustration into a certified, draw-ready registered-ink document with semantic strokes, guides, fills and shading — closing the largest "Illustration quality" gap in `wb-acceptance-matrix.md` (dimension 1: no fill/shading surface exists).

---

## 1. Problem statement (audit-pinned)

The WB-03A `registeredInk` contract is a *consumer* surface: `RegisteredInkAsset` documents (guides, masks, certification) must be authored by hand or by scripts (`registered-ink-certify.ts` is called only from `scripts/`; `whiteboardDrawingModeOf` has zero callers — audit F-4). Production therefore has exactly two asset behaviors today: library art (hand-authored) and legacy trace (buggy skeletonizer, F-1). Uploads cannot become registered ink, so:

1. Uploaded illustrations draw as opaque payloads or as legacy-traced fragments (the 58-stroke house problem);
2. Fill and shading never happens (acceptance dimension 1);
3. The typed refusal vocabulary exists but nothing can trip it from a real upload.

## 2. Design laws (non-negotiable, established by this repo)

1. **One applier, one clock, order ≠ timing** — WB-03C produces geometry and guides only; `timing.ts`/`beat-plan.ts` keep all timing authority; the capacity-aware scheduler consumes guides through the existing `AssetGeometry.guides` seam (`timing.ts:2352`).
2. **Byte-identity by default** — new pipeline rides an opt-in law (`WB-03C` in the resolved config, default OFF) exactly like the choreography flag; legacy uploads remain byte-identical (battery-pinned both sides).
3. **Typed refusal, never silent** — every failure class below is a typed `RegistrationRefusal` with a stable code, riding the existing refusal vocabulary conventions (`registered-ink.ts:154–181`); no catch-and-continue.
4. **Determinism** — hash-seeded randomness only (no Math.random anywhere), fixed precision, canonical serialization; the whole pipeline re-runs byte-identically (per-push blob law).
5. **No ML weights without an operator decision** — the default pipeline is classical CV (§3); a provider seam may exist behind the same typed contract, off by default (license matrix §4.4).

## 3. Pipeline architecture (six stages, all independent TypeScript)

```
upload raster/vector
  → S1 Normalize & binarize      (reuse grayscaleResize + otsuThreshold; ADD Bradley–Roth adaptive mode behind the typed threshold contract — trace.ts:57 already has "otsu" | number)
  → S2 Object segmentation       (NEW module)
  → S3 Centerline & graph        (reuse canonical thinning + skeleton-graph/ per object mask)
  → S4 Semantic stroke decomposition (NEW)
  → S5 Guide generation: fill + shading (NEW; seeded hachure)
  → S6 Certification & admission (wire certifyRegisteredInk into the load path; fix F-4's fake precision first)
```

### S2 — Object segmentation (`segment-objects.ts`, NEW)

- **Algorithm stack (own implementation, concepts per the license matrix):** (a) region forming over the binarized mask via seeded connected-components + merge on shared-boundary strength (watershed-class result without importing OpenCV — the repo's `countComponents`/`componentStats` at `trace.ts:263/325` are the primitives); (b) the stacked-region law from VTracer's design: regions carry a stacking order so overlapping objects keep depth (no holes-in-shapes generation).
- **Interface:**
```ts
export interface ObjectSegment { id: string; mask: Uint8Array; w: number; h: number;
  bbox: Rect; stackRank: number; inkRatio: number; confidence: number;
  boundaryPixels: number; }
export interface SegmentationResult { segments: ObjectSegment[]; unsegmented: Rect[];
  receipt: { threshold: number; thresholdMode: "otsu"|"adaptive"; regions: number;
    merged: number; ms: number; }; }
export function segmentObjects(mask: BinaryMask, opts: SegmentationOptions): SegmentationResult;
```
- **Failure handling:** `SEGMENTATION_INDECISIVE` (≥ 12 % ink in no segment), `SEGMENTATION_SINGLE_BLOB` (one region > 85 % — legal; receipt records the object will draw as one unit).

### S3 — Centerline & graph (extend, don't fork)

- Per-object mask → canonical thinning (ZS/GH via the **post-F-1** production route or `trace-experimental` selection law) → `extractFromMask` from `skeleton-graph/` (the 10-module junction-aware pipeline at the integration tree) — **the exact modules WB-02B delivered**, now applied per object instead of per upload.
- **Extension required:** `adapter.ts`'s `DrawingGuide` currently binds to whole-image coordinate space; add `coordinateSpace: "object" | "board"` with an exact affine lift to board space (`ObjectSegment.bbox` + stack rank → z-order). Zero unaccounted edges law carries over unchanged.

### S4 — Semantic stroke decomposition (`stroke-decompose.ts`, NEW)

- **Objective (Hertzmann SBR ordering law):** large shapes first, details last; closed loops as single strokes (the WB-02B ring-closure law); endpoints-first semantics preserved (T07).
- **Decomposition rules over the extracted graph:**
  1. **Outline loops:** every cycle in the object graph = one closed stroke (start at the loop's topmost-leftmost vertex — the repo's existing `orderStrokes` scan law, `trace.ts:931`);
  2. **Interior strokes:** remaining non-loop chains ordered by (length desc, y asc, x asc) with junction-preservation from WB-02B §10 (ambiguous junctions never force merges);
  3. **Isolated marks:** survive as single dots (the preserved law from `skeleton-graph/graph.ts` — components are never auto-deleted);
  4. **Grouping:** strokes within one object carry `groupId = segment.id` so choreography's authored-group law (`CompiledBlock.authored`) treats the object as one pen group without any new planner surface.
- **Interface:**
```ts
export interface SemanticStroke { guidePathData: string; role: "outline"|"interior"|"detail"|"mark";
  groupId: string; z: number; estimatedLengthUnits: number; }
export interface DecompositionResult { strokes: SemanticStroke[]; receipt: DecompositionReceipt; }
export function decomposeStrokes(object: ObjectSegment, graph: ExtractedGraph, opts): DecompositionResult;
```

### S5 — Fill & shading guides (`fill-guides.ts`, NEW)

- **Fill classification per closed outline:** even-odd point test against the object mask's interior (`RegisteredInkSourceMask` at `registered-ink.ts:73`) → `FILL_FLAT | FILL_HACHURE | FILL_NONE`.
- **Hachure law (independent seeded implementation; Rough.js concept, our own math):** parallel polylines at a law-defined angle (default 45°, per-object jitter ±3° hash-seeded by segment id), spacing derived from `min(bbox.w,bbox.h)/N` with N pinned by the region's ink density; clipping = segment-mask AND (the repo already rasterizes masks — no path-boolean dependency needed for the default case; Paper.js-style path offsetting is the recorded upgrade if a vector-clip upgrade is ever approved).
- **Draw semantics:** fills emit as `draw_path` events gated on the outline's completion (the existing fill-slot law, §8.4 of the choreography planner — reuse, no new machinery).
- **Shading:** second-pass hachure at ±30–45° off the fill angle, 0.5× spacing, only for `FILL_HACHURE` regions with `inkRatio > 0.5` — bounded by the per-scene stroke budget.

### S6 — Certification & admission (wire the existing certify module; fix F-4 first)

- **Precondition:** `registered-ink-certify.ts:397–398` must measure and report the real px deviation (stop `void registrationError;`) — one commit, battery-pinned (F-4 corrective).
- **Admission law:** `certifyRegisteredInk` moves from scripts into the load path: an uploaded asset claiming `WB_REGISTERED_INK` mode without a passing certification is **refused with the typed refusal** (coverage < 95 % → `GUIDE_COVERAGE_INSUFFICIENT` with the measured % and deviation in the message). Certificates ride the asset manifest and join `production-identity` hashing (the identity row at `registered-ink.ts:586–635` already exists — extend with `certificateSha256`).
- **Reconstruction-free editing:** the editor may re-run stages 2–5 on demand ("re-register artwork"), producing a new certificate; the old guide data stays in the revision log (workflow-store law).

## 4. Exact modules to extend / create

| Module | Action | Approx. size | Notes |
|---|---|---|---|
| `src/lib/ibismuh/whiteboard/registered-ink.ts` | extend (add `coordinateSpace`, `certificateSha256`) | +80 L | keeps version `WB_REGISTERED_INK_VERSION = 1` → bump to 2 with a migration note |
| `src/lib/ibismuh/whiteboard/registered-ink-certify.ts` | fix (F-4) + wire | −5/+30 L | real deviation; load-path call |
| `src/lib/ibismuh/whiteboard/segment-objects.ts` | NEW | ~450 L | S2 |
| `src/lib/ibismuh/whiteboard/stroke-decompose.ts` | NEW | ~380 L | S4 |
| `src/lib/ibismuh/whiteboard/fill-guides.ts` | NEW | ~330 L | S5 |
| `src/lib/ibismuh/whiteboard/trace.ts` | extend: `threshold: "adaptive"` mode (Bradley–Roth) | +60 L | typed, additive; default unchanged |
| `src/lib/ibismuh/whiteboard/production-config.ts` | extend: `registrationMode` law | +40 L | opt-in, admission-gated |
| `src/lib/ibismuh/whiteboard/upload.ts` | extend: the producer entry point | +120 L | runs S1–S6 on accepted uploads; returns certificate + guides |
| `scripts/wb03c-fixtures.mts`, `scripts/test-whiteboard-wb03c-registration.mts`, `scripts/wb03c-benchmark.mts` | NEW | ~900 L total | the battery + benchmark (mirrors the WB-02A/02B harness pattern) |

## 5. Implementation steps (dependency-ordered)

1. **F-4 fix** (real deviation measurement + certify battery) — no behavior change otherwise.
2. **S1 adaptive threshold** behind the typed contract + fixtures for the antialiased/scan classes (this is also the recorded binarization-class remedy candidate — coordinate with F-1's repair sequence).
3. **S2 segmentation** + fixtures (12 dev + 5 held-out: flat line art, shaded illustration, photo-derived sketch, posterized multi-object scene, tiny-feature sheet).
4. **S3 lift** (`coordinateSpace`) + per-object graph runs on the same fixtures.
5. **S4 decomposition** + the ordering battery.
6. **S5 fills** + the seeded-determinism battery (same seed ⇒ same bytes; different seed ⇒ different bytes).
7. **S6 admission wiring** + upload producer + `production-config` law.
8. **Rendered benchmark** through the native renderer: before/after registered-ink vs legacy-trace on the same uploads, equal durations, contact sheets + receipts (the WB-02 §16 protocol).

## 6. Regression tests (battery pins, named)

- **Byte-identity:** legacy path (registration OFF) emits byte-identical events/SVG for the frozen corpus (both benchmarks) — the WB-02A wrapper-default law pattern.
- **Determinism:** S2–S5 re-run byte-identical; per-run timing fields isolated (the WB-02A volatile-artifact law).
- **Refusal vocabulary:** ≥ 10 typed refusal pins (`GUIDE_COVERAGE_INSUFFICIENT` at 94.9 %, `SEGMENTATION_INDECISIVE`, invalid mask dims, non-finite coordinates — reusing `RegisteredInkValidation` codes).
- **Junction/topology invariants:** per-object zero unaccounted edges; isolated marks survive; rings close (WB-02B §14 law, now per segment).
- **Ordering:** outlines before interiors before details within an object; objects in stack order; fills gated on their outline's completion (fill-slot law pins).
- **Deterministic randomness:** seed sensitivity pins; cross-run byte-identity.
- **Performance walls:** per-stage median at 1024² (targets: S2 ≤ 120 ms dense, S3 ≤ 400 ms dense — the WB-02B measured budget), no quadratic all-pairs search anywhere (§17.5 law).
- **Capability honesty:** with the pipeline active, the capability row must carry the *certificate verdict* (extends F-3's corrective: flags are not verdicts).

## 7. Measurable acceptance criteria

| # | Criterion | Threshold |
|---|---|---|
| A1 | Stroke-count reduction on the 5-fixture held-out set vs legacy trace | ≥ 5× (the WB-02B 58→8 baseline) |
| A2 | Certified-arm coverage per object | 1.00 at every stage (Chebyshev-2 law) |
| A3 | Guide coverage of ink | ≥ 95 % measured (real px deviation reported) |
| A4 | Fill classification precision on held-out set | ≥ 90 % regions correctly FILL_FLAT/HACHURE/NONE vs human labels |
| A5 | Determinism | 2 independent runs byte-identical (SVG + certificate) |
| A6 | Rendered comparison | registered-ink variant beats legacy-trace on a human checklist (Appendix B) for ≥ 4/5 fixtures, with contact sheets committed |
| A7 | Refusal honesty | 0 silent fallbacks (the §6 battery passes; audit inventory row "Coverage uncertified at load" closes) |
| A8 | No production regression | full unit suite + all whiteboard batteries green; legacy path byte-identical |

## 8. Explicit non-goals

- No neural segmentation/weights (provider seam stays off; operator decision required — license matrix §4).
- No automatic *content* decisions (WB-07's director decides what to draw; WB-03C only certifies how a given artwork can be drawn).
- No changes to `timing.ts` scheduling semantics.
- No removal of the legacy trace path until F-1's repair sequence and this spec's A1–A8 all pass on the same head.
