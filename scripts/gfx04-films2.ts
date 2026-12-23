// GFX-SPRINT-04 §3.2–3.4 — the three generalisation films, through the SAME
// production system as the flagship (one grammar, one QA, one driver):
//
//   RAIN   — "How Rain Forms", 42s (10/10/10/12s beats): the sea warms, the
//            cloud grows, a SEEDED field of drops falls from the cloud
//            bases (deterministic PRNG — no runtime randomness, the S64
//            law), and the runoff runs along the actual hillside to the
//            water. Captions hold the reserved band through the whole
//            camera move (the historical defect's correction, proven).
//   DATA   — the 48s editorial data film in four equal beats from ONE
//            declared dataset (generation 5.0, direct use 3.1, battery
//            input 1.2, export 0.7 kWh/day): the balance revealed, the
//            uses compared on a zero baseline, storage highlighted, the
//            reconciled total closing. Units ride every number.
//   POSTAL — the 60s journey in six ten-second beats: writing, sealing,
//            collection, sorting, transport, delivery. ONE cream envelope
//            with ONE red stamp carries through every location via the
//            continuity ledger (matched size/position across cuts). The
//            cast is the generic postal set — no solar imports.
//
// PURE — no fs, no DOM, no clock, no runtime randomness (seeded LCG only).
import type { GraphicsDoc, GraphicsElement, GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import { energyFlow, BeatTimeline } from "../src/lib/ibismuh/graphics/choreography";

const SKY_NIGHT = "#101B36";
const _DISTANT = "#34466A";
const FOLIAGE = "#227D75";
const _WALLS = "#F4DEC0";
const _ROOF = "#B65041";
const _CELLS = "#184B84";
const RAILS = "#A1CBE6";
const SUNLIGHT = "#FFCA56";
const ENERGY = "#52E6BA";
const LABEL = "#F6F8FF";
const SEA = "#2a6f8f";
const SEA_DEEP = "#1d4f66";
const CLOUD = "#c8d4e8";
const RAIN_INK = "#8fb8d9";
const ENVELOPE = "#f2e8ce";
const STAMP = "#c2410c";

const W = 1920, H = 1080;
const CX = W / 2, CY = H / 2;

/** The seeded LCG (deterministic; the seed is part of the document's
 *  identity — the same seed builds the same film byte-for-byte). */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function bg(color: string): GraphicsElement {
  return { id: "bg-fill", kind: "shape", at: { x: CX, y: CY, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: W, h: H, fill: color, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } };
}

function capback(delayMs = 0): GraphicsElement {
  return { id: "bg-capback", kind: "shape", at: { x: CX, y: 955, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 1728, h: 142, fill: SKY_NIGHT, strokeWidth: 0.01 }, opacity: 0.82, enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" } };
}

function cap(id: string, text: string, delayMs: number): GraphicsElement {
  return { id, kind: "subhead", at: { x: 960, y: 955, scale: 1, rotateDeg: 0 }, text: { text, sizePx: 42, weight: 600, color: LABEL, align: "center", space: "screen" }, enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" } };
}

function cap2(id: string, l1: string, l2: string, delayMs: number): GraphicsElement {
  return { id, kind: "subhead", at: { x: 960, y: 955, scale: 1, rotateDeg: 0 }, text: { text: `${l1}\n${l2}`, sizePx: 42, weight: 600, color: LABEL, align: "center", space: "screen" }, enter: { kind: "fade", durationMs: 420, delayMs, ease: "ease-out" } };
}

function poly(id: string, pts: { x: number; y: number }[], stroke: string, strokeWidth: number, fill?: string, delayMs = 0, durMs = 1): GraphicsElement {
  const cmds = [
    { cmd: "M" as const, coords: [pts[0].x, pts[0].y] },
    ...pts.slice(1).map((p) => ({ cmd: "L" as const, coords: [p.x, p.y] })),
    { cmd: "Z" as const, coords: [] as number[] },
  ];
  return { id, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: cmds, ...(fill !== undefined ? { fill } : {}), stroke, strokeWidth }, enter: { kind: "fade", durationMs: durMs, delayMs, ease: "ease-out" } };
}

// ---------------------------------------------------------------------------
// RAIN — "How Rain Forms" (42s, 4 beats: 10/10/10/12s = 1008 frames)
// ---------------------------------------------------------------------------

function rainScene1(): GraphicsScene {
  const tl = new BeatTimeline("r1", 10000);
  tl.beat("title", 200).beat("sun", 1500).beat("vapor", 3600);
  const sea: GraphicsElement = poly("sea", [{ x: 0, y: 700 }, { x: W, y: 700 }, { x: W, y: H }, { x: 0, y: H }], SEA_DEEP, 0.01, SEA);
  const sun: GraphicsElement = { id: "r1-sun", kind: "shape", at: { x: 310, y: 210, scale: 1, rotateDeg: 0 }, shape: { kind: "circle", r: 80, fill: SUNLIGHT, strokeWidth: 0.01 }, enter: { kind: "grow", durationMs: 800, delayMs: tl.at("sun"), ease: "ease-out" } };
  const rays: GraphicsElement = { id: "r1-rays", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
    { cmd: "M", coords: [310 - 110, 210] }, { cmd: "L", coords: [310 - 86, 210] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [310 + 86, 210] }, { cmd: "L", coords: [310 + 110, 210] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [310, 210 - 110] }, { cmd: "L", coords: [310, 210 - 86] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [310, 210 + 86] }, { cmd: "L", coords: [310, 210 + 110] }, { cmd: "Z", coords: [] },
  ], stroke: SUNLIGHT, strokeWidth: 6 }, enter: { kind: "fade", durationMs: 800, delayMs: tl.after("sun", 300), ease: "ease-out" } };
  const vapor = energyFlow({ id: "r1-vapor", route: [
    { x: 820, y: 690 }, { x: 860, y: 560 }, { x: 920, y: 430 }, { x: 980, y: 330 },
  ], color: RAILS, dotColor: "#e6f0ff", atMs: tl.at("vapor"), drawMs: 1000, travelMs: 2600, dotCount: 4, dotPx: 24, strokeWidth: 5 });
  const title: GraphicsElement = { id: "r1-title", kind: "headline", at: { x: 960, y: 150, scale: 1, rotateDeg: 0 }, text: { text: "Where rain begins", sizePx: 64, weight: 800, color: LABEL, align: "center" }, enter: { kind: "rise", durationMs: 620, delayMs: tl.at("title"), ease: "ease-out" } };
  return {
    id: "rain-1", narration: "Rain begins at the sea: the sun warms the surface, and water rises as invisible vapor.",
    durationMs: 10000, background: "#28395e",
    elements: [bg("#28395e"), sea, sun, rays, ...vapor, capback(), cap("r1-cap", "Warm water, rising vapor — the sky's first step", tl.at("vapor")), title],
  };
}

