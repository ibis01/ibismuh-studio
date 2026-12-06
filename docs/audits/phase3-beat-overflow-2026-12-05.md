# Phase 3 — the beat-overflow law: the delivered clock never truncates derived ink (2026-12-05)

**Program:** Whiteboard Engine — from the existing genuine-stroke architecture to professional
production quality · **Repository:** `ibis01/ibismuh-studio` · **Base:** `55d9278` (Phase 2's exit,
main) · **Scope:** the frame-evidence pacing pass — the beat overflow made EXPLICIT, the hand
finishing what the beat starts.

## 1. The finding (from the Phase 1 delivered frames, carried here as the scope)

`progressiveShare` measures the MECHANISM (progressive drawing vs reveal), not COMPLETION AT THE
CUT. Phase 1's first evidence run delivered the proof: a scene whose clock (VO-measured 2.9s or
the narration estimate) is shorter than its ink CUTS MID-DRAW — the cast half-drawn at the seam.
Phase 1 fixed the SCAFFOLD side (the clock-fit law, opt-in at the product route). Phase 3 closes
the RENDER side: every caller's clocks honor the ink.

## 2. What landed

| Piece | File(s) | What it does |
|---|---|---|
| The BEAT-OVERFLOW law | `timing.ts` | `estimateProjectFrames(project, voMs, geometry?)` — when the caller supplies the library geometry, every scene's DERIVED clock rises to the scheduler's OWN minimal completing window (`estimateSceneInkWindowMs` binary-searches the clock and asks the pure `scheduleScene` whether the last stroke lands inside the nominal window — ZERO second cost models). `sceneDurationMs(scene, voMs, inkFloor?)`: the floor governs DERIVED clocks (VO + tail, the narration estimate) only — an AUTHORED clock is the author's measured intent and always stands senior (the frozen corpus's hand-tuned clocks; the byte law). Absent geometry = the legacy behavior, byte-for-byte (the additive-absent law). |
| The renderer rides | `render.ts` | The library load + the geometry build hoisted ABOVE the frame-budget pre-flight (pure, one instance) — the delivered clocks, the contract tracks and the budget refusal all read the floored clocks (one derivation). |
| The honesty pins | `test-whiteboard-narrative.mts` | 29th pin: the unfitted scaffold + short VO — the ensemble scene's clock exceeds the VO tail (the floor wins over a 2.9s truncation), the floors only EXTEND (no clock shrinks), the legacy caller (no geometry) keeps the byte-identical truncating shape, an AUTHORED clock stands senior. |
| The evidence | `scripts/wb-p3-overflow-evidence.mts` | The unfitted narrative project rendered with SIMULATED short VO (2.5s silent WAVs — the truncation shape), probed at the settled frame with the camera-exact zones. |

## 3. The gates (this exact tree)

| Gate | Result |
|---|---|
| `test:whiteboard-narrative` | **29 / 29 PASS** |
| Unit battery | **1150 / 1150 PASS** |
| Frozen P2-0 baseline re-render | **BYTE-IDENTICAL** (`19b3eb81…`) — the authored-seniority law proved on the bytes: the corpus's clocks stand, the floors never moved them. (An intermediate build that floored authored clocks DIVERGED the baseline — the receipt records the honest correction: authored ink is senior.) |
| typecheck + lint | 0 / 0 |

## 4. The delivered-pixel evidence (the real pipeline, twice, with VO)

| Check | Receipt |
|---|---|
| The clocks | the ensemble scene: legacy **2.9s** (truncation) → delivered **14.9s** (the ink floor); every delivered clock ≥ its legacy delivery |
| §the cast | 82,786 ink-class pixels in the cast union's camera-exact screen rect — the WHOLE cast fully drawn under a short VO (the Phase 1 finding's half-drawn receipt, closed) |
| progressiveShare | 100 % × 3 scenes |
| Determinism | scene-1 BYTE; scenes 2–3 within the parity law's own budget (the fractional-camera AA class) — recorded honestly |
| Settled frame | `validation/wb-p3/frames/ensemble-settled.png` (media gitignored; the compact manifest committed) |

**VERDICT: PASS.** Manifests: `docs/baselines/wb-p3-overflow-evidence-2026-12-05.json`, the frozen
check receipt unchanged from Phase 1's (`19b3eb81…` identical).

## 5. What remains honest

1. An AUTHORED clock shorter than its ink still truncates — deliberately (the author's intent is
   senior; the frozen corpus's byte law depends on it). The scaffold's clock-fit law writes honest
   floors as AUTHORED clocks at the planner seam, so the product path is covered; hand-authored
   docs keep their tuned clocks. A QC-level WARN (authored < floor) is future polish, not a
   correctness gap.
2. The hand/eraser/camera behaviors themselves are unchanged — the frame evidence showed them
   completing correctly on the delivered clocks (the corpus's own receipts + this phase's settled
   frames); the failure was the CLOCK, now lawful.
3. The human blind votes stay PENDING (the honesty law — Phase 4 owns the program).

## 6. Phase 3 exit gate

| Criterion | Status |
|---|---|
| The beat overflow made EXPLICIT and lawful at the render seam | **PASS** |
| Authored intent senior; the frozen baseline byte-identical | **PASS** |
| The whole cast lands under a short VO on the delivered pixels | **PASS** |
| Regressions green (1150 unit + the narrative battery 29) | **PASS** |
| Frame-evidence discipline (only the frames moved the law; no speculative polish) | **PASS** |

**PHASE 3 EXIT GATE: PASS.** Phase 4 (the quality measurement and the blind-evaluation program)
may begin.
