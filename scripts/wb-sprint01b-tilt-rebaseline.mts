#!/usr/bin/env node
// WB-SPRINT-01B WP7 — Issue #123: the premiumHandTilt RE-BASELINE receipt
// (the deliberate act the repo law demands for a released tier's rendered
// behavior change).
//
// The change being re-baselined (WB-03B §7, audit finding F-6):
//   BEFORE — the raw-heading lean `deg · f.gain`: the wrist angle followed
//     the stroke's raw tangent heading. On any guide whose tangent crosses
//     the ±180° wrap (every closed loop — a circle, an ellipse, the "o" in
//     a glyph), the heading jumps +179.75° → −179.75° between ADJACENT
//     frames and the wrist spins through 2·maxDeg (60° on the horizontal
//     family) in one frame step — the §7 defect ("a human hand does not
//     rotate through 360 degrees because the marker follows a circular
//     path").
//   AFTER (shipped) — the wrap-safe sway `90·sin(2·rad) · f.gain`: a
//     smooth 2θ sinusoid, continuous around the full circle, zero on both
//     axes, ±90 on the diagonals — the wrist sways with the direction's
//     SLANT and never rotates past the family clamp.
//
// THE MEASURED EQUIVALENCE TO RENDERED PIXELS: `premiumHandTilt`'s number
// is what the applier consumes VERBATIM (timing.ts: FrameHandState.tiltDeg
// ships in the payload; "no second formula in the page") — so the
// trajectory measured here IS the rendered wrist rotation, by
// construction. The visual contact sheet of the wrap-tangent frames rides
// the out-of-band channel; its measurements live in this receipt.
//
// THE TRAJECTORY IS THE FULL CLOSED LOOP: the physical hand sweeps through
// ALL pose families as the tangent rotates (the family table selects per
// sample), so the honest swing metric is over the ONE continuous series
// with the circle's seam closed (deg = +180 ≡ −180 — the same physical
// tangent), never over per-family filtered fragments.
//
// PURE (no browser, no clock): same inputs → the same receipt bytes.
//
// Run: node --import tsx scripts/wb-sprint01b-tilt-rebaseline.mts [--out DIR]

import fs from "node:fs";
import path from "node:path";

import {
  HAND_POSE_FAMILIES,
  HAND_TILT_BASE_DEG,
  handPoseFamily,
  premiumHandTilt,
  type HandPoseFamily,
} from "../src/lib/ibismuh/whiteboard/timing";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/wb-sprint-01b/tilt-rebaseline";
})();

/** The PRE-WB-03B math, replicated VERBATIM from the audit's F-6 finding
 *  (the shipped code's own history: `deg · f.gain` under the SAME family
 *  table + clamp) — the receipt compares the shipped law against exactly
 *  what it replaced, not against a strawman. */
function legacyRawHeadingTilt(angleRad: number, curvatureDeg: number, pose: "draw" | "rest" | "erase"): number {
  const rad = Number.isFinite(angleRad) ? angleRad : 0;
  if (pose === "rest" || pose === "erase") return HAND_TILT_BASE_DEG;
  const deg = rad * (180 / Math.PI);
  const f = HAND_POSE_FAMILIES[handPoseFamily(deg, curvatureDeg)];
  return HAND_TILT_BASE_DEG + Math.max(-f.maxDeg, Math.min(f.maxDeg, deg * f.gain));
}

/** One full revolution of a circular guide's tangent — the defect's exact
 *  fixture class — sampled at 0.25° steps, dense enough that an
 *  adjacent-frame swing cannot hide between samples (the wrap spin is an
 *  ADJACENT-frame event). */
const STEP_DEG = 0.25;
const revolutionRads = (): number[] => {
  const out: number[] = [];
  for (let d = -180; d <= 180; d += STEP_DEG) out.push((d * Math.PI) / 180);
  return out;
};

interface RevolutionRow {
  fixture: string;
  curvatureDeg: number;
  /** The worst adjacent-sample |Δtilt| around the CLOSED loop. */
  shippedMaxAdjacentSwingDeg: number;
  /** The swing ACROSS the ±180° seam specifically (last↔first sample — the
   *  same physical tangent; 0 for a wrap-safe law). */
  shippedWrapSeamSwingDeg: number;
  shippedMaxAbsTiltDeg: number;
  /** The legacy lean's worst adjacent-sample |Δtilt| — the WRAP SPIN. */
  legacyMaxAdjacentSwingDeg: number;
  legacyWrapSeamSwingDeg: number;
  legacyMaxAbsTiltDeg: number;
  /** Per-family worst |tilt − base| across the samples that family owns. */
  perFamilyMaxAbsTiltDeg: Record<HandPoseFamily, number>;
}

