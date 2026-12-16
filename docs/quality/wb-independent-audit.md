# WB Independent Source-Level Audit — Agent 2 (Principal Research & Quality Assurance)

- **Date:** 2026-12-16
- **Auditor:** Agent 2 — independent of Agent 1's production-engine program; no file on Agent 1's branches was modified.
- **Audit surface:** `main` @ `00b19bb6`, `integration/wb-unified-2026-12-15` @ `6b11e2dc` (tree `d2558f5b…`, PR #116), `backup/wb03a-registered-ink-recovered-2026-12-16` @ `2d2db237`, `backup/wb03b-drawing-performance-recovered-2026-12-16` @ `7e49b028`, `bench/wb-educational-composition-2026-12-16` @ `5142d54f`, `feat/m2-hand-mass-law-2026-12-14` @ `8f3d83b9`, `feat/m1-p1-stroke-refinement-2026-12-14` @ `5fa54bd2` (+ M1-C head `822b5a84` on the stacked branch), `audit/m1c-acceptance-2026-12-15` @ `69d744a`.
- **Method:** source read at pinned blobs (git hash-object cross-checked), committed evidence artifacts opened (receipts, contact sheets), remote PR/issue/CI records read via API. Evidence classes: `SOURCE_VERIFIED` (read at exact blob), `TEST_VERIFIED` (executed this session or re-derived by execution of committed scripts), `RENDER_VERIFIED` (rendered artifact inspected), `RECORD_VERIFIED` (committed receipt read; not re-executed), `NOT_VERIFIED`.
- **Companion documents:** [`wb-acceptance-matrix.md`](wb-acceptance-matrix.md) (rubric scores), [`../research/wb-reference-license-matrix.md`](../research/wb-reference-license-matrix.md), [`../research/wb03c-registration-specification.md`](../research/wb03c-registration-specification.md), [`../research/wb-professional-production-roadmap.md`](../research/wb-professional-production-roadmap.md).

---

## 1. Executive verdict

The engine's **engineering contracts are strong and honest** (typed refusal vocabulary, byte-fidelity law, capability-evidence accounting, one-scheduler law), but the **professional production path is not yet assembled**. Five structural facts define the current state:

1. **The production trace path on `main` still carries the Zhang–Suen sub-1 condition defect** (`trace.ts:415` — the second deletion conjunct is `P8·P2·P4` (≡ `P2·P4·P8`) where the CACM 1984 paper requires `P4·P6·P8`) **plus the premature-convergence inner break** (`trace.ts:426`), and **ships neither the Guo–Hall safeguard nor the canonical thinning**. The M1-C safeguard merged only into the M1 feature branch (PR #106 → `feat/m1-p1-stroke-refinement-2026-12-14` @ `5fa54bd2`, head `822b5a84`); `main`'s `trace.ts` is still blob `ee5bd5d8`. This audit's self-contained probe (`scripts/wb-audit-contract-probe.mts`) **independently re-derives the frozen divergence set from published math this session: 6/256 single-decision configs `124, 126, 199, 207, 231, 252` — exactly the set WB-02A froze**, with the converged-image divergence class (14/256, WB-02A record) following from the iteration dynamics. Every traced upload on the default path therefore draws from the defective skeletonizer, and the 2-px antialiased-diagonal collapse class remains in production. `SOURCE_VERIFIED` + `TEST_VERIFIED` (probe executed this session).
2. **The hand visual-mass law (M2) is absent from every integration surface.** The scaffold default remains `WB_HAND_SCALE_DEFAULT = 1.8` (`whiteboard-planner.ts:941`) on main, on the integration candidate, and on the recovered WB-03B checkpoint. The M2 branch measured the production consequence: visible hand span **41.9–64.6 %** of frame min-dimension at real draw points and occlusion of completed ink up to **28.53 %** against the ≤ ~22 % gate (PR #104 body, receipt `docs/whiteboard/benchmarks/m2-hand-quality-2026-12-15/receipt.json`). This auditor re-confirmed the occlusion visually on the committed WB-01 contact sheets (§6.2). `RENDER_VERIFIED`.
3. **The recovered WB-03A/WB-03B bundles are real, substantial and correctly wired at the compile/compose seams — but they are a divergent line of work** that contains neither WB-02A nor WB-02B (the WB-03 branches descend from `main @ 00b19bb6`; PR #116's integration tree and the WB-03 trees are disjoint), and **the capacity scheduler's central typed deliverable is computed and then discarded in production** (`beat-plan.ts:1255` returns `.events` only). `SOURCE_VERIFIED`.
4. **Parity claims can pass without pixel evidence, and the strongest parity seam (narration-driven clocks + premium camera laws) is pixel-unverified** (`parity.ts:293`, `scripts/wb-preview-parity.mts:146/206`; two different duration meters across the preview/export seam). `SOURCE_VERIFIED`.
5. **The composition/camera seam is genuinely fixed** (WB-01's Phase-0 finding repaired: `cameraArrivalHold`/`cameraDistanceTravel` now flow from `render.ts:926` and `wb-canvas.tsx:260` through `camera-director.ts:429–430`), and the WB-INTEGRATION-02 composition defect was correctly determined to be a benchmark-fixture root cause (241 % oversubscription + a silent clamp), **not** an engine defect — but the engine-side fail-fast guard for authored overlapping placements that that determination recommends is still **not implemented**. `SOURCE_VERIFIED` + `RECORD_VERIFIED`.

**Bottom line:** no milestone below is "blocked" in the sense of needing new invention — WB-02A/02B, M2, M1-C, WB-03A/03B and the parity/workflow repairs are all *implemented somewhere* but *not assembled anywhere*. The production blocker is assembly and gate-honesty, not capability.

---

## 2. Capability status ledger (implemented / configured / applicable / executed / verified)

Legend: **I** = implemented at some pinned ref · **C** = configurable in the resolved contract · **A** = applicable on the audited workload · **E** = executed (capability evidence counts) · **V** = independently verified this audit. Absence of any letter means that state does not hold.

| # | Area | I | C | A | E | V | Pinned evidence |
|---|---|---|---|---|---|---|---|
| 1 | Production admission contract (`admitWhiteboardProductionConfig`) | I@6b11e2dc | I | I | I | V | `render.ts:706`; refusal before any Playwright launch; battery 113 checks (RECORD_VERIFIED) |
| 2 | Canonical JSON + production identity hash | I@6b11e2dc | I | I | I | V | `production-identity.ts` (canonical serialization, SHA-256 identity) |
| 3 | Capability-evidence accounting (configured/applicable/executed) | I@6caded36 (WB-01) | I | I | I | V | WB-01 receipt: 13/13 configured, 12/13 applicable, 11/13 executed on the house workload |
| 4 | Legacy Zhang–Suen trace (condition bug + premature convergence) | I@00b19bb6 — **defective** | — | — | — | **V (bug re-confirmed)** | `trace.ts:415,426`; blob `ee5bd5d8` |
| 5 | Guo–Hall skeleton safeguard (M1-C) | I@822b5a84 **branch-only** | — | — | — | RECORD_VERIFIED | PR #106 body; 35/35 battery; absent from main, integration, WB-03 trees |
| 6 | Canonical thinning ZS/GH + topology evaluation (WB-02A) | I@2b24700d→6b11e2dc | opt-in only | — | — | RECORD_VERIFIED | `trace-experimental.ts:311 L` in integration tree; **no production call site** |
| 7 | Junction-aware graph extraction (WB-02B) | I@6b11e2dc | opt-in | — | — | RECORD_VERIFIED | `skeleton-graph/` 10 modules; 25-pin battery 25/25; strokes 58→8 (house) |
| 8 | Registered ink representation + compose path (WB-03A) | I@2d2db237 | I | — | — | V | `registered-ink.ts:637 L`; loud throws at `assets.ts:1002–1011`; **no producer** — assets are hand-authored only |
| 9 | Registered-ink **coverage certification** | I@7e49b028 benchmark-only | — | — | — | V | `registered-ink-certify.ts:504` called only from `scripts/`; sub-95 % coverage renders unflagged |
| 10 | Photo-hand raster + pen-tip registration (WB-03B) | I@7e49b028 | I | — | — | V | `photo-hand-raster.ts:69–72` (nibPx→HAND_TIP); vector photo-hand on main `RENDER_VERIFIED` (contact sheets) |
| 11 | Hand visual-mass law + occlusion lens (M2) | I@8f3d83b9 **branch-only** | law present, **default 1.8 everywhere** | — | — | RECORD_VERIFIED + V | PR #104; measured 41.9–64.6 % span vs ≤22 % gate |
| 12 | Natural velocity LUT + motion profiles (WB-03B-R) | I@7e49b028 | I | — | — | V | `timing.ts:138–301` |
| 13 | Capacity-aware scheduling (WB-03B-S) | I@719ab357 | gated to unreleased profile `whiteboard-wb03bs-capacity-v1` | — | — | V | `schedule-capacity.ts:842 L`; wired `beat-plan.ts:886`; **report dropped at `:1255`** |
| 14 | Hand exit behavior (glide) | I@7e49b028 | I | — | — | V | `timing.ts:1986–2003` |
| 15 | Camera direction (arrival hold, distance travel) | I@6caded36→6b11e2dc | I | I | I | V | `camera-director.ts:429–430`; call sites `render.ts:926`, `wb-canvas.tsx:260` |
| 16 | Narration clock coupling (VO→beat budget) | I@00b19bb6 | I | I | I | V | `timing.ts:141` (`voMs + 350`); ffprobe at `render.ts:686` |
| 17 | Voice anchors (ASR word ladder) | I@00b19bb6 | opt-in flag | — | — | V | `voice-anchors.ts:195–289`; `anchors-service.ts:63` |
| 18 | Preview↔export parity (pixel) | I@6b11e2dc | I | harness only | — | V (gap found) | `parity.ts:79–156` real; `parity.ts:293` pixel-less pass; battery never rides narration/camera laws |
| 19 | Workflow coordinator (staged, honest stops) | I@00b19bb6 | I | I | I | V | `workflow-coordinator.ts:124–256`; stops `wb_awaiting_*`; **audio fallback masks no-narration** (`:224–227`) |
| 20 | Handwriting (Caveat outline glyph table) | I@00b19bb6 | I | ASCII only | — | V | `glyphs.ts:1–13` (outline, not centerline); ASCII 0x20–0x7E only |
| 21 | Math notation / electrical symbols / scientific diagrams | **absent** | — | — | — | — | No KaTeX/MathJax-class surface anywhere in the lane |
| 22 | Authored-placement collision guard | **absent** | — | — | — | V (defect class demonstrated) | `phase4-defect-replay.json`: 241 % oversubscription shipped unflagged |

Notes on the C/E columns: the WB-01 capability ledger's per-scene "configured/applicable/executed" semantics are honest for *rendered* capabilities — but as §4.3 shows, the same ledger **cannot see a dropped typed verdict**, so "executed" rows can coexist with a refused schedule. That ledger needs a verdict channel (issue 3).

---

## 3. Findings — pinned defects

Severity: P0 = blocks professional production · P1 = wrong or silently-degraded behavior on a real path · P2 = quality/robustness debt. Every finding names exact source SHA(s), file:line, and the branch surface where it holds.

### F-1 · P0 — Production skeletonizer carries the known Zhang–Suen condition bug; the two remediations (safeguard, canonical route) are merged nowhere the production path reaches

- **Source:** `main @ 00b19bb6`, blob-verified `trace.ts = ee5bd5d8c4a2da1f559939bca42961f0ffb1217e`.
- **Location:** `src/lib/ibismuh/whiteboard/trace.ts:415` (`if (p2 * p4 * p6 !== 0 || p8 * p2 * p4 !== 0) continue;` — sub-1's second deletion conjunct is `P8·P2·P4` (≡ `P2·P4·P8`), canonical is `P4·P6·P8`) and `:426` (the subiteration loop's inner `break` ends the whole cycle when sub-1 alone deletes nothing, skipping a sub-2 that could still delete — the premature-convergence defect).
- **Decision-table precision:** because deletion is conjunctive (BOTH products zero), the divergence class is two specific corner configurations: `(P2,P4,P6,P8) ∈ {(1,1,0,1), (0,1,1,1)}` — under the shared `b∈[2..6] ∧ a==1` gate this yields exactly **6/256 single-decision divergent configs `124, 126, 199, 207, 231, 252`**, which this audit's probe reproduces from the published predicates (independent re-derivation, matching WB-02A's frozen set byte-for-byte); the 14/256 converged-image set (WB-02A record) follows from these decisions + the premature break across iterations.
- **Cross-surface:** the M1-C fix is only at `fix/m1c-skeleton-safeguard-2026-12-14` head `822b5a84` (merged into the M1 feature branch via PR #106; 822b5a84 is not an ancestor of main); the canonical engine is only at WB-02A/02B (opt-in `trace-experimental.ts`, `skeleton-graph/`); **no open integration tree contains a corrected production trace path** (PR #116 explicitly leaves `trace.ts` byte-untouched at `ee5bd5d8`).
- **Expected behavior:** canonical Zhang–Suen deletion conditions per CACM 1984 (or the arbitrated Guo–Hall alternative for the collapse class).
- **Actual behavior:** 6/256 single-decision configs diverge from canonical (probe-verified this session; exact set matches the frozen record); 14/256 converged-image configs differ (WB-02A record); 2-px antialiased diagonals trace to zero strokes (throws) or collapse; the antialiased-diagonal class is unfixed on every reachable production surface.
- **Evidence:** `SOURCE_VERIFIED` (this session, blob re-hash + line read); M1-C audit record `docs/whiteboard/investigations/m1c-canonical-skeletonization-audit-2026-12-14.md`; WB-02A PR #109 §1 (decision tables).
- **Corrective implementation:** land PR #114 first (it repairs main's red), then either (a) the +10-line optional wiring of the canonical route into `trace.ts` behind the frozen byte-identity pins (WB-02A §10b), with the M1-C Guo–Hall safeguard stage 3.5 from `822b5a84` re-applied and re-batteried; the two changes must land together as one reviewed sequence since they touch the same stage.
- **Acceptance test:** the ZS decision-table probe (see `scripts/wb-audit-contract-probe.mts` on this branch) reports 0/256 divergence on the production blob (it currently reports the 6/256 set); `test:whiteboard-trace` 31/31 byte-identical for refine-off pins; the four-arm geometry pins from PR #108 (`assertFourArmGeometry`) applied to the production route.

### F-2 · P0 — The hand occlusion gate is failed by the default scaffold at every audited surface

- **Source:** `whiteboard-planner.ts:941` (`export const WB_HAND_SCALE_DEFAULT = 1.8;`) — identical bytes on main, integration, and WB-03B head. M2's law exists only at `feat/m2-hand-mass-law-2026-12-14` @ `8f3d83b9` (PR #104 open, additive-absent by design).
- **Measured consequence (M2 receipt, production applier, 18 measured draw-point frames × 3 scales, 72 assertions):** at baseline 1.8 the visible hand span is **41.9–64.6 %** of frame min-dimension; occluded completed ink up to **28.53 %** (p5, 104 elements); candidates 0.65/0.55 measured **12.8–19.8 %** span and **≤ 5.77 %** occlusion. The gate interpretation (literal 25.82 % vs crop-adjusted 21.69 % at 0.65) is deliberately pending decision — nothing here re-litigates it.
- **Visual confirmation (this audit):** the committed WB-01 contact sheets show the photo hand's fist+wrist+forearm covering large fractions of already-drawn ink in mid-draw frames (e.g. variant B, tree-draw frame). `RENDER_VERIFIED`.
- **Expected:** whole-asset hand mass ≤ ~22 % of frame min-dim at draw points (M4 critical gate), per the M0 audit's uncompensable-gate law.
- **Actual:** the default ships 1.8 on every reachable surface; no failure is surfaced to the user (no QC lens wired into `qc.ts`).
- **Corrective implementation:** merge PR #104 (the law + lens, additive-absent preserved), then the operator records the gate-interpretation decision commit, then the one-line flip of `WB_HAND_SCALE_DEFAULT` (the flip is deliberately reviewable), then the central QC-matrix + `qc.ts` emission promotion.
- **Acceptance test:** `test:whiteboard-hand-mass-law` (75 pins) green at the flip head; a rendered re-measure of the WB-G fixtures at the new default under 22 % (both readings) recorded in the QC receipt; Appendix B human review recorded.

### F-3 · P1 — WB-03B-S capacity scheduler: the typed feasibility contract is computed and discarded in production; three un-modeled behaviors ship silently

- **Source:** `backup/wb03b-drawing-performance-recovered-2026-12-16 @ 7e49b028` (also at `719ab357` for the scheduler itself).
- **Locations & defects:**
  1. `src/lib/ibismuh/whiteboard/beat-plan.ts:1255` — `return beatSceneEventsWithReport(...).events;` — both production call sites (`render.ts:944`, `wb-canvas.tsx:259`) consume events only, so `MOTION_CEILING_EXCEEDED` / `OBSERVABILITY_FLOOR_BREACH` verdicts never reach any production receipt or capability row. Compounding: `production-config.ts:578–582` computes `executionCount: laws.capacityAwareScheduling && drawEvents.length > 0 ? 1 : 0` — a *law-flag* count that reads as "executed" even when the scheduler's typed verdict is a conflict.
  2. `beat-plan.ts:954–955` — when negotiation floors overflow the window, production silently re-clamps each duration to the remaining clock (floor 1 ms) and re-bases `tCap += dur + gaps` for every later stroke — a cascade `negotiateWindow` never types (its §6 contract says overflows ride the presentation hold).
  3. `beat-plan.ts:1342` — `sceneRequiredClockMs` hardcodes `const fps = 24` while the live path honors `capacityOptions?.fps` (`:887`, `:1183`) — the required-clock floor diverges from production observability floors at non-24 fps.
  4. `schedule-capacity.ts:460–461` — inter-beat idle (narration pauses, key changes) is counted into `penUpTravelMs` / `requiredDrawingTimeMs` because the travel sum has no key guard while the duration does.
- **Expected:** the §6 header law ("TYPED, NEVER SILENT") holds on production renders; capability rows carry the scheduler verdict; required-clock floors use the project fps; travel sums exclude cross-key gaps.
- **Actual:** verdicts exist only in benchmarks (`wb03bs-benchmark.mts`, `test-whiteboard-wb03bs-capacity.mts`); production receipts are clean regardless.
- **Corrective implementation:** thread the report through `beatSceneEvents` (additive optional field or a parallel `choreographyReport` map keyed by scene id, mirroring the receipts-on-render-result channel), surface the verdict in `capabilityEvidenceForScene`, delete the dead `ceilingFloorMs` export or wire it, pass `fps` into `sceneRequiredClockMs`, and add the key guard at `schedule-capacity.ts:460`.
- **Acceptance test:** a battery pin that renders (not just compiles) a scene whose negotiation conflicts, and asserts the production receipt carries the typed conflict + the capability row is not "executed" while refused; a fps=30 required-clock pin.

### F-4 · P1 — WB-03A/03B registered ink: certification is benchmark-only, no producer exists, and one receipt metric is fake-precision

- **Source:** `2d2db237` → `7e49b028`.
- **Locations:** `registered-ink.ts:637 L` (typed validation, loud throws at `assets.ts:1002–1011`, compose branch `wb-page.ts:239–242` — genuinely wired); `registered-ink-certify.ts:504` (`certifyRegisteredInk` called only from scripts); `registered-ink-certify.ts:397–398` (`void registrationError;` discards the computed px deviation; the reported value at `:276–277`, `:491` is binary 1/0 — the docstring at `:177–179` claims measured px deviation); `whiteboardDrawingModeOf` (`registered-ink.ts:635`) has zero callers.
- **Expected (per the milestone's own spec):** automatic artwork registration producing guide data (WB-03C), with coverage certification enforced at admission; precise registration-error measurement.
- **Actual:** the representation consumes hand-authored guides; no production call site *produces* a `registeredInk` document; an asset whose guides cover < 95 % of its ink renders unflagged; the certify receipt's "registration error 1px" is a binary mismatch flag, not a measurement.
- **Corrective implementation:** measure and report the real px deviation (it is already computed at `:397` — stop discarding it); enforce coverage certification in the load path behind the existing typed refusal vocabulary; build WB-03C (the producer) per [`wb03c-registration-specification.md`](../research/wb03c-registration-specification.md).
- **Acceptance test:** battery pin with a 70 %-coverage guide asset → typed refusal with the real deviation number in the message; WB-03C's own §8 battery.

### F-5 · P1 — Parity law: a parity claim can pass with zero pixel evidence, and the pixel harness never exercises narration clocks or premium camera laws

- **Source:** `integration/wb-unified-2026-12-15 @ 6b11e2dc` (all lines byte-verified this session).
- **Locations:**
  1. `src/lib/ibismuh/whiteboard/parity.ts:293` — `const pixelPass = pixels ? pixels.pass : true;` — a config-only call yields `claim: "pass"`; the unit battery pins only the fail side (`test-whiteboard-wb01-production-contract.mts:686–687`).
  2. `scripts/wb-preview-parity.mts:146–151` — the harness renders **without `voFiles`/`asrAnchors`** and builds events with anchors `undefined` (`:202`), so the anchors/spoken-window seam is pixel-unverified.
  3. `scripts/wb-preview-parity.mts:206` — `effectiveCameraKeys(..., { assetTags })` omits `carryRect`/`laws` vs the production shape (`render.ts:926`, `wb-canvas.tsx:260`) — the exact drift the Phase-0 comment at `render.ts:923–925` warns about, now present in the harness itself.
  4. Two duration meters across the seam: preview GET route reads WAV header math (`route.ts:121–122`) vs export ffprobe (`render.ts:686–687`); a failed ffprobe silently drops the scene to the word-rate estimator (`:686–687` return null → estimator at `render-kernel/text.ts:74–77`, `WORDS_PER_SEC = 2.6`) with no receipt field.
  5. `anchors-service.ts:164` computes its clock via `estimateProjectFrames(project, voMsBySceneId)` **without geometry** (render passes `preflightGeometry` at `render.ts:725`), so anchor windows can clamp to a different clock than the render's.
  6. `wb-canvas.tsx:227–228` — the continuous-board carry clock omits `inkFloorMs` (render side uses the ink-floored scene clock), so carried ink can resolve on different clocks in preview vs export.
- **Expected:** "preview ≡ export" is a measured claim; parity without pixels abstains or fails; both surfaces use one duration meter and one clock law.
- **Actual:** a passing config-only parity claim is expressible; narration-driven and camera-lawed seams are untested at pixel level; two clocks exist.
- **Corrective implementation:** (a) `parity.ts` — absent pixels ⇒ `claim: "abstain"` (or fail when the caller declares a pixel claim); (b) feed `voFiles`+`asrAnchors` and a premium-laws scene into the parity harness, pass `{ assetTags, carryRect, laws }` at `:206`; (c) one duration meter (ffprobe in the GET route, or header math in render, plus a probe-failure receipt field `voProbeFailed: true`); (d) pass geometry into `anchors-service.ts:164` and `inkFloorMs` into `wb-canvas.tsx:228`.
- **Acceptance test:** battery pin asserting a config-only parity call yields "abstain"; a narrated premium-laws parity run with `parityVerdict` receipts in the evidence bundle; a clock-parity pin comparing the GET route and ffprobe on one fixture WAV.

### F-6 · P1 — Two WB-03B edits silently change behavior on **existing, released** tiers

- **Source:** `7e49b028`.
- **Locations:**
  1. `timing.ts:1475–1492` — `premiumHandTilt` rewritten from `deg · f.gain` to the wrap-safe sway `90·sin(2rad)·f.gain`. The math fix is correct (the raw-heading lean spun the wrist through 2·maxDeg at ±180° wraps — a genuine §7 defect), but `whiteboard-premium-v1` ships `poseFamilies: true` (`quality-profile.ts:221`), so **every existing premium render's wrist tilt changes** without that tier's review.
  2. `storyboard.ts:479` — `sceneDurationMsMax: 900_000` (was `120_000` on main) — the validator wall moved 7.5×; scenes previously refused now admitted. The comment justifies it against the render frame budget, but no tier review recorded the change.
- **Expected (repo law):** changes to a released tier's rendered behavior ride a deliberate re-baseline with rendered evidence (the G3/`ae8a4537` precedent).
- **Actual:** both ride inside the WB-03B-S delivery commit.
- **Corrective implementation:** split the two changes into their own commits with (1) a premium-tier wrist-tilt rendered comparison (before/after on the house workload + a circular-guide fixture), and (2) a validator-wall note in the release gate; or gate the sway behind the new tier until reviewed.
- **Acceptance test:** rendered before/after receipt for the tilt change; a storyboard pin for the 900 s wall decision; `test:whiteboard-quality-profile` pins updated deliberately.

### F-7 · P2 — Narration clock constants and swallowed anchor failures are invisible

- **Locations:** `timing.ts:141` (`Math.round(voMs + 350)` — an undocumented 350 ms tail; also the estimator path runs when ffprobe fails); `render.ts:686–687` (failed probe → estimator, no receipt field); `anchors-service.ts:77–81` (bare `catch {}` per scene); `voice-anchors.ts:202–203` (`catch { return null; }`); `render.ts:1206–1207` (`catch { narrationAlignment = null; }`).
- **Expected:** named constants with unit pins; probe failure visible in receipts; per-scene anchor degradation recorded, not swallowed.
- **Corrective implementation:** `WB_NARRATION_TAIL_MS = 350` with a comment tying it to a measured mouth-shut margin; add `voProbeFailed`/`anchorsDegraded` fields; log-and-continue with recorded reasons instead of bare catches.
- **Acceptance test:** unit pins on the constant; a receipt field pin when probe fails on a corrupt fixture WAV.

### F-8 · P2 — Authored placements that mathematically cannot compose render unflagged

- **Source:** the WB-INTEGRATION-02 determination (`bench/wb-educational-composition-2026-12-16` @ `5142d54f`, `phase4-defect-replay.json`): five 200×200 assets at scale 5 = 1000×1000 px boxes = **241 %** of board area; the benchmark's `Math.max(20, Math.min(width - 20 - w*scale, intended))` clamp silently packed the band; `wb-page.ts` `composeScene` honored the placements exactly; the engine was exonerated.
- **Gap:** the determination itself records "an engine-side fail-fast guard for authored overlapping placements is recorded as a follow-up suggestion, NOT implemented." An authored project can still ship an unreadable overlap pile today.
- **Corrective implementation:** WB-05's collision-prevention gate (see [`wb-professional-production-roadmap.md`](../research/wb-professional-production-roadmap.md) §WB-05): pairwise OBB separation check at `storyboard.ts` validation with the typed refusal vocabulary; `advisory` for authored (non-zero correction intent) vs `blocking` for scaffold-produced boards.
- **Acceptance test:** the 241 % fixture repro as a battery pin — refusal with the offending-pair table; the corrected v2 benchmark (`wb-educational-benchmark-v2.mts`) as the pass-side pin.

### F-9 · P2 — Workflow audio fallback misdescribes itself

- **Location:** `workflow-coordinator.ts:224–227` (audio stage marked READY_FOR_REVIEW with `fallback: true` when no narration exists) vs `workflow.ts:228` ("narration timing estimated from word anchors") — with no WAV, `sceneVoiceAnchors` returns null and timing is the plain word-proportional estimator, not anchors.
- **Corrective implementation:** reword the contract note; add an explicit `noNarration` outcome so the review stage shows "no narration audio exists" rather than an anchor estimate.
- **Acceptance test:** workflow battery pin on the no-VO path asserting the new outcome.

### F-10 · P2 — Editor/preview hardcode-couplings and dead exports

- `beat-plan.ts:936` — `beatStart = Math.max(beat.startMs, prevCapacityBeatEnd, 400)` hardcodes `400` (== `LEAD_IN_MS`, `timing.ts:55`) — export the constant; `schedule-capacity.ts:225` `ceilingFloorMs` has zero callers; `registered-ink.ts:635` `whiteboardDrawingModeOf` zero callers; the legacy 30 ms floor survives at `beat-plan.ts:1114/1130` although the capacity docs say it is retired (still producible on all non-capacity tiers).

---

## 4. False-positive / silent-fallback inventory (the "green ≠ good" class)

| Pattern | Where | What is masked |
|---|---|---|
| Law-flag counting read as execution | `production-config.ts:578–582` | a refused/conflicted schedule renders with a clean capability row (F-3) |
| Report-dropping wrapper | `beat-plan.ts:1255` | every typed scheduler verdict (F-3) |
| Pixel-less parity pass | `parity.ts:293` | "pass" claim with no pixel evidence (F-5) |
| Probe-failure → estimator | `render.ts:686–687` | narration clock silently word-rate estimated (F-5/F-7) |
| Bare per-scene catches | `anchors-service.ts:77–81`, `voice-anchors.ts:202–203` | anchor degradation invisible (F-7) |
| Silent clamp of impossible layouts | the defective benchmark driver (exonerated engine) | 241 % oversubscription shipped as "rendered fine" (F-8) |
| Coverage uncertified at load | `registered-ink-certify.ts` script-only | sub-95 % guides render unflagged (F-4) |
| Fake-precision receipt | `registered-ink-certify.ts:397–398,276–277` | "1px" binary flag presented as measured deviation (F-4) |
| Fallback-shaped stage outcomes | `workflow-coordinator.ts:224–227` + `workflow.ts:228` | "word anchors" claimed where no anchors exist (F-9) |
| Byte-identity tests over synthetic-only fixtures | M1-C Phase 1 finding (owner's 3 SVG fixtures absent) | held-out generality not demonstrated for the collapse class |

This inventory is the direct answer to the audit mandate "distinguish implemented, configured, applicable, executed and verified": every row above sits at **implemented + configured** but fails **executed-and-verifiable** on at least one production surface.

---

## 5. What is NOT a defect (verified, to prevent re-litigation)

1. **The compose seam math.** `wb-page.ts` `composeScene` translate/rotate/scale in board space was exonerated by the WB-INTEGRATION-02 replay with per-asset box matching; camera framing was exonerated in the same replay (empty keys, static framing).
2. **The camera-law wiring.** The WB-01 Phase-0 finding (director implemented, no call site passed `cameraArrivalHold`/`cameraDistanceTravel`) is **fixed** at the integration tree (`camera-director.ts:429–430` ← `render.ts:926` ← `wb-canvas.tsx:260`); author keys stay senior (`camera-director.ts:658`); hand-inside-camera group + zoom compensation hold (`wb-page.ts:293/297/489`).
3. **The one-scheduler/one-clock law.** `timing.ts`/`beat-plan.ts` remain the sole timing authority; choreography still carries order only; the P2B byte-identity gates hold on the integration tree.
4. **The workflow approval boundary.** No auto-approve exists; READY_FOR_REVIEW vs APPROVED is enforced by the store (`workflow-store.ts:516`); async render stops are honest (`wb_awaiting_*`).
5. **The composition-defect root cause.** Determination of "benchmark fixture, not engine" is correct (arithmetic: 5 × 1000×1000 px on a 2.07 Mpx² board; the clamp table matches the rendered boxes).

---

## 6. Visual quality audit (Phase 2 summary — full rubric in the acceptance matrix)

### 6.1 Inspected artifacts (committed, opened this session)

| Artifact | Surface | What was inspected |
|---|---|---|
| `docs/demos/wb01-production-contract/variant-{a,b,c}/contact-sheet.png` (1920×810 each, 12 frames) | integration tree | full sheets + 2 zoomed crops |
| `variant-b/receipt.json` + `metrics.json` (576 frames, mp4 sha `4c1d47a2…`, 12,204,871 B) | integration tree | capability ledger + resolved laws |
| `docs/demos/wb02a-canonical-thinning/videos/README.md` + `docs/demos/wb02b-graph-extraction/videos/README.md` | integration tree | render receipts (4-variant equal-duration renders; MP4 bytes ride the channel-limited replay — **not** re-inspected visually) |
| `docs/demos/wb-educational-composition-fix/README.md` + `phase4-defect-replay.json` | bench branch | the defective composition + its root-cause arithmetic |

### 6.2 Observations (evidence-backed)

1. **Drawing authenticity:** roof-first → body → door/window → tree → sun → label ordering is sensible; strokes are clean single-subpath centerlines; the label renders in the Caveat handwriting face. **But the glyph draw is outline-fill, not centerline pen strokes** — text appears as filled letterforms rather than stroke-written characters, which reads well at this scale but is not authentic handwriting motion (WB-04 scope).
2. **Hand realism & occlusion:** the vector/raster photo hand is well-registered (marker tip lands on active stroke ends across frames) and leans correctly; **the dominant defect is scale** — at 1.8 the fist+wrist+forearm covers roughly half the frame width in mid-draw frames and routinely sits over drawn ink, exactly matching the M2 measured 41.9–64.6 % span. A viewer sees the hand erase attention from the subject repeatedly.
3. **Motion continuity / camera:** static framing with arrival holds; no jitter visible across the 12-frame sheets; zoom behavior not pixel-verified (F-5).
4. **Handwriting:** blue Caveat label "Our New Home" is legible at 1080p; ASCII-only surface; non-ASCII falls back to the marker wipe (T09 gap stands).
5. **Composition:** the house workload composes acceptably (subject left, tree right, sun top-right); the educational five-asset workload demonstrates the composition failure mode when sizes are wrong (241 % oversubscription) — the engine needs the collision gate (F-8).
6. **Comparison to public VideoScribe/Doodly examples** (behavior-level, per the M0 registry law): reference products draw with a hand sprite that occupies a visibly smaller fraction of the board, animate fill regions with brief shading passes, and treat text as stroke-written or wipe-revealed. The largest measured gaps for this engine: hand scale (F-2), fill/shading guidance (WB-03C), and stroke-written text (WB-04).

### 6.3 Score summary (1–5 rubric; full definitions and per-evidence notes in `wb-acceptance-matrix.md`)

| Dimension | Score | Gate target | Status |
|---|---|---|---|
| Illustration quality | 3.0 | ≥ 4.0 | **FAIL** (no fill/shading guides; library-only surface) |
| Drawing authenticity | 3.5 | ≥ 4.0 | **FAIL** (authentic outlines; outline-fill text; binarization class open) |
| Stroke ordering | 4.0 | ≥ 4.0 | PASS at benchmark scope (choreography off in the house baseline; graph route not wired to production) |
| Hand realism & occlusion | 1.5 | ≥ 3.5 | **FAIL — P0** (F-2) |
| Motion continuity | 4.0 | ≥ 4.0 | PASS (single clock; no jitter; camera pixel-unverified) |
| Handwriting | 2.5 | ≥ 4.0 | **FAIL** (outline-fill, ASCII-only, no equations) |
| Visual storytelling | 2.5 | ≥ 4.0 | **FAIL** (no semantic composition engine; educational fixture failure demonstrated) |
| Composition | 2.5 | ≥ 4.0 | **FAIL** (works when authored correctly; no guard when not) |
| Camera direction | 3.5 | ≥ 4.0 | BORDERLINE (wiring fixed; pixel verification gap F-5) |
| Narration synchronization | 3.5 | ≥ 4.0 | BORDERLINE (measured clock + anchors exist; 350 ms tail undocumented; estimator substitutions silent) |
| Final artwork presentation | 3.5 | ≥ 4.0 | BORDERLINE (clean finals; no fill/shading or final polish pass) |

No existing numerical acceptance target is weakened by this audit; every gate above keeps its original threshold and is shown failing it.

---

## 7. Agent-1 integration verification (Phase 5, first pass)

- **PR #116 (`6b11e2dc`, tree `d2558f5b`)** — the WB-02A+02B content is present and coherent (52 files, +13,154/−2 vs main); `trace.ts` byte-untouched; the single dedupe commit is correct. **Verified.** The candidate does NOT contain: M1-C safeguard, M2 hand law, WB-03A/03B, the collision guard, the parity repairs (F-1/F-2/F-3/F-4/F-5).
- **WB-INTEGRATION-02 (`bench/…-2026-12-16` @ `5142d54f`)** — the composition determination is arithmetically sound and the corrected benchmark's fail-fast guard is the right antidote; the branch touches no engine file. **Verified.**
- **Recovered WB-03 bundles** — both backup branches are real (2d2db237 → 60bc5557 → …; 200c941e → f50a0c4f → a50e4023 → 719ab357 → 7e49b028) and match the lineage the WB-03 stop condition recorded. **Verified.** The remaining blocker is not availability but **assembly**: WB-03 must be rebased/merged onto the WB-01+02 tree with F-3/F-4/F-6 resolved, and the operator must review the two released-tier behavior changes.
- **Checkpoints inspected:** `6b11e2dc`, `5142d54f`, `2d2db237`, `7e49b028`, `8f3d83b9`, `822b5a84`, `69d744a` — all reachable, all read this session.

## 8. Audit limitations (honest)

1. No Playwright/Chromium render was executed in this audit session; MP4s are inspected through committed contact sheets and receipts, not re-rendered (the repo's determinism receipts + CI runs remain the standing gate).
2. VideoScribe/Doodly comparison is behavior-level only (proprietary products; registry law forbids deeper copying anyway).
3. The WB-03B feasibility-report drop (F-3) is verified at source and call-site level; the *rendered* consequence was not re-rendered.
4. The 256-config ZS probe shipped here is self-contained math (published predicates), not the OpenCV-arbitrated oracle (which lives with WB-02A and requires Python cv2). Its 6/256 result is an independent re-derivation from the published CACM predicates — the audit's first draft probe contained a disjunction/conjunction transcription error that yielded a false 0/256; the corrected conjunctive form reproduces the frozen set exactly. That correction is itself recorded: single-decision divergence claims must be tested with the conjunctive deletion law, not the `||`-continue form the production source visually suggests.
