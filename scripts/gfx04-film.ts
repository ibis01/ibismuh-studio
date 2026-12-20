// GFX-SPRINT-04 §3.1 — the FLAGSHIP FILM (BOARD.md: "Where sunlight goes
// after dark", 84 seconds, 24fps, 2016 frames, ten scenes from shots.csv).
//
// Scenes 2–4 are THE PROOF's shots (imported, same geometry law). Scenes
// 1, 5–10 complete the causal story: night hook → dawn → approach → cell
// → field/circuit/DC → inverter/AC → household → battery charge → night
// battery → recap. One document, one palette, one cast, hard cuts only
// (the continuity law: matched compositions carry across the cuts).
//
// The energy-color convention (film-wide): DC = ENERGY teal, AC = SUNLIGHT
// gold, wires = RAILS silver (the recurring-cue law).
//
// PURE — no fs, no DOM, no clock, no randomness.
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import { energyFlow, BeatTimeline, zoomTo } from "../src/lib/ibismuh/graphics/choreography";
import {
  skyDawn, ground, capback, caption, distSilhouettes, tree,
  foregroundWall, waterTank, house, array, polyCmds, quadPath, camState,
  PROOF_ALLOW_PREFIX, shotDawn, shotApproach, shotCell, SELECTED, SEL_CX, SEL_CY, MODS,
} from "./gfx04-proof";

const SKY_NIGHT = "#101B36";
const GROUND_NIGHT = "#0d1830";
const DISTANT = "#34466A";
const WALLS = "#F4DEC0";
const ROOF = "#B65041";
const ROOF_DEEP = "#8f3c31";
const CELLS = "#184B84";
const RAILS = "#A1CBE6";
const SUNLIGHT = "#FFCA56";
const ENERGY = "#52E6BA";
const LABEL = "#F6F8FF";
const CREAM = "#F4DEC0";

const W = 1920, H = 1080;
const CX = W / 2, CY = H / 2;
const MATCH_ZOOM = 2.42;
const MATCH_FOCUS = { x: SEL_CX, y: SEL_CY };

