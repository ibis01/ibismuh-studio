# Technique Adoption Matrix — whiteboard research (M0)

- **Date:** 2026-12-14 · **Milestone:** M0 (docs-only)
- **Purpose:** decide, technique by technique, what the observed reference implementations teach us and how each lesson maps onto OUR independent TypeScript implementation — without copying any of them.
- **Inputs:** the M0 production-quality audit ([`../m0-production-quality-audit-2026-12-14.md`](../m0-production-quality-audit-2026-12-14.md) §5 external comparison, §8 improvement candidates A1–A7, §10 roadmap R1–R7) + the provenance registry ([`third-party-provenance.md`](third-party-provenance.md)).
- **Decision vocabulary:** ADOPT-CONCEPT (build independently, this is new), REFINE (upgrade an existing mechanism through an approved defect fix), MAINTAIN (already at or ahead of reference level — no action), DEFER (scheduled later with an explicit gate), REJECT (philosophy or dependency conflict), BLOCKED (license/dependency risk — the provenance registry governs).

## 1. Matrix

| ID | Technique | Observed in | Studio state today | Decision | Independent TS approach (what we build) | Mission slot | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T01 | Progressive stroke reveal (dasharray reveal per path) | whiteboard-animator, draw-on | Working; one applier for preview + export; `progressiveDrawingShare` = 1.0 on all WB-G renders | MAINTAIN | keep the single-applier law; no foreign reveal machinery | — (frozen) | RENDER_VERIFIED |
| T02 | Hand sprite riding the pen tip (follow/tilt/lift/rest) | whiteboard-animator (explicitly *wanted* there), whiteboard-video-engine (4 fixed-angle hands) | Working: follow, wrist tilt, pen lifts, rest, eraser, contact shadow; `HAND_TIP` anchor verified on frames | REFINE | A1 hand visual-mass law (footprint cap ≤ ~22% of frame min-dimension) + A4 pose family through the existing assets seam | M2 (R1) | HUMAN_REVIEWED (D1/D4) |
| T03 | Plan-driven scheduling (order ≠ clock) | our own law (reference repos conflate order with timing) | Enforced by tests; the plan carries order only | MAINTAIN | no change — the frozen kernel is the differentiator | — (frozen) | TEST_VERIFIED |
| T04 | Camera composition during drawing (drift, zoom caps, focus rects) | our own camera-director; VideoScribe-class framing | Working (19/19 suites); drift intentional (freeze-detection purchase) | REFINE | A2 title-crop guard: top-margin law in the scaffold + focus rects must include the active title | M3 (R2) | HUMAN_REVIEWED (D2) |
| T05 | Neural line-art acquisition (photo → line art) | whiteboard-video-engine (Informative Drawings / Anime2Sketch) | Absent by design; tracer refuses photo-class inputs | DEFER (gated) | written provider comparison + license verification BEFORE any dependency lands; the upload wall stays | M-later (R7) | NOT_VERIFIED / BLOCKED (provenance) |
| T06 | Short-stroke merge + curve smoothing after skeletonization | whiteboard-video-engine (skeleton → smoothing → short-stroke merge) | DP simplification + self-crossing guard; no merge/smoothing pass | ADOPT-CONCEPT | a deterministic merge+smooth pass on traced centerlines (own algorithm, fixed precision, no randomness), riding the existing trace seam | M1 | SOURCE_VERIFIED (reference); gap ours |
| T07 | Endpoint-first stroke semantics ("a V starts at a tip") | whiteboard-animator | Endpoint-first junction walks; never cross a junction twice | MAINTAIN | none — at reference parity (audit §5 delta 3) | — | SOURCE_VERIFIED both sides |
| T08 | Container-before-content draw order (boxes → arrows → labels) | whiteboard-animator | block dependency graph + fill-slot law produce exactly this (P2B arm B: box1→box2→box3→arrows→label with retraces shadowing mains) | MAINTAIN | none — parity proven by the rendered draw-order receipt | — | RENDER_VERIFIED |
| T09 | Word-level handwriting text | whiteboard-animator (word-by-word), whiteboard-video-engine (per-line wipe reveal) | Caveat glyph table, stroke-drawn, ASCII 0x20–0x7E only; non-ASCII falls back to the marker wipe | REFINE | A5: equation/notation fixture + whitespace-aware glyph advance; a written multi-language glyph strategy decision | M4 (R4) | SOURCE_VERIFIED + RENDER_VERIFIED |
| T10 | Interactive scrub of an in-flight draw | draw-on (`seek(fraction)`, scroll scrub, in-browser export) | `draw-timeline-model.ts` + `timeline-edit.ts` exist with suites; interactive scrub NOT_VERIFIED this milestone | ADOPT-CONCEPT | a read-only seek surface over the existing timeline model in the editor (M5 workspace); never mutates plans | M5 | NOT_VERIFIED (ours) / SOURCE_VERIFIED (reference) |
| T11 | Image-registered color fills (paint-after-draw) | whiteboard-animator, whiteboard-video-engine | Authored-library genre uses seeded hachure fills (512-command budget) | REJECT (philosophy) | keep hachure as the marker aesthetic; re-evaluate only if a photo-composite genre is ever commissioned | — | SOURCE_VERIFIED |
| T12 | Narration word-timestamp sync driving draw rhythm | whiteboard-video-engine (TTS word timestamps + SRT) | ASR word anchors drive draw windows (`anchorEnvelope`, anchors-parity battery) — strictly more narration-aware than estimated pacing | MAINTAIN | none — ahead of all references | — | TEST_VERIFIED |
| T13 | Agent-authored deterministic plan DSL (≤8 objects/scene) | HandDraw-Skill | AI-authored docs → planner scaffold + repair; plans fingerprinted; refusal plans with diagnostics | ADOPT-CONCEPT (small) | carry the "bounded objects per scene" constraint into the workspace authoring UX; no DSL language adoption | M5 | SOURCE_VERIFIED |
| T14 | Remotion-based frame sequencing export | HandDraw-Skill | Own `render.ts`: Playwright per-frame evaluate → JPEG → ffmpeg; 14 QC lenses | REJECT (dependency) | keep the in-house kernel; the provenance registry records the Remotion hazard | — | RENDER_VERIFIED |
| T15 | Desktop editor product patterns (layers, timeline, camera, VO tracks) | Rsverma/OpenDoodler (AGPL) | 8-page workspace specified, not built | ADOPT-CONCEPT (behavior level only) | workspace UX pages derived from observed BEHAVIOR, never from its source | M5 | BLOCKED for code; observations only |
| T16 | Procedural/fixed-angle hand variety | whiteboard-video-engine (4 fixed-angle hands) | pose family limited: one write pose for all gestures (declared G3 follow-up) | REFINE | A4 traced pose family (point/rest/erase) through the `poseHandAssetIdFor` seam | M2 | SOURCE_VERIFIED (gap ours) |

