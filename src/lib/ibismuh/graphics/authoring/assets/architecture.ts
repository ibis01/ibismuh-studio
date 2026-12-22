// GFX-05B — the ARCHITECTURE asset family (M2 redesign).
//
// The hero house rebuilt with REAL architectural construction — every
// object still sharing the ONE oblique basis (geometry.OBLIQUE_BASIS:
// horizontal (1,0) · depth (0.45,−0.30) · vertical (0,−1)):
//   • roof with thickness — the fascia slab band, a ridge cap, a right-edge
//     verge board, and the far slope;
//   • wall-plane differentiation — lit front, shaded depth-extruded side;
//   • recessed windows — frame, glass, sill (front pair) and a
//     parallelogram window on the shade side;
//   • door with trim, handle hardware and a step;
//   • foundation — plinth with a darker footing band (one merged style);
//   • a chimney with its cap (silhouette interest);
//   • consistent lighting direction: light UPPER LEFT ⇒ shade tones on the
//     right/extruded faces, lit tones on the front/left.
//
// The horizontal-ridge roof law is PRESERVED (the front slope is a wide
// parallelogram so the photovoltaic array reads at establishing distance).
// The style system is UNIFIED (the GFX-05B merger law): shared stroke
// widths and fills let the compiler pack the house into ≤14 elements, so
// the establishing shots carry the full detail cast inside the 32-element
// scene wall.
//
// Colors are style-bible token references — resolved at compile time.
// PURE — every builder is a pure function of its parameters.
// ---------------------------------------------------------------------------
import type { AssetDefinition, PathCommand, VectorNode } from "../contracts";
import { OBLIQUE_BASIS, type Vec2 } from "../geometry";
import { anchor, ellipse, group, path, polygon, roundRect } from "./vector";

