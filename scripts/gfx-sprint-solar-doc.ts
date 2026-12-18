// GFX-SPRINT-01 — the solar benchmark GraphicsDoc builder (v2).
//
// Uses the sprint's engine additions (all additive grammar):
//   icon.sizePx normalization (GFX-A01), CounterPayload.sizePx (A08),
//   polyline shapes (A05 — the AC waveform + DC bus), chart craft
//   showValues/axis/palette (A03), nativeTransitions (WP7 continuity),
//   the scene camera (WP7 push-in), and a tween directive (WP2
//   motion-path electron flow). Content remains ORIGINAL — geometric
//   shapes + this repo's own icon paths; no third-party assets.
//
// Run via scripts/gfx-sprint-render.mts (the driver owns fs/ffmpeg/chromium).
import type { GraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { GRAPHICS_ICON_LIBRARY } from "../src/lib/ibismuh/graphics/icons";

/** The benchmark topic's narration copy — original text, ~150 wpm pace. */
const NARRATION = {
  s1: "How does sunlight power your home? The journey from the sky to your wall socket is a story of physics, engineering and clean energy.",
  s2: "It starts with sunlight. Photons travel from the sun and land on a photovoltaic panel mounted in full sun.",
  s3: "Inside the panel, photons strike silicon cells and knock electrons loose. Those freed electrons flow in one direction, as direct current.",
  s4: "Direct current cannot run your appliances. The inverter converts DC into alternating current, the language of the grid.",
  s5: "Alternating current flows into your home, powering lights, appliances and everything in between.",
  s6: "Where does the energy go? On an illustrative day, a home solar system generates five kilowatt hours, the household uses three, and two remain.",
  s7: "Put it all together: sunlight hits the panel, becomes direct current, the inverter makes alternating current, and your home uses the energy.",
  s8: "Sunlight in, electricity out. Clean, renewable, and increasingly affordable. That is how solar energy becomes electricity.",
} as const;

type Style = "baseline" | "editorial" | "cinematic-tech" | "illustrated";

interface Palette {
  bg: string;
  bgWarm: string;
  ink: string;
  accent: string;
  accent2: string;
  soft: string;
  sun: string;
  dc: string;
  ac: string;
}

const PALETTES: Record<Style, Palette> = {
  // WP1 baseline — the engine's compose defaults verbatim (ink #111111 on white).
  baseline: { bg: "#ffffff", bgWarm: "#fff8ec", ink: "#111111", accent: "#b45309", accent2: "#57534e", soft: "#ffffff", sun: "#f5b301", dc: "#b45309", ac: "#0f766e" },
  // WP10 STYLE A — editorial minimal: light bg, restrained ink, one accent.
  editorial: { bg: "#faf7f2", bgWarm: "#f3ede2", ink: "#1a1a1a", accent: "#c2410c", accent2: "#57534e", soft: "#ffffff", sun: "#eab308", dc: "#c2410c", ac: "#0f766e" },
  // WP10 STYLE B — cinematic technology: deep navy, cyan/violet accents.
  "cinematic-tech": { bg: "#0b1530", bgWarm: "#0e1a3a", ink: "#e6edff", accent: "#22d3ee", accent2: "#8b5cf6", soft: "#16234a", sun: "#fbbf24", dc: "#22d3ee", ac: "#8b5cf6" },
  // WP10 STYLE C — illustrated education: warm, friendly.
  illustrated: { bg: "#fdf3e3", bgWarm: "#fbe8cd", ink: "#3d2f1e", accent: "#e8752a", accent2: "#2a7f62", soft: "#ffffff", sun: "#f5b301", dc: "#e8752a", ac: "#2a7f62" },
};

export interface SolarDocOptions {
  style?: Style;
  /** Scene-ids to keep (fixture mode); undefined = all eight. */
  onlyScenes?: string;
}

/** WP10 — the per-style design variation. A palette swap alone does not
 *  establish style breadth: each direction also carries its own type
 *  scale, stroke weight, illustration size and pacing (all applied through
 *  the builder's parameters, so the ENGINE sees ordinary docs). */
const STYLE_VARIATION: Record<Style, {
  titleScale: number; subScale: number; iconScale: number; strokeScale: number; paceScale: number;
}> = {
  baseline:         { titleScale: 1.0,  subScale: 1.0,  iconScale: 1.0,  strokeScale: 1.0,  paceScale: 1.0 },
  editorial:        { titleScale: 0.82, subScale: 0.9,  iconScale: 0.85, strokeScale: 0.85, paceScale: 1.0 },
  "cinematic-tech": { titleScale: 0.78, subScale: 0.85, iconScale: 0.8,  strokeScale: 0.72, paceScale: 0.85 },
  illustrated:      { titleScale: 1.08, subScale: 1.05, iconScale: 1.2,  strokeScale: 1.3,  paceScale: 1.1 },
}

/** Library icon paths by id (the sprint's additions + existing energy set). */
function iconPaths(id: string): string[] {
  const icon = GRAPHICS_ICON_LIBRARY[id];
  if (icon === undefined) throw new Error(`icon "${id}" missing from the library`);
  return icon.paths;
}

/**
 * The eight-scene solar benchmark doc. 1920x1080 @ 24 fps, ~72 s.
 * Every motion is chosen from the element kind's LEGAL set (types.ts
 * MOTION_KINDS_BY_ELEMENT); text carries explicit \n (the composer wraps
 * nothing); durations are explicit (the clock law's precedence) so the
 * render is reproducible without VO.
 */
export function buildSolarDoc(opts: SolarDocOptions = {}): GraphicsDoc {
  const style = opts.style ?? "baseline";
  const P = PALETTES[style];
  const V = STYLE_VARIATION[style];

  const head = (
    id: string, text: string, y: number, sizePx: number, delayMs = 0,
    extra: Partial<{ color: string; weight: number; align: "left" | "center" | "right"; x: number }> = {},
  ) => ({
    id, kind: "headline" as const,
    at: { x: extra.x ?? 960, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx: Math.round(sizePx * V.titleScale), weight: extra.weight ?? 800, color: extra.color ?? P.ink, align: extra.align ?? "center" },
    enter: { kind: "rise" as const, durationMs: Math.round(600 * V.paceScale), delayMs, ease: "ease-out" as const },
  });

  const sub = (
    id: string, text: string, y: number, delayMs = 300, x = 960,
    color?: string, sizePx = 40,
  ) => ({
    id, kind: "subhead" as const,
    at: { x, y, scale: 1, rotateDeg: 0 },
    text: { text, sizePx: Math.round(sizePx * V.subScale), weight: 500, color: color ?? P.accent2, align: "center" as const },
    enter: { kind: "fade" as const, durationMs: Math.round(600 * V.paceScale), delayMs, ease: "ease-out" as const },
  });

  /** Library icon at a DRAWN box (GFX-A01 normalization) with draw/pop/fade. */
  const libIcon = (
    id: string, name: string, x: number, y: number, sizePx: number, delayMs = 0,
    color?: string, motion: "draw" | "fade" | "pop" = "draw", strokeWidth = 2,
  ) => ({
    id, kind: "icon" as const,
    at: { x, y, scale: 1, rotateDeg: 0 },
    icon: { paths: iconPaths(name), color: color ?? P.ink, strokeWidth: Math.max(1, Math.round(strokeWidth * V.strokeScale * 10) / 10), sizePx: Math.round(sizePx * V.iconScale) },
    enter: { kind: motion, durationMs: Math.round(1000 * V.paceScale), delayMs, ease: motion === "pop" ? ("pop" as const) : ("ease-out" as const) },
  });

  /** Sprint path-set icon (same normalization). */
  const pathIcon = (
    id: string, paths: string[], x: number, y: number, sizePx: number, delayMs = 0,
    color?: string, motion: "draw" | "fade" = "draw", strokeWidth = 1.8,
  ) => ({
    id, kind: "icon" as const,
    at: { x, y, scale: 1, rotateDeg: 0 },
    icon: { paths, color: color ?? P.ink, strokeWidth: Math.max(0.8, strokeWidth * V.strokeScale), sizePx: Math.round(sizePx * V.iconScale) },
    enter: { kind: motion, durationMs: Math.round(900 * V.paceScale), delayMs, ease: "ease-out" as const },
  });

  const scene = (
    id: string, narration: string, durationMs: number, background: string,
    elements: GraphicsDoc["scenes"][number]["elements"],
    camera?: GraphicsDoc["scenes"][number]["camera"],
  ) => ({
    id, narration,
    durationMs: Math.max(4000, Math.round(durationMs * (opts.style === undefined ? 1 : 1))),
    background,
    ...(camera !== undefined ? { camera } : {}),
    elements,
  });

  /** Sine-wave polyline points (the AC waveform — GFX-A05). */
  function acWave(x0: number, x1: number, y: number, amplitude: number, cycles: number) {
    const pts: { x: number; y: number }[] = [];
    const steps = Math.round(cycles * 8);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      pts.push({ x: x0 + (x1 - x0) * u, y: y - amplitude * Math.sin(u * cycles * 2 * Math.PI) });
    }
    return pts;
  }

  const scenes: GraphicsDoc["scenes"] = [
    // 1 — Opening (8s)
    scene("scene-1", NARRATION.s1, 8000, P.bg, [
      head("s1-title", "How does sunlight\npower your home?", 420, 92),
      { id: "s1-rule", kind: "shape", at: { x: 960, y: 580, scale: 1, rotateDeg: 0 },
        shape: { kind: "line", w: 340, stroke: P.accent, strokeWidth: 6 },
        enter: { kind: "wipe", durationMs: 500, delayMs: 500, ease: "ease-out" } },
      sub("s1-sub", "From the sky to your wall socket — the whole journey.", 650, 700),
      pathIcon("s1-panel", SOLAR_PANEL_PATHS, 960, 860, 220, 1000, P.ink, "draw"),
    ]),

    // 2 — Sunlight reaches the panel (9s)
    scene("scene-2", NARRATION.s2, 9000, P.bgWarm, [
      head("s2-title", "Sunlight reaches the panel", 120, 64),
      libIcon("s2-sun", "sun", 300, 380, 200, 300, P.sun, "pop"),
      pathIcon("s2-pv", SOLAR_PANEL_PATHS, 1450, 620, 340, 1100, P.ink, "draw"),
      { id: "s2-ray", kind: "shape", at: { x: 850, y: 470, scale: 1, rotateDeg: -28 },
        shape: { kind: "polyline", points: [{ x: -260, y: 0 }, { x: 260, y: 0 }],
          stroke: P.sun, strokeWidth: 5 },
        enter: { kind: "wipe", durationMs: 450, delayMs: 1700, ease: "ease-out" } },
      { id: "s2-ray2", kind: "shape", at: { x: 850, y: 560, scale: 1, rotateDeg: 14 },
        shape: { kind: "polyline", points: [{ x: -300, y: 0 }, { x: 300, y: 0 }],
          stroke: P.sun, strokeWidth: 5 },
        enter: { kind: "wipe", durationMs: 450, delayMs: 1950, ease: "ease-out" } },
      { id: "s2-cap", kind: "callout", at: { x: 1330, y: 920, scale: 1, rotateDeg: 0 },
        callout: { text: "Photovoltaic panel", pointsAt: { x: 1400, y: 790 } },
        enter: { kind: "fade", durationMs: 500, delayMs: 2300, ease: "ease-out" } },
      sub("s2-sub", "Photons travel 150 million kilometres — then land on silicon.", 990, 2700, 760),
    ]),

    // 3 — Photovoltaic conversion (10s)
    scene("scene-3", NARRATION.s3, 10000, P.bg, [
      head("s3-title", "Inside the panel:\nsunlight becomes direct current", 158, 60),
      ...cellGrid("s3", P, 460, 560),
      { id: "s3-b1", kind: "bullet", at: { x: 1290, y: 440, scale: 1, rotateDeg: 0 },
        text: { text: "Photons knock\nelectrons loose", sizePx: 40, weight: 600, color: P.ink, align: "left" },
        enter: { kind: "rise", durationMs: 500, delayMs: 1400, ease: "ease-out" } },
      { id: "s3-b2", kind: "bullet", at: { x: 1290, y: 640, scale: 1, rotateDeg: 0 },
        text: { text: "Electrons drift in\nONE direction", sizePx: 40, weight: 600, color: P.ink, align: "left" },
        enter: { kind: "rise", durationMs: 500, delayMs: 2100, ease: "ease-out" } },
      { id: "s3-flow", kind: "shape", at: { x: 1500, y: 800, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: [{ x: -180, y: 0 }, { x: 60, y: 0 }, { x: 120, y: -40 }, { x: 180, y: 0 }],
          stroke: P.dc, strokeWidth: 8 },
        enter: { kind: "wipe", durationMs: 700, delayMs: 2900, ease: "ease-out" } },
      // WP2 tween — the freed electron rides the flow (motion-path movement).
      { id: "s3-electron", kind: "icon", at: { x: 1330, y: 800, scale: 1, rotateDeg: 0 },
        icon: { paths: iconPaths("bolt"), color: P.dc, strokeWidth: 2, sizePx: 56 },
        enter: { kind: "fade", durationMs: 300, delayMs: 3200, ease: "ease-out" },
        tweens: [{ delayMs: 3400, durationMs: 1600,
          channels: [{ channel: "dx", keys: [
            { tMs: 0, value: 0, ease: "ease-in-out" }, { tMs: 1600, value: 340, ease: "ease-in-out" } ] }] }] },
      { id: "s3-dc", kind: "callout", at: { x: 1640, y: 930, scale: 1, rotateDeg: 0 },
        callout: { text: "Direct current (DC)", pointsAt: { x: 1660, y: 850 } },
        enter: { kind: "fade", durationMs: 500, delayMs: 4200, ease: "ease-out" } },
    ]),

    // 4 — Inverter, DC to AC (9s)
    scene("scene-4", NARRATION.s4, 9000, P.bg, [
      head("s4-title", "The inverter: DC becomes AC", 120, 64),
      { id: "s4-dcline", kind: "shape", at: { x: 430, y: 470, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: [{ x: -190, y: 0 }, { x: 190, y: 0 }],
          stroke: P.dc, strokeWidth: 9 },
        enter: { kind: "wipe", durationMs: 700, delayMs: 400, ease: "ease-out" } },
      sub("s4-dc", "DC — one direction", 380, 900, 430, P.dc, 32),
      { id: "s4-box", kind: "shape", at: { x: 960, y: 470, scale: 1, rotateDeg: 0 },
        shape: { kind: "rect", w: 320, h: 240, fill: P.soft, stroke: P.ink, strokeWidth: 6 },
        enter: { kind: "grow", durationMs: 600, delayMs: 1400, ease: "ease-out" } },
      { id: "s4-boxlabel", kind: "headline", at: { x: 960, y: 470, scale: 1, rotateDeg: 0 },
        text: { text: "INVERTER", sizePx: 44, weight: 800, color: P.ink, align: "center" },
        enter: { kind: "fade", durationMs: 400, delayMs: 1900, ease: "ease-out" } },
      { id: "s4-acline", kind: "shape", at: { x: 1400, y: 470, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: acWave(190, 500, 0, 42, 3),
          stroke: P.ac, strokeWidth: 9 },
        enter: { kind: "draw", durationMs: 1200, delayMs: 2400, ease: "ease-out" } },
      sub("s4-ac", "AC — flips back and forth", 600, 3400, 1400, P.ac, 32),
      sub("s4-note", "The grid speaks alternating current. The inverter translates.", 780, 4200),
      libIcon("s4-home", "house", 1760, 300, 130, 4600, P.ink, "draw"),
    ]),

    // 5 — Household consumption (9s)
    scene("scene-5", NARRATION.s5, 9000, P.bgWarm, [
      head("s5-title", "Electricity powers your home", 120, 64),
      libIcon("s5-home", "house", 520, 540, 420, 400, P.ink, "draw"),
      { id: "s5-b1", kind: "bullet", at: { x: 1060, y: 400, scale: 1, rotateDeg: 0 },
        text: { text: "Lights", sizePx: 44, weight: 700, color: P.ink, align: "left" },
        enter: { kind: "rise", durationMs: 450, delayMs: 1200, ease: "ease-out" } },
      { id: "s5-b2", kind: "bullet", at: { x: 1060, y: 520, scale: 1, rotateDeg: 0 },
        text: { text: "Appliances", sizePx: 44, weight: 700, color: P.ink, align: "left" },
        enter: { kind: "rise", durationMs: 450, delayMs: 1650, ease: "ease-out" } },
      { id: "s5-b3", kind: "bullet", at: { x: 1060, y: 640, scale: 1, rotateDeg: 0 },
        text: { text: "Everything plugged in", sizePx: 44, weight: 700, color: P.ink, align: "left" },
        enter: { kind: "rise", durationMs: 450, delayMs: 2100, ease: "ease-out" } },
      { id: "s5-i1", kind: "icon", at: { x: 1400, y: 420, scale: 1, rotateDeg: 0 },
        icon: { paths: iconPaths("lightbulb"), color: P.ink, strokeWidth: 2, sizePx: 110 },
        enter: { kind: "pop", durationMs: 450, delayMs: 2600, ease: "pop" } },
      { id: "s5-i2", kind: "icon", at: { x: 1560, y: 560, scale: 1, rotateDeg: 0 },
        icon: { paths: iconPaths("tv"), color: P.ink, strokeWidth: 2, sizePx: 110 },
        enter: { kind: "pop", durationMs: 450, delayMs: 3050, ease: "pop" } },
      sub("s5-sub", "AC flows in through the meter — the same current the grid delivers.", 860, 3400),
    ]),

    // 6 — Energy comparison (10s)
    scene("scene-6", NARRATION.s6, 10000, P.bg, [
      head("s6-title", "Where the energy goes", 110, 64),
      sub("s6-note", "Illustrative values — before storage and conversion losses.", 200, 600, 960, P.accent2, 34),
      { id: "s6-chart", kind: "barChart", at: { x: 880, y: 580, scale: 1, rotateDeg: 0 },
        bar: {
          data: [
            { label: "Generated", value: 5, source: "illustrative benchmark value", color: P.dc },
            { label: "Home use", value: 3, source: "illustrative benchmark value", color: P.ac },
            { label: "Surplus", value: 2, source: "illustrative benchmark value", color: P.sun },
          ],
          unit: " kWh", max: 5, horizontal: true,
          showValues: true, axis: true, labelColor: P.ink,
        },
        enter: { kind: "wipe", durationMs: 900, delayMs: 1200, ease: "ease-out" } },
      { id: "s6-counter", kind: "counter", at: { x: 1500, y: 800, scale: 1, rotateDeg: 0 },
        counter: { from: 0, to: 2, unit: " kWh surplus", decimals: 0, sizePx: 72, color: P.ink, source: "illustrative benchmark value" },
        enter: { kind: "count", durationMs: 1200, delayMs: 2600, ease: "ease-out" } },
      libIcon("s6-batt", "battery", 1650, 600, 120, 4200, P.accent2, "draw"),
    ]),

    // 7 — Complete system (10s) — camera push-in (WP7)
    scene("scene-7", NARRATION.s7, 10000, P.bgWarm, [
      head("s7-title", "The complete system", 110, 64),
      libIcon("s7-sun", "sun", 240, 430, 160, 300, P.sun, "pop"),
      pathIcon("s7-pv", SOLAR_PANEL_PATHS, 700, 430, 230, 900, P.ink, "draw"),
      libIcon("s7-inv", "inverter", 1150, 430, 190, 1800, P.ink, "draw"),
      libIcon("s7-home", "house", 1600, 430, 200, 2700, P.ink, "draw"),
      { id: "s7-l1", kind: "shape", at: { x: 400, y: 430, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: [{ x: -80, y: 0 }, { x: 80, y: 0 }],
          stroke: P.dc, strokeWidth: 8 },
        enter: { kind: "wipe", durationMs: 400, delayMs: 1400, ease: "ease-out" } },
      { id: "s7-l2", kind: "shape", at: { x: 900, y: 430, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: [{ x: -70, y: 0 }, { x: 70, y: 0 }],
          stroke: P.dc, strokeWidth: 8 },
        enter: { kind: "wipe", durationMs: 400, delayMs: 2200, ease: "ease-out" } },
      { id: "s7-l3", kind: "shape", at: { x: 1370, y: 430, scale: 1, rotateDeg: 0 },
        shape: { kind: "polyline", points: [{ x: -70, y: 0 }, { x: 70, y: 0 }],
          stroke: P.ac, strokeWidth: 8 },
        enter: { kind: "wipe", durationMs: 400, delayMs: 3000, ease: "ease-out" } },
      sub("s7-cap1", "sunlight", 560, 3400, 240, P.accent2, 30),
      sub("s7-cap2", "DC", 560, 3400, 700, P.accent2, 30),
      sub("s7-cap3", "AC", 560, 3400, 1150, P.accent2, 30),
      sub("s7-cap4", "your home", 560, 3400, 1600, P.accent2, 30),
      sub("s7-sub", "One flow, four steps — no fuel, no fumes.", 760, 4200),
    ], [
      { tMs: 0, zoom: 1, tx: 0, ty: 0 },
      { tMs: 8600, zoom: 1.12, tx: 20, ty: 40, ease: "ease-in-out" },
    ]),

    // 8 — Closing (7s)
    scene("scene-8", NARRATION.s8, 7000, P.bg, [
      head("s8-title", "Sunlight in.\nElectricity out.", 400, 88),
      { id: "s8-b1", kind: "bullet", at: { x: 960, y: 660, scale: 1, rotateDeg: 0 },
        text: { text: "Clean   ·   Renewable   ·   Increasingly affordable", sizePx: 40, weight: 600, color: P.accent2, align: "center" },
        enter: { kind: "fade", durationMs: 600, delayMs: 800, ease: "ease-out" } },
      sub("s8-sub", "That is how solar energy becomes electricity.", 790, 1600),
    ]),
  ];

  // WP7 — native transitions, indexed by boundary (S163): crossfades carry
  // the calm beats; the iris reveals the assembled system (6 -> 7).
  const nativeTransitions: GraphicsDoc["nativeTransitions"] = [
    { type: "crossfade", frames: 12 },
    { type: "wiperight", frames: 10 },
    { type: "crossfade", frames: 12 },
    { type: "crossfade", frames: 12 },
    { type: "crossfade", frames: 12 },
    { type: "iris", frames: 14 },
    { type: "crossfade", frames: 14 },
  ];

  const only = opts.onlyScenes;
  const filtered = only
    ? scenes.filter((s) => only.split(",").includes(s.id))
    : scenes;

  return {
    version: 1,
    title: "How Solar Energy Becomes Electricity",
    width: 1920,
    height: 1080,
    fps: 24,
    scenes: filtered,
    ...(filtered.length === 8 ? { nativeTransitions } : {}),
  };
}

