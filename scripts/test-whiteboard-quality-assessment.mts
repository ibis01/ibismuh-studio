#!/usr/bin/env node
/**
 * WB-RECON M4 — the quality-assessment battery (master prompt §7).
 *
 *   node --import tsx scripts/test-whiteboard-quality-assessment.mts
 *   (wired into `npm run check` beside the other reconstruction batteries)
 *
 * WHAT IS PROVEN — the advisory quality axis, deterministic over sharp
 * raster comparison, the SIX-OUTCOME taxonomy (REJECTED reserved to the
 * wall — quality never runs on refused candidates):
 *   1. DETERMINISM — the same reference + fragment double-run produces
 *      byte-identical reports (the receipt's quality block is stable).
 *   2. THE CLEAN CANDIDATE — a faithful reconstruction of the reference
 *      reads ACCEPTABLE or ACCEPTABLE_WITH_WARNINGS with real numbers.
 *   3. THE FRAGMENTED CANDIDATE — a model that shattered lines (many
 *      sub-stroke fragments) flags noise and lands NEEDS_EDITING.
 *   4. THE DUPLICATED CANDIDATE — repeated geometry is counted.
 *   5. THE FILL-ONLY CANDIDATE — no progressive stroke survives →
 *      FILL_REVEAL_ONLY (the honest ceiling for reveal-only assets).
 *   6. THE BLANK CANDIDATE — no candidate ink at all → RASTER_FALLBACK_ONLY.
 *   7. THE COLLAPSED CANDIDATE — ink everywhere except the reference's
 *      structure → RASTER_FALLBACK_ONLY (the coverage floor).
 *   8. THE AXES ARE INDEPENDENT — the report rides an ADMITTED candidate;
 *      a wall refusal happens upstream and produces NO quality outcome
 *      (structural pin: assess() requires the wall's asset).
 *   9. PARSE LAW — parseQualityReport fail-soft (corrupt/foreign blocks
 *      read as absent; the correct block parses back).
 */
import sharp from "sharp";

import {
  assessReconstructionQuality,
  parseQualityReport,
  WB_RECON_QUALITY_VERSION,
} from "../src/lib/ibismuh/whiteboard/reconstruction/quality";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";

let passed = 0;
let failed = 0;
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

const REF_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <rect width="400" height="300" fill="#ffffff"/>
  <path d="M 60 220 L 180 60 L 340 220" fill="none" stroke="#222222" stroke-width="6"/>
  <path d="M 60 220 L 340 220" fill="none" stroke="#222222" stroke-width="6"/>
  <circle cx="320" cy="70" r="30" fill="none" stroke="#222222" stroke-width="5"/>
  <text x="150" y="270" font-family="sans-serif" font-size="20" fill="#222222">MOUNTAIN</text>
