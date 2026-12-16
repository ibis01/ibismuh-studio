# WB Acceptance Matrix — professional visual quality gates (Agent 2, independent)

- **Date:** 2026-12-16
- **Purpose:** a permanent, evidence-addressable matrix of what "professional whiteboard output" means for this lane, scored against real artifacts, with **no target weakened** from the documented gates (M0 audit §7.7 twelve-metric discipline; M4 hand gate ≤ ~22 %; the WB-G/`docs/quality/benchmark-test-plan.md` families).
- **Rubric law:** 1 = disqualifying · 2 = clearly unprofessional · 3 = acceptable-to-non-pro · 3.5 = borderline professional · 4 = professional · 5 = reference-grade. A dimension **passes** only at ≥ its gate target **with evidence**; automated-test green never substitutes (explicitly per mandate).
- **Auditor rule:** every score below cites the artifact that pins it. Where a dimension was not pixel-verifiable this session, the score is annotated `(pixel-unverified)` and cannot be promoted without a render.

---

## 1. The matrix

| # | Dimension | Gate | Score | Verdict | Pinning evidence |
|---|---|---|---|---|---|
| 1 | Illustration quality | ≥ 4.0 | 3.0 | **FAIL** | Library assets are clean single-subpath outlines (WB-01 sheets, `variant-b/contact-sheet.png`); but there is **no fill/shading guide surface** — closed regions render as bare contours (open-book, lightbulb library art), unlike every reference product's filled/shaded final frames. Registered-ink fill guides exist as a typed surface (WB-03A) with **no producer** (audit F-4). |
| 2 | Drawing authenticity | ≥ 4.0 | 3.5 | **FAIL** | Centerline strokes with endpoint-first junction semantics are at reference parity (T07 MAINTAIN; WB-02B stage receipts, `stage-receipts/`). Failures: production path still traces with the buggy skeletonizer (F-1); the 2-px antialiased-diagonal collapse class is open on all reachable surfaces; text draws as outline-fill, not pen strokes (WB-04). |
| 3 | Stroke ordering | ≥ 4.0 | 4.0 | PASS (scope-limited) | House workload orders sensibly (roof→body→door/window→tree→sun→label; sheets). Choreography planner proven at rendered scope (P2B arm B receipt: boxes→arrows→label). Scope limit: the junction-aware graph route (58→8 strokes) is **not wired to production**; ordering benefits therefore do not reach default renders yet. |
| 4 | Hand realism & occlusion | ≥ 3.5 (hard gate ≤ ~22 % mass) | 1.5 | **FAIL — P0** | M2 measured production applier evidence: span 41.9–64.6 % at draw points, occlusion up to 28.53 % (`docs/whiteboard/benchmarks/m2-hand-quality-2026-12-15/receipt.json`); default `1.8` on main/integration/WB-03B (`whiteboard-planner.ts:941`); visual re-confirmation on WB-01 sheets this audit. Pen-tip registration itself is correct (`photo-hand-raster.ts:69–72`; tip on active stroke end in sheets). |
| 5 | Motion continuity | ≥ 4.0 | 4.0 (pixel-unverified for camera laws) | PASS | One clock, one scheduler (P2B byte-identity gates hold on the integration tree); 12-frame sheets show no state flicker; velocity LUT + micro-pauses land in WB-03B (natural `naturalStrokeProgress` `timing.ts:280`). Camera-law motion is pixel-unverified (F-5) — promotion requires the narrated premium parity run. |
| 6 | Handwriting | ≥ 4.0 | 2.5 | **FAIL** | Caveat w500 outline glyph table, ASCII 0x20–0x7E only (`glyphs.ts:1–13`); labels render as **filled letterforms** (outline-fill), not stroke-written glyphs; non-ASCII falls back to a wipe (`text-draw.ts`); no equations/notation surface exists anywhere in the lane. |
| 7 | Visual storytelling | ≥ 4.0 | 2.5 | **FAIL** | No semantic composition engine: no spatial-hierarchy planner, no semantic relationship surface (connector arrows are library assets placed manually), no progressive-composition director. The educational workload failure (241 % oversubscription shipped unflagged; `phase4-defect-replay.json`) demonstrates the storytelling ceiling when authoring is imperfect. |
| 8 | Composition | ≥ 4.0 | 2.5 | **FAIL** | Works when authored correctly (house baseline; corrected v2 benchmark's verified 3+2 grid); **no collision gate** exists in the engine (F-8 — the WB-INTEGRATION-02 follow-up is unimplemented); no negative-space or safe-area law for authored placements (only the validator's bounds check). |
| 9 | Camera direction | ≥ 4.0 | 3.5 | BORDERLINE | Wiring verified fixed (`camera-director.ts:429–430` ← `render.ts:926` ← `wb-canvas.tsx:260`; author keys senior `:658`; hand zoom-compensation `wb-page.ts:489`). No drift-while-drawing defects observed on sheets. Fails promotion on evidence: the pixel harness never renders premium laws (F-5.3) and no multi-scene camera-journey benchmark exists. |
| 10 | Narration synchronization | ≥ 4.0 | 3.5 | BORDERLINE | Measured VO clock (`sceneDurationMs`, ffprobe `render.ts:686`) + ASR anchor ladder (`voice-anchors.ts:195–289`) exist and clamp correctly. Fails promotion on: undocumented 350 ms tail (`timing.ts:141`), silent estimator substitution on probe failure, anchors-vs-render clock drift (`anchors-service.ts:164`), carry-clock ink-floor omission (`wb-canvas.tsx:228`), and the workflow's false "word anchors" note (F-9). |
| 11 | Final artwork presentation | ≥ 4.0 | 3.5 | BORDERLINE | Final frames are clean and legible (sheets, last rows); no final-polish surface: no fill/shading reveal, no color-registered fills (T15-style REJECT is recorded law, correctly), no closing composition check. Registered-ink fill guides (WB-03A) are the intended carrier — blocked on WB-03C. |

