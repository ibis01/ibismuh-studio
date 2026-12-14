# Independent TypeScript Implementation Proposal — whiteboard (M0 → M1+)

- **Date:** 2026-12-14 · **Milestone:** M0 (docs-only — this file *proposes*; it implements nothing)
- **Prime directive:** independent implementation. Techniques are adopted as *concepts* (what to achieve), never as *expression* (how a reference wrote it). No verbatim copying, no mechanical translation, no disguised plagiarism — even where the MIT license would technically allow it. Where provenance or license is uncertain, nothing is adopted (see [`third-party-provenance.md`](third-party-provenance.md)).
- **Decisions this implements:** the adoption matrix ([`technique-adoption-matrix.md`](technique-adoption-matrix.md)) rows T02/T04/T06/T09/T10/T13/T16, mapped to the mission ladder in its §4.

## 1. Design principles carried from the audited architecture

1. Order vs. clock vs. pixels stay separated: choreography decides WHAT is drawn next; `timing.ts` decides WHEN; the renderer decides HOW. Every proposal below touches only its layer and never a second one.
2. Single applier: preview and export read the same compose + frame function; no technique may fork a second render path.
3. Determinism: canonical forms, fingerprints, fixed-precision serialization; seeded randomness only where the benchmark design calls for it.
4. Additive-absent: new behaviors ship behind quality-profile laws so legacy documents compose byte-identically until a profile opts in.
5. Honest evidence: every proposal exits through suites + batteries + QC lenses + (where visual) recorded human review — never through a claim alone.

## 2. Proposals (each: goal → independent approach → seams → acceptance)

### P1 — Post-skeleton stroke refinement pass (mission M1 = matrix T06)

- **Goal:** traced strokes read like a human drew them: fewer, cleaner, naturally curved centerlines.
- **Approach (original):** after the existing skeleton walk + Douglas-Peucker simplification, add a deterministic refinement stage: (a) merge collinear/short orphan segments whose merge does not change junction topology; (b) fit smooth curves through retained samples (fixed-precision quadratic Bézier fitting with a deviation budget), emitting arcs only when the fit stays inside budget — otherwise keep the polyline.
- **Seams:** the existing trace pipeline (sharp normalize → Otsu → Zhang-Suen skeleton → junction-aware walks → DP + self-crossing guard) gains one stage; emission stays fixed-precision deterministic; no new dependencies.
- **Acceptance:** the trace battery (currently 25/25) extended with merge/smoothing cases — segment-count deltas, junction-topology invariants, idempotence on re-run; a rendered before/after fixture; zero `timing.ts` diff.

### P2 — Hand visual-mass law + occlusion QC lens (mission M2 = audit R1, the single target)

- **Goal:** the hand stops covering the drawing (audit D1/D4): full hand footprint ≤ ~22% of frame min-dimension at the draw point; occlusion of completed ink measurably reduced.
- **Approach:** the scaffold computes a per-placement hand scale from a footprint model of the *whole* asset (fist + wrist + forearm — not the fist alone, which is what the G3 receipt measured at ~18–19%); clamped by the law; dense boards (placements ≥ 8) auto-reduce. A new QC lens measures hand-vs-ink intersection while the hand is at the draw point and reports the ratio in receipts.
- **Seams:** `whiteboard-planner.ts` scale defaults + QC lens addition (ships `unmeasured` until calibrated, cut-alignment precedent). No renderer change — the applier already reads `hand.scale` per frame.
- **Acceptance:** re-rendered WB-G p4/p5 meet the ≤22% gate; lens calibrated on p1 (simple) first, then measured on all; Appendix B checklist items 1 and 4 re-run by a human with extracted frames; goldens re-baselined through `--write-golden` only.

### P3 — Photoreal-hand pose family + seam quality (mission M2 = audit R3)

