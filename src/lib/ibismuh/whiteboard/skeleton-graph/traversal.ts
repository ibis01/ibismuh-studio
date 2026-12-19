// ---------------------------------------------------------------------------
// WB-02B — EDGE TRAVERSAL (spec §9).
//
// UNDIRECTED EDGE VISITATION with canonical identities: every graph edge is
// visited EXACTLY ONCE, whichever direction the walk encounters it (the
// canonical `a:b` key and numeric id from graph.ts are direction-free).
//
// TRAVERSAL ORDER (spec §9):
//   1. endpoint-originating chains (degree-1 vertices, row-major);
//   2. junction-originating residual chains (ports whose edge is still
//      unvisited — chains between two junction regions, ring arcs attached
//      to a junction, port-to-port bridges);
//   3. remaining closed loops (pure degree-2 cycles, row-major start);
//   4. isolated components (degree-0 vertices — NEVER deleted, spec §7).
//
// THE ACCOUNTING LAW (spec §9): every certified skeleton edge must be
// accounted for; the result reports any unvisited edges, and no edge is
// silently marked visited and then discarded without a recorded reason.
// The only edges a chain does NOT carry are the junction regions' INTERNAL
// edges (both endpoints inside one contracted region) — they are owned by
// the region itself and reported as `internalEdgeIds` with that stated
// reason, never dropped silently.
//
// Walk law: a chain never passes THROUGH a junction region — it ends at
// the boundary pixel (the port), leaving the region's other arms to their
// own chains (the same pen physics the production walk applies to junction
// pixels). Deterministic: row-major iteration, lowest-edge-id choice at
// every step, tie-free.
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

import type { SkeletonGraph, SGPoint } from "./graph";
import type { JunctionContraction } from "./junction";

export type ChainKind = "endpoint-chain" | "junction-chain" | "loop" | "isolated";

export interface ExtractedChain {
  id: string;
  kind: ChainKind;
  /** Pen-ordered points (raster px). For a loop, first == last (the closure
   *  point). For an isolated vertex, the single pixel. */
  points: SGPoint[];
  vertexIds: number[];
  /** Every graph edge this chain accounts for (numeric ids, pen order). */
  edgeIds: number[];
  componentId: number;
  startPortId?: string;
  endPortId?: string;
}

export interface TraversalResult {
  chains: ExtractedChain[];
  /** Edge ids no chain accounts for — MUST be empty; reported honestly
   *  when not (spec §9: report, never conceal). */
  unvisitedEdgeIds: number[];
  /** Region-internal edges (both endpoints inside one junction region) —
   *  owned by the region, recorded with that reason (spec §9). */
  internalEdgeIds: number[];
  counts: { endpointChains: number; junctionChains: number; loops: number; isolated: number };
}

export const TRAVERSAL_VERSION = "wb02b-traversal-1.0.0";

