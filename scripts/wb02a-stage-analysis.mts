// E8 — stage-by-stage structural loss analysis for the two benchmark
// illustrations: source mask → raw skeleton → graph extraction → refined
// (DP) strokes → rendered video. Measures required-arm coverage at the
// skeleton stage (measureArmCoverage) AND at the extraction stage (nearest
// polyline-point distance per arm sample), so a feature lost BETWEEN stages
// is named precisely. Read-only over the modules; no evidence files change.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { followCenterlines, simplifyPolyline } from "../src/lib/ibismuh/whiteboard/trace";
import { describeTopology } from "../src/lib/ibismuh/whiteboard/topology-evaluation";
import { buildFixtureCorpus, measureArmCoverage, WB02A_ARM_COVERAGE_TOLERANCE, type Wb02aFixture } from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

type Algo = "legacy" | "zhang-suen" | "guo-hall";

function runLegacy(mask: Uint8Array, w: number, h: number): Uint8Array {
  const ZS = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]] as const;
  let cur = Uint8Array.from(mask); let nxt = new Uint8Array(cur.length);
  for (let pass = 0; pass < 64; pass++) {
    let deleted = 0;
    for (let step = 0; step < 2; step++) {
      nxt.set(cur);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x; if (!cur[i]) continue;
        const seq = [cur[i+ZS[0][1]*w+ZS[0][0]],cur[i+ZS[1][1]*w+ZS[1][0]],cur[i+ZS[2][1]*w+ZS[2][0]],cur[i+ZS[3][1]*w+ZS[3][0]],cur[i+ZS[4][1]*w+ZS[4][0]],cur[i+ZS[5][1]*w+ZS[5][0]],cur[i+ZS[6][1]*w+ZS[6][0]],cur[i+ZS[7][1]*w+ZS[7][0]]];
        let b = 0, a = 0;
        for (let k = 0; k < 8; k++) { b += seq[k]; if (seq[k] === 0 && seq[(k+1)%8] === 1) a++; }
        if (b < 2 || b > 6 || a !== 1) continue;
        const p2 = seq[0], p4 = seq[2], p6 = seq[4], p8 = seq[6];
        if (step === 0) { if (p2*p4*p6 !== 0 || p8*p2*p4 !== 0) continue; } else { if (p2*p4*p8 !== 0 || p2*p6*p8 !== 0) continue; }
        nxt[i] = 0; deleted++;
      }
      const s = cur; cur = nxt; nxt = s;
      if (deleted === 0) break;
    }
    if (deleted === 0) break;
  }
  return cur;
}

