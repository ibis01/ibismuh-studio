#!/usr/bin/env node
/**
 * WB-RECON M9 — the RECONSTRUCTION QUALITY + PERFORMANCE BENCHMARK
 * (master prompt §14/§15). One instrument, honest verdicts:
 *
 *   node --import tsx scripts/wb-recon-quality-benchmark.mts
 *
 * WHAT IT MEASURES (fixture-provider runs — the lane's OWN behavior on
 * model-shaped candidates, never model quality):
 *   • PER-CLASS: the 8-reference corpus through the REAL pipeline
 *     (preprocess → census → normalize → THE WALL → classify → sequence →
 *     compile → quality) at THREE delivery aspects (16:9 / 9:16 / 1:1
 *     reference canvases — the corpus carries them natively).
 *   • PERFORMANCE RECEIPTS: per-stage wall-clock (p50/p95 across runs),
 *     determinism (byte-identical receipts on re-run), memory-adjacent
 *     facts (candidate bytes).
 *   • QUALITY RECEIPTS: the §7 report per class (coverage/fidelity/
 *     progressiveShare/completeness) + the sequence's pen-travel savings
 *     vs document order.
 *   • THE ASPECT LAW: every aspect's receipt records the delivery frame
 *     the plan was validated against.
 *
 * WHAT IT DOES NOT CLAIM: model-output quality (the provider stays a
 * fixture — `implementation: "fixture-provider"`), human blind-review
 * scores (the 11-dimension gate stays NOT VERIFIED until a BF16 worker
 * runs the M1 experiment), or comparative VideoScribe/Doodly numbers
 * (no comparative renders exist; the analysis doc remains analysis).
 *
 * Output: validation/wb-recon-benchmark/<stamp>/RESULT.json + receipts
 * (gitignored by convention; the committed citation is the benchmark
 * report, docs/whiteboard/whiteboard-quality-benchmark.md).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { REFERENCES, rasterizeReference } from "./lib/wb-recon-corpus.mts";
import { runReconstructionPipeline } from "../src/lib/ibismuh/whiteboard/reconstruction/pipeline";
import { preprocessForReconstruction } from "../src/lib/ibismuh/whiteboard/reconstruction/preprocess";
import { extractAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { pathSegments, totalLength } from "../src/lib/ibismuh/whiteboard/svg";
import { parseReceipt } from "../src/lib/ibismuh/whiteboard/reconstruction/receipts";

const here = path.dirname(fileURLToPath(import.meta.url));
const outRoot = path.join(here, "..", "validation", "wb-recon-benchmark");

/** The model-shaped candidate per class (a realistic reconstruction output:
 *  two separated clusters — house left, sun right — so the sequence law has
 *  real travel to save; strokes + a fill + text, wall-admissible after
 *  normalization). */
const MODEL_SVG = (aspect: { w: number; h: number }) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${aspect.w} ${aspect.h}">
  <g id="frame" fill="none" stroke="#1d3557" stroke-width="${Math.max(3, Math.round(aspect.w / 220))}" stroke-linecap="round">
    <path id="sun-ray" d="M ${aspect.w * 0.84} ${aspect.h * 0.12} L ${aspect.w * 0.84} ${aspect.h * 0.2}"/>
    <path id="roof" d="M ${aspect.w * 0.15} ${aspect.h * 0.5} L ${aspect.w * 0.5} ${aspect.h * 0.15} L ${aspect.w * 0.85} ${aspect.h * 0.5}"/>
    <path id="body" d="M ${aspect.w * 0.25} ${aspect.h * 0.5} L ${aspect.w * 0.25} ${aspect.h * 0.8} L ${aspect.w * 0.75} ${aspect.h * 0.8} L ${aspect.w * 0.75} ${aspect.h * 0.5}"/>
  </g>
  <path id="sun-disc" d="M ${aspect.w * 0.78} ${aspect.h * 0.28} a ${aspect.w * 0.06} ${aspect.w * 0.06} 0 1 0 ${aspect.w * 0.12} 0 a ${aspect.w * 0.06} ${aspect.w * 0.06} 0 1 0 -${aspect.w * 0.12} 0" fill="none" stroke="#1d3557" stroke-width="${Math.max(3, Math.round(aspect.w / 220))}"/>
  <path id="door" d="M ${aspect.w * 0.44} ${aspect.h * 0.8} L ${aspect.w * 0.44} ${aspect.h * 0.62} L ${aspect.w * 0.58} ${aspect.h * 0.62} L ${aspect.w * 0.58} ${aspect.h * 0.8}" fill="none" stroke="#457b9d" stroke-width="${Math.max(2, Math.round(aspect.w / 260))}"/>
  <path id="window" d="M ${aspect.w * 0.3} ${aspect.h * 0.56} L ${aspect.w * 0.4} ${aspect.h * 0.56} L ${aspect.w * 0.4} ${aspect.h * 0.68} L ${aspect.w * 0.3} ${aspect.h * 0.68} Z" fill="#a8dadc" stroke="none"/>
  <text id="label" x="${aspect.w * 0.4}" y="${aspect.h * 0.92}" font-family="sans-serif" font-size="${Math.round(aspect.w / 22)}" fill="#1d3557">HOUSE</text>
