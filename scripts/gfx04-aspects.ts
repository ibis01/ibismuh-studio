// GFX-SPRINT-04 §3.5 — the responsive recompositions (ENGINE.md §5):
//
//   PORTRAIT 1080×1920 — the upper subject, the mid-frame mechanism, the
//   lower outcome; the caption band rides y=1580..1800; the energy flows
//   RE-ROUTED top-to-bottom (sun → roof → cell → home). No crop of the
//   landscape master: the geometry is re-solved for the aspect.
//   SQUARE 1080×1080 — the centred subject with compact side labels; the
//   band stays y=884..1026.
//
// Both carry the flagship's complete causal arc condensed to six scenes
// (night → dawn → cell → DC/AC → household → night+recap, 5s each = 30s).
// The disclosure rides the receipts: these are genuine recompositions of
// the ARC, not frame-refits of the 84-second master.
//
// PURE — no fs, no DOM, no clock, no randomness.
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import { BeatTimeline } from "../src/lib/ibismuh/graphics/choreography";

const SKY_NIGHT = "#101B36";
const DISTANT = "#34466A";
const WALLS = "#F4DEC0";
const ROOF = "#B65041";
const CELLS = "#184B84";
const RAILS = "#A1CBE6";
const SUNLIGHT = "#FFCA56";
const ENERGY = "#52E6BA";
const LABEL = "#F6F8FF";

type Aspect = {
  id: "portrait" | "square";
  w: number; h: number;
  bandY: number; // the caption band's center y
  capSize: number;
};

const PORTRAIT: Aspect = { id: "portrait", w: 1080, h: 1920, bandY: 1690, capSize: 40 };
const SQUARE: Aspect = { id: "square", w: 1080, h: 1080, bandY: 955, capSize: 40 };

function bgFill(a: Aspect, color: string): GraphicsElement {
  return { id: "bg-fill", kind: "shape", at: { x: a.w / 2, y: a.h / 2, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: a.w, h: a.h, fill: color, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } };
}

function capbackAt(a: Aspect): GraphicsElement {
  return { id: "bg-capback", kind: "shape", at: { x: a.w / 2, y: a.bandY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: a.w - 96, h: 150, fill: SKY_NIGHT, strokeWidth: 0.01 }, opacity: 0.82, enter: { kind: "fade", durationMs: 420, delayMs: 0, ease: "ease-out" } };
}

