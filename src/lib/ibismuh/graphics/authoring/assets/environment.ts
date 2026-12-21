// GFX-05B — the ENVIRONMENT asset family (M2 illustration redesign).
//
// Original, parameterized, layered vector art with REAL illustration
// structure (the GFX-05B art-direction law: no finished-circle trees, no
// connected-semicircle clouds):
//   • deciduous trees — tapered curved trunk + branch forks + an ORGANIC
//     foliage mass (blobPath over seeded per-sample radii) with three
//     interior tone lobes (lit upper-left, core, shade lower-right) and
//     highlight dabs;
//   • conifers — droop-curved tiers with an under-tier shade band and a lit
//     crown edge;
//   • shrubs — organic two-tone tufts;
//   • clouds — continuous organic masses with a bottom shade band and
//     interior highlight lobes (internal tonal variation);
//   • layered hills with believable multi-peak contours + atmospheric
//     perspective (distant bands pull toward the sky token);
//   • ground contact shadows skewed AWAY from the upper-left light;
//   • distant buildings — fill-only silhouette blocks with varied rooflines.
//
// Laws preserved from GFX-05:
//   • Deterministic seeded variation — mulberry32 seeded from ASSET ID.
//   • Distant objects are FILL-ONLY silhouettes; near objects carry tone
//     structure (outline strokes only where the near law wants them).
//   • All colors ride style-bible token references.
//
// PURE — every builder is a pure function of its parameters + seed.
// ---------------------------------------------------------------------------
import type { AssetDefinition, PathCommand, VectorNode } from "../contracts";
import { mulberry32, seedFrom, seededJitter, type Vec2 } from "../geometry";
import { anchor, blobPath, blobSamples, chevron, circle, contactShadow, ellipse, group, path, polygon, ridge, roundRect } from "./vector";

const PROVENANCE = {
  author: "GFX-05B authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

/** Seeded organic radius factors: n values in [1−a, 1+a·0.9], shaped so the
 *  mass keeps a believable crown silhouette (top slightly flatter, bottom
 *  slightly fuller). */
function organicFactors(rand: () => number, n: number, amp = 0.16): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    // vertical asymmetry: +0.05 fuller near the bottom, −0.04 flatter top
    const shape = t > 0.5 ? 0.05 : -0.04;
    out.push(1 + shape + seededJitter(rand, 0, amp * 2) - amp);
  }
  return out;
}

/** Three rolling hill bands behind the neighborhood (the atmospheric-depth
 *  establishing layer). Distant bands pull toward the sky token; contour
 *  peaks vary in height AND spacing so no band reads as a repeated arc. */
export function layeredHills(id: string, w: number, horizonY: number, _seed = 7): AssetDefinition {
  const rand = mulberry32(seedFrom(id, "hills"));
  const band = (
    yBase: number,
    peaks: [number, number][],
  ): PathCommand[] => {
    const pts: Vec2[] = peaks.map(([fx, dy]) => [
      fx * w + seededJitter(rand, -w * 0.012, w * 0.024),
      yBase + dy + seededJitter(rand, -7, 14),
    ]);
    return ridge(0, w, yBase, pts);
  };
  const back = band(horizonY + 40, [
    [0.14, -30], [0.30, -14], [0.47, -36], [0.62, -10], [0.78, -28], [0.94, -16],
  ]);
  const mid = band(horizonY + 96, [
    [0.08, 30], [0.24, 6], [0.42, 34], [0.58, 8], [0.74, 30], [0.9, 2],
  ]);
  const front = band(horizonY + 190, [
    [0.18, 104], [0.38, 82], [0.56, 112], [0.74, 88], [0.9, 108],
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

/** Curved terrain foreground: a smooth ground band + a soft darker swath
 *  near its top edge (the lawn reads, not a flat slab). */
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
      path(`${id}/top-swath`, ridge(0, w, topY + 16, peaks.map((p) => [p[0], p[1] - 14])), { fill: "@vegetation:dark:0.34", opacity: 0.45 }),
    ], ["environment"]),
    anchors: [anchor("ground-line", [w / 2, topY + 8])],
    provenance: PROVENANCE,
  };
}

