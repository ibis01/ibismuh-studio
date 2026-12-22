// GFX-SPRINT-04 §2 — the 18-SECOND PROOF (432 frames @ 24fps, 1920×1080).
//
// BOARD.md shots 2–4 exported as their local equivalent [0,432): dawn,
// the roof approach, and the cell cross-section — one continuous document,
// original authored geometry, no prerecorded substitution. The BOARD.md
// geometry law is honored exactly:
//   - horizon y=610; house x=470..1470, y=260..850
//   - roof plane corners clockwise (610,288) (1290,288) (1480,516) (420,516)
//   - the array projected into the central 70% of that trapezoid by
//     bilinear interpolation, roof border left, 3 modules × 4 cols × 6 rows
//   - sun near (310,210); the palette is the BOARD.md identity
//   - caption band x=96..1824, y=884..1026; captions 42px, labels 52px
//
// Motion law (BOARD.md shot schedule):
//   shot 2 — dawn over 72 frames (3000ms): sky, sun, shrinking shadow,
//            warm rim; camera nearly still. 120 frames total.
//   shot 3 — the approach over 96 frames (4000ms): zoom to the array,
//            surroundings dim, the selected cell (middle module, row 3,
//            col 2) pops, 18-frame hold, the final 30 frames carry the
//            camera into the match. 144 frames total.
//   shot 4 — the matched cell expands into the technical cross-section:
//            cover/contacts/silicon fan apart ~36..135px over 30 frames
//            (1250ms), the photon arrives on the upper silicon surface,
//            electron and hole separate, labelled hold. 168 frames total.
//
// The match cut is EXACT by construction: shot 4's first camera key is
// shot 3's last camera state and the selected cell keeps its world
// coordinates — its projected anchor moves 0px across the cut (the
// ENGINE.md §3 2px law, met with margin).
//
// PURE — no fs, no DOM, no clock, no randomness.
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";

// ---------------------------------------------------------------------------
// The BOARD.md palette (the film's identity — every color cites it)
// ---------------------------------------------------------------------------
const SKY_NIGHT = "#101B36";
const GROUND_NIGHT = "#0d1830";
const DISTANT = "#34466A";
const FOLIAGE = "#227D75";
const WALLS = "#F4DEC0";
const ROOF = "#B65041";
const ROOF_DEEP = "#8f3c31";
const CELLS = "#184B84";
const RAILS = "#A1CBE6";
const SUNLIGHT = "#FFCA56";
const ENERGY = "#52E6BA";
const LABEL = "#F6F8FF";
// The dawn-day sky: derived from the BOARD.md identity (indigo lightened
// toward the horizon; harmonious with the distant buildings) — original,
// consistent, and the dawn gradient is the ONE sky treatment.
const SKY_DAWN_HI = "#28395e";
const SKY_DAWN_LO = "#7fa3cf";

const FPS = 24;
const W = 1920, H = 1080;
const CX = W / 2, CY = H / 2;

// ---------------------------------------------------------------------------
// The geometry law — the roof plane and the bilinear array projection
// ---------------------------------------------------------------------------

/** The roof plane corners, clockwise (BOARD.md). */
const ROOF_TL = { x: 610, y: 288 };
const ROOF_TR = { x: 1290, y: 288 };
const ROOF_BR = { x: 1480, y: 516 };
const ROOF_BL = { x: 420, y: 516 };

/** Bilinear interpolation on the roof quad (u,v ∈ [0,1] across the plane). */
function roofAt(u: number, v: number): { x: number; y: number } {
  const a = (1 - u) * (1 - v), b = u * (1 - v), c = u * v, d = (1 - u) * v;
  return {
    x: a * ROOF_TL.x + b * ROOF_TR.x + c * ROOF_BR.x + d * ROOF_BL.x,
    y: a * ROOF_TL.y + b * ROOF_TR.y + c * ROOF_BR.y + d * ROOF_BL.y,
  };
}

const U0 = 0.15, U1 = 0.85, V0 = 0.15, V1 = 0.85; // the central 70%

/** One module's quad: module i of 3 (small gaps between modules). */
function moduleQuad(i: number): { tl: { x: number; y: number }; tr: { x: number; y: number }; br: { x: number; y: number }; bl: { x: number; y: number } } {
  const span = U1 - U0; // 0.7
  const gap = 0.02;
  const mw = (span - 2 * gap) / 3;
  const u0 = U0 + i * (mw + gap);
  const u1 = u0 + mw;
  return {
    tl: roofAt(u0, V0), tr: roofAt(u1, V0),
    br: roofAt(u1, V1), bl: roofAt(u0, V1),
  };
}

