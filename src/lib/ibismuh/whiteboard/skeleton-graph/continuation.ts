// ---------------------------------------------------------------------------
// WB-02B — JUNCTION CONTINUATION + STROKE ASSEMBLY (spec §10).
//
// A human draws a T's crossbar as ONE stroke through the junction and an X
// as TWO; the raw chains lift at every junction boundary. Continuation
// decides WHICH chains join through a junction region — justified by the
// source geometry, never forced:
//
//   - tangents are estimated over a BOUNDED ARC-LENGTH neighborhood (not a
//     single adjacent pixel — spec §10), walking into each chain up to
//     `tangentWindowPx` arc length;
//   - continuity = dot(u, v) for the normalized incoming direction u
//     (arriving at the junction) and outgoing direction v (leaving along
//     the other arm);
//   - a pair joins ONLY when continuity ≥ minContinuity AND the choice is
//     unambiguous (the margin over the runner-up ≥ ambiguityMargin);
//   - AMBIGUOUS JUNCTIONS PRESERVE SEPARATE BRANCHES (spec §10): a Y's stem
//     faces two ~equally-continuous arms → no join; a plus-junction's four
//     perpendicular arms → no join. Drawing continuity never overrides
//     topology correctness;
//   - every candidate pair is evaluated against the §10 gates: valid graph
//     connectivity (same component), original-mask support (the junction
//     hop boundary→representative→boundary must stay on ink when a mask
//     oracle is supplied), no lost essential arm (each port joins at most
//     once), no unintended new branch (the join adds no off-ink geometry),
//     no invalid component merge. Rejections are recorded with reasons.
//
// ASSEMBLY: chains + accepted pairs form strokes (each chain endpoint has
// degree ≤ 2 across chain+pair links, so every stroke is a simple path or
// a closed cycle). The junction representative pixel is inserted at each
// pair crossing — the stroke keeps a real ink pixel of the region instead
// of an arbitrary centroid (spec §8).
//
// PURE module law: no fs, no DB, no network, no imports.
// ---------------------------------------------------------------------------

import type { SkeletonGraph } from "./graph";
import type { JunctionContraction } from "./junction";
import type { ExtractedChain, TraversalResult } from "./traversal";

export interface ContinuationOptions {
  /** Arc-length (px) of the tangent-estimation window per chain end. */
  tangentWindowPx?: number;
  /** Minimum dot(u,v) for a pair to join. 0.5 ≈ 60°. */
  minContinuity?: number;
  /** Best-vs-runner-up margin below which the choice counts as ambiguous
   *  (and the junction keeps separate branches). */
  ambiguityMargin?: number;
  /** Optional ink oracle (the source mask) for the original-mask-support
   *  gate on junction hops. Absent = the gate is evaluated graph-level
   *  only and the receipt says so. */
  isInk?: (x: number, y: number) => boolean;
}

export interface ContinuationPair {
  junctionId: string;
  chainA: string;
  chainB: string;
  portA: string;
  portB: string;
  /** dot(u, v) of the joined directions. */
  continuity: number;
  reason: string;
}

export interface ContinuationRejection {
  junctionId: string;
  chainA: string;
  chainB: string;
  continuity: number;
  reason: string;
}

export interface ContinuationPlan {
  pairs: ContinuationPair[];
  unpairedPorts: Array<{ junctionId: string; portId: string; chainId: string; reason: string }>;
  rejected: ContinuationRejection[];
  options: Required<Omit<ContinuationOptions, "isInk">> & { maskSupportGate: boolean };
}

export interface PlannedStroke {
  id: string;
  /** Pen-ordered geometry (raster px). For closed strokes first == last. */
  points: Array<{ x: number; y: number }>;
  chainIds: string[];
  /** True when the stroke closes onto its own start (a preserved cycle). */
  closed: boolean;
  /** Junction crossings (id + representative pixel), pen-ordered. */
  junctionCrossings: Array<{ junctionId: string; at: { x: number; y: number } }>;
  componentId: number;
  kinds: ExtractedChain["kind"][];
}

export const CONTINUATION_VERSION = "wb02b-continuation-1.0.0";

/** Arc-length-bounded tangent at one chain end (spec §10). `fromStart`
 *  selects the chain's start (port side) or end. The first `skipPx` of arc
 *  length at the junction boundary are SKIPPED — the region-adjacent pixels
 *  wiggle (the thinning discretization), and a tangent measured over them
 *  tilts enough to pair perpendicular arms. The tangent is then measured
 *  over the next `windowPx` of arc length. */
