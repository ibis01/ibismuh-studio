# WB-03B-S — Capacity-Aware Semantic Drawing Scheduler

Repository: `ibis01/ibismuh-studio`. Baseline: WB-03B-R commit
`a50e40233f153e4c36ca6624067a75ff5cac87ab` (the lineage
`00b19bb6(main) → 60bc555 → 2d2db237 → 200c941 → f50a0c4 → a50e402`),
recovered from the delivered `wb03br-commit.bundle` and verified against the
current remote main (`00b19bb6` — unchanged since the WB-03B-R delivery).

## What this milestone resolves

The WB-03B-R receipt reported the scheduling conflict it could not close:
**319 certified guides sharing ONE narration sentence window**, the
completion law crushing every stroke toward its 30 ms floor, and — after the
WP4 redistribution — **170/319 (arm C) and 183/319 (arm D) strokes still
exceeding the §5 motion ceiling**, at effective velocities up to **34,361
u/s against the law's own 900 u/s ceiling** (a ~38× overshoot). The mission:
resolve the UNDERLYING scheduling constraint — the scene's drawing CAPACITY
— rather than apply another timing multiplier.

The resolution is a planning-stage extension of the EXISTING beat scheduler
(`schedule-capacity.ts` consumed by `beat-plan.ts` compileBeats under the
new `capacityAwareScheduling` law + the `whiteboard-wb03bs-capacity-v1`
profile). No new rendering subsystem: the ONE renderWhiteboard, the ONE
distance-time LUT, the ONE lockstep law (the ink front, the reveal and the
hand still consume the same per-event mapping), the same 11-state hand, the
same registered-ink engine — all byte-identical when the law is off.

## §3 — the capacity estimate (per guide)

