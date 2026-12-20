// GFX-SPRINT-05 — the SOLAR MODULE asset family (Phase 4C).
//
// The photovoltaic array as a GROUP of modules, every module carrying:
// outer frame · dark PV surface · cell grid · subtle surface highlight ·
// terminal anchors. Every module and cell is generated with normalized
// coordinates on the SAME roof-plane quad via the bilinear law
// (geometry.bilinearQuad): modules share exact corner coordinates with
// their neighbors, so there are NO diagonal seam artifacts, and every grid
// line stays inside its own module's boundary by construction.
//
// The array compiles into a handful of merged multi-subpath elements
// (frame / surface / grid / highlight) to respect the doc grammar's
// elements-per-scene wall, while the OPTIONAL selected module keeps its
// own group so choreography can emphasize exactly one cell.
//
// PURE — every builder is a pure function of its parameters.
// ---------------------------------------------------------------------------
import type { AssetDefinition, PathCommand, VectorNode } from "../../contracts";
import { bilinearQuad, type Vec2 } from "../../geometry";
import { anchor, group, path } from "../vector";

const PROVENANCE = {
  author: "GFX-05 authoring compiler — original vector art",
  license: "UNLICENSED — house original (ibismuh-studio)",
} as const;

export interface ArrayParams {
  /** Roof-plane corners (world/local scene units): A = eave-left, B = ridge,
   *  C = ridge-back, D = eave-back (the heroHouse roof-a anchors' law). */
  A: Vec2;
  B: Vec2;
  C: Vec2;
  D: Vec2;
  cols: number;
  rows: number;
  /** Gap between modules in normalized plane units (0..0.2). */
  gap: number;
  /** The selected module's (col,row) — kept individually addressable. */
  selected?: { col: number; row: number };
}

/** The corner grid of the array on the roof plane: (cols+1)×(rows+1)
 *  shared points — the no-seam law. EXPORTED for the geometry tests. */
export function arrayCornerGrid(p: ArrayParams): Vec2[][] {
  const grid: Vec2[][] = [];
  for (let j = 0; j <= p.rows; j++) {
    const row: Vec2[] = [];
    const v = j / p.rows;
    for (let i = 0; i <= p.cols; i++) {
      const u = i / p.cols;
      row.push(bilinearQuad(p.A, p.B, p.C, p.D, u, v));
    }
    grid.push(row);
  }
  return grid;
}

/** One module's corners with the gap inset INSIDE its cell. */
function moduleCorners(grid: Vec2[][], p: ArrayParams, col: number, row: number): [Vec2, Vec2, Vec2, Vec2] {
  const g = p.gap / 2;
  const at = (i: number, j: number): Vec2 => {
    const iu = col / p.cols;
    const iu2 = (col + 1) / p.cols;
    const jv = row / p.rows;
    const jv2 = (row + 1) / p.rows;
    const uu = i === 0 ? iu + (iu2 - iu) * g : iu2 - (iu2 - iu) * g;
    const vv = j === 0 ? jv + (jv2 - jv) * g : jv2 - (jv2 - jv) * g;
    return bilinearQuad(p.A, p.B, p.C, p.D, uu, vv);
  };
  return [at(0, 0), at(1, 0), at(1, 1), at(0, 1)];
}

/** A closed quad from four points. */
function quadCmds(a: Vec2, b: Vec2, c: Vec2, d: Vec2): PathCommand[] {
  return [
    { cmd: "M", coords: [a[0], a[1]] },
    { cmd: "L", coords: [b[0], b[1]] },
    { cmd: "L", coords: [c[0], c[1]] },
    { cmd: "L", coords: [d[0], d[1]] },
    { cmd: "Z", coords: [] },
  ];
}

/** Cell grid lines INSIDE one module (the within-boundary law): the lines
 *  interpolate the module's own edges with bilinear — never a diagonal. */