export function traverseGraph(graph: SkeletonGraph, contraction: JunctionContraction): TraversalResult {
  const { vertices, edges, adjacency, componentOfVertex } = graph;
  const vertexById = new Map<number, (typeof vertices)[number]>();
  for (const v of vertices) vertexById.set(v.id, v);
  const keyToEdge = new Map<string, (typeof edges)[number]>();
  for (const e of edges) keyToEdge.set(e.key, e);
  const portByEdgeKey = new Map<string, string>();
  for (const jn of contraction.junctions) {
    for (const port of jn.ports) portByEdgeKey.set(port.connectedEdgeId, port.id);
  }

  const visited = new Uint8Array(edges.length);
  for (const eid of contraction.internalEdgeIds) visited[eid] = 1; // region-owned, recorded above

  const isJunctionVertex = (id: number): boolean => contraction.junctionVertexIds.has(id);

  /** One deterministic walk: from `startId`, optionally forced through
   *  `firstEdgeId` (the pass-2 port edge), then always the lowest unvisited
   *  edge id. Stops at junction boundary pixels (with the arrival port),
   *  at structural endpoints, or when the walk closes onto its start. */
  const walk = (
    startId: number,
    kind: ChainKind,
    opts: { firstEdgeId?: number; startPortId?: string } = {}
  ): ExtractedChain => {
    const sv = vertexById.get(startId) as (typeof vertices)[number];
    const points: SGPoint[] = [{ x: sv.x, y: sv.y }];
    const vertexIds: number[] = [startId];
    const edgeIds: number[] = [];
    let endPortId: string | undefined;
    let cur = startId;
    let forced = opts.firstEdgeId;
    for (;;) {
      let eid: number;
      if (forced !== undefined) {
        eid = forced;
        forced = undefined;
        if (visited[eid]) break; // defensive — never re-visit
      } else {
        let found = -1;
        for (const cand of adjacency.get(cur) ?? []) {
          if (!visited[cand]) {
            found = cand;
            break;
          }
        }
        if (found < 0) break;
        eid = found;
      }
      visited[eid] = 1;
      edgeIds.push(eid);
      const e = edges[eid];
      const next = e.a === cur ? e.b : e.a;
      const nv = vertexById.get(next) as (typeof vertices)[number];
      points.push({ x: nv.x, y: nv.y });
      vertexIds.push(next);
      cur = next;
      if (isJunctionVertex(next)) {
        endPortId = portByEdgeKey.get(e.key);
        break; // the pen lifts at the junction boundary — arms keep their own chains
      }
    }
    const closed =
      points.length > 1 && points[0].x === points[points.length - 1].x && points[0].y === points[points.length - 1].y;
    return {
      id: "",
      kind: closed && kind !== "isolated" ? "loop" : kind,
      points,
      vertexIds,
      edgeIds,
      componentId: componentOfVertex.get(startId) as number,
      startPortId: opts.startPortId,
      endPortId,
    };
  };

  const chains: ExtractedChain[] = [];

  // --- pass 1: endpoint-originating chains (spec §9.1) -----------------------
  for (const v of vertices) {
    if (v.kind !== "endpoint" || isJunctionVertex(v.id)) continue;
    if ((adjacency.get(v.id) ?? []).every((eid) => visited[eid])) continue;
    chains.push(walk(v.id, "endpoint-chain"));
  }

  // --- pass 2: junction-originating residual chains (spec §9.2) --------------
  for (const jn of contraction.junctions) {
    for (const port of jn.ports) {
      const portEdge = keyToEdge.get(port.connectedEdgeId);
      if (!portEdge || visited[portEdge.id]) continue;
      chains.push(walk(port.vertexId, "junction-chain", { firstEdgeId: portEdge.id, startPortId: port.id }));
    }
  }

  // --- pass 3: remaining closed loops (spec §9.3) ----------------------------
  for (const v of vertices) {
    if ((adjacency.get(v.id) ?? []).some((eid) => !visited[eid])) {
      chains.push(walk(v.id, "loop"));
    }
  }

  // --- pass 4: isolated components (spec §9.4) --------------------------------
  for (const v of vertices) {
    if (v.kind !== "isolated") continue;
    chains.push({
      id: "",
      kind: "isolated",
      points: [{ x: v.x, y: v.y }],
      vertexIds: [v.id],
      edgeIds: [],
      componentId: componentOfVertex.get(v.id) as number,
    });
  }

  // Deterministic chain ids in traversal order.
  chains.forEach((c, i) => {
    c.id = `ch-${String(i).padStart(4, "0")}`;
  });

  const unvisitedEdgeIds: number[] = [];
  for (const e of edges) if (!visited[e.id]) unvisitedEdgeIds.push(e.id);

  return {
    chains,
    unvisitedEdgeIds,
    internalEdgeIds: [...contraction.internalEdgeIds],
    counts: {
      endpointChains: chains.filter((c) => c.kind === "endpoint-chain").length,
      junctionChains: chains.filter((c) => c.kind === "junction-chain").length,
      loops: chains.filter((c) => c.kind === "loop").length,
      isolated: chains.filter((c) => c.kind === "isolated").length,
    },
  };
}
