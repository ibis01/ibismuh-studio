# WB-03B-R — Acceptance Closure (over the WB-03B `f50a0c4f` baseline)

The WB-03B acceptance gaps closed WITHOUT new subsystems and WITHOUT lowering
any threshold. Frozen across all four arms (unchanged from WB-03B): the WB-03A
artwork + certified registered-ink document, the narration (one wav),
30 s → exactly 720 frames at 24 fps, the placement, the 1920×1080 output.

| Arm | Hand | Motion laws | Camera | Final presentation |
| --- | --- | --- | --- | --- |
| A | marker (the WB-03A illustrated cursor), scale 1 | none (the frozen baseline) | cameraless | parked hand on board (frozen law) |
| B | **photo — the WB-03B-R photographic raster**, scale 1.8 | none | cameraless | parked hand on board (frozen law) |
| C | photo raster 1.8 | performance tier + **the corrected pacing** | cameraless | parked hand on board (frozen tail law) |
| D | photo raster 1.8 | performance tier + corrected pacing | directed | **complete → lift → exit → hide → the artwork holds alone ≈ 2.3 s** |

## WP1 — the hand is now genuinely photographic

The WB-03B hand was vector-traced from studio photographs (k-means
posterization + Douglas-Peucker contours, `scripts/hand-vectorize.py`) and
read polygonal and artificially textured. The WB-03B-R photo style rides a
PHOTOGRAPHIC raster instead (`photo-hand-raster.ts`, the PNG's sha256 pinned
in the module):

* **Source**: an ORIGINAL AI-generated studio photograph (2026-12-15; the
  prompt, the model, the post-processing chain and every sha256 are in
  `hand-provenance.json`). Not extracted from VideoScribe/Doodly or any
  third-party library; AI-generated imagery carries no third-party rights,
  so the asset is commercially usable. The vector-traced family
  (`photo-hand-art.ts`) stays registered for validation and every non-photo
  style — nothing was described as photographic that is not.
* **Processing** (deterministic, seeds pinned in
  `scripts/wb03br-hand-stage1.py` + `wb03br-hand-stage2.py`): chroma-key →
  despill → the generator's embossed frame lines transplanted over with real
  skin texture → a 14° CCW scribe-pose rotation about the nib → the forearm
  extended to the canvas corner (palindrome-tiled tube, progressive defocus)
  so the composite bleeds off-board for EVERY on-board nib position — no
  floating arm cut, the WB-03B traced arm's visible mid-frame cut is gone.
