// hand-mass-law.ts — the A1 whole-asset hand visual-mass law (mission M2,
// slice 1; audit R1 / defect D1 / the M4 critical gate).
//
// THE DEFECT (the M0 audit's rendered evidence, `HUMAN_REVIEWED`): at the
// scaffold's old flat 1.8 hand scale, the photo hand's FULL mass (fist +
// wrist + forearm) spans ~55–65% of frame height at the draw point,
// routinely covering already-drawn ink — the single highest-impact verified
// defect and an UNCOMPENSABLE critical-gate failure (§7.7 M4: the full hand
// footprint must stay ≤ ~22% of frame min-dimension). The G3 size receipt
// measured only the FIST (~18–19% of a 1080 frame) — the audit's frames
// show the whole-asset mass is far larger.
//
// THE LAW (this module, additive-absent):
//
//   scale = CAP × minDim / (PAINTED_HEIGHT × VISIBLE_CROP_FACTOR)   [floored]
//
//   CAP              0.22  — the M4 gate, whole asset, uncompensable
//   PAINTED_HEIGHT   measured from the traced art itself (the marker pose's
//                    painted path bbox: fist + wrist + forearm, 429 asset
//                    units) — never a hand-typed constant that can rot
//   VISIBLE_CROP_FACTOR 0.84 — the audit-calibrated visible/unrotated ratio
//                    at real draw points (the audit measured 55–65% visible
//                    of the 71.5% unrotated model at 1.8; the wrist lean and
//                    the board-edge crop that actually happens at draw
//                    points are both inside that measured factor)
//
// THE GATE-INTERPRETATION DISCREPANCY (declared 2026-12-14, the
// independent review round; a RECORDED DECISION, never a silent fix):
// the audit's M4 gate language is the WHOLE-ASSET painted footprint
// ≤ 22% of frame min-dimension; this law's formula divides the cap by
// the calibrated 0.84 visible/unrotated factor, so what the battery's
// cap pin enforces is the CROP-ADJUSTED visible footprint. At the house
// board the two readings disagree: the full painted footprint at the
// law's 0.65 is 25.82% of min-dim (OVER the literal 22% gate); the
// crop-adjusted visible footprint is 21.69% (under it). Both readings
// are named, measurable helpers below (wbHandFullFootprintRatio /
// wbHandVisibleFootprintRatio), the discrepancy is carried by
// WB_HAND_GATE_INTERPRETATION (status "pending-decision", including the
// ≈0.55 scale the literal reading would require at 1080p), and NEITHER
// the formula NOR the cap NOR the scale is moved until the owner
// decides the interpretation and the rendered evidence lands.
//
// ADDITIVE-ABSENT (the standing law: "new behaviors ship behind
// quality-profile laws so legacy documents compose byte-identically until a
// profile opts in"): THIS SLICE LANDS THE LAW, NOT THE FLIP. The scaffold
// default stays 1.8 — every existing fixture, golden, and pin composes
// byte-identically — and the flip (scaffold riding wbScaffoldHandScale) is
// the DELIBERATE next act, gated on the audit's own acceptance path: the
// occlusion lens calibrated on p1 first, the re-rendered WB-G p4/p5 meeting
// the ≤22% gate, and the Appendix B human review (items 1 & 4). The law's
// own battery (test:whiteboard-hand-mass-law) pins the arithmetic AND the
// not-yet-flipped state, so the flip cannot land silently — the same
// discipline the P1 refinement's `opts.refine` default-OFF slice set.
//
// G2 history (preserved; superseded for the photo style BY THE MEASURED
// EVIDENCE, not by fiat): the 2026-12-08 Real Hand Visual Gate calibrated
// the old 1.8 so the G2 VECTOR art's FIST read ~22.5% of frame height,
// after its rendered evidence proved 0.85 read as "a speck with a glitch
// arm" and 1.0 sat under the readability wall — but those measurements
// were fist-only on flat vector art. At the law's scale the fist rides
// ~5–6% of frame, BELOW the old vector wall; the readability re-measure at
// the new scale is exactly what the acceptance path's human review exists
// to answer, with the P3 pose-family slice (a larger fist-to-arm ratio) as
// the designed follow-up lever if readability fails. The M4 gate is
// uncompensable; readability is the measured question.
//
// THE OCCLUSION LENS (declared here, measured later): the whiteboard-scoped
// QC lens measuring the hand-vs-ink intersection while the hand is at the
// draw point. Ships UNMEASURED until calibrated (the cut-alignment
// precedent; the M10 discipline: measured or honestly unmeasured, never a
// silent pass). Its promotion into the central QC matrix + the qc.ts
// contract-scoped emission rides the calibration slice — one deliberate
// commit carrying all three surfaces, never a lens that claims a number it
// cannot measure yet.
//
// PURE module: no fs, no DB, no network; the only input is the traced art
// data (photo-hand-art.ts, string constants) parsed deterministically at
// module init. Zero timing.ts / beat-plan.ts contact; no renderer change
// (the applier already reads hand.scale per frame — the G15 screen-space
// law cancels the camera zoom; an authored project's hand.scale wins per
// project; profiles overwrite on apply; the frozen W1 fixtures hardcode
// their own hand config and do not move).

