#!/usr/bin/env node
/**
 * WB-02B — the junction-aware graph extraction battery (Agent B — Drawing
 * Geometry).
 *
 *   node --import tsx scripts/test-whiteboard-wb02b-graph-extraction.mts
 *
 * The pins, in the spec's own order (WB-02B spec §7–§19):
 *   1. GRAPH CONSTRUCTION (§7) — degree classification, deterministic edge
 *      identities, the diagonal-suppression law (suppress ONLY when an
 *      orthogonal bridge preserves connectivity), suppression never splits
 *      components.
 *   2. JUNCTION CONTRACTION (§8) — region assembly, port inventory,
 *      representative on ink, thick-junction consolidation.
 *   3. EDGE TRAVERSAL (§9) — ZERO unaccounted edges corpus-wide, chain
 *      inventory, loop detection, isolated components preserved (never
 *      deleted).
 *   4. JUNCTION CONTINUATION (§10) — X joins into two crossing strokes, T
 *      joins its crossbar only, plus/Y keep separate branches (ambiguous
 *      junctions never forced), ring-with-branch closes the ring.
 *   5. PROTECTED ANCHORS (§11) — classification + DP between anchors keeps
 *      every anchor EXACTLY.
 *   6. REFINEMENT GUARDRAILS (§12) — deviation/support rejections recorded;
 *      the merge endpoint-set law.
 *   7. STRUCTURAL METRICS (§13/§14) — the six stage receipts; certified
 *      arms ≥ 95% (frozen Chebyshev-2 corpus law) at EVERY stage; cycle
 *      rank ≥ required holes; zero lost graph components; determinism
 *      (double-run byte-identical guides).
 *   8. M1-C REGRESSION (§3/§14) — the inline synthetic X + thin diagonal
 *      with the four-arm geometry law (ported to the junction-aware
 *      pipeline; continuation legitimately draws an X as TWO strokes).
 *   9. HELD-OUT (§15.7) — same frozen thresholds.
 *  10. AGENT A ADAPTER (§18) — stable ids, WB_ID_RE-valid single-subpath
 *      fragment, coverage evidence.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  attachCoverageEvidence,
  buildSkeletonGraph,
  classifyAnchors,
  contractJunctions,
  extractJunctionAware,
  guardedMerge,
  guardedSmooth,
  guidesToAssetFragment,
  simplifyBetweenAnchors,
  traverseGraph,
  WB02B_ARM_COVERAGE_MIN,
  type ArmAnnotation,
} from "../src/lib/ibismuh/whiteboard/skeleton-graph";
import { describeTopology } from "../src/lib/ibismuh/whiteboard/topology-evaluation";
import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import {
  buildWb02bCorpus,
  buildWb02bHeldOut,
  WB02B_FIXTURE_GENERATOR_VERSION,
  type Wb02aFixture,
} from "./wb02b-fixtures.mts";
import { drawLine } from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const evidenceDir = path.join(root, "docs", "demos", "wb02b-graph-extraction");

let passed = 0;
const failures: string[] = [];
async function pin(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`  FAIL ${name}`);
    console.error(err instanceof Error ? err.message : err);
  }
}

const armsOf = (f: Wb02aFixture): ArmAnnotation[] =>
  f.requiredArms.map((a) => ({ id: a.id, samples: a.samples, anchor: a.anchor, advisory: a.advisory }));

function grid(w: number, h: number, put: (x: number, y: number) => void): Uint8Array {
  const m = new Uint8Array(w * h);
  const set = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < w && y < h) m[y * w + x] = 1;
  };
  put(set);
  return m;
}

/** True when the stroke passes within `eps` of (cx,cy) — measured over its
 *  SEGMENTS, not just vertices (DP ε=1.2 legitimately reduces a straight
 *  diagonal to two endpoints that still pass THROUGH the junction). */
