#!/usr/bin/env node
/**
 * WB-02B — the performance + variant-comparison + overlay benchmark
 * (spec §16, §17, §19.3).
 *
 *   node --import tsx scripts/wb02b-benchmark.mts [evidenceDir]
 *
 * Produces, under docs/demos/wb02b-graph-extraction/:
 *   - performance-results.json — 256/512/1024 sparse+dense; median + p95
 *     (1 warmup + 7 runs) TIMED PER STAGE: thinning (canonical ZS), graph
 *     construction, junction contraction, traversal, continuation+assembly,
 *     anchor-protected simplification, guarded refinement; PLUS the M1-C
 *     safeguard (vendored reference copy) measured under the SAME
 *     conditions (spec §17.4).
 *   - variant-comparison.json  — the §16 variants on the two benchmark
 *     illustrations, ALL measured with the SAME frozen Chebyshev-2 arm
 *     law: A = existing production extraction (legacy skeletonize +
 *     followCenterlines + DP ε=1.2 — the production stages, self-cross
 *     re-simplify guard excluded); B = canonical thinning + the existing
 *     extraction; C = canonical thinning + junction-aware graph
 *     extraction; D = junction-aware extraction + protected-anchor
 *     refinement.
 *   - overlays/*.svg           — deterministic §19.3 evidence: source mask,
 *     junction GRAPH (vertices+edges+ports), extracted paths per variant,
 *     and the endpoint before/after comparison.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { followCenterlines, simplifyPolyline, skeletonize } from "../src/lib/ibismuh/whiteboard/trace";
import {
  buildSkeletonGraph,
  contractJunctions,
  traverseGraph,
  planContinuation,
  assembleStrokes,
  classifyAnchors,
  simplifyBetweenAnchors,
  guardedMerge,
  guardedSmooth,
  extractJunctionAware,
  pathArmCoverages,
  WB02B_ARM_COVERAGE_MIN,
} from "../src/lib/ibismuh/whiteboard/skeleton-graph";
import { safeguardSkeleton } from "./wb02b-m1c-safeguard.reference.mts";
import { buildWb02bCorpus, type Wb02aFixture } from "./wb02b-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const evidenceDir = process.argv[2] ?? path.join(root, "docs", "demos", "wb02b-graph-extraction");

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const p95 = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(0.95 * (s.length - 1) + 0.5))];
};

// --- §17 perf masks (the same generators the WB-02A benchmark used) ---------

function sparseMask(size: number): Uint8Array {
  const m = new Uint8Array(size * size);
  const put = (x: number, y: number): void => {
    if (x >= 0 && y >= 0 && x < size && y < size) m[y * size + x] = 1;
  };
  const thickLine = (x0: number, y0: number, x1: number, y1: number, t: number): void => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n);
      const y = Math.round(y0 + ((y1 - y0) * k) / n);
      for (let dy = 0; dy < t; dy++) for (let dx = 0; dx < t; dx++) put(x + dx, y + dy);
    }
  };
  thickLine(size * 0.05, size * 0.1, size * 0.9, size * 0.1, 3);
  thickLine(size * 0.1, size * 0.2, size * 0.85, size * 0.8, 3);
  thickLine(size * 0.85, size * 0.2, size * 0.1, size * 0.8, 3);
  thickLine(size * 0.5, size * 0.3, size * 0.5, size * 0.9, 3);
  return m;
}

function denseMask(size: number): Uint8Array {
  const m = new Uint8Array(size * size);
  for (let c = -size; c < size; c += 8) {
    for (let k = 0; k <= size; k++) {
      const x = c + k;
      const y = k;
      for (let dy = 0; dy < 3; dy++) {
        const xx = x;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < size && yy < size) m[yy * size + xx] = 1;
      }
    }
  }
  return m;
}

interface StageRow {
  case: string;
  width: number;
  height: number;
  density: string;
  stage: string;
  medianMs: number;
  p95Ms: number;
  runsMs: number[];
}

function timeStage(label: string, row: Omit<StageRow, "stage" | "medianMs" | "p95Ms" | "runsMs">, fn: () => void): StageRow {
  fn(); // warmup (spec §17.3)
  const runs: number[] = [];
  for (let k = 0; k < 7; k++) {
    const t0 = performance.now();
    fn();
    runs.push(performance.now() - t0);
  }
  return { ...row, stage: label, runsMs: runs.map((v) => Math.round(v * 1000) / 1000), medianMs: Math.round(median(runs) * 1000) / 1000, p95Ms: Math.round(p95(runs) * 1000) / 1000 };
}

function measureStagedPerformance(): StageRow[] {
  const rows: StageRow[] = [];
  for (const size of [256, 512, 1024]) {
    for (const density of ["sparse", "dense"] as const) {
      const mask = density === "sparse" ? sparseMask(size) : denseMask(size);
      const row = { case: `${size}-${density}`, width: size, height: size, density, stage: "", medianMs: 0, p95Ms: 0, runsMs: [] as number[] };
      let skel: Uint8Array = mask;
      rows.push(
        timeStage("A-thinning (canonical zhang-suen)", row, () => {
          skel = canonicalThinning(mask, size, size, { algorithm: "zhang-suen", maxCycles: 64, borderPolicy: "zero-pad" }).skeleton;
        })
      );
      let graph: ReturnType<typeof buildSkeletonGraph> | null = null;
      rows.push(
        timeStage("B-graph construction", row, () => {
          graph = buildSkeletonGraph(skel, size, size);
        })
      );
      let contraction: ReturnType<typeof contractJunctions> | null = null;
      rows.push(
        timeStage("C-junction contraction", row, () => {
          contraction = contractJunctions(graph as ReturnType<typeof buildSkeletonGraph>);
        })
      );
      let traversal: ReturnType<typeof traverseGraph> | null = null;
      rows.push(
        timeStage("D-edge traversal", row, () => {
          traversal = traverseGraph(graph as ReturnType<typeof buildSkeletonGraph>, contraction as ReturnType<typeof contractJunctions>);
        })
      );
      let plan: ReturnType<typeof planContinuation> | null = null;
      let strokes: ReturnType<typeof assembleStrokes> | null = null;
      const isInk = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < size && y < size && mask[y * size + x] !== 0;
      rows.push(
        timeStage("continuation + assembly", row, () => {
          plan = planContinuation(graph as ReturnType<typeof buildSkeletonGraph>, contraction as ReturnType<typeof contractJunctions>, traversal as ReturnType<typeof traverseGraph>, { isInk });
          strokes = assembleStrokes(contraction as ReturnType<typeof contractJunctions>, traversal as ReturnType<typeof traverseGraph>, plan as ReturnType<typeof planContinuation>);
        })
      );
      rows.push(
        timeStage("E-anchors + protected DP", row, () => {
          for (const s of strokes as ReturnType<typeof assembleStrokes>) {
            const anchors = classifyAnchors(s.points, {});
            simplifyBetweenAnchors(s.points, anchors, 1.2);
          }
        })
      );
      rows.push(
        timeStage("F-guarded merge + smoothing", row, () => {
          const simplified = (strokes as ReturnType<typeof assembleStrokes>).map((s) => ({
            id: s.id,
            points: simplifyBetweenAnchors(s.points, classifyAnchors(s.points, {}), 1.2).points,
          }));
          const merged = guardedMerge(simplified, { isInk });
          for (const s of merged.strokes) {
            guardedSmooth(s, classifyAnchors(s.points, {}), Math.max(1.2, 0.5), { isInk });
          }
        })
      );
      // the M1-C safeguard under the SAME conditions (spec §17.4) — operates
      // on (mask, skeleton) exactly as its own integration does
      rows.push(
        timeStage("M1-C safeguardSkeleton (reference)", row, () => {
          safeguardSkeleton(mask, skel, size, size);
        })
      );
    }
  }
  return rows;
}

// --- §16 variant comparison ---------------------------------------------------

const armsOf = (f: Wb02aFixture) =>
  f.requiredArms.map((a) => ({ id: a.id, samples: a.samples, anchor: a.anchor, advisory: a.advisory }));

interface VariantRow {
  fixture: string;
  variant: string;
  pipeline: string;
  algorithm: string;
  strokes: number;
  closedStrokes: number;
  junctionRegions: number;
  unvisitedEdges: number;
  cycleRank: number;
  worstCertifiedArm: number;
  meanArmCoverage: number;
  endpointDisplacementMax: number;
  sourceMaskSupport: number;
}

/** Skeleton of a variant's thinning stage. */
function skeletonFor(algo: "legacy" | "zhang-suen", mask: Uint8Array, w: number, h: number): Uint8Array {
  if (algo === "legacy") return skeletonize(mask, w, h).skel;
  return canonicalThinning(mask, w, h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" }).skeleton;
}

function variantRows(): VariantRow[] {
  const corpus = buildWb02bCorpus();
  const rows: VariantRow[] = [];
  for (const id of ["architecture-house", "engineering-circuit"]) {
    const f = corpus.find((x) => x.id === id) as Wb02aFixture;
    const isInk = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < f.w && y < f.h && f.mask[y * f.w + x] !== 0;

    interface VariantPaths {
      variant: string;
      pipeline: string;
      algorithm: "legacy" | "zhang-suen";
      paths: Array<Array<{ x: number; y: number }>>;
      junctionRegions: number;
      unvisitedEdges: number;
      cycleRank: number;
    }
    const variants: VariantPaths[] = [];

    // A — existing production extraction on the LEGACY skeleton
    {
      const skel = skeletonFor("legacy", f.mask, f.w, f.h);
      const { strokes, junctions } = followCenterlines(skel, f.w, f.h);
      variants.push({
        variant: "A",
        pipeline: "existing production extraction (legacy skeletonize + followCenterlines + DP ε=1.2)",
        algorithm: "legacy",
        paths: strokes.map((st) => simplifyPolyline(st.points, 1.2)).filter((p) => p.length >= 2),
        junctionRegions: junctions,
        unvisitedEdges: -1,
        cycleRank: -1,
      });
    }
    // B — canonical thinning + the EXISTING extraction
    {
      const skel = skeletonFor("zhang-suen", f.mask, f.w, f.h);
      const { strokes, junctions } = followCenterlines(skel, f.w, f.h);
      variants.push({
        variant: "B",
        pipeline: "canonical thinning + existing extraction (followCenterlines + DP ε=1.2)",
        algorithm: "zhang-suen",
        paths: strokes.map((st) => simplifyPolyline(st.points, 1.2)).filter((p) => p.length >= 2),
        junctionRegions: junctions,
        unvisitedEdges: -1,
        cycleRank: -1,
      });
    }
    // C + D — the junction-aware pipeline
    for (const [variant, refinement, pipeline] of [
      ["C", "none", "canonical thinning + junction-aware graph extraction"],
      ["D", "protected-anchor", "junction-aware extraction + protected-anchor refinement"],
    ] as const) {
      const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement, arms: armsOf(f) });
      variants.push({
        variant,
        pipeline,
        algorithm: "zhang-suen",
        paths: r.guides.map((g) => g.points),
        junctionRegions: r.contraction.junctions.length,
        unvisitedEdges: r.traversal.unvisitedEdgeIds.length,
        cycleRank: r.graph.cycleRank,
      });
    }

    for (const v of variants) {
      const cov = pathArmCoverages(armsOf(f), v.paths);
      const certified = cov.filter((c) => !f.requiredArms.find((a) => a.id === c.armId)?.advisory);
      // structural skeleton endpoints vs the nearest extracted point
      const skel = skeletonFor(v.algorithm, f.mask, f.w, f.h);
      const g = buildSkeletonGraph(skel, f.w, f.h);
      const allPts = v.paths.flat();
      let worst = 0;
      for (const vtx of g.vertices.filter((x) => x.degree === 1)) {
        let best = Infinity;
        for (const pt of allPts) best = Math.min(best, Math.hypot(pt.x - vtx.x, pt.y - vtx.y));
        if (best !== Infinity) worst = Math.max(worst, best);
      }
      let samples = 0;
      let hit = 0;
      for (const path of v.paths) {
        for (const pt of path) {
          samples++;
          let near = false;
          for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) if (isInk(Math.round(pt.x + dx), Math.round(pt.y + dy))) near = true;
          if (near) hit++;
        }
      }
      rows.push({
        fixture: id,
        variant: v.variant,
        pipeline: v.pipeline,
        algorithm: v.algorithm,
        strokes: v.paths.length,
        closedStrokes: v.paths.filter((pts) => pts.length > 1 && pts[0].x === pts[pts.length - 1].x && pts[0].y === pts[pts.length - 1].y).length,
        junctionRegions: v.junctionRegions,
        unvisitedEdges: v.unvisitedEdges,
        cycleRank: v.cycleRank,
        worstCertifiedArm: certified.length ? Math.min(...certified.map((c) => c.coverage)) : 1,
        meanArmCoverage: certified.length ? certified.reduce((a, b) => a + b.coverage, 0) / certified.length : 1,
        endpointDisplacementMax: Math.round(worst * 100) / 100,
        sourceMaskSupport: samples ? Math.round((hit / samples) * 10000) / 10000 : 1,
      });
    }
  }
  return rows;
}

