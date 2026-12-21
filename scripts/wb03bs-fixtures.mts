// WB-03B-S — the four benchmark fixtures (spec §7): independently authored
// DRAWING-READY assets (plain uploads — NO automatic artwork registration
// rides this milestone: the assets carry no registeredInk document and the
// scheduler treats them as direct-stroke paths).
//
// ORIGINALITY + LICENSE (spec §7): every path below is authored HERE, by
// this milestone, from simple geometric primitives (lines, circular
// beziers, polylines) — no third-party artwork, no extracted pixels, no
// traced library art. The fixtures are original work of this repository and
// ride the repository's own license.
//
// The four categories exercise DIFFERENT scheduling shapes (spec §7):
//   1. person   — long smooth contours (head/torso beziers, high
//                 curvature) + short fine detail (fingers, features) +
//                 two wash fills after their outlines.
//   2. circuit  — long straight low-curvature wires with sharp corners +
//                 a high-curvature resistor zigzag + junction dots
//                 (sub-frame instant detail) + a glow wash.
//   3. solar    — radial ray density + a panel grid (many parallel
//                 medium strokes) + connector arrows + cell washes.
//   4. process  — box rects + a decision diamond + connector arrows +
//                 TEXT labels (write_text rides the text law) + one
//                 highlight wash.
//
// Every path: ONE subpath (no mid-path teleport), ≥ 2 points, no
// self-intersection, ≤ 512 expanded commands, pure fills AFTER the stroke
// outline that contains them (the W3 fill-after-outline law).
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";

const INK = "#1d3557";
const ACCENT = "#457b9d";
const WARM = "#e63946";

const f2 = (n: number): number => Math.round(n * 100) / 100;

function line(x0: number, y0: number, x1: number, y1: number): string {
  return `M ${f2(x0)} ${f2(y0)} L ${f2(x1)} ${f2(y1)}`;
}
function poly(pts: Array<[number, number]>, close = false): string {
  const d = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${f2(p[0])} ${f2(p[1])}`).join(" ");
  return close ? `${d} Z` : d;
}
/** A circle as four cubic beziers (closed, non-degenerate winding). */
function circle(cx: number, cy: number, r: number): string {
  const k = f2(r * 0.5523);
  return (
    `M ${f2(cx - r)} ${f2(cy)} C ${f2(cx - r)} ${f2(cy - k)}, ${f2(cx - k)} ${f2(cy - r)}, ${f2(cx)} ${f2(cy - r)}` +
    ` C ${f2(cx + k)} ${f2(cy - r)}, ${f2(cx + r)} ${f2(cy - k)}, ${f2(cx + r)} ${f2(cy)}` +
    ` C ${f2(cx + r)} ${f2(cy + k)}, ${f2(cx + k)} ${f2(cy + r)}, ${f2(cx)} ${f2(cy + r)}` +
    ` C ${f2(cx - k)} ${f2(cy + r)}, ${f2(cx - r)} ${f2(cy + k)}, ${f2(cx - r)} ${f2(cy)} Z`
  );
}
function rect(x: number, y: number, w: number, h: number): string {
  return poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
}
function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M ${f2(x + r)} ${f2(y)} L ${f2(x + w - r)} ${f2(y)} Q ${f2(x + w)} ${f2(y)}, ${f2(x + w)} ${f2(y + r)}` +
    ` L ${f2(x + w)} ${f2(y + h - r)} Q ${f2(x + w)} ${f2(y + h)}, ${f2(x + w - r)} ${f2(y + h)}` +
    ` L ${f2(x + r)} ${f2(y + h)} Q ${f2(x)} ${f2(y + h)}, ${f2(x)} ${f2(y + h - r)}` +
    ` L ${f2(x)} ${f2(y + r)} Q ${f2(x)} ${f2(y)}, ${f2(x + r)} ${f2(y)} Z`
  );
}