function cellGridLines(m: [Vec2, Vec2, Vec2, Vec2], cols: number, rows: number): PathCommand[] {
  const lines: PathCommand[] = [];
  const lerp2 = (a: Vec2, b: Vec2, t: number): Vec2 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
  ];
  for (let i = 1; i < cols; i++) {
    const t = i / cols;
    const p0 = lerp2(m[0], m[1], t);
    const p1 = lerp2(m[3], m[2], t);
    lines.push({ cmd: "M", coords: [p0[0], p0[1]] }, { cmd: "L", coords: [p1[0], p1[1]] });
  }
  for (let j = 1; j < rows; j++) {
    const t = j / rows;
    const p0 = lerp2(m[0], m[3], t);
    const p1 = lerp2(m[1], m[2], t);
    lines.push({ cmd: "M", coords: [p0[0], p0[1]] }, { cmd: "L", coords: [p1[0], p1[1]] });
  }
  return lines;
}

/** The photovoltaic array on a roof plane. */
export function solarArray(id: string, p: ArrayParams): AssetDefinition {
  const grid = arrayCornerGrid(p);
  const frames: PathCommand[] = [];
  const surfaces: PathCommand[] = [];
  const gridLines: PathCommand[] = [];
  const highlights: PathCommand[] = [];
  const cellsPerModule = 3; // 3×4 cell grid per module — the visible cell law

  let selectedCenter: Vec2 = bilinearQuad(p.A, p.B, p.C, p.D, 0.5, 0.5);
  const selNodes: VectorNode[] = [];

  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const m = moduleCorners(grid, p, col, row);
      const isSel = p.selected !== undefined && p.selected.col === col && p.selected.row === row;
      if (isSel) {
        selectedCenter = [
          (m[0][0] + m[1][0] + m[2][0] + m[3][0]) / 4,
          (m[0][1] + m[1][1] + m[2][1] + m[3][1]) / 4,
        ];
        selNodes.push(
          path(`${id}/selected/frame`, quadCmds(m[0], m[1], m[2], m[3]), { stroke: "@sunlight", strokeWidth: 6 }),
          path(`${id}/selected/surface`, quadCmds(m[0], m[1], m[2], m[3]), { fill: "@solarSurface:light:0.15" }),
          path(`${id}/selected/grid`, cellGridLines(m, cellsPerModule, cellsPerModule + 1), { stroke: "@outline:light:0.55", strokeWidth: 2.5 }),
        );
        continue;
      }
      frames.push(...quadCmds(m[0], m[1], m[2], m[3]));
      // inset surface
      const inset = 0.055;
      const s0 = bilinearQuad(m[0], m[1], m[2], m[3], inset, inset);
      const s1 = bilinearQuad(m[0], m[1], m[2], m[3], 1 - inset, inset);
      const s2 = bilinearQuad(m[0], m[1], m[2], m[3], 1 - inset, 1 - inset);
      const s3 = bilinearQuad(m[0], m[1], m[2], m[3], inset, 1 - inset);
      surfaces.push(...quadCmds(s0, s1, s2, s3));
      gridLines.push(...cellGridLines([s0, s1, s2, s3], cellsPerModule, cellsPerModule + 1));
      // subtle highlight: a thin band along the module's upper-left edge
      const h0 = bilinearQuad(m[0], m[1], m[2], m[3], inset, inset);
      const h1 = bilinearQuad(m[0], m[1], m[2], m[3], 0.5, inset);
      const h2 = bilinearQuad(m[0], m[1], m[2], m[3], 0.5, inset + 0.12);
      const h3 = bilinearQuad(m[0], m[1], m[2], m[3], inset, inset + 0.12);
      highlights.push(...quadCmds(h0, h1, h2, h3));
    }
  }

  const children: VectorNode[] = [
    path(`${id}/surfaces`, surfaces, { fill: "@solarSurface" }),
    path(`${id}/grid`, gridLines, { stroke: "@outline:light:0.55", strokeWidth: 2 }),
    path(`${id}/highlights`, highlights, { fill: "@sky:light:0.5", opacity: 0.35 }),
    path(`${id}/frames`, frames, { stroke: "@outline", strokeWidth: 4 }),
    ...selNodes,
  ];

  return {
    id,
    version: 1,
    viewBox: {
      x: Math.min(p.A[0], p.B[0], p.C[0], p.D[0]) - 12,
      y: Math.min(p.A[1], p.B[1], p.C[1], p.D[1]) - 12,
      width: Math.max(p.A[0], p.B[0], p.C[0], p.D[0]) - Math.min(p.A[0], p.B[0], p.C[0], p.D[0]) + 24,
      height: Math.max(p.A[1], p.B[1], p.C[1], p.D[1]) - Math.min(p.A[1], p.B[1], p.C[1], p.D[1]) + 24,
    },
    semanticTags: ["energy", "solar", "array"],
    root: group(`${id}/array`, children, ["solar"]),
    anchors: [
      anchor("plane-A", p.A),
      anchor("plane-B", p.B),
      anchor("plane-C", p.C),
      anchor("plane-D", p.D),
      anchor("array-positive", grid[0][0]),
      anchor("array-negative", grid[p.rows][p.cols]),
      anchor("selected-center", selectedCenter),
    ],
    provenance: PROVENANCE,
  };
}