**Aggregate: 3.36 / 5 against a ≥ 4.0 professional exit.** The lane is *not* professionally acceptable today, and the two P0 dimensions (hand occlusion, and the un-assembled production trace path behind authenticity) are the gate-dominators.

---

## 2. Per-dimension rubric definitions (documented, stable)

1. **Illustration quality** — line cleanliness (jitter, overshoot, self-crossings), shape fidelity vs source, fills/shading presence, palette discipline, asset-region separation. Evidence classes: sheets, stage receipts, ledger digests.
2. **Drawing authenticity** — centerline vs outline behavior, junction semantics (endpoint-first, no forced merges), stroke length distribution (no 1-px fragments), hand-consistent drawing order, text-as-strokes.
3. **Stroke ordering** — containers before contents, reading order, connectors after endpoints, no arrow-before-box, authored-pins seniority, junction preservation (X as two strokes, Y separate).
4. **Hand realism & occlusion** — whole-asset visual mass ≤ ~22 % of frame min-dim at draw points (M4), pen-tip lockstep, tilt realism, occlusion of completed ink ≤ the measured lens floor, hand entry/exit behavior.
5. **Motion continuity** — single clock, frame-deterministic `frameAt`, no teleports (eased travel), velocity bounded by observability floors, no mid-stroke hand pops.
6. **Handwriting** — stroke-written glyphs (not fill-reveal), correct advance/ligatures, readability ≥ 12 px floor, non-ASCII strategy, equation typesetting.
7. **Visual storytelling** — scene→asset semantic mapping, information hierarchy (headline → subject → support), progressive reveal that tracks narration, relationship rendering (arrows/links between related entities).
8. **Composition** — safe-area discipline, pairwise separation, negative space, spatial hierarchy, board balance, no impossible layouts (collision gate).
9. **Camera direction** — framing that includes active elements + titles, arrival holds, travel caps, zoom compensation for the hand, authored keys senior, no travel over stroke onsets (G8 exception policied).
10. **Narration synchronization** — beat windows anchored to spoken words when anchors exist, measured durations when they do not, deterministic and receipt-visible clock derivation, no silent estimator substitution.
11. **Final artwork presentation** — final frame reads as a finished illustration (fills, balance, hierarchy), no mid-render debris, holds long enough to read (hold laws).

---

## 3. Gate ledger — existing numerical targets restated (none weakened)

| Gate | Target | Source | Current status |
|---|---|---|---|
| Hand whole-asset mass at draw points | ≤ ~22 % of frame min-dim | M0 audit M4 critical gate | FAIL at default 1.8 (measured up to 64.6 %) |
| Hand ink occlusion of completed strokes | ≤ lens floor (M2 lens) | M2 receipt | FAIL at 1.8 (up to 28.53 %); PASS at 0.65/0.55 candidates |
| Traced-arm coverage (Chebyshev-2 law) | 1.00 per certified arm at every stage | WB-02A/02B frozen corpus law | PASS on WB-02 branches' benchmarks (RECORD_VERIFIED); production path still buggy (F-1) |
| Zero unaccounted edges / lost components / unintended merges | 0 | WB-02B §14 | PASS on the graph route's corpus; not on production path |
| Stroke command budgets | `countPathCommands ≤ 96` per path, ≤ 4096 total | W3 validator + P1 battery | PASS (RECORD_VERIFIED) |
| Typography floor | 0 sub-12px utilities | `test:typography-scale` | FAIL on main (Issue #113; repair in PR #114) |
| CI registration | 0 unexplained scripts | `check-ci-registration` | FAIL on main (Issue #113; repair in PR #114) |
| Preview↔export parity | measured verdict with receipts | `parity.ts` + harness | FAIL to promote (F-5: pixel-less pass + untested seams) |
| Choreography invariants | envelope + duration multiset + coverage | P2B battery | PASS on integration tree |
| Composition feasibility | pairwise separation ≥ 24 px + safe area | corrected benchmark guard (v2) | not enforced in engine (F-8) |
| Scheduler feasibility verdict | TYPED, NEVER SILENT | WB-03B-S §6 | FAIL on production path (F-3) |

---

## 4. Verification protocol for future scoring

1. Every score change must cite a new committed artifact (video/contact sheet + receipt) rendered at the current head through the native renderer (`render.ts`).
2. The human visual acceptance (Appendix B checklist) remains the standing instrument for dimensions 2/4/6/11; the blind A/B protocol (`docs/quality/benchmark-test-plan.md`) applies to choreography and camera claims.
3. `pixel-unverified` annotations may only be removed by a render that exercises the exact seam (narration + premium laws for camera; capacity conflict for the scheduler verdict).
4. This matrix is additive: scores may only move with evidence; targets may only move with an owner decision recorded in `docs/quality/engineering-roadmap.md`.