const P = (id: string, d: string, opts: { stroke?: string; width?: number; fill?: string; fillOpacity?: number } = {}): string => {
  const stroke = opts.stroke === undefined ? (opts.fill ? "none" : INK) : opts.stroke;
  const width = opts.width ?? 3.5;
  const fill = opts.fill ?? "none";
  const op = opts.fillOpacity !== undefined ? ` fill-opacity="${opts.fillOpacity}"` : "";
  return `<path id="${id}" d="${d}" fill="${fill}"${op} stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
};
const T = (id: string, x: number, y: number, size: number, text: string, fill = INK): string =>
  `<text id="${id}" x="${f2(x)}" y="${f2(y)}" font-size="${size}" font-family="Georgia, serif" fill="${fill}">${text}</text>`;

// ---------------------------------------------------------------------------
// 1. PERSON — the human character
// ---------------------------------------------------------------------------
function personSvg(): string {
  const paths: string[] = [];
  // Head (a smooth closed contour — long, high curvature).
  paths.push(P("pe-head", circle(150, 78, 34)));
  // Neck + torso contour (open, medium-long).
  paths.push(P("pe-torso", `M 138 112 C 136 124, 130 130, 118 134 C 96 142, 84 162, 80 196 C 77 222, 78 244, 80 262`));
  paths.push(P("pe-torso-r", `M 162 112 C 164 124, 170 130, 182 134 C 204 142, 216 162, 220 196 C 223 222, 222 244, 220 262`));
  // Shoulders bar.
  paths.push(P("pe-shoulders", `M 118 134 C 130 128, 170 128, 182 134`));
  // Arms (long beziers — gesture contours).
  paths.push(P("pe-arm-l", `M 84 158 C 66 172, 56 192, 54 214 C 53 224, 56 232, 62 236`));
  paths.push(P("pe-arm-r", `M 216 158 C 234 172, 244 192, 246 214 C 247 224, 244 232, 238 236`));
  // Hands (short finger detail — the fine class).
  paths.push(P("pe-hand-l", `M 62 236 L 52 246 M 62 236 L 56 252 M 62 236 L 64 254`).replace(/ M /g, " M "));
  // (one subpath per path — split the fingers)
  paths.pop();
  paths.push(P("pe-hand-l-1", line(62, 236, 52, 246), { width: 2.5 }));
  paths.push(P("pe-hand-l-2", line(62, 236, 56, 252), { width: 2.5 }));
  paths.push(P("pe-hand-l-3", line(62, 236, 64, 254), { width: 2.5 }));
  paths.push(P("pe-hand-r-1", line(238, 236, 248, 246), { width: 2.5 }));
  paths.push(P("pe-hand-r-2", line(238, 236, 244, 252), { width: 2.5 }));
  paths.push(P("pe-hand-r-3", line(238, 236, 236, 254), { width: 2.5 }));
  // Legs.
  paths.push(P("pe-leg-l", `M 110 262 C 108 286, 106 308, 104 330`));
  paths.push(P("pe-leg-r", `M 190 262 C 192 286, 194 308, 196 330`));
  paths.push(P("pe-foot-l", line(104, 330, 88, 334), { width: 3 }));
  paths.push(P("pe-foot-r", line(196, 330, 212, 334), { width: 3 }));
  // Face detail (short arcs — the fine class).
  paths.push(P("pe-eye-l", `M 138 70 C 142 66, 148 66, 152 70`, { width: 2.5 }));
  paths.push(P("pe-eye-r", `M 162 70 C 166 66, 172 66, 176 70`, { width: 2.5 }));
  paths.push(P("pe-mouth", `M 140 92 C 146 98, 168 98, 174 92`, { width: 2.5 }));
  // Hair wash (a pure fill AFTER the head outline contains it).
  paths.push(P("pe-hair-wash", `M 120 66 C 124 46, 138 38, 152 38 C 170 38, 182 50, 184 64 C 172 56, 150 52, 120 66 Z`, { fill: INK, fillOpacity: 0.22 }));
  // The shirt: a CLOSED garment outline, then the wash inside it (the W3
  // fill-after-outline law — the torso curves are open contours).
  paths.push(P("pe-shirt", poly([[118, 134], [182, 134], [196, 156], [188, 262], [112, 262], [104, 156]], true)));
  paths.push(P("pe-shirt-wash", rect(116, 140, 68, 116), { fill: ACCENT, fillOpacity: 0.18 }));
  // The collar detail rides the closed garment.
  paths.push(P("pe-collar", poly([[138, 112], [150, 122], [162, 112]])));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 360">${paths.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// 2. CIRCUIT — the electrical circuit diagram
// ---------------------------------------------------------------------------
function circuitSvg(): string {
  const paths: string[] = [];
  // The supply loop: three long straight wires with sharp corners.
  paths.push(P("ci-wire-top", poly([[40, 60], [260, 60]])));
  paths.push(P("ci-wire-right", poly([[260, 60], [260, 240]])));
  paths.push(P("ci-wire-bottom", poly([[260, 240], [40, 240]])));
  paths.push(P("ci-wire-left", poly([[40, 240], [40, 148]])));
  // The battery (two plates + terminals).
  paths.push(P("ci-bat-long", line(28, 132, 52, 132)));
  paths.push(P("ci-bat-short", line(36, 148, 44, 148)));
  paths.push(P("ci-bat-link", line(40, 132, 40, 148), { width: 2.5 }));
  // The resistor zigzag (HIGH curvature density — 8 corners in 56 units).
  paths.push(P("ci-resistor", poly([[88, 60], [96, 48], [108, 72], [120, 48], [132, 72], [144, 48], [156, 72], [164, 60]])));
  // The switch (lever + contact).
  paths.push(P("ci-switch-base", line(180, 60, 196, 60)));
  paths.push(P("ci-switch-lever", line(196, 60, 226, 44)));
  paths.push(P("ci-switch-contact", line(226, 60, 260, 60)));
  // The lamp (a closed circle = the highest-curvature stroke here).
  paths.push(P("ci-lamp", circle(260, 240, 24)));
  // The lamp cross (two short diagonals inside the lamp — NOT touching the circle).
  paths.push(P("ci-lamp-x1", line(251, 231, 269, 249), { width: 2.5 }));
  paths.push(P("ci-lamp-x2", line(269, 231, 251, 249), { width: 2.5 }));
  // Junction dots (TINY strokes — the sub-frame instant-detail class).
  paths.push(P("ci-junction-1", line(88, 59, 88, 61), { width: 4 }));
  paths.push(P("ci-junction-2", line(196, 59, 196, 61), { width: 4 }));
  paths.push(P("ci-junction-3", line(196, 61.5, 196, 62.5), { width: 4 }));
  // The capacitor (two plates off the bottom wire).
  paths.push(P("ci-cap-1", line(120, 228, 120, 252)));
  paths.push(P("ci-cap-2", line(132, 228, 132, 252)));
  paths.push(P("ci-cap-wire-l", line(96, 240, 120, 240)));
  paths.push(P("ci-cap-wire-r", line(132, 240, 156, 240)));
  // The ground (three shrinking horizontals — decreasing lengths).
  paths.push(P("ci-gnd-1", line(40, 240, 40, 270)));
  paths.push(P("ci-gnd-2", line(28, 270, 52, 270)));
  paths.push(P("ci-gnd-3", line(33, 277, 47, 277), { width: 2.5 }));
  paths.push(P("ci-gnd-4", line(37, 284, 43, 284), { width: 2.5 }));
  // The lamp's glow wash (a pure fill whose probe point sits INSIDE the
  // lamp outline — the W3 fill-after-outline law).
  paths.push(P("ci-glow-wash", circle(260, 240, 20), { fill: WARM, fillOpacity: 0.3 }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${paths.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// 3. SOLAR — the solar energy system
// ---------------------------------------------------------------------------
function solarSvg(): string {
  const paths: string[] = [];
  // The sun (closed circle + 8 radial rays — radial density).
  paths.push(P("so-sun", circle(60, 60, 26)));
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i;
    const x0 = 60 + Math.cos(a) * 32;
    const y0 = 60 + Math.sin(a) * 32;
    const x1 = 60 + Math.cos(a) * 44;
    const y1 = 60 + Math.sin(a) * 44;
    paths.push(P(`so-ray-${i}`, line(x0, y0, x1, y1), { width: 2.5 }));
  }
  // The sun's core wash (after the outline).
  paths.push(P("so-sun-wash", circle(60, 60, 18), { fill: WARM, fillOpacity: 0.35 }));
  // The house (a pentagon contour — mixed lengths).
  paths.push(P("so-house", poly([[150, 130], [220, 130], [236, 172], [236, 236], [134, 236], [134, 172]], true)));
  // The roof ridge detail.
  paths.push(P("so-roof-line", line(150, 130, 142, 172), { width: 2.5 }));
  paths.push(P("so-roof-line-2", line(220, 130, 228, 172), { width: 2.5 }));
  // The door.
  paths.push(P("so-door", rect(176, 190, 24, 46)));
  paths.push(P("so-door-knob", line(196, 214, 196, 215), { width: 3 }));
  // The solar panel array: a tilted grid (many parallel medium strokes —
  // density + low curvature + short connects).
  const px = 60, py = 168, pw = 120, ph = 62, tilt = 10;
  paths.push(P("so-panel-frame", poly([[px, py + tilt], [px + pw, py], [px + pw, py + ph], [px, py + ph + tilt]], true)));
  for (let i = 1; i < 4; i++) {
    // A proper parallel divider (interpolated between the frame's slanted edges).
    const x0 = px + (pw * i) / 4;
    const y0 = py + tilt - (tilt * i) / 4;
    const x1 = x0;
    const y1 = y0 + ph;
    paths.push(P(`so-panel-col-${i}`, line(x0, y0, x1, y1), { width: 2.5 }));
  }
  for (let j = 1; j < 3; j++) {
    // Horizontal dividers riding the tilt.
    const x0 = px;
    const y0 = py + tilt + (ph) * j;
    const x1 = px + pw;
    const y1 = py + ph * j;
    paths.push(P(`so-panel-rowh-${j}`, line(x0, y0, x1, y1), { width: 2.5 }));
  }
  // Panel cell washes (pure fills after the frame).
  paths.push(P("so-panel-wash", poly([[px + 2, py + tilt + 2], [px + pw - 2, py + 2], [px + pw - 2, py + ph - 2], [px + 2, py + ph + tilt - 2]], true), { fill: ACCENT, fillOpacity: 0.2 }));
  // The energy arrow: stem → head (the connector semantics).
  paths.push(P("so-arrow-stem", line(96, 106, 170, 106)));
  paths.push(P("so-arrow-head", poly([[170, 106], [158, 100], [158, 112]], true)));
  // The inverter box + link.
  paths.push(P("so-inverter", rect(252, 96, 34, 26)));
  paths.push(P("so-link-wire", line(236, 109, 252, 109), { width: 2.5 }));
  paths.push(P("so-inverter-wave", `M 258 112 C 262 104, 266 120, 270 112 C 274 104, 278 120, 282 112`, { width: 2.5 }));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 260">${paths.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// 4. PROCESS — the business-process illustration (with TEXT labels)
// ---------------------------------------------------------------------------
function processSvg(): string {
  const paths: string[] = [];
  // Start box → process box → decision diamond → process box → end box.
  paths.push(P("bp-start", roundedRect(20, 118, 56, 34, 10)));
  paths.push(P("bp-step-1", rect(108, 112, 64, 46)));
  paths.push(P("bp-decision", poly([[212, 96], [262, 135], [212, 174], [162, 135]], true)));
  paths.push(P("bp-step-2", rect(108, 208, 64, 46)));
  paths.push(P("bp-end", roundedRect(212, 216, 56, 34, 10)));
  // Connectors (stem → head).
  paths.push(P("bp-conn-1", line(76, 135, 104, 135)));
  paths.push(P("bp-conn-1h", poly([[108, 135], [99, 130], [99, 140]], true)));
  paths.push(P("bp-conn-2", line(172, 135, 200, 135)));
  paths.push(P("bp-conn-2h", poly([[204, 135], [196, 130], [196, 140]], true)));
  paths.push(P("bp-conn-3", line(212, 174, 212, 200), { width: 3 }));
  paths.push(P("bp-conn-3a", line(212, 200, 176, 200), { width: 3 }));
  paths.push(P("bp-conn-3b", line(176, 200, 176, 226), { width: 3 }));
  paths.push(P("bp-conn-3h", poly([[172, 231], [180, 231], [176, 222]], true)));
  paths.push(P("bp-conn-4", line(262, 135, 292, 135), { width: 3 }));
  paths.push(P("bp-conn-4a", line(292, 135, 292, 233), { width: 3 }));
  paths.push(P("bp-conn-4b", line(292, 233, 272, 233), { width: 3 }));
  paths.push(P("bp-conn-4h", poly([[268, 233], [277, 228], [277, 238]], true)));
  // The decision's YES/NO ticks (short instant-detail strokes).
  paths.push(P("bp-yes-tick", poly([[204, 132], [210, 139], [222, 124]], true).replace(" Z", ""), { width: 2.5 }));
  paths.push(P("bp-no-tick", line(216, 96, 228, 88), { width: 2.5 }));
  // The highlight wash (after the step outline).
  paths.push(P("bp-step1-wash", rect(112, 116, 56, 38), { fill: ACCENT, fillOpacity: 0.2 }));
  // Labels (write_text — the text law).
  const labels: string[] = [];
  labels.push(T("bp-label-start", 26, 140, 11, "Start"));
  labels.push(T("bp-label-step1", 116, 140, 11, "Intake"));
  labels.push(T("bp-label-decision", 186, 130, 11, "Valid?"));
  labels.push(T("bp-label-step2", 114, 236, 11, "Rework"));
  labels.push(T("bp-label-end", 218, 238, 11, "Ship"));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 270">${paths.join("")}${labels.join("")}</svg>`;
}