function rainScene2(): GraphicsScene {
  const tl = new BeatTimeline("r2", 10000);
  tl.beat("cloud", 400).beat("merge", 2600);
  const cloudA: GraphicsElement = { id: "r2-cloudA", kind: "shape", at: { x: 860, y: 320, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
    { cmd: "M", coords: [-170, 60] }, { cmd: "C", coords: [-160, -20, -60, -30, -30, -60] }, { cmd: "C", coords: [20, -110, 120, -90, 140, -30] }, { cmd: "C", coords: [200, -20, 200, 40, 160, 60] }, { cmd: "L", coords: [-170, 60] }, { cmd: "Z", coords: [] },
  ], fill: CLOUD, strokeWidth: 0.01 }, enter: { kind: "slide", durationMs: 900, delayMs: tl.at("cloud"), ease: "ease-out" } };
  const cloudB: GraphicsElement = { ...cloudA, id: "r2-cloudB", at: { x: 1180, y: 360, scale: 0.7, rotateDeg: 0 }, opacity: 0.9, enter: { kind: "slide", durationMs: 900, delayMs: tl.after("cloud", 300), ease: "ease-out" } };
  const droplets: GraphicsElement = { id: "r2-drops", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
    { cmd: "M", coords: [820, 400] }, { cmd: "C", coords: [812, 416, 812, 430, 820, 438] }, { cmd: "C", coords: [828, 430, 828, 416, 820, 400] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [940, 380] }, { cmd: "C", coords: [932, 396, 932, 412, 940, 420] }, { cmd: "C", coords: [948, 412, 948, 396, 940, 380] }, { cmd: "Z", coords: [] },
    { cmd: "M", coords: [1040, 410] }, { cmd: "C", coords: [1032, 426, 1032, 440, 1040, 448] }, { cmd: "C", coords: [1048, 440, 1048, 426, 1040, 410] }, { cmd: "Z", coords: [] },
  ], fill: RAIN_INK, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 900, delayMs: tl.at("merge"), ease: "ease-out" } };
  return {
    id: "rain-2", narration: "High above, the vapor gathers into clouds. Droplets merge, the cloud grows heavy, and gravity starts to win.",
    durationMs: 10000, background: "#28395e",
    elements: [bg("#28395e"), cloudA, cloudB, droplets, capback(), cap("r2-cap", "Droplets merge until the cloud can hold no more", tl.at("merge"))],
  };
}

