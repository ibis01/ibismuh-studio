# Stroke choreography — the Priority 2 design record (planner + scheduler adapter)

Status: implemented on `feat/choreography-planner` (based on `feat/compiled-stroke-ir` @ `525488e`).
ZERO production diff — `timing.ts` and every other production file are byte-identical to the base
revision; the whole feature is one new module + its batteries/docs. NOT enabled in production —
the default scheduling path is byte-identical; the new path exists for explicit opt-in callers and
passed its acceptance battery + the three-arm benchmark before this doc was committed. Production
activation is a separate, explicit approval.

## 1. The source-backed pipeline map (Phase 0, verified at `feat/compiled-stroke-ir` @ 525488e)

The M1 Compiled Stroke IR branch carried exactly two files: the compiler
(`src/lib/ibismuh/whiteboard/compiled-stroke-ir.ts`, 713 lines) and its battery
(`scripts/test-compiled-stroke-ir.mts`, 22 checks — green at baseline). NOTHING read the IR at
render time in M1 ("Zero production lines modified" — the M1 commit's own law). The audit doc the
IR header cites (`docs/whiteboard/m0-stroke-architecture-audit-2026-12-11.md`) is NOT committed on
the branch — a documentation gap, recorded here; the IR header itself summarizes the audit's demands.

The verified scheduling pipeline (one scheduler, one clock, one renderer):

```
WhiteboardAsset (svg, role, tags, penGroups, drawOrder pins, reversePaths, durWeight)
  → applyReversePaths (assets.ts:690 — direction flips d BEFORE extraction; the ONLY direction mechanism)
  → extractAsset (assets.ts:708 — document-order paths + texts + rejected surfacing, budgets)
  → buildGeometry (timing.ts:1938 — Map<pathId, PathSegment[]>, insertion order = document order)
  → beatSceneEvents (beat-plan.ts:990 — THE production entry, shared by renderer + preview:
       tracedSplitForScene → planBeats (narration windows) → compileBeats (per-beat items in
       geo.paths order; explicit scene.animations senior; S147 mark last; accent punchline))
       ↳ degenerate → scheduleScene BYTE-FOR-BYTE (the fallback-renders law)
  → scheduleScene (timing.ts:493 — the fill-law scheduler:
       collectSceneWork (placement order × geo.paths order; claims excluded; allowed-set; durWeights)
       → window (anchor envelope | lead-in/hold) → gap law (44ms contour / 130ms element, +90 sparse)
       → weights (length×scale×(−od 0.45|−h 0.55)×durW) → fill-law scale f (0.42..2.8)
       → floors (96ms abs, 200ms MIN_PATH) → boundTextLeadIn → events → remainder fade → sort by startMs)
  → AnimationEvent grammar (storyboard.ts:108): draw_path | write_text | reveal_color | move_object
       claim keys via eventClaimKey (timing.ts:380): "key::pathId", "key::text:<id>" — NO direction field
  → renderer/applier (wb-page.ts): managed-hidden compose, generation token, hand follows draw_path only
```

Prior sequencing intelligence: `reconstruction/sequencing.ts` (the upload lane) already implements
greedy nearest-endpoint with TOTAL tie-breaking (distance → start-before-end → docIndex), union-find
bbox grouping, §8.4 fill dependencies and evidence strings — but it compiles INTO asset fields
(drawOrder/penGroups) upstream of scheduling; it never speaks to timing.ts. The choreography planner
generalizes that discipline to the compiled-IR level at RUNTIME scheduling.

QC surface: the W3 `fill-after-outline` check (asset-validate.ts:337) judges the ASSET's document
order; the scene QC reads events. Any runtime reordering must keep fills after their containing
outlines — the IR's `dependsOn` (bbox-containment as data) is exactly that constraint, so the
planner treats it as HARD law.

Material-difference check: the repo matches the expected architecture exactly (Compiled Asset IR →
scheduler → renderer; document-order default; no direction in events). No stop condition fired.

## 2. What was added (Phases 1–5)

### 2.1 The planner — `src/lib/ibismuh/whiteboard/stroke-choreography.ts` (NEW)

Consumes `CompiledAssetGeometry` (plus the registered asset's authored surface when supplied —
role/tags drive the connector law, drawOrder the pin law). Produces a `StrokeChoreographyPlan`:
ordered operations, block completions, reversal candidates, diagnostics, canonical fingerprint.

The ordering laws, in descending authority (authored ALWAYS outranks inferred):

1. **Authored pins** — `asset.drawOrder` element pins become HARD stroke-level relative-order
   chains (all strokes of a pinned element precede the next pinned element's).
2. **Hard semantic laws** — a ready fill block slots IMMEDIATELY after its last dependency block
   completes (the §8.4 fill-after-outline law, now runtime — geometric preference cannot cut in);
   connector assets (role/tag "arrow") keep their authored stem→head chain; glyph-word and
   annotation blocks keep compiled order (letterforms scramble otherwise); a derived retrace (`-od`)
   never precedes its base.
3. **Deferral** — annotation/text blocks close the drawing (`deferAnnotations`, default on).
4. **Authored-respect** (`reorderMode`, default `"authored-respect"`) — library art without
   pins/penGroups rides its document order (the packs author thoughtful sequences; the planner
   verifies laws, it does not second-guess the artist); library art WITH penGroups keeps the
   authored block order and optimizes INSIDE blocks; non-library sources (traced / generated /
   reconstructed) plan across blocks too. `"full"` plans everything within the hard laws — the
   benchmark's research arm, never a production default.
5. **Geometry** — greedy nearest-endpoint with direction-aware entry costs inside the freedom the
   laws leave: normalized travel (÷ viewBox diagonal × placement scale) + normalized heading change
   (÷ π, with the reversed walk's headings NEGATED — motion against the compiled chord) + semantic
   class-transition penalties + a block-exit continuity penalty + a reading-order tie-weight. Total
   tie-breaking: cost → compiled order → stroke id. Deterministic, pure, configurable
   (`ChoreographyWeights`).

Direction is registration-level in this engine (`applyReversePaths` flips `d` before extraction;
the event grammar has no direction field), so the plan records direction honestly:
- `directionMode "effective"` (default): costs ride the compiled geometry as registered; flips the
  planner WOULD make are REPORTED as `reversalCandidates` (travel-only saving, the svgsort
  discipline — executable upstream through the existing law), never assumed.
- `directionMode "plan-reversals"`: the plan assumes its recommendations were applied upstream and
  costs the flipped geometry — the benchmark's apply→recompile→replan loop. Callers MUST apply
  before scheduling or the travel math lies.

Refusals are fail-closed and loud: a cyclic block graph refuses with ZERO operations and full
cycle diagnostics (the adapter then rides document order for that placement); missing dependency
ids are reported and do not block completion (ink is never dropped); a stuck hard-constraint graph
stops short with a warning rather than fabricating ink.

The plan carries NO timing: no `startMs`, no `durationMs` — the scheduler owns the clock (pinned
by battery §13).

### 2.2 The order surface — ZERO production diff

`timing.ts` is **byte-identical to the base revision** (verified by hash): the feature modifies NO
production line. The seam is the engine's OWN order law — `collectSceneWork` walks the work queue
in (placement order × geometry Map insertion order) — so the adapter's `choreographyGeometry`
rebuilds each planned asset's paths Map with its paths re-inserted in PLAN order and hands the
UNMODIFIED `scheduleScene` the reordered maps. The window, weights, fill-law scale, gaps, floors
and text lead-in are computed by `scheduleScene` exactly as always: the planner decides WHAT,
the scheduler still decides WHEN. The original geometry maps are never mutated (fresh Maps, the
same PathSegment[] references); an order that cannot cover its asset's map (incomplete plan,
unknown strokes) is refused and the original map rides — ink is never dropped, never corrupted.
The additive-absent law holds by construction: not using the adapter leaves every byte untouched.

### 2.3 The adapter (same module, thin by law)

- `choreographyWorkOrder({ scene, compiledByAsset, geometry?, assetsByAsset?, options? })` —
  builds the FULL claim-key order (the `eventClaimKey` grammar) for diagnostics and fallback
  naming: placement by placement (the scene's placement order is authored structure —
  choreography reorders WITHIN a placement, never across), each placement's strokes in plan
  order, texts closing the segment. Placements without a compiled IR (or with a refused plan)
  ride document order inside the same list and are NAMED in `fallbackKeys`.
- `choreographyGeometry(geometry, plans)` — the order surface above (plan order → Map insertion
  order; incomplete orders refused; original maps preserved).
- `choreographySceneEvents(...)` — calls the existing `scheduleScene` with the reordered geometry
  plus the caller's traced/durWeights passthrough. Preview/export parity is structural: one
  scheduler, one adapter, pure functions (pinned by battery §10/§11).

### 2.4 Production status

`beatSceneEvents`, `compileBeats`, the renderer and the applier are UNTOUCHED. The production
default remains document/beats order. The new path activates only when a caller invokes
`choreographySceneEvents` — none do today.

## 3. Acceptance evidence (battery: `scripts/test-stroke-choreography.mts`, 26 checks — green)

| gate | pin |
| --- | --- |
| Determinism | identical inputs → byte-identical canonical plan + fingerprint; identical events on re-schedule (§1) |
| Coverage | every stroke exactly once; workOrder covers every unclaimed key (§2, §12) |
| Semantic > geometric | a ready fill slots ahead of a NEARER decoy block; travel-heavy weights cannot flip the connector chain or the pins (§3, §4, §5) |
| Connector | arrow stem→head preserved under every mode/weight (§4) |
| Authored pins | pinned element draws at its pin position against geometry, confidence 1.0 (§5) |
| Authored-respect | lightbulb rides document order; penGroup'd library keeps block order, optimizes inside (§6) |
| Reversal | glyph/underline never flip; outline flips = travel-gated candidates (effective) or real ops (plan-reversals, configurable weights) (§7) |
| Deferral | annotation/glyph blocks close the drawing; recorded in diagnostics (§8) |
| Cycles/missing | cycle refuses (0 ops, diagnostics); missing deps reported, ink still complete (§9) |
| Scheduler authority | an identity order reproduces the plain schedule byte-for-byte; a reordered geometry keeps the fill law's span contract and coverage; an incomplete/unknown order never corrupts the map (§10) |
| Parity | same claim-key multiset; sorted by startMs; one function for both surfaces (§11) |
| No timing in plan | no operation carries startMs/durationMs (§13) |

Adjacent batteries re-run green after the change: `test:compiled-stroke-ir` 22/22 ·
`test:drawable-ir` 21/21 · `test:draw-timeline` ALL PASS · `test:preview-clock` PASS ·
`test:whiteboard-behaviours` 15/15 · `test:whiteboard-narrative` 41/41 · typecheck 0 · eslint
clean on every touched file · the FULL unit suite 1150/0 (which also PROVES the zero-production-
diff law: timing.ts rides its byte-identical base inside the 1150). (The M1 battery also gained
its missing npm script, `test:compiled-stroke-ir`.)

## 4. The three-arm benchmark (`scripts/wb-choreography-benchmark.mts` → `validation/wb-choreography/`)

A = document order · B-auto = authored-respect choreography · B-full = full geometric freedom
inside the hard laws · C = the human-authored sequence riding the authored-pin law.
Determinism PASS, coverage parity PASS, dependency violations ZERO across every arm of every
scenario. Headline travel (scene units; full table + frame-trace CSVs in the receipt):

| scenario | A | B-full | Δ | C (human) |
| --- | --- | --- | --- | --- |
| lightbulb-wb | 406.7 | 287.6 | −29% | ≡ A (library art) |
| home-house | 576.4 | 492.9 | −14% | ≡ A |
| char-explain | 511.4 | 465.2 (0 sharp turns, was 2) | −9% | ≡ A |
| arrow-zigzag | 25.3 | 25.3 (chain law) | ±0 | ≡ A |
| UNSORTED flow-chart (generated) | 981.6 | 826.7 | −16% | **751.6** |
| fill ordering | 289.9 | 289.9 (slot law; violations 0) | ±0 | — |
| educational flow scene | 2479.4 | 2307.3 | −7% | — |

The honest findings, stated plainly:

- For professionally-authored library art the document order IS the authored sequence — B-auto ≡ A
  and C ≡ A there. That is the authored-respect law WORKING, not a missing feature.
- The value shows on compiler-inferred structure: the deliberately unsorted flow-chart fixture
  drops 16% travel and the choreography still refuses to draw an arrow before its boxes.
- **The human-authored sequence still beats the greedy planner on the unsorted fixture (751.6 vs
  826.7)** — the greedy nearest-endpoint baseline leaves a measurable gap toward human intent.
  This is the evidence the prompt required before investigating bounded 2-opt or beam search; the
  follow-up is justified, bounded, and should target eligible stroke groups only.
- Pen-travel metrics are NOT visual-quality verdicts. No "professional quality" claim is made from
  algorithmic numbers; the human review checklist is the only surface allowed to judge feel, and
  frame renders were not produced in this environment (the committed CSVs are the exact scheduled
  frame inputs; the golden harness renders them when a Chromium toolchain is present).

## 5. Known limitations

1. The planner runs per placement; scene-level placement order is untouched (connectors follow
   their objects through authored placement order). Cross-placement choreography would fight the
   narration beat system and is deliberately out of scope.
2. `estimateSceneInkWindowMs` still estimates gaps from document order; a choreography scene with
   reordered work changes its true gap mix. Callers passing explicit durations (the only supported
   usage today) are unaffected; threading the order into the estimator is future work gated on
   production activation.
3. Reversal execution is upstream-only (registration law); the scheduler cannot flip a stroke at
   event time, and the plan does not pretend it can.
4. The greedy baseline is not globally optimal (by design — global optimization without semantic
   restrictions is explicitly forbidden); C's advantage on the unsorted fixture quantifies the gap.
5. The bench's `reversals` metric counts plan-reversal operations + effective-mode candidates;
   effective-mode candidates do not change the drawn geometry unless applied upstream.

## 6. Production activation recommendation

**Do not enable by default.** Recommended path when the owner is ready: (1) apply the
`reversalCandidates` for one generated/upload lane and re-run the battery + golden harness;
(2) wire `choreographySceneEvents` behind an explicit per-scene flag (a scene field, not an env
var) for generated assets only (`source.kind: "generated"`), keeping beats as the default;
(3) A/B the golden corpus with the human review checklist before any library-asset opt-in.
The old document-order path remains available unconditionally — it is the fallback law of the
adapter itself.