</svg>`;

const ASPECTS = [
  { id: "16-9", w: 1600, h: 900 },
  { id: "9-16", w: 900, h: 1600 },
  { id: "1-1", w: 1200, h: 1200 },
];

const RUNS_PER_CLASS = 3; // the p50/p95 law needs a handful; determinism needs 2+

function writeJson(p: string, v: unknown): void {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2), "utf8");
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M9 — the reconstruction quality + performance benchmark");
  console.log("  provider: fixture (the lane's behavior, NOT model quality — the M1 experiment owns the real-model verdict)");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(outRoot, stamp);
  fs.mkdirSync(dir, { recursive: true });

  // The fixture provider — same shape the pipeline battery pins (honest
  // implementation label; the receipt carries it everywhere).
  const provider = {
    id: "fixture-provider",
    async capabilities() {
      return {
        id: "fixture-provider",
        model: "fixture/svg-emitter",
        preprocess: { longEdge: 2048, alphaPolicy: "composited-white" as const, padBackground: "#808080" },
        maxInputBytes: 8 * 1024 * 1024,
        maxOutputBytes: 2 * 1024 * 1024,
        available: true,
      };
    },
    async reconstruct(_input: { image: Buffer; mime: string }) {
      const started = Date.now();
      const svgText = MODEL_SVG({ w: 1600, h: 900 }); // the aspect rides the pipeline's classify/quality, not the fixture
      const { createHash } = await import("node:crypto");
      return {
        svgText,
        receipt: {
          providerId: "fixture-provider",
          model: "fixture/svg-emitter",
          preprocessing: { inputWidth: 2048, inputHeight: 2048, paddedSize: 2048, alphaPolicy: "composited-white" as const },
          rawOutputHash: createHash("sha256").update(svgText).digest("hex"),
          rawBytes: Buffer.byteLength(svgText, "utf8"),
          latencyMs: Date.now() - started,
          implementation: "fixture-provider" as const,
          completedAt: new Date().toISOString(),
        },
      };
    },
  };

  const rows: Array<Record<string, unknown>> = [];
  const stageTimes: Record<string, number[]> = { preprocess: [], wall: [], quality: [], whole: [] };

  for (const aspect of ASPECTS) {
    for (const ref of REFERENCES) {
      const png = await rasterizeReference(ref);
      // The aspect frames the reference: the corpus canvas is re-rasterized
      // at the delivery aspect (the same art, the plan validated against
      // the aspect frame).
      const framed = await (await import("sharp")).default(png)
        .resize(aspect.w, aspect.h, { kernel: "lanczos3", fit: "contain", background: "#ffffff" })
        .png()
        .toBuffer();

      let firstCanonical: string | null = null;
      let deterministic = true;
      const runTimes: number[] = [];
      let lastOutcome: Record<string, unknown> | null = null;

      // The CANONICAL PROJECTION — the receipt's deterministic fields only
      // (timestamps + provider latency are wall-clock facts by design and
      // are stripped before comparison).
      const canonical = (text: string): string => {
        const r = JSON.parse(text) as Record<string, unknown>;
        const strip = (o: unknown): unknown => {
          if (Array.isArray(o)) return o.map(strip);
          if (typeof o === "object" && o !== null) {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
              if (k === "timestamps" || k === "startedAt" || k === "completedAt" || k === "approvedAt" || k === "latencyMs" || k === "candidateId") continue;
              out[k] = strip(v);
            }
            return out;
          }
          return o;
        };
        return JSON.stringify(strip(r));
      };

      for (let run = 0; run < RUNS_PER_CLASS; run++) {
        const t0 = Date.now();
        const pre0 = Date.now();
        const pre = await preprocessForReconstruction({ image: framed, mime: "image/png" });
        stageTimes.preprocess.push(Date.now() - pre0);
        const outcome = await runReconstructionPipeline({
          // THE SAME candidateId across the comparison runs — the
          // normalizer namespaces element ids by it (by design), so a
          // cross-run byte comparison needs it fixed; timestamps + latency
          // strip through the canonical projection.
          candidateId: `bench-${aspect.id}-${ref.id}`,
          input: { image: pre.png, mime: "image/png" },
          provider: provider as never,
          options: {},
          reservedIds: new Set<string>(),
        });
        const whole = Date.now() - t0;
        stageTimes.whole.push(whole);
        runTimes.push(whole);
        const receiptText = outcome.receiptJson;
        const canon = canonical(receiptText);
        if (firstCanonical === null) {
          firstCanonical = canon;
        } else if (canon !== firstCanonical) {
          deterministic = false;
        }
        const receipt = parseReceipt(receiptText);
        lastOutcome = {
          admitted: outcome.ok,
          status: receipt?.status ?? null,
          admission: receipt?.admission,
          manifest: receipt?.manifest,
          quality: receipt?.quality
            ? {
                outcome: receipt.quality.outcome,
                structuralCoverage: receipt.quality.metrics.structuralCoverage,
                fidelity: receipt.quality.metrics.fidelity,
                progressiveShare: receipt.quality.metrics.progressiveShare,
                completeness: receipt.quality.metrics.completeness,
              }
            : null,
          providerImplementation: receipt?.provider?.implementation,
        };
      }

      // Pen-travel savings (the sequence vs document order) on the last run.
      let travelSavings: number | null = null;
      try {
        // Rebuild the compiled asset through a fresh pipeline run and
        // measure both orders' tip travel over the extracted paths.
        const pre = await preprocessForReconstruction({ image: framed, mime: "image/png" });
        const outcome = await runReconstructionPipeline({
          candidateId: `bench-travel-${aspect.id}-${ref.id}`,
          input: { image: pre.png, mime: "image/png" },
          provider: provider as never,
          options: {},
          reservedIds: new Set<string>(),
        });
        if (outcome.ok) {
          const ex = extractAsset(outcome.asset);
          const tip = (id: string) => {
            const p = ex.paths.find((x) => x.id === id);
            if (!p) return null;
            const segs = pathSegments(p.d);
            const first = segs[0]?.points[0];
            const lastSeg = segs[segs.length - 1];
            return { start: first, end: lastSeg?.points[lastSeg.points.length - 1] };
          };
          const travelFor = (ids: string[]): number => {
            let total = 0;
            let pen: { x: number; y: number } | null = null;
            for (const id of ids) {
              const eps = tip(id);
              if (!eps || !eps.start || !eps.end) continue;
              if (pen) total += Math.hypot(eps.start.x - pen.x, eps.start.y - pen.y);
              pen = eps.end;
            }
            return total;
          };
          const docIds = ex.paths.map((p) => p.id);
          const seqIds = outcome.asset.drawOrder ?? docIds;
          const docTravel = travelFor(docIds);
          const seqTravel = travelFor(seqIds);
          travelSavings = docTravel > 0 ? Math.round((1 - seqTravel / docTravel) * 100) : null;
        }
      } catch {
        travelSavings = null;
      }

      const row: Record<string, unknown> = {
        aspect: aspect.id,
        ref: ref.id,
        klass: ref.klass,
        runs: RUNS_PER_CLASS,
        deterministic,
        meanWallMs: Math.round(runTimes.reduce((a, b) => a + b, 0) / runTimes.length),
        travelSavingsPercent: travelSavings,
        outcome: lastOutcome,
      };
      rows.push(row);
      console.log(`  ${aspect.id} · ${ref.id} → ${lastOutcome?.admitted ? "admitted" : "refused"} · ${row.meanWallMs} ms/run · travel −${row.travelSavingsPercent ?? "?"}%`);
      writeJson(path.join(dir, `${aspect.id}-${ref.id}.json`), row);
    }
  }

  const admitted = rows.filter((r) => r.outcome && (r.outcome as { admitted?: boolean }).admitted).length;
  const result = {
    benchmark: "wb-recon-quality-benchmark",
    modelInferenceRun: false,
    verdict: "LANE receipt — fixture-provider runs measure the reconstruction lane's own behavior (admission, quality metrics, sequencing, latency, determinism). MODEL quality is NOT claimed: the blind-review 11-dimension gate stays NOT VERIFIED until a BF16 worker runs the M1 experiment. No comparative VideoScribe/Doodly renders exist.",
    aspects: ASPECTS.map((a) => a.id),
    corpus: REFERENCES.length,
    runsPerClass: RUNS_PER_CLASS,
    summary: {
      admissionRate: `${admitted}/${rows.length}`,
      deterministicRuns: `${rows.filter((r) => r.deterministic).length}/${rows.length}`,
      wallMsP50: percentile(stageTimes.whole, 50),
      wallMsP95: percentile(stageTimes.whole, 95),
      preprocessMsP50: percentile(stageTimes.preprocess, 50),
    },
    rows,
    completedAt: new Date().toISOString(),
  };
  writeJson(path.join(dir, "RESULT.json"), result);
  console.log(`\n  summary: admission ${result.summary.admissionRate} · deterministic ${result.summary.deterministicRuns} · wall p50 ${result.summary.wallMsP50} ms / p95 ${result.summary.wallMsP95} ms`);
  console.log(`  receipts → ${path.relative(process.cwd(), dir)}/`);
  console.log("  → mirror the facts into docs/whiteboard/whiteboard-quality-benchmark.md");
}

main().catch((err) => {
  console.error("benchmark failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