const PROVENANCE = {
  author: "GFX-05B authoring compiler — original vector art",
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
  const eaveY = wallTop + 4;
  // THE HORIZONTAL-RIDGE ROOF (the solar-visibility law): the ridge runs
  // LEFT-RIGHT at mid-depth, so the FRONT slope is a WIDE parallelogram.
  const dvR = depthStep(p.depth * 0.55);
  const eaveFL: Vec2 = [-O, eaveY];
  const eaveFR: Vec2 = [p.wallW + O, eaveY];
  const ridgeRL: Vec2 = [dvR[0], eaveY + dvR[1] - p.gableH];
  const ridgeRR: Vec2 = [p.wallW + O + dvR[0], eaveY + dvR[1] - p.gableH];
  const dvB = depthStep(p.depth * 0.45);

  const frontWall = polygon([
    [0, wallTop],
    [p.wallW, wallTop],
    [p.wallW, -p.plinth],
    [0, -p.plinth],
  ]);
  const sideWall = polygon([
    [p.wallW, -p.plinth],
    [p.wallW + dv[0], -p.plinth + dv[1]],
    [p.wallW + dv[0], wallTop + dv[1]],
    [p.wallW, wallTop],
  ]);
  // roof-a: the FRONT slope (A = eave-left, B = eave-right, C = ridge-right,
  // D = ridge-left; u runs the width, v runs the slope) — the solar plane.
  const roofA = polygon([eaveFL, eaveFR, ridgeRR, ridgeRL]);
  // roof-b: the far slope peeking beyond the ridge.
  const roofB = polygon([
    ridgeRL, ridgeRR,
    [ridgeRR[0] + dvB[0], ridgeRR[1] + dvB[1]],
    [ridgeRL[0] + dvB[0], ridgeRL[1] + dvB[1]],
  ]);
  // fascia: the roof SLAB EDGE — a 10px band below the eave line (thickness)
  const fasciaA = polygon([
    eaveFL,
    [eaveFL[0], eaveFL[1] + 10],
    [eaveFR[0], eaveFR[1] + 10],
    eaveFR,
  ]);
  // verge board along the right slope edge (eaveFR → ridgeRR), depth-extruded
  const verge: Vec2[] = [
    eaveFR,
    [eaveFR[0] + 9, eaveFR[1] + 7],
    [ridgeRR[0] + 9, ridgeRR[1] + 7],
    ridgeRR,
  ];
  const fasciaB = polygon([
    ridgeRL,
    [ridgeRL[0], ridgeRL[1] + 8],
    [ridgeRR[0], ridgeRR[1] + 8],
    ridgeRR,
  ]);
  // ridge cap: a stroked cap line riding the ridge
  const ridgeCap: PathCommand[] = [
    { cmd: "M", coords: [ridgeRL[0], ridgeRL[1] - 2] },
    { cmd: "L", coords: [ridgeRR[0], ridgeRR[1] - 2] },
  ];
  // chimney on the left part of roof-a, oblique-extruded
  const chX = p.wallW * 0.16;
  const chTop = ridgeRL[1] + (eaveY - ridgeRL[1]) * 0.32;
  const chBody = polygon([
    [chX, chTop + dvR[1] * 0.18],
    [chX + 44, chTop + dvR[1] * 0.18 + 8],
    [chX + 44, chTop + dvR[1] * 0.18 + 8 + 46],
    [chX, chTop + dvR[1] * 0.18 + 46 + 2],
  ]);
  const chCap = polygon([
    [chX - 5, chTop + dvR[1] * 0.18 - 8],
    [chX + 49, chTop + dvR[1] * 0.18],
    [chX + 49, chTop + dvR[1] * 0.18 + 10],
    [chX - 5, chTop + dvR[1] * 0.18 + 2],
  ]);

  // window frame pairs: frame / glass merged per layer across both front
  // windows (element budget: 2 paths for 2 windows + the shade side window)
  const winY = -p.plinth - p.wallH * 0.62;
  const winH = p.wallH * 0.34;
  const w1x = p.wallW * 0.38;
  const w2x = p.wallW * 0.64;
  const winW = p.wallW * 0.2;
  const winFrame = polygon([[w1x, winY], [w1x + winW, winY], [w1x + winW, winY + winH], [w1x, winY + winH]]);
  const winFrame2 = polygon([[w2x, winY], [w2x + winW, winY], [w2x + winW, winY + winH], [w2x, winY + winH]]);
  // the shade side's window: a depth-extruded parallelogram (merged into
  // the glass style bucket)
  const sideWinX = p.wallW + dv[0] * 0.42;
  const sideWin = polygon([
    [sideWinX, winY + dv[1] * 0.42],
    [sideWinX + dv[0] * 0.2, winY + dv[1] * 0.42 + dv[1] * 0.2],
    [sideWinX + dv[0] * 0.2, winY + winH * 0.8 + dv[1] * 0.42 + dv[1] * 0.2],
    [sideWinX, winY + winH * 0.8 + dv[1] * 0.42],
  ]);

  // door: leaf + trim + handle + step
  const doorX = p.wallW * 0.14;
  const doorW = p.wallW * 0.16;
  const doorY = -p.plinth - p.wallH * 0.52;
  const doorLeaf = polygon([
    [doorX, doorY],
    [doorX + doorW, doorY],
    [doorX + doorW, -p.plinth],
    [doorX, -p.plinth],
  ]);
  const doorTrim: PathCommand[] = [
    { cmd: "M", coords: [doorX - 6, doorY - 8] },
    { cmd: "L", coords: [doorX + doorW + 6, doorY - 8] },
  ];
  const doorHandle: PathCommand[] = [
    { cmd: "M", coords: [doorX + doorW - 9, doorY + (p.plinth - doorY) * 0.42 - 5] },
    { cmd: "L", coords: [doorX + doorW - 9, doorY + (p.plinth - doorY) * 0.42 + 5] },
  ];
  const doorStep = polygon([
    [doorX - 8, -p.plinth],
    [doorX + doorW + 8, -p.plinth],
    [doorX + doorW + 12, -p.plinth + 10],
    [doorX - 12, -p.plinth + 10],
  ]);
  const winGlass = polygon([[w1x + 9, winY + 9], [w1x + winW - 9, winY + 9], [w1x + winW - 9, winY + winH - 9], [w1x + 9, winY + winH - 9]]);
  const winGlass2 = polygon([[w2x + 9, winY + 9], [w2x + winW - 9, winY + 9], [w2x + winW - 9, winY + winH - 9], [w2x + 9, winY + winH - 9]]);
  const sills: PathCommand[] = [
    { cmd: "M", coords: [w1x - 5, winY + winH + 2] },
    { cmd: "L", coords: [w1x + winW + 5, winY + winH + 2] },
    { cmd: "M", coords: [w2x - 5, winY + winH + 2] },
    { cmd: "L", coords: [w2x + winW + 5, winY + winH + 2] },
  ];

  const children: VectorNode[] = [
    // ground contact shadow, skewed away from the upper-left light (the op
    // is SHARED with the tree/neighbor shadows so the merger packs them)
    path(`${id}/shadow`, ellipse(p.wallW / 2 + dv[0] / 2 + 18, 10, p.wallW * 0.62, 24), { fill: "@outline", opacity: 0.12 }),
    // foundation: plinth + footing (one style — the merged-band law)
    path(`${id}/plinth`, [
      ...roundRect(-6, -p.plinth, p.wallW + 12 + dv[0], p.plinth, 3),
      ...polygon([
        [-10, -8], [p.wallW + dv[0] + 10, -8], [p.wallW + dv[0] + 10, 0], [-10, 0],
      ]),
    ], { fill: "@building:dark:0.2", stroke: "@outline", strokeWidth: 3 }),
    // walls
    path(`${id}/front-wall`, frontWall, { fill: "@building", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/side-wall`, sideWall, { fill: "@building:dark:0.16", stroke: "@outline", strokeWidth: 4 }),
    // roof construction
    path(`${id}/roof-b`, roofB, { fill: "@outline:light:0.12", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/roof-a`, roofA, { fill: "@outline:light:0.55", stroke: "@outline", strokeWidth: 4 }),
    path(`${id}/verge`, [...polygon(verge), ...fasciaA, ...fasciaB], { fill: "@outline" }),
    path(`${id}/ridge-cap`, [...ridgeCap, ...doorTrim], { stroke: "@outline", strokeWidth: 4 }),
    // chimney + door step (one style)
    path(`${id}/chimney`, [...chBody, ...doorStep], { fill: "@building:dark:0.3", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/chimney-cap`, chCap, { fill: "@outline:light:0.4", stroke: "@outline", strokeWidth: 3 }),
    // windows: frames + glass (the recess lives in the frame's own tone)
    path(`${id}/window-frames`, [...winFrame, ...winFrame2], { fill: "@building:dark:0.3", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/window-glass`, [...winGlass, ...winGlass2, ...sideWin], { fill: "@sky:light:0.5", stroke: "@outline", strokeWidth: 3 }),
    path(`${id}/window-sills`, [...sills, ...doorHandle], { stroke: "@outline:light:0.42", strokeWidth: 6 }),
    // door leaf
    path(`${id}/door/leaf`, doorLeaf, { fill: "@chargeAccent:dark:0.3", stroke: "@outline", strokeWidth: 3 }),
  ];

  return {
    id,
    version: 1,
    viewBox: {
      x: eaveFL[0] - 14,
      y: ridgeRL[1] + depthStep(p.depth * 0.45)[1] - 18,
      width: p.wallW + O * 2 + dv[0] + 28,
      height: -(ridgeRL[1] + depthStep(p.depth * 0.45)[1] - 18) + p.plinth + 40,
    },
    semanticTags: ["architecture", "house", "hero"],
    root: group(`${id}/house`, children, ["architecture"]),
    anchors: [
      anchor("roof-a-A", eaveFL),
      anchor("roof-a-B", eaveFR),
      anchor("roof-a-C", ridgeRR),
      anchor("roof-a-D", ridgeRL),
      anchor("front-wall-center", [p.wallW / 2, -p.plinth - p.wallH / 2]),
      anchor("door-center", [doorX + doorW / 2, -p.plinth - p.wallH * 0.26]),
      anchor("ground-center", [p.wallW / 2 + dv[0] / 2, 0]),
      anchor("meter", [p.wallW + 6, -p.plinth - 26], [1, 0]),
      anchor("window-glow-1", [w1x + winW / 2, winY + winH / 2]),
      anchor("window-glow-2", [w2x + winW / 2, winY + winH / 2]),
      anchor("ridge-center", [(ridgeRL[0] + ridgeRR[0]) / 2, ridgeRL[1]]),
      anchor("eave-front-center", [(eaveFL[0] + eaveFR[0]) / 2, eaveY]),
    ],
    provenance: PROVENANCE,
  };
}

/** A warm window-glow overlay — the powered-home payoff node the
 *  choreography fades in at the window-glow anchors. */
export function warmWindowGlow(id: string, w = 78, h = 78): AssetDefinition {
  const glow = polygon([
    [0, 0], [w, 0], [w, h], [0, h],
  ]);
  return {
    id,
    version: 1,
    viewBox: { x: -w / 2 - 8, y: -h / 2 - 8, width: w + 16, height: h + 16 },
    semanticTags: ["architecture", "light", "payoff"],
    root: group(`${id}/glow`, [
      path(`${id}/wash`, glow, { fill: "@sunlight:light:0.4", opacity: 0.9 }),
    ], ["light"]),
    anchors: [anchor("center", [w / 2, h / 2])],
    provenance: PROVENANCE,
  };
}

/** A simplified neighbor house — the same oblique system, lighter detail:
 *  roof with a fascia edge, two-tone walls, one trimmed window. */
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
      path(`${id}/shadow`, ellipse(p.wallW / 2 + dv[0] / 2 + 10, 6, p.wallW * 0.58, 16), { fill: "@outline", opacity: 0.12 }),
      path(`${id}/body`, polygon([
        [0, -p.plinth], [p.wallW, -p.plinth], [p.wallW, wallTop],
        ridgeF, [0, wallTop],
      ]), { fill: "@building:light:0.3", stroke: "@outline:light:0.45", strokeWidth: 3 }),
      path(`${id}/roof`, [...polygon([
        [-O, eaveY], ridgeF, ridgeB, leftEaveB,
      ]), ...polygon([
        ridgeF, [p.wallW + O, eaveY], rightEaveB, ridgeB,
      ])], { fill: "@outline:light:0.32" }),
      path(`${id}/window`, roundRect(p.wallW * 0.3, wallTop + p.wallH * 0.3, p.wallW * 0.24, p.wallH * 0.3, 2), { fill: "@sky:light:0.5", stroke: "@outline:light:0.45", strokeWidth: 3 }),
    ], ["architecture"]),
    anchors: [anchor("ground-center", [p.wallW / 2 + dv[0] / 2, 0])],
    provenance: PROVENANCE,
  };
}
