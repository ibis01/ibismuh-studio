# WB Professional Production Roadmap — WB-03C…WB-07 implementation-ready specifications (Agent 2)

- **Date:** 2026-12-16 · **Status:** SPECIFICATION — nothing here is implemented without owner authorization (Agent 1 implements approved corrections; Agent 2 independently verifies).
- **Companions:** audit (`docs/quality/wb-independent-audit.md` — findings F-1…F-10), acceptance matrix, license matrix, WB-03C spec (its own document).
- **Execution order rationale (per the mandate's priority list):** first the *production blockers* (F-1, F-2 — assembly + gate-honesty of already-implemented work), then *verified-deficiency research* (license matrix), then the next milestone's specs. WB-04 depends on F-1 + WB-03C-S1 (adaptive threshold); WB-05 is independent of both; WB-06 gates on all prior; WB-07 consumes every prior surface.

---

## Track 0 — Prerequisite assembly (blocking everything below; Agent 1 implements, Agent 2 verifies)

| Order | Item | What | Acceptance |
|---|---|---|---|
| 0.1 | Merge PR #114 (main's two one-line repairs) | unblocks every merge-ref | `test:typography-scale` + `test:ci-registration` green on main |
| 0.2 | F-1 sequence: canonical trace wiring + M1-C safeguard | the corrected production skeletonizer | 0/256 ZS divergence probe; 31/31 trace battery byte-identical; four-arm pins |
| 0.3 | F-2 sequence: PR #104 merge → gate-interpretation decision commit → scale flip → QC promotion | the hand occlusion gate | 75/75 law battery; rendered re-measure < 22 % both readings; Appendix B record |
| 0.4 | WB-INTEGRATION-01 owner decision on PR #116 (merge, hold, or re-cut with 0.2/0.3 folded in) | the integration surface | owner-authorized merge only; no agent merge |
| 0.5 | WB-03 assembly: rebase WB-03A/03B onto the 0.4 surface with F-3/F-4/F-6 fixes | one coherent engine tree | feasibility-report-in-receipt battery; premium-tilt rendered receipt; storyboard wall pin |

## WB-04 — Handwriting and technical diagrams (after 0.2 + WB-03C S1)

**Objective:** acceptance dimensions 6 (2.5→4.0+) and part of 2; closes audit F-class "outline-fill text, ASCII-only, no equations".

### WB-04a — Genuine centerline handwriting (Hershey)
- **Modules:** `src/lib/ibismuh/whiteboard/glyphs.ts` (extend the table loader with a second, centerline table family), NEW `hershey.ts` (independent parser of the public-domain Hershey format: `paulbourke.net/dataformats/hershey` snapshot, SHA registered per M0 rule 6), `text-draw.ts` (mode switch `glyphSource: "outline" | "centerline"`).
- **Algorithm:** each Hershey glyph = an ordered list of polylines in glyph units — exactly the pen-stroke semantics this lane needs. Emit as per-glyph `draw_path` strokes with existing `write_text` → stroke events mapping; per-glyph draw duration from `estimatedLengthUnits` through the existing capacity seam (guides, not magic numbers); keep `WB_TEXT_READABILITY_PX` floor.
- **Failure handling:** missing glyph → typed `GLYPH_MISSING` refusal (never a wipe fallback for centerline mode; the wipe remains the legacy default); non-Latin scripts → explicit unsupported-script refusal (the multi-language strategy decision stays with the operator, per T09's recorded open decision).
- **Tests:** glyph round-trip pins (parse → emit → validate through W3); stroke-order pins (each glyph's polyline order = authored order); determinism byte-pins; readability battery at 12/16/24 px sizes; legacy outline mode byte-identity.
- **Acceptance:** a fixture sentence renders stroke-written (visual); `write_text` events carry per-glyph strokes; ASCII and mixed-case corpus passes; no `text-[<12px]` regression.

### WB-04b — Mathematical expressions (independent TeX subset)
- **Modules:** NEW `math-typeset.ts` (~700 L): tokenizer → TeX subset parser (fractions, sub/superscripts, radicals, Greek, operators, matrices ≤ 4×4) → glyph-box layout (KaTeX's glyph-box *concept*, independent implementation; symbol glyphs from Hershey + existing Caveat for text runs) → draw order (fractions: bar last; radicals: vinculum last) → events.
- **Failure handling:** `TEX_UNSUPPORTED_CONSTRUCT` typed refusal with the offending span; depth/size walls (≤ 3 nesting levels, ≤ 64 glyphs/expression) — refusal, never silent degrade.
- **Tests:** parse/lay/emit battery over a 40-expression corpus (quadratic formula, Ohm's law, summations, matrices); ordering pins (radicand before vinculum, numerator before denominator before bar); readability floor pins; determinism.
- **Acceptance:** rendered fixture sheet committed; expressions draw in reading order with bar/vinculum last; no event-count regression vs outline text for the same content.

### WB-04c — Electrical symbols & arrows/connectors
- **Modules:** NEW `diagram-symbols.ts`: a typed symbol catalog (resistor, capacitor, inductor, diode, LED, switch, battery, ground, junction dot — IEEE 315-shape *concepts*, hand-authored paths, ours); extend the library-asset schema so symbols ride the same placement/choreography contracts. Connectors: extend `stroke-choreography.ts`'s connector law (stem→head already enforced) with `connectorKind: "straight"|"elbow"|"arrow-chain"` pins and segment-count guarantees (elbow = exactly 3 segments).
- **Tests:** symbol catalog battery (each symbol = closed-form path set with `estimatedLengthUnits`); connector pins (elbow geometry, arrowheads last); circuit fixture (battery→switch→lamp) renders components-first, connectors second, labels last (container law, T08).
- **Acceptance:** the corrected educational benchmark's diagram scene (WB-INTEGRATION-02's Render D) upgrades from library-arrow to true connector semantics with zero choreography-law violations.

### WB-04d — Scientific diagrams
- **Modules:** extend `segment-objects.ts`/`stroke-decompose.ts` outputs with `diagramRole: "axis"|"curve"|"label"|"inset"` classification (geometric: axes = longest straight chains crossing the board; curves = high-curvature chains); labeled-axis fixture family.
- **Tests:** role-classification battery on 6 fixtures; axis-before-curve-before-label ordering pins.
- **Acceptance:** a plotted-curve fixture draws axes first, curves with consistent velocity, labels last, all within the observability floors.

### WB-04 integration with the capacity-aware scheduler
- Every new guide-carrying surface (Hershey strokes, symbol paths, fill hachures) already flows through `AssetGeometry.guides` → `estimateGuideCapacity` → `negotiateWindow` **once F-3 lands** (the report must be visible in receipts). New battery pins: a 30-glyph sentence under a tight clock produces a typed visibility-floor conflict, not a silent clamp cascade (F-3.2's corrective).

## WB-05 — Professional visual direction (parallel-safe with WB-04)

**Objective:** dimensions 7/8 (2.5→4.0); closes F-8.

### WB-05a — Collision prevention (do first — smallest, unblocks the failure mode already demonstrated)
- **Modules:** `storyboard.ts` validation + NEW `board-geometry.ts` (~200 L): pairwise OBB separation for every scene (rotate/scale-aware — composeScene's exact transform order at `wb-page.ts`), safe-area law (20 px inset, matching the corrected benchmark), gutter floor 24 px.
- **Behavior:** authored boards → `ADVISORY` diagnostic (the inspector strip already renders diagnostics); scaffold/agent boards → `blocking` refusal (the WB-01 admission vocabulary). The 241 % fixture becomes a battery pin (refusal with the offending-pair table — the corrected benchmark's guard, now in-engine).
- **Tests:** pin the defective fixture → typed refusal; corrected v2 grid → pass; rotated-asset overlap → detected (not AABB).

### WB-05b — Spatial hierarchy & negative space
- **Modules:** NEW `composition-director.ts` (~350 L): for each scene derive `zones` (headline band, subject region, support region) from narration-anchored beats + asset roles; enforce a hierarchy law (subject ≥ 2× support area; ≥ 25 % negative space over the whole board per scene at final frame); a balance score (quadrant ink variance) with advisory threshold.
- **Integration:** outputs feed camera focus rects (the camera-director's existing focus seam) and the choreography plan's block grouping — no second applier.
- **Tests:** zone-derivation battery on 8 scene archetypes; hierarchy/advisory pins; parity through `sceneRuntime` (preview = export law).

### WB-05c — Semantic relationships & progressive composition
- **Modules:** extend `semantic-groups.ts` + `compounds.ts`: relationship edges (`belongs-to`, `leads-to`, `explains`) render as typed connectors with draw order (edges after both endpoints — the P2B law, generalized beyond library assets); progressive composition law: each narration beat's visual state is monotone (never removes ink mid-beat except erase-role assets — the existing P5 hand-permission law).
- **Tests:** relationship-order pins; monotonicity pins per beat; the education benchmark v2's journey pass as the pass-side receipt.

### WB-05d — Camera framing law
- Extend the WB-01 camera seam (already fixed) with: title-crop guard (A2/T04 — focus rects must include active titles; the M0 audit's R2), zoom cap law (no scale > 1.5 during drawing except G8), and a multi-scene journey benchmark (camera keys receipt per scene).
- **Tests:** title-crop pin on the M0 audit's failing case; journey benchmark with receipts; premium-laws parity run (F-5's corrective) must pass before this track's promotion.

## WB-06 — Golden production (after WB-04/05 are wired)

**Objective:** one permanent professional benchmark that the whole lane is measured against — "original or licensed artwork, narration sync, technical + human acceptance".

- **Artwork:** 3 originals commissioned/authored for the program (license: owned/CC0 with provenance registered — M0 rule 6) + 2 of the existing frozen benchmark illustrations (house, circuit) as continuity anchors. No scraped/product assets.
- **Composition:** a 60–90 s educational production exercising every capability: title (title-crop guard), 3 illustrated scenes (WB-03C fills), 1 handwriting scene (WB-04a), 1 equation (WB-04b), 1 diagram with connectors (WB-04c), narrated throughout with ASR anchors, camera journey, hand at the flipped scale.
- **Technical acceptance (all existing gates, nothing weakened):** full unit suite; every whiteboard battery; capability ledger 13/13 executed with verdict-carrying rows (F-3 corrected); parity receipts (narrated + premium, F-5 corrected); scheduler verdicts clean or consciously refused (never silently clamped); determinism (two runs, byte-identical SVGs; MP4 hash stability per the documented mux caveat).
- **Human acceptance:** the Appendix B checklist + the blind A/B protocol (`docs/quality/benchmark-test-plan.md`) vs the pre-WB-04/05 baseline render; `HUMAN_REVIEWED` recorded by the operator — the first in the repository.
- **Storage:** receipted artifacts under `docs/demos/wb-golden/` with the artifacts-ledger law (every digest pinned; channel-limited replay for binaries, as established by PRs #104/#109).
- **Exit:** golden is the *regression floor*: any change that moves a golden frame requires a deliberate re-baseline commit (the G3 `ae8a4537` precedent) with the operator's recorded decision.

## WB-07 — AI production director (after WB-06 exists to measure it)

**Objective:** the intelligence layer — from brief to approved, directed, professional production — with **stage-by-stage user approval** preserved (the workflow coordinator's honest stops are law, never bypassed).

- **Educational intelligence:** extend `llm-planner.ts` (both routes share the WB-01 creation contract) with a typed teaching-plan document: learning objective → concept sequence → per-concept visual metaphor → checkpoint question. Schema versioned like `production-config`; the model reply stays execution-field-free (injection-inert law, battery-pinned).
- **Script:** extend the coordinator's script stage with the teaching-plan→script derivation; the audio fallback misdescription (F-9) must be fixed first so no stage lies about its own provenance.
- **Semantic visual storytelling:** the director emits `SemanticStroke`-level requirements (WB-03C surface) + `relationship` edges (WB-05c) + zone plan (WB-05b) — as *advisories* the planner may refuse with typed reasons; the human approves each scene's visual plan in the editor (existing staged-execution seam).
- **Asset requirements:** per-scene asset specs (subject, size class, palette) → library hit-rate check → missing-asset list → upload request with the WB-03C producer ("this upload will register with N strokes / fills — approve?").
- **Drawing choreography:** the director proposes authored drawOrder pins (choreography's senior tier) per scene; the planner validates (cycle refusal, dependency laws); user approves; the fingerprinted plan binds (existing `StrokeChoreographyPlan` law).
- **Whiteboard-specific production workflow:** keep ONE workflow row/stage machine (no second job system — S97 law); new director stages are *sub-steps* of script/storyboard/visuals with their own artifacts; every approval boundary stays the route's explicit `approveStageById`.
- **Failure handling:** every director output is validated against the typed schemas; invalid → `DIRECTOR_OUTPUT_INVALID` + the deterministic fallback plan (declared as fallback in the artifact — the honest-fallback vocabulary); LLM absence → deterministic draft (existing contract, now correctly labeled after F-9).
- **Tests:** schema batteries; injection-inert pins extended to the new document types; guided-journey battery over the real route handler (the S97 §G/§B/C pattern) extended with director stages; refusal pins for invalid plans.
- **Acceptance:** an end-to-end produced golden-class video where every stage's approval is user-recorded and every capability row is verdict-carrying; the blind A/B vs the hand-authored golden recorded by the operator.

---

## Dependency graph (execution summary)

```
0.1 → 0.2 ┐
0.3 ──────┼→ 0.4 → 0.5 → WB-03C ─→ WB-04 (a→b→c→d)
          │            └→ WB-05 (a first; b/c/d parallel) ─┐
          └──────────── WB-07 planning artifacts ──────────┼→ WB-06 → WB-07 execute
                                                           └ (WB-06 needs WB-04+WB-05 wired)
```

## Milestone exit gates (each requires: owner authorization → Agent-1 implementation → Agent-2 independent verification)

| Milestone | Exit gate |
|---|---|
| Track 0 | main green; F-1/F-2 closed with rendered receipts; one coherent integration tree |
| WB-03C | spec §7 A1–A8 all pass; upload→certificate E2E; audit F-4 inventory rows closed |
| WB-04 | stroke-written text + equation + connector fixtures rendered; scheduler-verdict receipts; acceptance dimension 6 ≥ 4.0 |
| WB-05 | collision gate active (241 % pin refuses); composition advisory battery; camera journey receipts; dimensions 7/8 ≥ 4.0 |
| WB-06 | golden committed with full technical + first `HUMAN_REVIEWED` record |
| WB-07 | end-to-end directed production with user-recorded approvals; A/B vs golden recorded |
