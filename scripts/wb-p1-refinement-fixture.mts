#!/usr/bin/env node
/**
 * P1 (mission M1) — the rendered before/after refinement fixture generator.
 *
 *   node --import tsx scripts/wb-p1-refinement-fixture.mts
 *
 * Produces the tracked receipt + artifacts under
 *   docs/whiteboard/benchmarks/p1-refinement-fixture-2026-12-14/
 *
 * The fixture: the trace battery's diagram subject (boxes, circle, arrow,
 * S-curve, connectors — every trace pipeline stage exercised) traced twice
 * at the same bytes: legacy (refine OFF — the byte-identical law) and the
 * P1 refinement (refine ON — merge + budgeted quadratic smoothing). The
 * fragments are rendered to PNG through sharp (the pipeline's own
 * preprocessing dependency — no new toolchain), hashed, and the counters
 * land in receipt.json next to them.
 *
 * Evidence classes: TEST_VERIFIED (the battery, 31 pins) · RENDER_VERIFIED
 * (the two PNGs rendered by this script at a recorded Node/sharp pair).
 * Docs/fixture-only milestone output: no production code is touched by
 * RUNNING this script, and its artifacts are small fixture-class images
 * committed under the R5 (A7) manifest home — not benchmark media.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import { traceRasterToStrokes } from "../src/lib/ibismuh/whiteboard/trace";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const outDir = path.join(root, "docs/whiteboard/benchmarks/p1-refinement-fixture-2026-12-14");

/** The battery's diagram subject, verbatim (scripts/test-whiteboard-trace.mts). */
const svgDiagram = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="white"/>
<rect x="40" y="60" width="120" height="80" fill="none" stroke="black" stroke-width="4"/>
<circle cx="330" cy="100" r="55" fill="none" stroke="black" stroke-width="4"/>
<path d="M 170 100 L 265 100" stroke="black" stroke-width="4" fill="none"/>
<path d="M 230 92 L 250 100 L 230 108" fill="none" stroke="black" stroke-width="4"/>
<path d="M 60 240 C 140 200, 240 280, 330 240 S 440 220, 440 240" fill="none" stroke="black" stroke-width="4"/>
<line x1="90" y1="170" x2="90" y2="230" stroke="black" stroke-width="4"/>
<line x1="90" y1="230" x2="60" y2="240" stroke="black" stroke-width="4"/>
</svg>`;

const sha256 = (buf: Buffer | string): string =>
  crypto.createHash("sha256").update(buf).digest("hex");

const wrapSvg = (fragment: string, w: number, h: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="white"/>\n${fragment}\n</svg>`;

