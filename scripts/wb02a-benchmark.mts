#!/usr/bin/env node
/**
 * WB-02A — the benchmark + evidence generator (spec §17, §19.3, §20).
 *
 *   node --import tsx scripts/wb02a-benchmark.mts [evidenceDir]
 *
 * Produces, under docs/demos/wb02a-canonical-thinning/:
 *   - fixture-manifest.json     — every fixture: generator version, params,
 *                                 input SHA-256, required topology, required
 *                                 arms, tolerances (spec §15.7)
 *   - topology-results.json     — per-fixture SkeletonFixtureEvidence for
 *                                 legacy / zhang-suen / guo-hall (spec §20.1)
 *   - performance-results.json  — 128/256/512/1024 sparse+dense, warmup,
 *                                 median + p95, working-memory estimate
 *                                 (spec §17.2, §17.3)
 *   - variant-overlays/*.svg    — §19.3 intermediate geometry evidence for
 *                                 the two benchmark illustrations: source
 *                                 mask, raw skeletons, overlays, endpoint +
 *                                 junction visualization, arm coverage, the
 *                                 existing graph-extraction output and the
 *                                 final drawable paths (variants A/B/C/D)
 *
 * Four rendered comparison VIDEOS (spec §19.2) are NOT produced here — the
 * native renderer + real-Chromium rig is outside this environment; the
 * blocker is recorded explicitly in comparison.md (spec §12.2/§22 discipline:
 * never fabricate rendered evidence).
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { describeTopology } from "../src/lib/ibismuh/whiteboard/topology-evaluation";
import { followCenterlines, simplifyPolyline } from "../src/lib/ibismuh/whiteboard/trace";
import {
  buildFixtureCorpus,
  buildHeldOutCorpus,
  FIXTURE_GENERATOR_VERSION,
  measureArmCoverage,
  measureDeviation,
  WB02A_ARM_COVERAGE_MIN,
  WB02A_ARM_COVERAGE_TOLERANCE,
  type Wb02aFixture,
} from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const evidenceDir = process.argv[2] ?? path.join(root, "docs", "demos", "wb02a-canonical-thinning");

const sha256 = (bytes: Uint8Array): string => crypto.createHash("sha256").update(bytes).digest("hex");
const ink = (m: Uint8Array): number => {
  let n = 0;
  for (const v of m) n += v;
  return n;
};

type Algo = "legacy" | "zhang-suen" | "guo-hall";
const CANDIDATES: Algo[] = ["legacy", "zhang-suen", "guo-hall"];

function runLegacy(mask: Uint8Array, w: number, h: number): { skel: Uint8Array; iterations: number } {
  // faithful port of the production legacy skeletonize (trace.ts@main) — the
  // battery owns the authoritative port; this is the same engine for evidence
  const ZS = [
    [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
  ] as const;
  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  let iterations = 0;
  for (let pass = 0; pass < 64; pass++) {
    let deleted = 0;
    for (let step = 0; step < 2; step++) {
      nxt.set(cur);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          const seq = [
            cur[i + ZS[0][1] * w + ZS[0][0]], cur[i + ZS[1][1] * w + ZS[1][0]],
            cur[i + ZS[2][1] * w + ZS[2][0]], cur[i + ZS[3][1] * w + ZS[3][0]],
            cur[i + ZS[4][1] * w + ZS[4][0]], cur[i + ZS[5][1] * w + ZS[5][0]],
            cur[i + ZS[6][1] * w + ZS[6][0]], cur[i + ZS[7][1] * w + ZS[7][0]],
          ];
          let b = 0;
          let a = 0;
          for (let k = 0; k < 8; k++) {
            b += seq[k];
            if (seq[k] === 0 && seq[(k + 1) % 8] === 1) a++;
          }
          if (b < 2 || b > 6 || a !== 1) continue;
          const p2 = seq[0];
          const p4 = seq[2];
          const p6 = seq[4];
          const p8 = seq[6];
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p8 * p2 * p4 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          nxt[i] = 0;
          deleted++;
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      if (deleted === 0) break;
    }
    iterations = pass + 1;
    if (deleted === 0) break;
  }
  return { skel: cur, iterations };
}

function runThinning(algo: Algo, mask: Uint8Array, w: number, h: number): { skeleton: Uint8Array; iterations: number; converged: boolean; terminationReason: string; deletedPixels: number } {
  if (algo === "legacy") {
    const r = runLegacy(mask, w, h);
    return { skeleton: r.skel, iterations: r.iterations, converged: true, terminationReason: "converged (legacy semantics — no convergence contract)", deletedPixels: ink(mask) - ink(r.skel) };
  }
  const r = canonicalThinning(mask, w, h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
  return { skeleton: r.skeleton, iterations: r.cycles, converged: r.converged, terminationReason: r.terminationReason, deletedPixels: r.deletedPixels };
}

interface FixtureEvidence {
  fixtureId: string;
  inputHash: string;
  algorithm: string;
  converged: boolean;
  cycles: number;
  foregroundComponentsBefore: number;
  foregroundComponentsAfter: number;
  holesBefore: number;
  holesAfter: number;
  requiredArmCoverage: Record<string, number>;
  endpointCount: number;
  junctionClusterCount: number;
  meanDeviation?: number;
  p95Deviation?: number;
  maxDeviation?: number;
  oraclePixelDifference?: number;
  runtimeMs: number;
  skeletonHash: string;
  result: "passed" | "failed" | "blocked";
  notes?: string[];
}

function oracleDiffFromManifest(skeletonHash: string, oracleManifest: { fixtureComparisons?: Array<{ fixtureId: string; algorithm: string; equal: boolean; oracleSha256: string }> }, fixtureId: string, algo: string): number | undefined {
  if (!oracleManifest || !oracleManifest.fixtureComparisons) return undefined;
  const entry = oracleManifest.fixtureComparisons.find((r) => r.fixtureId === `fixture-${fixtureId}` && r.algorithm === algo);
  if (!entry) return undefined;
  return entry.equal && entry.oracleSha256 === skeletonHash ? 0 : 1;
}

function collectEvidence(fixtures: Wb02aFixture[], oracleManifest: { fixtureComparisons?: Array<{ fixtureId: string; algorithm: string; equal: boolean; oracleSha256: string }> } | null, heldOut: boolean): FixtureEvidence[] {
  const out: FixtureEvidence[] = [];
  for (const f of fixtures) {
    const inputHash = sha256(f.mask);
    const before = describeTopology(f.mask, f.w, f.h);
    const expectation = f.expectations ?? {};
    for (const algo of CANDIDATES) {
      const t0 = performance.now();
      const r = runThinning(algo, f.mask, f.w, f.h);
      const runtimeMs = performance.now() - t0;
      const after = describeTopology(r.skeleton, f.w, f.h);
      const cov = measureArmCoverage(r.skeleton, f.w, f.h, f.requiredArms);
      const coverage: Record<string, number> = {};
      for (const c of cov) coverage[c.armId] = Math.round(c.coverage * 10000) / 10000;
      const allSamples = f.requiredArms.flatMap((a) => a.samples);
      const dev = measureDeviation(r.skeleton, f.w, f.h, allSamples) ?? undefined;
      const skeletonHash = sha256(r.skeleton);
      const notes: string[] = [];
      let result: FixtureEvidence["result"] = "passed";

      const certifiedArms = cov.filter((c) => !f.requiredArms.find((a) => a.id === c.armId)?.advisory);
      const topologyPreserved =
        after.foregroundComponents === before.foregroundComponents && after.holes === before.holes;
      const armsOk = certifiedArms.every((c) => c.coverage >= WB02A_ARM_COVERAGE_MIN);
      const expected = expectation[algo as "legacy" | "zhang-suen" | "guo-hall"];
      if (expected === "known-collapse") {
        notes.push("pre-registered known-collapse expectation (recorded at freeze; oracle-arbitrated canonical behavior)");
      } else if (!topologyPreserved) {
        result = "failed";
        notes.push(`topology moved: comps ${before.foregroundComponents}→${after.foregroundComponents}, holes ${before.holes}→${after.holes}`);
      } else if (!armsOk) {
        result = "failed";
        const bad = certifiedArms.filter((c) => c.coverage < WB02A_ARM_COVERAGE_MIN).map((c) => `${c.armId}@${c.coverage.toFixed(2)}`);
        notes.push(`certified arm coverage below ${(WB02A_ARM_COVERAGE_MIN * 100).toFixed(0)}%: ${bad.join(", ")}`);
      }
      if (!r.converged) {
        notes.push("NOT converged (cycle limit) — explicitly reported");
        if (algo !== "legacy") result = "failed";
      }
      if (heldOut) notes.push("held-out fixture (frozen before evaluation)");
      const oraclePixelDifference = oracleDiffFromManifest(skeletonHash, oracleManifest, f.id, algo === "legacy" ? "zhang-suen" : algo);
      if (algo !== "legacy" && oraclePixelDifference !== undefined && oraclePixelDifference !== 0) {
        notes.push("ORACLE MISMATCH — see oracle-manifest.json");
        result = "failed";
      }
      out.push({
        fixtureId: f.id,
        inputHash,
        algorithm: algo,
        converged: r.converged,
        cycles: r.iterations,
        foregroundComponentsBefore: before.foregroundComponents,
        foregroundComponentsAfter: after.foregroundComponents,
        holesBefore: before.holes,
        holesAfter: after.holes,
        requiredArmCoverage: coverage,
        endpointCount: after.endpoints,
        junctionClusterCount: after.junctionClusters,
        meanDeviation: dev?.mean,
        p95Deviation: dev?.p95,
        maxDeviation: dev?.max,
        oraclePixelDifference,
        runtimeMs: Math.round(runtimeMs * 1000) / 1000,
        skeletonHash,
        result,
        notes: notes.length ? notes : undefined,
      });
    }
  }
  return out;
}

// --- performance (spec §17) ---------------------------------------------------

interface PerfCase {
  name: string;
  w: number;
  h: number;
  density: "sparse" | "dense";
  mask: Uint8Array;
}

function buildPerfCases(): PerfCase[] {
  const cases: PerfCase[] = [];
  for (const size of [128, 256, 512, 1024]) {
    // sparse: a few long strokes + circles (~2% density)
    const sparse = new Uint8Array(size * size);
    const put = (x: number, y: number) => { if (x >= 0 && y >= 0 && x < size && y < size) sparse[y * size + x] = 1; };
    const thickLine = (x0: number, y0: number, x1: number, y1: number, t: number) => {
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
    cases.push({ name: `${size}-sparse`, w: size, h: size, density: "sparse", mask: sparse });
    // dense: 45° hatch at 8px spacing with 3px strokes (~25% density)
    const dense = new Uint8Array(size * size);
    for (let c = -size; c < size; c += 8) {
      for (let k = 0; k <= size; k++) {
        const x = c + k;
        const y = k;
        for (let dy = 0; dy < 3; dy++) {
          const xx = x;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < size && yy < size) dense[yy * size + xx] = 1;
        }
      }
    }
    cases.push({ name: `${size}-dense`, w: size, h: size, density: "dense", mask: dense });
  }
  return cases;
}

interface PerfRecord {
  case: string;
  width: number;
  height: number;
  density: string;
  inputForegroundDensity: number;
  algorithm: string;
  cycles: number;
  converged: boolean;
  runsMs: number[];
  medianMs: number;
  p95Ms: number;
  warmupMs: number;
  estimatedWorkingMemoryBytes: number;
}

function measurePerformance(): PerfRecord[] {
  const records: PerfRecord[] = [];
  for (const c of buildPerfCases()) {
    const density = ink(c.mask) / (c.w * c.h);
    const paddedBytes = (c.w + 2) * (c.h + 2);
    for (const algo of CANDIDATES) {
      // warmup (spec §17.3)
      const tWarm0 = performance.now();
      runThinning(algo, c.mask, c.w, c.h);
      const warmupMs = performance.now() - tWarm0;
      const runsMs: number[] = [];
      let cycles = 0;
      let converged = false;
      for (let run = 0; run < 7; run++) {
        const t0 = performance.now();
        const r = runThinning(algo, c.mask, c.w, c.h);
        runsMs.push(performance.now() - t0);
        cycles = r.iterations;
        converged = r.converged;
      }
      const sorted = [...runsMs].sort((a, b) => a - b);
      const medianMs = sorted[Math.floor(sorted.length / 2)];
      const p95Ms = sorted[Math.min(sorted.length - 1, Math.floor(0.95 * (sorted.length - 1) + 0.5))];
      records.push({
        case: c.name,
        width: c.w,
        height: c.h,
        density: c.density,
        inputForegroundDensity: Math.round(density * 10000) / 10000,
        algorithm: algo,
        cycles,
        converged,
        runsMs: runsMs.map((v) => Math.round(v * 1000) / 1000),
        medianMs: Math.round(medianMs * 1000) / 1000,
        p95Ms: Math.round(p95Ms * 1000) / 1000,
        warmupMs: Math.round(warmupMs * 1000) / 1000,
        // normalized copy + padded mask + two ping-pong buffers
        estimatedWorkingMemoryBytes: 4 * paddedBytes,
      });
    }
  }
  return records;
}

// --- §19.3 overlay evidence (deterministic SVG, no binaries) -------------------

function maskToSvgGroup(mask: Uint8Array, w: number, h: number, color: string, opacity = 1): string {
  const rects: string[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="${color}" fill-opacity="${opacity}"/>`);
    }
  }
  return rects.join("");
}

function overlaySvg(f: Wb02aFixture, variantSkeletons: Map<Algo, { skeleton: Uint8Array }>): string {
  const scale = Math.max(2, Math.floor(640 / Math.max(f.w, f.h)));
  const W = f.w * scale + 40;
  const H = f.h * scale + 70;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="white"/>`);
  parts.push(`<g transform="translate(20,20)">`);
  parts.push(maskToSvgGroup(f.mask, f.w, f.h, "#c8c8c8", 0.9)); // source mask (light gray)
  const colors: Record<Algo, string> = { legacy: "#d62728", "zhang-suen": "#1f77b4", "guo-hall": "#2ca02c" };
  for (const [algo, run] of variantSkeletons) {
    const skel = run.skeleton;
    parts.push(`<g transform="translate(${algo === "legacy" ? 0 : algo === "zhang-suen" ? 1 : 2},0)">`);
    parts.push(maskToSvgGroup(skel, f.w, f.h, colors[algo], 0.85));
    parts.push(`</g>`);
  }
  // endpoints (amber) + junction clusters (magenta) of the SELECTED variant
  const ghRun = variantSkeletons.get("guo-hall");
  if (!ghRun) throw new Error(`overlaySvg: fixture ${f.id} has no guo-hall run`);
  const selected = ghRun.skeleton;
  const t = describeTopology(selected, f.w, f.h);
  const deg = (i: number): number => {
    const x = i % f.w;
    const y = (i - x) / f.w;
    let d = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= f.w || ny >= f.h) continue;
      if (selected[ny * f.w + nx]) d++;
    }
    return d;
  };
  for (let i = 0; i < selected.length; i++) {
    if (!selected[i]) continue;
    const d = deg(i);
    if (d === 1 || d >= 3) {
      const x = i % f.w;
      const y = (i - x) / f.w;
      parts.push(`<rect x="${x * scale - 1}" y="${y * scale - 1}" width="${scale + 2}" height="${scale + 2}" fill="none" stroke="${d === 1 ? "#ffbf00" : "#d400aa"}" stroke-width="1"/>`);
    }
  }
  parts.push(`</g>`);
  parts.push(`<text x="20" y="${H - 40}" font-family="monospace" font-size="11">${f.id} — gray: source mask; red: legacy (A); blue: canonical ZS (B); green: canonical GH (C); amber boxes: endpoints; magenta boxes: junction pixels (${t.junctionPixels}px / ${t.junctionClusters} clusters)</text>`);
  parts.push(`<text x="20" y="${H - 24}" font-family="monospace" font-size="11">coverage floor ${(WB02A_ARM_COVERAGE_MIN * 100).toFixed(0)}% · tolerance ${WB02A_ARM_COVERAGE_TOLERANCE}px Chebyshev · generator ${FIXTURE_GENERATOR_VERSION}</text>`);
  parts.push(`</svg>`);
  return parts.join("\n");
}

function strokesToSvg(strokes: { points: { x: number; y: number }[] }[], w: number, h: number, title: string, color: string): string {
  const scale = Math.max(2, Math.floor(640 / Math.max(w, h)));
  const W = w * scale + 40;
  const H = h * scale + 60;
  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
  parts.push(`<rect width="${W}" height="${H}" fill="white"/>`);
  parts.push(`<g transform="translate(20,20)">`);
  for (const st of strokes) {
    if (st.points.length < 2) continue;
    const d = st.points.map((p, i) => `${i === 0 ? "M" : "L"}${(p.x * scale).toFixed(1)},${(p.y * scale).toFixed(1)}`).join(" ");
    parts.push(`<path d="${d}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round"/>`);
  }
  parts.push(`</g>`);
  parts.push(`<text x="20" y="${H - 20}" font-family="monospace" font-size="11">${title} — ${strokes.length} strokes</text>`);
  parts.push(`</svg>`);
  return parts.join("\n");
}

// --- variant D: the reconciled candidate selection (spec §11) -----------------

function selectCandidate(
  f: Wb02aFixture,
  runs: Map<Algo, { skeleton: Uint8Array; cycles: number; converged: boolean; runtimeMs: number }>
): { algorithm: Algo; reason: string } {
  // lexicographic (spec §11.2): required topology → certified arm coverage →
  // endpoint/junction fidelity → geometric deviation → runtime.
  const before = describeTopology(f.mask, f.w, f.h);
  const eligible: Array<{ algo: Algo; topologyOk: boolean; worstArm: number; junctions: number; dev: number; runtimeMs: number; reason: string }> = [];
  for (const algo of ["zhang-suen", "guo-hall"] as const) {
    const run = runs.get(algo);
    if (!run) continue;
    const after = describeTopology(run.skeleton, f.w, f.h);
    const topologyOk = after.foregroundComponents === before.foregroundComponents && after.holes === before.holes;
    if (!run.converged) continue; // §11.1 rejection: never converged ⇒ rejected
    if (!topologyOk && f.expectations?.[algo] !== "known-collapse") continue;
    const cov = measureArmCoverage(run.skeleton, f.w, f.h, f.requiredArms);
    const certified = cov.filter((c) => !f.requiredArms.find((a) => a.id === c.armId)?.advisory);
    const worstArm = certified.length ? Math.min(...certified.map((c) => c.coverage)) : 1;
    if (certified.length && worstArm < WB02A_ARM_COVERAGE_MIN && f.expectations?.[algo] !== "known-collapse") continue;
    const allSamples = f.requiredArms.flatMap((a) => a.samples);
    const dev = measureDeviation(run.skeleton, f.w, f.h, allSamples);
    eligible.push({
      algo,
      topologyOk,
      worstArm,
      junctions: after.junctionClusters,
      dev: dev ? dev.mean : 9,
      runtimeMs: run.runtimeMs,
      reason: `topology ${topologyOk ? "preserved" : "known-collapse"}, worst certified arm ${worstArm.toFixed(3)}, mean deviation ${dev ? dev.mean.toFixed(2) : "n/a"} px, ${after.junctionClusters} junction clusters`,
    });
  }
  if (eligible.length === 0) return { algorithm: "legacy", reason: "no canonical candidate satisfied the frozen checks — legacy stays (explicit uncertified result, spec §11.3)" };
  eligible.sort((a, b) => {
    if (a.topologyOk !== b.topologyOk) return a.topologyOk ? -1 : 1;
    if (Math.abs(a.worstArm - b.worstArm) > 1e-9) return b.worstArm - a.worstArm;
    if (a.dev !== b.dev) return a.dev - b.dev;
    return a.runtimeMs - b.runtimeMs;
  });
  const pick = eligible[0];
  return { algorithm: pick.algo, reason: pick.reason };
}

// --- main ----------------------------------------------------------------------

async function main(): Promise<void> {
  fs.mkdirSync(path.join(evidenceDir, "variant-overlays"), { recursive: true });

  const oracleManifestPath = path.join(evidenceDir, "oracle-fixture-comparisons.json");
  let oracleManifest: { fixtureComparisons?: Array<{ fixtureId: string; algorithm: string; equal: boolean; oracleSha256: string }> } | null = null;
  if (fs.existsSync(oracleManifestPath)) {
    const raw = JSON.parse(fs.readFileSync(oracleManifestPath, "utf8")) as { results?: Array<{ fixtureId: string; algorithm: string; equal: boolean; oracleSha256: string }> };
    oracleManifest = { fixtureComparisons: raw.results ?? [] };
  }

  const corpus = buildFixtureCorpus();
  const heldOut = buildHeldOutCorpus();

  // fixture manifest (spec §15.7, §20)
  const fixtureManifest = {
    probe: "wb02a-fixture-manifest",
    generatorVersion: FIXTURE_GENERATOR_VERSION,
    tolerance: { armCoverageMin: WB02A_ARM_COVERAGE_MIN, armTolerancePx: WB02A_ARM_COVERAGE_TOLERANCE, connectivity: "foreground 8-connected / background 4-connected" },
    freezeDiscipline: "annotations and the 95% floor were fixed from the specification BEFORE held-out evaluation; annotation self-consistency is pinned in the battery; no threshold was tuned after examining held-out results",
    dev: corpus.map((f) => ({
      id: f.id,
      category: f.category,
      description: f.description,
      w: f.w,
      h: f.h,
      inputSha256: sha256(f.mask),
      foregroundPixels: ink(f.mask),
      requiredTopology: f.requiredTopology,
      requiredArms: f.requiredArms.map((a) => ({ id: a.id, samples: a.samples.length, anchored: !!a.anchor, advisory: !!a.advisory })),
      expectations: f.expectations ?? null,
      seed: f.id.includes("seed") ? f.id : undefined,
    })),
    heldOut: heldOut.map((f) => ({
      id: f.id,
      category: f.category,
      description: f.description,
      w: f.w,
      h: f.h,
      inputSha256: sha256(f.mask),
      foregroundPixels: ink(f.mask),
      requiredTopology: f.requiredTopology,
      requiredArms: f.requiredArms.map((a) => ({ id: a.id, samples: a.samples.length, anchored: !!a.anchor, advisory: !!a.advisory })),
      expectations: f.expectations ?? null,
    })),
  };
  fs.writeFileSync(path.join(evidenceDir, "fixture-manifest.json"), JSON.stringify(fixtureManifest, null, 2) + "\n");

  // topology results (spec §20.1) — dev + held-out, all three algorithms
  const devEvidence = collectEvidence(corpus, oracleManifest, false);
  const heldOutEvidence = collectEvidence(heldOut, oracleManifest, true);
  function summarize(evidence: FixtureEvidence[]) {
    const byAlgo: Record<string, { passed: number; failed: number; fixtures: number }> = {};
    for (const e of evidence) {
      byAlgo[e.algorithm] ??= { passed: 0, failed: 0, fixtures: 0 };
      byAlgo[e.algorithm].fixtures++;
      if (e.result === "passed") byAlgo[e.algorithm].passed++;
      else byAlgo[e.algorithm].failed++;
    }
    return byAlgo;
  }
  const topologyResults = {
    probe: "wb02a-topology-results",
    generatorVersion: FIXTURE_GENERATOR_VERSION,
    contract: "SkeletonFixtureEvidence (WB-02A spec §20.1) — unavailable measurements are ABSENT, never zero",
    devResults: devEvidence,
    heldOutResults: heldOutEvidence,
    summary: {
      dev: summarize(devEvidence),
      heldOut: summarize(heldOutEvidence),
    },
  };
  fs.writeFileSync(path.join(evidenceDir, "topology-results.json"), JSON.stringify(topologyResults, null, 2) + "\n");

  // performance (spec §17)
  const perf = measurePerformance();
  fs.writeFileSync(
    path.join(evidenceDir, "performance-results.json"),
    JSON.stringify(
      {
        probe: "wb02a-performance-results",
        methodology: "same machine/runtime for all comparisons; 1 warmup + 7 measured runs; median and p95 (nearest-rank) reported; cold start separated via warmupMs; memory is an ESTIMATE (4 padded typed buffers), not a measured peak",
        environment: { node: process.version, platform: `${process.platform} ${process.arch}` },
        results: perf,
      },
      null,
      2
    ) + "\n"
  );

  // §19.3 overlays for the two benchmark illustrations (variants A/B/C/D)
  const benchmarks = corpus.filter((f) => f.id === "architecture-house" || f.id === "engineering-circuit");
  const variantSummary: Array<{ fixture: string; variant: string; algorithm: string; cycles: number; converged: boolean; skeletonPx: number; strokes: number; junctionClusters: number; endpoints: number; components: number; holes: number; selectionReason?: string }> = [];
  for (const f of benchmarks) {
    const runs = new Map<Algo, { skeleton: Uint8Array; cycles: number; converged: boolean; runtimeMs: number }>();
    for (const algo of CANDIDATES) {
      const t0 = performance.now();
      const r = runThinning(algo, f.mask, f.w, f.h);
      runs.set(algo, { skeleton: r.skeleton, cycles: r.iterations, converged: r.converged, runtimeMs: performance.now() - t0 });
    }
    fs.writeFileSync(path.join(evidenceDir, "variant-overlays", `${f.id}-overlay.svg`), overlaySvg(f, runs));
    // the existing graph-extraction output + final drawable paths, per variant
    const colors: Record<Algo, string> = { legacy: "#d62728", "zhang-suen": "#1f77b4", "guo-hall": "#2ca02c" };
    const selection = selectCandidate(f, runs);
    const variantMap: Record<string, Algo> = { A: "legacy", B: "zhang-suen", C: "guo-hall", D: selection.algorithm };
    for (const [variant, algo] of Object.entries(variantMap)) {
      const run = runs.get(algo);
      if (!run) continue;
      const skel = run.skeleton;
      const { strokes } = followCenterlines(skel, f.w, f.h);
      fs.writeFileSync(
        path.join(evidenceDir, "variant-overlays", `${f.id}-variant-${variant}-graph-extraction.svg`),
        strokesToSvg(strokes, f.w, f.h, `${f.id} — variant ${variant} (${algo}) — existing followCenterlines output`, colors[algo])
      );
      const simplified = strokes.map((st) => ({ points: simplifyPolyline(st.points, 1.2) }));
      fs.writeFileSync(
        path.join(evidenceDir, "variant-overlays", `${f.id}-variant-${variant}-drawable-paths.svg`),
        strokesToSvg(simplified, f.w, f.h, `${f.id} — variant ${variant} (${algo}) — final drawable paths (DP ε=1.2)`, colors[algo])
      );
      const after = describeTopology(skel, f.w, f.h);
      variantSummary.push({
        fixture: f.id,
        variant,
        algorithm: algo,
        cycles: run.cycles,
        converged: run.converged,
        skeletonPx: ink(skel),
        strokes: strokes.length,
        junctionClusters: after.junctionClusters,
        endpoints: after.endpoints,
        components: after.foregroundComponents,
        holes: after.holes,
        selectionReason: variant === "D" ? selection.reason : undefined,
      });
    }
  }
  fs.writeFileSync(
    path.join(evidenceDir, "variant-summary.json"),
    JSON.stringify({ probe: "wb02a-variant-summary", note: "variants A–C are algorithms; variant D is the §11 lexicographic candidate selection over B/C", variants: variantSummary }, null, 2) + "\n"
  );

  console.log(`  fixture manifest: ${corpus.length} dev + ${heldOut.length} held-out fixtures`);
  console.log(`  topology results: ${devEvidence.length} dev + ${heldOutEvidence.length} held-out evidence rows`);
  console.log(`  performance: ${perf.length} records`);
  console.log(`  overlays: ${benchmarks.length} benchmark illustrations × (overlay + 4 variants × (graph + drawable))`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