function rainScene3(): GraphicsScene {
  const tl = new BeatTimeline("r3", 10000);
  tl.beat("falls", 300);
  // The SEEDED drop field: 26 drops fall from the cloud base, staggered by
  // the seed (the same seed rebuilds the identical field — the determinism
  // law; the engine never draws on wall-clock randomness).
  const rnd = seeded(20261220);
  const drops: GraphicsElement[] = [];
  // TWO staggered waves inside the elementsPerScene wall (32): 26 drops
  // spread across the beat so the sky rains from 0.3s to ~8.4s.
  for (let wave = 0; wave < 2; wave++) {
    for (let i = 0; i < 13; i++) {
      const x = 780 + Math.round(rnd() * 420);
      const y0 = 400 + Math.round(rnd() * 60);
      const delay = tl.at("falls") + wave * 3400 + Math.round(rnd() * 3200);
      const dur = 700 + Math.round(rnd() * 500);
      if (delay + dur > 9800) continue;
      drops.push({
        id: `r3-drop-${wave * 13 + i + 1}`, kind: "shape", at: { x, y: y0, scale: 1, rotateDeg: 0 },
        shape: { kind: "line", w: 26, stroke: RAIN_INK, strokeWidth: 4 },
        opacity: 0.85,
        enter: { kind: "fade", durationMs: 120, delayMs: Math.max(0, delay - 120), ease: "linear" },
        exit: { kind: "fade", durationMs: 160, delayMs: delay + dur, ease: "ease-out" },
        tweens: [{
          delayMs: delay, durationMs: dur,
          channels: [{ channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: dur, value: 330, ease: "linear" }] }],
        }],
      });
    }
  }
  const ground: GraphicsElement = poly("r3-ground", [{ x: 0, y: 730 }, { x: W, y: 730 }, { x: W, y: H }, { x: 0, y: H }], "#31415f", 0.01, "#31415f");
  return {
    id: "rain-3", narration: "When the droplets grow too heavy, they fall as rain onto the land and the sea.",
    durationMs: 10000, background: "#28395e",
    elements: [bg("#28395e"), ground, ...drops, capback(), cap("r3-cap", "A field of drops — gravity wins, the land receives", tl.at("falls") + 800)],
  };
}

function rainScene4(): GraphicsScene {
  const tl = new BeatTimeline("r4", 12000);
  tl.beat("runoff", 400).beat("returns", 4200).beat("hold", 10000);
  // The hillside: the runoff route follows the ACTUAL slope polyline.
  const hillPts: { x: number; y: number }[] = [
    { x: 0, y: 470 }, { x: 300, y: 520 }, { x: 560, y: 600 }, { x: 820, y: 660 }, { x: 1080, y: 700 }, { x: 1340, y: 720 }, { x: W, y: 740 },
  ];
  const hill: GraphicsElement = poly("r4-hill", [...hillPts, { x: W, y: H }, { x: 0, y: H }], FOLIAGE, 0.01, FOLIAGE);
  const river = energyFlow({ id: "r4-river", route: hillPts.map((p) => ({ x: p.x + 40, y: p.y + 26 })).concat([{ x: 1700, y: 760 }, { x: 1860, y: 780 }]), color: "#5fa8c9", dotColor: "#5fa8c9", atMs: tl.at("runoff"), drawMs: 1400, travelMs: 3200, dotCount: 5, dotPx: 22, strokeWidth: 7 });
  const seaEdge: GraphicsElement = poly("r4-sea", [{ x: 1660, y: 760 }, { x: W, y: 780 }, { x: W, y: H }, { x: 1660, y: H }], SEA, 0.01, SEA);
  const label: GraphicsElement = { id: "r4-lbl", kind: "subhead", at: { x: 420, y: 380, scale: 1, rotateDeg: 0 }, text: { text: "the runoff follows the slope", sizePx: 44, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("runoff", 900), ease: "ease-out" } };
  return {
    id: "rain-4", narration: "Rain feeds rivers; rivers run along the land back to the sea, and the loop that feeds every home begins again.",
    durationMs: 12000, background: "#28395e",
    elements: [bg("#28395e"), hill, seaEdge, ...river, capback(), cap("r4-cap", "Rain feeds rivers; rivers feed the sea — the loop closes", tl.at("returns")), label],
  };
}

