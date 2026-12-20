// GFX-SPRINT-05 — the ARCHITECTURE asset family (Phase 4B).
//
// The hero house built from INDEPENDENTLY ADDRESSABLE components — front
// wall (with its gable), side wall, roof planes A/B, fascia + gutters,
// windows (frames + glass), door, foundation plinth, solar mounting rails,
// ground shadow — plus the simplified neighbor houses for the establishing
// shot. Everything rides the ONE oblique basis (geometry.OBLIQUE_BASIS:
// horizontal (1,0) · depth (0.45,−0.30) · vertical (0,−1)); roof, wall and
// panel perspectives never invent their own.
//
// Light comes from UPPER LEFT (the style bible): the depth-extruded right
// side wall and the right roof plane carry the shade tones; the front face
// and left roof plane carry the lit tones.
//
// Colors are style-bible token references — resolved at compile time.
// PURE — every builder is a pure function of its parameters.
// ---------------------------------------------------------------------------
import type { AssetDefinition } from "../contracts";
import { OBLIQUE_BASIS, type Vec2 } from "../geometry";
import { anchor, ellipse, group, path, polygon, roundRect } from "./vector";

const PROVENANCE = {
  author: "GFX-05 authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

export interface HouseParams {
  /** Front (gable-end) wall width. */
  wallW: number;
  /** Front wall height (plinth excluded). */
  wallH: number;
  /** Depth extent (along the oblique depth axis). */
  depth: number;
  /** Gable apex height above the wall top. */
  gableH: number;
  /** Plinth height (the foundation band above the ground line). */
  plinth: number;
  /** Roof overhang. */
  overhang?: number;
  /** True ⇒ include the solar mounting rails on roof plane A. */
  rails?: boolean;
}

/** One oblique-projected step along the depth axis by `d`. */
function depthStep(d: number): Vec2 {
  return [OBLIQUE_BASIS.depth[0] * d, OBLIQUE_BASIS.depth[1] * d];
}

/** The hero house. Origin: front-bottom-left corner of the plinth; the
 *  ground line is local y = 0. */
export function heroHouse(id: string, p: HouseParams): AssetDefinition {
  const O = p.overhang ?? 16;
  const dv = depthStep(p.depth);
  const wallTop = -p.plinth - p.wallH;
  const ridgeApexY = wallTop - p.gableH;
  const eaveY = wallTop + 4;

  const leftEaveF: Vec2 = [-O, eaveY];
  const ridgeF: Vec2 = [p.wallW / 2, ridgeApexY - 4];
  const rightEaveF: Vec2 = [p.wallW + O, eaveY];
  const leftEaveB: Vec2 = [leftEaveF[0] + dv[0], leftEaveF[1] + dv[1]];
  const ridgeB: Vec2 = [ridgeF[0] + dv[0], ridgeF[1] + dv[1]];
  const rightEaveB: Vec2 = [rightEaveF[0] + dv[0], rightEaveF[1] + dv[1]];

  const gable = polygon([
    [0, wallTop],
    [p.wallW, wallTop],
    ridgeF,
  ]);
  const frontWall = polygon([
    [0, wallTop],
    [p.wallW, wallTop],
    [p.wallW, -p.plinth],
    [0, -p.plinth],
  ]);
  const plinth = roundRect(-6, -p.plinth, p.wallW + 12 + dv[0], p.plinth, 3);
  const sideWall = polygon([
    [p.wallW, -p.plinth],
    [p.wallW + dv[0], -p.plinth + dv[1]],
    [p.wallW + dv[0], wallTop + dv[1]],
    [p.wallW, wallTop],
  ]);
  const roofA = polygon([leftEaveF, ridgeF, ridgeB, leftEaveB]);
  const roofB = polygon([ridgeF, rightEaveF, rightEaveB, ridgeB]);
  const fasciaA = polygon([
    leftEaveF,
    [leftEaveF[0], leftEaveF[1] + 7],
    [leftEaveB[0], leftEaveB[1] + 7],
    leftEaveB,
  ]);
  const fasciaB = polygon([
    rightEaveF,
    [rightEaveF[0], rightEaveF[1] + 7],
    [rightEaveB[0], rightEaveB[1] + 7],
    rightEaveB,
  ]);

  // Windows: two on the front wall (frame + glass + mullions), one on the
  // shade side wall (a parallelogram window). Each window is its own group.
  const win = (x: number, y: number, ww: number, wh: number, wid: string): readonly import("../contracts").VectorNode[] => [
    path(`${id}/${wid}/frame`, roundRect(x, y, ww, wh, 3), { fill: "@building:dark:0.32", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/${wid}/glass`, roundRect(x + 5, y + 5, ww - 10, wh - 10, 2), { fill: "@sky:light:0.5" }),
    path(`${id}/${wid}/mullion-h`, polygon([
      [x + 5, y + wh / 2], [x + ww - 5, y + wh / 2],
      [x + ww - 5, y + wh / 2 + 3], [x + 5, y + wh / 2 + 3],
    ]), { fill: "@building:dark:0.32" }),
    path(`${id}/${wid}/mullion-v`, polygon([
      [x + ww / 2, y + 5], [x + ww / 2 + 3, y + 5],
      [x + ww / 2 + 3, y + wh - 5], [x + ww / 2, y + wh - 5],
    ]), { fill: "@building:dark:0.32" }),
  ];

  // The solar mounting rails: two thin quads on roof plane A, parallel to
  // the eave (the modules' bilinear plane rides the same corners).
  const railAt = (t: number): readonly import("../contracts").PathCommand[] => {
    const y = eaveY + (ridgeApexY - eaveY) * t;
    const xL = leftEaveF[0] + (ridgeF[0] - leftEaveF[0]) * t;
    const xR = xL + (p.wallW / 2 - leftEaveF[0]) * 0.92;
    return [
      { cmd: "M", coords: [xL, y] },
      { cmd: "L", coords: [xR, y - (xR - xL) * ((eaveY - ridgeApexY) / (ridgeF[0] - leftEaveF[0]))] },
      { cmd: "L", coords: [xR + dv[0], y - (xR - xL) * ((eaveY - ridgeApexY) / (ridgeF[0] - leftEaveF[0])) + dv[1]] },
      { cmd: "L", coords: [xL + dv[0], y + dv[1]] },
      { cmd: "Z", coords: [] },
    ];
  };

  const children: import("../contracts").VectorNode[] = [
    path(`${id}/shadow`, ellipse(p.wallW / 2 + dv[0] / 2, 6, p.wallW * 0.62, 26), { fill: "@outline", opacity: 0.16 }),
    path(`${id}/plinth`, plinth, { fill: "@building:dark:0.18", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/front-wall`, frontWall, { fill: "@building", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/gable`, gable, { fill: "@building", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/side-wall`, sideWall, { fill: "@building:dark:0.14", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/roof-a`, roofA, { fill: "@outline:light:0.24", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/roof-b`, roofB, { fill: "@outline:light:0.1", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/fascia-a`, fasciaA, { fill: "@outline" }),
    path(`${id}/fascia-b`, fasciaB, { fill: "@outline" }),
    group(`${id}/door`, [
      path(`${id}/door/leaf`, roundRect(p.wallW * 0.14, -p.plinth - p.wallH * 0.52, p.wallW * 0.16, p.wallH * 0.52, 3), { fill: "@chargeAccent:dark:0.3", stroke: "@outline", strokeWidth: 3 }),
      path(`${id}/door/knob`, circleAt(p.wallW * 0.14 + p.wallW * 0.13, -p.plinth - p.wallH * 0.26, 4), { fill: "@sunlight" }),
    ], ["door"]),
    ...win(p.wallW * 0.38, -p.plinth - p.wallH * 0.62, p.wallW * 0.2, p.wallH * 0.34, "window-front-1"),
    ...win(p.wallW * 0.64, -p.plinth - p.wallH * 0.62, p.wallW * 0.2, p.wallH * 0.34, "window-front-2"),
    ...sideWindow(id, p, wallTop, dv),
    ...(p.rails === true
      ? [path(`${id}/rails`, [...railAt(0.42), ...railAt(0.78)], { fill: "@outline:light:0.5" })]
      : []),
  ];

  return {
    id,
    version: 1,
    viewBox: {
      x: leftEaveF[0] - 14,
      y: ridgeApexY - 18,
      width: p.wallW + O * 2 + dv[0] + 28,
      height: -ridgeApexY + p.plinth + 40,
    },
    semanticTags: ["architecture", "house", "hero"],
    root: group(`${id}/house`, children, ["architecture"]),
    anchors: [
      anchor("roof-a-A", leftEaveF),
      anchor("roof-a-B", ridgeF),
      anchor("roof-a-C", ridgeB),
      anchor("roof-a-D", leftEaveB),
      anchor("front-wall-center", [p.wallW / 2, -p.plinth - p.wallH / 2]),
      anchor("door-center", [p.wallW * 0.22, -p.plinth - p.wallH * 0.26]),
      anchor("ground-center", [p.wallW / 2 + dv[0] / 2, 0]),
      anchor("meter", [p.wallW + 6, -p.plinth - 26], [1, 0]),
    ],
    provenance: PROVENANCE,
  };
}

/** The side (shade) window — a depth-extruded parallelogram. */
function sideWindow(
  id: string,
  p: HouseParams,
  wallTop: number,
  dv: Vec2,
): import("../contracts").VectorNode[] {
  const x0 = p.wallW + 18;
  const y0 = wallTop + p.wallH * 0.3;
  const ww = 74;
  const wh = p.wallH * 0.3;
  return [
    path(`${id}/window-side/frame`, polygon([
      [x0, y0], [x0 + dv[0] + ww, y0 + dv[1]],
      [x0 + dv[0] + ww, y0 + dv[1] + wh], [x0, y0 + wh],
    ]), { fill: "@building:dark:0.32", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/window-side/glass`, polygon([
      [x0 + 6, y0 + 6], [x0 + dv[0] + ww - 6, y0 + dv[1] + 6],
      [x0 + dv[0] + ww - 6, y0 + dv[1] + wh - 6], [x0 + 6, y0 + wh - 6],
    ]), { fill: "@sky:dark:0.24" }),
  ];
}

function circleAt(cx: number, cy: number, r: number): import("../contracts").PathCommand[] {
  const k = r * 0.5522847498307936;
  return [
    { cmd: "M", coords: [cx, cy - r] },
    { cmd: "C", coords: [cx + k, cy - r, cx + r, cy - k, cx + r, cy] },
    { cmd: "C", coords: [cx + r, cy + k, cx + k, cy + r, cx, cy + r] },
    { cmd: "C", coords: [cx - k, cy + r, cx - r, cy + k, cx - r, cy] },
    { cmd: "C", coords: [cx - r, cy - k, cx - k, cy - r, cx, cy - r] },
    { cmd: "Z", coords: [] },
  ];
}

/** A simplified neighbor house (the establishing context band) — smaller,
 *  lighter tones, no rails, one window. */
export function neighborHouse(id: string, p: HouseParams): AssetDefinition {
  const O = p.overhang ?? 12;
  const dv = depthStep(p.depth);
  const wallTop = -p.plinth - p.wallH;
  const ridgeApexY = wallTop - p.gableH;
  const eaveY = wallTop + 3;
  const ridgeF: Vec2 = [p.wallW / 2, ridgeApexY - 3];
  const ridgeB: Vec2 = [ridgeF[0] + dv[0], ridgeF[1] + dv[1]];
  const leftEaveB: Vec2 = [-O + dv[0], eaveY + dv[1]];
  const rightEaveB: Vec2 = [p.wallW + O + dv[0], eaveY + dv[1]];
  return {
    id,
    version: 1,
    viewBox: {
      x: -O - 10,
      y: ridgeApexY - 12,
      width: p.wallW + O * 2 + dv[0] + 20,
      height: -ridgeApexY + p.plinth + 24,
    },
    semanticTags: ["architecture", "house", "neighbor"],
    root: group(`${id}/house`, [
      path(`${id}/body`, polygon([
        [0, -p.plinth], [p.wallW, -p.plinth], [p.wallW, wallTop],
        ridgeF, [0, wallTop],
      ]), { fill: "@building:light:0.3", stroke: "@outline:light:0.45", strokeWidth: 3 }),
      path(`${id}/roof`, polygon([
        [-O, eaveY], ridgeF, ridgeB, leftEaveB,
      ]), { fill: "@outline:light:0.4" }),
      path(`${id}/roof-right`, polygon([
        ridgeF, [p.wallW + O, eaveY], rightEaveB, ridgeB,
      ]), { fill: "@outline:light:0.3" }),
      path(`${id}/window`, roundRect(p.wallW * 0.3, wallTop + p.wallH * 0.3, p.wallW * 0.24, p.wallH * 0.3, 2), { fill: "@sky:light:0.5" }),
    ], ["architecture"]),
    anchors: [anchor("ground-center", [p.wallW / 2 + dv[0] / 2, 0])],
    provenance: PROVENANCE,
  };
}
