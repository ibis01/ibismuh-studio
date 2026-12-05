# Phase 1 — visual narrative: the ensemble, the semantic mark director, the honest counter (2026-12-05)

**Program:** Whiteboard Engine — from the existing genuine-stroke architecture to professional
production quality · **Repository:** `ibis01/ibismuh-studio` · **Base:** `7208a9d` (Phase 0's exit,
main) · **Scope:** the P2 closing receipt's three named next gaps — §5.1 the audience ENSEMBLE,
§5.2 the director's by-feeling mark choice, §5.3 the counter's data wiring.

Status vocabulary: PASS / PARTIAL / FAIL / BLOCKED / NOT VERIFIED.

## 1. What landed (additive, one lane each)

| Lane | File(s) | What it does |
|---|---|---|
| §5.1 the ENSEMBLE | `mark-director.ts`, `whiteboard-planner.ts` | People-language earns a pose-DIVERSE cast from S-PAK-3 (the family register draws as its composed asset); the narration's own count cue sizes the cast (sentence-scoped to the ensemble evidence, the count lane's arithmetic); the figures seat as an ADJACENT row spreading inward from the scene's support side (the G11 group lesson generalized to a trio); the support pick steps aside (the cast IS the scene's second mass). |
| §5.2 the MARK DIRECTOR | `mark-director.ts`, `whiteboard-planner.ts` | The emotion marks are chosen SEMANTICALLY from narration evidence (worry → sweat, success → tick, speech → bubble; first-hit-wins, the pick convention), hung AT the cast (the WB-P2-F attach law — marks never float; no cast → no mark), drawn RIGHT AFTER their figure (the hand never parks on the mark at settle), with the decision recorded (below). |
| §5.3 the HONEST COUNTER | `library-pack-4.ts`, `mark-director.ts`, `whiteboard-planner.ts` | The digit-baked "24" counter is NEVER planner-picked (the honesty corpus battery pins it). The counter lane boards the BLANK display (new asset, headAnchor at the display's interior center) and draws the narration's OWN numeral as hand-digit placements (`wb-digit-0..9`, the W3-validated single-stroke alphabet, attached to the interior). No numeral in the cue's sentence → the honest EMPTY readout — never a made-up reading. The numeral must FOLLOW the cue in its own sentence (the count lane's documented "Beat 2" title-glue trap, closed at the digit layer). |
| The DECISION RECORDS | `mark-director.ts`, `playbooks/provenance.ts`, scaffold route | Every mark/ensemble/counter decision re-derives PURELY from the doc (`directorRecordsForProject`) and rides `meta.director` — the tolerant meta block (junk drops entry-wise), engine-ignored, absent for legacy docs (byte-identical). The audit trail answers WHY each mark, cast and counter landed where it landed. |
| The CLOCK-FIT law | `timing.ts`, `whiteboard-planner.ts`, scaffold route | **The delivered-frame finding of this phase**: the narrative lanes board ~20 extra strokes a narration-sized clock cannot carry — the first evidence run's settled frame showed the cast HALF-DRAWN at the cut (progressiveShare 100 % measures the mechanism, not completion). Fix: opt-in (`fitSceneClockToInk` + geometry) — the scaffold authors each scene's clock to the MINIMAL window the scheduler itself completes (the estimator binary-searches the clock and asks `scheduleScene` — pure — whether the last stroke lands inside the window; ZERO second cost-model implementations). The scheduler's work-collection was extracted verbatim (`collectSceneWork`) — byte-identical, battery-pinned. The product route opts in; legacy callers stay byte-identical (the additive law). |

The zero-AI law holds: every lane is a deterministic rule table with narration evidence; the
planner is their ONE writer; the engine never reads the records.

## 2. Batteries and gates (this exact tree)

