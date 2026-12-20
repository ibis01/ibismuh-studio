// GFX-SPRINT-05 — the ENVIRONMENT asset family (Phase 4A).
//
// Original, parameterized, layered vector art: rolling hill bands with
// atmospheric depth, curved terrain, deciduous trees with GROUPED canopies,
// conifers, shrubs, clouds, roads, distant buildings, ground shadows.
//
// Laws:
//   • Deterministic seeded variation — vegetation size/position/silhouette
//     jitter rides mulberry32 seeded from the ASSET ID (no uncontrolled
//     random placement).
//   • Distant objects are FILL-ONLY silhouettes (Phase 5: do not outline
//     every background element); near objects carry the outer contour.
//   • All colors are style-bible token references ("@token" and
//     "@token:light:0.2") — the art direction stays ONE source.
//
// PURE — every builder is a pure function of its parameters + seed.
// ---------------------------------------------------------------------------
import type { AssetDefinition, VectorNode } from "../contracts";
import { mulberry32, seedFrom, seededJitter, type Vec2 } from "../geometry";
import { anchor, bumpLine, circle, ellipse, group, path, polygon, ridge, roundRect } from "./vector";

const PROVENANCE = {
  author: "GFX-05 authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

/** Three rolling hill bands behind the neighborhood (the atmospheric-depth
 *  establishing layer). Colors pull toward the sky with distance. */
export function layeredHills(id: string, w: number, horizonY: number, _seed = 7): AssetDefinition {
  const back = ridge(0, w, horizonY + 40, [
    [w * 0.18, horizonY - 26],
    [w * 0.44, horizonY - 8],
    [w * 0.72, horizonY - 34],
    [w * 0.95, horizonY - 12],
  ]);
  const mid = ridge(0, w, horizonY + 96, [
    [w * 0.1, horizonY + 34],
    [w * 0.38, horizonY + 8],
    [w * 0.66, horizonY + 30],
    [w * 0.9, horizonY + 4],
  ]);
  const front = ridge(0, w, horizonY + 190, [
    [w * 0.22, horizonY + 108],
    [w * 0.55, horizonY + 86],
    [w * 0.85, horizonY + 112],
  ]);
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: horizonY - 80, width: w, height: 400 },
    semanticTags: ["environment", "hills", "depth"],
    root: group(`${id}/bands`, [
      path(`${id}/back`, back, { fill: "@vegetation:light:0.62" }),
      path(`${id}/mid`, mid, { fill: "@vegetation:light:0.4" }),
      path(`${id}/front`, front, { fill: "@vegetation:light:0.16" }),
    ], ["environment"]),
    anchors: [anchor("horizon", [w / 2, horizonY])],
    provenance: PROVENANCE,
  };
}

/** Curved terrain foreground: a single smooth ground band. */
export function curvedTerrain(id: string, w: number, topY: number, seed = 11): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const peaks: Vec2[] = [];
  let x = 0;
  let y = topY;
  while (x < w) {
    peaks.push([x, y]);
    x += seededJitter(rand, w * 0.24, w * 0.06);
    y = topY + seededJitter(rand, 0, 26);
  }
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: topY - 60, width: w, height: 320 },
    semanticTags: ["environment", "terrain"],
    root: group(`${id}/ground`, [
      path(`${id}/band`, ridge(0, w, topY, peaks), { fill: "@vegetation:dark:0.18" }),
    ], ["environment"]),
    anchors: [anchor("ground-line", [w / 2, topY + 8])],
    provenance: PROVENANCE,
  };
}

/** Deciduous tree — trunk + a GROUPED canopy of three overlapping lobes
 *  (the Phase-4 requirement: grouped canopies). Seed varies height, lean
 *  and lobe radii deterministically. */
