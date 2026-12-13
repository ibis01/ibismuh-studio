# Priority 2B — narration-aware choreography integration (the design record)

Status: design audited against `main` @ `a5954447` (the merged Priority 2 tree). This doc is the
M0 gate artifact: it records the verified pipeline, the contracts, the seam, the compatibility
risks and the exact files the integration touches — BEFORE the production path is modified.
The governing law: **the choreography planner decides WHAT draws next; the existing
narration-aware beat compiler and the fill-law scheduler still decide WHEN** — one timing
authority, one scheduler, one clock, zero second implementations.

> **Reconciliation note (added 2026-12-12, M1 evidence closure).** The
> implementation merged at `5659982` (PR #92, 2026-12-11T21:19:07Z) and the
> merge commit's CI run `48877945127` finished 9/9 green — WITHOUT the three
> P2B batteries. The workflow-file write had been refused for lack of the
> `workflow` scope (recorded honestly in PR #92's body), so the "CI steps"
> claims in §6's table row, §7's M4 row and §7's closing limitation line were
> true of `package.json` only — `ci.yml` never carried the steps at merge
> time. The registration closes on `chore/m1-evidence-closure`: the drift
> assertion `test:ci-registration` now enforces it, and the byte-frozen ci.yml
> change rides as `docs/baselines/m1-ci-registration-3of5.patch` pending a
> workflow-scoped credential. The rows and lines below are kept verbatim as
> the M0-time record; this note is the correction.

## 1. The verified pipeline (source-audited at a5954447)

```
WhiteboardAsset (svg, role, tags, penGroups, drawOrder, durWeight, reversePaths)
  → applyReversePaths (assets.ts:690 — direction flips d BEFORE extraction)
  → extractAsset (assets.ts:708 — document-order paths + texts + rejected surfacing)
  → loadLibrary (assets.ts:772 — built-ins + uploads, one merge law)
  → buildGeometry (timing.ts:1937 — Map<assetId, AssetGeometry>;
       AssetGeometry.paths = Map<pathId, PathSegment[]>, INSERTION ORDER = document order)
  → beatSceneEvents (beat-plan.ts:984 — THE production entry, shared by renderer + preview)
       tracedSplitForScene (timing.ts:671 — traced cap, FIRST-cap in map order)
       planBeats (beat-plan.ts:543 — sentence windows from narration/anchors;
            geometry use is ORDER-INSENSITIVE: hasUnclaimedWork tests key existence,
            beatActionOf counts paths.size)
       compileBeats (beat-plan.ts:704 — per beat, per placement, walks geo.paths IN MAP
            ORDER; S147/WB-P2-E sinkRank is a stable ASSET-level sort)
       ↳ degenerate plan → scheduleScene BYTE-FOR-BYTE (the fallback-renders law)
  → scheduleScene (timing.ts:493 — collectSceneWork walks placement order × map order;
       gap law keys on NEXT ITEM'S assetId — constant inside one placement;
       weights length×scale×derivedFactor×durW — order-independent)
  → AnimationEvent grammar (storyboard.ts:108) via eventClaimKey (timing.ts:380)
  → renderer/applier (wb-page.ts) — lookups by pathId, order-insensitive
```

Verified call sites of `beatSceneEvents` (production + preview, the one-source law):
- **export**: `render.ts:777` — geometry from the pre-flight `buildGeometry` over
  `lib.extracted` (render.ts:639); `assetTags`/`assetMeta` from `lib.assets` (703/712);
  anchors from `computeWhiteboardAnchors` (660).
- **preview**: `wb-canvas.tsx:209` inside `sceneRuntime()` (125) — the SAME
  `loadLibrary` → `buildGeometry` → `estimateSceneInkWindowMs` → `tracedSplitForScene`
  → `beatSceneEvents` chain, per scene change.

`stroke-choreography.ts` (Priority 2, 1028 lines) provides the planner
(`planStrokeChoreography`), the work-order builder (`choreographyWorkOrder`), the order
surface (`choreographyGeometry` — rebuilds each planned asset's paths Map in plan order,
fresh Maps, same PathSegment[] references) and `choreographySceneEvents` — which calls
`scheduleScene` DIRECTLY, bypassing `beatSceneEvents`. **No production file calls any of
these today** (the Priority 2 zero-diff law). That is exactly the 2B gap.

## 2. The contracts

| contract | shape | order-sensitivity |
| --- | --- | --- |
| Geometry | `Map<assetId, { paths: Map<pathId, PathSegment[]>, totalLen }>` | insertion order IS the draw order (collectSceneWork, compileBeats, tracedSplitForScene cap); everything else looks up by pathId |
| Choreography plan | `StrokeChoreographyPlan` — operations in order, sourcePathId addresses, diagnostics, fingerprint over the IR | binds to `CompiledAssetGeometry.fingerprint`; plan carries NO timing |
| Beat compiler input | `beatSceneEvents(scene, durationMs, geometry, assetTags?, anchors?, assetMeta?, laws?)` | geometry map order = the intra-beat item order; beat MEMBERSHIP is per placement (all unclaimed paths of the placement) — reordering never detaches a stroke from its beat |
| Explicit events | `scene.animations` senior via `claimedKeys` (the one grammar) | untouched by any reordering |
| Traced cap | first-cap of the map order per traced placement | CAP SET follows map order — see risk R1 |

## 3. The proposed shared preparation seam

One new pure function in `stroke-choreography.ts` (the module that already owns the
planner + adapter — no second module, no duplicated models):

```
prepareChoreographyGeometry({
  scene, geometry, extractedByAsset, assetsByAsset?, options?
}) → { geometry: prepared, report }
```

Responsibilities (exactly the six the brief demands):
1. receives the existing geometry + the library's extraction (the SAME `lib.extracted`
   `buildGeometry` consumed — no re-parsing, no second extraction);
2. compiles the IR per placed asset (`compileStrokeGeometry` — pure, fingerprinted) and
   plans (`planStrokeChoreography` — authored pins > hard laws > deferral >
   authored-respect > geometry);
3. validates: plan coverage complete, plan↔IR fingerprint match, every planned
   sourcePathId exists in the geometry map, subpath order representable (see R6);
4. applies the approved order through `choreographyGeometry` (the engine's OWN order
   surface — Map insertion order; fresh Maps, identical segment references);
5. returns scheduler-compatible geometry (the SAME shape `beatSceneEvents` already takes);
6. reports per-placement receipts (ordered vs fallback + reason codes), the work order,
   and warnings — surfaced in tests, the preview runtime info and the render manifest.

Both surfaces then feed the PREPARED geometry into the UNMODIFIED `beatSceneEvents`
(preview: `sceneRuntime`; export: the render loop). `beatSceneEvents`, `planBeats`,
`compileBeats`, `scheduleScene`, `timing.ts` — UNTOUCHED.

### Opt-in (Phase 6)

`WhiteboardScene.strokeChoreography?: boolean` — an additive scene field (the repo's own
activation recommendation: "a scene field, not an env var"; the validator parses booleans
only; absent ⇒ byte-identical legacy behavior — the additive law). No new configuration
system; no quality-profile change; the production default is OFF.

## 4. Compatibility risks (each with its mitigation)

- **R1 — traced cap follows the plan order.** `tracedSplitForScene` keeps the first cap
  paths of the MAP order. For an opted-in traced asset the progressive strokes become the
  plan's first strokes (the choreography's intent); the fade remainder is computed from the
  SAME prepared map both surfaces read, so preview ≡ export holds. Recorded as an honest
  behavior note, not silently changed.