function measure(fixture: string, curvatureDeg: number): RevolutionRow {
  const rads = revolutionRads();
  const shipped = rads.map((r) => premiumHandTilt(r, curvatureDeg, "draw"));
  const legacy = rads.map((r) => legacyRawHeadingTilt(r, curvatureDeg, "draw"));
  const maxSwing = (series: number[]): number => {
    let m = 0;
    for (let i = 1; i < series.length; i++) m = Math.max(m, Math.abs(series[i] - series[i - 1]));
    // Close the circle's seam: the sweep's two endpoints are the SAME
    // physical tangent (+180° ≡ −180°) — the wrap spin lives exactly here.
    m = Math.max(m, Math.abs(series[series.length - 1] - series[0]));
    return Math.round(m * 1000) / 1000;
  };
  const seamSwing = (series: number[]): number =>
    Math.round(Math.abs(series[series.length - 1] - series[0]) * 1000) / 1000;
  const maxAbs = (series: number[]): number =>
    Math.round(Math.max(...series.map((t) => Math.abs(t - HAND_TILT_BASE_DEG))) * 1000) / 1000;
  const perFamily = {} as Record<HandPoseFamily, number>;
  for (const family of Object.keys(HAND_POSE_FAMILIES) as HandPoseFamily[]) {
    const idx = rads
      .map((r, i) => ({ r, i }))
      .filter(({ r }) => handPoseFamily((r * 180) / Math.PI, curvatureDeg) === family)
      .map(({ i }) => i);
    perFamily[family] =
      idx.length > 0
        ? Math.round(Math.max(...idx.map((i) => Math.abs(shipped[i] - HAND_TILT_BASE_DEG))) * 1000) / 1000
        : 0;
  }
  return {
    fixture,
    curvatureDeg,
    shippedMaxAdjacentSwingDeg: maxSwing(shipped),
    shippedWrapSeamSwingDeg: seamSwing(shipped),
    shippedMaxAbsTiltDeg: maxAbs(shipped),
    legacyMaxAdjacentSwingDeg: maxSwing(legacy),
    legacyWrapSeamSwingDeg: seamSwing(legacy),
    legacyMaxAbsTiltDeg: maxAbs(legacy),
    perFamilyMaxAbsTiltDeg: perFamily,
  };
}

function main(): void {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // The circular-guide fixture: curvature 0 (a circle's smooth arcs — the
  // exact fixture class the issue names). A second sweep at high curvature
  // (the tight family's own regime) rides for completeness.
  const rows = [measure("circular guide (smooth arcs)", 0), measure("high-curvature guide", 60)];
  const circular = rows[0];
  const receipt = {
    what: "the premiumHandTilt rewrite (raw-heading lean → wrap-safe sway) on the RELEASED whiteboard-premium-v1 tier, measured per the repo's re-baseline law (Issue #123, audit F-6)",
    fixture: "one full revolution of a circular guide's tangent (−180°..+180° at 0.25° steps; the loop's seam closed: +180° ≡ −180° is the same physical tangent)",
    measurementBasis: "the applier consumes premiumHandTilt's number VERBATIM (FrameHandState.tiltDeg — no second formula in the page), so the measured trajectory IS the rendered wrist rotation by construction",
    thresholds: { HAND_TILT_BASE_DEG, families: HAND_POSE_FAMILIES },
    verdict: {
      shippedWrapSeamSwingDeg: circular.shippedWrapSeamSwingDeg,
      legacyWrapSeamSwingDeg: circular.legacyWrapSeamSwingDeg,
      wrapSafe: circular.shippedWrapSeamSwingDeg <= 1,
      note: `across the ±180° seam the shipped sway moves ${circular.shippedWrapSeamSwingDeg}° (the sinusoid is zero at BOTH endpoints — continuous through the wrap) while the legacy lean spins ${circular.legacyWrapSeamSwingDeg}° in ONE frame step (2·maxDeg on the horizontal family — the §7 defect)`,
    },
    revolutions: rows,
  };
  const outPath = path.join(OUT_DIR, "receipt.json");
  fs.writeFileSync(outPath, JSON.stringify(receipt, null, 2) + "\n");
  console.log(`\n=== premiumHandTilt re-baseline (Issue #123) ===`);
  for (const r of rows) {
    console.log(`${r.fixture} (curvature ${r.curvatureDeg}°):`);
    console.log(`  shipped: max swing/frame ${r.shippedMaxAdjacentSwingDeg}° (wrap seam ${r.shippedWrapSeamSwingDeg}°), max |tilt−base| ${r.shippedMaxAbsTiltDeg}°`);
    console.log(`  legacy : max swing/frame ${r.legacyMaxAdjacentSwingDeg}° (wrap seam ${r.legacyWrapSeamSwingDeg}°), max |tilt−base| ${r.legacyMaxAbsTiltDeg}°`);
    console.log(`  shipped per-family clamp ceiling: ${JSON.stringify(r.perFamilyMaxAbsTiltDeg)}`);
  }
  console.log(`\nverdict: wrap-safe=${receipt.verdict.wrapSafe} — shipped seam swing ${receipt.verdict.shippedWrapSeamSwingDeg}° vs legacy ${receipt.verdict.legacyWrapSeamSwingDeg}°`);
  console.log(`receipt: ${outPath}`);
}

main();