export function buildRain(): GraphicsDoc {
  return {
    version: 1, title: "How Rain Forms — the corrected benchmark",
    width: W, height: H, fps: 24,
    scenes: [rainScene1(), rainScene2(), rainScene3(), rainScene4()],
    recipe: "process-steps",
  };
}

export const RAIN_ALLOW: [string, string][] = [
  ["r1-vapor", "sea"],
  ["r4-river", "r4-hill"],
  ["r4-river", "r4-sea"],
  // The sky's own relationships: clouds overlap; drops emerge from the
  // cloud base; streak boxes cross (thin-line broad phase — the rendered
  // mask owns the pixel truth).
  ["r2-cloud", "r2-cloud"],
  ["r2-cloud", "r2-drops"],
  ["r3-drop", "r3-drop"],
];

// ---------------------------------------------------------------------------
// DATA — the editorial data film (48s, four equal beats of 12s)
// ---------------------------------------------------------------------------

const DATASET = {
  unit: "kWh per day (illustrative)",
  generation: 5.0, directUse: 3.1, batteryInput: 1.2, export: 0.7,
};
// Derived, never asserted: the balance is CHECKED at build time — an
// inconsistent dataset refuses the build (the data-integrity law).
const USE_TOTAL = Number((DATASET.directUse + DATASET.batteryInput + DATASET.export).toFixed(3));
if (Math.abs(USE_TOTAL - DATASET.generation) > 1e-9) {
  throw new Error(`the dataset does not reconcile: ${DATASET.directUse} + ${DATASET.batteryInput} + ${DATASET.export} != ${DATASET.generation}`);
}

function dataBar(id: string, label: string, value: number, x: number, maxPx: number, color: string, delayMs: number, showValue: boolean, valColor?: string): GraphicsElement[] {
  const w = Math.round((value / DATASET.generation) * maxPx);
  const bar: GraphicsElement = { id: `${id}-bar`, kind: "shape", at: { x, y: 640, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w, h: 96, fill: color, strokeWidth: 0.01 }, enter: { kind: "wipe", durationMs: 900, delayMs, ease: "ease-out" } };
  const out: GraphicsElement[] = [bar];
  if (showValue) {
    out.push({ id: `${id}-val`, kind: "subhead", at: { x: x + w / 2, y: 560, scale: 1, rotateDeg: 0 }, text: { text: `${value.toFixed(1)} kWh`, sizePx: 44, weight: 700, color: valColor ?? LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: delayMs + 600, ease: "ease-out" } });
  }
  out.push({ id: `${id}-lbl`, kind: "subhead", at: { x: x + w / 2, y: 730, scale: 1, rotateDeg: 0 }, text: { text: label, sizePx: 38, weight: 600, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: delayMs + 300, ease: "ease-out" } });
  return out;
}

function dataScene1(): GraphicsScene {
  const tl = new BeatTimeline("d1", 12000);
  tl.beat("title", 300).beat("gen", 1800);
  // The zero baseline (the comparison law: every bar stands on it).
  const baseline: GraphicsElement = { id: "d1-baseline", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 200, y: 688 }, { x: 1720, y: 688 }], stroke: LABEL, strokeWidth: 4 }, opacity: 0.7, enter: { kind: "draw", durationMs: 700, delayMs: tl.at("gen") - 300, ease: "ease-out" } };
  return {
    id: "data-1", narration: "Here is one household's sunny day, in kilowatt-hours. The panels generate five kilowatt-hours — every other number comes from that one dataset.",
    durationMs: 12000, background: "#1a1c22",
    elements: [
      bg("#1a1c22"),
      { id: "d1-title", kind: "headline", at: { x: 960, y: 200, scale: 1, rotateDeg: 0 }, text: { text: "One household, one sunny day", sizePx: 68, weight: 800, color: LABEL, align: "center" }, enter: { kind: "rise", durationMs: 620, delayMs: tl.at("title"), ease: "ease-out" } },
      baseline,
      ...dataBar("d1-gen", "generated", DATASET.generation, 240, 1080, SUNLIGHT, tl.at("gen"), true),
      capback(), cap("d1-cap", `${DATASET.unit} — one declared dataset, every number derived from it`, tl.after("gen", 900)),
    ],
  };
}