// ---------------------------------------------------------------------------
// The fixture registry
// ---------------------------------------------------------------------------

export interface Wb03bsFixture {
  asset: WhiteboardAsset;
  category: string;
  notes: string;
}

function makeAsset(id: string, svg: string, tags: string[], role?: string): WhiteboardAsset {
  // THE ENGINE'S ASSET CONVENTION: `svg` carries the INNER MARKUP (the house
  // fixture and every library asset ride it) — the compose embeds it inside
  // the placement's transform group in the ASSET'S OWN user space. A nested
  // <svg> root would default to width/height 100% and stretch the artwork
  // across the whole board (the compose-defect probe caught exactly that).
  const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const asset: WhiteboardAsset = { id, svg: inner, viewBox: { w: 0, h: 0 }, tags, ...(role ? { role } : {}) };
  // viewBox — parse from the svg string's own declaration.
  const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  asset.viewBox = { w: Number(m?.[1] ?? 300), h: Number(m?.[2] ?? 300) };
  // Fail fast: every fixture must pass the W3 upload validator (the same
  // gate the house fixture rides).
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  if (!report.ok) {
    const detail = report.findings.map((f) => `${f.check}: ${f.reason ?? ""} (${f.pathId ?? ""})`).join(" · ");
    throw new Error(`wb03bs fixture "${id}" failed the W3 upload validator: ${detail}`);
  }
  return asset;
}