/** The array STRIP — the whole array's outer boundary as ONE filled quad
 *  (the resolution shot's identity-preserving read of the array at
 *  establishing distance: one path, inside the element budget). */
export function solarArrayStrip(id: string, p: ArrayParams): AssetDefinition {
  const grid = arrayCornerGrid(p);
  const outer = [grid[0][0], grid[0][p.cols], grid[p.rows][p.cols], grid[p.rows][0]];
  return {
    id,
    version: 1,
    viewBox: {
      x: Math.min(...outer.map((o) => o[0])) - 8,
      y: Math.min(...outer.map((o) => o[1])) - 8,
      width: Math.max(...outer.map((o) => o[0])) - Math.min(...outer.map((o) => o[0])) + 16,
      height: Math.max(...outer.map((o) => o[1])) - Math.min(...outer.map((o) => o[1])) + 16,
    },
    semanticTags: ["energy", "solar", "strip"],
    root: group(`${id}/strip`, [
      path(`${id}/panel`, [
        { cmd: "M", coords: [outer[0][0], outer[0][1]] },
        { cmd: "L", coords: [outer[1][0], outer[1][1]] },
        { cmd: "L", coords: [outer[2][0], outer[2][1]] },
        { cmd: "L", coords: [outer[3][0], outer[3][1]] },
        { cmd: "Z", coords: [] },
      ], { fill: "@solarSurface", stroke: "@outline", strokeWidth: 4 }),
    ], ["solar"]),
    anchors: [anchor("center", [
      (outer[0][0] + outer[2][0]) / 2,
      (outer[0][1] + outer[2][1]) / 2,
    ])],
    provenance: PROVENANCE,
  };
}

/** The SELECTED module as its own asset — the one individually addressable
 *  cell the choreography emphasizes (the array itself is emitted without
 *  an embedded selection when the plan uses this). */