For EVERY drawable guide the scheduler now computes, before scheduling:
the arc length in ASSET units AND in transformed SCREEN px (the placement
scale), the curvature profile (the LUT's own resample + ±2 smoothing), the
drawing role (the SAME derivation the ink front rides — the lockstep law),
the NATURAL motion duration (∫ds/v over the §5 LUT), the MINIMUM FEASIBLE
duration (the same arc ridden at the 900 u/s ceiling with the same
launch/brake accel ramps — the law's envelope), the max |acceleration| the
natural traversal demands, the pen-up travel into the stroke, the contact
continuity (tip within `CONNECTED_TIP_EPS`), and the semantic dependencies
(the registered document's vocabulary, riding the geometry map).

The scheduling algebra is exact and exported: for a time-compression ratio
r = natural/scheduled, **effective velocity = natural velocity × r** and
**effective acceleration = natural acceleration × r²**
(`effectiveVelocity` / `effectiveAcceleration`). The unnormalized LUT is
NEVER certified as scheduled-motion compliance — every number in the
receipts is computed AFTER the scheduling normalization.

## §4 — the semantic timing negotiation (the ordered options)

The beat compiler's capacity branch negotiates, in the spec's order:

1. **Merge compatible continuous guides** — contact-continuous successors
   schedule with NO pen-up gap: one continuous observable stroke group (the
   observability classifier reads the groups).
2. **Eliminate unnecessary pen-up movements** — non-contact same-asset gaps
   keep the house contour beat only where the pen really lifts; the standing
   gap mass is consumed by drawing.
3. **Redistribute drawing across semantically compatible narration windows**
   — the beat window borrows the free draw span up to the next beat's start
   or the presentation hold's edge (the existing redistribution, now gated
   on the CAPACITY demand instead of the legacy floor span).
4. **Use available scene slack** — the presentation hold's policy edge.
5. **Meaningful narration pauses** — the micro-pause law (recorded in the
   negotiation log; it cannot reclaim this demand's span).
6. **Extend the scene duration where authorized** — the authorized clock is
   the caller's decision (the §6 conflict receipt names the required
   number); the benchmark's natural-duration arms converge the authorized
   clock to the compiled schedule's own tail + the 2.8 s presentation hold.
7. **Request a creative decision** — a typed `SchedulingConflict`
   (`CAPACITY_EXCEEDS_WINDOW` / `OBSERVABILITY_FLOOR_BREACH` /
   `MOTION_CEILING_EXCEEDED`) with the negotiation log, the affected guides
   and the required clock. Nothing is silently accelerated: compressing
   past a stroke's declared limits IS the typed conflict.

No essential artwork is discarded (every guide is claimed exactly once);
no second drawing hand exists (the one-hand law: a beat starts when the pen
is actually free — two draws never overlap in time).

## §5 — the frame observability classification

At 24 fps one frame ≈ 41.67 ms. Every scheduled guide is classified:
`independently-observable` (≥ 2 frames), `continuous-group-observable` (a
member of a contact-continuous group whose span reads as motion),
`intentional-instant-detail` (the GEOMETRY itself is sub-frame — a tick, not
a motion), `unacceptably-compressed` (the SCHEDULE pushed a progressive
stroke below one frame — a defect). The visibility floor is STRUCTURAL in
the negotiation: every progressive stroke keeps at least one rendered frame
— the schedule never commits the sub-frame defect the 30 ms legacy floor
allowed.

## §6 — the schedule feasibility contract

Before rendering, every capacity-tier schedule emits
`feasibility-arm-bcd.json`: available drawing time, required drawing time,
scheduled drawing time, pen-up travel time, narration duration, maximum
effective velocity/acceleration (asset-space AND screen-space), the
over-capacity stroke count, the unobservable-essential count, the semantic
anchor rows, the final presentation duration + hold, the verdict, the typed
conflicts (each carrying the negotiation log + the affected guides + the
required clock) and the per-guide rows. `verdict: "conflict"` is never
silently passed as production-ready — the manifest re-emits it.

## The arms (§8) and what they prove

| Arm | What | Clock | Result |
| --- | --- | --- | --- |
| A | The existing WB-03B-R house benchmark (the directed production, reconstructed from the recovered baseline) | 30 s / 720 frames | **byte-identical** to the delivered MP4 (`fb959931…` — the recovery proof) |
| B | The capacity-aware house, DURATION-MATCHED | 30 s / 720 frames | typed conflict: 261/319 strokes over the ceiling, max effective velocity **2,793 u/s** (was 34,361 — a 12× reduction), required 144.4 s — REPORTED, not passed |
| C | The capacity-aware house, NATURAL DURATION | 154.2 s / 3,701 frames | **feasible: zero conflicts, max effective velocity 401 u/s (≤ 900), max effective acceleration 2,600 u/s² (the law's own accel ceiling), compression ratio 1.0 (natural pace), presentation hold 2.80 s** |
| D | The multi-asset demonstration — the four §7 fixtures (human character, electrical circuit, solar energy system, business process — original artwork authored by this milestone) | 43.36 s / 1,041 frames | feasible: zero conflicts, natural pace, hold 3.73 s (the structural floor — REPORTED, see the limitations) |

The stroke-duration distributions (`duration-distributions.json/.svg`):
BEFORE (the WB-03B-R directed schedule) = a uniform 58 ms per stroke (the
completion law's crush); AFTER-B = the negotiated distribution (the 42 ms
visibility floor for small strokes, 678 ms for the longest — the big strokes
get 12× the time); AFTER-C = the law's own natural durations (p50 224 ms,
max 6,266 ms, compression 1.0).

## The preserved laws (all re-verified on the recovered baseline)

* **Arm A byte-identity** — the recovered branch re-rendered the WB-03B-R
  directed production byte-identically in this environment
  (`baseline-identity.json`: `fb959931…` = `fb959931…`).
* **Registered-ink coverage** — re-certified before any render: essential
  99.99%, shown cross-object reveal 0 (`coverage-receipt.json`).
* **Finished artwork fidelity** — arm C's final artwork vs arm A's: 0
  differing pixels (`final-frame-comparison.json`) — the capacity scheduler
  lands the SAME finished board.
* **Pen-tip registration** — the WB-03B-R WP3 gate re-measured on the
  capacity schedule: nearest-nib P95 **0.00 px** over 5 nib-isolation
  probes (the hand asset, its closed-loop calibration — the WB-03B-R
  sub-pixel residual 0.09 px — and the follow math are UNCHANGED).
* **Occlusion** — the four separated metrics × 9 probes × 4 arms
  (`occlusion-measurements.json`): footprint P95 7.0–8.2% (≤ 22% ✅);
  completed-artwork occlusion P95 14.7–16.7% against the **≤ 10% objective
  — NOT met and NOT reclassified** (the WB-03B-R policy request stands; the
  hand is unchanged, so the envelope is unchanged).
* **Preview ≡ export parity** — arm C: schedule rows, hand position and
  camera IDENTICAL at 4 probes across the whole clock (`frame-parity.json`;
  the comparison rides the render's own effective-camera resolution).
* **Deterministic rendering** — the schedule is byte-for-byte reproducible
  (the battery pins it); the renders ride the WB-03B-R reliability laws
  (mid-scene page recycling, byte-identical compose/setup passes).
* **Hand exit** — all four arms: lift → exit → hidden, the final frame
  contains ZERO hand pixels (`final-frame-comparison.json`; holds: A 2.83 s
  by the frozen law, B 2.80 s, C 2.80 s, D 3.73 s — the D floor is
  structural and REPORTED).
* **Legacy compatibility** — the capacity law is OFF in every legacy tier;
  the WB-03B (50/0), WB-03A (70/0), WB-01 (113/0), quality-profile (55/0),
  unit (1150/0), smoke (7/0) and choreography (24/0) batteries pin the
  compile paths byte-for-byte.

## The one budget change (declared, not lowered)

`WB_BUDGETS.sceneDurationMsMax` 120 s → 900 s — the old wall predated any
natural-duration schedule and refused what the renderer itself can produce
(the render frame budget allows 18 min). The wall now aligns with the
project's own explicit-duration budget; the unit battery pins the boundary
RELATIVE to the constant (1,150/0 green). This is the §4 option-6
authorization's enabler, not a threshold relaxation: the motion, coverage,
tip, occlusion and observability gates are untouched.

## Known limitations (declared in the manifest)

1. Arm B (the 30 s duration-matched house) is TYPED INFEASIBLE — the
   certified ink mass needs 144 s at the law's own speeds. The authorized
   answer is arm C's natural duration, not a lowered threshold.
2. Arm D's presentation hold floors at 3.73 s (the 2-3 s band exceeded by
   ~0.7 s): the window-anchored semantic structure's honest minimum — a
   shorter clock types a ceiling violation. The remaining levers are the
   option-7 creative decisions (a tighter fixture narration or per-object
   window rebalancing).
3. The house narration (20.7 s of audio) ends long before arm C's natural
   drawing completes — the natural duration is the CAPACITY contract's own
   number (the spec forbids forcing it into 30 s); the drawing continues in
   order against the stretched sentence windows, and the semantic anchor
   receipts publish the drift honestly.

## Reproduction

See `reproduction.md` + `SHA256SUMS.txt`. The batteries:
`node --import tsx --test scripts/test-whiteboard-wb03bs-capacity.mts`
(the milestone's own 25-pin battery) plus the legacy suite.