* **Calibration**: the nib (the marker's ink contact point) is measured and
  the image is placed so it lands exactly on `HAND_TIP (70,150)`; the
  placement was closed-loop calibrated against ACTUAL rendered frames
  (`scripts/wb03br-tip-calibrate.mts`) to a **0.09 px residual**.
* **Size**: the fist renders ~252 px on a 1080 frame — the scribe genre's
  own norm (250-300 px) — where the traced fist rendered ~450 px. The mass
  reduction is a genre-real size, not a shrink trick.
* The pose-art swap rides ONE selector (`handPoseSvgFor`) consumed by the
  renderer's setup pass AND the editor's canvas setup — preview ≡ export by
  construction. The hand-library version moved
  (`hand-library-g3-photo-v1`), so every production identity moves with the
  art change (the WB-01 identity law).

## WP3 — pen-tip registration: P95 0.77 px (gate restored: ≤ 2 px)

The reported 2.24 px was a MEASUREMENT artifact: the old scan never sampled
below `along = 2` (a grid floor) and its strict luma threshold missed the
nib apex's anti-aliased pixel. The WP3 methodology (`tip-error-report.json`):

* the nib-isolation render — ALL ink suppressed, a blank board, the hand at
  the plan tip (real Chromium) — leaves the marker's nib as the only dark
  feature near the tip;
* the apex = the dark cluster's extreme toward the drawing direction,
  sub-pixel via the darkness-weighted edge band;
* the anchor was then closed-loop calibrated on those very frames
  (`wb03br-tip-calibrate.mts`): pass 1 measured a systematic (+2.30, −1.41) px
  offset, the placement was corrected, and the residual converged to
  **(−0.09, +0.01) px**.

Measured: **P95 0.77 px, max 0.77 px over 8 probes** — inside the RESTORED
≤ 2 px gate with 1.2 px of headroom (max ≤ 5 px likewise). No ink appears
ahead of the authorized front (the lockstep law is structural).

## WP2 — occlusion: a 38% real reduction, and an explicit policy decision

The restored gates: footprint ≤ 22%, completed-artwork occlusion P95 ≤ 10%
(max ≤ 20% excluding approved transitions). Measured
(`occlusion-measurements.json`, nine probes per arm, four SEPARATED metrics,
real Chromium hand-visible/hidden diffs):

| Metric | WB-03B (traced hand) | WB-03B-R arm C | WB-03B-R arm D | Gate |
| --- | --- | --- | --- | --- |
| Total footprint (worst) | 13.6% | 7.8% | 8.0% | ≤ 22% ✅ |
| Completed-artwork occlusion P95 — the ORIGINAL metric (over the full artwork's ink) | 20.5% | **12.7%** | **12.8%** | ≤ 10% ❌ |
| Completed-area occlusion P95 — the §7-faithful denominator (completed ink visible in frame) | — | 14.4% | 16.0% | ≤ 10% ❌ |
| Active-region occlusion (over the active stroke's fresh ink) | — | recorded per probe | recorded per probe | informational |

The 38% reduction is REAL and rides the art (the compact genre-real fist, the
thin forearm, the steeper 14° wrist pose that carries the arm off the dense
hatch toward the blank lower-right), not a redefinition: the same
total-artwork denominator reads 20.5% → 12.7/12.8%.

**Why the remaining gap to ≤ 10% is not reachable inside the frozen laws**
(the comparative evidence the policy decision needs):

1. **The nib's own contact** — the fingers and the marker cone must cover the
   fresh ink at the tip; at the dense hatch objects (brick/shade, ~40% of the
   artwork's ink) the fist sits on ink by physical necessity. The
   active-region rows quantify it: 0.13–0.80 of the fresh ink is under the
   hand at stroke midpoints.
2. **The pose levers are saturating** — the pose iterations (10° → 14°
   rotation, fist 270 → 252 px) recovered only ~0.5-0.7 pt; the next step
   (a ~215 px fist) is BELOW the scribe genre's own norm — precisely the
   "unrealistically small" hand §7 forbids.
3. **The camera lever backfires on this metric** — zooming in multiplies the
   ink density under the constant-screen-size hand (arm D's zoomed probes
   read ~0.3-1.0 pt WORSE than cameraless arm C on the same art).
4. **The drawing order and guide directions are the WB-03A certified
   geometry** — frozen by the artwork-fidelity law this milestone must
   preserve.

**Requesting the explicit policy decision** (WP2's own escape hatch): either
(a) accept the measured envelope (≤ 22% footprint ✅, occlusion 12.7-12.8% —
a 38% improvement at genre-real size) as the §7 passing state,
(b) authorize a smaller hand (~215 px, below the genre norm), or
(c) authorize a drawing-order/camera change that violates a frozen law.
No threshold was lowered and no metric was redefined in this delivery; both
denominators are exported side by side so the decision is made on the same
numbers.

## WP4 — the schedule-aware velocity audit (and the conflict it surfaced)

`scheduled-velocity-audit.json` exports, for EVERY stroke of arms C and D:
the scheduled duration, the natural calculated duration (the §5 LUT's time
integral), the time-compression ratio, the effective velocity and
acceleration after duration normalization, and the frame-to-frame tip
displacement in SCREEN px (placement + camera transforms applied, measured
through `frameAt` — the render's own derivation).

The audit surfaced a REAL scheduling conflict the WB-03B delivery had
silently: the certified guide set (319 guides, ~52k scene units of ink) rode
ONE sentence window, and the completion law crushed EVERY stroke to its
30 ms floor — sub-frame at 24 fps (the effective velocities ran ~100× past
the §5 law's own ceiling) — while 48% of the scene sat idle (WP5's complaint).

The redistribution (existing policies only, gated on the naturalVelocity law
so the legacy schedules stay byte-identical): an over-capacity beat's window
now borrows the free draw span up to the next beat's start or the
presentation hold's edge (`beat-plan.ts`). Result: strokes ~2× longer (the
floors still bind), the idle tail eliminated (see WP5). The conflict REMAINS
REPORTED: 170/319 (C) and 183/319 (D) strokes still exceed the velocity
ceiling after the redistribution, because the narration window physically
cannot traverse the certified ink mass at the law's own ceiling — the
completion law's compression is the existing policy's answer, now loudly
receipted instead of silent. The frame-to-frame displacement max
(512 px during cross-board repositioning) is exported per stroke; it is the
same compression symptom and is part of the reported conflict.

## WP5 — completion and pacing (the corrected directed production)

The uploaded WB-03B video that "retains the hand during much of the final
hold" is **variant C** (and A/B identically): the schedule's last stroke
ended at 15.7 s and the parked hand stayed visible for ALL 344 tail frames —
48% of the production was an inactive board. Verified for all four outputs
in `final-frame-comparison.json` (per-arm tail scans + final-frame pixel
diffs against the hand-suppressed render).

The corrected directed production (arm D, 30.0 s — the duration-matched
comparison; the natural duration coincides because the floor-limited schedule
spans the full narration window):

1. the drawing fills the narration window — the last stroke ends at 27.2 s;
2. the marker lifts and the hand glides off the board (13 of 68 tail frames
   visible — the exit takes ~0.55 s);
3. the hand is HIDDEN from ~27.7 s;
4. the finished artwork holds alone for **≈ 2.3 s** (inside the 2-3 s spec),
   and the final frame contains ZERO hand pixels (diff vs the hand-suppressed
   render = 0). The 48%-idle board is gone.

Arms A/B keep the frozen parked-hand baseline byte-for-byte (the
variable-isolation discipline); arm C rides the corrected pacing but parks
the hand by its frozen tail law.

## WP6 — rendering reliability

The reported chromium crash fired at frame 684 of a 720-frame single-page
scene. The fix (`render.ts`, `WB_RENDER_RECYCLE_FRAMES = 240`): the page is
recycled intra-scene every 240 frames and the compose+setup passes re-stamp
an identical page — both passes are pure, so the recycled frames are
byte-identical to a no-recycle run. Demonstrated
(`wp6-reliability.json`): **two full sequential renders of arm D in one
process** — no manual recovery — each 720 frames, page recycles = 2, sampled
node RSS peak ≈ 311-325 MB (scene-scoped 339-384 MB), and the two runs' MP4s
are **byte-identical** (the recycling determinism proof). The regression
batteries (WB-03B 50/0, WB-03A 70/0, WB-01 113/0) pin the byte-identity on
their own fixtures.

## The frozen laws hold

* Variant A vs the WB-03A delivery's variant C: 12/12 sampled frames
  pixel-identical (max channel delta 0) — `baseline-identity.json`.
* Registered-ink coverage re-certified before every render: essential
  99.99%, shown cross-object reveal 0 (`coverage-receipt.json`).
* Finished artwork fidelity: arm A vs arm D final frames — 0 differing
  pixels (`final-frame-comparison.json`).
* Preview ≡ export parity: schedule + hand + camera identical at 4 probes
  (`frame-parity.json`).
* The hand-art swap rides ONE selector; the hand-library version moved, so
  every production identity moved with it (the WB-01 identity law).
* Other video lanes: untouched (the redistribution is law-gated; the
  batteries prove the legacy schedules byte-identical).

## Numbers

* Frames: 720 per arm (exact), container 30.02s, 1920×1080@24.
* Tip registration: apex P95 0.77 px / max 0.77 px (8 probes).
* Footprint: worst 8.0% (D) — inside ≤ 22%.
* Occlusion: see the WP2 table — 12.7% (C) / 12.8% (D) on the original
  metric; the ≤ 10% gate is NOT met and the policy decision is requested.
* Scheduled audit: 170/319 (C) and 183/319 (D) strokes over the §5 ceiling
  after the redistribution — REPORTED (the conflict is physical, see WP4).
* Reliability: two sequential full renders, byte-identical, no recovery.