- **R2 — the clock estimators.** The gap law keys on the NEXT item's assetId — constant
  inside one placement — and weights are length×scale×factors. A within-placement reorder
  changes NEITHER the gap multiset NOR the weight multiset, so `scheduleScene`'s total
  span, `estimateSceneInkWindowMs` and `estimateProjectFrames` are provably
  order-insensitive for this transformation. Pinned by a new battery check (estimator
  equality document-order vs prepared).
- **R3 — beat↔stroke semantic binding.** Beats collect ALL unclaimed paths of their
  placements (keyed by placement key), so reordering WITHIN a placement cannot detach a
  stroke from the narration beat that introduces it. The S147 mark / WB-P2-E accent
  sinkRank sorts at ASSET level AFTER collection (stable) — the punchline order survives.
  Placement order (the authored scene structure) is never touched — choreography reorders
  within a placement only.
- **R4 — explicit events.** `claimedKeys`/`eventClaimKey` are untouched; authored
  draw_path/write_text claims stay senior everywhere.
- **R5 — fingerprint staleness.** The IR is compiled fresh from the same extraction each
  run, so a plan's `sourceFingerprint` binds to the same run. The adapter keeps a defensive
  fingerprint + coverage + unknown-stroke guard (fail-closed → document order for that
  placement) so a future cached-plan path cannot ship a stale order.
