#!/usr/bin/env node
// WB-03A — THE BENCHMARK ARTWORK FIXTURE: "Cedar Hollow House".
//
// An ORIGINAL, deterministically generated architectural ink illustration
// (spec §10: recognizable perspective, roof detailing, doors and windows,
// brick texture, landscaping, fine ink details, consistent line-art style).
// No external image, no AI provider, no Agent B extraction — every stroke
// is computed here from pure arithmetic, so provenance is this file.
//
// The fixture emits THREE coordinated documents from ONE stroke registry:
//   * the artwork SVG   — what the viewer ultimately sees (the registered
//                         source; variant A direct-strokes the same paths);
//   * the guide map     — ordered centerline geometry per object (the
//                         how-the-hand-draws layer; disk radius GUIDE_R);
//   * the object masks  — capsule authorizations per semantic object (the
//                         which-pixels-may-show layer; pad = MASK_PAD).
//
// THE MARGIN LAW (the audit at the bottom is the arbiter): distinct
// semantic objects keep their centerlines ≥ MIN_FOREIGN apart — EXCEPT the
// two DECLARED demo pairs (§8's "explicitly authored" cross-object
// proximity), which hug inside [DEMO_MIN, DEMO_MAX] so the shared-reveal
// arm (B) genuinely grazes neighbor ink while the object-isolated arm (C)
// clips it (the hug − hw_foreign > MASK_PAD ⇒ neighbor ink never sits
// inside the other object's capsule). The generator REFUSES to emit an
// artwork that violates the law — the certification's zero-leakage
// thresholds hold by construction.
//
// Artistic-occlusion convention: where one object passes IN FRONT of
// another (the demo cloud before the gable courses, the bush before the
// side band, the path before the band bottom), the occluded ink is NOT
// DRAWN through the occluder — its strokes split around the occluder with
// a 16-unit paper gap, so no ink hides under a wash and every gap obeys
// the margin law.

import { sha256Hex } from "../src/lib/ibismuh/canonical";
import { pathSegments, sanitizeSvg } from "../src/lib/ibismuh/render-kernel/svg";
import {
  validateRegisteredInkAsset,
  type RegisteredInkAsset,
  type RegisteredInkGuide,
  type RegisteredInkObject,
  type RegisteredInkSourceMask,
} from "../src/lib/ibismuh/whiteboard/registered-ink";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";

// ---------- the source space (the ONE coordinate system, spec §4) ----------
export const HOUSE_W = 1600;
export const HOUSE_H = 1000;

const INK = "#263342";
const W_OUTLINE = 3.4;
const W_DETAIL = 2.4;
const W_FINE = 1.6;
export const GUIDE_R = 9; // the reveal disk radius (every guide)
export const MASK_PAD = 3; // the authorization capsule pad (every object)
const MIN_FOREIGN = 13; // the centerline margin between distinct objects
const DEMO_MIN = 5; // declared demo pairs hug inside this window
const DEMO_MAX = 8;

const f = (n: number): string => String(Math.round(n * 100) / 100);

// ---------- the stroke registry ----------
interface StrokeDef {
  id: string;
  object: string;
  d: string;
  width: number;
}
interface WashDef {
  id: string;
  object: string;
  d: string;
  fill: string;
  opacity: number;
}
const strokes: StrokeDef[] = [];
const washes: WashDef[] = [];
let seq = 0;

function addStroke(object: string, d: string, width: number): string {
  seq += 1;
  const id = `${object.slice(0, 2)}s${seq}`;
  strokes.push({ id, object, d, width });
  return id;
}
function addWash(object: string, d: string, fill: string, opacity: number): void {
  seq += 1;
  washes.push({ id: `w${seq}`, object, d, fill, opacity });
}

/**
 * SCRIBBLE-FILL GUIDES (guides-only geometry — never artwork): the wash
 * regions are REVEALED, not stroked, so each object's guide map carries
 * fill sweeps that walk its washes with a wider reveal radius (FILL_R —
 * disks of r=16 on rows 28 apart fully cover the wash band). The sweeps
 * stop 24 short of every foreign box (the reach 16 + 8 clear), so the
 * shared arm never bleeds across an opening and the object arm's capsule
 * (pad FILL_PAD = 16 along the sweeps) authorizes exactly the wash band.
 */
interface FillDef {
  object: string;
  d: string;
}
const fillGuides: FillDef[] = [];
function addFill(object: string, d: string): void {
  fillGuides.push({ object, d: d.replace(/M /g, "M ").replace(/ {2}/g, " ") });
}

