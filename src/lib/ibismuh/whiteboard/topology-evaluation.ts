// ---------------------------------------------------------------------------
// WB-02A — binary-mask topology evaluation.
//
// Companion to canonical-thinning.ts: skeletonization quality cannot be
// established by counting remaining foreground pixels — the topology law
// (spec §10) requires components, holes, Euler characteristic, endpoints,
// junction clusters and cycle structure to be measured on BOTH sides of the
// thinning.
//
// CONNECTIVITY CONVENTION (spec §10.1, complementary):
//   - FOREGROUND: 8-connected (diagonals join).
//   - BACKGROUND: 4-connected (edge-adjacency only).
//   - The background OUTSIDE the raster (border-touching background) is the
//     EXTERIOR, not an enclosed hole (spec §10.2).
//   - Neighbors beyond the raster bounds are background — identical to the
//     zero-pad view canonical thinning uses, so mask topology and thinning
//     decisions agree on the same definition everywhere (no mixed
//     connectivity across fixtures, oracle comparisons or graph diagnostics).
//
// GRAPH INTERPRETATION (spec §10.4): endpoint / junction / cycle counts are
//   computed on the 8-NEIGHBOR GRAPH of the binary mask (each pixel a
//   vertex, each adjacent pair an edge). Binary-mask topology (components +
//   holes, the Euler characteristic) is reported SEPARATELY from graph
//   interpretation and the two are never conflated. Junction CLUSTERS group
//   8-adjacent high-degree pixels before counting (a thick or discretized
//   intersection is one semantic junction, not several — spec §10.3).
//
// EULER CHARACTERISTIC (spec §10.2): foreground component count − enclosed
//   hole count. The external background is exterior.
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

/** Foreground components with at most this many pixels count as isolated
 *  (the same ≤4px "tiny" convention trace.ts's componentStats uses). */
export const TOPOLOGY_ISOLATED_PIXEL_MAX = 4;

/** The documented connectivity convention (spec §10.1). */
export const TOPOLOGY_CONNECTIVITY_CONVENTION =
  "foreground 8-connected; background 4-connected; border-touching background is exterior, not an enclosed hole" as const;

export interface TopologyReport {
  foregroundPixels: number;
  /** 8-connected foreground components. */
  foregroundComponents: number;
  /** 4-connected enclosed background holes (exterior excluded). */
  holes: number;
  /** foregroundComponents − holes (spec §10.2). */
  eulerCharacteristic: number;
  /** Foreground pixels with exactly one 8-neighbor (graph interpretation). */
  endpoints: number;
  /** Foreground pixels with three or more 8-neighbors (before clustering). */
  junctionPixels: number;
  /** 8-adjacent junction pixels clustered (Chebyshev-1 union) — the
   *  semantic junction count (spec §10.3). */
  junctionClusters: number;
  /** Foreground components of ≤ TOPOLOGY_ISOLATED_PIXEL_MAX pixels. */
  isolatedComponents: number;
  /** Independent cycles of the 8-neighbor graph: E − V + C. A single
   *  8-connected loop measures 1 regardless of stair-step shape. */
  graphCycleRank: number;
  /** Vertex/edge totals the cycle rank derives from (for evidence). */
  graphVertices: number;
  graphEdges: number;
}

const NEI8: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1],
];

/** Half-neighborhood (N, NE, E, SE): every unordered 8-adjacent pair is
 *  covered by exactly one direction, so edge counting double-counts nothing. */
const HALF_NEI: ReadonlyArray<readonly [number, number]> = [
  [0, -1], [1, -1], [1, 0], [1, 1],
];

/** Full topology report of a binary mask (values 0/1; any nonzero counts as
 *  foreground). Pure — reads the mask, never mutates it. */