- **R6 — subpath granularity (Option 1).** The scheduler surface is ELEMENT-granular: one
  `PathSegment[]` per source path (all subpaths of an element draw as ONE work item — the
  S67 single-subpath contract). A plan that reorders a multi-subpath element's subpaths is
  NOT representable at the scheduler surface; the adapter detects it and falls back to
  document order FOR THAT PLACEMENT with the `subpath-unrepresentable` receipt. Multi-subpath
  elements that keep their compiled subpath order ride the element-level plan honestly, and
  the receipt lists every multi-subpath element (`subpathLimited`) — visible, never silent.
- **R7 — shared asset geometry.** `geometry` is per-ASSET and global across scenes;
  preparation returns a per-scene map and never mutates the shared one (fresh Maps,
  same segment references — the Priority 2 immutability law).

## 5. The pen-group authority fix (M1, source-audited defect)

The planner's authored-art gate reads `compiled.source.kind === "library" && pins.length
=== 0` (stroke-choreography.ts:663) — authored structure INFERRED FROM SOURCE TYPE ALONE,
and the planner's input `Pick` does not even carry `penGroups`. The fix:
- `CompiledBlock` gains `authored?: boolean` — true ONLY for penGroup-derived element
  blocks (the IR is the authority on what was authored; fill/glyph/underline blocks are
  engine-derived and stay unmarked);
- the compile warns (`incomplete-group-metadata`) when a penGroup names element ids the
  extraction does not contain — the silent-decline channel, now loud;
- `ChoreographyPlanInput.asset` gains `"penGroups"`;
- the authored-art law becomes three-legged, exactly as the planner's own header
  documents: library WITHOUT authored groups + no pins → full document order (zero
  optimization); library WITH authored groups + no pins → authored BLOCK order, geometric
  optimization INSIDE each authored block; non-library sources → plan across blocks.
  Pins outrank everything; fills still slot immediately (the hard law).

## 6. Exact files requiring changes

| file | change |
| --- | --- |
| `src/lib/ibismuh/whiteboard/compiled-stroke-ir.ts` | `CompiledBlock.authored?`; penGroup block marking; `incomplete-group-metadata` warning; validator tolerance |
| `src/lib/ibismuh/whiteboard/stroke-choreography.ts` | `penGroups` in the plan input; the authored-group law; `prepareChoreographyGeometry` + receipts/fallback reasons |
| `src/lib/ibismuh/whiteboard/storyboard.ts` | `WhiteboardScene.strokeChoreography?: boolean` + validator parse/reconstruct |
| `src/lib/ibismuh/whiteboard/render.ts` | per-scene preparation before `beatSceneEvents`; prepared geometry feeds events/traced/camera/applier; receipt on the render result |
| `src/components/ibismuh/whiteboard/wb-canvas.tsx` | the SAME preparation in `sceneRuntime`; `sceneRuntime` exported for the parity battery |
| `scripts/test-p2b-choreography-integration.mts` | the integration battery (preparation, narration preservation, parity, determinism) |
| `package.json` | `test:p2b-integration` script registration (also registers the Priority 2 batteries that ran locally only). The `.github/workflows/ci.yml` half of this row DID NOT LAND at merge time — the workflow write was refused for lack of the `workflow` scope (PR #92's honest note, the reconciliation note above); it rides `chore/m1-evidence-closure` as the byte-frozen patch `docs/baselines/m1-ci-registration-3of5.patch` |

NOT changed: `timing.ts`, `beat-plan.ts`, `wb-page.ts`, the camera director, the editor
UI, every other lane. `choreographySceneEvents` (the direct-schedule adapter) stays for
its existing battery — production does not use it; the beat compiler is the only
production entry.

## 7. The implementation record (M1–M5, evidence-backed)

> **Re-landing record (2026-12-12, honesty note).** The first implementation of §3–§6
> was completed, battery-green (24/24) and benchmark-evidenced on 2026-12-11, but lived
> ONLY as uncommitted working-tree edits in the session's clone; the session boundary
> reset the tree and the edits were lost (the remote never carried them). The surviving
> artifacts were this design document, the 24-check battery script, the benchmark script
> and the rendered A/B evidence. The implementation was re-landed from THIS document plus
> the surviving battery — the battery is the behavior contract, so the re-landing is
> pinned by the same 24 checks, the same P2 26-check battery, the same 1150-check unit
> suite, and a fresh M5 benchmark run. Nothing about the design changed; the git history
> is younger than the evidence.

All of §3–§6 landed on `feat/p2b-choreography-integration`:

| gate | what landed | evidence |
| --- | --- | --- |
| M1 pen groups | `CompiledBlock.authored` (the IR's authority flag); the three-legged authored law (library W/O groups → doc order; library WITH groups → authored block order + inside optimization; non-library → across blocks); `incomplete-group-metadata` IR warning surfaced into plan diagnostics; `penGroups` in the planner's input | the P2B battery §A: alpha draws a2→a1 INSIDE the authored block, blocks contiguous, block order authored; the 26-check P2 battery still green |
| M1 subpaths | Option 1: `choreographyPlanUsable` refuses a plan that reorders a multi-subpath element's subpaths (`subpath-unrepresentable`); `subpathLimited` listed on every receipt; production uploads can never hit it (the W3 door law) — the gate is defense-in-depth for foreign documents | the P2B battery §A (foreign-document path); the receipt lists the limitation even when legal |
| M2 the seam | `prepareChoreographyGeometry` (compile → plan → gate → order → report), `choreographyPlanUsable` (fail-closed, per-reason), `compiledSourceKindOf` (tags → provenance); fallbacks named per placement (no-ir / unknown-stroke / stale-fingerprint / incomplete-plan / subpath-unrepresentable); the shared geometry never mutated | the P2B battery §A+§D (24 checks, all green); the 1150-check unit suite green |
| M3 the wiring | render.ts: per-scene preparation behind `scene.strokeChoreography === true`; the prepared map BINDS the scene's `geometry` name (the W2/W4/W6/W7 source pins' one-source statement stays literally true — the scheduler schedules through beatSceneEvents over THE scene's geometry, which when opted in IS the prepared map) and feeds events/traced/camera/compose/frames; receipts on `WhiteboardRenderResult.choreography`. wb-canvas.tsx: the SAME preparation in `sceneRuntime` (exported for the battery), the same binding. storyboard.ts: the opt-in field + strict validator. `timing.ts`/`beat-plan.ts` AND `scripts/test-unit.mts` untouched — the beat compiler is the only production entry, and HEAD's own source pins guard the new wiring unchanged | the full unit suite 1150/0 with test-unit.mts byte-identical to main; the strengthened seam pins live in the P2B battery |
| M4 parity + tests | `scripts/test-p2b-choreography-integration.mts` — 24 checks across §A–§F: preparation/fallbacks, narration preservation (flag-off byte-identity; flag-on same clock/work/coverage; explicit events senior; anchors envelope; Phase B placements; the S147 mark last), preview/export parity (the REAL `sceneRuntime` vs the render-side build: geometry orders + byte-identical events + identical `frameAt` states), determinism, estimator equivalence, the opt-in contract | 24 passed, 0 failed; registered as `test:p2b-integration` (+ the two P2 suites) in package.json — the CI steps did not land at merge time (workflow-scope refusal, PR #92; see the reconciliation note above) and ride `chore/m1-evidence-closure` as the byte-frozen patch |
| M5 the benchmark | `scripts/wb-p2b-render-benchmark.mts` — the REAL render lane (chromium capture + ffmpeg mux), the UNSORTED flow-chart fixture, arm A (flag off) vs arm B (flag on) | see below |

### The rendered A/B receipt (2026-12-11)

- arm A (document order): 194 frames, draw order `arrow-2 → box-3 → label → box-1 → arrow-1 → box-2` — an ARROW before its boxes.
- arm B (choreography): 194 frames, draw order `box-1 → box-2 → box-3 → arrow-2 → arrow-1 → label` — reading order, arrows BETWEEN the steps, the label last (the human-expected sequence).
- Equality: claim-key multiset IDENTICAL, first-start IDENTICAL, span-end IDENTICAL (8077 ms both), duration multiset IDENTICAL, frame count IDENTICAL — same clock, same ink, different (planned) order.
- The receipt-on-render-result caught a real wiring gap during the benchmark's own bring-up (a missing `uploadedAssets` made arm B fall back with `no-ir` and produce byte-identical video) — the honest-diagnostics law WORKING; fixed and re-evidenced.
- The algorithmic three-arm benchmark re-ran deterministically (unsorted fixture −16 % pen travel; the human pins still beat the greedy 751.6 vs 826.7 — the bounded 2-opt/beam follow-up remains justified and out of scope here).

### Honest limitations (unchanged from §4, now evidenced)

- The traced cap follows the prepared map's order for opted-in traced assets (R1 — recorded, consistent across both surfaces).
- Intermediate event starts MOVE when a reorder assigns strokes of different lengths to different positions — that IS choreography; the pinned invariants are the envelope (first start, span end), the duration multiset, and coverage. (The battery's original startMs-multiset pin held only by fixture symmetry and was replaced with the envelope pins — recorded, not hidden.)
- Library art rides authored order under authored-respect (B-auto ≡ A there — the law working, not a missing feature).
- The rendered benchmark requires a chromium toolchain and stays a local/runner command (`node --import tsx scripts/wb-p2b-render-benchmark.mts`), not a CI step.