// ---------- geometry helpers (path data in source space) ----------
type Pt = [number, number];
const seg = (a: Pt, b: Pt): string => `M ${f(a[0])} ${f(a[1])} L ${f(b[0])} ${f(b[1])}`;
function polyD(pts: Pt[], close = false): string {
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${f(p[0])} ${f(p[1])}`).join(" ");
  return close ? `${d} Z` : d;
}
const rectD = (x0: number, y0: number, x1: number, y1: number): string =>
  polyD([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true);
function circleD(cx: number, cy: number, r: number): string {
  const k = r * 0.5523;
  return (
    `M ${f(cx + r)} ${f(cy)} C ${f(cx + r)} ${f(cy - k)} ${f(cx + k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} ` +
    `C ${f(cx - k)} ${f(cy - r)} ${f(cx - r)} ${f(cy - k)} ${f(cx - r)} ${f(cy)} ` +
    `C ${f(cx - r)} ${f(cy + k)} ${f(cx - k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} ` +
    `C ${f(cx + k)} ${f(cy + r)} ${f(cx + r)} ${f(cy + k)} ${f(cx + r)} ${f(cy)} Z`
  );
}
/** Closed scalloped ellipse — the foliage/bush convention. `bulge` is the
 *  APEX overshoot factor of each lobe; the quadratic CONTROL factor is
 *  derived so the curve's extremum actually reaches it (a Q apex between
 *  two rim points lands at 0.25·P0 + 0.5·C + 0.25·P1). `phaseDeg` aims a
 *  bulge at a chosen direction (the demo hugs need one at local 270°). */
function cloudD(cx: number, cy: number, rx: number, ry: number, rotDeg: number, lobes: number, phaseDeg = 0, bulge = 1.16): string {
  const rot = (rotDeg * Math.PI) / 180;
  const phase = (phaseDeg * Math.PI) / 180;
  const k = 2 * bulge - Math.cos(Math.PI / lobes); // control factor for the apex to reach `bulge`
  const w = (ex: number, ey: number): Pt => [
    cx + ex * Math.cos(rot) - ey * Math.sin(rot),
    cy + ex * Math.sin(rot) + ey * Math.cos(rot),
  ];
  const pts: Pt[] = [];
  for (let i = 0; i < lobes; i++) {
    const a0 = phase + (i / lobes) * 2 * Math.PI;
    const am = phase + ((i + 0.5) / lobes) * 2 * Math.PI;
    pts.push(w(rx * Math.cos(a0), ry * Math.sin(a0)));
    pts.push(w(rx * k * Math.cos(am), ry * k * Math.sin(am)));
  }
  const parts: string[] = [`M ${f(pts[0][0])} ${f(pts[0][1])}`];
  for (let i = 1; i < pts.length; i += 2) {
    const nxt = pts[(i + 1) % pts.length];
    parts.push(`Q ${f(pts[i][0])} ${f(pts[i][1])} ${f(nxt[0])} ${f(nxt[1])}`);
  }
  return parts.join(" ") + " Z";
}
const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const lerpN = (a: Pt, b: Pt, t: number): Pt => [f2(a[0] + (b[0] - a[0]) * t), f2(a[1] + (b[1] - a[1]) * t)];
const f2 = (n: number): number => Math.round(n * 100) / 100;

/** Parallel tick strokes: starts spread from `a` to `b`, each tick (dx, dy). */
function tickRow(object: string, a: Pt, b: Pt, tickDx: number, tickDy: number, count: number, width: number): void {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1);
    const x = f2(a[0] + (b[0] - a[0]) * t);
    const y = f2(a[1] + (b[1] - a[1]) * t);
    addStroke(object, seg([x, y], [f2(x + tickDx), f2(y + tickDy)]), width);
  }
}

/**
 * Emit one (possibly sloped) line split around forbidden boxes — the
 * occlusion-margin emitter: every sub-segment keeps ≥ 16 from each box
 * (parametric slab clipping against the box inflated by the gap).
 */
function splitLine(
  a: Pt,
  b: Pt,
  boxes: Array<{ x0: number; y0: number; x1: number; y1: number }>,
  minLen = 20,
  gap = 16
): Array<[Pt, Pt]> {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1) return [];
  const GAP = gap;
  const blocked: Array<[number, number]> = [];
  for (const bx of boxes) {
    const x0 = bx.x0 - GAP, x1 = bx.x1 + GAP, y0 = bx.y0 - GAP, y1 = bx.y1 + GAP;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-9) {
      if (a[0] < x0 || a[0] > x1) continue;
    } else {
      // Parametric t is normalized by the FULL delta (not the unit vector).
      const ta = (x0 - a[0]) / dx, tb = (x1 - a[0]) / dx;
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (Math.abs(dy) < 1e-9) {
      if (a[1] < y0 || a[1] > y1) continue;
    } else {
      const ta = (y0 - a[1]) / dy, tb = (y1 - a[1]) / dy;
      t0 = Math.max(t0, Math.min(ta, tb));
      t1 = Math.min(t1, Math.max(ta, tb));
    }
    if (t1 > t0) blocked.push([t0, t1]);
  }
  blocked.sort((p, q) => p[0] - q[0]);
  const out: Array<[Pt, Pt]> = [];
  let cursor = 0;
  const emit = (t0: number, t1: number): void => {
    if (t1 - t0 <= 0) return;
    const p0 = lerpN(a, b, t0);
    const p1 = lerpN(a, b, t1);
    if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) >= minLen) out.push([p0, p1]);
  };
  for (const [b0, b1] of blocked) {
    if (b0 > cursor) emit(cursor, Math.min(b0, 1));
    cursor = Math.max(cursor, b1);
    if (cursor >= 1) return out;
  }
  emit(cursor, 1);
  return out;
}

function lineSplit(
  object: string,
  a: Pt,
  b: Pt,
  boxes: Array<{ x0: number; y0: number; x1: number; y1: number }>,
  width: number,
  minLen = 20,
  gap = 16
): void {
  for (const [p0, p1] of splitLine(a, b, boxes, minLen, gap)) addStroke(object, seg(p0, p1), width);
}

// ---------------------------------------------------------------------------
// KEY GEOMETRY (hand-laid, source space, y down)
// ---------------------------------------------------------------------------
const FX0 = 470, FX1 = 1085, FTOP = 408, FBOT = 845; // facade rect
const SX0 = 1085, SX1 = 1345, STOP = 471, SBOT = 872; // side wall quad (receding right)
const GX0 = 445, GEAVE = 395, GX1 = 1109; // gable base corners
const APEX: Pt = [777, 210];
const RIDGE_B: Pt = [1102, 262];
const EAVE_B: Pt = [1369, 455];
const WIN1 = { x0: 782, y0: 470, x1: 902, y1: 590 };
const WIN2 = { x0: 942, y0: 470, x1: 1062, y1: 590 };
const WIN3 = { x0: 1150, y0: 510, x1: 1235, y1: 640 }; // side window (front-edge coords)
const FRAME = { x0: 585, y0: 610, x1: 720, y1: 845 }; // door trim (walls object, open at the bottom)
const SLAB = { x0: 599, y0: 624, x1: 706, y1: 831 }; // door slab (door object)
const rakeY = (x: number): number => APEX[1] + ((x - APEX[0]) / (GX1 - APEX[0])) * (GEAVE - APEX[1]);
void rakeY;

// THE DEMO CLOUD (land) — a foliage mass hugging the roof's LEFT rake from
// inside the gable at ~7.5 units: the declared demo pair with the roof.
const RAKE_L: Pt = [GX0, GEAVE];
const RAKE_LEN = Math.hypot(APEX[0] - GX0, APEX[1] - GEAVE); // 379.8
const RAKE_U: Pt = [(APEX[0] - GX0) / RAKE_LEN, (APEX[1] - GEAVE) / RAKE_LEN];
const RAKE_N: Pt = [-RAKE_U[1], RAKE_U[0]]; // inward normal (0.487, 0.874)
const CLOUD_HUG = 7.5;
const C4 = (() => {
  const anchor = lerp(RAKE_L, APEX, 0.55);
  const off = CLOUD_HUG + 1.16 * 28;
  // Aim a lobe BULGE at the rake (local 270° = the inward-normal's opposite,
  // i.e. toward the rake): phase = 270 − 180/lobes.
  const lobes = 7;
  return {
    cx: anchor[0] + RAKE_N[0] * off,
    cy: anchor[1] + RAKE_N[1] * off,
    rx: 80, ry: 28,
    rot: (Math.atan2(APEX[1] - GEAVE, APEX[0] - GX0) * 180) / Math.PI,
    lobes,
    phase: 270 - 180 / lobes,
  };
})();
// THE DEMO BUSH (land) — hugging the side wall's bottom edge from below.
const WB_A: Pt = [SX0, FBOT];
const WB_B: Pt = [SX1, SBOT];
const WB_LEN = Math.hypot(SX1 - SX0, SBOT - FBOT); // 261.4
const WB_U: Pt = [(SX1 - SX0) / WB_LEN, (SBOT - FBOT) / WB_LEN];
const WB_N: Pt = [-WB_U[1], WB_U[0]]; // outward (below-wall) normal
const BUSH_HUG = 7.5;
const BUSH = (() => {
  const anchor = lerp(WB_A, [SX1, SBOT], 0.85);
  const off = BUSH_HUG + 1.16 * 42;
  const lobes = 8;
  return {
    cx: anchor[0] + WB_N[0] * off,
    cy: anchor[1] + WB_N[1] * off,
    rx: 80, ry: 42,
    rot: (Math.atan2(SBOT - FBOT, SX1 - SX0) * 180) / Math.PI,
    lobes,
    phase: 270 - 180 / lobes,
  };
})();
const C1 = { cx: 300, cy: 620, rx: 130, ry: 95, rot: 0 }; // the tree crown
const C2 = { cx: 200, cy: 700, rx: 95, ry: 70, rot: 0 }; // the secondary crown

// Occlusion boxes (lineSplit consumes these; coordinates are ink bounds).
const box = (x0: number, y0: number, x1: number, y1: number) => ({ x0, y0, x1, y1 });
const WIN_BOX = box(WIN1.x0 - 16, WIN1.y0 - 16, WIN2.x1 + 16, 646);
const DOOR_BOX = box(FRAME.x0 - 16, FRAME.y0 - 16, 772, FBOT + 16); // trim + the recess strip zone
const EAVE_HATCH_BOX = box(468, 408, 1072, 455.9);
const W3_BOX = box(WIN3.x0 - 16, WIN3.y0 - 16, WIN3.x1 + 18, 706); // window + sill (+16 margins)
const CLOUD_BOX = box(C4.cx - 84, C4.cy - 54, C4.cx + 84, C4.cy + 54); // the scallop's bbox
const BUSH_BOX = box(BUSH.cx - 94, BUSH.cy - 50, BUSH.cx + 94, BUSH.cy + 50);
const PATH_BOX = box(543, 866, 732, 1000); // the flagstone path's opening in the band
const STONE1 = { x0: 575, y0: 896, x1: 700, y1: 922 };
const STONE2 = { x0: 550, y0: 938, x1: 715, y1: 972 };
const STONE3 = { x0: 520, y0: 984, x1: 735, y1: 996 };

// ---------------------------------------------------------------------------
// THE STROKES, object by object (object order = reveal order:
// walls, roof, door, windows, chimney, brick, land, shade)
// ---------------------------------------------------------------------------
const OBJ_W = "walls", OBJ_R = "roof", OBJ_D = "door", OBJ_N = "windows";
const OBJ_C = "chimney", OBJ_B = "brick", OBJ_L = "land", OBJ_S = "shade";

// --- WALLS: facade + side wall (closed containers), washes, clapboard ---
addStroke(OBJ_W, rectD(FX0, FTOP, FX1, FBOT), W_OUTLINE); // 1 the facade
const SIDEWALL_ID = addStroke(OBJ_W, polyD([[SX0, FTOP], [SX1, STOP], [SX1, SBOT], [SX0, FBOT]], true), W_OUTLINE); // 2
addWash(OBJ_W, rectD(FX0 + 2, FTOP + 2, FX1 - 2, FBOT - 2), "#f2e8d8", 0.45);
addWash(OBJ_W, polyD([[SX0 + 2, FTOP + 3], [SX1 - 2, STOP + 3], [SX1 - 2, SBOT - 2], [SX0 + 2, FBOT - 2]], true), "#e7dcca", 0.4);
// The door trim (open at the bottom — the slab closes the opening).
addStroke(OBJ_W, polyD([[FRAME.x0, FRAME.y1], [FRAME.x0, FRAME.y0], [FRAME.x1, FRAME.y0], [FRAME.x1, FRAME.y1]], false), W_OUTLINE);
// Facade clapboard — horizontal courses through the window/door/hatch boxes.
for (const y of [456, 482, 508, 534, 560, 586, 612, 638, 664, 690, 716, 742, 768, 794, 820]) {
  lineSplit(OBJ_W, [FX0 + 12, y], [FX1 - 12, y], [WIN_BOX, DOOR_BOX, EAVE_HATCH_BOX], W_FINE);
}
// Side-wall clapboard — receding courses (parallel to the wall's top edge).
const SIDE_SLOPE = (STOP - FTOP) / (SX1 - SX0);
for (const y0 of [487, 513, 539, 565, 591, 617, 643, 669, 695, 721, 747, 773, 799]) {
  const x0 = SX0 + 12, x1 = SX1 - 12;
  lineSplit(OBJ_W, [x0, y0], [x1, y0 + (x1 - x0) * SIDE_SLOPE], [W3_BOX], W_FINE);
}

// --- ROOF: gable (closed), right plane (closed), shingles, weathervane ---
const GABLE_ID = addStroke(OBJ_R, polyD([RAKE_L, APEX, [GX1, GEAVE]], true), W_OUTLINE); // rakes + front eave
addStroke(OBJ_R, polyD([APEX, RIDGE_B, EAVE_B, [GX1, GEAVE]], true), W_OUTLINE); // the right roof plane
// The washes inset toward the CENTROID (strictly interior probes — the
// fill-after-outline law tests the wash's first point against the
// container's polygon, and a boundary point is numerically outside).
const quadC: Pt = [
  (APEX[0] + RIDGE_B[0] + EAVE_B[0] + GX1) / 4,
  (APEX[1] + RIDGE_B[1] + EAVE_B[1] + GEAVE) / 4,
];
const triC: Pt = [(RAKE_L[0] + APEX[0] + GX1) / 3, (RAKE_L[1] + APEX[1] + GEAVE) / 3];
const shrink = (c: Pt, v: Pt, t: number): Pt => lerpN(c, v, t);
addWash(OBJ_R, polyD([shrink(quadC, APEX, 0.94), shrink(quadC, RIDGE_B, 0.94), shrink(quadC, EAVE_B, 0.94), shrink(quadC, [GX1, GEAVE] as Pt, 0.94)], true), "#cdd9e0", 0.5);
addWash(OBJ_R, polyD([shrink(triC, RAKE_L, 0.95), shrink(triC, APEX, 0.95), shrink(triC, [GX1, GEAVE] as Pt, 0.95)], true), "#e8e2d4", 0.5);
// Shingle courses + slope ticks on the right plane.
const ridA: Pt = APEX, ridB: Pt = RIDGE_B, evA: Pt = [GX1, GEAVE], evB: Pt = EAVE_B;
const COURSE_T = [0.16, 0.3, 0.44, 0.58, 0.72, 0.86];
for (const t of COURSE_T) addStroke(OBJ_R, seg(lerpN(ridA, evA, t), lerpN(ridB, evB, t)), W_DETAIL);
for (let k = 0; k < COURSE_T.length - 1; k++) {
  const t0 = COURSE_T[k] + 0.02, t1 = COURSE_T[k + 1] - 0.02;
  for (let u = 0.08; u <= 0.92; u += 0.12) {
    addStroke(OBJ_R, seg(lerpN(lerpN(ridA, evA, t0), lerpN(ridB, evB, t0), u), lerpN(lerpN(ridA, evA, t1), lerpN(ridB, evB, t1), u)), W_FINE);
  }
}
// Weathervane on the front ridge (rod, crossbar, head, tail, ball).
addStroke(OBJ_R, seg([900, 235.4], [900, 130]), W_DETAIL);
addStroke(OBJ_R, seg([862, 148], [938, 148]), W_DETAIL);
addStroke(OBJ_R, seg([938, 148], [924, 138]), W_FINE);
addStroke(OBJ_R, seg([938, 148], [924, 158]), W_FINE);
addStroke(OBJ_R, seg([862, 148], [876, 140]), W_FINE);
addStroke(OBJ_R, seg([862, 148], [876, 156]), W_FINE);
addStroke(OBJ_R, circleD(900, 122, 5), W_FINE);

// --- DOOR: the slab, panels, knob, grain (the trim frame belongs to walls) ---
addStroke(OBJ_D, rectD(SLAB.x0, SLAB.y0, SLAB.x1, SLAB.y1), W_OUTLINE);
addStroke(OBJ_D, rectD(612, 640, 693, 714), W_DETAIL);
addStroke(OBJ_D, rectD(612, 734, 693, 808), W_DETAIL);
addStroke(OBJ_D, circleD(694, 724, 5), W_DETAIL);
addStroke(OBJ_D, seg([620, 650], [620, 704]), W_FINE);
addStroke(OBJ_D, seg([684, 744], [684, 798]), W_FINE);

// --- WINDOWS: frames, glass washes, mullions, sills, glints ---
function emitWindow(x0: number, y0: number, x1: number, y1: number): void {
  addStroke(OBJ_N, rectD(x0, y0, x1, y1), W_OUTLINE);
  addStroke(OBJ_N, rectD(x0 + 10, y0 + 10, x1 - 10, y1 - 10), W_DETAIL);
  addWash(OBJ_N, rectD(x0 + 12, y0 + 12, x1 - 12, y1 - 12), "#dce8ee", 0.5);
  addStroke(OBJ_N, seg([(x0 + x1) / 2, y0 + 10], [(x0 + x1) / 2, y1 - 10]), W_DETAIL);
  addStroke(OBJ_N, seg([x0 + 10, (y0 + y1) / 2], [x1 - 10, (y0 + y1) / 2]), W_DETAIL);
  addStroke(OBJ_N, seg([x0 - 8, y1 + 10], [x1 + 8, y1 + 10]), W_DETAIL); // sill
  addStroke(OBJ_N, seg([x0 + 22, y0 + 22], [x0 + 44, y0 + 44]), W_FINE); // glint
}
emitWindow(WIN1.x0, WIN1.y0, WIN1.x1, WIN1.y1);
emitWindow(WIN2.x0, WIN2.y0, WIN2.x1, WIN2.y1);
// Side window (perspective quad: the back edge skews up-right).
const W3Q: Pt[] = [[WIN3.x0, WIN3.y0], [WIN3.x1, WIN3.y0 + 17], [WIN3.x1, WIN3.y1 + 22], [WIN3.x0, WIN3.y1]];
const W3IN: Pt[] = [[WIN3.x0 + 10, WIN3.y0 + 9], [WIN3.x1 - 8, WIN3.y0 + 23], [WIN3.x1 - 8, WIN3.y1 + 15], [WIN3.x0 + 10, WIN3.y1 - 8]];
addStroke(OBJ_N, polyD(W3Q, true), W_OUTLINE);
addStroke(OBJ_N, polyD(W3IN, true), W_DETAIL);
addWash(OBJ_N, polyD(W3IN.map((p) => [p[0] + 1, p[1] + 1] as Pt), true), "#dce8ee", 0.5);
addStroke(OBJ_N, seg(lerpN(W3IN[0], W3IN[3], 0.5), lerpN(W3IN[1], W3IN[2], 0.5)), W_DETAIL);
addStroke(OBJ_N, seg(lerpN(W3IN[0], W3IN[1], 0.5), lerpN(W3IN[3], W3IN[2], 0.5)), W_DETAIL);
addStroke(OBJ_N, seg([WIN3.x0 - 8, WIN3.y1 + 32], [WIN3.x1 + 6, WIN3.y1 + 50]), W_DETAIL); // skewed sill

// --- CHIMNEY: a stack rising past the roof's right HIP edge (into the sky;
//     its base rides 18 units off the hip edge — no occlusion, no crossing) ---
const hipY = (x: number): number => RIDGE_B[1] + ((x - RIDGE_B[0]) / (EAVE_B[0] - RIDGE_B[0])) * (EAVE_B[1] - RIDGE_B[1]);
const HIP_UX = (EAVE_B[0] - RIDGE_B[0]) / Math.hypot(EAVE_B[0] - RIDGE_B[0], EAVE_B[1] - RIDGE_B[1]);
const CHIM_INSET = 18; // perpendicular clearance to the hip edge
const CHIM_V = CHIM_INSET / HIP_UX; // the vertical offset giving that clearance
const CHIM = { x0: 1150, x1: 1225, top: 100 };
addStroke(OBJ_C, polyD(
  [[CHIM.x0, CHIM.top], [CHIM.x1, CHIM.top], [CHIM.x1, hipY(CHIM.x1) - CHIM_V], [CHIM.x0, hipY(CHIM.x0) - CHIM_V]],
  true
), W_OUTLINE); // the stack (base edge parallel to the hip)
addStroke(OBJ_C, rectD(1138, 84, 1237, 100), W_OUTLINE); // the cap slab
addWash(OBJ_C, polyD(
  [[CHIM.x0 + 2, CHIM.top + 2], [CHIM.x1 - 2, CHIM.top + 2], [CHIM.x1 - 2, hipY(CHIM.x1) - CHIM_V - 2], [CHIM.x0 + 2, hipY(CHIM.x0) - CHIM_V - 2]],
  true
), "#d9b8a8", 0.45);
for (const y of [120, 142, 164, 186, 208, 230, 252]) {
  addStroke(OBJ_C, seg([CHIM.x0 + 4, y], [CHIM.x1 - 4, y]), W_FINE); // brick courses
}

// --- BRICKWORK: foundation bands (the wall bottoms are the band tops) ---
const BAND_Y = 882, BAND_C1 = 861, BAND_C2 = 874;
lineSplit(OBJ_B, [FX0, BAND_Y], [FX1, BAND_Y], [PATH_BOX], W_DETAIL); // front band bottom (the path opening)
lineSplit(OBJ_B, [FX0 + 12, BAND_C1], [FX1 - 12, BAND_C1], [], W_FINE);
lineSplit(OBJ_B, [FX0 + 12, BAND_C2], [FX1 - 12, BAND_C2], [], W_FINE);
let flip = false;
for (let x = 484; x <= 1071; x += 22) {
  if (x > PATH_BOX.x0 - 16 && x < PATH_BOX.x1 + 16) continue; // the path opening
  const y0 = flip ? 876 : 863;
  const y1 = flip ? 880.5 : 871.5;
  addStroke(OBJ_B, seg([x, y0], [x, y1]), W_FINE); // brick joints
  flip = !flip;
}
// Side band — receding bottom line + joints, interrupted by the demo bush.
lineSplit(OBJ_B, [SX0 + 7, BAND_Y + 2], [SX1 + 7, BAND_Y + 28], [BUSH_BOX], W_DETAIL);
const bandBottomY = (x: number): number => BAND_Y + 2 + ((x - SX0 - 7) / (SX1 + 7 - SX0 - 7)) * 26;
for (let x = 1104; x <= 1180; x += 19) {
  const y = bandBottomY(x);
  addStroke(OBJ_B, seg([x, y + 5], [x, y + 13]), W_FINE);
}

// --- LANDSCAPING: ground, flagstones, tree, crowns, bush, tufts, flowers ---
addStroke(OBJ_L, seg([60, 884], [452, 884]), W_DETAIL); // ground left of the house
addStroke(OBJ_L, seg([1370, 913], [1560, 931]), W_DETAIL); // ground right (past the bush)
addStroke(OBJ_L, seg([120, 930], [400, 938]), W_FINE); // ground contour
addStroke(OBJ_L, seg([1430, 950], [1555, 958]), W_FINE); // ground contour
addStroke(OBJ_L, rectD(STONE1.x0, STONE1.y0, STONE1.x1, STONE1.y1), W_DETAIL);
addStroke(OBJ_L, rectD(STONE2.x0, STONE2.y0, STONE2.x1, STONE2.y1), W_DETAIL);
addStroke(OBJ_L, rectD(STONE3.x0, STONE3.y0, STONE3.x1, STONE3.y1), W_DETAIL);
addStroke(OBJ_L, polyD([[315, 884], [322, 712], [340, 700], [345, 884]], true), W_OUTLINE); // trunk
addStroke(OBJ_L, seg([331, 712], [286, 662]), W_DETAIL); // branch
addStroke(OBJ_L, seg([338, 700], [376, 648]), W_DETAIL); // branch
addStroke(OBJ_L, cloudD(C1.cx, C1.cy, C1.rx, C1.ry, C1.rot, 9), W_OUTLINE);
addStroke(OBJ_L, cloudD(C2.cx, C2.cy, C2.rx, C2.ry, C2.rot, 7), W_OUTLINE);
const CLOUD_ID = addStroke(OBJ_L, cloudD(C4.cx, C4.cy, C4.rx, C4.ry, C4.rot, C4.lobes, C4.phase), W_OUTLINE); // THE DEMO CLOUD
addWash(OBJ_L, polyD([[319, 880], [324, 716], [338, 706], [341, 880]], true), "#b99a78", 0.4);
addWash(OBJ_L, cloudD(C1.cx, C1.cy, C1.rx * 0.92, C1.ry * 0.92, C1.rot, 9), "#d5e3c4", 0.5);
addWash(OBJ_L, cloudD(C2.cx, C2.cy, C2.rx * 0.92, C2.ry * 0.92, C2.rot, 7), "#d5e3c4", 0.5);
addWash(OBJ_L, cloudD(C4.cx, C4.cy, C4.rx * 0.9, C4.ry * 0.9, C4.rot, C4.lobes, C4.phase), "#cfe0bd", 0.5);
addStroke(OBJ_L, seg([270, 600], [300, 628]), W_FINE); // foliage squiggles
addStroke(OBJ_L, seg([330, 590], [352, 616]), W_FINE);
addStroke(OBJ_L, seg([240, 660], [268, 682]), W_FINE);
const BUSH_ID = addStroke(OBJ_L, cloudD(BUSH.cx, BUSH.cy, BUSH.rx, BUSH.ry, BUSH.rot, BUSH.lobes, BUSH.phase), W_OUTLINE); // THE DEMO BUSH
addWash(OBJ_L, cloudD(BUSH.cx, BUSH.cy, BUSH.rx * 0.9, BUSH.ry * 0.9, BUSH.rot, BUSH.lobes, BUSH.phase), "#d5e3c4", 0.5);
addStroke(OBJ_L, seg([1268, 916], [1296, 934]), W_FINE); // bush squiggles
addStroke(OBJ_L, seg([1318, 908], [1344, 928]), W_FINE);
addStroke(OBJ_L, seg([1360, 930], [1384, 948]), W_FINE);
const tufts: Array<[number, number, number]> = [[150, 884, 1], [250, 884, -1], [390, 884, 1], [1436, 916, 1], [1504, 924, -1]];
for (const [tx, ty, s] of tufts) {
  addStroke(OBJ_L, seg([tx, ty], [f2(tx - 7 * s), f2(ty - 16)]), W_FINE);
  addStroke(OBJ_L, seg([tx, ty], [f2(tx + 1 * s), f2(ty - 20)]), W_FINE);
  addStroke(OBJ_L, seg([tx, ty], [f2(tx + 8 * s), f2(ty - 14)]), W_FINE);
}
for (const fx of [485, 505, 525]) {
  addStroke(OBJ_L, seg([fx, 930], [fx, 910]), W_FINE); // stems
  addStroke(OBJ_L, circleD(fx, 904, 6), W_FINE); // heads
}

// --- SHADING: hatch groups, each ≥ 14 from every neighbor's ink ---
tickRow(OBJ_S, [484, 424], [1016, 424], 24, 16, 23, W_FINE); // under-eave ticks (vertical)
tickRow(OBJ_S, [736, 614], [736, 798], 20, 14, 9, W_FINE); // door recess (diagonal)
tickRow(OBJ_S, [800, 616], [896, 616], 24, 14, 4, W_FINE); // under W1's sill
tickRow(OBJ_S, [950, 616], [1020, 616], 24, 14, 4, W_FINE); // under W2's sill
tickRow(OBJ_S, [284, 898], [284, 912], 26, 3, 4, W_FINE); // tree shadow (horizontal)

// ---------------------------------------------------------------------------
// THE SCRIBBLE-FILL SWEEPS — the reveal-side fills (guides only)
// ---------------------------------------------------------------------------
const FILL_R = 16;
const FILL_PAD = 16;
const FILL_GAP = 20; // the sweeps' clearance to every foreign box
const rakeLeftDx = APEX[0] - GX0;
const rakeRightDx = GX1 - APEX[0];

// Facade wash — horizontal sweeps through the opening/hatch boxes.
for (let y = 480; y <= 832; y += 28) {
  for (const [p0, p1] of splitLine([FX0 + 12, y], [FX1 - 12, y], [WIN_BOX, DOOR_BOX, EAVE_HATCH_BOX], 24, FILL_GAP)) {
    addFill(OBJ_W, seg(p0, p1));
  }
}
// Side wall wash — sloped sweeps (inside the quad, clear of W3 and the bush).
for (let y0 = 500; y0 <= 790; y0 += 30) {
  const x0 = SX0 + 12, x1 = SX1 - 12;
  for (const [p0, p1] of splitLine([x0, y0], [x1, y0 + (x1 - x0) * SIDE_SLOPE], [W3_BOX, BUSH_BOX], 24, FILL_GAP)) {
    addFill(OBJ_W, seg(p0, p1));
  }
}
// Roof plane wash — sweeps parallel to the eave, ends inset 9%.
for (let i = 0; i < 8; i++) {
  const t = 0.1 + i * 0.117;
  const p1 = lerpN(ridA, evA, t);
  const p2 = lerpN(ridB, evB, t);
  addFill(OBJ_R, seg(lerpN(p1, p2, 0.09), lerpN(p1, p2, 0.91)));
}
// Gable wash — horizontal sweeps inside the triangle, clear of the demo cloud.
for (let y = 236; y <= 380; y += 28) {
  const xl = GX0 + ((GEAVE - y) / 185) * rakeLeftDx + 22 * (332 / 379.8);
  const xr = GX1 - ((y - APEX[1]) / 185) * rakeRightDx - 22 * (332 / 379.8);
  if (xr - xl < 40) continue;
  for (const [p0, p1] of splitLine([xl, y], [xr, y], [CLOUD_BOX], 24, FILL_GAP)) {
    addFill(OBJ_R, seg(p0, p1));
  }
}
// Window glass fills (three panes' interiors).
for (const wx of [[WIN1.x0, WIN1.y0, WIN1.x1, WIN1.y1], [WIN2.x0, WIN2.y0, WIN2.x1, WIN2.y1]] as Array<[number, number, number, number]>) {
  for (let y = wx[1] + 30; y <= wx[3] - 26; y += 28) {
    addFill(OBJ_N, seg([wx[0] + 24, y], [wx[2] - 24, y]));
  }
}
for (const tt of [0.3, 0.7]) {
  addFill(OBJ_N, seg(lerpN(W3IN[0], W3IN[3], tt), lerpN(W3IN[1], W3IN[2], tt)));
}
// Chimney wash — horizontal sweeps inside the stack.
for (const y of [118, 146, 174, 202, 230, 258]) {
  addFill(OBJ_C, seg([CHIM.x0 + 8, y], [CHIM.x1 - 8, y]));
}
// Trunk wash — vertical sweeps inside the trunk polygon.
for (const x of [323, 330, 338]) {
  addFill(OBJ_L, seg([x, 716], [x, 878]));
}
// Crown washes — horizontal sweeps inside the 0.75-ellipse insets.
const c1rx = C1.rx * 0.75, c1ry = C1.ry * 0.75;
for (let y = 560; y <= 700; y += 28) {
  const dy2 = 1 - ((y - C1.cy) / c1ry) ** 2;
  if (dy2 <= 0.02) continue;
  const half = c1rx * Math.sqrt(dy2) - 8;
  addFill(OBJ_L, seg([C1.cx - half, y], [C1.cx + half, y]));
}
const c2rx = C2.rx * 0.75, c2ry = C2.ry * 0.75;
for (let y = 664; y <= 748; y += 28) {
  const dy2 = 1 - ((y - C2.cy) / c2ry) ** 2;
  if (dy2 <= 0.02) continue;
  const half = c2rx * Math.sqrt(dy2) - 8;
  addFill(OBJ_L, seg([C2.cx - half, y], [C2.cx + half, y]));
}
// The demo cloud + demo bush washes — sweeps parallel to their hug edges.
for (const d of [26, 40]) {
  addFill(OBJ_L, seg(
    [RAKE_L[0] + (APEX[0] - RAKE_L[0]) * 0.42 + RAKE_N[0] * d, RAKE_L[1] + (APEX[1] - RAKE_L[1]) * 0.42 + RAKE_N[1] * d],
    [RAKE_L[0] + (APEX[0] - RAKE_L[0]) * 0.68 + RAKE_N[0] * d, RAKE_L[1] + (APEX[1] - RAKE_L[1]) * 0.68 + RAKE_N[1] * d]
  ));
  addFill(OBJ_L, seg(
    [WB_A[0] + (WB_B[0] - WB_A[0]) * 0.66 + WB_N[0] * d, WB_A[1] + (WB_B[1] - WB_A[1]) * 0.66 + WB_N[1] * d],
    [WB_A[0] + (WB_B[0] - WB_A[0]) * 0.98 + WB_N[0] * d, WB_A[1] + (WB_B[1] - WB_A[1]) * 0.98 + WB_N[1] * d]
  ));
}

// ---------------------------------------------------------------------------
// THE MARGIN AUDIT — the generator's own ground truth (§8 + §9 by construction)
// ---------------------------------------------------------------------------

function strokeSamples(s: StrokeDef, step = 2): Pt[] {
  const segs = pathSegments(s.d);
  const pts: Pt[] = [];
  for (const g of segs) {
    for (let i = 1; i < g.points.length; i++) {
      const a = g.points[i - 1];
      const b = g.points[i];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const n = Math.max(1, Math.ceil(l / step));
      for (let k = 0; k < n; k++) {
        pts.push([a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n]);
      }
    }
  }
  return pts;
}

function segSegDist(p1: Pt, p2: Pt, p3: Pt, p4: Pt): number {
  const d1x = p2[0] - p1[0], d1y = p2[1] - p1[1];
  const d2x = p4[0] - p3[0], d2y = p4[1] - p3[1];
  const denom = d1x * d2y - d1y * d2x;
  if (Math.abs(denom) > 1e-12) {
    const t = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / denom;
    const u = ((p3[0] - p1[0]) * d1y - (p3[1] - p1[1]) * d1x) / denom;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0; // proper crossing
  }
  const dd = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const clamp = (v: number, a: Pt, b: Pt): Pt => {
    const len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
    if (len2 === 0) return a;
    const t = Math.max(0, Math.min(1, ((v[0] - a[0]) * (b[0] - a[0]) + (v[1] - a[1]) * (b[1] - a[1])) / len2));
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  return Math.min(
    dd(clamp(p3, p1, p2), p3), dd(clamp(p4, p1, p2), p4),
    dd(clamp(p1, p3, p4), p1), dd(clamp(p2, p3, p4), p2),
  );
}

function chainDist(A: Pt[], B: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < A.length && best > 1e-9; i++) {
    for (let j = 1; j < B.length; j++) {
      const d = segSegDist(A[i - 1], A[i], B[j - 1], B[j]);
      if (d < best) best = d;
      if (best < 1e-9) return 0;
    }
  }
  return best;
}

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

export interface MarginAuditReport {
  pairsChecked: number;
  declaredPairs: string[];
  minForeignObserved: number;
  declaredObserved: Record<string, number>;
}

/**
 * THE MARGIN LAW, enforced: every cross-object stroke pair whose bounding
 * boxes come within 20 units is measured EXACTLY (segment-to-segment over
 * 2-unit resampled chains); distinct objects must clear MIN_FOREIGN except
 * the two declared demo pairs, which must hug inside [DEMO_MIN, DEMO_MAX].
 * Throws with the full violation list — the generator refuses to emit.
 */
function auditMargins(): MarginAuditReport {
  // The audit covers BOTH layers: the artwork strokes AND the fill guides
  // (guides reveal ink too — a fill sweep grazing foreign ink leaks in B).
  const geoms: Array<{ id: string; object: string; d: string }> = [
    ...strokes.map((s) => ({ id: s.id, object: s.object, d: s.d })),
    ...fillGuides.map((fl, i) => ({ id: `fx${i + 1}`, object: fl.object, d: fl.d })),
  ];
  const sampled = geoms.map((s) => strokeSamples(s as StrokeDef));
  const bboxes = sampled.map((pts) => ({
    x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])),
    y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])),
  }));
  const declared = new Set([pairKey(GABLE_ID, CLOUD_ID), pairKey(SIDEWALL_ID, BUSH_ID)]);
  const problems: string[] = [];
  let pairsChecked = 0;
  let minForeignObserved = Infinity;
  const declaredObserved: Record<string, number> = {};
  for (let i = 0; i < geoms.length; i++) {
    for (let j = i + 1; j < geoms.length; j++) {
      if (geoms[i].object === geoms[j].object) continue;
      const gap =
        Math.max(0, Math.max(bboxes[i].x0 - bboxes[j].x1, bboxes[j].x0 - bboxes[i].x1)) +
        Math.max(0, Math.max(bboxes[i].y0 - bboxes[j].y1, bboxes[j].y0 - bboxes[i].y1));
      const key = pairKey(geoms[i].id, geoms[j].id);
      const isDeclared = declared.has(key);
      if (gap > (isDeclared ? 12 : 20)) continue;
      pairsChecked += 1;
      const d = chainDist(sampled[i], sampled[j]);
      if (isDeclared) {
        declaredObserved[key] = d;
        if (d < DEMO_MIN - 0.6 || d > DEMO_MAX + 0.6) {
          problems.push(`declared demo pair ${key}: ${d.toFixed(2)} outside [${DEMO_MIN}, ${DEMO_MAX}]`);
        }
      } else if (d < MIN_FOREIGN - 0.75) {
        problems.push(
          `${geoms[i].id}(${geoms[i].object}) ↔ ${geoms[j].id}(${geoms[j].object}): ${d.toFixed(2)} < ${MIN_FOREIGN}` +
            `\n    A: ${geoms[i].d.slice(0, 110)}\n    B: ${geoms[j].d.slice(0, 110)}`
        );
      } else {
        minForeignObserved = Math.min(minForeignObserved, d);
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`wb03a fixture: the margin audit refused the artwork:\n  ${problems.join("\n  ")}`);
  }
  return { pairsChecked, declaredPairs: [...declared], minForeignObserved, declaredObserved };
}

// ---------------------------------------------------------------------------
// THE EMITTERS — one stroke registry, three coordinated documents
// ---------------------------------------------------------------------------

function buildArtworkSvg(): string {
  // Rebuild the interleaved document order: every id's numeric suffix is
  // its creation sequence (strokes and washes share the counter; washes
  // sort a half-step after the stroke created in the same call neighborhood).
  const entries: Array<{ n: number; markup: string }> = [];
  for (const s of strokes) {
    entries.push({
      n: Number(s.id.replace(/^\w\ws/, "")),
      markup: `<path id="${s.id}" d="${s.d}" fill="none" stroke="${INK}" stroke-width="${s.width}" stroke-linecap="round"/>`,
    });
  }
  for (const w of washes) {
    entries.push({
      n: Number(w.id.replace(/^w/, "")) + 0.5,
      markup: `<path id="${w.id}" d="${w.d}" fill="${w.fill}" fill-opacity="${w.opacity}"/>`,
    });
  }
  entries.sort((a, b) => a.n - b.n);
  return entries.map((e) => e.markup).join("");
}

function objectBounds(object: string): { x: number; y: number; width: number; height: number } {
  const pts = strokes.filter((s) => s.object === object).flatMap((s) => strokeSamples(s, 4));
  const x0 = Math.floor(Math.min(...pts.map((p) => p[0])) - 2);
  const y0 = Math.floor(Math.min(...pts.map((p) => p[1])) - 2);
  const x1 = Math.ceil(Math.max(...pts.map((p) => p[0])) + 2);
  const y1 = Math.ceil(Math.max(...pts.map((p) => p[1])) + 2);
  return { x: Math.max(0, x0), y: Math.max(0, y0), width: Math.min(HOUSE_W, x1) - Math.max(0, x0), height: Math.min(HOUSE_H, y1) - Math.max(0, y0) };
}

const ESSENTIAL_OBJECTS = new Set(["walls", "roof", "door", "windows"]);

function buildRegisteredInk(isolation: "shared" | "object", artwork: string): RegisteredInkAsset {
  const objectIds = [...new Set(strokes.map((s) => s.object))];
  const sourceMasks: RegisteredInkSourceMask[] = objectIds.map((o) => {
    const inkShapes = strokes.filter((s) => s.object === o).map((s) => s.d);
    const fillShapes = fillGuides.filter((fl) => fl.object === o).map((fl) => fl.d);
    return {
      id: `m-${o}`,
      shapes: [...inkShapes, ...fillShapes],
      shapePads: [...inkShapes.map(() => MASK_PAD), ...fillShapes.map(() => FILL_PAD)],
    };
  });
  const objects: RegisteredInkObject[] = objectIds.map((o) => {
    const ss = strokes.filter((s) => s.object === o);
    const ff = fillGuides.filter((fl) => fl.object === o);
    const guides: RegisteredInkGuide[] = [
      ...ss.map((s, gi) => ({
        id: `g-${s.id}`,
        pathData: s.d,
        order: gi,
        revealRadius: GUIDE_R,
        dependencies: [],
      })),
      ...ff.map((fl, fi) => ({
        id: `g-fx${objectIds.indexOf(o)}-${fi}`,
        pathData: fl.d,
        order: ss.length + fi,
        revealRadius: FILL_R,
        dependencies: [],
      })),
    ];
    return {
      id: o,
      sourceMaskId: `m-${o}`,
      guides,
      essential: ESSENTIAL_OBJECTS.has(o),
      bounds: objectBounds(o),
    };
  });
  return {
    schemaVersion: 1,
    mode: "REGISTERED_INK",
    isolation,
    maskPad: MASK_PAD,
    source: { contentHash: sha256Hex(artwork), width: HOUSE_W, height: HOUSE_H, mediaType: "image/svg+xml" },
    sourceMasks,
    objects,
  };
}

// ---------------------------------------------------------------------------
// THE FIXTURE — audit, build, validate (fail-fast at generation time)
// ---------------------------------------------------------------------------

export interface HouseFixture {
  artworkSvg: string;
  viewBox: { w: number; h: number };
  assetDirect: WhiteboardAsset;
  assetRegisteredShared: WhiteboardAsset;
  assetRegisteredObject: WhiteboardAsset;
  registeredInkShared: RegisteredInkAsset;
  registeredInkObject: RegisteredInkAsset;
  marginAudit: MarginAuditReport;
}

let cached: HouseFixture | null = null;

export function buildHouseFixtures(): HouseFixture {
  if (cached) return cached;
  const audit = auditMargins();
  const artwork = buildArtworkSvg();
  if (sanitizeSvg(artwork) !== artwork) {
    throw new Error("wb03a fixture: the sanitizer is not a no-op on the generated artwork — the content hash would drift at load");
  }
  // Fail fast: the direct-stroke asset must pass the W3 upload validator
  // (loadLibrary refuses failing uploads — variant A would vanish).
  {
    const report = validateAsset({ id: "wb03a-house-direct", svg: artwork, viewBox: { w: HOUSE_W, h: HOUSE_H }, tags: ["upload"] } as Parameters<typeof validateAsset>[0]);
    if (!report.ok) {
      const detail = report.findings.map((fd) => {
        const hit = fd.pathId ? new RegExp(`<path id="${fd.pathId}" d="([^"]{0,90})`).exec(artwork) : null;
        return `${fd.check}: ${fd.reason ?? ""} (${fd.pathId ?? ""})${hit ? ` d≈${hit[1]}` : ""}`;
      }).join(" · ");
      throw new Error(`wb03a fixture: the artwork failed the W3 upload validator: ${detail}`);
    }
  }
  const viewBox = { w: HOUSE_W, h: HOUSE_H };
  const riShared = buildRegisteredInk("shared", artwork);
  const riObject = buildRegisteredInk("object", artwork);
  for (const ri of [riShared, riObject]) {
    const probe: Parameters<typeof validateRegisteredInkAsset>[0] = {
      id: "wb03a-house-registered",
      svg: artwork,
      viewBox,
      registeredInk: ri,
    };
    const check = validateRegisteredInkAsset(probe);
    if (!check.ok) {
      throw new Error(
        `wb03a fixture: the generated registered-ink document failed registration: ` +
          check.refusals.map((r) => `${r.code}: ${r.detail}`).join(" · ")
      );
    }
  }
  const base: Omit<WhiteboardAsset, "registeredInk"> = {
    id: "wb03a-house-registered",
    svg: artwork,
    viewBox,
    tags: ["upload", "house", "architecture", "registered-ink"],
  };
  cached = {
    artworkSvg: artwork,
    viewBox,
    assetDirect: {
      id: "wb03a-house-direct",
      svg: artwork,
      viewBox,
      tags: ["upload", "house", "architecture"],
    },
    assetRegisteredShared: { ...base, registeredInk: riShared },
    assetRegisteredObject: { ...base, registeredInk: riObject },
    registeredInkShared: riShared,
    registeredInkObject: riObject,
    marginAudit: audit,
  };
  return cached;
}
