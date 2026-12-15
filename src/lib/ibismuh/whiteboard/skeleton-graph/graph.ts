// ---------------------------------------------------------------------------
// WB-02B — skeleton GRAPH CONSTRUCTION (spec §7).
//
// The junction-aware reconstruction foundation: the skeleton raster becomes
// an UNDIRECTED GRAPH whose vertices are skeleton pixels (or, after
// contraction, junction regions) and whose edges are valid skeleton
// adjacency. Everything downstream — junction contraction, traversal,
// continuation, extraction — consumes this graph and ONLY this graph, so
// one deterministic edge-identity law covers the whole pipeline.
//
// VERTEX DEGREE CLASSIFICATION (spec §7):
//   degree 0  → isolated component (NEVER auto-deleted: small isolated
//               features may be meaningful punctuation, diagram dots or
//               fine illustration details — spec §7.9)
//   degree 1  → endpoint
//   degree 2  → chain interior
//   degree ≥3 → junction candidate
//
// DIAGONAL SUPPRESSION LAW (spec §7.2 — "suppress a redundant diagonal ONLY
// when an existing orthogonal connection preserves connectivity"): a
// diagonal edge between p and q is suppressed exactly when at least one of
// the two common orthogonal corners of the p/q unit square is foreground —
// an orthogonal p→corner→q path then already exists, so the diagonal adds
// only a spurious parallel connection (a phantom cycle on every straight
// 2px-wide band and every L corner). A pure 1px staircase diagonal has NO
// orthogonal bridge and keeps its diagonals — the thin-linework class
// survives intact. The suppression never disconnects: the bridge path
// itself remains.
//
// EDGE IDENTITY (spec §7.3): edges are collected by a row-major scan over
// the half-neighborhood (N, NE, E, SE) of each foreground pixel, so every
// unordered adjacent pair is discovered exactly once and the insertion
// order — hence the numeric edge id and the `a:b` canonical key (a < b
// vertex ids) — is a pure function of the mask bytes. The SAME edge has
// ONE identity regardless of traversal direction (spec §9).
//
// COMPLEXITY: O(pixels × 4) neighbor probes + O(pixels) flood fills —
// linear in the raster; no all-pairs search (spec §17.5).
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

export interface SGPoint {
  x: number;
  y: number;
}

export type SkeletonVertexKind = "isolated" | "endpoint" | "chain" | "junction";

export interface SkeletonVertex {
  /** Vertex id == the pixel's raster index (y * w + x). */
  id: number;
  x: number;
  y: number;
  degree: number;
  kind: SkeletonVertexKind;
  /** Adjacent edge ids, ascending — deterministic. */
  edgeIds: number[];
}

export interface SkeletonEdge {
  id: number;
  /** Canonical identity `a:b` with a < b (vertex ids). One identity per
   *  undirected edge, regardless of traversal direction (spec §9). */
  key: string;
  a: number;
  b: number;
  kind: "orthogonal" | "diagonal";
}

export interface GraphComponent {
  id: number;
  /** Sorted vertex ids of the 8-connected (post-suppression) component. */
  vertexIds: number[];
}

export interface SkeletonGraph {
  w: number;
  h: number;
  /** Foreground pixel count == vertex count. */
  pixels: number;
  vertices: SkeletonVertex[];
  edges: SkeletonEdge[];
  /** Vertex id → adjacent edge ids (ascending). */
  adjacency: Map<number, number[]>;
  /** Vertex id → graph component id (post-suppression connectivity). */
  componentOfVertex: Map<number, number>;
  components: GraphComponent[];
  /** Diagonal adjacencies suppressed by the orthogonal-bridge law. */
  suppressedDiagonals: number;
  /** Independent cycles of the graph: E − V + C. */
  cycleRank: number;
}

const HALF_NEI: ReadonlyArray<readonly [number, number]> = [
  [0, -1], // N  — orthogonal
  [1, -1], // NE — diagonal
  [1, 0], //  E  — orthogonal
  [1, 1], //  SE — diagonal
];

export const SKELETON_GRAPH_VERSION = "wb02b-skeleton-graph-1.0.0";

/** Build the undirected skeleton graph (spec §7). The input mask is read
 *  only; any nonzero value counts as foreground. Pure + deterministic. */