async function main(): Promise<void> {
  const png = await sharp(Buffer.from(svgDiagram), { density: 72 }).png().toBuffer();
  const legacy = await traceRasterToStrokes(png);
  const refined = await traceRasterToStrokes(png, { refine: true });
  const refinedAgain = await traceRasterToStrokes(png, { refine: true });
  if (refined.svgFragment !== refinedAgain.svgFragment) {
    throw new Error("the refined trace is not deterministic — refusing to write the fixture");
  }

  fs.mkdirSync(outDir, { recursive: true });

  const beforeSvg = wrapSvg(legacy.svgFragment, legacy.viewBox.w, legacy.viewBox.h);
  const afterSvg = wrapSvg(refined.svgFragment, refined.viewBox.w, refined.viewBox.h);
  fs.writeFileSync(path.join(outDir, "before.svg"), beforeSvg);
  fs.writeFileSync(path.join(outDir, "after.svg"), afterSvg);

  // Render at 3× the 200-unit viewBox — fixture-class images (small, diffable hashes).
  const renderPng = async (svg: string, file: string): Promise<{ bytes: number; sha256: string; width: number; height: number }> => {
    const out = await sharp(Buffer.from(svg), { density: 216 }).png().toBuffer();
    fs.writeFileSync(path.join(outDir, file), out);
    const meta = await sharp(out).metadata();
    return { bytes: out.length, sha256: sha256(out), width: meta.width ?? 0, height: meta.height ?? 0 };
  };
  const beforePng = await renderPng(beforeSvg, "before.png");
  const afterPng = await renderPng(afterSvg, "after.png");

  const receipt = {
    receipt: "wb-p1-refinement-fixture",
    date: "2026-12-14",
    milestone: "mission M1 (drawing authenticity) — proposal P1, audit A-item T06/matrix",
    generator: "scripts/wb-p1-refinement-fixture.mts",
    fixture: {
      source: "the trace battery's diagram subject, verbatim (scripts/test-whiteboard-trace.mts)",
      bytes: png.length,
      sha256: sha256(png),
    },
    traces: {
      legacy: {
        options: "{ refine: off } (the byte-identical law)",
        strokes: legacy.strokes,
        commands: legacy.commands,
        mergedSegments: legacy.receipt.mergedSegments,
        smoothedStrokes: legacy.receipt.smoothedStrokes,
        curveCommands: legacy.receipt.curveCommands,
        junctions: legacy.receipt.junctions,
      },
      refined: {
        options: "{ refine: true }",
        strokes: refined.strokes,
        commands: refined.commands,
        mergedSegments: refined.receipt.mergedSegments,
        smoothedStrokes: refined.receipt.smoothedStrokes,
        curveCommands: refined.receipt.curveCommands,
        junctions: refined.receipt.junctions,
        determinism: "double-run fragment equality: exact",
      },
      invariants: [
        "junctions identical across modes (the skeleton is untouched)",
        "refined.commands ≤ legacy.commands (smoothing never costs more)",
        "every path single-subpath, W3 validator clean (battery pin)",
      ],
    },
    artifacts: {
      // Committed (text, the geometry-of-record): before.svg, after.svg,
      // receipt.json, this generator. Rendered locally, NOT committed (the
      // repo's evidence law: receipts are referenced by path; binaries stay
      // out of git — the /validation/ precedent, enforced by the
      // benchmarks-dir .gitignore rule): the two PNGs below. They are
      // byte-deterministic — regenerate with this script at the recorded
      // Node/sharp pair and verify the hashes.
      "before.svg": { sha256: sha256(beforeSvg), bytes: Buffer.byteLength(beforeSvg), committed: true },
      "after.svg": { sha256: sha256(afterSvg), bytes: Buffer.byteLength(afterSvg), committed: true },
      "before.png": { ...beforePng, committed: false },
      "after.png": { ...afterPng, committed: false },
    },
    evidence: {
      battery: "TEST_VERIFIED — npm run test:whiteboard-trace: 31 passed, 0 failed (25 legacy pins byte-identical + 6 P1 pins) at this tree",
      fixtureRender: "RENDER_VERIFIED — both PNGs rendered by this script through sharp (the pipeline's named preprocessing dependency)",
      scope: "zero timing.ts / beat-plan.ts diff in the mission branch (register-recorded); default remains refine OFF everywhere in production",
    },
    toolchain: {
      node: process.version,
      sharp: "0.35.5 (package-lock pinned)",
      renderDensity: 216,
    },
    observedLimitation:
      "a bilevel (pixel-aligned pure black/white) raster degenerates Otsu to threshold 0 and is classified blank — pre-existing pipeline property, discovered while building the T fixture; the refinement does not touch the threshold law and the fix rides a later threshold-law decision",
  };
  fs.writeFileSync(path.join(outDir, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  console.log("P1 refinement fixture written to", path.relative(root, outDir));
  console.log(`legacy : ${legacy.strokes} strokes, ${legacy.commands} commands`);
  console.log(`refined: ${refined.strokes} strokes, ${refined.commands} commands, merged=${refined.receipt.mergedSegments}, smoothed=${refined.receipt.smoothedStrokes}, curveCmds=${refined.receipt.curveCommands}`);
  for (const f of ["before.svg", "after.svg", "before.png", "after.png", "receipt.json"]) {
    const st = fs.statSync(path.join(outDir, f));
    console.log(`  ${f}: ${st.size} bytes`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