function capAt(a: Aspect, id: string, text: string, delayMs: number): GraphicsElement {
  return { id, kind: "subhead", at: { x: a.w / 2, y: a.bandY, scale: 1, rotateDeg: 0 }, text: { text, sizePx: a.capSize, weight: 600, color: LABEL, align: "center", space: "screen" }, enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" } };
}

/** The house at the aspect's scale: portrait stacks the roof above the
 *  walls (the vertical flow), square centres a compact house. */
function houseAt(a: Aspect): { roof: GraphicsElement; walls: GraphicsElement; win: GraphicsElement; array: GraphicsElement; roofRect: { x0: number; y0: number; x1: number; y1: number } } {
  const cx = a.w / 2;
  if (a.id === "portrait") {
    const roof = { x0: 190, y0: 640, x1: 890, y1: 820 };
    const wallsR = { x0: 240, y0: 820, x1: 840, y1: 1180 };
    return {
      roofRect: roof,
      roof: { id: "hs-roof", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
        { cmd: "M", coords: [roof.x0, roof.y0] }, { cmd: "L", coords: [roof.x1, roof.y0] }, { cmd: "L", coords: [roof.x1, roof.y1] }, { cmd: "L", coords: [roof.x0, roof.y1] }, { cmd: "Z", coords: [] },
      ], fill: ROOF, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
      walls: { id: "hs-walls", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
        { cmd: "M", coords: [wallsR.x0, wallsR.y0] }, { cmd: "L", coords: [wallsR.x1, wallsR.y0] }, { cmd: "L", coords: [wallsR.x1, wallsR.y1] }, { cmd: "L", coords: [wallsR.x0, wallsR.y1] }, { cmd: "Z", coords: [] },
      ], fill: WALLS, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
      win: { id: "hs-win", kind: "shape", at: { x: cx - 200, y: 1010, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 150, h: 130, fill: SUNLIGHT, stroke: "#8f6a3c", strokeWidth: 5 }, opacity: 0.9, enter: { kind: "fade", durationMs: 600, delayMs: 300, ease: "ease-out" } },
      array: { id: "hs-array", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
        { cmd: "M", coords: [260, 680] }, { cmd: "L", coords: [820, 680] }, { cmd: "L", coords: [820, 790] }, { cmd: "L", coords: [260, 790] }, { cmd: "Z", coords: [] },
      ], fill: CELLS, stroke: RAILS, strokeWidth: 4 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    };
  }
  const roof = { x0: 240, y0: 300, x1: 840, y1: 440 };
  const wallsR = { x0: 280, y0: 440, x1: 800, y1: 700 };
  return {
    roofRect: roof,
    roof: { id: "hs-roof", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
      { cmd: "M", coords: [roof.x0, roof.y0] }, { cmd: "L", coords: [roof.x1, roof.y0] }, { cmd: "L", coords: [roof.x1, roof.y1] }, { cmd: "L", coords: [roof.x0, roof.y1] }, { cmd: "Z", coords: [] },
    ], fill: ROOF, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    walls: { id: "hs-walls", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
      { cmd: "M", coords: [wallsR.x0, wallsR.y0] }, { cmd: "L", coords: [wallsR.x1, wallsR.y0] }, { cmd: "L", coords: [wallsR.x1, wallsR.y1] }, { cmd: "L", coords: [wallsR.x0, wallsR.y1] }, { cmd: "Z", coords: [] },
    ], fill: WALLS, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
    win: { id: "hs-win", kind: "shape", at: { x: cx - 170, y: 580, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 120, h: 100, fill: SUNLIGHT, stroke: "#8f6a3c", strokeWidth: 5 }, opacity: 0.9, enter: { kind: "fade", durationMs: 600, delayMs: 300, ease: "ease-out" } },
    array: { id: "hs-array", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
      { cmd: "M", coords: [300, 330] }, { cmd: "L", coords: [780, 330] }, { cmd: "L", coords: [780, 410] }, { cmd: "L", coords: [300, 410] }, { cmd: "Z", coords: [] },
    ], fill: CELLS, stroke: RAILS, strokeWidth: 4 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
  };
}

function sunAt(a: Aspect, x: number, y: number): GraphicsElement {
  return { id: "as-sun", kind: "shape", at: { x, y, scale: 1, rotateDeg: 0 }, shape: { kind: "circle", r: a.id === "portrait" ? 70 : 56, fill: SUNLIGHT, strokeWidth: 0.01 }, enter: { kind: "grow", durationMs: 700, delayMs: 200, ease: "ease-out" } };
}

/** The recomposed arc: six scenes, 5s each (30s). The geometry, the flows
 *  and the label anchors are re-solved per aspect — portrait runs the
 *  energy TOP-TO-BOTTOM (sun above, roof mid, outcome below), square
 *  labels beside the centred subject. */
function arcScene(a: Aspect, i: number): GraphicsScene {
  const tl = new BeatTimeline(`${a.id}-${i}`, 5000);
  tl.beat("open", 200).beat("mech", 1800).beat("outcome", 3400);
  const cx = a.w / 2;
  const els: GraphicsElement[] = [bgFill(a, "#28395e")];
  const hs = houseAt(a);
  let caption = "";
  if (i === 1) {
    // NIGHT HOOK — the lit window against the dark sky.
    caption = "The sun has set. So what's keeping this house lit?";
    els.push({ ...hs.walls }, { ...hs.roof }, { ...hs.array, opacity: 0.35 }, { ...hs.win, opacity: 0.95 });
    els.push(capbackAt(a));
  } else if (i === 2) {
    // DAWN — the sun rises, the array catches the light.
    caption = "Dawn: sunlight reaches the rooftop array.";
    els.push({ ...hs.walls }, { ...hs.roof }, { ...hs.array }, sunAt(a, a.id === "portrait" ? 200 : 170, a.id === "portrait" ? 420 : 160));
    els.push(capbackAt(a));
  } else if (i === 3) {
    // THE CELL — a cutaway card, centred.
    caption = "Inside a cell, light frees electrons in the silicon.";
    els.push({ id: "c-body", kind: "shape", at: { x: cx, y: a.id === "portrait" ? 800 : 470, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 560, h: 240, fill: CELLS, stroke: RAILS, strokeWidth: 5 }, enter: { kind: "grow", durationMs: 700, delayMs: tl.at("open"), ease: "ease-out" } });
    els.push({ id: "c-photon", kind: "icon", at: { x: cx + 60, y: (a.id === "portrait" ? 800 : 470) - 150, scale: 1, rotateDeg: 0 }, icon: { paths: ["M 12 12 m -4.4 0 a 4.4 4.4 0 1 0 8.8 0 a 4.4 4.4 0 1 0 -8.8 0"], color: SUNLIGHT, fill: SUNLIGHT, strokeWidth: 0.5, sizePx: 36 }, enter: { kind: "fade", durationMs: 200, delayMs: tl.at("mech"), ease: "linear" }, tweens: [{ delayMs: tl.at("mech"), durationMs: 800, channels: [{ channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 800, value: 90, ease: "linear" }] }] }], exit: { kind: "fade", durationMs: 300, delayMs: tl.at("mech") + 950, ease: "ease-out" } });
    els.push({ id: "c-electron", kind: "icon", at: { x: cx - 60, y: (a.id === "portrait" ? 800 : 470) + 40, scale: 1, rotateDeg: 0 }, icon: { paths: ["M 12 12 m -3.4 0 a 3.4 3.4 0 1 0 6.8 0 a 3.4 3.4 0 1 0 -6.8 0"], color: ENERGY, fill: ENERGY, strokeWidth: 0.5, sizePx: 28 }, enter: { kind: "fade", durationMs: 200, delayMs: tl.at("outcome"), ease: "linear" } });
    els.push(capbackAt(a));
  } else if (i === 4) {
    // DC → AC — the inverter, the two waves.
    caption = "The inverter turns DC into AC for the home.";
    const y = a.id === "portrait" ? 800 : 470;
    els.push({ id: "dc-line", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 120, y }, { x: 400, y }], stroke: ENERGY, strokeWidth: 7 }, enter: { kind: "draw", durationMs: 800, delayMs: tl.at("open"), ease: "ease-out" } });
    els.push({ id: "inv-unit", kind: "icon", at: { x: 430, y: y - 130, scale: 1, rotateDeg: 0 }, icon: { paths: [
      "M 5.8 4.5 L 18.2 4.5 L 18.2 19.5 L 5.8 19.5 Z",
      "M 9 10.5 C 10 8.2, 11 8.2, 12 10.5 S 14 12.8, 15 10.5",
    ], color: DISTANT, fill: "#22314f", strokeWidth: 1.6, sizePx: 260 }, enter: { kind: "pop", durationMs: 600, delayMs: tl.at("mech"), ease: "pop" } });
    els.push({ id: "ac-wave", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [
      { x: 710, y: y }, { x: 770, y: y - 80 }, { x: 830, y: y }, { x: 890, y: y + 80 }, { x: 950, y: y }, { x: 1010, y: y - 80 }, { x: 1030, y: y },
    ], stroke: SUNLIGHT, strokeWidth: 7 }, enter: { kind: "draw", durationMs: 1100, delayMs: tl.at("outcome"), ease: "ease-out" } });
    els.push({ id: "lbl-dc", kind: "subhead", at: { x: 250, y: y - 90, scale: 1, rotateDeg: 0 }, text: { text: "DC", sizePx: 40, weight: 700, color: ENERGY, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("open", 500), ease: "ease-out" } });
    els.push({ id: "lbl-ac", kind: "subhead", at: { x: 810, y: y - 150, scale: 1, rotateDeg: 0 }, text: { text: "AC", sizePx: 40, weight: 700, color: SUNLIGHT, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("outcome", 400), ease: "ease-out" } });
    els.push(capbackAt(a));
  } else if (i === 5) {
    // HOUSEHOLD + BATTERY — the loads and the store.
    caption = "The home uses the power; the battery stores the rest.";
    const y = a.id === "portrait" ? 800 : 470;
    els.push({ id: "hb-house", kind: "shape", at: { x: a.id === "portrait" ? cx - 240 : cx - 300, y, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 380, h: 220, fill: WALLS, stroke: "#8f6a3c", strokeWidth: 4 }, enter: { kind: "grow", durationMs: 600, delayMs: tl.at("open"), ease: "ease-out" } });
    els.push({ id: "hb-lamp", kind: "icon", at: { x: (a.id === "portrait" ? cx - 240 : cx - 300) + 190, y: y - 20, scale: 1, rotateDeg: 0 }, icon: { paths: [
      "M 12 5 A 4.6 4.6 0 0 1 16.6 9.6 C 16.6 12.4 14.6 13.4 14.2 15.4 L 9.8 15.4 C 9.4 13.4 7.4 12.4 7.4 9.6 A 4.6 4.6 0 0 1 12 5 Z",
      "M 9.8 17.6 L 14.2 17.6",
    ], color: SUNLIGHT, fill: SUNLIGHT, strokeWidth: 1.4, sizePx: 70 }, enter: { kind: "fade", durationMs: 500, delayMs: tl.at("mech"), ease: "ease-out" } });
    els.push({ id: "hb-batt", kind: "shape", at: { x: a.id === "portrait" ? cx + 180 : cx + 220, y, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 180, h: 220, fill: "#22314f", stroke: RAILS, strokeWidth: 6 }, enter: { kind: "grow", durationMs: 600, delayMs: tl.at("mech"), ease: "ease-out" } });
    els.push({ id: "hb-wire", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [
      { x: (a.id === "portrait" ? cx - 240 : cx - 300) + 380, y }, { x: (a.id === "portrait" ? cx + 180 : cx + 220) - 90, y },
    ], stroke: RAILS, strokeWidth: 6 }, enter: { kind: "draw", durationMs: 800, delayMs: tl.after("mech", 300), ease: "ease-out" } });
    els.push(capbackAt(a));
  } else {
    // NIGHT + RECAP — the battery carries the house; the loop closes.
    caption = "After sunset, the battery keeps the electricity flowing.";
    const hsN = houseAt(a);
    els.push({ ...hsN.walls }, { ...hsN.roof }, { ...hsN.array, opacity: 0.35 }, { ...hsN.win, opacity: 0.95 });
    const y = a.id === "portrait" ? 1420 : 810;
    els.push({ id: "nr-batt", kind: "shape", at: { x: cx + 220, y, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 170, h: 200, fill: "#22314f", stroke: RAILS, strokeWidth: 6 }, opacity: 0.85, enter: { kind: "grow", durationMs: 600, delayMs: tl.at("open"), ease: "ease-out" } });
    els.push({ id: "nr-flow", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [
      { x: cx + 220 - 85, y }, { x: cx, y: y + 40 }, { x: cx - 250, y: y + 10 },
    ], stroke: RAILS, strokeWidth: 5 }, enter: { kind: "draw", durationMs: 900, delayMs: tl.at("mech"), ease: "ease-out" } });
    els.push(capbackAt(a));
  }
  els.push(capAt(a, `arc-${i}-cap`, caption, 500));
  return {
    id: `${a.id}-${i}`,
    narration: caption,
    durationMs: 5000,
    background: "#28395e",
    elements: els,
  };
}

export function buildAspect(id: "portrait" | "square"): GraphicsDoc {
  const a = id === "portrait" ? PORTRAIT : SQUARE;
  return {
    version: 1,
    title: `Where sunlight goes after dark — the ${id} recomposition`,
    width: a.w, height: a.h, fps: 24,
    scenes: [1, 2, 3, 4, 5, 6].map((i) => arcScene(a, i)),
    recipe: "final-summary",
  };
}

export const ASPECT_ALLOW: [string, string][] = [
  ["hs-roof", "hs-walls"],
  ["hs-array", "hs-roof"],
  ["hs-win", "hs-walls"],
  ["hb-wire", "hb-house"],
  ["hb-wire", "hb-batt"],
  ["nr-flow", "nr-batt"],
  ["nr-flow", "hs-walls"],
  ["nr-flow", "hs-roof"],
  ["c-electron", "c-body"],
  ["c-photon", "c-body"],
];