export function buildSkeletonGraph(
  skel: Uint8Array,
  w: number,
  h: number,
  options: { suppressRedundantDiagonals?: boolean } = {}
): SkeletonGraph {
  const suppress = options.suppressRedundantDiagonals ?? true;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
    throw new Error(`skeleton-graph: width/height must be positive integers (got ${w} × ${h})`);
  }
  if (skel.length !== w * h) {
    throw new Error(`skeleton-graph: mask length ${skel.length} does not match ${w} × ${h}`);
  }

  const isFg = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < w && y < h && skel[y * w + x] !== 0;

  const vertices: SkeletonVertex[] = [];
  const vertexById = new Map<number, SkeletonVertex>();
  let pixels = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!skel[i]) continue;
      pixels++;
      const v: SkeletonVertex = { id: i, x, y, degree: 0, kind: "isolated", edgeIds: [] };
      vertices.push(v);
      vertexById.set(i, v);
    }
  }

  const edges: SkeletonEdge[] = [];
  const adjacency = new Map<number, number[]>();
  let suppressedDiagonals = 0;
  const addEdge = (a: number, b: number, kind: SkeletonEdge["kind"]): void => {
    const va = vertexById.get(a) as SkeletonVertex;
    const vb = vertexById.get(b) as SkeletonVertex;
    const edge: SkeletonEdge = {
      id: edges.length,
      key: `${Math.min(a, b)}:${Math.max(a, b)}`,
      a: Math.min(a, b),
      b: Math.max(a, b),
      kind,
    };
    edges.push(edge);
    va.edgeIds.push(edge.id);
    vb.edgeIds.push(edge.id);
    va.degree++;
    vb.degree++;
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a)?.push(edge.id);
    adjacency.get(b)?.push(edge.id);
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!skel[i]) continue;
      for (const [dx, dy] of HALF_NEI) {
        const nx = x + dx;
        const ny = y + dy;
        if (!isFg(nx, ny)) continue;
        const diagonal = dx !== 0 && dy !== 0;
        if (diagonal && suppress) {
          // The two common orthogonal corners of the p/q unit square.
          // NE (dx=1,dy=-1): corners (x+1,y) and (x,y-1).
          // SE (dx=1,dy=+1): corners (x+1,y) and (x,y+1).
          const c1x = x + 1;
          const c2y = y + dy;
          if (isFg(c1x, y) || isFg(x, c2y)) {
            suppressedDiagonals++;
            continue; // an orthogonal bridge already preserves connectivity
          }
        }
        addEdge(i, ny * w + nx, diagonal ? "diagonal" : "orthogonal");
      }
    }
  }

  for (const v of vertices) {
    v.edgeIds.sort((a, b) => a - b);
    v.kind = v.degree === 0 ? "isolated" : v.degree === 1 ? "endpoint" : v.degree === 2 ? "chain" : "junction";
  }
  for (const list of adjacency.values()) list.sort((a, b) => a - b);

  // Components over the POST-suppression edges (the suppression law keeps
  // every pair connected through its bridge, so component identity matches
  // the raw 8-connected skeleton — pinned by the battery).
  const componentOfVertex = new Map<number, number>();
  const components: GraphComponent[] = [];
  const stack: number[] = [];
  for (const v of vertices) {
    if (componentOfVertex.has(v.id)) continue;
    const cid = components.length;
    const memberIds: number[] = [];
    componentOfVertex.set(v.id, cid);
    stack.push(v.id);
    while (stack.length > 0) {
      const cur = stack.pop() as number;
      memberIds.push(cur);
      for (const eid of adjacency.get(cur) ?? []) {
        const e = edges[eid];
        const other = e.a === cur ? e.b : e.a;
        if (!componentOfVertex.has(other)) {
          componentOfVertex.set(other, cid);
          stack.push(other);
        }
      }
    }
    memberIds.sort((a, b) => a - b);
    components.push({ id: cid, vertexIds: memberIds });
  }

  const cycleRank = edges.length - vertices.length + components.length;

  return {
    w,
    h,
    pixels,
    vertices,
    edges,
    adjacency,
    componentOfVertex,
    components,
    suppressedDiagonals,
    cycleRank,
  };
}