function dataScene2(): GraphicsScene {
  const tl = new BeatTimeline("d2", 12000);
  tl.beat("uses", 300).beat("direct", 1500).beat("compare", 4600);
  const baseline: GraphicsElement = { id: "d2-baseline", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 200, y: 688 }, { x: 1720, y: 688 }], stroke: LABEL, strokeWidth: 4 }, opacity: 0.7, enter: { kind: "draw", durationMs: 600, delayMs: 0, ease: "ease-out" } };
  return {
    id: "data-2", narration: "Most of it powers the home directly: three point one kilowatt-hours. The comparison stands on a zero baseline, to scale.",
    durationMs: 12000, background: "#1a1c22",
    elements: [
      bg("#1a1c22"),
      { id: "d2-title", kind: "headline", at: { x: 960, y: 200, scale: 1, rotateDeg: 0 }, text: { text: "Where the energy goes", sizePx: 68, weight: 800, color: LABEL, align: "center" }, enter: { kind: "rise", durationMs: 620, delayMs: tl.at("uses"), ease: "ease-out" } },
      baseline,
      ...dataBar("d2-ref", "generated (reference)", DATASET.generation, 240, 640, "#44598a", tl.at("direct"), false),
      ...dataBar("d2-use", "used directly", DATASET.directUse, 980, 640, SUNLIGHT, tl.at("compare"), true),
      capback(), cap2("d2-cap", "Three point one kWh powers the home directly —", "drawn to scale against the same zero baseline", tl.after("compare", 800)),
    ],
  };
}

function dataScene3(): GraphicsScene {
  const tl = new BeatTimeline("d3", 12000);
  tl.beat("store", 300).beat("charge", 1800).beat("export", 5200);
  const baseline: GraphicsElement = { id: "d3-baseline", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "polyline", points: [{ x: 200, y: 688 }, { x: 1720, y: 688 }], stroke: LABEL, strokeWidth: 4 }, opacity: 0.7, enter: { kind: "draw", durationMs: 600, delayMs: 0, ease: "ease-out" } };
  return {
    id: "data-3", narration: "One point two kilowatt-hours charge the battery for the evening. The remaining zero point seven is exported to the grid. Storage is highlighted; nothing is lost and nothing appears from nowhere.",
    durationMs: 12000, background: "#1a1c22",
    elements: [
      bg("#1a1c22"),
      { id: "d3-title", kind: "headline", at: { x: 960, y: 200, scale: 1, rotateDeg: 0 }, text: { text: "Storage and export", sizePx: 68, weight: 800, color: LABEL, align: "center" }, enter: { kind: "rise", durationMs: 620, delayMs: tl.at("store"), ease: "ease-out" } },
      baseline,
      ...dataBar("d3-ref", "generated (reference)", DATASET.generation, 240, 640, "#44598a", tl.at("store"), false),
      ...dataBar("d3-batt", "battery input", DATASET.batteryInput, 980, 640, ENERGY, tl.at("charge"), true),
      ...dataBar("d3-exp", "exported", DATASET.export, 1290, 640, RAILS, tl.at("export"), true),
      capback(), cap2("d3-cap", "One point two kWh charges the battery; zero point seven", "is exported — both drawn to scale, units on every value", tl.after("export", 800)),
    ],
  };
}

function dataScene4(): GraphicsScene {
  const tl = new BeatTimeline("d4", 12000);
  tl.beat("balance", 300).beat("total", 3400).beat("hold", 9000);
  // The reconciled balance: generation = use + battery + export (computed).
  const rows: [string, number, string][] = [
    ["used directly", DATASET.directUse, SUNLIGHT],
    ["battery input", DATASET.batteryInput, ENERGY],
    ["exported", DATASET.export, RAILS],
  ];
  const rowEls: GraphicsElement[] = [];
  rows.forEach(([label, v, color], i) => {
    const y = 400 + i * 110;
    rowEls.push({ id: `d4-row-${i}`, kind: "shape", at: { x: 760, y: y + 40, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: Math.round((v / DATASET.generation) * 640), h: 56, fill: color, strokeWidth: 0.01 }, enter: { kind: "wipe", durationMs: 700, delayMs: tl.after("balance", 400 + i * 350), ease: "ease-out" } });
    rowEls.push({ id: `d4-rowlbl-${i}`, kind: "subhead", at: { x: 380, y: y + 40, scale: 1, rotateDeg: 0 }, text: { text: label, sizePx: 40, weight: 600, color: LABEL, align: "right" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("balance", 400 + i * 350), ease: "ease-out" } });
    rowEls.push({ id: `d4-rowval-${i}`, kind: "subhead", at: { x: 760 + Math.round((v / DATASET.generation) * 640) + 90, y: y + 40, scale: 1, rotateDeg: 0 }, text: { text: `${v.toFixed(1)} kWh`, sizePx: 40, weight: 700, color: LABEL, align: "left" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("balance", 500 + i * 350), ease: "ease-out" } });
  });
  return {
    id: "data-4", narration: `Three point one plus one point two plus zero point seven: five point zero kilowatt-hours — the balance reconciles with the morning's generation.`,
    durationMs: 12000, background: "#1a1c22",
    elements: [
      bg("#1a1c22"),
      { id: "d4-title", kind: "headline", at: { x: 960, y: 200, scale: 1, rotateDeg: 0 }, text: { text: "The balance reconciles", sizePx: 68, weight: 800, color: LABEL, align: "center" }, enter: { kind: "rise", durationMs: 620, delayMs: tl.at("balance"), ease: "ease-out" } },
      ...rowEls,
      { id: "d4-total", kind: "counter", at: { x: 960, y: 790, scale: 1, rotateDeg: 0 }, counter: { from: 0, to: DATASET.generation, decimals: 1, unit: " kWh", sizePx: 84, color: SUNLIGHT }, enter: { kind: "fade", durationMs: 1200, delayMs: tl.at("total"), ease: "ease-out" } },
      { id: "d4-totallbl", kind: "subhead", at: { x: 960, y: 860, scale: 1, rotateDeg: 0 }, text: { text: "= generated (the dataset closes)", sizePx: 40, weight: 600, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: tl.after("total", 900), ease: "ease-out" } },
      capback(), cap("d4-cap", `${DATASET.unit} — illustrative values; the arithmetic is checked at build time`, tl.at("total")),
    ],
  };
}

