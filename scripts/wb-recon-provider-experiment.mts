#!/usr/bin/env node
/**
 * WB-RECON M1 — the REAL-PROVIDER experiment runner (master prompt §5,
 * Phase One). The one operator-facing instrument that turns a configured
 * Unlimited-SVG worker into FIRST-HAND per-class evidence.
 *
 * WHAT IT DOES
 *   For each of the 8 corpus references (scripts/lib/wb-recon-corpus.mts —
 *   the SAME dataset the fixture battery pins):
 *     rasterize → preprocess (the lane's own sharp policy)
 *       → provider.reconstruct (the REAL external worker over HTTP)
 *       → the FULL production pipeline (runReconstructionPipeline:
 *         census → normalize → THE WALL → classify → compile)
 *     → receipt recorded verbatim, per-reference result row + raw output
 *       retained under validation/wb-recon-provider-experiment/<run>/
 *
 * WHAT IT NEVER DOES
 *   • It never fabricates inference: when no worker endpoint is configured
 *     the run records status "blocked-no-endpoint" and exits 0 with an
 *     honest NOT VERIFIED verdict — a fixture is not evidence (§3.12).
 *   • It never writes a quality score: Phase 1 measures ADMISSIBILITY and
 *     FACTS (latency, sizes, admission, statuses). Visual-quality claims
 *     belong to the blind-review benchmark (M9), against RENDERED output.
 *
 * OUTPUT (validation/wb-recon-provider-experiment/<utcstamp>/)
 *   RESULT.json      — the run summary (machine-readable, commit-able)
 *   <ref>/raw.svg    — the model's raw output, byte-exact (audit copy)
 *   <ref>/receipt.json — the pipeline receipt (verbatim schema)
 *
 * OPERATOR (BF16 GPU worker serving POST /v1/reconstruct):
 *   IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT=https://worker.example \
 *     [--token ...] [--temperature 0] \
 *     node --import tsx scripts/wb-recon-provider-experiment.mts
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { REFERENCES, rasterizeReference, sha256Hex } from "./lib/wb-recon-corpus.mts";
import { preprocessForReconstruction } from "../src/lib/ibismuh/whiteboard/reconstruction/preprocess";
import { runReconstructionPipeline } from "../src/lib/ibismuh/whiteboard/reconstruction/pipeline";
import { readReconstructionEndpoint, createUnlimitedSvgProvider } from "../src/lib/ibismuh/whiteboard/reconstruction/unlimited-svg-provider";
import { parseReceipt } from "../src/lib/ibismuh/whiteboard/reconstruction/receipts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outRoot = path.join(here, "..", "validation", "wb-recon-provider-experiment");

// ---- tiny argv (--endpoint/--token override the env, never read secrets
// from the repo tree; the token stays in the operator's shell) ----
function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
if (arg("--endpoint")) process.env.IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT = arg("--endpoint");
if (arg("--token")) process.env.IBISMUH_STUDIO_RECONSTRUCTION_TOKEN = arg("--token");
const temperatureArg = arg("--temperature");
const temperature = temperatureArg !== undefined && Number.isFinite(Number(temperatureArg)) ? Number(temperatureArg) : undefined;

function writeJson(p: string, v: unknown): void {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2), "utf8");
}

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M1 — real-provider experiment (the 8-class corpus)");
  const cfg = readReconstructionEndpoint();

  if (!cfg) {
    // THE BLOCKED VERDICT — recorded, not asserted away. Exit 0: the run
    // itself succeeded at establishing the honest state of the world.
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const result = {
      run: stamp,
      status: "blocked-no-endpoint" as const,
      verdict: "NOT VERIFIED — no reconstruction worker endpoint is configured (IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT unset). No inference was run and no quality claim is made. This file is the honest record, not a pass.",
      modelInferenceRun: false,
      corpus: REFERENCES.map((r) => ({ ref: r.id, klass: r.klass, svgSha256: sha256Hex(Buffer.from(r.svg)) })),
      operatorSteps: [
        "1. Stand up a BF16 GPU worker serving POST {endpoint}/v1/reconstruct with the Unlimited-SVG contract (see docs/whiteboard/unlimited-svg-reconnaissance.md §7).",
        "2. IBISMUH_STUDIO_RECONSTRUCTION_ENDPOINT=https://<worker> node --import tsx scripts/wb-recon-provider-experiment.mts",
        "3. Commit the produced RESULT.json + per-reference receipts; update docs/whiteboard/unlimited-svg-feasibility-report.md from them.",
      ],
      completedAt: new Date().toISOString(),
    };
    const dir = path.join(outRoot, stamp);
    writeJson(path.join(dir, "RESULT.json"), result);
    console.log(`  ✗ BLOCKED — no endpoint configured; honest record written to ${path.relative(process.cwd(), dir)}/RESULT.json`);
    console.log("  → the Phase-1 experiment requires an external BF16 GPU worker; nothing else in the lane waits on it.");
    return;
  }

  const provider = createUnlimitedSvgProvider(cfg);
  const caps = await provider.capabilities();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(outRoot, stamp);
  fs.mkdirSync(dir, { recursive: true });

  console.log(`  endpoint: ${cfg.baseUrl}`);
  console.log(`  model:    ${caps.model} · temperature: ${temperature ?? "worker default (greedy)"}`);

  const rows: Array<Record<string, unknown>> = [];
  let okCount = 0;
  let rejectedCount = 0;
  let latencySum = 0;
  let latencyN = 0;

  for (const ref of REFERENCES) {
    const started = Date.now();
    const png = await rasterizeReference(ref);
    let entry: Record<string, unknown>;
    try {
      const pre = await preprocessForReconstruction({ image: png, mime: "image/png" });
      // The candidate id doubles as the per-run storage namespace for the
      // receipt's provenance block (no DB here — this is the offline lane).
      const candidateId = `m1-${ref.id}-${stamp}`;
      const outcome = await runReconstructionPipeline({
        candidateId,
        input: { image: pre.png, mime: "image/png" },
        provider,
        options: { ...(temperature !== undefined ? { temperature } : {}) },
        reservedIds: new Set<string>(),
      });
      const refDir = path.join(dir, ref.id);
      fs.mkdirSync(refDir, { recursive: true });
      if (outcome.rawSvg !== null) fs.writeFileSync(path.join(refDir, "raw.svg"), outcome.rawSvg, "utf8");
      fs.writeFileSync(path.join(refDir, "receipt.json"), outcome.receiptJson, "utf8");
      const receipt = parseReceipt(outcome.receiptJson);
      if (outcome.ok) {
        okCount++;
        if (typeof receipt?.provider?.latencyMs === "number") { latencySum += receipt.provider.latencyMs; latencyN++; }
        entry = {
          ref: ref.id,
          klass: ref.klass,
          status: "ok" as const,
          admitted: true,
          paths: receipt?.admission?.paths ?? null,
          commands: receipt?.admission?.commands ?? null,
          manifestByStatus: receipt?.manifest?.byStatus ?? {},
          compiledElements: outcome.compiledOrder.length,
          rawBytes: Buffer.byteLength(outcome.rawSvg, "utf8"),
          rawOutputSha256: sha256Hex(Buffer.from(outcome.rawSvg, "utf8")),
          latencyMs: receipt?.provider?.latencyMs ?? null,
          modelRevision: receipt?.provider?.modelRevision ?? null,
          wallErrors: [],
        };
        console.log(`  ✓ ${ref.id} (${ref.klass}) — admitted ${receipt?.admission?.paths ?? "?"} paths, ${outcome.compiledOrder.length} compiled elements, ${receipt?.provider?.latencyMs ?? "?"} ms`);
      } else {
        rejectedCount++;
        entry = {
          ref: ref.id,
          klass: ref.klass,
          status: "rejected-candidate" as const,
          admitted: false,
          reason: receipt?.rejected?.reason ?? "unknown",
          wallErrors: receipt?.rejected?.errors ?? [],
          rawOutputPresent: outcome.rawSvg !== null,
          latencyMs: receipt?.provider?.latencyMs ?? null,
          modelRevision: receipt?.provider?.modelRevision ?? null,
        };
        console.log(`  ✗ ${ref.id} (${ref.klass}) — REJECTED candidate: ${entry.reason}`);
      }
    } catch (err) {
      rejectedCount++;
      const message = err instanceof Error ? err.message : String(err);
      entry = { ref: ref.id, klass: ref.klass, status: "error" as const, error: message };
      console.log(`  ✗ ${ref.id} (${ref.klass}) — error: ${message}`);
    }
    entry.wallMs = Date.now() - started;
    rows.push(entry);
  }

  const result = {
    run: stamp,
    status: "executed" as const,
    verdict: "FIRST-HAND evidence recorded — per-reference receipts + raw outputs retained beside this file. Admissibility facts only; visual quality is NOT claimed here (blind-review benchmark, M9).",
    modelInferenceRun: true,
    endpoint: cfg.baseUrl,
    model: caps.model,
    temperature: temperature ?? null,
    corpusSize: REFERENCES.length,
    summary: {
      ok: okCount,
      rejected: rejectedCount,
      admissionRate: REFERENCES.length > 0 ? Math.round((okCount / REFERENCES.length) * 100) / 100 : 0,
      meanLatencyMs: latencyN > 0 ? Math.round(latencySum / latencyN) : null,
    },
    references: rows,
    completedAt: new Date().toISOString(),
  };
  writeJson(path.join(dir, "RESULT.json"), result);
  console.log(`\n  summary: ${okCount}/${REFERENCES.length} admitted · mean latency ${result.summary.meanLatencyMs ?? "?"} ms`);
  console.log(`  receipts + raw outputs → ${path.relative(process.cwd(), dir)}/`);
  console.log("  → next: commit this folder and mirror the facts into docs/whiteboard/unlimited-svg-feasibility-report.md");
}

main().catch((err) => {
  console.error("experiment failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