const lerpPt = (p: { x: number; y: number }, q: { x: number; y: number }, t: number) => ({
  x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t,
});

/** One CELL's quad inside module mi: col c of 4, row r of 6 (0-based). */
function cellQuad(mi: number, col: number, row: number) {
  const m = moduleQuad(mi);
  const top = lerpPt(m.tl, m.tr, col / 4);
  const topEnd = lerpPt(m.tl, m.tr, (col + 1) / 4);
  const bot = lerpPt(m.bl, m.br, col / 4);
  const botEnd = lerpPt(m.bl, m.br, (col + 1) / 4);
  const tl = lerpPt(top, bot, row / 6);
  const tr = lerpPt(topEnd, botEnd, row / 6);
  const br = lerpPt(botEnd, topEnd, (row + 1) / 6);
  const bl = lerpPt(bot, top, (row + 1) / 6);
  return { tl, tr, br, bl };
}

type Pt = { x: number; y: number };
type Cmd = { cmd: "M" | "L" | "Q" | "C" | "Z"; coords: number[] };

/** A closed polygon subpath (M…L…Z) from absolute scene vertices. */
export function polyCmds(pts: Pt[]): Cmd[] {
  const first = pts[0];
  return [
    { cmd: "M", coords: [first.x, first.y] },
    ...pts.slice(1).map((p) => ({ cmd: "L" as const, coords: [p.x, p.y] })),
    { cmd: "Z", coords: [] as number[] },
  ];
}

export function quadPath(id: string, pts: Pt[], fill: string, extra?: Partial<GraphicsElement>, stroke?: string, strokeWidth?: number): GraphicsElement {
  return {
    id, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds(pts), fill, ...(stroke !== undefined ? { stroke, strokeWidth: strokeWidth ?? 3 } : { strokeWidth: 0.01 }) },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    ...extra,
  };
}

// The three module quads + the selected cell (middle module, row 3, col 2
// → module index 1, col index 1, row index 2, 0-based).
export const MODS = [moduleQuad(0), moduleQuad(1), moduleQuad(2)];
export const SELECTED = cellQuad(1, 1, 2);
export const SEL_CX = (SELECTED.tl.x + SELECTED.br.x) / 2;
export const SEL_CY = (SELECTED.tl.y + SELECTED.br.y) / 2;
const ARRAY_CX = (MODS[0].tl.x + MODS[2].tr.x) / 2;
const ARRAY_CY = (MODS[0].tl.y + MODS[2].bl.y) / 2;

// ---------------------------------------------------------------------------
// The camera law — screen = z·(p + t − c) + c (the applier's ONE transform);
// focusing f at zoom z pins t = c − f (zoom-independent, the zoomTo law).
// ---------------------------------------------------------------------------

export function camState(zoom: number, focus: Pt): { tx: number; ty: number } {
  void zoom;
  return { tx: CX - focus.x, ty: CY - focus.y };
}

/** The screen position of a world point under a camera state. */
export function screenAt(p: Pt, zoom: number, focus: Pt): Pt {
  const t = camState(zoom, focus);
  return { x: zoom * (p.x + t.tx - CX) + CX, y: zoom * (p.y + t.ty - CY) + CY };
}

// The MATCHED camera state: shot 3's last key = shot 4's only key.
const MATCH_ZOOM = 2.42;
const MATCH_FOCUS = { x: SEL_CX, y: SEL_CY };

// ---------------------------------------------------------------------------
// Shared art — the establishing environment (the BOARD.md art board)
// ---------------------------------------------------------------------------

export function skyDawn(): GraphicsElement {
  return {
    id: "bg-sky-day", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, gradient: { from: SKY_DAWN_HI, to: SKY_DAWN_LO, angleDeg: 90 } },
    enter: { kind: "fade", durationMs: 3000, delayMs: 0, ease: "ease-in-out" },
  };
}