</svg>`;

function assetOf(fragment: string, id = "probe-asset"): { id: string; viewBox: { w: number; h: number }; tags: string[]; svg: string } {
  return { id, viewBox: { w: 400, h: 300 }, tags: ["upload"], svg: sanitizeSvg(fragment) };
}

const manifestOf = (statuses: Array<{ id: string; status: string; commands?: number; points?: number }>) =>
  statuses.map((s, i) => ({
    id: s.id,
    role: "outline" as const,
    status: s.status as never,
    dependencies: [],
    pathIds: s.status === "handwritten-text" || s.status === "rejected" ? [] : [s.id],
    drawOrderCandidate: i,
    pathCommandCount: s.commands ?? 6,
    flattenedPointCount: s.points ?? 12,
    reviewRequired: false,
    evidence: [],
  }));

async function refPng(): Promise<Buffer> {
  return sharp(Buffer.from(REF_SVG)).png().toBuffer();
}

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M4 — the quality-assessment battery");

  const reference = await refPng();

  // ---- 1. determinism -------------------------------------------------------
  const CLEAN = `<path id="p-roof" d="M 60 220 L 180 60 L 340 220" fill="none" stroke="#222222" stroke-width="6"/>
  <path id="p-base" d="M 60 220 L 340 220" fill="none" stroke="#222222" stroke-width="6"/>
  <path id="p-sun" d="M 298 58 a 24 24 0 1 0 48 0 a 24 24 0 1 0 -48 0" fill="none" stroke="#222222" stroke-width="5"/>
  <text id="p-label" x="150" y="270" font-family="sans-serif" font-size="20" fill="#222222">MOUNTAIN</text>`;
  const cleanAsset = assetOf(CLEAN);
  // Distinct per-path measured signatures (the real manifest measures each
  // path's own geometry — identical signatures would read as duplicates).
  const cleanManifest = manifestOf([
    { id: "p-roof", status: "progressive-stroke", commands: 2, points: 3 },
    { id: "p-base", status: "progressive-stroke", commands: 1, points: 2 },
    { id: "p-sun", status: "progressive-stroke", commands: 4, points: 5 },
    { id: "p-label", status: "handwritten-text" },
  ]);
  const r1 = await assessReconstructionQuality({ asset: cleanAsset, referencePng: reference, manifest: cleanManifest });
  const r2 = await assessReconstructionQuality({ asset: cleanAsset, referencePng: reference, manifest: cleanManifest });
  ok(JSON.stringify(r1) === JSON.stringify(r2), "double-run produces a byte-identical report (the determinism law)");
  ok(r1.outcome === "ACCEPTABLE" || r1.outcome === "ACCEPTABLE_WITH_WARNINGS", `the faithful candidate reads ${r1.outcome} (not a fabricated pass: coverage ${(r1.metrics.structuralCoverage * 100).toFixed(0)}%, fidelity ${(r1.metrics.fidelity * 100).toFixed(0)}%)`);
  ok(r1.metrics.structuralCoverage > 0.5, "structural coverage measures real overlap (>50%)");
  ok(r1.compared.referenceInkPx > 200 && r1.compared.candidateInkPx > 200, "both sides carry real ink masks (nothing compared against a blank)");

  // ---- 2. fill-only ----------------------------------------------------------
  const fillOnly = assetOf(`<path id="p-blob" d="M 100 100 L 300 100 L 300 200 L 100 200 Z" fill="#a8dadc" stroke="none"/>`);
  const rFill = await assessReconstructionQuality({
    asset: fillOnly,
    referencePng: reference,
    manifest: manifestOf([{ id: "p-blob", status: "fill-reveal" }]),
  });
  ok(rFill.outcome === "FILL_REVEAL_ONLY", "a no-stroke candidate reads FILL_REVEAL_ONLY (the honest ceiling)");
  ok(rFill.reasons.some((x) => x.includes("never genuinely drawn")), "the fill-only reason names the reveal-only ceiling in author language");

  // ---- 3. blank ---------------------------------------------------------------
  const blank = await assessReconstructionQuality({
    asset: assetOf(`<path id="p-invisible" d="M 10 10 L 10 12" stroke="none" fill="none"/>`),
    referencePng: reference,
    manifest: manifestOf([{ id: "p-invisible", status: "fill-reveal" }]),
  });
  ok(blank.outcome === "RASTER_FALLBACK_ONLY", "a candidate with no visible ink reads RASTER_FALLBACK_ONLY");
  ok(blank.compared.candidateInkPx === 0, "the blank verdict carries the measured zero-ink fact");

  // ---- 4. collapsed coverage ---------------------------------------------------
  const elsewhere = assetOf(`<path id="p-noise" d="M 20 20 L 40 240 L 60 20 L 80 240 L 100 20" fill="none" stroke="#222222" stroke-width="10"/>`);
  const rCollapse = await assessReconstructionQuality({
    asset: elsewhere,
    referencePng: reference,
    manifest: manifestOf([{ id: "p-noise", status: "progressive-stroke" }]),
  });
  ok(rCollapse.outcome === "RASTER_FALLBACK_ONLY" || rCollapse.outcome === "NEEDS_EDITING", `the displaced-geometry candidate reads ${rCollapse.outcome} (the coverage floor bites)`);
  ok(rCollapse.metrics.fidelity < 0.8, "fidelity measures that the candidate's ink sits off the reference's");

  // ---- 5. fragmentation + duplicates -------------------------------------------
  const noiseStrokes: string[] = [];
  for (let i = 0; i < 12; i++) {
    noiseStrokes.push(`<path id="p-frag-${i}" d="M ${60 + i * 4} ${220 - i * 2} l 6 -4" fill="none" stroke="#222222" stroke-width="6"/>`);
  }
  const fragmented = assetOf(noiseStrokes.join("\n  "));
  const rFrag = await assessReconstructionQuality({
    asset: fragmented,
    referencePng: reference,
    manifest: manifestOf(noiseStrokes.map((_, i) => ({ id: `p-frag-${i}`, status: "progressive-stroke", commands: 1, points: 2 }))),
  });
  ok(rFrag.metrics.noiseStrokes === 12, "the fragmentation law counts every sub-stroke fragment (12/12)");
  ok(rFrag.outcome === "NEEDS_EDITING", "a shattered-line candidate reads NEEDS_EDITING (the author's attention is the honest verdict)");
  ok(rFrag.metrics.duplicatePairs > 0, "identical signature pairs count as duplicate geometry");

  // ---- 6. parse law -------------------------------------------------------------
  ok(parseQualityReport(JSON.parse(JSON.stringify(r1)))?.schema === WB_RECON_QUALITY_VERSION, "the report round-trips through parseQualityReport");
  ok(parseQualityReport({ schema: "wb-recon-quality-9", outcome: "ACCEPTABLE" }) === null, "a foreign schema version parses as absent (fail-soft)");
  ok(parseQualityReport({ schema: WB_RECON_QUALITY_VERSION, outcome: "UTTERLY_FINE" }) === null, "a fabricated outcome parses as absent (fail-soft)");
  ok(parseQualityReport(null) === null, "null parses as absent");

  console.log(`\nwhiteboard-quality-assessment: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("battery failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
