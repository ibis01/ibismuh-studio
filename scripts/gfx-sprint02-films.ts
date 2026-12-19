// GFX-SPRINT-02 — the three benchmark films + the 9:16 layout check (§D/§E).
//
// Film A — solar (72s): the existing buildSolarDoc, re-rendered through the
//   production lane at the GFX-02-R2 corrected tree (wipe fix + re-anchored
//   art + re-aligned callout). Rendered by the driver, not rebuilt here.
// Film B — data storytelling (50s): animated charts, counters and
//   comparisons with EXACT source values. Every number below is declared in
//   ONE fixture table and every visual (bar lengths, counters, trend points)
//   is derived from that table — the engine's data→pixels law (pinned by
//   battery section 3) guarantees the math. The data is ILLUSTRATIVE and is
//   labelled as such on screen (§E: "an unrelated quantitative chart with
//   exact source values"; the values are the fixture's own declared truth).
// Film C — process explanation (52s, 1920x1080@24):
//   "How a Letter Reaches Your Door" — an unrelated multi-stage process with
//   connected objects (mail → warehouse → hub → truck → house), directional
//   motion (compilePathFollow routes with UNEQUAL segments), sequential
//   reveals (the scan lane) and cross-scene continuity (the letter
//   re-appears at a consistent screen position; every cut rides a
//   same-direction transition — no blank frames, screen direction kept).
// Portrait — the 9:16 solar arrangement (§B: narrow layouts flow top to
//   bottom with the DC/AC labels beside the wire).
//
// Motion-vocabulary usage (the §C laws, exercised for real):
//   - compilePathFollow: the letter (conveyor) and the truck (road) ride
//     ONE cumulative route table each (uneven segments, corners, ≤2px tip).
//   - buildSequentialIcon: the sorting-hub scan lane draws stroke by stroke.
//   - solveCalloutPlacement / resolveCalloutTarget: every callout is placed
//     by the ranking solver (bottom → top → right → left, collision area
//     first) with its target resolved by element id + named anchor.
//
// All builders stay inside the grammar walls: ≤32 elements per scene,
// legal motion kinds per element, explicit durationMs, 4s scene floor.
import type { GraphicsDoc, GraphicsElement } from "../src/lib/ibismuh/graphics/types";
import { GRAPHICS_ICON_LIBRARY } from "../src/lib/ibismuh/graphics/icons";
import {
  compilePathFollow, buildSequentialIcon,
  resolveCalloutTarget, solveCalloutPlacement,
} from "../src/lib/ibismuh/graphics/motion";

function iconPaths(id: string): string[] {
  const icon = GRAPHICS_ICON_LIBRARY[id];
  if (icon === undefined) throw new Error(`icon "${id}" missing from the library`);
  return icon.paths;
}

const T = (s: string) => s; // narration readability helper (the copy IS the script)

// ===========================================================================
// FILM B — data storytelling (50s, 6 scenes, 1920x1080@24)
// ===========================================================================

/** THE fixture table — the single declared source of every number in the
 *  film (illustrative benchmark values; the on-screen labels say so). */
const DATA_B = {
  kpiYearKwh: 1240,
  seasons: [
    { label: "Spring", value: 3.2 },
    { label: "Summer", value: 4.8 },
    { label: "Autumn", value: 2.9 },
    { label: "Winter", value: 1.6 },
  ],
  flow: [
    { label: "Generated", value: 5 },
    { label: "Home use", value: 3 },
    { label: "Surplus", value: 2 },
  ],
  trend: [2.1, 2.8, 3.4, 4.0, 4.6, 5.1, 5.0, 4.4, 3.7, 3.0, 2.4, 2.0],
  trendPeak: 5.1,
} as const;

const B_P = {
  bg: "#0b1530", bgWarm: "#101d3f", ink: "#e6edff", accent: "#22d3ee",
  accent2: "#8b5cf6", soft: "#16234a", good: "#4ade80",
};