let cached: Record<string, Wb03bsFixture> | null = null;

export function buildWb03bsFixtures(): Record<string, Wb03bsFixture> {
  if (cached) return cached;
  cached = {
    person: {
      asset: makeAsset("wb03bs-person", personSvg(), ["upload", "person", "character", "people", "team"]),
      category: "human character",
      notes: "long smooth contours (head/torso/arms) + short fine detail (fingers, face) + 2 wash fills",
    },
    circuit: {
      asset: makeAsset("wb03bs-circuit", circuitSvg(), ["upload", "circuit", "electric", "power", "electronics"]),
      category: "electrical circuit diagram",
      notes: "long straight wires + sharp corners + a high-curvature resistor zigzag + junction instant detail + a glow wash",
    },
    solar: {
      asset: makeAsset("wb03bs-solar", solarSvg(), ["upload", "solar", "panel", "energy", "sun"]),
      category: "solar energy system",
      notes: "radial ray density + a tilted panel grid + connector arrow + cell washes",
    },
    process: {
      asset: makeAsset("wb03bs-process", processSvg(), ["upload", "process", "workflow", "business", "steps"]),
      category: "business-process illustration",
      notes: "boxes + decision diamond + connectors + TEXT labels (write_text) + a highlight wash",
    },
  };
  return cached;
}