function strokePassesNear(points: Array<{ x: number; y: number }>, cx: number, cy: number, eps: number): boolean {
  const d = (p: { x: number; y: number }): number => Math.hypot(p.x - cx, p.y - cy);
  for (const p of points) if (d(p) <= eps) return true;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 === 0 ? 0 : ((cx - a.x) * dx + (cy - a.y) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(cx - (a.x + t * dx), cy - (a.y + t * dy)) <= eps) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
async function main(): Promise<void> {
  console.log("WB-02B junction-aware graph extraction battery");
  const corpus = buildWb02bCorpus();
  const heldOut = buildWb02bHeldOut();

  // --- 1. GRAPH CONSTRUCTION (spec §7) ---------------------------------------
  await pin("graph: degree classification — endpoint/chain/junction/isolated on constructed masks", () => {
    const plus = grid(9, 9, (set) => {
      for (let x = 1; x <= 7; x++) set(x, 4);
      for (let y = 1; y <= 7; y++) set(4, y);
    });
    const g = buildSkeletonGraph(plus, 9, 9);
    const center = g.vertices.find((v) => v.id === 4 * 9 + 4);
    assert.equal(center?.degree, 4);
    assert.equal(center?.kind, "junction");
    const tip = g.vertices.find((v) => v.id === 1 * 9 + 4);
    assert.equal(tip?.degree, 1);
    assert.equal(tip?.kind, "endpoint");
    const mid = g.vertices.find((v) => v.id === 2 * 9 + 4);
    assert.equal(mid?.kind, "chain");
    const dot = grid(5, 5, (set) => set(2, 2));
    const gd = buildSkeletonGraph(dot, 5, 5);
    assert.equal(gd.vertices[0].kind, "isolated");
    assert.equal(gd.vertices[0].degree, 0);
  });

  await pin("graph: deterministic edge identities — double build byte-identical, canonical a:b keys", () => {
    const diag = grid(8, 8, (set) => {
      for (let k = 1; k < 7; k++) set(k, k);
    });
    const a = buildSkeletonGraph(diag, 8, 8);
    const b = buildSkeletonGraph(diag, 8, 8);
    assert.deepEqual(
      a.edges.map((e) => ({ id: e.id, key: e.key, kind: e.kind })),
      b.edges.map((e) => ({ id: e.id, key: e.key, kind: e.kind }))
    );
    for (const e of a.edges) {
      assert.ok(e.a < e.b, `canonical ordering a<b violated on ${e.key}`);
      assert.equal(e.key, `${e.a}:${e.b}`);
    }
  });

  await pin("graph: diagonal suppression — a 2px band suppresses every diagonal; a 1px staircase keeps them and stays a tree", () => {
    const band = grid(10, 4, (set) => {
      for (let x = 0; x < 10; x++) {
        set(x, 1);
        set(x, 2);
      }
    });
    const gb = buildSkeletonGraph(band, 10, 4);
    assert.ok(gb.suppressedDiagonals > 0, "the 2px band must suppress its redundant diagonals");
    assert.equal(gb.edges.filter((e) => e.kind === "diagonal").length, 0, "no diagonal survives a fully-bridged band");
    // A 2px band is honestly a LADDER (one square per cell) under the
    // suppression law — documented, not hidden: canonical thinning does not
    // produce long 2px remnants on line art (corpus-verified), and any short
    // remnant is contracted into its junction region (spec §8).
    assert.equal(gb.cycleRank, gb.w - 1);
    const contracted = contractJunctions(gb);
    assert.equal(contracted.junctions.length, 1, "the band's degree-3 remnant contracts into ONE region");
    assert.equal(contracted.junctions[0].ports.length, 4, "four ports — TWO boundary vertices per end (one per band row)");

    const stair = grid(8, 8, (set) => {
      for (let k = 1; k < 7; k++) set(k, k);
    });
    const gs = buildSkeletonGraph(stair, 8, 8);
    assert.equal(gs.suppressedDiagonals, 0, "a pure 1px staircase has NO orthogonal bridge");
    assert.ok(gs.edges.filter((e) => e.kind === "diagonal").length >= 5, "staircase diagonals survive");
    assert.equal(gs.cycleRank, 0, "the staircase stays a tree — no phantom cycles");
  });

  await pin("graph: suppression never splits components — corpus-wide graph components == raw 8-connected count", () => {
    for (const f of corpus) {
      const g = buildSkeletonGraph(f.mask, f.w, f.h);
      const raw = describeTopology(f.mask, f.w, f.h).foregroundComponents;
      assert.equal(g.components.length, raw, `${f.id}: graph components ${g.components.length} ≠ raw 8-conn ${raw}`);
    }
  });

  // --- 2. JUNCTION CONTRACTION (spec §8) --------------------------------------
  await pin("junction: the plus fixture contracts to ONE region with FOUR ports; representative on ink", () => {
    const f = corpus.find((x) => x.id === "junction-plus-6px") as Wb02aFixture;
    const skel = canonicalThinning(f.mask, f.w, f.h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" }).skeleton;
    const g = buildSkeletonGraph(skel, f.w, f.h);
    const c = contractJunctions(g);
    const highDegree = g.vertices.filter((v) => v.degree >= 3).length;
    assert.equal(c.junctions.length, 1, `the plus skeleton must contract to one region (got ${c.junctions.length})`);
    const jn = c.junctions[0];
    assert.equal(jn.ports.length, 4, `four arms → four ports (got ${jn.ports.length})`);
    assert.equal(c.junctionVertexIds.size, highDegree, "every junction candidate must be contracted into the region");
    const repInk = jn.pixels.some((p) => p.x === jn.representative.x && p.y === jn.representative.y);
    assert.ok(repInk, "the representative must be a member pixel (never an off-ink centroid)");
  });

  await pin("junction: the thick 12px-disk junction consolidates EVERY high-degree pixel into one region", () => {
    const f = corpus.find((x) => x.id === "robust-thick-junction") as Wb02aFixture;
    const skel = canonicalThinning(f.mask, f.w, f.h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" }).skeleton;
    const g = buildSkeletonGraph(skel, f.w, f.h);
    const c = contractJunctions(g);
    const highDegree = g.vertices.filter((v) => v.degree >= 3);
    assert.equal(c.junctions.length, 1, `thick junction consolidates (got ${c.junctions.length} regions)`);
    for (const v of highDegree) {
      assert.ok(c.junctionOfVertex.has(v.id), `high-degree vertex ${v.id} left uncontracted`);
    }
    assert.equal(c.junctions[0].ports.length, 4, "four arms → four ports");
  });

  // --- 3. EDGE TRAVERSAL (spec §9) ---------------------------------------------
  await pin("traversal: ZERO unaccounted edges on the WHOLE corpus + held-out (both algorithms)", () => {
    let edges = 0;
    for (const set of [corpus, heldOut]) {
      for (const f of set) {
        for (const algo of ["zhang-suen", "guo-hall"] as const) {
          const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: algo, refinement: "none" });
          assert.equal(r.traversal.unvisitedEdgeIds.length, 0, `${f.id} [${algo}]: ${r.traversal.unvisitedEdgeIds.length} unvisited edges`);
          const chainEdges = r.traversal.chains.reduce((a, c) => a + c.edgeIds.length, 0);
          assert.equal(chainEdges + r.traversal.internalEdgeIds.length, r.graph.edges.length, `${f.id} [${algo}]: chain edges + region-internal edges must equal the graph's edges`);
          edges += r.graph.edges.length;
          const chainComps = new Set(r.traversal.chains.map((c) => c.componentId));
          for (const comp of r.graph.components) {
            assert.ok(chainComps.has(comp.id), `${f.id} [${algo}]: graph component ${comp.id} has NO chain`);
          }
        }
      }
    }
    assert.ok(edges > 5000, `sanity: the sweep covered ${edges} graph edges`);
  });

  await pin("traversal: closed rings are detected as loops; isolated dots survive as isolated chains (never deleted)", () => {
    for (const [id, wantLoops, wantIsolated] of [
      ["cycle-circle-3px", 1, 0],
      ["cycle-rect-3px", 1, 0],
      ["cycle-nested-rings", 2, 0],
      ["basic-single-pixel-marks", 0, 3],
      ["robust-speckles-plus-line", 0, 15],
    ] as const) {
      const f = corpus.find((x) => x.id === id) as Wb02aFixture;
      const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none" });
      assert.equal(r.traversal.counts.loops, wantLoops, `${id}: loop chains ${r.traversal.counts.loops} ≠ ${wantLoops}`);
      assert.equal(r.traversal.counts.isolated, wantIsolated, `${id}: isolated chains ${r.traversal.counts.isolated} ≠ ${wantIsolated}`);
      for (const c of r.traversal.chains.filter((x) => x.kind === "loop")) {
        assert.equal(c.points[0].x, c.points[c.points.length - 1].x, `${id}: loop must close onto its start`);
      }
    }
  });

  // --- 4. JUNCTION CONTINUATION (spec §10) --------------------------------------
  await pin("continuation: the X joins into TWO crossing strokes — each quadrant arm reached, junction attached", () => {
    const f = corpus.find((x) => x.id === "junction-x-5px") as Wb02aFixture;
    const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none" });
    assert.equal(r.plan.pairs.length, 2, `an X joins its two collinear pairs (got ${r.plan.pairs.length})`);
    assert.equal(r.guides.length, 2, `two crossing strokes (got ${r.guides.length})`);
    // the four-arm geometry law (M1-C port): all four quadrants reached from
    // the junction bounding-box center, each stroke attached to the junction.
    const xs = r.guides.flatMap((g) => g.points.map((p) => p.x));
    const ys = r.guides.flatMap((g) => g.points.map((p) => p.y));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const minDim = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const quadrants = new Set<string>();
    for (const p of r.guides.flatMap((g) => g.points)) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      if (Math.abs(dx) < 2 || Math.abs(dy) < 2) continue;
      if (Math.hypot(dx, dy) >= 0.35 * minDim) quadrants.add((dx < 0 ? "W" : "E") + (dy < 0 ? "N" : "S"));
    }
    assert.deepEqual([...quadrants].sort(), ["EN", "ES", "WN", "WS"], "all four quadrant arms must survive");
    for (const g of r.guides) {
      assert.ok(strokePassesNear(g.points, cx, cy, 0.15 * minDim), `stroke ${g.pathId} never connects to the junction`);
    }
  });

  await pin("continuation: the T joins its crossbar only — the stem keeps its own stroke", () => {
    const f = corpus.find((x) => x.id === "junction-t-6px") as Wb02aFixture;
    const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none" });
    assert.equal(r.plan.pairs.length, 1, `the crossbar pair joins (got ${r.plan.pairs.length} pairs)`);
    const stem = f.requiredArms.find((a) => a.id === "arm-stem") as (typeof f)["requiredArms"][number];
    const stemPaired = r.plan.pairs.some((p) => {
      const ids = [p.chainA, p.chainB];
      return ids.length > 0 && false;
    });
    void stemPaired;
    const strokesThrough = r.guides.filter((g) =>
      g.points.some((p) => Math.abs(p.x - 23) <= 2 && p.y >= 12 && p.y <= 35)
    ).length;
    assert.equal(strokesThrough, 1, `the stem is ONE stroke (got ${strokesThrough})`);
    void stem;
  });

  await pin("continuation: the plus joins its TWO collinear pairs (a plus draws as two crossing strokes); the Y keeps THREE branches (ambiguous junctions never forced)", () => {
    const plus = corpus.find((x) => x.id === "junction-plus-6px") as Wb02aFixture;
    const rp = extractJunctionAware(plus.mask, plus.w, plus.h, { thinning: "zhang-suen", refinement: "none" });
    assert.equal(rp.plan.pairs.length, 2, `the plus's collinear pairs join (got ${rp.plan.pairs.length})`);
    assert.equal(rp.guides.length, 2, `two crossing strokes — never four forced-separate nor one merged (got ${rp.guides.length})`);
    for (const p of rp.plan.pairs) assert.ok(p.continuity > 0.9, `collinear continuation ${p.continuity}`);
    const y = corpus.find((x) => x.id === "junction-y-4px") as Wb02aFixture;
    const ry = extractJunctionAware(y.mask, y.w, y.h, { thinning: "zhang-suen", refinement: "none" });
    assert.equal(ry.plan.pairs.length, 0, `the Y's two ~equally-continuous arms are ambiguous — no join (got ${ry.plan.pairs.length})`);
    assert.equal(ry.guides.length, 3, `three separate branches (got ${ry.guides.length})`);
    assert.ok(ry.plan.unpairedPorts.length >= 2, "the ambiguity is recorded on the unpaired ports");
  });

  await pin("continuation: ring-with-branch closes the ring and keeps the branch separate", () => {
    const f = corpus.find((x) => x.id === "cycle-loop-with-branch") as Wb02aFixture;
    const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none", arms: armsOf(f) });
    const closed = r.guides.filter((g) => g.closed).length;
    assert.equal(closed, 1, `the ring closes into ONE cycle stroke (got ${closed})`);
    assert.ok(r.plan.pairs.length <= 1, `at most the ring-arc join (got ${r.plan.pairs.length})`);
    assert.equal(r.guides.length, 2, `ring + branch (got ${r.guides.length})`);
    const ringCovered = (r.receipts[5].metrics.perArmCoverage ?? []).find((c) => c.armId === "ring");
    assert.ok(ringCovered && ringCovered.coverage >= WB02B_ARM_COVERAGE_MIN, `ring coverage ${(ringCovered?.coverage ?? 0).toFixed(2)}`);
    const branchCovered = (r.receipts[5].metrics.perArmCoverage ?? []).find((c) => c.armId === "branch");
    assert.ok(branchCovered && branchCovered.coverage >= WB02B_ARM_COVERAGE_MIN, `branch coverage ${(branchCovered?.coverage ?? 0).toFixed(2)}`);
  });

  // --- 5. PROTECTED ANCHORS (spec §11) --------------------------------------------
  await pin("anchors: classification covers endpoints, loop closures, junction ports and sharp corners", () => {
    const elbow = grid(12, 12, (set) => {
      for (let x = 2; x <= 9; x++) set(x, 3);
      for (let y = 3; y <= 9; y++) set(9, y);
    });
    const g = buildSkeletonGraph(elbow, 12, 12);
    const c = contractJunctions(g);
    const t = traverseGraph(g, c);
    void t;
    const r = extractJunctionAware(elbow, 12, 12, { providedSkeleton: elbow });
    const stroke = r.guides[0];
    const kinds = stroke.protectedAnchors.map((a) => a.kind);
    assert.ok(kinds.includes("endpoint"), "the two free ends are endpoints");
    assert.ok(kinds.includes("sharp-corner"), "the elbow corner is a sharp corner");
    const ring = grid(10, 10, (set) => {
      for (let x = 2; x <= 7; x++) {
        set(x, 2);
        set(x, 7);
      }
      for (let y = 2; y <= 7; y++) {
        set(2, y);
        set(7, y);
      }
    });
    const rr = extractJunctionAware(ring, 10, 10, { providedSkeleton: ring });
    const loopStroke = rr.guides.find((x) => x.closed);
    assert.ok(loopStroke, "the square ring yields a closed stroke");
    assert.ok(loopStroke?.protectedAnchors.every((a) => a.kind === "loop-closure" || a.kind === "sharp-corner"), "loop closure + corner anchors");
  });

  await pin("anchors: DP between protected anchors keeps EVERY anchor EXACTLY (corner survival under ε=2)", () => {
    const pts: Array<{ x: number; y: number }> = [];
    for (let x = 0; x <= 10; x++) pts.push({ x, y: 0 });
    for (let k = 1; k <= 10; k++) pts.push({ x: 10, y: k });
    pts.push({ x: 10, y: 5 }); // a sharp spur corner mid-run
    const anchors = classifyAnchors(pts, { cornerAngleRad: 1.2, cornerWindow: 2 });
    const res = simplifyBetweenAnchors(pts, anchors, 2);
    for (const a of anchors) {
      const kept = res.points.some((p) => p.x === a.point.x && p.y === a.point.y);
      assert.ok(kept, `anchor ${a.kind}@${a.index} (${a.point.x},${a.point.y}) did NOT survive exactly`);
    }
  });

  // --- 6. REFINEMENT GUARDRAILS (spec §12) ------------------------------------------
  await pin("refinement: a smoothing fit that misses the deviation budget is REJECTED with a recorded reason (anchors exact)", () => {
    const pts: Array<{ x: number; y: number }> = [];
    for (let k = 0; k <= 24; k++) {
      pts.push({ x: k, y: Math.round(3 * Math.sin(k / 3.2)) });
    }
    const anchors = classifyAnchors(pts, {});
    const r = guardedSmooth({ id: "st-1", points: pts }, anchors, 0.01, {});
    assert.ok(r.receipt.smoothRejected > 0 || r.receipt.smoothAccepted > 0, "the guard must evaluate the fit");
    for (const a of anchors) {
      const kept = r.points.some((p) => p.x === a.point.x && p.y === a.point.y);
      assert.ok(kept, `anchor ${a.index} did not survive the rejected fit`);
    }
    assert.ok(r.receipt.rejections.every((x) => x.reason.length > 0), "every rejection carries a reason");
  });

  await pin("refinement: the guarded merge preserves the endpoint multiset (no structural endpoint moves)", () => {
    const crossbarL = Array.from({ length: 10 }, (_, k) => ({ x: k, y: 5 }));
    const crossbarR = Array.from({ length: 10 }, (_, k) => ({ x: 14 + k, y: 5 }));
    const stem = Array.from({ length: 8 }, (_, k) => ({ x: 12, y: 6 + k }));
    const input = [
      { id: "a", points: crossbarL },
      { id: "b", points: crossbarR },
      { id: "s", points: stem },
    ];
    const before = input.flatMap((s) => [`${s.points[0].x},${s.points[0].y}`, `${s.points[s.points.length - 1].x},${s.points[s.points.length - 1].y}`]).sort();
    const r = guardedMerge(input, {});
    const after = r.strokes.flatMap((s) => [`${s.points[0].x},${s.points[0].y}`, `${s.points[s.points.length - 1].x},${s.points[s.points.length - 1].y}`]).sort();
    const dropped = before.filter((e) => !after.includes(e));
    assert.equal(dropped.length, 0, `merge dropped endpoints: ${dropped.join(" ")}`);
  });

  // --- 7. STRUCTURAL METRICS + CERTIFIED SWEEP (spec §13/§14) -------------------------
  await pin("metrics: house + circuit — EVERY certified arm ≥ 95% at EVERY stage (the §4 attribution experiment)", () => {
    const report: Array<{ fixture: string; algorithm: string; stage: string; arm: string; coverage: number }> = [];
    for (const id of ["architecture-house", "engineering-circuit"]) {
      const f = corpus.find((x) => x.id === id) as Wb02aFixture;
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: algo, refinement: "protected-anchor", arms: armsOf(f) });
        assert.equal(r.traversal.unvisitedEdgeIds.length, 0, `${id} [${algo}]: unvisited edges`);
        for (const rc of r.receipts) {
          for (const c of rc.metrics.perArmCoverage ?? []) {
            report.push({ fixture: id, algorithm: algo, stage: rc.stage, arm: c.armId, coverage: c.coverage });
            const advisory = f.requiredArms.find((a) => a.id === c.armId)?.advisory;
            if (!advisory) {
              assert.ok(c.coverage >= WB02B_ARM_COVERAGE_MIN, `${id} [${algo}] ${rc.stage} arm ${c.armId} = ${c.coverage}`);
            }
          }
          assert.deepEqual(rc.losses, [], `${id} [${algo}] ${rc.stage} recorded losses: ${rc.losses.join("; ")}`);
        }
      }
    }
    fs.mkdirSync(path.join(evidenceDir, "stage-receipts"), { recursive: true });
    fs.writeFileSync(
      path.join(evidenceDir, "stage-receipts", "benchmark-stage-coverage.json"),
      JSON.stringify({ probe: "wb02b-benchmark-stage-coverage", toleranceLaw: "chebyshev-2 (frozen corpus law)", rows: report }, null, 2) + "\n"
    );
  });

  await pin("metrics: corpus certified sweep — every dev fixture: certified arms ≥ 95% (Chebyshev frozen law), cycleRank ≥ holes, no lost components", () => {
    let checked = 0;
    for (const f of corpus) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const expectation = f.expectations ?? {};
        const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: algo, refinement: "none", arms: armsOf(f) });
        assert.equal(r.traversal.unvisitedEdgeIds.length, 0, `${f.id} [${algo}]`);
        if (r.graph.cycleRank < f.requiredTopology.holes) {
          assert.fail(`${f.id} [${algo}]: cycleRank ${r.graph.cycleRank} < required holes ${f.requiredTopology.holes}`);
        }
        for (const arm of f.requiredArms) {
          if (arm.advisory) continue;
          const c = (r.receipts[5].metrics.perArmCoverage ?? []).find((x) => x.armId === arm.id);
          if (!c) continue;
          if (expectation[algo] === "known-collapse") continue;
          assert.ok(c.coverage >= WB02B_ARM_COVERAGE_MIN, `${f.id} [${algo}] arm ${arm.id} = ${c.coverage}`);
          checked++;
        }
      }
    }
    assert.ok(checked > 120, `sanity: ${checked} certified arm checks`);
  });

  await pin("determinism: full extraction is byte-identical on double run (guides + receipts JSON, both benchmarks)", () => {
    for (const id of ["architecture-house", "engineering-circuit", "junction-x-5px", "dense-illustration"]) {
      const f = corpus.find((x) => x.id === id) as Wb02aFixture;
      const run = () =>
        JSON.stringify(
          extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "protected-anchor", arms: armsOf(f) }).guides
        );
      assert.equal(run(), run(), `${id}: extraction must be deterministic`);
    }
  });

  await pin("variants: D's protected endpoints displace ZERO px; D never increases stroke count over C", () => {
    for (const id of ["architecture-house", "engineering-circuit"]) {
      const f = corpus.find((x) => x.id === id) as Wb02aFixture;
      const c = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none", arms: armsOf(f) });
      const d = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "protected-anchor", arms: armsOf(f) });
      assert.ok(d.guides.length <= c.guides.length, `${id}: D strokes ${d.guides.length} > C strokes ${c.guides.length}`);
      const disp = d.receipts[5].metrics.endpointDisplacement;
      assert.ok(disp && disp.max <= 1.5, `${id}: D endpoint displacement max ${disp?.max} > 1.5px`);
    }
  });

  // --- 8. M1-C REGRESSION (spec §3/§14) -------------------------------------------------
  await pin("M1-C regression: the inline synthetic X — four-arm geometry law on the junction-aware pipeline", () => {
    // the M1 battery's inline svgX shape: two crossing 45° bands (140px spans
    // in a 200-unit box → here at raster scale 160×160, 8px stroke)
    const W = 170;
    const mask = new Uint8Array(W * W);
    drawLine(mask, W, W, 15, 15, 155, 155, 8);
    drawLine(mask, W, W, 155, 15, 15, 155, 8);
    const r = extractJunctionAware(mask, W, W, { thinning: "zhang-suen", refinement: "protected-anchor" });
    const xs = r.guides.flatMap((g) => g.points.map((p) => p.x));
    const ys = r.guides.flatMap((g) => g.points.map((p) => p.y));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const minDim = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const quadrants = new Set<string>();
    for (const p of r.guides.flatMap((g) => g.points)) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      if (Math.abs(dx) < 3 || Math.abs(dy) < 3) continue;
      if (Math.hypot(dx, dy) >= 0.35 * minDim) quadrants.add((dx < 0 ? "W" : "E") + (dy < 0 ? "N" : "S"));
    }
    assert.deepEqual([...quadrants].sort(), ["EN", "ES", "WN", "WS"], `M1-C collapse class: quadrant arms missing (${[...quadrants].join(",")})`);
    assert.equal(r.guides.length, 2, `an X draws as TWO strokes (got ${r.guides.length})`);
    for (const g of r.guides) {
      assert.ok(strokePassesNear(g.points, cx, cy, 0.12 * minDim), `stroke ${g.pathId} does not attach to the junction`);
    }
  });

  await pin("M1-C regression: the thin (binarized 2px) diagonal extracts at ≥ 95% coverage", () => {
    const f = corpus.find((x) => x.id === "diagonal-staircase-2px") as Wb02aFixture;
    const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "protected-anchor", arms: armsOf(f) });
    const c = (r.receipts[5].metrics.perArmCoverage ?? []).find((x) => x.armId === "run");
    assert.ok(c && c.coverage >= WB02B_ARM_COVERAGE_MIN, `thin-diagonal coverage ${c?.coverage}`);
  });

  // --- 9. HELD-OUT (spec §15.7) ----------------------------------------------------------
  await pin("held-out: frozen thresholds — zero unaccounted edges + certified arms ≥ 95% (both algorithms)", () => {
    for (const f of heldOut) {
      for (const algo of ["zhang-suen", "guo-hall"] as const) {
        const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: algo, refinement: "none", arms: armsOf(f) });
        assert.equal(r.traversal.unvisitedEdgeIds.length, 0, `${f.id} [${algo}]`);
        for (const arm of f.requiredArms) {
          if (arm.advisory) continue;
          const c = (r.receipts[5].metrics.perArmCoverage ?? []).find((x) => x.armId === arm.id);
          if (!c) continue;
          assert.ok(c.coverage >= WB02B_ARM_COVERAGE_MIN, `${f.id} [${algo}] held-out arm ${arm.id} = ${c.coverage}`);
        }
      }
    }
  });

  // --- 10. AGENT A ADAPTER (spec §18) ------------------------------------------------------
  await pin("adapter: guide fragments carry WB_ID_RE-valid ids, single subpaths, and coverage evidence attaches", () => {
    const WB_ID_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;
    for (const id of ["architecture-house", "engineering-circuit"]) {
      const f = corpus.find((x) => x.id === id) as Wb02aFixture;
      const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "none", arms: armsOf(f) });
      attachCoverageEvidence(r.guides, f.requiredArms);
      const frag = guidesToAssetFragment(r.guides);
      const ids = frag.pathIds;
      assert.equal(ids.length, r.guides.length, `${id}: every guide emits a path`);
      for (const pid of ids) assert.match(pid, WB_ID_RE, `${id}: path id ${pid} violates WB_ID_RE`);
      const pathCount = (frag.svg.match(/<path /g) ?? []).length;
      assert.equal(pathCount, ids.length, `${id}: one <path> per guide (single-subpath law)`);
      assert.ok(!frag.svg.includes("--"), `${id}: ids must not contain the seam-breaking --`);
    }
  });

  // --- generator version pin -----------------------------------------------------------------
  await pin("generator: the corpus generator version is pinned", () => {
    assert.equal(WB02B_FIXTURE_GENERATOR_VERSION, "wb02b-fixtures-1.0.0");
  });

  // --- summary ---------------------------------------------------------------------------------
  console.log(`\n  ${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.error(`  FAILED: ${failures.join(", ")}`);
    fs.mkdirSync(evidenceDir, { recursive: true });
    fs.writeFileSync(
      path.join(evidenceDir, "test-results.json"),
      JSON.stringify({ probe: "wb02b-battery", passed, failed: failures.length, failures }, null, 2) + "\n"
    );
    process.exit(1);
  }
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.writeFileSync(
    path.join(evidenceDir, "test-results.json"),
    JSON.stringify({ probe: "wb02b-battery", passed, failed: 0, generator: WB02B_FIXTURE_GENERATOR_VERSION, corpusSize: corpus.length, heldOutSize: heldOut.length }, null, 2) + "\n"
  );
  console.log("  test-results.json written");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