function endTangent(points: Array<{ x: number; y: number }>, fromStart: boolean, windowPx: number, skipPx = 2): { x: number; y: number } | null {
  const n = points.length;
  if (n < 2) return null;
  const dir = fromStart ? 1 : -1;
  const start = fromStart ? 0 : n - 1;
  // advance past the boundary wiggle
  let acc = 0;
  let s = start;
  while (s + dir >= 0 && s + dir < n && acc < skipPx) {
    const next = s + dir;
    acc += Math.hypot(points[next].x - points[s].x, points[next].y - points[s].y);
    s = next;
  }
  // measure over the window
  let wacc = 0;
  let e = s;
  while (e + dir >= 0 && e + dir < n && wacc < windowPx) {
    const next = e + dir;
    wacc += Math.hypot(points[next].x - points[e].x, points[next].y - points[e].y);
    e = next;
  }
  if (s === start && e === start) return null;
  const a = points[s];
  const b = points[e];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l = Math.hypot(dx, dy);
  return l === 0 ? null : { x: dx / l, y: dy / l };
}

function hopOnInk(
  a: { x: number; y: number },
  b: { x: number; y: number },
  isInk: (x: number, y: number) => boolean
): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
  for (let k = 0; k <= n; k++) {
    const x = Math.round(a.x + ((b.x - a.x) * k) / n);
    const y = Math.round(a.y + ((b.y - a.y) * k) / n);
    if (!isInk(x, y)) return false;
  }
  return true;
}

/** Decide which chains join through each junction (spec §10). Pure +
 *  deterministic: junctions and ports in id order, pairs by score then id. */
export function planContinuation(
  graph: SkeletonGraph,
  contraction: JunctionContraction,
  traversal: TraversalResult,
  options: ContinuationOptions = {}
): ContinuationPlan {
  const tangentWindowPx = options.tangentWindowPx ?? 6;
  const minContinuity = options.minContinuity ?? 0.5;
  const ambiguityMargin = options.ambiguityMargin ?? 0.2;
  const isInk = options.isInk;

  /** portId → { chain, fromStart } */
  const endByPort = new Map<string, { chain: ExtractedChain; fromStart: boolean }>();
  for (const c of traversal.chains) {
    if (c.startPortId) endByPort.set(c.startPortId, { chain: c, fromStart: true });
    if (c.endPortId) endByPort.set(c.endPortId, { chain: c, fromStart: false });
  }

  const pairs: ContinuationPair[] = [];
  const rejected: ContinuationRejection[] = [];
  const unpairedPorts: ContinuationPlan["unpairedPorts"] = [];

  for (const jn of contraction.junctions) {
    const portIds = jn.ports.map((p) => p.id).sort((a, b) => (a < b ? -1 : 1));
    interface Candidate {
      a: string;
      b: string;
      score: number;
    }
    const candidates: Candidate[] = [];
    for (let i = 0; i < portIds.length; i++) {
      for (let j = i + 1; j < portIds.length; j++) {
        const ea = endByPort.get(portIds[i]);
        const eb = endByPort.get(portIds[j]);
        if (!ea || !eb) continue;
        if (ea.chain.id === eb.chain.id) {
          // A chain returning to ITS OWN junction (a ring arc): pair its two
          // ports only when the arc is still open — an already-closed arc
          // would be double-closed by the join.
          const pts = ea.chain.points;
          const selfClosed = pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y;
          if (selfClosed) continue;
        }
        const ta = endTangent(ea.chain.points, ea.fromStart, tangentWindowPx);
        const tb = endTangent(eb.chain.points, eb.fromStart, tangentWindowPx);
        if (!ta || !tb) continue;
        // Incoming direction at the junction along A = −outward_A; outgoing
        // along B = outward_B. Straight-through ⇒ dot ≈ 1.
        const score = -(ta.x * tb.x + ta.y * tb.y);
        candidates.push({ a: portIds[i], b: portIds[j], score });
      }
    }

    // Per-port best and runner-up (ambiguity gate, spec §10).
    const bestByPort = new Map<string, { best: number; second: number }>();
    for (const c of candidates) {
      for (const p of [c.a, c.b]) {
        const rec = bestByPort.get(p) ?? { best: -Infinity, second: -Infinity };
        if (c.score > rec.best) {
          rec.second = rec.best;
          rec.best = c.score;
        } else if (c.score > rec.second) {
          rec.second = c.score;
        }
        bestByPort.set(p, rec);
      }
    }
    const ambiguous = (p: string): boolean => {
      const rec = bestByPort.get(p);
      if (!rec) return false;
      if (rec.second === -Infinity) return false;
      return rec.best - rec.second < ambiguityMargin;
    };

    const used = new Set<string>();
    const ordered = candidates.sort(
      (x, y) => y.score - x.score || (x.a < y.a ? -1 : 1) || (x.b < y.b ? -1 : 1)
    );
    for (const c of ordered) {
      if (used.has(c.a) || used.has(c.b)) continue;
      const ea = endByPort.get(c.a) as { chain: ExtractedChain; fromStart: boolean };
      const eb = endByPort.get(c.b) as { chain: ExtractedChain; fromStart: boolean };
      const reject = (reason: string): void => {
        rejected.push({ junctionId: jn.id, chainA: ea.chain.id, chainB: eb.chain.id, continuity: c.score, reason });
      };
      if (c.score < minContinuity) {
        reject(`continuity ${c.score.toFixed(3)} < minContinuity ${minContinuity} — the branches stay separate`);
        continue;
      }
      if (ambiguous(c.a) || ambiguous(c.b)) {
        reject("ambiguous junction — the runner-up continuation is within the ambiguity margin; separate branches preserved (spec §10)");
        continue;
      }
      if (ea.chain.componentId !== eb.chain.componentId) {
        reject("invalid component merge — the chains belong to different skeleton components");
        continue;
      }
      if (isInk) {
        const boundaryA = jn.ports.find((p) => p.id === c.a)?.point;
        const boundaryB = jn.ports.find((p) => p.id === c.b)?.point;
        if (
          boundaryA && boundaryB &&
          (!hopOnInk(boundaryA, jn.representative, isInk) || !hopOnInk(jn.representative, boundaryB, isInk))
        ) {
          reject("original-mask support — the junction hop leaves the source ink; separate branches preserved");
          continue;
        }
      }
      used.add(c.a);
      used.add(c.b);
      pairs.push({
        junctionId: jn.id,
        chainA: ea.chain.id,
        chainB: eb.chain.id,
        portA: c.a,
        portB: c.b,
        continuity: c.score,
        reason: `continuity ${c.score.toFixed(3)} ≥ ${minContinuity}, unambiguous, gates passed`,
      });
    }

    for (const portId of portIds) {
      if (!used.has(portId)) {
        const e = endByPort.get(portId);
        const rec = bestByPort.get(portId);
        const reason =
          rec && rec.best < minContinuity
            ? `no continuation reaches continuity ${minContinuity} (best ${rec.best.toFixed(3)}) — the arm keeps its own stroke`
            : "ambiguous junction — separate branches preserved (spec §10)";
        unpairedPorts.push({ junctionId: jn.id, portId, chainId: e?.chain.id ?? "?", reason });
      }
    }
  }

  return {
    pairs,
    unpairedPorts,
    rejected,
    options: { tangentWindowPx, minContinuity, ambiguityMargin, maskSupportGate: Boolean(isInk) },
  };
}