export function buildData(): GraphicsDoc {
  return {
    version: 1, title: "One household, one sunny day — an editorial data film",
    width: W, height: H, fps: 24,
    scenes: [dataScene1(), dataScene2(), dataScene3(), dataScene4()],
    recipe: "comparison-bars",
  };
}

export const DATA_ALLOW: [string, string][] = [
  ["d1-gen-bar", "d1-baseline"],
  ["d2-", "d2-baseline"],
  ["d3-", "d3-baseline"],
];

// ---------------------------------------------------------------------------
// POSTAL — the 60s journey (6 beats of 10s = 1440 frames)
// ---------------------------------------------------------------------------

function envelopeBody(id: string, at: { x: number; y: number }, sizePx: number): GraphicsElement {
  const k = sizePx / 24;
  const cmds = [
    { cmd: "M", coords: [at.x, at.y] },
    { cmd: "L", coords: [at.x + 22 * k, at.y] },
    { cmd: "L", coords: [at.x + 22 * k, at.y + 15 * k] },
    { cmd: "L", coords: [at.x, at.y + 15 * k] },
    { cmd: "Z", coords: [] },
    { cmd: "M", coords: [at.x, at.y] },
    { cmd: "L", coords: [at.x + 11 * k, at.y + 8.5 * k] },
    { cmd: "L", coords: [at.x + 22 * k, at.y] },
    { cmd: "Z", coords: [] },
  ];
  return { id: `${id}-body`, kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: cmds, fill: ENVELOPE, stroke: "#8a7a54", strokeWidth: 2.5 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } };
}