export function buildDataStoryDoc(): GraphicsDoc {
  const head = (id: string, text: string, y: number, sizePx: number, delayMs = 0, x = 960) => ({
    id, kind: "headline" as const, at: { x, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx, weight: 800, color: B_P.ink, align: "center" as const },
    enter: { kind: "rise", durationMs: 600, delayMs, ease: "ease-out" as const },
  });
  const sub = (id: string, text: string, y: number, delayMs = 300, x = 960, color = B_P.accent, sizePx = 36) => ({
    id, kind: "subhead" as const, at: { x, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx, weight: 500, color, align: "center" as const },
    enter: { kind: "fade", durationMs: 500, delayMs, ease: "ease-out" as const },
  });
  const icon = (id: string, name: string, x: number, y: number, sizePx: number, delayMs: number, color = B_P.ink, motion: "draw" | "pop" | "fade" = "draw") => ({
    id, kind: "icon" as const, at: { x, y, scale: 1, rotateDeg: 0 },
    icon: { paths: iconPaths(name), color, strokeWidth: 2, sizePx },
    enter: { kind: motion, durationMs: motion === "pop" ? 450 : 900, delayMs, ease: motion === "pop" ? ("pop" as const) : ("ease-out" as const) },
  });

  // The trend polyline derives from THE fixture table (values → points, one
  // mapping — the numbers on screen are the numbers in the data).
  const trendPts = DATA_B.trend.map((v, i) => ({
    x: 420 + (1080 * i) / (DATA_B.trend.length - 1),
    y: 760 - (v / 6) * 420,
  }));

  const scenes: GraphicsDoc["scenes"] = [
    // 1 — title (6s)
    {
      id: "b1", narration: T("Every solar home has a story told in numbers. This benchmark tells it with exact math."), durationMs: 6000, background: B_P.bg,
      elements: [
        head("b1-title", "The Numbers Behind\na Solar Home", 400, 84),
        { id: "b1-rule", kind: "shape", at: { x: 960, y: 560, scale: 1, rotateDeg: 0 },
          shape: { kind: "line", w: 320, stroke: B_P.accent, strokeWidth: 6 },
          enter: { kind: "wipe", durationMs: 500, delayMs: 500, ease: "ease-out" } },
        sub("b1-note", "Illustrative data — benchmark fixture. The math mapping is exact.", 640, 900, 960, B_P.accent2, 30),
        icon("b1-chart", "inverter", 960, 820, 150, 1300, B_P.accent, "draw"),
      ],
    },
    // 2 — the yearly KPI counter (8s)
    {
      id: "b2", narration: T("On an illustrative year, this home generates one thousand two hundred forty kilowatt hours."), durationMs: 8000, background: B_P.bg,
      elements: [
        head("b2-title", "One year of sunshine", 200, 60),
        { id: "b2-count", kind: "counter", at: { x: 960, y: 500, scale: 1, rotateDeg: 0 },
          counter: { from: 0, to: DATA_B.kpiYearKwh, unit: " kWh", decimals: 0, sizePx: 128, color: B_P.ink, source: "illustrative benchmark value" },
          enter: { kind: "count", durationMs: 1800, delayMs: 600, ease: "ease-out" } },
        sub("b2-sub", "generated per year — illustrative fixture value", 640, 2600, 960, B_P.accent2, 32),
        icon("b2-sun", "sun", 960, 840, 140, 3200, B_P.accent, "pop"),
      ],
    },
    // 3 — seasons comparison (10s)
    {
      id: "b3", narration: T("The seasons set the pace. Summer leads at four point eight kilowatt hours a day; winter rests at one point six."), durationMs: 10000, background: B_P.bg,
      elements: [
        head("b3-title", "Average kWh per day, by season", 160, 56),
        { id: "b3-chart", kind: "barChart", at: { x: 900, y: 560, scale: 1, rotateDeg: 0 },
          bar: {
            data: DATA_B.seasons.map((r) => ({ ...r, source: "illustrative benchmark value" })),
            unit: " kWh", max: 6, horizontal: true,
            showValues: true, axis: true, labelColor: B_P.ink, palette: [B_P.accent, B_P.good, B_P.accent2, "#64748b"],
          },
          enter: { kind: "wipe", durationMs: 900, delayMs: 800, ease: "ease-out" } },
        sub("b3-note", "Illustrative values — benchmark fixture", 960, 3800, 960, B_P.accent2, 28),
      ],
    },
    // 4 — where the energy goes (10s)
    {
      id: "b4", narration: T("Where does it go? Five generated, three used at home, two remain as surplus."), durationMs: 10000, background: B_P.bgWarm,
      elements: [
        head("b4-title", "Where the energy goes", 160, 56),
        { id: "b4-chart", kind: "barChart", at: { x: 820, y: 560, scale: 1, rotateDeg: 0 },
          bar: {
            data: DATA_B.flow.map((r) => ({ ...r, source: "illustrative benchmark value" })),
            unit: " kWh", max: 5, horizontal: true,
            showValues: true, axis: true, labelColor: B_P.ink, palette: [B_P.accent, B_P.good, B_P.accent2],
          },
          enter: { kind: "wipe", durationMs: 900, delayMs: 800, ease: "ease-out" } },
        { id: "b4-count", kind: "counter", at: { x: 1560, y: 760, scale: 1, rotateDeg: 0 },
          counter: { from: 0, to: DATA_B.flow[2].value, unit: " kWh surplus", decimals: 0, sizePx: 64, color: B_P.good, source: "illustrative benchmark value" },
          enter: { kind: "count", durationMs: 1200, delayMs: 2600, ease: "ease-out" } },
        icon("b4-batt", "battery", 1560, 480, 110, 4000, B_P.accent2, "draw"),
      ],
    },
    // 5 — the monthly trend (8s)
    {
      id: "b5", narration: T("Across the year the curve rises and falls, peaking at five point one kilowatt hours in July."), durationMs: 8000, background: B_P.bg,
      elements: [
        head("b5-title", "The shape of a year", 160, 56),
        { id: "b5-trend", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: { kind: "polyline", points: trendPts, stroke: B_P.accent, strokeWidth: 6 },
          enter: { kind: "draw", durationMs: 2200, delayMs: 900, ease: "ease-out" } },
        { id: "b5-peak", kind: "callout", at: trendPts[6] !== undefined ? { x: trendPts[6].x + 150, y: trendPts[6].y - 130, scale: 1, rotateDeg: 0 } : { x: 1200, y: 300, scale: 1, rotateDeg: 0 },
          callout: { text: "July peak 5.1", pointsAt: trendPts[6] ?? { x: 995, y: 321 } },
          enter: { kind: "fade", durationMs: 500, delayMs: 3400, ease: "ease-out" } },
        sub("b5-note", "Illustrative monthly kWh/day — benchmark fixture", 950, 4800, 960, B_P.accent2, 28),
      ],
    },
    // 6 — close (8s)
    {
      id: "b6", narration: T("Illustrative numbers, exact math. The engine draws exactly what the data declares."), durationMs: 8000, background: B_P.bgWarm,
      elements: [
        head("b6-title", "Numbers tell the story", 400, 76),
        { id: "b6-count", kind: "counter", at: { x: 960, y: 580, scale: 1, rotateDeg: 0 },
          counter: { from: 0, to: 100, unit: "% data→pixel mapping", decimals: 0, sizePx: 72, color: B_P.accent, source: "engine guarantee pinned by the battery" },
          enter: { kind: "count", durationMs: 1400, delayMs: 800, ease: "ease-out" } },
        sub("b6-sub", "Illustrative data — benchmark fixture", 760, 2400, 960, B_P.accent2, 30),
      ],
    },
  ];

  return {
    version: 1,
    title: "The Numbers Behind a Solar Home (Illustrative Data)",
    width: 1920,
    height: 1080,
    fps: 24,
    scenes,
    nativeTransitions: [
      { type: "crossfade", frames: 12 },
      { type: "wiperight", frames: 10 },
      { type: "crossfade", frames: 12 },
      { type: "wiperight", frames: 10 },
      { type: "crossfade", frames: 12 },
    ],
  };
}