export function deciduousTree(id: string, height = 150, seed = 3): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.14);
  const lean = seededJitter(rand, 0, 6);
  const trunkW = h * 0.13;
  const canopyY = -h + h * 0.34;
  const r1 = h * 0.34;
  const r2 = h * 0.27;
  const r3 = h * 0.25;
  const trunk = polygon([
    [-trunkW / 2, 0],
    [-trunkW * 0.3, canopyY + r1 * 0.55],
    [trunkW * 0.3, canopyY + r1 * 0.55],
    [trunkW / 2, 0],
  ]);
  const lobeA = circle(lean * 0.3, canopyY, r1);
  const lobeB = circle(-r2 * 0.72 + lean * 0.2, canopyY + r2 * 0.42, r2);
  const lobeC = circle(r2 * 0.74 + lean * 0.4, canopyY + r3 * 0.46, r3);
  return {
    id,
    version: 1,
    viewBox: { x: -h * 0.62, y: -h - r1 * 0.9, width: h * 1.24, height: h + r1 * 0.9 + 4 },
    semanticTags: ["environment", "vegetation", "deciduous"],
    root: group(`${id}/tree`, [
      path(`${id}/trunk`, trunk, { fill: "@outline:dark:0.25" }),
      group(`${id}/canopy`, [
        path(`${id}/canopy-a`, lobeA, { fill: "@vegetation" }),
        path(`${id}/canopy-b`, lobeB, { fill: "@vegetation:light:0.12" }),
        path(`${id}/canopy-c`, lobeC, { fill: "@vegetation:dark:0.12" }),
      ], ["canopy"]),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("crown", [lean * 0.3, canopyY], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Deciduous tree, SINGLE-TONE canopy variant (the resolution shot's
 *  budget-conscious variant of the same silhouette — WP-05B asset
 *  variants: the shape is identical, the tone count drops). */
export function deciduousTreeFlat(id: string, height = 150, seed = 3): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.14);
  const lean = seededJitter(rand, 0, 6);
  const trunkW = h * 0.13;
  const canopyY = -h + h * 0.34;
  const r1 = h * 0.34;
  const r2 = h * 0.27;
  const r3 = h * 0.25;
  const trunk = polygon([
    [-trunkW / 2, 0],
    [-trunkW * 0.3, canopyY + r1 * 0.55],
    [trunkW * 0.3, canopyY + r1 * 0.55],
    [trunkW / 2, 0],
  ]);
  return {
    id,
    version: 1,
    viewBox: { x: -h * 0.62, y: -h - r1 * 0.9, width: h * 1.24, height: h + r1 * 0.9 + 4 },
    semanticTags: ["environment", "vegetation", "deciduous"],
    root: group(`${id}/tree`, [
      path(`${id}/trunk`, trunk, { fill: "@outline:dark:0.25" }),
      path(`${id}/canopy`, [
        ...circle(lean * 0.3, canopyY, r1),
        ...circle(-r2 * 0.72 + lean * 0.2, canopyY + r2 * 0.42, r2),
        ...circle(r2 * 0.74 + lean * 0.4, canopyY + r3 * 0.46, r3),
      ], { fill: "@vegetation" }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("crown", [lean * 0.3, canopyY], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Conifer — three stacked curved-bottom tiers + trunk. */
export function coniferTree(id: string, height = 170, seed = 5): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.12);
  const w = h * 0.52;
  const tier = (yTop: number, halfW: number, yBottom: number): readonly import("../contracts").PathCommand[] => [
    { cmd: "M", coords: [0, yTop] },
    { cmd: "Q", coords: [halfW * 0.6, yTop + (yBottom - yTop) * 0.55, halfW, yBottom] },
    { cmd: "Q", coords: [halfW * 0.4, yBottom + h * 0.02, 0, yBottom + h * 0.015] },
    { cmd: "Q", coords: [-halfW * 0.4, yBottom + h * 0.02, -halfW, yBottom] },
    { cmd: "Q", coords: [-halfW * 0.6, yTop + (yBottom - yTop) * 0.55, 0, yTop] },
    { cmd: "Z", coords: [] },
  ];
  return {
    id,
    version: 1,
    viewBox: { x: -w, y: -h - 4, width: w * 2, height: h + 8 },
    semanticTags: ["environment", "vegetation", "conifer"],
    root: group(`${id}/tree`, [
      path(`${id}/trunk`, roundRect(-h * 0.045, -h * 0.18, h * 0.09, h * 0.2, h * 0.02), { fill: "@outline:dark:0.25" }),
      path(`${id}/tier-3`, tier(-h, w * 0.36, -h * 0.52), { fill: "@vegetation:light:0.14" }),
      path(`${id}/tier-2`, tier(-h * 0.72, w * 0.48, -h * 0.26), { fill: "@vegetation" }),
      path(`${id}/tier-1`, tier(-h * 0.46, w * 0.6, 0), { fill: "@vegetation:dark:0.1" }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("tip", [0, -h], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Shrub — two-lobe low bush. */
export function shrub(id: string, size = 60, seed = 9): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const s = seededJitter(rand, size, size * 0.18);
  return {
    id,
    version: 1,
    viewBox: { x: -s, y: -s * 0.85, width: s * 2, height: s * 1.0 },
    semanticTags: ["environment", "vegetation", "shrub"],
    root: group(`${id}/shrub`, [
      path(`${id}/lobe-a`, ellipse(-s * 0.34, -s * 0.32, s * 0.42, s * 0.34), { fill: "@vegetation:dark:0.08" }),
      path(`${id}/lobe-b`, ellipse(s * 0.32, -s * 0.28, s * 0.44, s * 0.36), { fill: "@vegetation:light:0.1" }),
      path(`${id}/lobe-c`, ellipse(0, -s * 0.42, s * 0.4, s * 0.4), { fill: "@vegetation" }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** Cloud — a three-bump fill-only silhouette (single tone: the fill-only
 *  distant law; the shade band was folded away for the element budget). */
export function cloud(id: string, scale = 1, seed = 13): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const w = 260 * scale;
  const h = 74 * scale * seededJitter(rand, 1, 0.12);
  const body = bumpLine(0, 0, [
    { w: w * 0.38, h },
    { w: w * 0.3, h: h * 1.12 },
    { w: w * 0.32, h: h * 0.82 },
  ], 0);
  return {
    id,
    version: 1,
    viewBox: { x: -4, y: -h * 1.3 - 6, width: w + 8, height: h * 1.3 + 10 },
    semanticTags: ["environment", "sky", "cloud"],
    root: group(`${id}/cloud`, [
      path(`${id}/body`, body, { fill: "#ffffff" }),
    ], ["sky"]),
    anchors: [anchor("center", [w / 2, -h * 0.5])],
    provenance: PROVENANCE,
  };
}

/** Road / path — a curved band from `from` to `to` with a width; fill-only
 *  with a soft edge tone (background class: no outline). */
export function road(id: string, from: Vec2, to: Vec2, width = 46): AssetDefinition {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hw = width / 2;
  const midX = (from[0] + to[0]) / 2 + nx * 26;
  const midY = (from[1] + to[1]) / 2 + ny * 26;
  const cmds: import("../contracts").PathCommand[] = [
    { cmd: "M", coords: [from[0] + nx * hw, from[1] + ny * hw] },
    { cmd: "Q", coords: [midX + nx * hw, midY + ny * hw, to[0] + nx * hw, to[1] + ny * hw] },
    { cmd: "L", coords: [to[0] - nx * hw, to[1] - ny * hw] },
    { cmd: "Q", coords: [midX - nx * hw, midY - ny * hw, from[0] - nx * hw, from[1] - ny * hw] },
    { cmd: "Z", coords: [] },
  ];
  return {
    id,
    version: 1,
    viewBox: {
      x: Math.min(from[0], to[0]) - width,
      y: Math.min(from[1], to[1]) - width,
      width: Math.abs(dx) + width * 2,
      height: Math.abs(dy) + width * 2,
    },
    semanticTags: ["environment", "road"],
    root: group(`${id}/road`, [
      path(`${id}/band`, cmds, { fill: "@building:dark:0.28" }),
    ], ["environment"]),
    anchors: [anchor("start", from), anchor("end", to)],
    provenance: PROVENANCE,
  };
}

/** Distant buildings — fill-only silhouette blocks, ONE PATH PER BUILDING
 *  (each path stays far under the doc grammar's 64-command wall; the
 *  asset compiler's merge re-chunks them legally). Deterministic roofline
 *  via the seed. */
export function distantBuildings(id: string, w: number, baseY: number, seed = 17): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const paths: VectorNode[] = [];
  let x = 0;
  let i = 0;
  while (x < w - 40) {
    const bw = seededJitter(rand, 90, 34);
    const bh = seededJitter(rand, 90, 40);
    const roof = rand() > 0.5;
    const x2 = Math.min(x + bw, w);
    const cmds = roof
      ? polygon([
          [x, baseY],
          [x, baseY - bh * 0.72],
          [x + (x2 - x) / 2, baseY - bh],
          [x2, baseY - bh * 0.72],
          [x2, baseY],
        ])
      : roundRect(x, baseY - bh, x2 - x, bh, 6);
    paths.push(path(`${id}/block-${i}`, cmds, { fill: "@vegetation:light:0.34" }));
    x = x2 + seededJitter(rand, 34, 16);
    i++;
  }
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: baseY - 200, width: w, height: 220 },
    semanticTags: ["environment", "architecture", "distant"],
    root: group(`${id}/row`, paths, ["distant"]),
    anchors: [anchor("ground", [w / 2, baseY])],
    provenance: PROVENANCE,
  };
}

/** Ground shadow — a soft ellipse (the shared contact-shadow law; opacity
 *  comes from the element layer, the style's shadowOpacity). */
export function groundShadow(id: string, rx = 120, ry = 26): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -rx - 4, y: -ry - 4, width: rx * 2 + 8, height: ry * 2 + 8 },
    semanticTags: ["environment", "shadow"],
    root: group(`${id}/shadow`, [
      path(`${id}/ellipse`, ellipse(0, 0, rx, ry), { fill: "@outline", opacity: 0.18 }),
    ], ["shadow"]),
    anchors: [anchor("center", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** The sun — a warm disc with a soft halo (upper-left placement is the
 *  composition's business; the asset stays centered on its origin). */
export function sunDisc(id: string, r = 74): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -r * 1.8, y: -r * 1.8, width: r * 3.6, height: r * 3.6 },
    semanticTags: ["environment", "sun", "energy"],
    root: group(`${id}/sun`, [
      path(`${id}/halo`, circle(0, 0, r * 1.7), { fill: "@sunlight:light:0.5", opacity: 0.32 }),
      path(`${id}/disc`, circle(0, 0, r), { fill: "@sunlight", stroke: "@sunlight:dark:0.18", strokeWidth: 3 }),
    ], ["sun"]),
    anchors: [anchor("center", [0, 0]), anchor("lower-right", [r * 0.7, r * 0.7], [0.7, 0.7])],
    provenance: PROVENANCE,
  };
}

/** The dawn/dusk tint overlay — a full-board wash the choreography fades
 *  (the night-to-dawn illumination law: light changes ride ONE overlay, so
 *  every asset stays unlit-neutral). `opacity` bakes a STATIC wash level
 *  (the soft variant the resolution shot uses); absent = full strength
 *  for the animated dawn. */
export function tintOverlay(id: string, w: number, h: number, opacity?: number): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: 0, width: w, height: h },
    semanticTags: ["environment", "lighting"],
    root: group(`${id}/tint`, [
      path(`${id}/wash`, [
        { cmd: "M", coords: [0, 0] },
        { cmd: "L", coords: [w, 0] },
        { cmd: "L", coords: [w, h] },
        { cmd: "L", coords: [0, h] },
        { cmd: "Z", coords: [] },
      ], { fill: "@outline", ...(opacity !== undefined ? { opacity } : {}) }),
    ], ["lighting"]),
    anchors: [anchor("center", [w / 2, h / 2])],
    provenance: PROVENANCE,
  };
}

/** A dawn/dusk sky wash: two stacked gradient rects (the only rect+gradient
 *  shapes in the environment family — the doc grammar's gradient lives on
 *  rect shapes). */
export function skyWash(id: string, w: number, h: number, horizonY: number): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: 0, y: 0, width: w, height: h },
    semanticTags: ["environment", "sky"],
    root: group(`${id}/sky`, [
      path(`${id}/upper`, [
        { cmd: "M", coords: [0, 0] },
        { cmd: "L", coords: [w, 0] },
        { cmd: "L", coords: [w, horizonY] },
        { cmd: "L", coords: [0, horizonY] },
        { cmd: "Z", coords: [] },
      ], { fill: "@sky:light:0.42" }),
      path(`${id}/lower`, [
        { cmd: "M", coords: [0, horizonY] },
        { cmd: "L", coords: [w, horizonY] },
        { cmd: "L", coords: [w, h] },
        { cmd: "L", coords: [0, h] },
        { cmd: "Z", coords: [] },
      ], { fill: "@sky" }),
    ], ["sky"]),
    anchors: [anchor("horizon", [w / 2, horizonY])],
    provenance: PROVENANCE,
  };
}