## 2. What the matrix says in one paragraph

Our core is already at or ahead of the references on the authenticity axes that matter (endpoint-first strokes, junction decomposition, deterministic emission, order-vs-clock separation, narration-window scheduling) — the audit's delta table is the evidence. The genuinely NEW techniques to adopt as concepts are narrow and concrete: a short-stroke merge + smoothing pass after skeletonization (T06, M1), the hand visual-mass + pose work (T02/T16, M2), the title-crop guard (T04, M3), typography coverage beyond ASCII (T09, M4), interactive scrub and bounded-plan authoring (T10/T13, M5). The two hard REJECTs (image-registered color fills, Remotion) and one BLOCKED (AGPL anything) are recorded so no one re-litigates them without new evidence.

## 3. Guardrails that bound every adoption

1. The eight-lane registry stays closed; nothing here adds a lane.
2. `timing.ts` / `beat-plan.ts` scheduling behavior is frozen; every technique lands as order/geometry/policy/data — never as a new clock.
3. Preview ≡ export survives by construction: changes ride the single compose + applier source.
4. New QC lenses and pose assets ship behind quality-profile laws (additive-absent) so legacy documents compose byte-identically.
5. Golden re-baselines go only through the sanctioned `--write-golden` path (G3 precedent).
6. Every adopted concept cites its provenance entry; every new third-party touch updates `third-party-provenance.md` first.

## 4. Mission mapping (operative order per the operator directive)

| Mission | Scope | Matrix items | Audit items |
| --- | --- | --- | --- |
| M0 research & baseline (this package) | docs-only; no production code | all decisions recorded | audit §10 re-mapped |
| M1 drawing authenticity | traced-stroke quality (proposal P1) | T06 | R5, R6 (parallel-safe process items) |
| M2 hand & pen choreography | hand law + poses (proposals P2, P3) | T02, T16 | **R1 (single target)**, R3 |
| M3 composition & camera | title/crop safety (proposal P4) | T04 | R2 |
| M4 typography & illustration | text beyond ASCII (proposal P5) | T09 | R4 |
| M5 production workflow | workspace UX, scrub, authoring bounds (proposals P6, P7) | T10, T13, T15 | (UX spec drives) |
| M6 audio & export | narration/export via existing jobs | T12 maintained | — |
| M7 professional acceptance | blind review across the ladder | all gates | audit §7.7 discipline |

The audit's own "M1/M2/M3" ranks are its roadmap ladder; the operator's mission ladder re-maps them (R1 → mission M2, R2 → mission M3) — this table is the single reconciliation point, consistent with `docs/quality/reconciliation-2026-12-14.md` and the roadmap's 2026-12-14 addendum.