export function ground(): GraphicsElement {
  return {
    id: "bg-ground", kind: "shape", at: { x: CX, y: 845, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: W, h: 470, fill: GROUND_NIGHT, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
}

/** The caption band, SCREEN space (the ENGINE.md law: x=96..1824,
 *  y=884..1026). Under a camera the backing must be a WORLD rect whose
 *  PROJECTION covers that band — the inverse of the applier transform:
 *  world = (screen − c)/z + f (t = c − f). No camera ⇒ identity. */
export function capback(zoom = 1, focus: Pt = { x: CX, y: CY }, enterDelayMs = 0): GraphicsElement {
  const x0 = (96 - CX) / zoom + focus.x;
  const x1 = (1824 - CX) / zoom + focus.x;
  const y0 = (884 - CY) / zoom + focus.y;
  const y1 = (1026 - CY) / zoom + focus.y;
  return {
    id: "bg-capback", kind: "shape", at: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: x1 - x0, h: y1 - y0, fill: SKY_NIGHT, strokeWidth: 0.01 },
    opacity: 0.82,
    enter: { kind: "fade", durationMs: 420, delayMs: enterDelayMs, ease: "ease-out" },
  };
}

export function caption(id: string, text: string, delayMs: number): GraphicsElement {
  return {
    id, kind: "subhead", at: { x: 960, y: 955, scale: 1, rotateDeg: 0 },
    text: { text, sizePx: 42, weight: 600, color: LABEL, align: "center", space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" },
  };
}

/** The distant village silhouettes (one multi-subpath path per side). */
export function distSilhouettes(side: "left" | "right"): GraphicsElement {
  const base = 610;
  const mk = (xs: number[], hs: number[]): Cmd[] => {
    const cmds: Cmd[] = [];
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i], h = hs[i];
      const w = 86 + ((i * 37) % 50);
      cmds.push({ cmd: "M", coords: [x, base] });
      cmds.push({ cmd: "L", coords: [x, base - h] });
      cmds.push({ cmd: "L", coords: [x + w / 2, base - h - 14] });
      cmds.push({ cmd: "L", coords: [x + w, base - h] });
      cmds.push({ cmd: "L", coords: [x + w, base] });
      cmds.push({ cmd: "Z", coords: [] });
    }
    return cmds;
  };
  const cmds = side === "left"
    ? mk([0, 120, 240], [120, 185, 95])
    : mk([1600, 1730, 1850], [150, 105, 175]);
  return {
    id: `dist-${side}`, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: cmds, fill: DISTANT, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
}

export function tree(id: string, x: number, s: number): GraphicsElement {
  // Crown blob + trunk, ONE multi-subpath silhouette.
  const cmds: Cmd[] = [
    { cmd: "M", coords: [x, 640] },
    { cmd: "C", coords: [x - 60 * s, 600, x - 70 * s, 500, x, 470] },
    { cmd: "C", coords: [x + 70 * s, 500, x + 60 * s, 600, x, 640] },
    { cmd: "Z", coords: [] },
    { cmd: "M", coords: [x - 7 * s, 630] },
    { cmd: "L", coords: [x - 4 * s, 850] },
    { cmd: "L", coords: [x + 4 * s, 850] },
    { cmd: "L", coords: [x + 7 * s, 630] },
    { cmd: "Z", coords: [] },
  ];
  return {
    id, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: cmds, fill: FOLIAGE, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
}

export function foregroundWall(): GraphicsElement {
  // The low garden wall + two shrubs, ONE silhouette (the BOARD.md low wall).
  const cmds: Cmd[] = [
    ...polyCmds([{ x: 0, y: 806 }, { x: 1920, y: 806 }, { x: 1920, y: 868 }, { x: 0, y: 868 }]),
    { cmd: "M", coords: [120, 806] },
    { cmd: "C", coords: [140, 762, 220, 762, 240, 806] },
    { cmd: "Z", coords: [] },
    { cmd: "M", coords: [1660, 806] },
    { cmd: "C", coords: [1680, 756, 1770, 756, 1790, 806] },
    { cmd: "Z", coords: [] },
  ];
  return {
    id: "fg-wall", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: cmds, fill: "#2c3a55", strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
}

export function waterTank(): GraphicsElement {
  return quadPath("tank", [{ x: 1520, y: 630 }, { x: 1590, y: 630 }, { x: 1590, y: 700 }, { x: 1520, y: 700 }], DISTANT);
}

/** The house: walls (with chimney), roof plane, fascia, two glowing
 *  windows, the shrinking roof shadow, the ground contact shadow. */
export function house(): GraphicsElement[] {
  const group: GraphicsElement = {
    id: "house", kind: "group", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    group: { children: ["house-shadow", "house-walls", "house-roof", "house-fascia", "house-winL", "house-winR", "house-base"] },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const walls: GraphicsElement = {
    id: "house-walls", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: [
      ...polyCmds([{ x: 470, y: 516 }, { x: 1470, y: 516 }, { x: 1470, y: 850 }, { x: 470, y: 850 }]),
      ...polyCmds([{ x: 1180, y: 288 }, { x: 1250, y: 288 }, { x: 1250, y: 360 }, { x: 1180, y: 360 }]),
    ], fill: WALLS, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const roof: GraphicsElement = {
    id: "house-roof", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([ROOF_TL, ROOF_TR, ROOF_BR, ROOF_BL]), fill: ROOF, stroke: ROOF_DEEP, strokeWidth: 3 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const fascia: GraphicsElement = {
    id: "house-fascia", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([{ x: 420, y: 516 }, { x: 1480, y: 516 }, { x: 1480, y: 540 }, { x: 420, y: 540 }]), fill: ROOF_DEEP, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const win = (id: string, x: number, y: number): GraphicsElement => ({
    id, kind: "shape", at: { x, y, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 120, h: 150, fill: SUNLIGHT, stroke: "#8f6a3c", strokeWidth: 6 },
    opacity: 0.5,
    enter: { kind: "fade", durationMs: 1600, delayMs: 600, ease: "ease-in-out" },
    tweens: [{
      delayMs: 1200, durationMs: 1800,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0.5 }, { tMs: 1800, value: 0.9, ease: "ease-in-out" }] }],
    }],
  });
  const baseShadow: GraphicsElement = {
    id: "house-base", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([{ x: 500, y: 850 }, { x: 1440, y: 850 }, { x: 1490, y: 878 }, { x: 450, y: 878 }]), fill: SKY_NIGHT, strokeWidth: 0.01 },
    opacity: 0.35,
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  // The roof shadow the dawn shrinks: PIVOT-LOCAL coords (the scale channel
  // scales about `at` = the ridge-left anchor — the shadow collapses toward
  // the ridge as the sun clears it).
  const roofShadow: GraphicsElement = {
    id: "house-shadow", kind: "shape", at: { x: 610, y: 300, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([{ x: 0, y: 0 }, { x: 680, y: 0 }, { x: 680, y: 200 }, { x: 0, y: 200 }]), fill: "#7d3328", strokeWidth: 0.01 },
    opacity: 0.55,
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    tweens: [{
      delayMs: 1200, durationMs: 1800,
      channels: [
        { channel: "scale", keys: [{ tMs: 0, value: 1 }, { tMs: 1800, value: 0.55, ease: "ease-in-out" }] },
        { channel: "opacity", keys: [{ tMs: 0, value: 0.55 }, { tMs: 1800, value: 0.18, ease: "ease-in-out" }] },
      ],
    }],
  };
  return [group, roofShadow, walls, roof, fascia, win("house-winL", 600, 610), win("house-winR", 1200, 610), baseShadow];
}

/** The rooftop array: rails, three module quads, the batched cell seams,
 *  the warm rim, and the service cable. 72 cells read through the seams. */
export function array(): GraphicsElement[] {
  const group: GraphicsElement = {
    id: "array", kind: "group", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    group: { children: ["array-rails", "array-modA", "array-modB", "array-modC", "array-seams", "array-rim", "array-cable"] },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const m0 = MODS[0], m2 = MODS[2];
  const rails: GraphicsElement = {
    id: "array-rails", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([
      { x: m0.bl.x - 14, y: m0.bl.y + 8 }, { x: m2.br.x + 14, y: m2.br.y + 8 },
      { x: m2.br.x + 14, y: m2.br.y + 14 }, { x: m0.bl.x - 14, y: m0.bl.y + 14 },
    ]), fill: RAILS, strokeWidth: 0.01 },
    opacity: 0.85,
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  const mod = (i: number, id: string): GraphicsElement => {
    const m = MODS[i];
    const inset = 5;
    return {
      id, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
      shape: { kind: "path", commands: polyCmds([
        { x: m.tl.x + inset, y: m.tl.y + inset },
        { x: m.tr.x - inset, y: m.tr.y + inset },
        { x: m.br.x - inset, y: m.br.y - inset },
        { x: m.bl.x + inset, y: m.bl.y - inset },
      ]), fill: CELLS, stroke: "#0f3057", strokeWidth: 4 },
      enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    };
  };
  // The batched cell seams: a serpentine across each module's interior
  // grid (3 vertical + 5 horizontal rules per module), joined along the
  // module edges — ONE polyline element for all 72 cells' seams
  // (the BOARD.md engine-limits law).
  const seamPts: Pt[] = [];
  for (let i = 0; i < 3; i++) {
    const m = MODS[i];
    // Module-local bilinear helpers (u across, v down the plane).
    const P = (u: number, v: number): Pt => lerpPt(lerpPt(m.tl, m.tr, u), lerpPt(m.bl, m.br, u), v);
    const U = 0.94, L = 0.06;
    // The serpentine with EDGE-ONLY connectors: verticals joined along the
    // top/bottom edges, horizontals joined along the side edges — a seam
    // line never cuts across a cell face.
    if (i > 0) seamPts.push(P(L, U)); // the inter-module connector rides the shared bottom line
    seamPts.push(
      P(0.25, U), P(0.25, L),           // vertical 1 (up)
      P(0.5, L), P(0.5, U),             // top connector + vertical 2 (down)
      P(0.75, U), P(0.75, L),           // bottom connector + vertical 3 (up)
      P(U, L),                          // top connector to the right side
      P(U, 1 / 6),                      // right connector down to seam row 1
      P(L, 1 / 6),                      // horizontal row 1 (right → left)
      P(L, 2 / 6), P(U, 2 / 6),         // left connector + row 2 (left → right)
      P(U, 3 / 6), P(L, 3 / 6),         // right connector + row 3
      P(L, 4 / 6), P(U, 4 / 6),         // left connector + row 4
      P(U, 5 / 6), P(L, 5 / 6),         // right connector + row 5
      P(L, U),                          // left connector down to the bottom
    );
  }
  const seams: GraphicsElement = {
    id: "array-seams", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: seamPts, stroke: RAILS, strokeWidth: 2.2 },
    opacity: 0.8,
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  // The warm rim: the dawn light combs the array top edge (the cue).
  const rim: GraphicsElement = {
    id: "array-rim", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: [m0.tl, MODS[1].tl, m2.tl, m2.tr], stroke: SUNLIGHT, strokeWidth: 5 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    tweens: [{
      delayMs: 0, durationMs: 2000,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0 }, { tMs: 2000, value: 0, ease: "linear" }] }],
    }, {
      delayMs: 2000, durationMs: 1000,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 1 }, { tMs: 1000, value: 0.9, ease: "ease-in-out" }] }],
    }],
  };
  const cable: GraphicsElement = {
    id: "array-cable", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: [
      { x: m2.br.x, y: m2.br.y + 10 },
      { x: m2.br.x + 60, y: m2.br.y + 26 },
      { x: m2.br.x + 120, y: m2.br.y + 12 },
      { x: m2.br.x + 160, y: 560 },
    ], stroke: "#2c3a55", strokeWidth: 4 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  return [group, rails, mod(0, "array-modA"), mod(1, "array-modB"), mod(2, "array-modC"), seams, rim, cable];
}