| Gate | Result |
|---|---|
| `npm run test:whiteboard-narrative` (NEW — 28 pins: the lanes' choices, cast-count scoping, the title-glue trap, wire emission, validation, scheduling, byte-identity for cue-free stories, records re-derivation + round-trip, the clock-fit law) | **28 / 28 PASS** |
| Unit battery `npm run test` | **1150 / 1150 PASS** |
| trace / placement / compounds / multipick / profiles / anchors-parity / plan-contracts / drawable-ir / catalog / visual-beats / recipes / query-benchmark | ALL PASS (25, 27, 55, 16, 22-All, ALL, 19, 21, 31, 34, 10, 8) |
| typecheck + lint + lint budget | 0 / 0 / PASS |

## 3. The delivered-pixel evidence (the real pipeline, twice)

`scripts/wb-p1-narrative-evidence.mts` — the project is SCAFFOLDED (the real product path), rendered
TWICE through `renderWhiteboard` (chromium + ffmpeg), probed at the SETTLED frames with
CAMERA-EXACT zones (the engine's own `effectiveCameraKeys` → `cameraAt` → the compose's transform —
no second camera implementation; probe coordinates cannot drift with the framing):

| Check | Receipt |
|---|---|
| Determinism | scene-1/4/5 **BYTE-identical**; scene-2 **BYTE-identical**; scene-3 parity Δ̄ 0.015, over-tolerance 0.09 % (budget 6 %) — the fractional-camera AA quantization class, judged by the architecture's own `compareFrameRgb` law. Recorded honestly, both numbers. |
| §5.1 the cast | 82,779 ink-class pixels inside the cast union's screen rect (three figures, fully drawn) |
| §5.2 the mark | 1,869 blue-class pixels inside the mark's own screen rect (the sweat AT the presenter's head; the board around the cast is ink-only — every blue pixel IS the mark) |
| §5.3 the digits | 7,162 white-class pixels inside the display's interior (the narration's own "1,200", hand-drawn) |
| §5.3 the control | **0** white pixels in the empty-readout scene's same rect — the honest empty box, never a made-up reading |
| progressiveShare | 100 % on all five scenes |
| Settled frames | `validation/wb-p1/frames/scene-{2,3,4}-settled.png` (media gitignored; the compact manifest committed) |

**VERDICT: PASS.** Manifests: `docs/baselines/wb-p1-narrative-evidence-2026-12-05.json`,
`docs/baselines/wb-frozen-check-2026-12-05.json`.

## 4. The frozen law (the regression gate)

The P2-0 frozen baseline re-rendered through the real pipeline:

| Receipt | Value |
|---|---|
| Re-render sha256 | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Committed baseline | `19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b` |
| Verdict | **BYTE-IDENTICAL — zero regression through the slice.** The narrative lanes are planner-side; hand-authored docs are untouched by construction, and the delivered bytes prove it. |

## 5. What remains honest

1. **The human blind votes stay PENDING** (the honesty law — no machine number claims the
   "professionally produced" verdict). The P2/W judge kits are ready; Phase 4's evaluation
   program owns the vote.
2. **VO-clocked scenes**: the clock-fit law authors clocks at the scaffold seam (the no-VO
   default). A REAL render rides `sceneDurationMs(scene, voMs)` — voMs wins — so a short VO over
   ink-heavy narrative scenes can still truncate. That is the beat-overflow problem Phase 3 owns
   (frame-evidence-only pacing work); it is now MEASURABLE (the estimator gives every scene an
   honest ink-floor clock to compare the VO against).
3. **Cross-run byte determinism**: the frozen corpus holds byte-for-byte; NEW content at
   fractional camera zooms exhibits LSB anti-aliasing jitter between runs (max channel-sum Δ 78,
   mean 5.4, ~0.1 % beyond the ±8 tolerance — the architecture's own parity budget absorbs it).
   The evidence receipt records byte-identical vs parity-within-budget per scene, honestly.
4. The LLM planner lane does not consult the director yet (the lanes ride the native scaffold;
   the LLM lane's own receipts are unchanged). Scope noted for a later slice.
5. The hand-digit alphabet draws integers 0–9999 (1–4 digits, separators stripped); decimals,
   negatives and currencies are deliberately refused (a hand-drawn "3.5" reads as an error — the
   honest scope, battery-pinned).

## 6. Phase 1 exit gate

| Criterion | Status |
|---|---|
| §5.1 the audience ensemble lands on the delivered pixels | **PASS** |
| §5.2 the mark choice is semantic, evidenced, recorded, attach-lawful | **PASS** |
| §5.3 the counter is data-wired and honest (empty over invented) | **PASS** |
| Cue-free boards byte-identical (the additive law) | **PASS** |
| The frozen baseline byte-identical (the regression law) | **PASS** |
| Regressions green (1150 unit + 12 suites) | **PASS** |
| The beat-overflow defect found, fixed at the scaffold seam, and handed to Phase 3 measured | **PASS** |

**PHASE 1 EXIT GATE: PASS.** Phase 2 (the professional multi-track timeline) may begin.