/** Assemble chains + accepted pairs into pen strokes. Every chain endpoint
 *  participates in ≤ 1 pair, so each stroke is a simple path or a closed
 *  cycle. Deterministic: groups by lowest chain id, starts at the lowest
 *  free end, lowest-id tie-breaks everywhere. */
export function assembleStrokes(
  contraction: JunctionContraction,
  traversal: TraversalResult,
  plan: ContinuationPlan
): PlannedStroke[] {
  const repOfJunction = new Map(contraction.junctions.map((j) => [j.id, j.representative]));

  // Stroke-assembly graph: nodes are chain ENDS (or free ends); edges are
  // the chains themselves and the accepted pair links.
  type End = { chainId: string; side: "start" | "end" };
  const endKey = (e: End): string => `${e.chainId}#${e.side}`;
  const links = new Map<string, End[]>(); // endKey → linked ends (≤ 2)
  const addLink = (a: End, b: End): void => {
    if (!links.has(endKey(a))) links.set(endKey(a), []);
    if (!links.has(endKey(b))) links.set(endKey(b), []);
    links.get(endKey(a))?.push(b);
    links.get(endKey(b))?.push(a);
  };

  const endByPort = new Map<string, End>();
  for (const c of traversal.chains) {
    const startEnd: End = { chainId: c.id, side: "start" };
    const endEnd: End = { chainId: c.id, side: "end" };
    if (c.startPortId) {
      endByPort.set(c.startPortId, startEnd);
    }
    if (c.endPortId) {
      endByPort.set(c.endPortId, endEnd);
    }
  }
  for (const pair of plan.pairs) {
    const ea = endByPort.get(pair.portA);
    const eb = endByPort.get(pair.portB);
    if (ea && eb) addLink(ea, eb);
  }

  const chainById = new Map(traversal.chains.map((c) => [c.id, c]));
  const consumedChain = new Set<string>();
  const strokes: PlannedStroke[] = [];

  /** Orient a chain's points so the walk ENTERS through `entry`. */
  const oriented = (c: ExtractedChain, entry: "start" | "end"): Array<{ x: number; y: number }> => {
    const pts = c.points;
    return entry === "start" ? pts : [...pts].reverse();
  };

  const walkStroke = (startEnd: End): PlannedStroke => {
    const startKey = endKey(startEnd);
    const points: Array<{ x: number; y: number }> = [];
    const chainIds: string[] = [];
    const kinds: ExtractedChain["kind"][] = [];
    const crossings: PlannedStroke["junctionCrossings"] = [];
    let entry: End = startEnd;
    let entrySide: "start" | "end" = entry.side;
    for (;;) {
      const c = chainById.get(entry.chainId) as ExtractedChain;
      consumedChain.add(c.id);
      const pts = oriented(c, entrySide);
      // Append, skipping the duplicated joint pixel of consecutive chains.
      for (const p of pts) {
        const last = points[points.length - 1];
        if (last && last.x === p.x && last.y === p.y) continue;
        points.push({ x: p.x, y: p.y });
      }
      chainIds.push(c.id);
      kinds.push(c.kind);
      // Cross to the linked end (if any) — through the junction representative.
      const exitSide: "start" | "end" = entrySide === "start" ? "end" : "start";
      const exit: End = { chainId: c.id, side: exitSide };
      const linkedList = links.get(endKey(exit)) ?? [];
      // Closing onto the walk's own start end is legitimate (a cycle) and
      // must be checked BEFORE the consumed-chain filter.
      const linked = linkedList.find((e) => endKey(e) === startKey) ?? linkedList.find((e) => !consumedChain.has(e.chainId));
      if (!linked) break;
      const exitPort = exit.side === "start" ? c.startPortId : c.endPortId;
      const jnId = plan.pairs.find(
        (p) =>
          (p.portA === exitPort || p.portB === exitPort) &&
          (p.chainA === exit.chainId || p.chainB === exit.chainId)
      )?.junctionId;
      if (jnId) {
        const rep = repOfJunction.get(jnId);
        if (rep) {
          const last = points[points.length - 1];
          if (!last || last.x !== rep.x || last.y !== rep.y) points.push({ x: rep.x, y: rep.y });
          crossings.push({ junctionId: jnId, at: { x: rep.x, y: rep.y } });
        }
      }
      if (endKey(linked) === startKey) break; // the stroke closed onto its own start
      entrySide = linked.side;
      entry = { chainId: linked.chainId, side: entrySide };
    }
    const first = points[0];
    const last = points[points.length - 1];
    const closed = points.length > 1 && first.x === last.x && first.y === last.y;
    return {
      id: "",
      points,
      chainIds,
      closed,
      junctionCrossings: crossings,
      componentId: chainById.get(chainIds[0])?.componentId ?? 0,
      kinds,
    };
  };

  // Deterministic start selection: free ends (degree ≤ 1) first, lowest
  // chain id, start side before end side; then pure cycles.
  const allEnds: End[] = [];
  for (const c of traversal.chains) {
    allEnds.push({ chainId: c.id, side: "start" });
    allEnds.push({ chainId: c.id, side: "end" });
  }
  allEnds.sort((a, b) => (a.chainId < b.chainId ? -1 : a.chainId > b.chainId ? 1 : a.side === "start" ? -1 : 1));

  for (const e of allEnds) {
    if (consumedChain.has(e.chainId)) continue;
    const c = chainById.get(e.chainId) as ExtractedChain;
    const pairedAt = (side: "start" | "end"): boolean => {
      const portId = side === "start" ? c.startPortId : c.endPortId;
      return Boolean(portId && plan.pairs.some((p) => p.portA === portId || p.portB === portId));
    };
    // A chain end with no accepted pair starts a walk; a chain joined at
    // BOTH ends belongs to a closed assembly started by the cycle pass.
    if (!pairedAt(e.side)) {
      strokes.push(walkStroke(e));
    }
  }
  // Closed cycles: every remaining chain has both ends paired.
  for (const c of traversal.chains) {
    if (consumedChain.has(c.id)) continue;
    const startEnd: End = { chainId: c.id, side: "start" };
    strokes.push(walkStroke(startEnd));
  }

  strokes.forEach((s, i) => {
    s.id = `sg-${String(i + 1).padStart(4, "0")}`;
  });
  return strokes;
}