- **Goal:** remove the "same write hand for everything" read (point/rest/erase poses) and the posterization crackle (D3).
- **Approach:** traced pose variants through the existing `poseHandAssetIdFor` seam (the seam already exists per audit A4); regenerate the hand art at higher band counts / seam smoothing via the existing art pipeline (accept a larger source file or build-time generation); a visible-seam QC lens joins the receipt set.
- **Acceptance:** pose-dispatch tests; seam lens measured; HUMAN_REVIEWED frame check (Appendix B item 3) on re-rendered fixtures.

### P4 — Title-crop guard (mission M3 = audit R2)

- **Goal:** hero text never leaves frame under camera drift (D2: title's first line clipped in 4/6 inspected frames).
- **Approach:** the scaffold reserves top margin ≥ title block height + the camera drift envelope; camera focus rects must include the on-screen title while it is the active reading target. Drift itself stays (the dot-grid texture law needs it for freeze detection) — this is a margin/focus *policy*, not drift removal.
- **Seams:** `whiteboard-planner.ts` placement + `camera-director.ts` policy table; timing untouched.
- **Acceptance:** camera suites (currently 19/19) extended with title-inclusion cases; re-rendered WB-G p1/p2/p4/p5 show the title fully in frame at the 30/55/80% checkpoints; Appendix B item 2 recorded.

### P5 — Typography beyond ASCII + equation fixture (mission M4 = audit R4)

- **Goal:** close the mandated-fixture gaps: equations (scenario #4 has no fixture at all — NOT_VERIFIED) and a decided strategy for non-ASCII text (glyph table is ASCII 0x20–0x7E only; non-ASCII falls back to the wipe).
- **Approach:** author the missing equation fixture (registered in `benchmark-scenarios.ts`); whitespace-aware glyph advance for sub/superscripts; a written multi-language handwriting decision (extend glyph tables vs. keep the documented wipe fallback) — recorded BEFORE any font-table work, with any new font's license verified per the provenance rules.
- **Acceptance:** the equation fixture renders with correct advance; legibility wall enforced; battery coverage added; the strategy decision is a committed document, not tribal knowledge.

### P6 — Interactive scrub of the in-flight draw (mission M5 = matrix T10)

- **Goal:** draw-on-style `seek(fraction)` in the editor preview.
- **Approach:** a read-only seek surface over the existing `draw-timeline-model.ts` — compute the frame payload for an arbitrary fraction through the SAME compose + applier; no plan mutation, no new clock, no private timeline state.
- **Acceptance:** BROWSER_VERIFIED interaction tests; a parity assertion that the seek(t) frame equals the exported frame at time t on a fixture (strengthens the R5 preview/export story).

### P7 — Workspace authoring bounds (mission M5 = matrix T13)

- **Goal:** keep AI/user-authored scenes plan-friendly: bounded objects per scene, explicit draw-order intent where authored.
- **Approach:** authoring-time constraints in the workspace UX spec's canvas page (warn + assist, never silently truncate); the planner's repair path remains the enforcement point of record.
- **Acceptance:** the constraint is covered by the UX acceptance suite (M5) and by planner refusal-plan diagnostics.

### P8 — Neural line-art provider comparison (gated, M-later = audit R7)

- **Goal:** photo uploads → line art, ONLY IF upload demand is proven.
- **Gate (hard):** a written comparison (candidate models, runtime cost, quality on our fixture set) + license verification of the model weights + a dependency decision — all recorded in `third-party-provenance.md` — BEFORE any runtime dependency enters. Until then the upload wall stays exactly as it is (photo-class refused, with the documented explanation).

## 3. Explicit non-goals (for the whole ladder)

- No second engine, clock, scheduler, timeline engine, queue or workflow system; the workflow coordinator and durable jobs stay the only orchestration surface.
- No rewrite of the production renderer; all fixes land through the named seams above.
- No adoption of third-party bytes under the cover of "it's MIT".
- No claim of HUMAN_REVIEWED without a recorded human session; no production-readiness claim while a critical gate (M4/M8) fails.