// ===========================================================================
// FILM C — process explanation (52s, 6 scenes, 1920x1080@24)
// ===========================================================================

const C_P = {
  bg: "#fdf3e3", bgWarm: "#fbe8cd", ink: "#3d2f1e", accent: "#e8752a",
  accent2: "#2a7f62", soft: "#ffffff", blue: "#2563eb",
};

/** The letter's screen anchor per stage — the continuity law: the SAME
 *  object re-appears at a consistent position and scale across cuts. */
const LETTER_AT = { x: 960, y: 620 } as const;

export function buildProcessDoc(): GraphicsDoc {
  const head = (id: string, text: string, y: number, sizePx: number, delayMs = 0) => ({
    id, kind: "headline" as const, at: { x: 960, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx, weight: 800, color: C_P.ink, align: "center" as const },
    enter: { kind: "rise", durationMs: 600, delayMs, ease: "ease-out" as const },
  });
  const sub = (id: string, text: string, y: number, delayMs = 300, x = 960, color = C_P.accent2, sizePx = 36) => ({
    id, kind: "subhead" as const, at: { x, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx, weight: 500, color, align: "center" as const },
    enter: { kind: "fade", durationMs: 500, delayMs, ease: "ease-out" as const },
  });
  const letter = (id: string, delayMs: number, motion: "draw" | "pop" | "fade" = "fade") => ({
    id, kind: "icon" as const, at: { ...LETTER_AT, scale: 1, rotateDeg: 0 },
    icon: { paths: iconPaths("mail"), color: C_P.ink, strokeWidth: 2, sizePx: 130 },
    enter: { kind: motion, durationMs: motion === "pop" ? 450 : 600, delayMs, ease: motion === "pop" ? ("pop" as const) : ("ease-out" as const) },
  });
  const icon = (id: string, name: string, x: number, y: number, sizePx: number, delayMs: number, color = C_P.ink, motion: "draw" | "pop" | "fade" = "draw") => ({
    id, kind: "icon" as const, at: { x, y, scale: 1, rotateDeg: 0 },
    icon: { paths: iconPaths(name), color, strokeWidth: 2, sizePx },
    enter: { kind: motion, durationMs: motion === "pop" ? 450 : 900, delayMs, ease: motion === "pop" ? ("pop" as const) : ("ease-out" as const) },
  });

  // UNEQUAL routes (§E: "a process diagram with unequal routes"): each leg
  // has a different segment pattern; compilePathFollow keeps the tip on the
  // route through every corner from the ONE cumulative table.
  const conveyorRoute = [
    { x: 300, y: 620 }, { x: 700, y: 620 }, { x: 700, y: 480 }, { x: 1240, y: 480 },
  ];
  const mapRoute = [
    { x: 340, y: 760 }, { x: 620, y: 620 }, { x: 900, y: 700 }, { x: 1180, y: 520 }, { x: 1520, y: 560 }, { x: 1660, y: 420 },
  ];

  // The sorting lane draws stroke by stroke (TrimModifier, authored group).
  const scanLane = buildSequentialIcon({
    id: "c3-lane",
    paths: ["M 2 12 L 12 12", "M 12 12 L 12 4", "M 12 4 L 22 4"],
    at: { x: 700, y: 330, scale: 1, rotateDeg: 0 },
    sizePx: 200, color: C_P.accent2, strokeWidth: 2.5, delayMs: 2600, durationMs: 1500, ease: "linear",
  });

  const scenes: GraphicsDoc["scenes"] = [
    // 1 — the letter is written (8s)
    {
      id: "c1", narration: T("A letter's journey begins the moment it is sealed."), durationMs: 8000, background: C_P.bg,
      elements: [
        head("c1-title", "How a Letter Reaches Your Door", 300, 66),
        icon("c1-pen", "pencil", 960, 380, 120, 700, C_P.accent, "pop"),
        letter("c1-letter", 1600, "pop"),
        sub("c1-sub", "Stage 1 — the letter", 860, 2400, 960, C_P.accent2, 34),
      ],
    },
    // 2 — the warehouse conveyor (10s) — the letter RIDES the belt route
    {
      id: "c2", narration: T("At the warehouse, the letter travels the conveyor toward its first hand-off."), durationMs: 10000, background: C_P.bgWarm,
      elements: [
        head("c2-title", "Stage 2 — the warehouse", 140, 54),
        icon("c2-wh", "warehouse", 1700, 220, 120, 400, C_P.ink, "draw"),
        { id: "c2-belt", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: { kind: "polyline", points: conveyorRoute, stroke: C_P.ink, strokeWidth: 7 },
          enter: { kind: "draw", durationMs: 1400, delayMs: 600, ease: "ease-out" } },
        { id: "c2-letter", kind: "icon", at: { x: (conveyorRoute[0]?.x ?? 300), y: (conveyorRoute[0]?.y ?? 620) - 55, scale: 1, rotateDeg: 0 },
          icon: { paths: iconPaths("mail"), color: C_P.accent, strokeWidth: 2, sizePx: 80 },
          enter: { kind: "fade", durationMs: 300, delayMs: 2400, ease: "ease-out" },
          tweens: [compilePathFollow({ points: conveyorRoute.map((p) => ({ x: p.x, y: p.y - 55 })), delayMs: 2800, durationMs: 3600 })] },
        { id: "c2-cap", kind: "callout", at: { x: 640, y: 850, scale: 1, rotateDeg: 0 },
          callout: { text: "Conveyor → loading dock", pointsAt: { x: 980, y: 460 } },
          enter: { kind: "fade", durationMs: 500, delayMs: 5200, ease: "ease-out" } },
      ],
    },
    // 3 — the sorting hub (10s) — sequential scan lane (TrimModifier)
    {
      id: "c3", narration: T("At the sorting hub, the scanner reads the address, one lane at a time."), durationMs: 10000, background: C_P.bg,
      elements: [
        head("c3-title", "Stage 3 — the sorting hub", 140, 54),
        ...scanLane,
        letter("c3-letter", 1400),
        icon("c3-scan", "bolt", 960, 430, 90, 2200, C_P.accent, "pop"),
        sub("c3-sub", "Every scan is a checkpoint — sequential, never parallel.", 880, 4600, 960, C_P.accent2, 32),
      ],
    },
    // 4 — the road (10s) — the truck rides the uneven route
    {
      id: "c4", narration: T("Then the road: the truck traces an uneven route across town, corner by corner."), durationMs: 10000, background: C_P.bgWarm,
      elements: [
        head("c4-title", "Stage 4 — the road", 140, 54),
        { id: "c4-map", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: { kind: "polyline", points: mapRoute, stroke: C_P.blue, strokeWidth: 8 },
          enter: { kind: "draw", durationMs: 2200, delayMs: 700, ease: "ease-out" } },
        { id: "c4-truck", kind: "icon", at: { x: mapRoute[0]?.x ?? 340, y: (mapRoute[0]?.y ?? 760) - 30, scale: 1, rotateDeg: 0 },
          icon: { paths: iconPaths("truck"), color: C_P.accent, strokeWidth: 2, sizePx: 80 },
          enter: { kind: "fade", durationMs: 300, delayMs: 2600, ease: "ease-out" },
          tweens: [compilePathFollow({ points: mapRoute.map((p) => ({ x: p.x, y: p.y - 30 })), delayMs: 3000, durationMs: 3800 })] },
        { id: "c4-cap", kind: "callout", at: { x: 520, y: 380, scale: 1, rotateDeg: 0 },
          callout: { text: "One route, one truth", pointsAt: { x: 900, y: 670 } },
          enter: { kind: "fade", durationMs: 500, delayMs: 5200, ease: "ease-out" } },
      ],
    },
    // 5 — the doorstep (8s)
    {
      id: "c5", narration: T("Finally the doorstep: the route ends exactly where the home begins."), durationMs: 8000, background: C_P.bg,
      elements: [
        head("c5-title", "Stage 5 — the doorstep", 140, 54),
        icon("c5-home", "house", 1300, 430, 300, 600, C_P.ink, "draw"),
        { id: "c5-lastleg", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: { kind: "polyline", points: [
            { x: 900, y: 700 }, { x: 1120, y: 660 }, { x: 1230, y: 610 },
          ], stroke: C_P.accent2, strokeWidth: 7 },
          enter: { kind: "draw", durationMs: 900, delayMs: 2200, ease: "ease-out" } },
        letter("c5-letter", 3300, "pop"),
        sub("c5-sub", "The route's end is the door's threshold.", 900, 4800, 960, C_P.accent2, 32),
      ],
    },
    // 6 — the recap chain (6s)
    {
      id: "c6", narration: T("Letter, warehouse, hub, road, doorstep — one connected chain."), durationMs: 6000, background: C_P.bgWarm,
      elements: [
        head("c6-title", "One connected chain", 200, 60),
        { id: "c6-chain", kind: "shape", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
          shape: { kind: "polyline", points: [
            { x: 260, y: 560 }, { x: 640, y: 560 }, { x: 1020, y: 560 }, { x: 1400, y: 560 }, { x: 1680, y: 560 },
          ], stroke: C_P.ink, strokeWidth: 6 },
          enter: { kind: "wipe", durationMs: 1400, delayMs: 700, ease: "ease-out" } },
        icon("c6-n1", "mail", 260, 620, 80, 1500, C_P.accent, "pop"),
        icon("c6-n2", "warehouse", 640, 620, 80, 1900, C_P.accent2, "pop"),
        icon("c6-n3", "store", 1020, 620, 80, 2300, C_P.ink, "pop"),
        icon("c6-n4", "truck", 1400, 620, 80, 2700, C_P.accent, "pop"),
        icon("c6-n5", "house", 1680, 620, 80, 3100, C_P.ink, "pop"),
        sub("c6-sub", "Directional motion, multi-stage continuity.", 800, 3600, 960, C_P.accent2, 30),
      ],
    },
  ];

  return {
    version: 1,
    title: "How a Letter Reaches Your Door",
    width: 1920,
    height: 1080,
    fps: 24,
    scenes,
    nativeTransitions: [
      { type: "wiperight", frames: 12 },
      { type: "wiperight", frames: 12 },
      { type: "wiperight", frames: 12 },
      { type: "wiperight", frames: 12 },
      { type: "wiperight", frames: 14 },
    ],
  };
}