// --- §19.3 overlays (deterministic SVG) ---------------------------------------

function maskToSvgGroup(mask: Uint8Array, w: number, h: number, color: string, opacity = 1): string {
  // Run-length encoded per row: one wide rect per horizontal ink run —
  // visually identical to per-pixel rects, a fraction of the bytes (the
  // geometry gate parses only the <path d> attributes, never the mask).
  const rects: string[] = [];
  for (let y = 0; y < h; y++) {
    let runStart = -1;
    for (let x = 0; x <= w; x++) {
      const fg = x < w && mask[y * w + x] !== 0;
      if (fg && runStart < 0) runStart = x;
      if (!fg && runStart >= 0) {
        rects.push(`<rect x="${runStart}" y="${y}" width="${x - runStart}" height="1" fill="${color}" fill-opacity="${opacity}"/>`);
        runStart = -1;
      }
    }
  }
  return rects.join("");
}

function graphOverlaySvg(f: Wb02aFixture, graph: ReturnType<typeof buildSkeletonGraph>, contraction: ReturnType<typeof contractJunctions>): string {
  const scale = Math.max(4, Math.floor(640 / Math.max(f.w, f.h)));
  const W = f.w * scale + 40;
  const H = f.h * scale + 70;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="white"/>`);
  parts.push(`<g transform="translate(20,20)">`);
  parts.push(maskToSvgGroup(f.mask, f.w, f.h, "#d9d9d9", 0.9));
  const vertexById = new Map(graph.vertices.map((v) => [v.id, v]));
  // edges grouped into ONE path per kind (orthogonal/diagonal) — visually
  // identical to per-edge <line> elements, a fraction of the bytes
  const segsByKind: Record<string, string[]> = { orthogonal: [], diagonal: [] };
  for (const e of graph.edges) {
    const va = vertexById.get(e.a) as (typeof graph.vertices)[number];
    const vb = vertexById.get(e.b) as (typeof graph.vertices)[number];
    segsByKind[e.kind].push(`M${(va.x * scale + scale / 2).toFixed(0)} ${(va.y * scale + scale / 2).toFixed(0)}L${(vb.x * scale + scale / 2).toFixed(0)} ${(vb.y * scale + scale / 2).toFixed(0)}`);
  }
  parts.push(`<path d="${segsByKind.orthogonal.join("")}" stroke="#2ca02c" stroke-width="0.8" stroke-opacity="0.8" fill="none"/>`);
  if (segsByKind.diagonal.length > 0) {
    parts.push(`<path d="${segsByKind.diagonal.join("")}" stroke="#7b3ff2" stroke-width="0.8" stroke-opacity="0.8" fill="none"/>`);
  }
  for (const jn of contraction.junctions) {
    for (const p of jn.pixels) {
      parts.push(`<rect x="${p.x * scale - 1}" y="${p.y * scale - 1}" width="${scale + 2}" height="${scale + 2}" fill="none" stroke="#d400aa" stroke-width="1"/>`);
    }
    parts.push(`<circle cx="${jn.representative.x * scale + scale / 2}" cy="${jn.representative.y * scale + scale / 2}" r="${scale / 3}" fill="#d400aa"/>`);
    for (const port of jn.ports) {
      parts.push(`<circle cx="${port.point.x * scale + scale / 2}" cy="${port.point.y * scale + scale / 2}" r="${scale / 2.4}" fill="none" stroke="#ffbf00" stroke-width="1.2"/>`);
    }
  }
  parts.push(`</g>`);
  parts.push(`<text x="20" y="${H - 40}" font-family="monospace" font-size="11">${f.id} — junction GRAPH: gray source mask; green orthogonal edges; purple surviving diagonals; magenta = contracted junction regions (+ representative dot); amber rings = ports</text>`);
  parts.push(`<text x="20" y="${H - 24}" font-family="monospace" font-size="11">${graph.vertices.length} vertices · ${graph.edges.length} edges (${graph.edges.filter((e) => e.kind === "diagonal").length} diagonal) · ${graph.suppressedDiagonals} suppressed diagonals · ${contraction.junctions.length} junction regions · cycle rank ${graph.cycleRank}</text>`);
  parts.push(`</svg>`);
  return parts.join("\n");
}

const VARIANT_COLORS: Record<string, string> = { A: "#d62728", B: "#1f77b4", C: "#2ca02c", D: "#9467bd" };

function pathsOverlaySvg(f: Wb02aFixture, variant: string, pipeline: string, paths: Array<Array<{ x: number; y: number }>>, quads?: Array<({ x: number; y: number } | undefined)[] | undefined>): string {
  const scale = Math.max(4, Math.floor(640 / Math.max(f.w, f.h)));
  const W = f.w * scale + 40;
  const H = f.h * scale + 70;
  const color = VARIANT_COLORS[variant] ?? "#333333";
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="white"/>`);
  parts.push(`<g transform="translate(20,20)">`);
  parts.push(maskToSvgGroup(f.mask, f.w, f.h, "#d9d9d9", 0.9));
  paths.forEach((pts, pi) => {
    if (pts.length < 2) return;
    const quad = quads?.[pi];
    const d = pts
      .map((p, i) => {
        const x = (p.x * scale + scale / 2).toFixed(1);
        const y = (p.y * scale + scale / 2).toFixed(1);
        if (i === 0) return `M ${x} ${y}`;
        const c = quad?.[i - 1];
        return c ? `Q ${(c.x * scale + scale / 2).toFixed(1)} ${(c.y * scale + scale / 2).toFixed(1)} ${x} ${y}` : `L ${x} ${y}`;
      })
      .join(" ");
    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`);
    // structural endpoints marked (amber)
    parts.push(`<circle cx="${pts[0].x * scale + scale / 2}" cy="${pts[0].y * scale + scale / 2}" r="2.2" fill="none" stroke="#ffbf00" stroke-width="1"/>`);
    parts.push(`<circle cx="${pts[pts.length - 1].x * scale + scale / 2}" cy="${pts[pts.length - 1].y * scale + scale / 2}" r="2.2" fill="none" stroke="#ffbf00" stroke-width="1"/>`);
  });
  parts.push(`</g>`);
  parts.push(`<text x="20" y="${H - 40}" font-family="monospace" font-size="11">${f.id} — variant ${variant}: ${paths.length} extracted paths vs source mask (amber rings = path endpoints)</text>`);
  parts.push(`<text x="20" y="${H - 24}" font-family="monospace" font-size="11">${pipeline}</text>`);
  parts.push(`</svg>`);
  return parts.join("\n");
}

// --- main ----------------------------------------------------------------------

async function main(): Promise<void> {
  fs.mkdirSync(path.join(evidenceDir, "overlays"), { recursive: true });
  fs.mkdirSync(path.join(evidenceDir, "stage-receipts"), { recursive: true });

  // 1. staged performance + M1-C safeguard reference
  const perfRows = measureStagedPerformance();
  fs.writeFileSync(
    path.join(evidenceDir, "performance-results.json"),
    JSON.stringify(
      {
        probe: "wb02b-performance-results",
        methodology: "same machine/runtime for all comparisons; 1 warmup + 7 measured runs; median and p95 (nearest-rank); TIMED PER STAGE (spec §17.2); the M1-C safeguard reference copy measured under the SAME conditions (spec §17.4)",
        environment: { node: process.version, platform: `${process.platform} ${process.arch}` },
        results: perfRows,
      },
      null,
      2
    ) + "\n"
  );
  console.log(`  performance: ${perfRows.length} stage rows`);

  // 2. variant comparison A–D
  const rows = variantRows();
  fs.writeFileSync(
    path.join(evidenceDir, "variant-comparison.json"),
    JSON.stringify({ probe: "wb02b-variant-comparison", armFloor: WB02B_ARM_COVERAGE_MIN, toleranceLaw: "chebyshev-2 (frozen corpus law)", note: "unvisitedEdges/cycleRank are junction-aware-pipeline quantities (-1 for the production extraction, which exposes neither)", variants: rows }, null, 2) + "\n"
  );
  console.log(`  variant comparison: ${rows.length} rows`);

  // 3. overlays: junction GRAPH + extracted paths per variant + endpoint before/after
  const corpus = buildWb02bCorpus();
  for (const id of ["architecture-house", "engineering-circuit"]) {
    const f = corpus.find((x) => x.id === id) as Wb02aFixture;
    const thin = canonicalThinning(f.mask, f.w, f.h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" });
    const graph = buildSkeletonGraph(thin.skeleton, f.w, f.h);
    const contraction = contractJunctions(graph);
    fs.writeFileSync(path.join(evidenceDir, "overlays", `${id}-junction-graph.svg`), graphOverlaySvg(f, graph, contraction));

    for (const [variant, refinement] of [
      ["A", "production"],
      ["B", "production"],
      ["C", "none"],
      ["D", "protected-anchor"],
    ] as const) {
      let paths: Array<Array<{ x: number; y: number }>>;
      let quads: Array<({ x: number; y: number } | undefined)[] | undefined> | undefined;
      let pipeline: string;
      if (variant === "A" || variant === "B") {
        const skel = variant === "A" ? skeletonize(f.mask, f.w, f.h).skel : thin.skeleton;
        const { strokes } = followCenterlines(skel, f.w, f.h);
        paths = strokes.map((st) => simplifyPolyline(st.points, 1.2)).filter((p) => p.length >= 2);
        pipeline = variant === "A" ? "existing production extraction (legacy skeletonize + followCenterlines + DP)" : "canonical thinning + existing extraction";
      } else {
        const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement, arms: armsOf(f) });
        paths = r.guides.map((g) => g.points);
        quads = r.guides.map((g) => g.quad);
        pipeline = variant === "C" ? "canonical thinning + junction-aware graph extraction" : "junction-aware extraction + protected-anchor refinement";
      }
      fs.writeFileSync(path.join(evidenceDir, "overlays", `${id}-variant-${variant}-extracted-paths.svg`), pathsOverlaySvg(f, variant, pipeline, paths, quads));
    }

    // endpoint before/after (junction-aware pipeline, variant D): each
    // refined guide's start vs the NEAREST raw chain endpoint — merges
    // re-index strokes, so a per-index comparison would be meaningless;
    // the protected-anchor law predicts displacement 0.00 exactly.
    const rD = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "protected-anchor", arms: armsOf(f) });
    const rawEndpoints = rD.strokes.flatMap((s) => [s.points[0], s.points[s.points.length - 1]]);
    const endpointRows = rD.guides.map((g) => {
      let best = Infinity;
      let at: { x: number; y: number } | null = null;
      for (const e of rawEndpoints) {
        const d = Math.hypot(e.x - g.points[0].x, e.y - g.points[0].y);
        if (d < best) {
          best = d;
          at = e;
        }
      }
      return { guide: g.pathId, refinedStart: { x: g.points[0].x, y: g.points[0].y }, nearestRawChainEndpoint: at, displacementPx: Math.round(best * 100) / 100 };
    });
    fs.writeFileSync(
      path.join(evidenceDir, "stage-receipts", `${id}-endpoints-before-after.json`),
      JSON.stringify({ probe: "wb02b-endpoint-comparison", fixture: id, methodology: "each refined guide's start vs the nearest raw chain endpoint (merges re-index strokes); the protected-anchor law predicts 0.00", rows: endpointRows }, null, 2) + "\n"
    );
    const maxDisp = Math.max(...endpointRows.map((r) => r.displacementPx));
    console.log(`  ${id}: ${rD.guides.length} guides, max endpoint displacement ${maxDisp}px`);
  }

  // 4. the §13 receipts of the two benchmarks, committed as evidence
  for (const id of ["architecture-house", "engineering-circuit"]) {
    const f = corpus.find((x) => x.id === id) as Wb02aFixture;
    const r = extractJunctionAware(f.mask, f.w, f.h, { thinning: "zhang-suen", refinement: "protected-anchor", arms: armsOf(f) });
    fs.writeFileSync(path.join(evidenceDir, "stage-receipts", `${id}-stage-receipts.json`), JSON.stringify({ probe: "wb02b-stage-receipts", fixture: id, receipts: r.receipts }, null, 2) + "\n");
  }

  console.log("  overlays + receipts written");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
