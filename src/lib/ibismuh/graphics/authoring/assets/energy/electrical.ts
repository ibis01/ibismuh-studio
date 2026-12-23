// GFX-SPRINT-05 — the ELECTRICAL SYSTEM asset family (Phase 4E).
//
// DC cable paths · the inverter enclosure (a REAL oblique-projected box
// with input/output terminals and indicators — never a floating rectangle)
// · the DC indicator (a straight-line symbol) · the AC waveform indicator
// (a sine path) · the household distribution panel · the lamp, the fan and
// other household appliances as independently animatable loads.
//
// Components connect through ACTUAL semantic attachment points: cables are
// built FROM terminal anchor coordinates, so an attachment can never drift
// from the geometry it claims to join.
//
// PURE — every builder is a pure function of its parameters.
// ---------------------------------------------------------------------------
import type { AssetDefinition, PathCommand } from "../../contracts";
import type { Vec2 } from "../../geometry";
import { anchor, circle, ellipse, group, path, polygon, roundRect } from "../vector";

const PROVENANCE = {
  author: "GFX-05 authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

/** A smooth cable through waypoints (quadratic joins at the midpoints —
 *  the polyline-smoothing the wire story rides). */
export function cableThrough(points: readonly Vec2[]): PathCommand[] {
  if (points.length < 2) return [];
  const cmds: PathCommand[] = [{ cmd: "M", coords: [points[0][0], points[0][1]] }];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    cmds.push({ cmd: "Q", coords: [a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2] });
  }
  const last = points[points.length - 1];
  cmds.push({ cmd: "L", coords: [last[0], last[1]] });
  return cmds;
}

/** A DC cable segment between two semantic points (the sweep the energy
 *  indicator later rides). */
export function dcCable(id: string, from: Vec2, to: Vec2, waypoints: readonly Vec2[] = []): AssetDefinition {
  const pts = [from, ...waypoints, to];
  const stroke = cableThrough(pts);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    id,
    version: 1,
    viewBox: {
      x: Math.min(...xs) - 16,
      y: Math.min(...ys) - 16,
      width: Math.max(...xs) - Math.min(...xs) + 32,
      height: Math.max(...ys) - Math.min(...ys) + 32,
    },
    semanticTags: ["energy", "cable", "dc"],
    root: group(`${id}/cable`, [
      path(`${id}/casing`, stroke, { stroke: "@outline:light:0.3", strokeWidth: 18 }),
      path(`${id}/wire`, stroke, { stroke: "@outline", strokeWidth: 8 }),
    ], ["cable"]),
    anchors: [anchor("from", from), anchor("to", to)],
    provenance: PROVENANCE,
  };
}

export interface InverterParams {
  w: number;
  h: number;
  /** Enclosure depth along the oblique depth axis. */
  depth: number;
}

/** The inverter enclosure — a REAL oblique box (GFX-05B): front body ·
 *  depth-extruded side with HEAT-SINK FINS · top · mounting bracket tabs ·
 *  an indicator window holding the DC line and the AC sine symbols ·
 *  input/output terminal blocks with screw terminals · a status LED · a
 *  brand plate · a vent grid. Origin: front-bottom-left. */
