// ---------------------------------------------------------------------------
// WB-02B — JUNCTION CONTRACTION (spec §8).
//
// A thick or irregular intersection thins into SEVERAL adjacent high-degree
// pixels (the house measures 15 junction pixels in 8 clusters under Guo–Hall
// before contraction). Contracting the CONNECTED junction candidates into
// one junction REGION — with a representative position, boundary ports and
// preserved component identity — gives the downstream traversal one stable
// semantic junction instead of a scatter of degree-3 pixels.
//
// PRESERVATION LAW (spec §8): the contraction preserves
//   - the incoming/outgoing arms (each arm keeps its own port),
//   - the boundary connection points (the port points are real skeleton
//     pixels on the region boundary, not projected centroids),
//   - the source-mask support (every region pixel IS skeleton ink),
//   - the component identity (a region never spans two components).
// The representative is a MEMBER pixel (nearest to the centroid, ties by
// lowest vertex id) — never an off-ink centroid — so no path is moved
// outside the original ink and no arm is shortened by contraction alone
// (spec §8: "do not replace the entire junction with an arbitrary
// centroid").
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

import type { SkeletonGraph, SGPoint } from "./graph";

export interface JunctionPort {
  id: string;
  /** The boundary pixel: the junction-side endpoint of the connecting edge
   *  (a real skeleton pixel on the region boundary). */
  point: SGPoint;
  /** Unit tangent pointing OUT of the junction along the arm (representative
   *  → first outer pixel). Coarse by design: continuation (§10) re-estimates
   *  tangents over a bounded arc-length window. */
  tangent: SGPoint;
  /** The canonical edge identity (`a:b`) connecting this region to the arm. */
  connectedEdgeId: string;
  /** The boundary vertex id (the junction-side edge endpoint). */
  vertexId: number;
  /** The first OUTER vertex id (the arm's first non-region pixel). */
  outerVertexId: number;
}

export interface SkeletonJunction {
  id: string;
  /** Every member pixel of the contracted region (skeleton ink). */
  pixels: SGPoint[];
  vertexIds: number[];
  /** A member pixel (nearest-centroid, ties by lowest vertex id). */
  representative: SGPoint;
  ports: JunctionPort[];
  componentId: number;
}

export interface JunctionContraction {
  junctions: SkeletonJunction[];
  /** Vertex id → junction id for every contracted vertex. */
  junctionOfVertex: Map<number, string>;
  /** Vertex ids consumed by junction regions (boundary for traversal). */
  junctionVertexIds: Set<number>;
  /** Internal edges (both endpoints inside one region) — counted, and
   *  traversed by NO chain (the region owns them). */
  internalEdgeIds: number[];
}

export const JUNCTION_CONTRACTION_VERSION = "wb02b-junction-contraction-1.0.0";

function unit(dx: number, dy: number): SGPoint {
  const l = Math.hypot(dx, dy);
  return l === 0 ? { x: 0, y: 0 } : { x: dx / l, y: dy / l };
}

/** Contract connected junction candidates (degree ≥ 3 vertices, joined by
 *  graph edges) into junction regions. Pure + deterministic. */
export function contractJunctions(graph: SkeletonGraph): JunctionContraction {
  const { vertices, edges, adjacency, componentOfVertex } = graph;
  const vertexById = new Map<number, (typeof vertices)[number]>();
  for (const v of vertices) vertexById.set(v.id, v);

  // Union-find over junction-candidate vertices connected by an edge.
  const candidates = vertices.filter((v) => v.degree >= 3);
  const parent = new Map<number, number>();
  for (const v of candidates) parent.set(v.id, v.id);
  const find = (i: number): number => {
    let root = i;
    for (;;) {
      const p = parent.get(root) as number;
      if (p === root) break;
      root = p;
    }
    let cur = i;
    while (cur !== root) {
      const next = parent.get(cur) as number;
      parent.set(cur, root);
      cur = next;
    }
    return root;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(Math.max(ra, rb), Math.min(ra, rb));
  };

  const internalEdgeIds: number[] = [];
  for (const e of edges) {
    const aIsJunction = parent.has(e.a);
    const bIsJunction = parent.has(e.b);
    if (aIsJunction && bIsJunction) {
      internalEdgeIds.push(e.id);
      union(e.a, e.b);
    }
  }

  // Assemble regions (members sorted by vertex id — deterministic).
  const regions = new Map<number, number[]>();
  for (const v of candidates) {
    const root = find(v.id);
    const list = regions.get(root) ?? [];
    list.push(v.id);
    regions.set(root, list);
  }
  const regionRoots = [...regions.keys()].sort((a, b) => a - b);

  const junctions: SkeletonJunction[] = [];
  const junctionOfVertex = new Map<number, string>();
  const junctionVertexIds = new Set<number>();

  for (const root of regionRoots) {
    const memberIds = (regions.get(root) ?? []).sort((a, b) => a - b);
    const members = memberIds.map((id) => vertexById.get(id) as (typeof vertices)[number]);
    // Representative: member pixel nearest the centroid, ties by lowest id.
    let cx = 0;
    let cy = 0;
    for (const m of members) {
      cx += m.x;
      cy += m.y;
    }
    cx /= members.length;
    cy /= members.length;
    let rep = members[0];
    let bestD = Infinity;
    for (const m of members) {
      const d = (m.x - cx) * (m.x - cx) + (m.y - cy) * (m.y - cy);
      if (d < bestD - 1e-12) {
        bestD = d;
        rep = m;
      }
    }

    const junctionId = `jn-${root}`;
    const ports: JunctionPort[] = [];
    for (const id of memberIds) {
      for (const eid of adjacency.get(id) ?? []) {
        const e = edges[eid];
        const other = e.a === id ? e.b : e.a;
        if (parent.has(other)) continue; // internal edge — the region owns it
        const outer = vertexById.get(other) as (typeof vertices)[number];
        const boundary = vertexById.get(id) as (typeof vertices)[number];
        ports.push({
          id: `${junctionId}-p${ports.length}`,
          point: { x: boundary.x, y: boundary.y },
          tangent: unit(outer.x - rep.x, outer.y - rep.y),
          connectedEdgeId: e.key,
          vertexId: id,
          outerVertexId: other,
        });
      }
    }
    // Ports sorted by boundary vertex id then edge key — deterministic.
    ports.sort((a, b) => a.vertexId - b.vertexId || (a.connectedEdgeId < b.connectedEdgeId ? -1 : 1));

    junctions.push({
      id: junctionId,
      pixels: members.map((m) => ({ x: m.x, y: m.y })),
      vertexIds: memberIds,
      representative: { x: rep.x, y: rep.y },
      ports,
      componentId: componentOfVertex.get(memberIds[0]) as number,
    });
    for (const id of memberIds) {
      junctionOfVertex.set(id, junctionId);
      junctionVertexIds.add(id);
    }
  }

  return { junctions, junctionOfVertex, junctionVertexIds, internalEdgeIds };
}