export function selectedCellAsset(
  id: string,
  p: ArrayParams,
  col: number,
  row: number,
): AssetDefinition {
  const grid = arrayCornerGrid(p);
  const m = moduleCorners(grid, p, col, row);
  return {
    id,
    version: 1,
    viewBox: {
      x: Math.min(m[0][0], m[1][0], m[2][0], m[3][0]) - 8,
      y: Math.min(m[0][1], m[1][1], m[2][1], m[3][1]) - 8,
      width: Math.max(m[0][0], m[1][0], m[2][0], m[3][0]) - Math.min(m[0][0], m[1][0], m[2][0], m[3][0]) + 16,
      height: Math.max(m[0][1], m[1][1], m[2][1], m[3][1]) - Math.min(m[0][1], m[1][1], m[2][1], m[3][1]) + 16,
    },
    semanticTags: ["energy", "solar", "selected-cell"],
    root: group(`${id}/cell`, [
      path(`${id}/surface`, quadCmds(m[0], m[1], m[2], m[3]), { fill: "@solarSurface:dark:0.3" }),
      path(`${id}/grid`, cellGridLines(m, 3, 4), { stroke: "@outline:light:0.55", strokeWidth: 2.5 }),
      path(`${id}/frame`, quadCmds(m[0], m[1], m[2], m[3]), { stroke: "@sunlight", strokeWidth: 6 }),
    ], ["solar"]),
    anchors: [
      anchor("center", [
        (m[0][0] + m[1][0] + m[2][0] + m[3][0]) / 4,
        (m[0][1] + m[1][1] + m[2][1] + m[3][1]) / 4,
      ]),
      anchor("corner-a", m[0]),
    ],
    provenance: PROVENANCE,
  };
}

/** A standalone module (the close-up component) — frame, surface, cell
 *  grid, highlight, mounting clips and terminal anchors. */
export function solarModule(id: string, w = 340, h = 220, cols = 4, rows = 3): AssetDefinition {
  const m: [Vec2, Vec2, Vec2, Vec2] = [[0, 0], [w, 0], [w, h], [0, h]];
  const frame = quadCmds(m[0], m[1], m[2], m[3]);
  const inset = 0.07;
  const s0 = bilinearQuad(m[0], m[1], m[2], m[3], inset, inset);
  const s1 = bilinearQuad(m[0], m[1], m[2], m[3], 1 - inset, inset);
  const s2 = bilinearQuad(m[0], m[1], m[2], m[3], 1 - inset, 1 - inset);
  const s3 = bilinearQuad(m[0], m[1], m[2], m[3], inset, 1 - inset);
  return {
    id,
    version: 1,
    viewBox: { x: -10, y: -10, width: w + 20, height: h + 20 },
    semanticTags: ["energy", "solar", "module"],
    root: group(`${id}/module`, [
      path(`${id}/surface`, quadCmds(s0, s1, s2, s3), { fill: "@solarSurface" }),
      path(`${id}/grid`, cellGridLines([s0, s1, s2, s3], cols, rows), { stroke: "@outline:light:0.55", strokeWidth: 2.5 }),
      path(`${id}/highlight`, quadCmds(
        bilinearQuad(m[0], m[1], m[2], m[3], inset, inset),
        bilinearQuad(m[0], m[1], m[2], m[3], 0.55, inset),
        bilinearQuad(m[0], m[1], m[2], m[3], 0.55, inset + 0.1),
        bilinearQuad(m[0], m[1], m[2], m[3], inset, inset + 0.1),
      ), { fill: "@sky:light:0.5", opacity: 0.4 }),
      path(`${id}/frame`, frame, { stroke: "@outline", strokeWidth: 6 }),
      path(`${id}/clip-l`, [
        { cmd: "M", coords: [-6, h * 0.3] }, { cmd: "L", coords: [2, h * 0.3] },
        { cmd: "L", coords: [2, h * 0.3 + 14] }, { cmd: "L", coords: [-6, h * 0.3 + 14] }, { cmd: "Z", coords: [] },
      ], { fill: "@outline:light:0.5" }),
      path(`${id}/clip-r`, [
        { cmd: "M", coords: [w - 2, h * 0.55] }, { cmd: "L", coords: [w + 6, h * 0.55] },
        { cmd: "L", coords: [w + 6, h * 0.55 + 14] }, { cmd: "L", coords: [w - 2, h * 0.55 + 14] }, { cmd: "Z", coords: [] },
      ], { fill: "@outline:light:0.5" }),
    ], ["solar"]),
    anchors: [
      anchor("term-positive", [w * 0.94, h * 0.08], [1, 0]),
      anchor("term-negative", [w * 0.94, h * 0.92], [1, 0]),
      anchor("center", [w / 2, h / 2]),
    ],
    provenance: PROVENANCE,
  };
}