export function sun(): GraphicsElement[] {
  const cx = 310, cy = 210, r = 78;
  const group: GraphicsElement = {
    id: "sun", kind: "group", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    group: { children: ["sun-core", "sun-rays"] },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    tweens: [{
      delayMs: 0, durationMs: 3000,
      channels: [{ channel: "dy", keys: [{ tMs: 0, value: 520 }, { tMs: 3000, value: 0, ease: "ease-in-out" }] }],
    }],
  };
  const core: GraphicsElement = {
    id: "sun-core", kind: "shape", at: { x: cx, y: cy, scale: 1, rotateDeg: 0 },
    shape: { kind: "circle", r, fill: SUNLIGHT, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  // Eight ray strokes as ONE multi-subpath path (stroke only — never a
  // connected polyline, which would draw across the disc).
  const rays: GraphicsElement = {
    id: "sun-rays", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: [
      { cmd: "M", coords: [cx - 118, cy] }, { cmd: "L", coords: [cx - 92, cy] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx + 92, cy] }, { cmd: "L", coords: [cx + 118, cy] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx, cy - 118] }, { cmd: "L", coords: [cx, cy - 92] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx, cy + 92] }, { cmd: "L", coords: [cx, cy + 118] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx - 84, cy - 84] }, { cmd: "L", coords: [cx - 65, cy - 65] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx + 65, cy + 65] }, { cmd: "L", coords: [cx + 84, cy + 84] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx - 84, cy + 84] }, { cmd: "L", coords: [cx - 65, cy + 65] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [cx + 65, cy - 65] }, { cmd: "L", coords: [cx + 84, cy - 84] }, { cmd: "Z", coords: [] },
    ], stroke: SUNLIGHT, strokeWidth: 6 },
    enter: { kind: "fade", durationMs: 1000, delayMs: 1800, ease: "ease-out" },
  };
  return [group, core, rays];
}

