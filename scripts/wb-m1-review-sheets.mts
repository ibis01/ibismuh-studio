#!/usr/bin/env node
/** Compose the M1 acceptance review sheets: per fixture, a 3-panel row
 *  (source art | legacy trace | refined trace) with labels, so the visual
 *  review reads the actual rendered evidence. 4 sheets of 2 fixtures each. */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, "..");
const bench = path.join(root, "docs/whiteboard/benchmarks/m1-acceptance-2026-12-14");
const outDir = "/tmp/render";
fs.mkdirSync(outDir, { recursive: true });

const FIXTURES = [
  "simple-object", "engineering-diagram",
  "complex-illustration", "multi-object-composition",
  "handwriting-labels", "multi-fragment",
  "t-junction", "x-junction",
];

const PANEL_W = 300;
const LABEL_H = 26;

async function renderPanel(svgPath: string): Promise<sharp.Sharp> {
  const svg = fs.readFileSync(svgPath, "utf8");
  const png = await sharp(Buffer.from(svg), { density: 216 }).png().toBuffer();
  return sharp(png);
}

async function renderSource(subjectSvg: string): Promise<sharp.Sharp> {
  const png = await sharp(Buffer.from(subjectSvg), { density: 216 }).png().toBuffer();
  return sharp(png);
}

// Load source SVGs from the generator (single source of truth for the art).
const gen = fs.readFileSync(path.join(root, "scripts/wb-m1-acceptance-benchmark.mts"), "utf8");
function extractConst(name: string): string {
  const m = gen.match(new RegExp(`const ${name} = \`([\\s\\S]*?)\`;`));
  if (!m) throw new Error(`cannot extract ${name}`);
  return m[1];
}
const SOURCE_OF: Record<string, string> = {
  "simple-object": extractConst("svgSimpleObject"),
  "engineering-diagram": extractConst("svgEngineeringDiagram"),
  "complex-illustration": extractConst("svgComplexIllustration"),
  "multi-object-composition": extractConst("svgMultiObject"),
  "handwriting-labels": extractConst("svgHandwritingLabels"),
  "multi-fragment": extractConst("svgMultiFragment"),
  "t-junction": extractConst("svgT"),
  "x-junction": extractConst("svgX"),
};

async function fixtureRow(id: string): Promise<sharp.Sharp[]> {
  const source = await renderSource(SOURCE_OF[id]);
  const before = await renderPanel(path.join(bench, `${id}-before.svg`));
  const after = await renderPanel(path.join(bench, `${id}-after.svg`));
  return [source, before, after];
}

function labelSvg(text: string, w: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${LABEL_H}"><rect width="${w}" height="${LABEL_H}" fill="#eeeeee"/><text x="8" y="19" font-family="DejaVu Sans" font-size="14" fill="#111">${text}</text></svg>`;
}

async function main(): Promise<void> {
  for (let sheet = 0; sheet < 4; sheet++) {
    const pair = [FIXTURES[sheet * 2], FIXTURES[sheet * 2 + 1]];
    const rows: sharp.Sharp[] = [];
    let rowHeights: number[] = [];
    const rowImages: Buffer[] = [];
    for (const id of pair) {
      const panels = await fixtureRow(id);
      const metas = await Promise.all(panels.map((p) => p.metadata()));
      const rowH = Math.max(...metas.map((m) => m.height ?? 0));
      const resized = await Promise.all(panels.map((p, i) =>
        p.resize(PANEL_W, rowH, { fit: "contain", background: "#ffffff" }).png().toBuffer()
      ));
      const labels: Buffer[] = [];
      for (const t of ["source", "before (legacy)", "after (refined)"]) {
        labels.push(await sharp(Buffer.from(labelSvg(t, PANEL_W))).png().toBuffer());
      }
      // stack: label row + image row
      const rowBuf = await sharp({
        create: { width: PANEL_W * 3 + 20, height: LABEL_H + rowH + 8, channels: 3, background: { r: 255, g: 255, b: 255 } },
      })
        .composite([
          { input: labels[0], left: 0, top: 0 },
          { input: labels[1], left: PANEL_W + 10, top: 0 },
          { input: labels[2], left: 2 * PANEL_W + 20, top: 0 },
          { input: resized[0], left: 0, top: LABEL_H },
          { input: resized[1], left: PANEL_W + 10, top: LABEL_H },
          { input: resized[2], left: 2 * PANEL_W + 20, top: LABEL_H },
        ])
        .png()
        .toBuffer();
      rowImages.push(rowBuf);
      rowHeights.push(LABEL_H + rowH + 8);
    }
    const totalH = rowHeights[0] + rowHeights[1] + 10;
    const composite = await sharp({
      create: { width: PANEL_W * 3 + 20, height: totalH, channels: 3, background: { r: 220, g: 220, b: 220 } },
    })
      .composite([
        { input: rowImages[0], left: 0, top: 0 },
        { input: rowImages[1], left: 0, top: rowHeights[0] + 10 },
      ])
      .jpeg({ quality: 82 })
      .toFile(path.join(outDir, `m1-review-sheet-${sheet + 1}.jpg`));
    console.log(`sheet ${sheet + 1}: ${pair.join(" + ")} -> ${path.join(outDir, `m1-review-sheet-${sheet + 1}.jpg`)}`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