/** A two-line caption inside the band (the measured-split law). */
function caption2(id: string, line1: string, line2: string, delayMs: number): GraphicsElement {
  return {
    id, kind: "subhead", at: { x: 960, y: 955, scale: 1, rotateDeg: 0 },
    text: { text: `${line1}\n${line2}`, sizePx: 42, weight: 600, color: LABEL, align: "center", space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" },
  };
}

function stars(): GraphicsElement {
  const cmds = [
    { cmd: "M" as const, coords: [240, 120] }, { cmd: "L" as const, coords: [240, 120] }, { cmd: "Z" as const, coords: [] },
    { cmd: "M" as const, coords: [520, 80] }, { cmd: "L" as const, coords: [520, 80] }, { cmd: "Z" as const, coords: [] },
    { cmd: "M" as const, coords: [840, 150] }, { cmd: "L" as const, coords: [840, 150] }, { cmd: "Z" as const, coords: [] },
    { cmd: "M" as const, coords: [1180, 90] }, { cmd: "L" as const, coords: [1180, 90] }, { cmd: "Z" as const, coords: [] },
    { cmd: "M" as const, coords: [1500, 140] }, { cmd: "L" as const, coords: [1500, 140] }, { cmd: "Z" as const, coords: [] },
    { cmd: "M" as const, coords: [1740, 70] }, { cmd: "L" as const, coords: [1740, 70] }, { cmd: "Z" as const, coords: [] },
  ];
  return {
    id: "bg-stars", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: cmds, fill: LABEL, stroke: LABEL, strokeWidth: 0.01 },
    opacity: 0.5,
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
}

// ---------------------------------------------------------------------------
// Shot 1 [0,144) 6000ms — the night hook
// ---------------------------------------------------------------------------

function shotNightHook(): GraphicsScene {
  const tl = new BeatTimeline("s1", 6000);
  tl.beat("window", 0).beat("pullback", 1200).beat("hold", 5500);
  // The house at night: the LEFT window glows (the recurring cue), the
  // fan turns behind the glass, everything else sleeps.
  const houseNight = house();
  const winL = houseNight.find((e) => e.id === "house-winL");
  const winR = houseNight.find((e) => e.id === "house-winR");
  if (winL !== undefined) {
    winL.opacity = 0.95;
    winL.enter = { kind: "fade", durationMs: 900, delayMs: 200, ease: "ease-out" };
  }
  if (winR !== undefined) {
    winR.opacity = 0.12;
    winR.enter = { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" };
  }
  // The fan blades behind the glass (diegetic motion, bounded).
  const fan: GraphicsElement = {
    id: "fan-blades", kind: "icon", at: { x: 556, y: 566, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 12 12 L 12 4.5", "M 12 12 L 18.6 15.9", "M 12 12 L 5.4 15.9",
    ], color: "#7d5a28", fill: "#7d5a28", strokeWidth: 2.6, sizePx: 96 },
    enter: { kind: "fade", durationMs: 400, delayMs: 300, ease: "ease-out" },
    tweens: [{
      delayMs: 400, durationMs: 5100,
      channels: [{ channel: "rotateDeg", keys: [
        { tMs: 0, value: 0, ease: "linear" }, { tMs: 5100, value: 540, ease: "linear" },
      ] }],
    }],
  };
  // The array in silhouette (dimmed for night).
  const nightArray = array().map((e) =>
    e.id === "array" || e.id.startsWith("array-")
      ? { ...e, opacity: Math.min((e.opacity ?? 1), 0.4) }
      : e);
  const camera = zoomTo({ width: W, height: H, to: { x: 600, y: 685 }, zoom: 1.7, atMs: 0, durationMs: 1, ease: "linear" })
    .concat(zoomTo({ width: W, height: H, from: { x: 600, y: 685 }, zoomFrom: 1.7, to: { x: CX, y: CY }, zoom: 1, atMs: 1200, durationMs: 2600, ease: "ease-in-out" }));
  const els: GraphicsElement[] = [
    { id: "bg-night", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    stars(),
    distSilhouettes("left"),
    distSilhouettes("right"),
    ground(),
    ...houseNight,
    fan,
    waterTank(),
    tree("treeL", 300, 1),
    tree("treeR", 1690, 1.15),
    foregroundWall(),
    ...nightArray,
    capback(),
    caption("s1-cap", "The sun has set. So what's keeping this house lit?", 700),
  ];
  return {
    id: "s1-night",
    narration: "The sun has set. So what's keeping this house lit?",
    durationMs: 6000,
    background: SKY_NIGHT,
    camera,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 5 [576,816) 10000ms — the field, the circuit, DC
// ---------------------------------------------------------------------------

/** The cross-section slabs at their SETTLED (fanned) homes — the match
 *  continuity from shot 4's end state. */
function settledSlabs(): GraphicsElement[] {
  const cx = SEL_CX, cy = SEL_CY;
  const slab = (id: string, local: { x: number; y: number }[], fill: string, stroke: string, strokeWidth: number, dy: number, opacity?: number): GraphicsElement => ({
    id, kind: "shape", at: { x: cx, y: cy + dy, scale: 1, rotateDeg: 0 },
    shape: { kind: "path", commands: polyCmds(local), fill, stroke, strokeWidth },
    ...(opacity !== undefined ? { opacity } : {}),
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  });
  return [
    slab("xsec-silicon", [{ x: -150, y: -70 }, { x: 150, y: -70 }, { x: 150, y: 70 }, { x: -150, y: 70 }], CELLS, RAILS, 5, 40),
    slab("xsec-cover", [{ x: -150, y: -10 }, { x: 150, y: -10 }, { x: 150, y: 10 }, { x: -150, y: 10 }], "#9cc3e8", RAILS, 3, -98, 0.9),
    slab("xsec-back", [{ x: -140, y: -10 }, { x: 140, y: -10 }, { x: 140, y: 10 }, { x: -140, y: 10 }], "#8f6a3c", "#5c4626", 3, 125),
  ];
}

function shotFieldCircuit(): GraphicsScene {
  const tl = new BeatTimeline("s5", 10000);
  tl.beat("field", 400).beat("circuit", 2200).beat("current", 3800).beat("pullback", 5600).beat("inverter", 7600);
  const focusCell = MATCH_FOCUS;
  const m0 = camState(MATCH_ZOOM, focusCell);
  const pull = camState(1.35, { x: ARRAY_CX_F(), y: ARRAY_CY_F() });
  const camera = [
    { tMs: 0, zoom: MATCH_ZOOM, tx: m0.tx, ty: m0.ty, ease: "ease-in-out" as const },
    { tMs: 5600, zoom: MATCH_ZOOM, tx: m0.tx, ty: m0.ty, ease: "ease-in-out" as const },
    { tMs: 8100, zoom: 1.35, tx: pull.tx, ty: pull.ty, ease: "ease-in-out" as const },
    { tMs: 10000, zoom: 1.35, tx: pull.tx, ty: pull.ty, ease: "ease-in-out" as const },
  ];
  // The internal field: the N/P tints fade in over the silicon slab.
  const nTint: GraphicsElement = {
    id: "field-n", kind: "shape", at: { x: SEL_CX, y: SEL_CY + 5, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 284, h: 66, fill: "#9cc3e8", strokeWidth: 0.01 },
    opacity: 0.4,
    enter: { kind: "fade", durationMs: 900, delayMs: tl.at("field"), ease: "ease-out" },
  };
  const pTint: GraphicsElement = {
    id: "field-p", kind: "shape", at: { x: SEL_CX, y: SEL_CY + 75, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 284, h: 66, fill: "#8f6a3c", strokeWidth: 0.01 },
    opacity: 0.4,
    enter: { kind: "fade", durationMs: 900, delayMs: tl.after("field", 300), ease: "ease-out" },
  };
  // The external circuit: two wire loops out of the contacts to a lamp.
  const leftLoop = energyFlow({ id: "circuit-left", route: [
    { x: SEL_CX - 150, y: SEL_CY - 98 + 60 }, { x: SEL_CX - 260, y: SEL_CY - 38 },
    { x: SEL_CX - 260, y: SEL_CY + 165 }, { x: SEL_CX - 140, y: SEL_CY + 165 },
  ], color: RAILS, dotColor: ENERGY, atMs: tl.at("circuit"), drawMs: 900, travelMs: 2600, dotCount: 3, dotPx: 20, strokeWidth: 5 });
  const rightLoop = energyFlow({ id: "circuit-right", route: [
    { x: SEL_CX + 150, y: SEL_CY - 98 + 60 }, { x: SEL_CX + 260, y: SEL_CY - 38 },
    { x: SEL_CX + 260, y: SEL_CY + 165 }, { x: SEL_CX + 140, y: SEL_CY + 165 },
  ], color: RAILS, dotColor: ENERGY, atMs: tl.after("circuit", 250), drawMs: 900, travelMs: 2600, dotCount: 3, dotPx: 20, strokeWidth: 5 });
  const lamp: GraphicsElement = {
    id: "circuit-lamp", kind: "icon", at: { x: SEL_CX - 22, y: SEL_CY + 150, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 12 5 A 4.6 4.6 0 0 1 16.6 9.6 C 16.6 12.4 14.6 13.4 14.2 15.4 L 9.8 15.4 C 9.4 13.4 7.4 12.4 7.4 9.6 A 4.6 4.6 0 0 1 12 5 Z",
      "M 9.8 17.6 L 14.2 17.6", "M 10.4 19.6 L 13.6 19.6",
    ], color: SUNLIGHT, fill: SUNLIGHT, strokeWidth: 1.4, sizePx: 44 },
    opacity: 0.95,
    enter: { kind: "pop", durationMs: 600, delayMs: tl.at("current"), ease: "pop" },
  };
  // The labels (screen space, at the matched zoom).
  const s = (p: { x: number; y: number }) => ({
    x: MATCH_ZOOM * (p.x + (CX - MATCH_FOCUS.x) - CX) + CX,
    y: MATCH_ZOOM * (p.y + (CY - MATCH_FOCUS.y) - CY) + CY,
  });
  const fieldLbl: GraphicsElement = {
    id: "lbl-field", kind: "subhead", at: { x: s({ x: SEL_CX - 150, y: SEL_CY - 128 }).x, y: s({ x: SEL_CX - 150, y: SEL_CY - 128 }).y, scale: 1, rotateDeg: 0 },
    text: { text: "internal field", sizePx: 52, weight: 700, color: LABEL, align: "left", space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs: tl.after("field", 400), ease: "ease-out" },
  };
  const dcLbl: GraphicsElement = {
    id: "lbl-dc", kind: "subhead", at: { x: 1800, y: 200, scale: 1, rotateDeg: 0 },
    text: { text: "direct current — one direction", sizePx: 52, weight: 700, color: ENERGY, align: "right", space: "screen" },
    enter: { kind: "fade", durationMs: 420, delayMs: tl.after("current", 800), ease: "ease-out" },
    exit: { kind: "fade", durationMs: 600, delayMs: tl.at("pullback"), ease: "ease-out" },
  };
  // The cross-section collapses back into the panel as the camera pulls.
  const exitSlabs = settledSlabs().map((e) => ({
    ...e,
    exit: { kind: "fade", durationMs: 700, delayMs: tl.after("pullback", 400), ease: "ease-out" },
  }));
  // The cell-scale cast leaves with the pull (the cross-section collapses
  // back into the panel — the tint/loops/lamp ride the same exit).
  const exitCellCast = (el: GraphicsElement, atMs: number): GraphicsElement => ({
    ...el,
    exit: { kind: "fade", durationMs: 700, delayMs: atMs, ease: "ease-out" },
  });

  // The DC link from the array to the inverter (visible after the pull).
  const dcLink = energyFlow({ id: "dc-link", route: [
    { x: 1330, y: 500 }, { x: 1450, y: 560 }, { x: 1520, y: 600 },
  ], color: RAILS, dotColor: ENERGY, atMs: tl.at("inverter"), drawMs: 700, travelMs: 1050, dotCount: 3, dotPx: 22, strokeWidth: 6 });
  const inverter: GraphicsElement = {
    id: "inverter", kind: "icon", at: { x: 1540, y: 560, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 5.8 4.5 L 18.2 4.5 L 18.2 19.5 L 5.8 19.5 Z",
      "M 8 7 L 16 7 L 16 12 L 8 12 Z",
      "M 9 10.5 C 10 8.2, 11 8.2, 12 10.5 S 14 12.8, 15 10.5",
      "M 8 15 L 16 15", "M 8 17 L 16 17",
    ], color: DISTANT, fill: "#22314f", strokeWidth: 1.6, sizePx: 220 },
    enter: { kind: "pop", durationMs: 700, delayMs: tl.at("inverter"), ease: "pop" },
  };
  const els: GraphicsElement[] = [
    { id: "bg-cell-sky", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: "#28395e", strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    ...array(),
    ...exitSlabs,
    exitCellCast(nTint, tl.after("pullback", 500)),
    exitCellCast(pTint, tl.after("pullback", 500)),
    ...leftLoop.map((e) => (e.id.endsWith("-wire") ? exitCellCast(e, tl.after("pullback", 500)) : e)),
    ...rightLoop.map((e) => (e.id.endsWith("-wire") ? exitCellCast(e, tl.after("pullback", 500)) : e)),
    exitCellCast(lamp, tl.after("pullback", 500)),
    ...dcLink,
    inverter,
    capbackSpan([[MATCH_ZOOM, MATCH_FOCUS], [1.35, { x: ARRAY_CX_F(), y: ARRAY_CY_F() }]], 600),
    caption2("s5-cap",
      "An electric field separates the charges. With a complete circuit,",
      "current can flow through the metal contacts. This is direct current, or DC.",
      600),
    fieldLbl, dcLbl,
  ];
  return {
    id: "s5-field-dc",
    narration: "An electric field separates the charges. With a complete circuit, current can flow through the metal contacts. This is direct current, or DC.",
    durationMs: 10000,
    background: "#28395e",
    camera,
    elements: els,
  };
}

// The array center (the same geometry law as the proof).
function ARRAY_CX_F(): number { return (MODS[0].tl.x + MODS[2].tr.x) / 2; }
function ARRAY_CY_F(): number { return (MODS[0].tl.y + MODS[2].bl.y) / 2; }

/** The caption backing spanning SEVERAL camera states (the union of the
 *  band's world inverses) — for scenes whose camera moves while a caption
 *  is up. */
function capbackSpan(states: [number, { x: number; y: number }][], enterDelayMs = 0): GraphicsElement {
  const corners: { x: number; y: number }[] = [];
  for (const [z, f] of states) {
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
    enter: { kind: "fade", durationMs: 420, delayMs: enterDelayMs, ease: "ease-out" },
  };
}

// ---------------------------------------------------------------------------
// Shot 6 [816,1056) 10000ms — the inverter: DC in, AC out
// ---------------------------------------------------------------------------

function shotInverter(): GraphicsScene {
  const tl = new BeatTimeline("s6", 10000);
  tl.beat("unit", 300).beat("dc", 1200).beat("ac", 3600).beat("hold", 6000);
  // The inverter cutaway (large, centered-left).
  const inv: GraphicsElement = {
    id: "inv-unit", kind: "icon", at: { x: 420, y: 300, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 5.8 4.5 L 18.2 4.5 L 18.2 19.5 L 5.8 19.5 Z",
      "M 8 7 L 16 7 L 16 12 L 8 12 Z",
      "M 8 15 L 16 15", "M 8 17 L 16 17",
    ], color: DISTANT, fill: "#22314f", strokeWidth: 1.8, sizePx: 460 },
    enter: { kind: "pop", durationMs: 800, delayMs: tl.at("unit"), ease: "pop" },
  };
  // The DC input: a constant positive line (flat, left of the unit).
  const dcDots = energyFlow({ id: "dc-flow", route: [
    { x: 180, y: 480 }, { x: 470, y: 480 },
  ], color: ENERGY, dotColor: ENERGY, atMs: tl.at("dc"), drawMs: 900, travelMs: 2400, travelDelayMs: tl.after("dc", 1400), dotCount: 3, dotPx: 24, strokeWidth: 8 });
  // The AC output: a sine wave crossing zero (draws only after DC holds).
  const wave: GraphicsElement = {
    id: "ac-wave", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: [
      { x: 950, y: 480 },
      { x: 1030, y: 380 }, { x: 1130, y: 480 }, { x: 1230, y: 580 }, { x: 1330, y: 480 },
      { x: 1430, y: 380 }, { x: 1530, y: 480 }, { x: 1630, y: 580 }, { x: 1730, y: 480 },
    ], stroke: SUNLIGHT, strokeWidth: 8 },
    enter: { kind: "draw", durationMs: 1400, delayMs: tl.at("ac"), ease: "ease-out" },
  };
  // The zero axis (time runs horizontally).
  const axis: GraphicsElement = {
    id: "ac-axis", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: [{ x: 150, y: 480 }, { x: 1770, y: 480 }], stroke: "#44598a", strokeWidth: 3 },
    opacity: 0.8,
    enter: { kind: "draw", durationMs: 600, delayMs: tl.at("unit"), ease: "ease-out" },
  };
  const labels: GraphicsElement[] = [
    { id: "lbl-dc-in", kind: "subhead", at: { x: 360, y: 240, scale: 1, rotateDeg: 0 }, text: { text: "DC in — one direction", sizePx: 52, weight: 700, color: ENERGY, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("dc", 500), ease: "ease-out" } },
    { id: "lbl-ac-out", kind: "subhead", at: { x: 1330, y: 340, scale: 1, rotateDeg: 0 }, text: { text: "AC out — reverses direction", sizePx: 52, weight: 700, color: SUNLIGHT, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("ac", 700), ease: "ease-out" } },
    { id: "lbl-inv", kind: "subhead", at: { x: 680, y: 800, scale: 1, rotateDeg: 0 }, text: { text: "the inverter", sizePx: 52, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("unit", 300), ease: "ease-out" } },
  ];
  const els: GraphicsElement[] = [
    { id: "bg-s6", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    axis, ...dcDots, wave, inv,
    ...labels,
    capback(),
    caption2("s6-cap",
      "Most household appliances use alternating current. An inverter converts",
      "the panel's DC supply into AC, which regularly reverses direction.",
      800),
  ];
  return {
    id: "s6-inverter",
    narration: "Most household appliances use alternating current. An inverter converts the panel's DC supply into AC, which regularly reverses direction.",
    durationMs: 10000,
    background: SKY_NIGHT,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 7 [1056,1272) 9000ms — the household loads
// ---------------------------------------------------------------------------

function shotHousehold(): GraphicsScene {
  const tl = new BeatTimeline("s7", 9000);
  tl.beat("board", 300).beat("switch", 1500).beat("lamp", 2400).beat("fan", 3300).beat("fridge", 4200);
  // The room interior.
  const room: GraphicsElement = {
    id: "bg-room", kind: "shape", at: { x: CX, y: 520, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 1400, h: 620, fill: "#3d2f1e", stroke: WALLS, strokeWidth: 10 },
    enter: { kind: "fade", durationMs: 700, delayMs: 0, ease: "ease-out" },
  };
  // The distribution board + its switch lever.
  const board: GraphicsElement = {
    id: "db", kind: "shape", at: { x: 420, y: 520, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 130, h: 190, fill: "#22314f", stroke: RAILS, strokeWidth: 6 },
    enter: { kind: "grow", durationMs: 600, delayMs: tl.at("board"), ease: "ease-out" },
  };
  const lever: GraphicsElement = {
    id: "db-lever", kind: "shape", at: { x: 420, y: 520, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: [{ x: -22, y: 46 }, { x: 22, y: 46 }], stroke: ENERGY, strokeWidth: 12 },
    enter: { kind: "fade", durationMs: 200, delayMs: tl.at("switch"), ease: "linear" },
    tweens: [{
      delayMs: tl.at("switch"), durationMs: 420,
      channels: [{ channel: "rotateDeg", keys: [{ tMs: 0, value: 0 }, { tMs: 420, value: 65, ease: "ease-out" }] }],
    }],
  };
  // The branch wiring (batched, drawn after the switch).
  const wireBranch = (id: string, pts: { x: number; y: number }[]): GraphicsElement => ({
    id, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: pts, stroke: RAILS, strokeWidth: 5 },
    opacity: 0.9,
    enter: { kind: "draw", durationMs: 800, delayMs: tl.at("switch"), ease: "ease-out" },
  });
  const wires = [
    wireBranch("house-wire-lamp", [{ x: 486, y: 470 }, { x: 486, y: 330 }, { x: 760, y: 330 }]),
    wireBranch("house-wire-fan", [{ x: 486, y: 470 }, { x: 486, y: 640 }, { x: 1000, y: 640 }, { x: 1000, y: 500 }, { x: 1090, y: 440 }]),
    wireBranch("house-wire-fridge", [{ x: 486, y: 470 }, { x: 400, y: 700 }, { x: 1310, y: 700 }]),
  ];
  // The lamp (top branch).
  const lamp: GraphicsElement = {
    id: "lamp", kind: "icon", at: { x: 790, y: 330, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 12 5 A 4.6 4.6 0 0 1 16.6 9.6 C 16.6 12.4 14.6 13.4 14.2 15.4 L 9.8 15.4 C 9.4 13.4 7.4 12.4 7.4 9.6 A 4.6 4.6 0 0 1 12 5 Z",
      "M 9.8 17.6 L 14.2 17.6", "M 10.4 19.6 L 13.6 19.6",
    ], color: SUNLIGHT, fill: SUNLIGHT, strokeWidth: 1.4, sizePx: 96 },
    enter: { kind: "pop", durationMs: 600, delayMs: tl.at("lamp"), ease: "pop" },
  };
  // The ceiling fan (rotates after it enters).
  const fanBlades: GraphicsElement = {
    id: "fan7-blades", kind: "icon", at: { x: 1090, y: 330, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 12 12 L 12 4.5", "M 12 12 L 18.6 15.9", "M 12 12 L 5.4 15.9", "M 12 12 L 12 19.5",
    ], color: "#c8ccd8", fill: "#c8ccd8", strokeWidth: 2.4, sizePx: 110 },
    enter: { kind: "fade", durationMs: 400, delayMs: tl.at("fan"), ease: "ease-out" },
    tweens: [{
      delayMs: tl.after("fan", 400), durationMs: 4600,
      channels: [{ channel: "rotateDeg", keys: [{ tMs: 0, value: 0, ease: "linear" }, { tMs: 4600, value: 720, ease: "linear" }] }],
    }],
  };
  // The refrigerator (cooling indicator after it enters).
  const fridge: GraphicsElement = {
    id: "fridge", kind: "shape", at: { x: 1400, y: 620, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 170, h: 300, fill: "#c8ccd8", stroke: "#8fa3c8", strokeWidth: 6 },
    enter: { kind: "grow", durationMs: 600, delayMs: tl.at("fridge"), ease: "ease-out" },
  };
  const snow: GraphicsElement = {
    id: "fridge-snow", kind: "icon", at: { x: 1400, y: 560, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 12 3 L 12 21", "M 4.2 7.5 L 19.8 16.5", "M 19.8 7.5 L 4.2 16.5",
    ], color: "#e6f0ff", fill: "#e6f0ff", strokeWidth: 2.2, sizePx: 64 },
    opacity: 0.9,
    enter: { kind: "fade", durationMs: 500, delayMs: tl.after("fridge", 500), ease: "ease-out" },
  };
  const labels: GraphicsElement[] = [
    { id: "lbl-board", kind: "subhead", at: { x: 300, y: 780, scale: 1, rotateDeg: 0 }, text: { text: "distribution board", sizePx: 44, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("board", 300), ease: "ease-out" } },
    { id: "lbl-fan7", kind: "subhead", at: { x: 1090, y: 230, scale: 1, rotateDeg: 0 }, text: { text: "ceiling fan", sizePx: 44, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("fan", 300), ease: "ease-out" } },
  ];
  const els: GraphicsElement[] = [
    { id: "bg-s7", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    room, board, lever, ...wires, lamp, fanBlades, fridge, snow,
    ...labels,
    capback(),
    caption2("s7-cap",
      "The electricity travels through the distribution board",
      "to the lights, the ceiling fan and the refrigerator.",
      500),
  ];
  return {
    id: "s7-household",
    narration: "The electricity travels through the distribution board to the lights, the ceiling fan and the refrigerator.",
    durationMs: 9000,
    background: SKY_NIGHT,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 8 [1272,1512) 10000ms — the surplus charges the battery
// ---------------------------------------------------------------------------

function shotBatteryCharge(): GraphicsScene {
  const tl = new BeatTimeline("s8", 10000);
  tl.beat("scene", 0).beat("flow", 2200).beat("charge", 4200).beat("full", 8000);
  // The compact daytime system: house + array left, battery right.
  const miniArray = quadPathMini();
  const houseMini: GraphicsElement = quadPath("s8-house", [
    { x: 260, y: 420 }, { x: 700, y: 420 }, { x: 760, y: 560 }, { x: 200, y: 560 },
  ], ROOF, undefined, undefined, { opacity: 0.95 });
  const wallsMini: GraphicsElement = quadPath("s8-walls", [
    { x: 240, y: 560 }, { x: 720, y: 560 }, { x: 720, y: 760 }, { x: 240, y: 760 },
  ], WALLS);
  const batteryCase: GraphicsElement = {
    id: "s8-batt", kind: "shape", at: { x: 1460, y: 620, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 300, h: 340, fill: "#22314f", stroke: RAILS, strokeWidth: 8 },
    enter: { kind: "grow", durationMs: 700, delayMs: tl.at("scene") + 400, ease: "ease-out" },
  };
  // The charge bars illuminate SEQUENTIALLY (the 3-frame stagger law at
  // 24fps = 125ms; the beats give each bar its own window).
  const bars: GraphicsElement[] = [0, 1, 2, 3].map((i) => ({
    id: `s8-bar-${i}`, kind: "shape", at: { x: 1370 + i * 62, y: 700, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 44, h: 60 + i * 34, fill: ENERGY, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    tweens: [{
      delayMs: 0, durationMs: tl.at("charge") + i * 125,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0.25 }, { tMs: tl.at("charge") + i * 125, value: 0.25, ease: "linear" }] }],
    }, {
      delayMs: tl.at("charge") + i * 125, durationMs: 700,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 1 }, { tMs: 700, value: 1, ease: "ease-out" }] }],
    }],
  }));
  const flows = energyFlow({ id: "s8-flow", route: [
    { x: 770, y: 500 }, { x: 1080, y: 480 }, { x: 1300, y: 560 }, { x: 1370, y: 620 },
  ], color: RAILS, dotColor: ENERGY, atMs: tl.at("flow"), drawMs: 900, travelMs: 2400, dotCount: 4, dotPx: 22, strokeWidth: 6 });
  const inverterMini: GraphicsElement = {
    id: "s8-inv", kind: "icon", at: { x: 1080, y: 480, scale: 1, rotateDeg: 0 },
    icon: { paths: [
      "M 5.8 4.5 L 18.2 4.5 L 18.2 19.5 L 5.8 19.5 Z",
      "M 9 10.5 C 10 8.2, 11 8.2, 12 10.5 S 14 12.8, 15 10.5",
    ], color: DISTANT, fill: "#22314f", strokeWidth: 1.6, sizePx: 150 },
    enter: { kind: "pop", durationMs: 600, delayMs: tl.at("scene") + 700, ease: "pop" },
  };
  const labels: GraphicsElement[] = [
    { id: "lbl-batt8", kind: "subhead", at: { x: 1460, y: 840, scale: 1, rotateDeg: 0 }, text: { text: "the battery stores the surplus", sizePx: 44, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.at("charge"), ease: "ease-out" } },
    { id: "lbl-flow8", kind: "subhead", at: { x: 1060, y: 380, scale: 1, rotateDeg: 0 }, text: { text: "surplus → charge controller → battery", sizePx: 44, weight: 700, color: ENERGY, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("flow", 600), ease: "ease-out" } },
  ];
  const els: GraphicsElement[] = [
    { id: "bg-s8", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: "#28395e", strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    houseMini, wallsMini, ...miniArray, ...flows, inverterMini, batteryCase, ...bars,
    ...labels,
    capback(),
    caption2("s8-cap",
      "During a sunny afternoon, the panels may produce more power than",
      "the house needs. Here, the surplus charges a battery.",
      700),
  ];
  return {
    id: "s8-battery",
    narration: "During a sunny afternoon, the panels may produce more power than the house needs. Here, the surplus charges a battery.",
    durationMs: 10000,
    background: "#28395e",
    elements: els,
  };
}