import { PHOTO_HAND_ART } from "./photo-hand-art";

// ---------------------------------------------------------------------------
// The whole-asset footprint model — measured from the traced art
// ---------------------------------------------------------------------------

/** A1 — the photo hand's WHOLE-ASSET painted footprint per pose, measured
 *  from the traced paths themselves (the family is fill-only closed
 *  polygons: "M x y x y … Z" runs, so the integer coordinate pairs ARE the
 *  geometry). The battery pins the numbers so a re-traced art cannot move
 *  the law's model silently. PURE and deterministic. */
function paintedExtentOf(art: { viewBox: { w: number; h: number }; svg: string }): { w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of art.svg.matchAll(/d="([^"]+)"/g)) {
    const nums = m[1].match(/-?\d+/g);
    if (!nums) continue;
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const x = Number(nums[i]);
      const y = Number(nums[i + 1]);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  // No parsable path (cannot happen for the traced family) — fall back to
  // the declared box so the law degrades to the box model, never to NaN.
  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return { w: art.viewBox.w, h: art.viewBox.h };
  return { w: maxX - minX, h: maxY - minY };
}

export const PHOTO_HAND_PAINTED: Record<string, { w: number; h: number }> = Object.fromEntries(
  Object.entries(PHOTO_HAND_ART).map(([id, art]) => [id, paintedExtentOf(art)])
);

// ---------------------------------------------------------------------------
// The law
// ---------------------------------------------------------------------------

/** A1 — the M4 gate: the photo hand's FULL visible mass stays ≤ 22% of
 *  frame min-dimension at the draw point. Uncompensable (audit §7.7). */
export const WB_HAND_WHOLE_ASSET_CAP = 0.22;
/** A1 — boards with at least this many total placements auto-reduce the
 *  hand further (dense ink leaves the hand nowhere to sit without covering
 *  it). */
export const WB_HAND_DENSE_PLACEMENTS = 8;
/** A1 — the dense-board auto-reduce factor. */
export const WB_HAND_DENSE_FACTOR = 0.85;
/** A1 — the audit-calibrated visible/unrotated ratio (the receipt above):
 *  the audit's own measured band is the calibration of record. */
export const WB_HAND_VISIBLE_CROP_FACTOR = 0.84;

/** The law's scale for a board whose min dimension is `minDim`, fixed to 2
 *  decimals (the planner's determinism law) — rounded DOWN, because the cap
 *  is a ≤ gate: rounding up may push the visible mass past it. PURE. */
export function wbHandScaleForBoard(minDim: number): number {
  const painted = PHOTO_HAND_PAINTED["hand-photo-marker"] ?? { w: 0, h: 0 };
  const base = (WB_HAND_WHOLE_ASSET_CAP * minDim) / (painted.h * WB_HAND_VISIBLE_CROP_FACTOR);
  return Math.floor(base * 100) / 100;
}

/** The law's scaffold scale for a board of `width` × `height` with
 *  `totalPlacements` placements across its scenes: the cap at the board's
 *  min dimension, auto-reduced on dense boards. PURE. THE FLIP'S ONE LINE:
 *  when the acceptance evidence lands, the scaffold's hand config changes
 *  from `scale: WB_HAND_SCALE_DEFAULT` to
 *  `scale: wbScaffoldHandScale(width, height, totalPlacements)` — one
 *  deliberate diff, review-able, battery-pinned on both sides. */
export function wbScaffoldHandScale(width: number, height: number, totalPlacements: number): number {
  const base = wbHandScaleForBoard(Math.min(width, height));
  return totalPlacements >= WB_HAND_DENSE_PLACEMENTS
    ? Math.floor(base * WB_HAND_DENSE_FACTOR * 100) / 100
    : base;
}

/** The law's value at the house 1920×1080 board — the named constant the
 *  gate script and the batteries pin, and the number the flip will cite.
 *  0.65 at the measured 429-unit model. */
export const WB_HAND_SCALE_DEFAULT = wbHandScaleForBoard(1080);

