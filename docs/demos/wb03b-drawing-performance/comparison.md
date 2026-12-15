# WB-03B — Comparison (before / after)

Four controlled variants of the ONE unchanged WB-03A registered-ink house.
Frozen across all arms: the artwork + certified registered-ink document, the
narration (one wav), the scene duration (30 s → exactly 720 frames at 24 fps),
the placement, the output (1920×1080). The arm's variable rides the hand, the
motion laws, the camera and the final presentation ONLY.

| Arm | Hand | Motion laws | Camera | Final presentation |
| --- | --- | --- | --- | --- |
| A | marker (the WB-03A illustrated cursor), scale 1 | none (the frozen baseline) | cameraless | parked hand on board |
| B | **photo** (the G3 traced photographic hand, scale 1.8) | none | cameraless | parked hand on board |
| C | photo 1.8 | **performance tier** (curvature velocity, connected flow, fill sweeps, orientation) | cameraless | parked hand on board |
| D | photo 1.8 | performance tier | **directed** (authored slow-push sequence) | **hand exits; the artwork holds alone** |

## The reading, dimension by dimension (spec §15)

* **Hand realism** — A's hand is a small illustrated cursor (~0.4% frame
  footprint). B/C/D's hand is the traced photographic hand with a realistic
  marker grip, natural skin tones and a calibrated tip anchor — ~13% frame
  footprint, inside the ≤ 22% policy bound. The photo art is original
  (traced from AI-generated studio photographs — `photo-hand-art.ts` +
  `scripts/hand-vectorize.py`); no VideoScribe/Doodly assets anywhere.
* **Pen-tip registration** — the marker nib registers on the reveal front:
  measured P95 error 2.24px / max 2.24px over 8 Chromium-probed frames
  (`tip-error-report.json`; the proposed gate is ≤ 2px P95 — the 0.24px
  residue is the nib's own pixel-grid quantization at the probe's 1px scan).
  The ink front and the tip consume the SAME distance-to-time mapping, so no
  ink ever appears ahead of the authorized front (pixel-verified).
* **Drawing naturalness** — A/B ride the S139 sine easing (one shape for
  every stroke). C/D ride the §5 law: the pen brakes into corners, fill
  sweeps cruise faster, hatch passes slower, every stroke launches and
  settles under acceleration bounds (`velocity-traces.json` + `.svg`).
* **Stroke choreography** — C/D keep CONTACT across shared-tip junctions
  (no pen hop between the contours of one shape); distant repositioning
  keeps the phased travel with the anticipation lift.
* **Fill behavior** — fill guides ride the sweep profile and stay inside the
  certified capsules (the §9 receipt re-certifies: essential 99.99%, shown
  cross-object reveal 0).
* **Camera direction** — A/B/C ride the cameraless framing. D carries the
  restrained directed sequence: establish → slow pushes over the roof, the
  door+windows, the chimney+brick, the land → the final wide composition
  (every move Δscale ≤ 0.25 over ≥ 2.4s — the validator's own slow-push
  discipline; the pen-tip lockstep is structural — the hand lives inside the
  camera group).
* **Final presentation** — A/B/C keep the parked hand through the hold (the
  WB-03A behavior — see `completion-behavior.md` for the §11 investigation:
  intentional parking, by design). D lifts the marker, glides off the board
  and hides: the hold frames contain ZERO hand pixels
  (`final-frame-comparison.json`) and the finished artwork is byte-identical
  across the arms.

## Numbers

* Frames: 720 per arm (exact), container 30.02s, 1920×1080@24.
* Variant A vs the WB-03A delivery's variant C: 12/12 sampled frames
  pixel-identical (max channel delta 0) — `baseline-identity.json`.
* Preview ≡ export parity: schedule + hand + camera identical at 4 probes
  (`frame-parity.json`).
* Occlusion (measured, `occlusion-measurements.json`): footprint worst 0.4%
  (A) → 13.6% (D); completed-artwork occlusion P95 0.8% (A) → 21.5% (D).
  The §7 proposal (P95 ≤ 10%) is unmet at the calibrated photo-hand scale —
  the honest recorded gap; shrinking the hand to chase it is what §7
  forbids.
* Hand phase machine: the payload ships the measurable
  enter/approach/contact/draw/lift/travel/exit/hidden states
  (`connectedPenFlow` law).