export function describeTopology(mask: Uint8Array, w: number, h: number): TopologyReport {
  let foregroundPixels = 0;
  const degree = new Uint8Array(mask.length);
  const junctionIdx: number[] = [];
  let endpoints = 0;
  let junctionPixels = 0;

  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      foregroundPixels++;
      let d = 0;
      for (const [dx, dy] of NEI8) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (mask[ny * w + nx]) d++;
      }
      degree[i] = d;
      if (d === 1) endpoints++;
      if (d >= 3) {
        junctionPixels++;
        junctionIdx.push(i);
      }
    }
  }

  // --- 8-connected foreground components (iterative flood fill) -----------
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  let foregroundComponents = 0;
  let isolatedComponents = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    foregroundComponents++;
    let size = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of NEI8) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (mask[j] && !seen[j]) {
          seen[j] = 1;
          stack.push(j);
        }
      }
    }
    if (size <= TOPOLOGY_ISOLATED_PIXEL_MAX) isolatedComponents++;
  }

  // --- 4-connected background: exterior flood from the border, the rest
  //     clusters into enclosed holes ----------------------------------------
  const bgSeen = new Uint8Array(mask.length);
  const bgStack: number[] = [];
  for (let x = 0; x < w; x++) {
    if (!mask[x] && !bgSeen[x]) { bgSeen[x] = 1; bgStack.push(x); }
    const bottom = (h - 1) * w + x;
    if (!mask[bottom] && !bgSeen[bottom]) { bgSeen[bottom] = 1; bgStack.push(bottom); }
  }
  for (let y = 0; y < h; y++) {
    const left = y * w;
    if (!mask[left] && !bgSeen[left]) { bgSeen[left] = 1; bgStack.push(left); }
    const right = y * w + w - 1;
    if (!mask[right] && !bgSeen[right]) { bgSeen[right] = 1; bgStack.push(right); }
  }
  while (bgStack.length > 0) {
    const i = bgStack.pop() as number;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0 && !mask[i - 1] && !bgSeen[i - 1]) { bgSeen[i - 1] = 1; bgStack.push(i - 1); }
    if (x < w - 1 && !mask[i + 1] && !bgSeen[i + 1]) { bgSeen[i + 1] = 1; bgStack.push(i + 1); }
    if (y > 0 && !mask[i - w] && !bgSeen[i - w]) { bgSeen[i - w] = 1; bgStack.push(i - w); }
    if (y < h - 1 && !mask[i + w] && !bgSeen[i + w]) { bgSeen[i + w] = 1; bgStack.push(i + w); }
  }
  let holes = 0;
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] || bgSeen[start]) continue;
    holes++;
    bgStack.push(start);
    bgSeen[start] = 1;
    while (bgStack.length > 0) {
      const i = bgStack.pop() as number;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && !mask[i - 1] && !bgSeen[i - 1]) { bgSeen[i - 1] = 1; bgStack.push(i - 1); }
      if (x < w - 1 && !mask[i + 1] && !bgSeen[i + 1]) { bgSeen[i + 1] = 1; bgStack.push(i + 1); }
      if (y > 0 && !mask[i - w] && !bgSeen[i - w]) { bgSeen[i - w] = 1; bgStack.push(i - w); }
      if (y < h - 1 && !mask[i + w] && !bgSeen[i + w]) { bgSeen[i + w] = 1; bgStack.push(i + w); }
    }
  }

  // --- junction clusters: union 8-adjacent junction pixels (Chebyshev-1) --
  // Union-find over the junction pixel list, keyed by mask index.
  const parent = new Map<number, number>();
  const find = (i: number): number => {
    let root = i;
    while (parent.get(root) !== root) root = parent.get(root) as number;
    let cur = i;
    while (parent.get(cur) !== root) {
      const next = parent.get(cur) as number;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  for (const i of junctionIdx) parent.set(i, i);
  for (const i of junctionIdx) {
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of NEI8) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (j === i || !parent.has(j)) continue;
      const ri = find(i);
      const rj = find(j);
      if (ri !== rj) parent.set(ri, rj);
    }
  }
  let junctionClusters = 0;
  for (const i of junctionIdx) if (find(i) === i) junctionClusters++;

  // --- 8-neighbor graph edges (half-neighborhood, no double counting) -----
  let graphEdges = 0;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const i = row + x;
      if (!mask[i]) continue;
      for (const [dx, dy] of HALF_NEI) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (mask[ny * w + nx]) graphEdges++;
      }
    }
  }

  const graphVertices = foregroundPixels;
  // E − V + C summed over components = independent cycles (0 for trees).
  const graphCycleRank = graphEdges - graphVertices + foregroundComponents;

  return {
    foregroundPixels,
    foregroundComponents,
    holes,
    eulerCharacteristic: foregroundComponents - holes,
    endpoints,
    junctionPixels,
    junctionClusters,
    isolatedComponents,
    graphCycleRank,
    graphVertices,
    graphEdges,
  };
}