// ---------------------------------------------------------------------------
// The two footprints, named — the declared gate-interpretation discrepancy
// ---------------------------------------------------------------------------

/** A1 — the FULL painted footprint (fist + wrist + forearm at the law's
 *  scale, NO crop factor) as a ratio of the frame's min dimension. This is
 *  the audit's LITERAL gate language. PURE. */
export function wbHandFullFootprintRatio(minDim: number): number {
  const painted = PHOTO_HAND_PAINTED["hand-photo-marker"] ?? { w: 0, h: 0 };
  return (painted.h * wbHandScaleForBoard(minDim)) / minDim;
}

/** A1 — the CROP-ADJUSTED visible footprint (carrying the calibrated 0.84
 *  visible/unrotated factor at real draw points) as a ratio of the frame's
 *  min dimension. This is what the law's formula enforces today. PURE. */
export function wbHandVisibleFootprintRatio(minDim: number): number {
  return wbHandFullFootprintRatio(minDim) * WB_HAND_VISIBLE_CROP_FACTOR;
}

export interface WbHandGateInterpretation {
  id: string;
  /** "pending-decision" until the owner decides which reading the M4 gate
   *  means — moving the formula or the cap before that is a silent fix. */
  status: "pending-decision";
  /** The audit's literal gate language (the whole-asset reading). */
  gateLanguage: string;
  /** What the law's formula actually enforces today (the crop-adjusted
   *  reading). */
  lawEnforcement: string;
  /** The two measurements at the house board, verbatim. */
  measuredDiscrepancy: string;
  /** The scale the literal whole-asset reading would require at 1080p. */
  requiredScaleIfLiteral: string;
  /** What must happen before the law moves — the recorded decision path. */
  decisionPath: string;
}

/** A1 — the declared 22%-gate interpretation discrepancy (the 2026-12-14
 *  independent review). DECLARATION ONLY: the formula, the cap, and the
 *  scaffold are untouched by it (additive-absent); the battery pins both
 *  footprints and this declaration so the decision cannot land silently. */
export const WB_HAND_GATE_INTERPRETATION: WbHandGateInterpretation = {
  id: "hand-mass-gate-interpretation",
  status: "pending-decision",
  gateLanguage:
    "the M0 audit's M4 gate: the FULL painted hand footprint (fist + wrist + forearm) stays ≤ 22% of frame min-dimension",
  lawEnforcement:
    "the law's formula (scale = 0.22 × minDim / (paintedHeight × 0.84)) enforces the CROP-ADJUSTED visible footprint ≤ 22% — the 0.84 factor carrying the measured visible/unrotated gap at real draw points",
  measuredDiscrepancy:
    "at the house 1080p board @ the law's 0.65: full painted footprint 25.82% of min-dim (OVER the literal 22% gate); crop-adjusted visible footprint 21.69% (under it)",
  requiredScaleIfLiteral:
    "0.55 at 1080p (floor(0.22 × 1080 / 429 × 100)/100) — the scale the literal whole-asset reading requires",
  decisionPath:
    "the owner decides the interpretation (literal whole-asset vs crop-adjusted visible); the rendered WB-G p4/p5 evidence and the occlusion-lens calibration then run against the decided gate; the formula/cap move ONLY in that recorded decision commit — never silently",
};

// ---------------------------------------------------------------------------
// The occlusion lens — declared, honestly unmeasured until calibrated
// ---------------------------------------------------------------------------

export interface WbQcLensDeclaration {
  id: string;
  /** The severity the lens will carry once calibrated (the M4 gate is
   *  block-class). Until calibration the lens MEASURES NOTHING — the
   *  status lives here so the promotion commit (central matrix + qc.ts
   *  emission + the calibrated measurement) cites this declaration. */
  severity: "block" | "report";
  /** "unmeasured" until the calibration slice lands the measurement. */
  status: "unmeasured";
  why: string;
  /** The audit's own acceptance path, verbatim commitments. */
  calibrationPath: string;
}

export const WB_HAND_INK_OCCLUSION_LENS: WbQcLensDeclaration = {
  id: "hand-ink-occlusion",
  severity: "block",
  status: "unmeasured",
  why:
    "the M4 critical gate (mission M2, audit R1/D1): the photo hand's FULL visible mass must stay ≤22% of frame min-dimension at the draw point and must not cover completed ink — BLOCK once calibrated",
  calibrationPath:
    "the audit's acceptance path, in order: calibrate the lens on p1 (simple) first, then measure all boards; re-render WB-G p4/p5 against the ≤22% gate; Appendix B checklist items 1 and 4 re-run by a human with extracted frames; goldens re-baselined through --write-golden only",
};