/** Deciduous tree — ORGANIC foliage architecture (M2): a tapered curved
 *  trunk with two branch forks reaching INTO the mass, the canopy as a
 *  seeded organic blob, and three interior tone lobes (lit/core/shade) plus
 *  highlight dabs. Seed varies height, lean, lobe radii and the whole
 *  silhouette deterministically. Origin: trunk base (y=0). */
export function deciduousTree(id: string, height = 150, seed = 3): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.14);
  const lean = seededJitter(rand, 0, 8);
  const trunkW = h * 0.11;
  const crownR = h * 0.36;
  const crownCx = lean * 0.5;
  const crownCy = -h + crownR * 0.72;
  const factors = organicFactors(rand, 11, 0.17);
  const outline = blobPath(blobSamples(crownCx, crownCy, crownR * 1.12, crownR * 0.94, factors, 8));

  // trunk: tapered, slightly bowed toward the lean
  const bow = lean * 0.4;
  const trunk = polygon([
    [-trunkW / 2, 0],
    [-trunkW * 0.34 + bow * 0.4, crownCy + crownR * 0.5],
    [trunkW * 0.34 + bow * 0.4, crownCy + crownR * 0.5],
    [trunkW / 2, 0],
  ]);
  // two branch forks (stroked quadratics) reaching into the mass
  const branchY = crownCy + crownR * 0.62;
  const branches: PathCommand[] = [
    { cmd: "M", coords: [-trunkW * 0.2 + bow * 0.3, branchY] },
    { cmd: "Q", coords: [-trunkW * 1.4, branchY - h * 0.1, -crownR * 0.5 + crownCx, crownCy + crownR * 0.18] },
    { cmd: "M", coords: [trunkW * 0.24 + bow * 0.4, branchY - h * 0.04] },
    { cmd: "Q", coords: [trunkW * 1.5, branchY - h * 0.14, crownR * 0.52 + crownCx, crownCy + crownR * 0.05] },
  ];

  // interior tone lobes (light upper-left where the sun hits, shade lower-right)
  const litFactors = organicFactors(rand, 7, 0.1);
  const shadeFactors = organicFactors(rand, 7, 0.1);
  const lit = blobPath(blobSamples(crownCx - crownR * 0.34, crownCy - crownR * 0.3, crownR * 0.52, crownR * 0.44, litFactors, 12));
  const core = blobPath(blobSamples(crownCx + crownR * 0.08, crownCy + crownR * 0.02, crownR * 0.5, crownR * 0.42, organicFactors(rand, 7, 0.09), 20));
  const shade = blobPath(blobSamples(crownCx + crownR * 0.38, crownCy + crownR * 0.3, crownR * 0.46, crownR * 0.4, shadeFactors, 4));
  // highlight dabs — three small ellipses along the lit rim
  const dab = (dx: number, dy: number, rx: number): PathCommand[] => ellipse(crownCx + dx, crownCy + dy, rx, rx * 0.42);
  const dabs: PathCommand[] = [
    ...dab(-crownR * 0.52, -crownR * 0.42, crownR * 0.16),
    ...dab(-crownR * 0.2, -crownR * 0.56, crownR * 0.13),
    ...dab(crownR * 0.1, -crownR * 0.46, crownR * 0.11),
  ];

  return {
    id,
    version: 1,
    viewBox: {
      x: crownCx - crownR * 1.3,
      y: crownCy - crownR * 1.12,
      width: crownR * 2.6,
      height: -(crownCy - crownR * 1.12) + 8,
    },
    semanticTags: ["environment", "vegetation", "deciduous"],
    root: group(`${id}/tree`, [
      path(`${id}/shadow-hint`, contactShadow(crownCx, 0, h * 0.5, h * 0.09, 0.3), { fill: "@outline", opacity: 0.1 }),
      path(`${id}/trunk`, trunk, { fill: "@outline:dark:0.25" }),
      path(`${id}/branches`, branches, { stroke: "@outline:dark:0.3", strokeWidth: h * 0.028 }),
      path(`${id}/canopy-shade`, shade, { fill: "@vegetation:dark:0.2" }),
      path(`${id}/canopy`, outline, { fill: "@vegetation" }),
      path(`${id}/canopy-core`, core, { fill: "@vegetation:light:0.1" }),
      path(`${id}/canopy-lit`, lit, { fill: "@vegetation:light:0.22" }),
      path(`${id}/canopy-dabs`, dabs, { fill: "@vegetation:light:0.4", opacity: 0.8 }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("crown", [crownCx, crownCy], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Deciduous tree, SINGLE-TONE canopy variant — the SAME organic silhouette
 *  with the tone structure folded away (the resolution shot's budget
 *  variant; the shape stays the redesign's, never a finished circle). */
export function deciduousTreeFlat(id: string, height = 150, seed = 3): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.14);
  const lean = seededJitter(rand, 0, 8);
  const trunkW = h * 0.11;
  const crownR = h * 0.36;
  const crownCx = lean * 0.5;
  const crownCy = -h + crownR * 0.72;
  const outline = blobPath(blobSamples(crownCx, crownCy, crownR * 1.12, crownR * 0.94, organicFactors(rand, 11, 0.17), 8));
  const trunk = polygon([
    [-trunkW / 2, 0],
    [-trunkW * 0.34 + lean * 0.16, crownCy + crownR * 0.5],
    [trunkW * 0.34 + lean * 0.16, crownCy + crownR * 0.5],
    [trunkW / 2, 0],
  ]);
  return {
    id,
    version: 1,
    viewBox: {
      x: crownCx - crownR * 1.3,
      y: crownCy - crownR * 1.12,
      width: crownR * 2.6,
      height: -(crownCy - crownR * 1.12) + 8,
    },
    semanticTags: ["environment", "vegetation", "deciduous"],
    root: group(`${id}/tree`, [
      path(`${id}/trunk`, trunk, { fill: "@outline:dark:0.25" }),
      path(`${id}/canopy`, outline, { fill: "@vegetation" }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("crown", [crownCx, crownCy], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Conifer — three droop-curved tiers with an under-tier shade sweep and a
 *  lit crown edge (M2: believable branch-layer read, not stacked triangles). */
export function coniferTree(id: string, height = 170, seed = 5): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const h = seededJitter(rand, height, height * 0.12);
  const w = h * 0.52;
  const droop = h * 0.02 * (1 + rand() * 0.4);
  const tier = (yTop: number, halfW: number, yBottom: number): PathCommand[] => [
    { cmd: "M", coords: [0, yTop] },
    { cmd: "Q", coords: [halfW * 0.62, yTop + (yBottom - yTop) * 0.5, halfW, yBottom + droop] },
    { cmd: "Q", coords: [halfW * 0.42, yBottom + h * 0.024, 0, yBottom + h * 0.02] },
    { cmd: "Q", coords: [-halfW * 0.42, yBottom + h * 0.024, -halfW, yBottom + droop] },
    { cmd: "Q", coords: [-halfW * 0.62, yTop + (yBottom - yTop) * 0.5, 0, yTop] },
    { cmd: "Z", coords: [] },
  ];
  return {
    id,
    version: 1,
    viewBox: { x: -w, y: -h - 6, width: w * 2, height: h + 12 },
    semanticTags: ["environment", "vegetation", "conifer"],
    root: group(`${id}/tree`, [
      path(`${id}/shadow-hint`, contactShadow(0, 0, w * 0.5, h * 0.055, 0.3), { fill: "@outline", opacity: 0.1 }),
      path(`${id}/trunk`, roundRect(-h * 0.042, -h * 0.2, h * 0.084, h * 0.22, h * 0.02), { fill: "@outline:dark:0.25" }),
      path(`${id}/tier-1`, tier(-h * 0.46, w * 0.6, 0), { fill: "@vegetation:dark:0.12" }),
      path(`${id}/tier-2`, tier(-h * 0.72, w * 0.48, -h * 0.26), { fill: "@vegetation" }),
      path(`${id}/tier-3`, tier(-h, w * 0.36, -h * 0.52), { fill: "@vegetation:light:0.16" }),
      path(`${id}/crown-edge`, [
        { cmd: "M", coords: [-w * 0.2, -h * 0.86] },
        { cmd: "Q", coords: [0, -h - 4, w * 0.22, -h * 0.84] },
      ], { stroke: "@vegetation:light:0.4", strokeWidth: h * 0.02 }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0]), anchor("tip", [0, -h], [0, -1])],
    provenance: PROVENANCE,
  };
}

/** Shrub — an organic two-tone tuft (M2: layered foliage read). */
export function shrub(id: string, size = 60, seed = 9): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const s = seededJitter(rand, size, size * 0.18);
  return {
    id,
    version: 1,
    viewBox: { x: -s, y: -s * 0.85, width: s * 2, height: s * 1.0 },
    semanticTags: ["environment", "vegetation", "shrub"],
    root: group(`${id}/shrub`, [
      path(`${id}/lobe-under`, blobPath(blobSamples(0, -s * 0.3, s * 0.62, s * 0.34, organicFactors(rand, 8, 0.14), 16)), { fill: "@vegetation:dark:0.16" }),
      path(`${id}/lobe-main`, blobPath(blobSamples(0, -s * 0.4, s * 0.55, s * 0.36, organicFactors(rand, 8, 0.12), 4)), { fill: "@vegetation" }),
      path(`${id}/lobe-lit`, blobPath(blobSamples(-s * 0.16, -s * 0.5, s * 0.3, s * 0.22, organicFactors(rand, 6, 0.1), 12)), { fill: "@vegetation:light:0.18" }),
    ], ["vegetation"]),
    anchors: [anchor("base", [0, 0])],
    provenance: PROVENANCE,
  };
}

/** Cloud — a natural silhouette (M2): ONE continuous organic mass (the same
 *  blobPath primitive as the foliage — the outline never dips back to the
 *  base between lobes), a bottom shade band, and interior highlight lobes —
 *  the internal tonal variation the connected-semicircle look never had. */
export function cloud(id: string, scale = 1, seed = 13): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const w = 260 * scale;
  const h = 74 * scale * seededJitter(rand, 1, 0.12);
  // body: n=11 samples around the mass; bottom samples (i≈5,6) are pulled
  // in hard so the base reads flat, top samples vary organically
  const factors = organicFactors(rand, 11, 0.14);
  const flat: number[] = factors.map((f, i) => (i === 5 || i === 6 ? f * 0.52 : i === 4 || i === 7 ? f * 0.8 : f));
  const body = blobPath(blobSamples(w * 0.5, -h * 0.42, w * 0.5, h * 0.52, flat, 0));
  // shade band: the lower strip of the mass (a squashed echo)
  const shade = blobPath(blobSamples(w * 0.5, -h * 0.3, w * 0.44, h * 0.3, flat.map((f, i) => (i >= 4 && i <= 7 ? f * 1.02 : f * 0.82)), 0));
  // highlight lobe: one small soft mass along the top-left
  const hlA = blobPath(blobSamples(w * 0.36, -h * 0.62, w * 0.16, h * 0.24, organicFactors(rand, 6, 0.08), 10));
  return {
    id,
    version: 1,
    viewBox: { x: -6, y: -h * 1.1 - 6, width: w + 12, height: h * 1.1 + 14 },
    semanticTags: ["environment", "sky", "cloud"],
    root: group(`${id}/cloud`, [
      path(`${id}/body`, body, { fill: "#ffffff" }),
      path(`${id}/shade`, shade, { fill: "@sky:dark:0.24", opacity: 0.55 }),
      path(`${id}/hl-a`, hlA, { fill: "#ffffff", opacity: 0.9 }),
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
  const cmds: PathCommand[] = [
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

/** Distant buildings — fill-only silhouette blocks with varied rooflines
 *  (gable / flat / stepped), ONE PATH PER BUILDING (the 64-command wall and
 *  the compiler's merge re-chunking law). Deterministic via the seed. */
export function distantBuildings(id: string, w: number, baseY: number, seed = 17): AssetDefinition {
  const rand = mulberry32(seedFrom(id, String(seed)));
  const paths: VectorNode[] = [];
  let x = 0;
  let i = 0;
  while (x < w - 40) {
    const bw = seededJitter(rand, 90, 34);
    const bh = seededJitter(rand, 90, 40);
    const roof = rand();
    const x2 = Math.min(x + bw, w);
    const cmds =
      roof > 0.62
        ? polygon([[x, baseY], [x, baseY - bh * 0.72], [x + (x2 - x) / 2, baseY - bh], [x2, baseY - bh * 0.72], [x2, baseY]])
        : roof > 0.3
          ? roundRect(x, baseY - bh, x2 - x, bh, 6)
          : polygon([
              [x, baseY], [x, baseY - bh * 0.7], [x + (x2 - x) * 0.3, baseY - bh * 0.7],
              [x + (x2 - x) * 0.3, baseY - bh], [x2, baseY - bh], [x2, baseY],
            ]);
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

/** Ground shadow — a soft ellipse SKEWED AWAY FROM THE LIGHT (upper-left sun
 *  ⇒ the shadow biases lower-right: contactShadow). */
export function groundShadow(id: string, rx = 120, ry = 26): AssetDefinition {
  return {
    id,
    version: 1,
    viewBox: { x: -rx * 0.6, y: -ry - 6, width: rx * 2.7, height: ry * 2.4 + 8 },
    semanticTags: ["environment", "shadow"],
    root: group(`${id}/shadow`, [
      path(`${id}/ellipse`, contactShadow(0, 0, rx, ry, 0.3), { fill: "@outline", opacity: 0.16 }),
    ], ["shadow"]),
    anchors: [anchor("center", [0, 0]), anchor("bind", [-rx * 0.1, 0])],
    provenance: PROVENANCE,
  };
}

/** The sun — a warm disc with a soft halo and two short ray ticks (upper-left
 *  placement is the composition's business; the asset stays centered). The
 *  ray ticks are OPT-IN (the establishing shots' element budget rides the
 *  two-style variant; the capture shots light the rays). */
export function sunDisc(id: string, r = 74, rays = false): AssetDefinition {
  const ray = (aDeg: number, r0: number, r1: number): PathCommand[] => {
    const a = (aDeg * Math.PI) / 180;
    return [
      { cmd: "M", coords: [Math.cos(a) * r0, Math.sin(a) * r0] },
      { cmd: "L", coords: [Math.cos(a) * r1, Math.sin(a) * r1] },
    ];
  };
  const raysCmds: PathCommand[] = rays
    ? [...ray(210, r * 1.22, r * 1.5), ...ray(255, r * 1.22, r * 1.46), ...ray(300, r * 1.22, r * 1.5)]
    : [];
  return {
    id,
    version: 1,
    viewBox: { x: -r * 1.8, y: -r * 1.8, width: r * 3.6, height: r * 3.6 },
    semanticTags: ["environment", "sun", "energy"],
    root: group(`${id}/sun`, [
      ...(rays ? [path(`${id}/rays`, raysCmds, { stroke: "@sunlight:light:0.3", strokeWidth: r * 0.07 })] : []),
      path(`${id}/halo`, circle(0, 0, r * 1.7), { fill: "@sunlight:light:0.5", opacity: 0.32 }),
      path(`${id}/disc`, circle(0, 0, r), { fill: "@sunlight", stroke: "@sunlight:dark:0.18", strokeWidth: 3 }),
    ], ["sun"]),
    anchors: [anchor("center", [0, 0]), anchor("lower-right", [r * 0.7, r * 0.7], [0.7, 0.7])],
    provenance: PROVENANCE,
  };
}

/** A tiny ray packet — three stacked chevrons riding the sun direction
 *  (the light-beam read for the capture shot; energy INPUT, never in wires). */
export function rayPacket(id: string, scale = 1): AssetDefinition {
  const s = scale;
  const c = (dy: number, dx: number): PathCommand[] => chevron(34 * s, 20 * s).map((cmd) => ({
    ...cmd,
    coords: cmd.coords.map((v, i) => (i % 2 === 0 ? v + dx : v + dy)) as number[],
  }));
  return {
    id,
    version: 1,
    viewBox: { x: -20 * s, y: -44 * s, width: 96 * s, height: 92 * s },
    semanticTags: ["environment", "sunlight", "beam"],
    root: group(`${id}/rays`, [
      path(`${id}/r1`, c(-26 * s, -6 * s), { fill: "@sunlight:light:0.2" }),
      path(`${id}/r2`, c(0, 4 * s), { fill: "@sunlight", opacity: 0.9 }),
      path(`${id}/r3`, c(26 * s, -6 * s), { fill: "@sunlight:light:0.2" }),
    ], ["sunlight"]),
    anchors: [anchor("center", [0, 0]), anchor("tip", [18 * s, 0], [1, 0])],
    provenance: PROVENANCE,
  };
}

/** The dawn/dusk tint overlay — a full-board wash the choreography fades. */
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

/** A dawn/dusk sky wash: two stacked gradient rects. */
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