// ---------------------------------------------------------------------------
// Shot 2 — DAWN (frames [0,120) = 5000ms)
// ---------------------------------------------------------------------------

export function shotDawn(): GraphicsScene {
  const els: GraphicsElement[] = [
    skyDawn(),
    distSilhouettes("left"),
    distSilhouettes("right"),
    ...sun(),
    ground(),
    ...house(),
    waterTank(),
    tree("treeL", 300, 1),
    tree("treeR", 1690, 1.15),
    foregroundWall(),
    ...array(),
    capback(),
    caption("dawn-cap", "To find out, let's go back to sunrise.", 2400),
  ];
  return {
    id: "p2-dawn",
    narration: "To find out, let's go back to sunrise.",
    durationMs: 5000,
    background: SKY_NIGHT,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 3 — THE APPROACH (frames [120,264) local / 6000ms)
// ---------------------------------------------------------------------------

/** The approach's caption backing: one WORLD rect whose projection covers
 *  the screen band across the whole caption window (z 2.2 → 2.42, the
 *  focus traveling array → cell). The rect spans the union of the band's
 *  world inverses at both ends of the window. */
function capbackForApproach(): GraphicsElement {
  const corners: Pt[] = [];
  for (const [z, f] of [[2.2, { x: ARRAY_CX, y: ARRAY_CY }] as [number, Pt], [MATCH_ZOOM, MATCH_FOCUS] as [number, Pt]]) {
    corners.push(
      { x: (96 - CX) / z + f.x, y: (884 - CY) / z + f.y },
      { x: (1824 - CX) / z + f.x, y: (1026 - CY) / z + f.y },
    );
  }
  const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return {
    id: "bg-capback", kind: "shape", at: { x: (x0 + x1) / 2, y: (y0 + y1) / 2, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: x1 - x0, h: y1 - y0, fill: SKY_NIGHT, strokeWidth: 0.01 },
    opacity: 0.82,
    enter: { kind: "fade", durationMs: 420, delayMs: 4700, ease: "ease-out" },
  };
}

export function shotApproach(): GraphicsScene {
  // Camera: hold 500ms, approach over 4000ms (96 frames), then the final
  // 30 frames (1250ms) carry the zoom into the MATCH state (the BOARD.md
  // "begin the match during the final 30 frames" law).
  const z1 = 1;
  const z2 = 2.2;
  const focusArray = { x: ARRAY_CX, y: ARRAY_CY };
  const hold = camState(z1, { x: CX, y: CY });
  const mid = camState(z2, focusArray);
  const end = camState(MATCH_ZOOM, MATCH_FOCUS);
  const camera = [
    { tMs: 0, zoom: z1, tx: hold.tx, ty: hold.ty, ease: "ease-in-out" as const },
    { tMs: 500, zoom: z1, tx: hold.tx, ty: hold.ty, ease: "ease-in-out" as const },
    { tMs: 4500, zoom: z2, tx: mid.tx, ty: mid.ty, ease: "ease-in-out" as const },
    { tMs: 6000, zoom: MATCH_ZOOM, tx: end.tx, ty: end.ty, ease: "ease-in-out" as const },
  ];

  // The surroundings DIM as the panel becomes dominant (the BOARD.md law) —
  // they mostly leave the frame horizontally anyway; no exits (the
  // continuity of the place is the story).
  const dim = (el: GraphicsElement): GraphicsElement => ({
    ...el,
    tweens: [...(el.tweens ?? []), {
      delayMs: 800, durationMs: 1400,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: el.opacity ?? 1 }, { tMs: 1400, value: 0.28, ease: "ease-in-out" }] }],
    }],
  });

  // The selected cell highlight pops after the approach settles, holds 18
  // frames (750ms), then rides the match push.
  const highlight: GraphicsElement = {
    id: "cell-select", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds([SELECTED.tl, SELECTED.tr, SELECTED.br, SELECTED.bl]), fill: SUNLIGHT, stroke: RAILS, strokeWidth: 5 },
    enter: { kind: "fade", durationMs: 420, delayMs: 4500, ease: "ease-out" },
    tweens: [{
      delayMs: 5250, durationMs: 750,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0.85 }, { tMs: 750, value: 0.6, ease: "ease-in-out" }] }],
    }],
  };

  const label: GraphicsElement = {
    id: "approach-lbl", kind: "subhead", at: { x: 240, y: 200, scale: 1, rotateDeg: 0 },
    text: { text: "72 cells — three modules", sizePx: 52, weight: 700, color: LABEL, align: "left", space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs: 4700, ease: "ease-out" },
  };

  const els: GraphicsElement[] = [
    skyDawn(),
    dim(distSilhouettes("left")),
    dim(distSilhouettes("right")),
    ...sun(),
    ground(),
    ...house(),
    dim(waterTank()),
    tree("treeL", 300, 1),
    tree("treeR", 1690, 1.15),
    foregroundWall(),
    ...array(),
    highlight,
    capbackForApproach(),
    caption("approach-cap", "On the roof, sunlight reaches a grid of solar cells.", 4700),
    label,
  ];
  return {
    id: "p3-approach",
    narration: "On the roof, sunlight reaches a grid of solar cells.",
    durationMs: 6000,
    background: SKY_NIGHT,
    camera,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 4 — THE CELL (frames [264,432) local / 7000ms)
// ---------------------------------------------------------------------------

export function shotCell(): GraphicsScene {
  // The camera HOLDS the match state (shot 3's last key, exactly).
  const m0 = camState(MATCH_ZOOM, MATCH_FOCUS);
  const camera = [
    { tMs: 0, zoom: MATCH_ZOOM, tx: m0.tx, ty: m0.ty, ease: "ease-in-out" as const },
  ];

  // The cross-section expands OUT of the matched cell: every layer starts
  // stacked at the cell center at the cell's size (scale = cellW/300) and
  // grows to full over 30 frames (1250ms), then the slabs fan apart
  // (the BOARD.md 36–70px law at the slabs, more at the extremes).
  const cellW = SELECTED.br.x - SELECTED.tl.x;
  const growScale = cellW / 300;
  const cx = SEL_CX, cy = SEL_CY;
  const slab = (
    id: string,
    localCmds: Cmd[],
    fill: string,
    stroke: string,
    strokeWidth: number,
    fanDy: number,
    opacity?: number,
    enterDelayMs = 200,
  ): GraphicsElement => ({
    id, kind: "shape", at: { x: cx, y: cy, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: localCmds, fill, stroke, strokeWidth },
    ...(opacity !== undefined ? { opacity } : {}),
    enter: { kind: "fade", durationMs: 300, delayMs: enterDelayMs, ease: "ease-out" },
    tweens: [
      { delayMs: 200, durationMs: 1250, channels: [{ channel: "scale", keys: [{ tMs: 0, value: growScale }, { tMs: 1250, value: 1, ease: "ease-out" }] }] },
      { delayMs: 1450, durationMs: 1250, channels: [{ channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1250, value: fanDy, ease: "ease-in-out" }] }] },
    ],
  });

  const silicon = slab("xsec-silicon", polyCmds([{ x: -150, y: -70 }, { x: 150, y: -70 }, { x: 150, y: 70 }, { x: -150, y: 70 }]), CELLS, RAILS, 5, 40);
  // The cover glass — fans UP (−85 from the stack).
  const cover = slab("xsec-cover", polyCmds([{ x: -150, y: -10 }, { x: 150, y: -10 }, { x: 150, y: 10 }, { x: -150, y: 10 }]), "#9cc3e8", RAILS, 3, -98, 0.9);
  // The metal contacts — the busbar grid (stroke subpaths), fans up (−50).
  const contactsCmds: Cmd[] = [
    { cmd: "M", coords: [-140, -8] }, { cmd: "L", coords: [140, -8] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [-140, 8] }, { cmd: "L", coords: [140, 8] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [-70, -22] }, { cmd: "L", coords: [-70, 22] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [0, -22] }, { cmd: "L", coords: [0, 22] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [70, -22] }, { cmd: "L", coords: [70, 22] }, { cmd: "Z", coords: [] },
  ];
  const contacts = slab("xsec-contacts", contactsCmds, CELLS, RAILS, 5, -60, 0.95, 500);
  // The back contact slab — fans down (+125).
  const backSlab = slab("xsec-back", polyCmds([{ x: -140, y: -10 }, { x: 140, y: -10 }, { x: 140, y: 10 }, { x: -140, y: 10 }]), "#8f6a3c", "#5c4626", 3, 125, 1, 300);

  // The photon (distinct from the charge carriers: sunlight gold, larger,
  // arrives on the upper silicon surface).
  const photon: GraphicsElement = {
    id: "photon", kind: "icon", at: { x: cx + 60, y: cy - 150, scale: 1, rotateDeg: 0 },
    icon: { paths: ["M 12 12 m -4.4 0 a 4.4 4.4 0 1 0 8.8 0 a 4.4 4.4 0 1 0 -8.8 0"], color: SUNLIGHT, fill: SUNLIGHT, strokeWidth: 0.5, sizePx: 40 },
    enter: { kind: "fade", durationMs: 200, delayMs: 1600, ease: "linear" },
    tweens: [
      { delayMs: 1600, durationMs: 1000, channels: [{ channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1000, value: 105, ease: "linear" }] }] },
    ],
    exit: { kind: "fade", durationMs: 500, delayMs: 2900, ease: "ease-out" },
  };
  // The mobile electron — energy teal, freed at the photon's landing,
  // travels to the left contact.
  const electron: GraphicsElement = {
    id: "electron", kind: "icon", at: { x: cx + 40, y: cy + 10, scale: 1, rotateDeg: 0 },
    icon: { paths: ["M 12 12 m -3.4 0 a 3.4 3.4 0 1 0 6.8 0 a 3.4 3.4 0 1 0 -6.8 0"], color: ENERGY, fill: ENERGY, strokeWidth: 0.5, sizePx: 30 },
    enter: { kind: "fade", durationMs: 200, delayMs: 3300, ease: "linear" },
    tweens: [
      { delayMs: 3500, durationMs: 1100, channels: [
        { channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 1100, value: -150, ease: "ease-in-out" }] },
        { channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1100, value: 10, ease: "ease-in-out" }] },
      ] },
    ],
  };
  // The hole — a cream-rimmed disc drifting the other way.
  const hole: GraphicsElement = {
    id: "hole", kind: "icon", at: { x: cx - 30, y: cy + 25, scale: 1, rotateDeg: 0 },
    icon: { paths: ["M 12 12 m -4.2 0 a 4.2 4.2 0 1 0 8.4 0 a 4.2 4.2 0 1 0 -8.4 0"], color: "#F4DEC0", fill: CELLS, strokeWidth: 2.4, sizePx: 34 },
    enter: { kind: "fade", durationMs: 200, delayMs: 3300, ease: "linear" },
    tweens: [
      { delayMs: 3500, durationMs: 1100, channels: [
        { channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 1100, value: 110, ease: "ease-in-out" }] },
        { channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1100, value: -35, ease: "ease-in-out" }] },
      ] },
    ],
  };

  // The mechanism labels (52px, screen space, beside the projected layers).
  const s = (p: Pt) => screenAt(p, MATCH_ZOOM, MATCH_FOCUS);
  const mkLabel = (id: string, text: string, p: Pt, delayMs: number, align: "left" | "right" = "left"): GraphicsElement => ({
    id, kind: "subhead", at: { x: p.x, y: p.y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx: 52, weight: 700, color: LABEL, align, space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" },
  });
  const labels: GraphicsElement[] = [
    mkLabel("lbl-cover", "cover glass", s({ x: cx + 170, y: cy - 85 }), 2900),
    mkLabel("lbl-contacts", "metal contacts", s({ x: cx + 170, y: cy - 50 }), 3050),
    mkLabel("lbl-silicon", "silicon", s({ x: cx + 170, y: cy + 40 }), 3200),
    {
      ...mkLabel("lbl-photon", "photon", { x: s({ x: cx + 60, y: cy - 150 }).x + 45, y: 150 }, 1900),
      exit: { kind: "fade", durationMs: 420, delayMs: 2950, ease: "ease-out" },
    },
    mkLabel("lbl-electron", "electron", { x: s({ x: cx - 190, y: cy + 20 }).x + 70, y: s({ x: cx - 190, y: cy + 20 }).y + 72 }, 3700, "right"),
    mkLabel("lbl-hole", "hole", s({ x: cx + 240, y: cy - 10 }), 3700),
  ];

  const els: GraphicsElement[] = [
    {
      id: "bg-cell-sky", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 },
      shape: { kind: "rect", w: W, h: H, fill: SKY_DAWN_HI, strokeWidth: 0.01 },
      enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    },
    silicon, cover, contacts, backSlab,
    photon, electron, hole,
    ...labels,
    capback(MATCH_ZOOM, MATCH_FOCUS, 0),
    caption("cell-cap", "Inside a cell, light gives electrons enough energy to move through the silicon.", 700),
  ];
  return {
    id: "p4-cell",
    narration: "Inside a cell, light gives electrons enough energy to move through the silicon.",
    durationMs: 7000,
    background: SKY_DAWN_HI,
    camera,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// The proof document
// ---------------------------------------------------------------------------

export function buildProofDoc(): GraphicsDoc {
  return {
    version: 1,
    title: "Where sunlight goes after dark — the 18-second proof (shots 2–4)",
    width: W,
    height: H,
    fps: FPS,
    scenes: [shotDawn(), shotApproach(), shotCell()],
    recipe: "process-steps",
    // NO native transitions: both cuts are MATCH CUTS (the camera and the
    // selected cell carry across exactly) — a crossfade would double-expose
    // the matched geometry (the BOARD.md continuity law).
  };
}

// The DECLARED relationships for the QA sweep (the mounted assemblies):
// the array's parts overlap by design, the house's parts are one assembly,
// the sun sits behind the village at dawn.
export const PROOF_ALLOW_PREFIX: [string, string][] = [
  ["array-", "array-"],
  ["house-", "house-"],
  ["cell-select", "array-"],
  ["sun", "dist-"],
  ["sun", "house-"],
  ["photon", "xsec-"],
  ["tank", "dist-"],
  // The natural depth stack (declared, never silent): trees stand before
  // the village and behind the garden wall; the wall fronts the house's
  // ground shadow; the service cable runs down past the roof edge.
  ["tree", "dist-"],
  ["tree", "fg-wall"],
  ["house-", "fg-wall"],
  ["array-", "house-"],
];