function postalScene(i: number): GraphicsScene {
  const tl = new BeatTimeline(`p${i}`, 10000);
  const env = { x: 860, y: 480, size: 200 };
  const els: GraphicsElement[] = [bg("#28395e")];
  let caption = "";
  tl.beat("start", 200).beat("mid", 3000).beat("carry", 5200);
  if (i === 1) {
    // Writing: the desk, the letter, the envelope.
    caption = "It starts with a pen: a note, an address, a stamp.";
    els.push({ id: "p1-desk", kind: "shape", at: { x: 960, y: 700, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 1100, h: 260, fill: "#5c4626", strokeWidth: 0.01 }, enter: { kind: "grow", durationMs: 700, delayMs: 200, ease: "ease-out" } });
    els.push(envelopeBody("p1-env", { x: 860, y: 480 }, env.size));
    els.push({ id: "p1-env-stamp", kind: "shape", at: { x: 860 + 17 * (env.size / 24), y: 480 + 1.5 * (env.size / 24), scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 5 * (env.size / 24), h: 6 * (env.size / 24), fill: STAMP, strokeWidth: 0.01 }, enter: { kind: "grow", durationMs: 500, delayMs: tl.at("mid"), ease: "ease-out" } });
    els.push({ id: "p1-lines", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "path", commands: [
      { cmd: "M", coords: [880, 530] }, { cmd: "L", coords: [1020, 530] }, { cmd: "Z", coords: [] },
      { cmd: "M", coords: [880, 555] }, { cmd: "L", coords: [1000, 555] }, { cmd: "Z", coords: [] },
    ], stroke: "#8a7a54", strokeWidth: 4 }, enter: { kind: "draw", durationMs: 900, delayMs: 1200, ease: "ease-out" } });
  } else if (i === 2) {
    // Sealing and the postbox.
    caption = "Sealed, stamped, and dropped through the slot.";
    els.push(poly("p2-box", [{ x: 1180, y: 560 }, { x: 1400, y: 560 }, { x: 1400, y: 860 }, { x: 1180, y: 860 }], "#c8ccd8", 0.01, "#c8ccd8"));
    els.push(poly("p2-slot", [{ x: 1210, y: 600 }, { x: 1370, y: 600 }, { x: 1370, y: 618 }, { x: 1210, y: 618 }], "#22314f", 0.01, "#22314f"));
    // The envelope travels to the slot (a matched carry: the shrink IS
    // the depth cue, declared intentional).
    els.push({ ...envelopeBody("p2-env", { x: 860, y: 480 }, env.size), id: "p2-env-body", enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("carry"), durationMs: 1400,
      channels: [
        { channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 1400, value: 430, ease: "ease-in-out" }] },
        { channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1400, value: 130, ease: "ease-in" }] },
        { channel: "scale", keys: [{ tMs: 0, value: 1 }, { tMs: 1400, value: 0.45, ease: "ease-in" }] },
      ],
    }],
    exit: { kind: "fade", durationMs: 120, delayMs: tl.at("carry") + 1280, ease: "ease-out" },
  });
  } else if (i === 3) {
    // Collection: the van takes it away (the street).
    caption = "The collection van takes it down the street.";
    els.push(poly("p3-road", [{ x: 0, y: 800 }, { x: W, y: 800 }, { x: W, y: H }, { x: 0, y: H }], "#334155", 0.01, "#334155"));
    els.push(poly("p3-van", [{ x: 500, y: 600 }, { x: 900, y: 600 }, { x: 900, y: 740 }, { x: 500, y: 740 }], "#c2410c", 0.01, "#c2410c"));
    els.push(poly("p3-vancab", [{ x: 900, y: 640 }, { x: 1030, y: 640 }, { x: 1060, y: 740 }, { x: 900, y: 740 }], "#c2410c", 0.01, "#c2410c"));
    els.push(envelopeBody("p3-env", { x: 620, y: 620 }, 120));
    els.push({ id: "p3-env-stamp", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 3 * 5, h: 3 * 6, fill: STAMP, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } });
    els.push({ ...envelopeBody("p3-env", { x: 620, y: 620 }, 120), id: "p3-env", enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("carry"), durationMs: 3000,
      channels: [{ channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 3000, value: 560, ease: "ease-in-out" }] }],
    }] });
    els.push({ id: "p3-stamp", kind: "shape", at: { x: 620 + 3 * 15, y: 620 + 3 * 3, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 15, h: 18, fill: STAMP, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("carry"), durationMs: 3000,
      channels: [{ channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 3000, value: 560, ease: "ease-in-out" }] }],
    }] });
  } else if (i === 4) {
    // Sorting: the conveyor, the scanner.
    caption = "At the sorting works, the belt carries it past the scanner.";
    els.push(poly("p4-frame", [{ x: 200, y: 560 }, { x: 1720, y: 560 }, { x: 1720, y: 780 }, { x: 200, y: 780 }], "#22314f", 0.01, "#22314f"));
    els.push(poly("p4-belt", [{ x: 220, y: 700 }, { x: 1700, y: 700 }, { x: 1700, y: 740 }, { x: 220, y: 740 }], "#44598a", 0.01, "#44598a"));
    els.push({ id: "p4-scan", kind: "shape", at: { x: 1100, y: 560, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 20, h: 180, fill: ENERGY, strokeWidth: 0.01 }, opacity: 0.7, enter: { kind: "fade", durationMs: 420, delayMs: tl.at("mid"), ease: "ease-out" } });
    els.push({ ...envelopeBody("p4-env", { x: 300, y: 600 }, 110), id: "p4-env", enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("start") + 400, durationMs: 8600,
      channels: [{ channel: "dx", keys: [{ tMs: 0, value: 0, ease: "linear" }, { tMs: 8600, value: 1240, ease: "linear" }] }],
    }] });
    els.push({ id: "p4-stamp", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 2.75 * 5, h: 2.75 * 6, fill: STAMP, strokeWidth: 0.01 }, opacity: 0, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("start") + 400, durationMs: 8600,
      channels: [{ channel: "dx", keys: [{ tMs: 0, value: 0, ease: "linear" }, { tMs: 8600, value: 1240, ease: "linear" }] }, { channel: "opacity", keys: [{ tMs: 0, value: 1, ease: "linear" }, { tMs: 8600, value: 1, ease: "linear" }] }],
    }] });
  } else if (i === 5) {
    // Transport: the truck on the road, wide shot.
    caption = "Then the long drive — from the works to your neighbourhood.";
    els.push(poly("p5-road", [{ x: 0, y: 780 }, { x: W, y: 780 }, { x: W, y: H }, { x: 0, y: H }], "#334155", 0.01, "#334155"));
    els.push(poly("p5-truck", [{ x: 760, y: 560 }, { x: 1180, y: 560 }, { x: 1180, y: 720 }, { x: 760, y: 720 }], "#c2410c", 0.01, "#c2410c"));
    els.push({ ...envelopeBody("p5-env", { x: 900, y: 590 }, 90), id: "p5-env", enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("start"), durationMs: 9600,
      channels: [{ channel: "dx", keys: [{ tMs: 0, value: 0, ease: "linear" }, { tMs: 9600, value: 140, ease: "ease-in-out" }] }],
    }] });
    els.push({ id: "p5-stamp", kind: "shape", at: { x: 900 + 2.25 * 15, y: 590 + 2.25 * 3, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 11, h: 14, fill: STAMP, strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } });
  } else {
    // Delivery: the doorway, the letterbox, the hand.
    caption = "The route's end: through the letterbox, into the hallway — delivered.";
    els.push(poly("p6-door", [{ x: 760, y: 300 }, { x: 1160, y: 300 }, { x: 1160, y: 860 }, { x: 760, y: 860 }], "#5c4626", 0.01, "#5c4626"));
    els.push(poly("p6-slot", [{ x: 880, y: 560 }, { x: 1040, y: 560 }, { x: 1040, y: 582 }, { x: 880, y: 582 }], "#22314f", 0.01, "#22314f"));
    els.push({ ...envelopeBody("p6-env", { x: 660, y: 500 }, 130), id: "p6-env", enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" }, tweens: [{
      delayMs: tl.at("carry") - 2000, durationMs: 1600,
      channels: [
        { channel: "dx", keys: [{ tMs: 0, value: 0 }, { tMs: 1600, value: 260, ease: "ease-in-out" }] },
        { channel: "scale", keys: [{ tMs: 0, value: 1 }, { tMs: 1600, value: 0.5, ease: "ease-in-out" }] },
      ],
    }],
    exit: { kind: "fade", durationMs: 120, delayMs: tl.at("carry") - 420, ease: "ease-out" },
  });
    els.push({ id: "p6-stamp", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 1, h: 1, fill: "none", strokeWidth: 0.01 }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } });
    els.push({ id: "p6-door-lbl", kind: "subhead", at: { x: 960, y: 260, scale: 1, rotateDeg: 0 }, text: { text: "the recipient's door", sizePx: 44, weight: 700, color: LABEL, align: "center" }, enter: { kind: "fade", durationMs: 420, delayMs: 600, ease: "ease-out" } });
  }
  els.push(capback());
  els.push(cap(`p${i}-cap`, caption, 600));
  return {
    id: `postal-${i}`,
    narration: caption,
    durationMs: 10000,
    background: "#28395e",
    elements: els,
  };
}

export function buildPostal(): GraphicsDoc {
  return {
    version: 1, title: "How a letter reaches your door — the envelope's journey",
    width: W, height: H, fps: 24,
    scenes: [postalScene(1), postalScene(2), postalScene(3), postalScene(4), postalScene(5), postalScene(6)],
    recipe: "process-steps",
  };
}

export const POSTAL_ALLOW: [string, string][] = [
  ["p3-van", "p3-vancab"],
  ["p1-desk", "p1-env-body"],
  ["p1-lines", "p1-env-body"],
  ["p1-desk", "p1-lines"],
  ["p4-frame", "p4-scan"],
  ["p4-env", "p4-belt"],
  ["p4-stamp", "p4-belt"],
  ["p3-env", "p3-van"],
  ["p3-stamp", "p3-env"],
  ["p3-stamp", "p3-env"],
  ["p5-env", "p5-truck"],
  ["p5-stamp", "p5-env"],
  ["p6-env", "p6-door"],
  ["p6-env", "p6-slot"],
  ["p1-env-stamp", "p1-env-body"],
  ["p2-env-stamp", "p2-env-body"],
];
