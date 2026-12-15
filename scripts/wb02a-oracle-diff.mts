/**
 * WB-02A — the OpenCV differential-verification orchestrator (DEVELOPMENT
 * ONLY, spec §12). Builds oracle inputs under IDENTICAL padding semantics,
 * runs the pinned cv2 5.1.0 oracle (scripts/wb02a_cv2_oracle.py), and
 * compares byte-exact against the canonical TypeScript module:
 *
 *   1. the exhaustive 256-neighborhood decision table, per algorithm, run to
 *      convergence on padded 5×5s (spec §13 — "run to convergence" protocol,
 *      the same discipline as the M1-C audit's cv2-arbitration receipt);
 *   2. every fixture of the corpus + held-out set, per algorithm;
 *   3. the §14 convergence-regression fixture.
 *
 * Comparison law (spec §12.1): for fully converged results, EXACT pixel
 * equality on the unpadded image — any mismatch is investigated, never
 * weakened away.
 *
 * Usage: node --import tsx scripts/wb02a-oracle-diff.mts [evidenceDir]
 * Exit 0 = every comparison byte-equal; exit 1 = mismatch (recorded, not
 * weakened); exit 2 = oracle unavailable (BLOCKED recorded explicitly).
 */

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  canonicalThinning,
} from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import {
  buildFixtureCorpus,
  buildHeldOutCorpus,
  FIXTURE_GENERATOR_VERSION,
  type Wb02aFixture,
} from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const evidenceDir = process.argv[2] ?? path.join(root, "docs", "demos", "wb02a-canonical-thinning");

const sha256 = (bytes: Uint8Array): string => crypto.createHash("sha256").update(bytes).digest("hex");

function padForOracle(mask: Uint8Array, w: number, h: number): { bytes: Uint8Array; w: number; h: number } {
  // one-pixel zero border, foreground 255 — IDENTICAL padding to the TS
  // module's internal zero-pad (spec §8.2, §12)
  const W = w + 2;
  const H = h + 2;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[(y + 1) * W + (x + 1)] = mask[y * w + x] ? 255 : 0;
  }
  return { bytes: out, w: W, h: H };
}

function stripBorder(mask: Uint8Array, w: number, h: number): Uint8Array {
  const W = w + 2;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = mask[(y + 1) * W + (x + 1)];
  }
  // normalize the oracle result back to zero and one (spec §12) — the oracle
  // works in 0/255, the canonical module in 0/1
  for (let i = 0; i < out.length; i++) out[i] = out[i] ? 1 : 0;
  return out;
}

interface Case {
  name: string;
  mask: Uint8Array;
  w: number;
  h: number;
}

function buildDecisionTableCases(): Case[] {
  // 256 neighborhoods embedded at the center of a 5×5, zero border. Bit
  // order: bit0 = p2 (N) … bit7 = p9 (NW) — the canonical-thinning.ts
  // documented order (THINNING_BIT_ORDER).
  const cases: Case[] = [];
  for (let idx = 0; idx < 256; idx++) {
    const w = 5;
    const h = 5;
    const mask = new Uint8Array(w * h);
    const put = (dx: number, dy: number, v: number) => {
      mask[(2 + dy) * w + (2 + dx)] = v;
    };
    put(0, -1, (idx & (1 << 0)) ? 1 : 0); // p2 N
    put(1, -1, (idx & (1 << 1)) ? 1 : 0); // p3 NE
    put(1, 0, (idx & (1 << 2)) ? 1 : 0); // p4 E
    put(1, 1, (idx & (1 << 3)) ? 1 : 0); // p5 SE
    put(0, 1, (idx & (1 << 4)) ? 1 : 0); // p6 S
    put(-1, 1, (idx & (1 << 5)) ? 1 : 0); // p7 SW
    put(-1, 0, (idx & (1 << 6)) ? 1 : 0); // p8 W
    put(-1, -1, (idx & (1 << 7)) ? 1 : 0); // p9 NW
    mask[2 * w + 2] = 1; // the foreground center
    cases.push({ name: `decision-table-${idx}`, mask, w, h });
  }
  return cases;
}