// ---------------------------------------------------------------------------
// Original path art (24-grid) — drawn for this sprint, no third-party assets.
// ---------------------------------------------------------------------------

export const SOLAR_PANEL_PATHS = [
  "M 3 10 L 21 10 L 19 19 L 5 19 Z",
  "M 9.7 10 L 8.6 19", "M 14.3 10 L 15.4 19", "M 4 14.5 L 20 14.5",
  "M 9 19 L 8 22", "M 15 19 L 16 22",
];
export const ARROW_RIGHT_PATHS = [
  "M 4 12 L 18 12", "M 13 6 L 20 12 L 13 18",
];
export const HOME_PATHS = [
  "M 4 11 L 12 4 L 20 11",
  "M 6 10 L 6 20 L 18 20 L 18 10",
  "M 10 20 L 10 14 L 14 14 L 14 20",
];

function cellGrid(prefix: string, P: Palette, cx: number, cy: number) {
  const cells: GraphicsDoc["scenes"][number]["elements"] = [];
  const cols = 3;
  const rows = 2;
  const cw = 200;
  const ch = 140;
  const gap = 24;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      cells.push({
        id: `${prefix}-cell-${i + 1}`,
        kind: "shape",
        at: {
          x: cx + (c - (cols - 1) / 2) * (cw + gap),
          y: cy + (r - (rows - 1) / 2) * (ch + gap),
          scale: 1, rotateDeg: 0,
        },
        shape: { kind: "rect", w: cw, h: ch, fill: P.soft, stroke: P.accent, strokeWidth: 5 },
        enter: { kind: "grow", durationMs: 400, delayMs: 500 + i * 90, ease: "ease-out" },
      });
    }
  }
  return cells;
}