/** A small module quad for the compact system view (reuse the geometry). */
function quadPathMini(): GraphicsElement[] {
  const m = MODS[1];
  const k = 0.32;
  const scalePt = (p: { x: number; y: number }, origin: { x: number; y: number }) => ({
    x: origin.x + (p.x - origin.x) * k, y: origin.y + (p.y - origin.y) * k,
  });
  const origin = { x: 480, y: 430 };
  const pts = [m.tl, m.tr, m.br, m.bl].map((p) => scalePt(p, origin));
  return [quadPath("s8-array", pts, CELLS, undefined, RAILS, 4)];
}

// ---------------------------------------------------------------------------
// Shot 9 [1512,1776) 11000ms — night: the battery carries the house
// ---------------------------------------------------------------------------

function shotNightBattery(): GraphicsScene {
  const tl = new BeatTimeline("s9", 11000);
  tl.beat("scene", 0).beat("sunset", 800).beat("battflow", 3000).beat("windowlit", 5600).beat("hold", 9500);
  const houseN = house();
  const winL = houseN.find((e) => e.id === "house-winL");
  if (winL !== undefined) {
    delete winL.opacity;
    winL.enter = { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" };
    winL.tweens = [...(winL.tweens ?? []), {
      delayMs: 0, durationMs: tl.at("windowlit"),
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0.2 }, { tMs: tl.at("windowlit"), value: 0.2, ease: "linear" }] }],
    }, {
      delayMs: tl.at("windowlit"), durationMs: 1200,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 1 }, { tMs: 1200, value: 0.95, ease: "ease-out" }] }],
    }];
  }
  const nightArray = array().map((e) =>
    e.id === "array" || e.id.startsWith("array-")
      ? { ...e, opacity: Math.min((e.opacity ?? 1), 0.4) }
      : e);
  // The evening overlay (the sky darkens with the sunset beat).
  const evening: GraphicsElement = {
    id: "bg-evening", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    tweens: [{
      delayMs: 0, durationMs: tl.at("sunset"),
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 0 }, { tMs: tl.at("sunset"), value: 0, ease: "linear" }] }],
    }, {
      delayMs: tl.at("sunset"), durationMs: 2400,
      channels: [{ channel: "opacity", keys: [{ tMs: 0, value: 1 }, { tMs: 2400, value: 0.55, ease: "ease-in-out" }] }],
    }],
  };
  // The battery → inverter → house flow (the ONLY flow at night).
  const battFlow = energyFlow({ id: "s9-flow", route: [
    { x: 1540, y: 830 }, { x: 1200, y: 830 }, { x: 900, y: 830 }, { x: 760, y: 830 },
  ], color: RAILS, dotColor: ENERGY, atMs: tl.at("battflow"), drawMs: 1000, travelMs: 3000, dotCount: 4, dotPx: 22, strokeWidth: 6 });
  const batt: GraphicsElement = {
    id: "s9-batt", kind: "shape", at: { x: 1650, y: 700, scale: 1, rotateDeg: 0 },
    shape: { kind: "rect", w: 260, h: 260, fill: "#22314f", stroke: RAILS, strokeWidth: 8 },
    opacity: 0.75,
    enter: { kind: "grow", durationMs: 700, delayMs: tl.at("scene") + 300, ease: "ease-out" },
  };
  const sunSet: GraphicsElement[] = [{
    id: "s9-sun", kind: "group", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    group: { children: ["s9-sun-core"] },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
    exit: { kind: "fade", durationMs: 1800, delayMs: tl.at("sunset"), ease: "ease-out" },
  }, {
    id: "s9-sun-core", kind: "shape", at: { x: 310, y: 210, scale: 1, rotateDeg: 0 },
    shape: { kind: "circle", r: 78, fill: SUNLIGHT, strokeWidth: 0.01 },
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  }];
  const els: GraphicsElement[] = [
    skyDawn(),
    evening,
    ...sunSet,
    distSilhouettes("left"),
    distSilhouettes("right"),
    ground(),
    ...houseN,
    ...nightArray,
    ...battFlow,
    batt,
    capback(),
    caption2("s9-cap",
      "After sunset, the panels stop producing power. Now the battery supplies",
      "the inverter, and the inverter keeps electricity flowing to the house.",
      800),
  ];
  return {
    id: "s9-night",
    narration: "After sunset, the panels stop producing power. Now the battery supplies the inverter, and the inverter keeps electricity flowing to the house.",
    durationMs: 11000,
    background: "#28395e",
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// Shot 10 [1776,2016) 10000ms — the recap, matched to the opening
// ---------------------------------------------------------------------------

function shotRecap(): GraphicsScene {
  const tl = new BeatTimeline("s10", 10000);
  tl.beat("scene", 0).beat("collection", 1600).beat("conversion", 2600).beat("storage", 3600).beat("stable", 8500);
  const houseN = house();
  const winL = houseN.find((e) => e.id === "house-winL");
  if (winL !== undefined) {
    winL.opacity = 0.95;
    winL.enter = { kind: "fade", durationMs: 900, delayMs: 200, ease: "ease-out" };
  }
  const winR = houseN.find((e) => e.id === "house-winR");
  if (winR !== undefined) winR.opacity = 0.12;
  const nightArray = array().map((e) =>
    e.id === "array" || e.id.startsWith("array-")
      ? { ...e, opacity: Math.min((e.opacity ?? 1), 0.4) }
      : e);
  // The compact three-part recap (staggered 3-frame steps = 125ms).
  const recap = (i: number, text: string, x: number): GraphicsElement => ({
    id: `recap-${i}`, kind: "subhead", at: { x, y: 190, scale: 1, rotateDeg: 0 },
    text: { text, sizePx: 44, weight: 700, color: LABEL, align: "center", space: "screen" },
    enter: { kind: "rise", durationMs: 480, delayMs: tl.at(["collection", "conversion", "storage"][i] as string), ease: "ease-out" },
  });
  const els: GraphicsElement[] = [
    { id: "bg-s10", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: SKY_NIGHT, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    stars(),
    distSilhouettes("left"),
    distSilhouettes("right"),
    ground(),
    ...houseN,
    waterTank(),
    tree("treeL", 300, 1),
    tree("treeR", 1690, 1.15),
    foregroundWall(),
    ...nightArray,
    recap(0, "collection", 420),
    recap(1, "conversion", 960),
    recap(2, "storage", 1500),
    capback(),
    caption2("s10-cap",
      "That light in the window comes from energy collected in daylight,",
      "stored in a battery and converted into electricity the home can use.",
      900),
  ];
  return {
    id: "s10-recap",
    narration: "That light in the window comes from energy collected in daylight, stored in a battery and converted into electricity the home can use.",
    durationMs: 10000,
    background: SKY_NIGHT,
    elements: els,
  };
}

// ---------------------------------------------------------------------------
// The flagship document
// ---------------------------------------------------------------------------

export function buildFilm(): GraphicsDoc {
  const scenes: GraphicsScene[] = [
    shotNightHook(),
    shotDawn(),
    shotApproach(),
    shotCell(),
    shotFieldCircuit(),
    shotInverter(),
    shotHousehold(),
    shotBatteryCharge(),
    shotNightBattery(),
    shotRecap(),
  ];
  return {
    version: 1,
    title: "Where sunlight goes after dark",
    width: W,
    height: H,
    fps: 24,
    scenes,
    recipe: "process-steps",
  };
}

export const FILM_ALLOW_PREFIX: [string, string][] = [
  ...PROOF_ALLOW_PREFIX,
  ["ac-axis", "ac-wave"],
  ["ac-axis", "inv-"],
  ["ac-axis", "dc-"],
  ["lbl-", "ac-"],
  ["lbl-", "dc-"],
  ["lbl-", "inv-"],
  ["db", "house-wire-"],
  ["db-lever", "house-wire-"],
  ["house-wire-", "fan7-blades"],
  ["house-wire-", "lamp"],
  ["house-wire-", "fridge"],
  ["s9-batt", "fg-wall"],
  ["s9-flow", "fg-wall"],
  ["s9-flow", "house-"],
  ["s9-batt", "dist-"],
  ["xsec-", "array-"],
  ["field-", "array-"],
  ["circuit-", "array-"],
  ["fan-blades", "house-"],
  ["fan7-blades", "fan7-"],
  ["s8-", "s8-"],
  ["s9-", "s9-"],
  ["recap-", "recap-"],
];