function fixtureCases(fixtures: Wb02aFixture[]): Case[] {
  return fixtures.map((f) => ({ name: `fixture-${f.id}`, mask: f.mask, w: f.w, h: f.h }));
}

async function main(): Promise<number> {
  fs.mkdirSync(evidenceDir, { recursive: true });

  // --- oracle availability probe ------------------------------------------
  let pythonOk = false;
  let pythonError = "";
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb02a-oracle-"));
  try {
    const probeJob = path.join(tmp, "probe.json");
    const probeFile = path.join(tmp, "probe.bin");
    const probe = new Uint8Array(25);
    probe[12] = 255; // single center pixel
    fs.writeFileSync(probeFile, probe);
    fs.writeFileSync(probeJob, JSON.stringify({ inputs: [{ name: "probe", file: probeFile, w: 5, h: 5 }], algorithms: ["zhang-suen"] }));
    const out = execFileSync("python3", [path.join(root, "scripts", "wb02a_cv2_oracle.py"), "--job", probeJob, "--outdir", tmp], { encoding: "utf8", timeout: 120000 });
    JSON.parse(out);
    pythonOk = true;
  } catch (err) {
    pythonError = err instanceof Error ? err.message : String(err);
  }

  if (!pythonOk) {
    const blocked = {
      probe: "wb02a-opencv-differential",
      status: "BLOCKED",
      reason: "python3/cv2 oracle unavailable in this environment",
      detail: pythonError,
      recordedAt: new Date().toISOString(),
      note: "No OpenCV output fabricated; no locally generated TypeScript result is labeled an independent oracle (spec §12.2).",
    };
    fs.writeFileSync(path.join(evidenceDir, "oracle-manifest.json"), JSON.stringify(blocked, null, 2) + "\n");
    console.error(`  BLOCKED: the cv2 oracle could not run: ${pythonError}`);
    return 2;
  }

  // --- build all cases ------------------------------------------------------
  const cases: Case[] = [
    ...buildDecisionTableCases(),
    ...fixtureCases(buildFixtureCorpus()),
    ...fixtureCases(buildHeldOutCorpus()),
  ];
  const algorithms = ["zhang-suen", "guo-hall"] as const;

  const job = { inputs: [], algorithms: [...algorithms] } as { inputs: Array<{ name: string; file: string; w: number; h: number }>; algorithms: string[] };
  for (const c of cases) {
    const padded = padForOracle(c.mask, c.w, c.h);
    const file = path.join(tmp, `${c.name}.bin`);
    fs.writeFileSync(file, padded.bytes);
    job.inputs.push({ name: c.name, file, w: padded.w, h: padded.h });
  }
  const jobFile = path.join(tmp, "job.json");
  fs.writeFileSync(jobFile, JSON.stringify(job));

  // --- run the pinned oracle -----------------------------------------------
  const oracleOut = JSON.parse(
    execFileSync("python3", [path.join(root, "scripts", "wb02a_cv2_oracle.py"), "--job", jobFile, "--outdir", tmp], { encoding: "utf8", timeout: 600000 })
  ) as {
    cv2Version: string;
    numpyVersion: string;
    pinned: string;
    results: Record<string, Record<string, { sha256: string; foregroundPixels: number; file: string }>>;
  };

  // --- compare byte-exact ----------------------------------------------------
  const neighborhood: Array<{ config: number; algorithm: string; equal: boolean; oracleSkeletonPx: number; canonicalSkeletonPx: number }> = [];
  const fixtures: Array<{ fixtureId: string; algorithm: string; equal: boolean; oracleSha256: string; canonicalSha256: string; oracleSkeletonPx: number; canonicalSkeletonPx: number; converged: boolean; cycles: number }> = [];
  let mismatches = 0;

  for (const c of cases) {
    for (const algo of algorithms) {
      const oracle = oracleOut.results[c.name][algo];
      const oraclePadded = new Uint8Array(fs.readFileSync(path.join(tmp, oracle.file)));
      const oracleStripped = stripBorder(oraclePadded, c.w, c.h);
      const mine = canonicalThinning(c.mask, c.w, c.h, {
        algorithm: algo,
        maxCycles: 4096,
        borderPolicy: "zero-pad",
      });
      const equal = sha256(oracleStripped) === sha256(mine.skeleton);
      if (!equal) mismatches++;
      const record = {
        fixtureId: c.name,
        algorithm: algo,
        equal,
        oracleSha256: sha256(oracleStripped),
        canonicalSha256: sha256(mine.skeleton),
        oracleSkeletonPx: oracle.foregroundPixels,
        canonicalSkeletonPx: mine.outputForegroundPixels,
        converged: mine.converged,
        cycles: mine.cycles,
      };
      if (c.name.startsWith("decision-table-")) {
        neighborhood.push({
          config: Number(c.name.slice("decision-table-".length)),
          algorithm: algo,
          equal,
          oracleSkeletonPx: oracle.foregroundPixels,
          canonicalSkeletonPx: mine.outputForegroundPixels,
        });
      } else {
        fixtures.push(record);
      }
    }
  }

  const neighborhoodEqual = neighborhood.filter((r) => r.equal).length;
  const fixtureEqual = fixtures.filter((r) => r.equal).length;

  const manifest = {
    probe: "wb02a-opencv-differential",
    status: mismatches === 0 ? "SHA_VERIFIED" : "MISMATCH",
    oracle: {
      implementation: "OpenCV Contrib ximgproc.thinning (cv2.ximgproc)",
      version: oracleOut.cv2Version,
      pinned: oracleOut.pinned,
      numpyVersion: oracleOut.numpyVersion,
      script: "scripts/wb02a_cv2_oracle.py",
      productionDependency: false,
    },
    protocol: {
      padding: "one-pixel zero border applied IDENTICALLY on both sides (spec §8.2); the oracle result is border-stripped before comparison",
      foreground: "oracle input 0/255, canonical module input 0/1 (both normalized; spec §12)",
      comparison: "exact SHA-256 byte equality of the unpadded skeleton (spec §12.1)",
      convergence: "both sides run to full-cycle convergence (maxCycles 4096)",
    },
    decisionTable: {
      bitOrder: "bit0 = p2 (N) … bit7 = p9 (NW) — canonical-thinning.ts THINNING_BIT_ORDER; OpenCV's LUT byte order differs (bit0 = p9 … bit7 = p8, thinning.cpp@5.1.0) and is translated SEMANTICALLY, never compared raw (spec §8.3)",
      cases: neighborhood.length / algorithms.length,
      comparisons: neighborhood.length,
      byteEqual: neighborhoodEqual,
      mismatches: neighborhood.length - neighborhoodEqual,
    },
    fixtures: {
      corpusGenerator: FIXTURE_GENERATOR_VERSION,
      cases: fixtures.length / algorithms.length,
      comparisons: fixtures.length,
      byteEqual: fixtureEqual,
      mismatches: fixtures.length - fixtureEqual,
    },
    recordedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(evidenceDir, "oracle-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  fs.writeFileSync(
    path.join(evidenceDir, "neighborhood-results.json"),
    JSON.stringify(
      {
        probe: "wb02a-neighborhood-results",
        totalComparisons: neighborhood.length,
        byteEqual: neighborhoodEqual,
        results: neighborhood,
      },
      null,
      2
    ) + "\n"
  );
  fs.writeFileSync(
    path.join(evidenceDir, "oracle-fixture-comparisons.json"),
    JSON.stringify({ probe: "wb02a-oracle-fixture-comparisons", results: fixtures }, null, 2) + "\n"
  );

  console.log(`  decision-table comparisons: ${neighborhoodEqual}/${neighborhood.length} byte-equal`);
  console.log(`  fixture comparisons:        ${fixtureEqual}/${fixtures.length} byte-equal`);
  if (mismatches > 0) {
    for (const f of fixtures.filter((r) => !r.equal)) {
      console.error(`  MISMATCH ${f.fixtureId} [${f.algorithm}] oraclePx=${f.oracleSkeletonPx} canonicalPx=${f.canonicalSkeletonPx}`);
    }
    return 1;
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