export function inverter(id: string, p: InverterParams): AssetDefinition {
  const { w, h, depth } = p;
  const dx = 0.45 * depth;
  const dy = -0.3 * depth;
  const front = polygon([
    [0, 0], [w, 0], [w, -h], [0, -h],
  ]);
  const side = polygon([
    [w, 0], [w + dx, dy], [w + dx, dy - h], [w, -h],
  ]);
  const top = polygon([
    [0, -h], [w, -h], [w + dx, dy - h], [dx, dy - h],
  ]);
  // heat-sink fins: vertical strips on the side face
  const fins: PathCommand[] = [];
  for (let i = 0; i < 5; i++) {
    const t = (i + 1) / 6;
    const bx = w + dx * t;
    const by = dy * t;
    fins.push(
      { cmd: "M", coords: [bx, by - h * 0.12] },
      { cmd: "L", coords: [bx, by - h * 0.88] },
    );
  }
  // mounting bracket tabs (top and bottom of the front face)
  const brackets: PathCommand[] = [
    ...polygon([[w * 0.12, 0], [w * 0.12 + 26, 0], [w * 0.12 + 26, 9], [w * 0.12, 9]]),
    ...polygon([[w * 0.12, -h], [w * 0.12 + 26, -h], [w * 0.12 + 26, -h - 9], [w * 0.12, -h - 9]]),
  ];
  // DC in (left side) and AC out (right side) terminal blocks + screws
  const dcTerminal = roundRect(-16, -h * 0.66, 20, 34, 3);
  const acTerminal = roundRect(w - 4, -h * 0.66, 20, 34, 3);
  const screws: PathCommand[] = [
    ...circle(-6, -h * 0.66 + 8, 3.2),
    ...circle(-6, -h * 0.66 + 26, 3.2),
    ...circle(w + 6, -h * 0.66 + 8, 3.2),
    ...circle(w + 6, -h * 0.66 + 26, 3.2),
  ];
  // the indicator window: a recessed panel holding BOTH conversion symbols
  const winX = w * 0.1;
  const winY = -h * 0.72;
  const winW = w * 0.62;
  const winH = h * 0.3;
  const dcSym: PathCommand[] = [
    { cmd: "M", coords: [winX + winW * 0.12, winY + winH * 0.32] },
    { cmd: "L", coords: [winX + winW * 0.44, winY + winH * 0.32] },
  ];
  const acSym: PathCommand[] = [
    { cmd: "M", coords: [winX + winW * 0.52, winY + winH * 0.38] },
    { cmd: "Q", coords: [winX + winW * 0.58, winY + winH * 0.16, winX + winW * 0.64, winY + winH * 0.38] },
    { cmd: "Q", coords: [winX + winW * 0.7, winY + winH * 0.6, winX + winW * 0.76, winY + winH * 0.38] },
    { cmd: "Q", coords: [winX + winW * 0.82, winY + winH * 0.16, winX + winW * 0.88, winY + winH * 0.38] },
  ];
  const vents: PathCommand[] = [];
  for (let i = 0; i < 3; i++) {
    const y = -h * 0.16 - i * 11;
    vents.push({ cmd: "M", coords: [w * 0.14, y] }, { cmd: "L", coords: [w * 0.62, y] });
  }
  return {
    id,
    version: 1,
    viewBox: { x: -20, y: dy - h - 14, width: w + dx + 44, height: h - dy + 28 },
    semanticTags: ["energy", "inverter", "conversion"],
    root: group(`${id}/inverter`, [
      path(`${id}/side`, side, { fill: "@outline:light:0.3", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/fins`, fins, { stroke: "@outline:light:0.24", strokeWidth: 5 }),
      path(`${id}/top`, top, { fill: "@outline:light:0.42", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/body`, front, { fill: "@building:light:0.12", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/brackets`, brackets, { fill: "@outline:light:0.36" }),
      path(`${id}/indicator-window`, roundRect(winX, winY, winW, winH, 5), { fill: "@building:dark:0.14", stroke: "@outline:light:0.4", strokeWidth: 2.5 }),
      path(`${id}/dc-symbol`, dcSym, { stroke: "@solarSurface:dark:0.1", strokeWidth: 6 }),
      path(`${id}/ac-symbol`, acSym, { stroke: "@chargeAccent:dark:0.1", strokeWidth: 6 }),
      path(`${id}/vents`, vents, { stroke: "@outline:light:0.35", strokeWidth: 5 }),
      path(`${id}/plate`, roundRect(w * 0.66, -h * 0.16, w * 0.24, 16, 3), { fill: "@outline:light:0.44" }),
      path(`${id}/terminal-dc`, dcTerminal, { fill: "@solarSurface", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/terminal-ac`, acTerminal, { fill: "@chargeAccent", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/terminal-screws`, screws, { fill: "@outline:light:0.5" }),
      path(`${id}/status-light`, circle(w * 0.88, -h * 0.84, 7), { fill: "@vegetation" }),
      path(`${id}/status-glow`, circle(w * 0.88, -h * 0.84, 12), { fill: "@vegetation:light:0.3", opacity: 0.45 }),
    ], ["inverter"]),
    anchors: [
      anchor("dc-in", [-6, -h * 0.66 + 17], [-1, 0]),
      anchor("ac-out", [w + 16, -h * 0.66 + 17], [1, 0]),
      anchor("body-center", [w / 2, -h / 2]),
      anchor("indicator-center", [winX + winW / 2, winY + winH / 2]),
      anchor("ground", [w / 2, 4]),
    ],
    provenance: PROVENANCE,
  };
}

/** The conversion-wave DEMO display — a framed board holding the DC input
 *  (a straight segment, left half) and the AC output (a sine, right half)
 *  with anchors for the choreography's moving highlight dot. The animated
 *  conversion story rides these paths — AC is represented by the waveform's
 *  ALTERNATING shape, never by particles reversing direction mid-wire. */
export function conversionWave(id: string, w = 520, h = 190): AssetDefinition {
  const midY = -h * 0.52;
  const dcY = midY;
  const dc: PathCommand[] = [
    { cmd: "M", coords: [w * 0.08, dcY] },
    { cmd: "L", coords: [w * 0.46, dcY] },
  ];
  // one-and-a-half periods of a clean sine, quadratic-approximated
  const amp = h * 0.24;
  const seg = (w * 0.9 - w * 0.54) / 3;
  const ac: PathCommand[] = [
    { cmd: "M", coords: [w * 0.54, dcY] },
    { cmd: "Q", coords: [w * 0.54 + seg * 0.5, dcY - amp * 2, w * 0.54 + seg, dcY] },
    { cmd: "Q", coords: [w * 0.54 + seg * 1.5, dcY + amp * 2, w * 0.54 + seg * 2, dcY] },
    { cmd: "Q", coords: [w * 0.54 + seg * 2.5, dcY - amp * 2, w * 0.54 + seg * 3, dcY] },
  ];
  // the conversion boundary: the inverter block glyph between the halves
  const blockX = w * 0.48;
  const blockY = dcY;
  return {
    id,
    version: 1,
    viewBox: { x: -14, y: -h + 12, width: w + 28, height: h + 20 },
    semanticTags: ["energy", "waveform", "conversion"],
    root: group(`${id}/wave`, [
      path(`${id}/board`, roundRect(0, -h, w, h, 14), { fill: "@building:light:0.2", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/dc-rail`, dc, { stroke: "@solarSurface", strokeWidth: 9 }),
      path(`${id}/ac-rail`, ac, { stroke: "@chargeAccent", strokeWidth: 9 }),
      path(`${id}/block`, roundRect(blockX - 22, blockY - 34, 44, 68, 8), { fill: "@building:dark:0.1", stroke: "@outline", strokeWidth: 3.5 }),
      path(`${id}/block-dc-in`, [
        { cmd: "M", coords: [blockX - 22, dcY] },
        { cmd: "L", coords: [blockX - 10, dcY] },
      ], { stroke: "@solarSurface", strokeWidth: 6 }),
      path(`${id}/block-ac-out`, [
        { cmd: "M", coords: [blockX + 10, dcY] },
        { cmd: "L", coords: [blockX + 22, dcY] },
      ], { stroke: "@chargeAccent", strokeWidth: 6 }),
      path(`${id}/divider`, [
        { cmd: "M", coords: [w * 0.5, -h + 16] },
        { cmd: "L", coords: [w * 0.5, -16] },
      ], { stroke: "@outline:light:0.4", strokeWidth: 3 }),
    ], ["waveform"]),
    anchors: [
      anchor("dc-start", [w * 0.08, dcY]),
      anchor("dc-end", [w * 0.46, dcY]),
      anchor("ac-start", [w * 0.54, dcY]),
      anchor("ac-end", [w * 0.9, dcY]),
      anchor("board-center", [w / 2, -h / 2]),
    ],
    provenance: PROVENANCE,
  };
}

/** The household distribution panel — a wall box with breaker rows; the
 *  bus the AC branch cables attach to. */
export function distributionPanel(id: string, w = 120, h = 170): AssetDefinition {
  const breakers: PathCommand[] = [];
  const toggles: PathCommand[] = [];
  for (let i = 0; i < 5; i++) {
    const y = -h + 22 + i * 26;
    breakers.push(
      { cmd: "M", coords: [16, y] },
      { cmd: "L", coords: [w * 0.62, y] },
      { cmd: "M", coords: [16, y + 12] },
      { cmd: "L", coords: [w * 0.62, y + 12] },
    );
    toggles.push(...roundRect(w * 0.66, y - 4, 16, 20, 3));
  }
  return {
    id,
    version: 1,
    viewBox: { x: -8, y: -h - 8, width: w + 16, height: h + 16 },
    semanticTags: ["energy", "distribution", "household"],
    root: group(`${id}/panel`, [
      path(`${id}/box`, roundRect(0, -h, w, h, 8), { fill: "@building:light:0.12", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/breakers`, breakers, { stroke: "@outline:light:0.3", strokeWidth: 7 }),
      path(`${id}/toggles`, toggles, { fill: "@outline:light:0.42", stroke: "@outline", strokeWidth: 2 }),
      path(`${id}/main-switch`, roundRect(16, -h + 8, w * 0.5, 14, 4), { fill: "@chargeAccent:dark:0.24", stroke: "@outline", strokeWidth: 2.5 }),
      path(`${id}/bus`, roundRect(w * 0.7, -h + 16, 14, h - 32, 4), { fill: "@chargeAccent:dark:0.2" }),
    ], ["panel"]),
    anchors: [
      anchor("bus-in", [w * 0.77, -h / 2], [-1, 0]),
      anchor("mount", [w / 2, 0]),
    ],
    provenance: PROVENANCE,
  };
}

/** The ceiling lamp — a shaded pendant; the "powered" state is a separate
 *  glow node the choreography fades in. */
export function lamp(id: string, scale = 1): AssetDefinition {
  const s = scale;
  return {
    id,
    version: 1,
    viewBox: { x: -70 * s, y: -130 * s, width: 140 * s, height: 170 * s },
    semanticTags: ["household", "appliance", "lamp"],
    root: group(`${id}/lamp`, [
      path(`${id}/canopy`, roundRect(-14 * s, -136 * s, 28 * s, 12 * s, 4), { fill: "@outline:light:0.42", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/cord`, [
        { cmd: "M", coords: [0, -130 * s] },
        { cmd: "L", coords: [0, -46 * s] },
      ], { stroke: "@outline", strokeWidth: 5 }),
      path(`${id}/shade`, polygon([
        [-44 * s, -46 * s], [44 * s, -46 * s], [26 * s, -6 * s], [-26 * s, -6 * s],
      ]), { fill: "@chargeAccent:dark:0.18", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/bulb`, ellipse(0, -2 * s, 20 * s, 14 * s), { fill: "@sunlight" }),
      path(`${id}/glow`, ellipse(0, 8 * s, 44 * s, 16 * s), { fill: "@sunlight:light:0.5", opacity: 0.55 }),
    ], ["appliance"]),
    anchors: [anchor("cord-top", [0, -130 * s]), anchor("bulb", [0, -2 * s])],
    provenance: PROVENANCE,
  };
}

/** The desk fan — guard circle, hub, three blades (the spin is a tween on
 *  the blades group). */
export function fan(id: string, scale = 1): AssetDefinition {
  const s = scale;
  const r = 54 * s;
  const blade = (angleDeg: number): PathCommand[] => {
    const rad = (angleDeg * Math.PI) / 180;
    const tipX = Math.cos(rad) * r * 0.82;
    const tipY = Math.sin(rad) * r * 0.82;
    const perpX = Math.cos(rad + Math.PI / 2) * r * 0.22;
    const perpY = Math.sin(rad + Math.PI / 2) * r * 0.22;
    return polygon([
      [perpX * 0.4, perpY * 0.4],
      [tipX + perpX, tipY + perpY],
      [tipX - perpX, tipY - perpY],
      [-perpX * 0.4, -perpY * 0.4],
    ]);
  };
  return {
    id,
    version: 1,
    viewBox: { x: -r - 10 * s, y: -r - 76 * s, width: 2 * r + 20 * s, height: r + 120 * s },
    semanticTags: ["household", "appliance", "fan"],
    root: group(`${id}/fan`, [
      path(`${id}/stand`, [
        { cmd: "M", coords: [0, 0] },
        { cmd: "L", coords: [0, -r - 18 * s] },
        { cmd: "L", coords: [0, -r] },
      ], { stroke: "@outline", strokeWidth: 9 * s }),
      path(`${id}/base`, ellipse(0, 0, 34 * s, 12 * s), { fill: "@outline:light:0.3", stroke: "@outline", strokeWidth: 4 }),
      group(`${id}/blades`, [
        path(`${id}/blade-a`, blade(0), { fill: "@solarSurface:light:0.3" }),
        path(`${id}/blade-b`, blade(120), { fill: "@solarSurface:light:0.45" }),
        path(`${id}/blade-c`, blade(240), { fill: "@solarSurface:light:0.45" }),
      ], ["spin-target"]),
      path(`${id}/hub`, circle(0, -r - 18 * s, 10 * s), { fill: "@outline" }),
      path(`${id}/guard`, circle(0, -r - 18 * s, r), { stroke: "@outline", strokeWidth: 5 }),
      path(`${id}/guard-cross`, [
        { cmd: "M", coords: [-r, -r - 18 * s] },
        { cmd: "L", coords: [r, -r - 18 * s] },
        { cmd: "M", coords: [0, -2 * r - 18 * s] },
        { cmd: "L", coords: [0, -18 * s] },
      ], { stroke: "@outline:light:0.45", strokeWidth: 3 }),
    ], ["appliance"]),
    anchors: [anchor("hub", [0, -r - 18 * s]), anchor("base", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** A generic household appliance glyph (TV / washing machine / oven) — a
 *  rounded box with a door/window and a small status light; `label` seeds
 *  the semantic tag. */
export function appliance(id: string, w: number, h: number, label: string): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -8, y: -h - 8, width: w + 16, height: h + 16 },
    semanticTags: ["household", "appliance", label],
    root: group(`${id}/appliance`, [
      path(`${id}/body`, roundRect(0, -h, w, h, 10), { fill: "@building:light:0.12", stroke: "@outline", strokeWidth: 4 }),
      path(`${id}/door`, roundRect(w * 0.12, -h + h * 0.18, w * 0.76, h * 0.46, 8), { fill: "@sky:dark:0.3", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/controls`, roundRect(w * 0.12, -h * 0.28, w * 0.76, h * 0.14, 4), { fill: "@outline:light:0.42" }),
      path(`${id}/power-light`, circle(w * 0.82, -h * 0.08, 5), { fill: "@vegetation" }),
    ], ["appliance"]),
    anchors: [anchor("plug", [w / 2, 0], [0, 1]), anchor("center", [w / 2, -h / 2])],
    provenance: PROVENANCE,
  };
}

/** The DC energy-flow indicator: a sunlit pellet the choreography follows
 *  along a cable (the "energy-flow rides linear easing" law). */
export function energyPellet(id: string, r = 11): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -r - 6, y: -r - 6, width: 2 * r + 12, height: 2 * r + 12 },
    semanticTags: ["energy", "indicator"],
    root: group(`${id}/pellet`, [
      path(`${id}/halo`, circle(0, 0, r + 5), { fill: "@sunlight:light:0.5", opacity: 0.4 }),
      path(`${id}/core`, circle(0, 0, r), { fill: "@sunlight", stroke: "@outline", strokeWidth: 3 }),
    ], ["indicator"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** The photon marker (energy INPUT — never rides a wire; it travels
 *  sky → module / sky → cell only). */
export function photonMarker(id: string, scale = 1): AssetDefinition {
  const s = scale;
  return {
    id,
    version: 1,
    viewBox: { x: -80 * s, y: -26 * s, width: 96 * s, height: 52 * s },
    semanticTags: ["energy", "photon"],
    root: group(`${id}/photon`, [
      path(`${id}/tail`, polygon([
        [-74 * s, 0],
        [-30 * s, -16 * s], [-30 * s, -6 * s], [-12 * s, 0],
        [-30 * s, 6 * s], [-30 * s, 16 * s],
      ]), { fill: "@sunlight" }),
      path(`${id}/head`, circle(0, 0, 9 * s), { fill: "@sunlight" }),
    ], ["indicator"]),
    anchors: [anchor("tip", [0, 0], [1, 0]), anchor("tail", [-74 * s, 0], [-1, 0])],
    provenance: PROVENANCE,
  };
}

export type { Vec2 };