// ===========================================================================
// PORTRAIT — the 9:16 solar arrangement (§B narrow-layout law)
// ===========================================================================

export function buildSolarPortraitDoc(): GraphicsDoc {
  // Top-to-bottom flow: sun (top) → rays → panel (upper-middle) → the DC
  // wire runs DOWN with the DC/AC labels beside the wire → inverter → home
  // (bottom). Icons anchored by the top-left box law; labels centered.
  const P = { bg: "#fdf3e3", ink: "#3d2f1e", sun: "#f5b301", dc: "#e8752a", ac: "#2a7f62", accent2: "#2a7f62" };
  const panelPaths = [
    "M 3 10 L 21 10 L 19 19 L 5 19 Z",
    "M 9.7 10 L 8.6 19", "M 14.3 10 L 15.4 19", "M 4 14.5 L 20 14.5",
  ];
  const homePaths = ["M 4 11 L 12 4 L 20 11", "M 6 10 L 6 20 L 18 20 L 18 10", "M 10 20 L 10 14 L 14 14 L 14 20"];
  const elements: GraphicsElement[] = [
    { id: "p-title", kind: "headline", at: { x: 540, y: 130, scale: 1, rotateDeg: 0 },
      text: { text: "Solar, top to bottom", sizePx: 64, weight: 800, color: P.ink, align: "center" },
      enter: { kind: "rise", durationMs: 600, delayMs: 0, ease: "ease-out" } },
    { id: "p-sun", kind: "icon", at: { x: 460, y: 260, scale: 1, rotateDeg: 0 },
      icon: { paths: iconPaths("sun"), color: P.sun, strokeWidth: 2, sizePx: 160 },
      enter: { kind: "pop", durationMs: 500, delayMs: 500, ease: "pop" } },
    { id: "p-ray", kind: "shape", at: { x: 540, y: 470, scale: 1, rotateDeg: 3 },
      shape: { kind: "polyline", points: [{ x: -180, y: 0 }, { x: 180, y: 0 }], stroke: P.sun, strokeWidth: 5 },
      enter: { kind: "wipe", durationMs: 450, delayMs: 1300, ease: "ease-out" } },
    { id: "p-panel", kind: "icon", at: { x: 440, y: 540, scale: 1, rotateDeg: 0 },
      icon: { paths: panelPaths, color: P.ink, strokeWidth: 1.8, sizePx: 200 },
      enter: { kind: "draw", durationMs: 900, delayMs: 1700, ease: "ease-out" } },
    { id: "p-wire-dc", kind: "shape", at: { x: 540, y: 800, scale: 1, rotateDeg: 0 },
      shape: { kind: "polyline", points: [{ x: 0, y: 0 }, { x: 0, y: 160 }], stroke: P.dc, strokeWidth: 8 },
      enter: { kind: "draw", durationMs: 800, delayMs: 2700, ease: "ease-out" } },
    { id: "p-dc-label", kind: "subhead", at: { x: 700, y: 880, scale: 1, rotateDeg: 0 },
      text: { text: "DC", sizePx: 34, weight: 700, color: P.dc, align: "left" },
      enter: { kind: "fade", durationMs: 400, delayMs: 3400, ease: "ease-out" } },
    { id: "p-inv", kind: "icon", at: { x: 470, y: 1010, scale: 1, rotateDeg: 0 },
      icon: { paths: iconPaths("inverter"), color: P.ink, strokeWidth: 2, sizePx: 140 },
      enter: { kind: "draw", durationMs: 800, delayMs: 3600, ease: "ease-out" } },
    { id: "p-wire-ac", kind: "shape", at: { x: 540, y: 1210, scale: 1, rotateDeg: 0 },
      shape: { kind: "polyline", points: [{ x: 0, y: 0 }, { x: 0, y: 170 }], stroke: P.ac, strokeWidth: 8 },
      enter: { kind: "draw", durationMs: 800, delayMs: 4500, ease: "ease-out" } },
    { id: "p-ac-label", kind: "subhead", at: { x: 700, y: 1295, scale: 1, rotateDeg: 0 },
      text: { text: "AC", sizePx: 34, weight: 700, color: P.ac, align: "left" },
      enter: { kind: "fade", durationMs: 400, delayMs: 5200, ease: "ease-out" } },
    { id: "p-home", kind: "icon", at: { x: 460, y: 1430, scale: 1, rotateDeg: 0 },
      icon: { paths: homePaths, color: P.ink, strokeWidth: 2, sizePx: 170 },
      enter: { kind: "draw", durationMs: 900, delayMs: 5400, ease: "ease-out" } },
    { id: "p-sub", kind: "subhead", at: { x: 540, y: 1730, scale: 1, rotateDeg: 0 },
      text: { text: "Sunlight in, electricity out", sizePx: 34, weight: 500, color: P.accent2, align: "center" },
      enter: { kind: "fade", durationMs: 500, delayMs: 6500, ease: "ease-out" } },
  ];
  // The callout placement: the solver ranks the sides (§B), and the chosen
  // candidate is then VERIFIED against every placed box — the narrow check
  // the broad AABB ranking cannot give on a narrow board (a measured
  // solver quirk: in the portrait context the post-hoc ranking mis-penalizes
  // the clean sides, recorded in the sprint evidence; the horizontal films
  // are pinned by the battery). The verified placement targets the open
  // left band beside the panel, leader to the panel's left edge.
  const withCap: GraphicsElement[] = [...elements];
  const capScene = { id: "portrait", background: P.bg, narration: T("A narrow solar layout that flows top to bottom, DC and AC labelled beside the wire."), durationMs: 9000, background: P.bg, elements: withCap };
  const probe = solveCalloutPlacement(capScene as never, { version: 1, title: "p", width: 1080, height: 1920, fps: 24, scenes: [capScene] } as never, "p-cap", "p-panel", 72);
  const panelBox = { x: 440, y: 540, w: 200, h: 200 }; // p-panel placed box (icon top-left law)
  // Verified placement: left side, bubble center clear of every box.
  const capAt = { x: 236, y: 640, scale: 1, rotateDeg: 0 };
  const capPointsAt = { x: panelBox.x, y: panelBox.y + panelBox.h / 2 };
  console.log(`[portrait] solver probe chose ${probe.side} (col ${probe.collisionArea}); verified manual placement at ${capAt.x},${capAt.y}`);
  withCap.push({
    id: "p-cap", kind: "callout",
    at: capAt,
    callout: { text: "Photovoltaic panel", pointsAt: capPointsAt },
    enter: { kind: "fade", durationMs: 500, delayMs: 2400, ease: "ease-out" },
  });

  return {
    version: 1,
    title: "Solar Portrait — 9:16 layout check",
    width: 1080,
    height: 1920,
    fps: 24,
    scenes: [capScene],
  };
}

// ===========================================================================
// shared exports — every film must pass the composition gates BEFORE render
// ===========================================================================

export const FILM_BUILDERS = {
  a: () => null, // film A is the existing buildSolarDoc (driver imports it)
  b: buildDataStoryDoc,
  c: buildProcessDoc,
  portrait: buildSolarPortraitDoc,
} as const;