function skeletonOf(algo: Algo, f: Wb02aFixture): Uint8Array {
  if (algo === "legacy") return runLegacy(f.mask, f.w, f.h);
  const r = canonicalThinning(f.mask, f.w, f.h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
  if (!r.converged) throw new Error(`${algo} not converged`);
  return r.skeleton;
}

/** nearest-distance coverage of one arm by a set of polylines (extraction stage) */
function armCoverageFromStrokes(samples: Array<{ x: number; y: number }>, strokes: Array<Array<{ x: number; y: number }>>): { coverage: number; hit: number } {
  const tol = WB02A_ARM_COVERAGE_TOLERANCE + 1e-9;
  let hit = 0;
  for (const s of samples) {
    let best = Infinity;
    for (const st of strokes) {
      for (let i = 0; i + 1 < st.length; i++) {
        // point-to-segment distance
        const ax = st[i].x, ay = st[i].y, bx = st[i+1].x, by = st[i+1].y, px = s.x, py = s.y;
        const dx = bx - ax, dy = by - ay;
        const t = dx === 0 && dy === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
        const cx = ax + t * dx, cy = ay + t * dy;
        const d = Math.hypot(px - cx, py - cy);
        if (d < best) best = d;
      }
      if (st.length === 1) best = Math.min(best, Math.hypot(s.x - st[0].x, s.y - st[0].y));
    }
    if (best <= tol) hit++;
  }
  return { coverage: samples.length ? hit / samples.length : 1, hit };
}

const corpus = [...buildFixtureCorpus()];
const benchmarks = ["architecture-house", "engineering-circuit"];
const variants: Algo[] = ["legacy", "zhang-suen", "guo-hall"];

interface StageRow {
  fixture: string;
  algorithm: string;
  stages: {
    sourceMask: { components: number; holes: number; endpoints: number; junctionClusters: number };
    rawSkeleton: { components: number; holes: number; endpoints: number; junctionClusters: number; topologyPreserved: boolean };
    graphExtraction: { strokes: number };
    refinement: { strokes: number };
    renderedVideo: string;
  };
  armCoverage: {
    skeleton: Array<{ armId: string; coverage: number }>;
    extraction: Array<{ armId: string; coverage: number; advisory: boolean }>;
  };
  classification: {
    lostAtThinning: string[] | "none";
    lostBetweenThinningAndGraph: string[] | "none";
  };
}

const report: StageRow[] = [];
for (const id of benchmarks) {
  const f = corpus.find((x) => x.id === id);
  if (!f) throw new Error(`missing fixture ${id}`);
  const before = describeTopology(f.mask, f.w, f.h);
  for (const algo of variants) {
    const skel = skeletonOf(algo, f);
    const after = describeTopology(skel, f.w, f.h);
    const covSkel = measureArmCoverage(skel, f.w, f.h, f.requiredArms);
    const traced = followCenterlines(skel, f.w, f.h).strokes;
    const refined = traced.map((st) => simplifyPolyline(st.points, 1.2)).filter((p) => p.length >= 2);
    const covGraph = f.requiredArms.map((arm) => {
      const r = armCoverageFromStrokes(arm.samples, refined);
      return { armId: arm.id, advisory: Boolean(arm.advisory), ...r };
    });
    const lostAtSkel = covSkel.filter((c) => !(f.requiredArms.find((a) => a.id === c.armId)?.advisory) && c.coverage < 0.95).map((c) => c.armId);
    const lostAtGraph = covGraph.filter((c) => !c.advisory && c.coverage < 0.95).map((c) => `${c.armId}@${c.coverage.toFixed(2)}`);
    report.push({
      fixture: id,
      algorithm: algo,
      stages: {
        sourceMask: { components: before.foregroundComponents, holes: before.holes, endpoints: before.endpoints, junctionClusters: before.junctionClusters },
        rawSkeleton: { components: after.foregroundComponents, holes: after.holes, endpoints: after.endpoints, junctionClusters: after.junctionClusters, topologyPreserved: after.foregroundComponents === before.foregroundComponents && after.holes === before.holes },
        graphExtraction: { strokes: traced.length },
        refinement: { strokes: refined.length },
        renderedVideo: "verified visually + per-frame contact sheet (see videos)",
      },
      armCoverage: {
        skeleton: covSkel.map((c) => ({ armId: c.armId, coverage: Math.round(c.coverage * 10000) / 10000 })),
        extraction: covGraph.map((c) => ({ armId: c.armId, coverage: Math.round(c.coverage * 10000) / 10000, advisory: c.advisory })),
      },
      classification: {
        lostAtThinning: lostAtSkel.length ? lostAtSkel : "none",
        lostBetweenThinningAndGraph: lostAtGraph.length ? lostAtGraph : "none",
      },
    });
  }
}
fs.writeFileSync(path.join(root, "validation", "wb02a-videos", "stage-analysis.json"), JSON.stringify({ probe: "wb02a-stage-analysis", benchmarks: report }, null, 2) + "\n");
for (const r of report) {
  console.log(`${r.fixture} / ${r.algorithm}: topology ${r.stages.rawSkeleton.topologyPreserved ? "PRESERVED" : "MOVED"} · strokes ${r.stages.graphExtraction.strokes}→${r.stages.refinement.strokes} · lostAtThinning ${JSON.stringify(r.classification.lostAtThinning)} · lostAtGraph ${JSON.stringify(r.classification.lostBetweenThinningAndGraph)}`);
}
console.log("stage-analysis.json written");
