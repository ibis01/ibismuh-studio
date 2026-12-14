#!/usr/bin/env node
/**
 * P0 — the whiteboard raster-to-stroke battery (the plan's P0-9).
 *
 *   node --import tsx scripts/test-whiteboard-trace.mts
 *
 * The pins, in the plan's own order:
 *   1. DETERMINISM — identical fixture bytes → byte-identical svgFragment
 *      (the receipt's per-stage `ms` fields are the only non-deterministic
 *      field; the pin compares the FRAGMENT + the receipt minus ms).
 *   2. STAGE PINS — skeletonize reduces a thick bar to a 1px centerline;
 *      junctions split strokes (an X never traces as one crossing stroke);
 *      Douglas-Peucker preserves endpoints; ordering is reading-order
 *      stable (top bands first, long structural strokes first inside a band).
 *   3. BUDGET PINS — the cap drops shortest-first WITH a receipt; the
 *      window-aware per-placement cap arithmetic.
 *   4. VALIDATOR PINS — traced output passes the W3 validator; crafted
 *      multi-subpath geometry FAILS it (proving the split law's purpose);
 *      every emitted path is a single-subpath `M…L…` under the per-path
 *      budget.
 *   5. MAGIC-BYTE PINS — PNG/JPEG/WebP accepted; empty/truncated named
 *      readably; SVG input still rides the SVG gates; the quality gate
 *      refuses blank/photo-like sources with the useful explanation.
 *   6. SCHEDULER PINS — the traced cap excludes over-cap paths and fades
 *      them through reveal_color; absent split → byte-identical legacy
 *      schedule; tracedSplitForScene is null without traced tags.
 *   7. BENCHMARK SEED — buildTracedBenchmarkProject is deterministic and
 *      in-canvas; the five subject slots exist with their policy ids; the
 *      frozen W1 set is untouched.
 *   8. P1 REFINEMENT PINS (mission M1, proposal P1) — refine OFF is byte-
 *      identical legacy (additive-absent); the T's crossbar merges through
 *      the junction (segment-count delta, junction topology invariant); an
 *      X never becomes one stroke; the merge is a fixpoint; budgeted Q
 *      curves ride the validator and both command budgets; the upload wall
 *      stays default-OFF (opt-in belongs to the caller).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import {
  TRACE_REFINE_DEFAULTS,
  TRACE_SAFEGUARD_THRESHOLDS,
  TRACE_VIEWBOX_MAX,
  classifyQuality,
  followCenterlines,
  mergeStrokeFragments,
  orderStrokes,
  skeletonize,
  simplifyPolyline,
  traceRasterToStrokes,
  type TraceResult,
} from "../src/lib/ibismuh/whiteboard/trace";
import {
  WB_TRACED_ITEM_FLOOR_MS,
  WB_TRACED_PATH_BUDGET,
  WB_TRACED_STROKES_PER_PLACEMENT,
  tracedCapForWindow,
} from "../src/lib/ibismuh/whiteboard/trace-budget";
import {
  validateUpload,
  validateUploadedRaster,
  validateUploadedSvg,
} from "../src/lib/ibismuh/whiteboard/upload";
import { validateAsset, checkTeleport } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { countPathCommands } from "../src/lib/ibismuh/whiteboard/svg";
import {
  buildBenchmarkProject,
  buildTracedBenchmarkProject,
  W1_SCENE_IDS,
  W1_SUBJECT_SLOTS,
  W1_TRACED_FIXTURE,
  W1_TRACED_SCENE_ID,
} from "../src/lib/ibismuh/whiteboard/benchmark-scenarios";
import {
  scheduleScene,
  tracedSplitForScene,
  type AssetGeometry,
} from "../src/lib/ibismuh/whiteboard/timing";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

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

// ---------------------------------------------------------------------------
// Synthetic raster fixtures — sharp renders tiny SVGs to deterministic bytes.
// ---------------------------------------------------------------------------

async function svgToPng(svg: string, density = 72): Promise<Buffer> {
  return sharp(Buffer.from(svg), { density }).png().toBuffer();
}

const svgBar = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="80"><rect width="220" height="80" fill="white"/><rect x="30" y="20" width="160" height="16" fill="black"/></svg>`;

const svgX = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="white"/><rect x="10" y="72" width="140" height="14" fill="black" transform="rotate(45 80 80)"/><rect x="10" y="72" width="140" height="14" fill="black" transform="rotate(-45 80 80)"/></svg>`;

/** The M1-C thin-diagonal fixture: 2px strokes at ±45° — the class the
 *  Zhang-Suen thinning erased to ~5% coverage (the M1-C audit's Phase 3
 *  receipt); the regression gate for the skeletonization safeguard. */
const svgThinDiagonal = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><rect width="160" height="160" fill="white"/><line x1="20" y1="20" x2="140" y2="140" stroke="black" stroke-width="2"/><line x1="140" y1="20" x2="20" y2="140" stroke="black" stroke-width="2"/></svg>`;

/** The P1 merge fixture: a crossbar + a short hair. The rects sit on half-
 *  pixels so the raster carries antialiased gray bins — a bilevel (pure
 *  black/white) image degenerates Otsu to threshold 0 and classifies blank
 *  (a PRE-EXISTING pipeline property, observed while building this
 *  fixture; recorded in the mission M1 register, fix rides a later
 *  threshold-law decision). */
const svgT = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80"><rect width="240" height="80" fill="white"/><rect x="20" y="40.5" width="200" height="6" fill="black"/><rect x="102.5" y="30" width="6" height="16.5" fill="black"/></svg>`;

const svgDiagram = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="white"/>
<rect x="40" y="60" width="120" height="80" fill="none" stroke="black" stroke-width="4"/>
<circle cx="330" cy="100" r="55" fill="none" stroke="black" stroke-width="4"/>
<path d="M 170 100 L 265 100" stroke="black" stroke-width="4" fill="none"/>
<path d="M 230 92 L 250 100 L 230 108" fill="none" stroke="black" stroke-width="4"/>
<path d="M 60 240 C 140 200, 240 280, 330 240 S 440 220, 440 240" fill="none" stroke="black" stroke-width="4"/>
<line x1="90" y1="170" x2="90" y2="230" stroke="black" stroke-width="4"/>
<line x1="90" y1="230" x2="60" y2="240" stroke="black" stroke-width="4"/>
</svg>`;

const svgBlank = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="white"/></svg>`;

/** Photo-like: heavy random speckle (deterministic LCG, not Math.random). */
function svgNoise(): string {
  let seed = 0x2f6e2b1;
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  let rects = "";
  for (let i = 0; i < 900; i++) {
    const x = Math.floor(rnd() * 190);
    const y = Math.floor(rnd() * 140);
    const s = 1 + Math.floor(rnd() * 3);
    const g = Math.floor(rnd() * 120);
    rects += `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="rgb(${g},${g},${g})"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="150"><rect width="200" height="150" fill="white"/>${rects}</svg>`;
}

const receiptWithoutMs = (r: TraceResult) => {
  const { ms: _ms, ...rest } = r.receipt;
  return { fragment: r.svgFragment, viewBox: r.viewBox, strokes: r.strokes, commands: r.commands, receipt: rest };
};

/** AUDIT 2026-12-15 (post-merge acceptance, Finding 2): the four-arm geometry
 *  law. Bounding-box span + stroke count cannot distinguish a four-armed X
 *  from two surviving arms with a large box. These checks verify, scale-free
 *  (relative to the trace's OWN viewBox):
 *  1. per-quadrant arm survival — each of the four quadrants holds a point at
 *     radial distance >= 0.35*minDim from the box center (measured margins on
 *     the 160px X: the four arms reach 61.6-64.0px; the pre-safeguard
 *     collapse's tips stay within 11.7px);
 *  2. the four quadrant arms are FOUR DISTINCT strokes (never one crossing
 *     stroke, never two strokes covering four arms);
 *  3. every arm stroke connects to the common junction (an endpoint within
 *     0.12*minDim of the box center; the measured junction sits ~2px off);
 *  4. every non-arm stroke stays junction-local (<= 0.15*minDim from the
 *     center) — no unintended branches away from the junction. */
function assertFourArmGeometry(r: TraceResult): void {
  const strokes = [...r.svgFragment.matchAll(/<path id="tr-\d+" d="([^"]+)"/g)].map((m) =>
    [...m[1].matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((c) => ({ x: parseFloat(c[1]), y: parseFloat(c[2]) }))
  );
  assert.ok(strokes.length >= 1, "the fragment carries parseable stroke paths");
  const cx = r.viewBox.w / 2;
  const cy = r.viewBox.h / 2;
  const minDim = Math.min(r.viewBox.w, r.viewBox.h);
  const armReach = 0.35 * minDim;
  const junctionEps = 0.12 * minDim;
  const localEps = 0.15 * minDim;
  const quadrantOf = (p: { x: number; y: number }): string | null => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    if (Math.abs(dx) < 2 || Math.abs(dy) < 2) return null;
    return (dx < 0 ? "W" : "E") + (dy < 0 ? "N" : "S");
  };
  const armOwner = new Map<string, number>();
  for (let s = 0; s < strokes.length; s++) {
    for (const p of strokes[s]) {
      const q = quadrantOf(p);
      if (!q) continue;
      if (Math.hypot(p.x - cx, p.y - cy) >= armReach && !armOwner.has(q)) armOwner.set(q, s);
    }
  }
  for (const q of ["WN", "EN", "WS", "ES"]) {
    assert.ok(armOwner.has(q), `an arm reaches the ${q} quadrant (reach >= ${armReach.toFixed(1)}px on a ${minDim}px box; two surviving arms still pass a bounding-box check)`);
  }
  assert.equal(new Set(armOwner.values()).size, 4, "the four quadrant arms are FOUR DISTINCT strokes (never one crossing stroke)");
  for (let s = 0; s < strokes.length; s++) {
    if ([...armOwner.values()].includes(s)) {
      const ends = [strokes[s][0], strokes[s][strokes[s].length - 1]];
      const attached = ends.some((p) => Math.hypot(p.x - cx, p.y - cy) <= junctionEps);
      assert.ok(attached, `arm stroke #${s} connects to the common junction (an endpoint within ${junctionEps.toFixed(1)}px of the box center)`);
    } else {
      for (const p of strokes[s]) {
        assert.ok(Math.hypot(p.x - cx, p.y - cy) <= localEps, `non-arm stroke #${s} stays junction-local (no unintended branches)`);
      }
    }
  }
}

// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  console.log("P0 whiteboard raster-to-stroke battery");

  const fixturePath = path.join(root, W1_TRACED_FIXTURE);
  const hasFixture = fs.existsSync(fixturePath);

  // ------------------------------------------------------------------
  // 1. Determinism
  // ------------------------------------------------------------------
  let fixtureBytes: Buffer | null = null;
  await pin("determinism: committed fixture traces byte-identically twice", async () => {
    assert.ok(hasFixture, `the committed fixture is missing: ${W1_TRACED_FIXTURE}`);
    fixtureBytes = fs.readFileSync(fixturePath);
    const a = await traceRasterToStrokes(fixtureBytes);
    const b = await traceRasterToStrokes(fixtureBytes);
    assert.equal(a.svgFragment, b.svgFragment);
    assert.deepEqual(receiptWithoutMs(a), receiptWithoutMs(b));
    assert.ok(a.strokes >= 5, `the fixture traces to real linework (got ${a.strokes} strokes)`);
  });

  await pin("determinism: the traced fragment passes the W3 validator", async () => {
    const r = await traceRasterToStrokes(fixtureBytes as Buffer);
    const report = validateAsset({
      id: "fixture",
      viewBox: r.viewBox,
      tags: ["upload", "traced"],
      svg: r.svgFragment,
    });
    assert.ok(report.ok, `validator findings: ${report.findings.map((f) => `${f.check}:${f.reason}`).join(" · ")}`);
  });

  // ------------------------------------------------------------------
  // 2. Stage pins
  // ------------------------------------------------------------------
  await pin("stage: skeletonize reduces a 16px bar to a 1px centerline", async () => {
    const png = await svgToPng(svgBar);
    const { data, info } = await sharp(png).grayscale().raw().toBuffer({ resolveWithObject: true });
    const mask = new Uint8Array(info.width * info.height);
    for (let i = 0; i < mask.length; i++) mask[i] = (data as Uint8Array)[i] < 128 ? 1 : 0;
    const { skel } = skeletonize(mask, info.width, info.height);
    // Every remaining pixel must have ≤ 2 skeleton neighbors (a 1px line).
    let maxDeg = 0;
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const i = y * info.width + x;
        if (!skel[i]) continue;
        let d = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= info.width || ny >= info.height) continue;
            if (skel[ny * info.width + nx]) d++;
          }
        if (d > maxDeg) maxDeg = d;
      }
    }
    assert.ok(maxDeg <= 2, `skeleton kept a thick region (max degree ${maxDeg})`);
    const { strokes } = followCenterlines(skel, info.width, info.height);
    assert.equal(strokes.length, 1, `a single bar traces as ONE stroke (got ${strokes.length})`);
  });

  await pin("stage: an X crossing splits at the junction (never one crossing stroke)", async () => {
    const png = await svgToPng(svgX);
    const r = await traceRasterToStrokes(png);
    assert.ok(r.receipt.junctions >= 1, "the X produces junction pixels");
    assert.ok(r.strokes >= 3, `the X traces as ≥3 strokes (got ${r.strokes})`);
    // Every emitted path is single-M (the teleport law's precondition).
    for (const m of r.svgFragment.matchAll(/<path id="tr-\d+" d="([^"]+)"/g)) {
      assert.equal((m[1].match(/M /g) ?? []).length, 1, `path has one M: ${m[1].slice(0, 40)}`);
    }
  });

  // ------------------------------------------------------------------
  // 2.5. M1-C SKELETONIZATION SAFEGUARD PINS (2026-12-14) — the defect
  // class: parallel Zhang-Suen thinning (under BOTH the shipped and the
  // canonical condition sets) erases antialiased 45° diagonal linework to
  // a central stub (the X measured ink-IoU 0.0504; 2px diagonals ~5%
  // coverage). The safeguard re-thins components whose skeleton support
  // collapsed below the calibrated floor with the published Guo-Hall
  // (1989) conditions (256/256-decision-table-validated); healthy
  // fixtures are byte-identity no-ops. The forensics + calibration table
  // are the M1-C report's; the thresholds are the exported law.
  // ------------------------------------------------------------------

  await pin("M1-C: the X fixture's arms survive skeletonization (the geometry pin)", async () => {
    const png = await svgToPng(svgX);
    const r = await traceRasterToStrokes(png);
    const again = await traceRasterToStrokes(png);
    assert.equal(r.receipt.safeguardRethinned, 1, "the collapsed component is re-thinned and recorded");
    const coords = [...r.svgFragment.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [parseFloat(m[1]), parseFloat(m[2])]);
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    assert.ok(spanX >= 85 && spanY >= 85, `the X's arms span the fixture (got ${spanX}x${spanY}; the collapse spans ~22)`);
    assert.ok(r.strokes >= 3, `the armed X traces as >=3 strokes (got ${r.strokes})`);
    assert.equal(r.svgFragment, again.svgFragment, "the safeguarded trace is deterministic");
    assertFourArmGeometry(r);
  });

  await pin("M1-C: thin 45-degree diagonals survive (the roof-diagonal class)", async () => {
    const png = await svgToPng(svgThinDiagonal);
    const r = await traceRasterToStrokes(png);
    const again = await traceRasterToStrokes(png);
    assert.ok(r.receipt.safeguardRethinned >= 1, "the collapsed diagonal component is re-thinned");
    const coords = [...r.svgFragment.matchAll(/([\d.]+) ([\d.]+)/g)].map((m) => [parseFloat(m[1]), parseFloat(m[2])]);
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    assert.ok(spanX >= 100 && spanY >= 100, `the diagonals span the fixture (got ${spanX}x${spanY}; the collapse spans ~7)`);
    assert.equal(r.svgFragment, again.svgFragment, "the safeguarded trace is deterministic");
    assertFourArmGeometry(r);
  });

  await pin("M1-C: the safeguard is a byte-identity no-op on healthy fixtures", async () => {
    for (const [name, svg] of [
      ["t-junction", svgT],
      ["diagram", svgDiagram],
    ] as const) {
      const png = await svgToPng(svg);
      const r = await traceRasterToStrokes(png);
      assert.equal(r.receipt.safeguardRethinned, 0, `${name}: no component re-thinned (the skeleton is the production Zhang-Suen result)`);
    }
  });

  await pin("M1-C: the safeguard thresholds are the exported calibration law", () => {
    assert.equal(TRACE_SAFEGUARD_THRESHOLDS.supportFloor, 0.5);
    assert.equal(TRACE_SAFEGUARD_THRESHOLDS.fillCeiling, 0.5);
  });

  await pin("stage: Douglas-Peucker preserves endpoints exactly", () => {
    const pts = Array.from({ length: 40 }, (_, i) => ({ x: i, y: Math.round(10 * Math.sin(i / 4)) }));
    const out = simplifyPolyline(pts, 2);
    assert.deepEqual(out[0], pts[0]);
    assert.deepEqual(out[out.length - 1], pts[pts.length - 1]);
    assert.ok(out.length < pts.length, "simplification actually simplified");
  });

  await pin("stage: ordering is reading-order stable (top band first, long first inside a band)", () => {
    const strokes = [
      { points: [{ x: 10, y: 300 }, { x: 20, y: 300 }] }, // bottom band, short
      { points: [{ x: 10, y: 30 }, { x: 200, y: 30 }] }, // top band, long
      { points: [{ x: 5, y: 40 }, { x: 15, y: 40 }] }, // top band, short
    ];
    const ordered = orderStrokes(strokes, 320);
    assert.equal(ordered[0], strokes[1], "the long top-band stroke leads");
    assert.equal(ordered[1], strokes[2], "the short top-band stroke follows");
    assert.equal(ordered[2], strokes[0], "the bottom-band stroke trails");
  });

  // ------------------------------------------------------------------
  // 3. Budget pins
  // ------------------------------------------------------------------
  await pin("budget: the stroke cap drops shortest-first and records it", async () => {
    const r = await traceRasterToStrokes(fixtureBytes as Buffer, { maxStrokes: 5 });
    assert.equal(r.strokes, 5);
    assert.ok(r.receipt.droppedForCap > 0, "the receipt records the cap drop");
  });

  await pin("budget: every emitted path is a single M under the per-path budget", async () => {
    const r = await traceRasterToStrokes(fixtureBytes as Buffer);
    for (const m of r.svgFragment.matchAll(/<path id="tr-\d+" d="([^"]+)"/g)) {
      const cmds = countPathCommands(m[1]);
      assert.ok(cmds <= WB_TRACED_PATH_BUDGET, `path budget: ${cmds} ≤ ${WB_TRACED_PATH_BUDGET}`);
      assert.equal((m[1].match(/M /g) ?? []).length, 1);
    }
    assert.ok(r.commands <= 4096, `traced total budget: ${r.commands} ≤ 4096`);
  });

  await pin("budget: the window-aware cap arithmetic (trace-budget's one source)", () => {
    assert.equal(tracedCapForWindow(7000), Math.floor(7000 / WB_TRACED_ITEM_FLOOR_MS));
    assert.equal(tracedCapForWindow(600_000), WB_TRACED_STROKES_PER_PLACEMENT);
    assert.equal(tracedCapForWindow(120), 1, "a degenerate window still draws one stroke");
  });

  // ------------------------------------------------------------------
  // 4. Validator pins
  // ------------------------------------------------------------------
  await pin("validator: a crafted multi-subpath path FAILS the teleport check", () => {
    const finding = checkTeleport({ id: "multi", d: "M 0 0 L 10 10 M 20 10 L 30 0" });
    assert.equal(finding.ok, false);
    assert.equal(finding.check, "teleport");
  });

  await pin("validator: the upload gates refuse a traced-shaped multi-subpath SVG", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path id="p" d="M 0 0 L 50 50 M 50 0 L 0 50" fill="none" stroke="black"/></svg>`;
    const v = validateUploadedSvg(Buffer.from(svg), "multi.svg");
    assert.equal(v.ok, false);
    if (!v.ok) assert.match(v.errors.join(" "), /teleport|separate strokes/);
  });

  // ------------------------------------------------------------------
  // 5. Magic-byte + quality pins
  // ------------------------------------------------------------------
  await pin("magic bytes: PNG traces through the unified validateUpload", async () => {
    const png = await svgToPng(svgDiagram);
    const v = await validateUpload(png, "diagram.png", new Set());
    assert.ok(v.ok, v.ok ? "" : v.errors.join(" · "));
    if (v.ok) {
      assert.deepEqual(v.asset.tags, ["upload", "traced"]);
      assert.ok(v.trace, "the receipt rides the ok branch");
      assert.equal(v.texts, 0);
    }
  });

  await pin("magic bytes: JPEG decodes through the raster branch", async () => {
    const jpeg = await sharp(Buffer.from(svgDiagram)).jpeg().toBuffer();
    const v = await validateUploadedRaster(jpeg, "diagram.jpg");
    assert.ok(v.ok, v.ok ? "" : v.errors.join(" · "));
    if (v.ok) assert.equal(v.trace?.sourceFormat, "jpeg");
  });

  await pin("magic bytes: WebP traces through the unified validateUpload (the §6.1 admission)", async () => {
    // M2 admitted WebP at the wall (the RIFF/WEBP sniff dispatches to the
    // raster branch); the §6.1 completion lets the SAME decoder accept it,
    // so the surface's promise ("export as PNG, JPEG or WebP") is real:
    // the bytes trace, the fragment lands, the receipt names webp.
    const webp = await sharp(Buffer.from(svgDiagram)).webp().toBuffer();
    const v = await validateUpload(webp, "diagram.webp", new Set());
    assert.ok(v.ok, v.ok ? "" : v.errors.join(" · "));
    if (v.ok) {
      assert.deepEqual(v.asset.tags, ["upload", "traced"]);
      assert.ok(v.trace, "the receipt rides the ok branch");
      assert.equal(v.trace.sourceFormat, "webp");
      assert.equal(v.texts, 0);
    }
  });

  await pin("magic bytes: empty and truncated files name the failure", async () => {
    const empty = await validateUpload(Buffer.alloc(0), "x.png");
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.match(empty.errors.join(" "), /empty/);
    // A valid magic + broken body → the decoder's readable error.
    const truncated = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 0x41)]);
    const t = await validateUploadedRaster(truncated, "broken.png");
    assert.equal(t.ok, false);
    if (!t.ok) assert.ok(t.errors[0].length > 10, "the error is readable");
  });

  await pin("quality gate: a blank image is refused with the explanation", async () => {
    const png = await svgToPng(svgBlank);
    const v = await validateUploadedRaster(png, "blank.png");
    assert.equal(v.ok, false);
    if (!v.ok) assert.match(v.errors.join(" "), /blank|0 strokes/);
  });

  await pin("quality gate: photo-like noise is refused with the explanation", async () => {
    const png = await svgToPng(svgNoise());
    const v = await validateUploadedRaster(png, "photo.png");
    assert.equal(v.ok, false);
    if (!v.ok) assert.match(v.errors.join(" "), /photo|noise|solid/);
    const r = await traceRasterToStrokes(png);
    assert.ok(
      ["dense", "noisy", "photo"].includes(r.receipt.quality) || r.strokes === 0,
      `the classifier reads noise as photo-like (got ${r.receipt.quality})`
    );
  });

  await pin("quality gate: classifyQuality's thresholds are the exported law", () => {
    assert.equal(classifyQuality(0.0001, 2), "blank");
    assert.equal(classifyQuality(0.9, 40), "dense");
    assert.equal(classifyQuality(0.1, 9000), "noisy");
    assert.equal(classifyQuality(0.1, 9000, 0.9), "noisy");
    assert.equal(classifyQuality(0.08, 600, 0.92), "noisy", "mid-density speckle (tiny-component grain) reads as noise");
    assert.equal(classifyQuality(0.08, 600, 0.1), "illustration", "the same census with real linework sizes stays acceptable");
    assert.equal(classifyQuality(0.4, 3000, 0.1), "photo");
    assert.equal(classifyQuality(0.03, 12), "icon");
    assert.equal(classifyQuality(0.1, 120), "line-art");
  });

  await pin("emit: the fragment's ids satisfy the namespace law", async () => {
    const png = await svgToPng(svgDiagram);
    const r = await traceRasterToStrokes(png);
    const ids = [...r.svgFragment.matchAll(/<path id="(tr-\d+)"/g)].map((m) => m[1]);
    assert.ok(ids.length >= 1);
    for (const id of ids) {
      assert.match(id, /^tr-\d+$/);
      assert.ok(!id.includes("--") && !id.includes("::"));
    }
    assert.equal(ids.length, new Set(ids).size, "ids are unique");
    assert.ok(r.viewBox.w >= 16 && r.viewBox.h >= 16, "the viewBox respects the 16px floor");
    assert.ok(r.viewBox.w <= TRACE_VIEWBOX_MAX || r.viewBox.h <= TRACE_VIEWBOX_MAX);
  });

  // ------------------------------------------------------------------
  // 6. Scheduler pins
  // ------------------------------------------------------------------
  const mkGeometry = (n: number): Map<string, AssetGeometry> => {
    const paths = new Map<string, AssetGeometry["paths"] extends Map<string, infer V> ? V : never>();
    for (let i = 0; i < n; i++) {
      paths.set(`p${i + 1}`, [{ points: [{ x: 0, y: i * 10 }, { x: 100, y: i * 10 }], lengths: [0, 100], closed: false }]);
    }
    const geo: AssetGeometry = { paths: paths as AssetGeometry["paths"], totalLen: n * 100 };
    return new Map([["t1", geo]]);
  };
  const scene = (assetId = "t1") => ({
    id: "scene-1",
    narration: "one two three four five six seven eight nine ten eleven twelve thirteen",
    placements: [{ assetId, placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 } }],
    animations: [],
    camera: [],
  }) as Parameters<typeof scheduleScene>[0];

  await pin("scheduler: no traced tags → the split is null (legacy path)", () => {
    const split = tracedSplitForScene(scene(), mkGeometry(30), new Map([["t1", ["upload"]]]), 8000);
    assert.equal(split, null);
  });

  await pin("scheduler: the cap excludes over-cap paths and fades them via reveal_color", () => {
    const tags = new Map([["t1", ["upload", "traced"]]]);
    const geometry = mkGeometry(30);
    const split = tracedSplitForScene(scene(), geometry, tags, 8000);
    assert.ok(split, "a traced overflow produces a split");
    if (!split) return;
    // 8000ms window: [400, 7100] → 6700ms → cap 17.
    assert.equal(split.allowed.get("t1")?.size, tracedCapForWindow(6700));
    assert.equal(split.remainder.length, 30 - tracedCapForWindow(6700));
    const events = scheduleScene(scene(), 8000, geometry, undefined, { allowed: split.allowed, remainder: split.remainder });
    const draws = events.filter((e) => e.type === "draw_path");
    const fades = events.filter((e) => e.type === "reveal_color");
    assert.equal(draws.length, tracedCapForWindow(6700));
    assert.equal(fades.length, split.remainder.length);
    for (const f of fades) {
      assert.ok((f as { pathId?: string }).pathId, "the fade rides the per-path reveal_color grammar");
      assert.ok((f as { startMs: number }).startMs + (f as { durationMs: number }).durationMs <= 8000, "the fade never outlasts the scene clock");
    }
  });

  await pin("scheduler: an in-cap traced asset takes the byte-identical legacy schedule", () => {
    const tags = new Map([["t1", ["upload", "traced"]]]);
    const geometry = mkGeometry(10);
    const legacy = scheduleScene(scene(), 8000, geometry);
    const tracedEvents = scheduleScene(
      scene(),
      8000,
      geometry,
      undefined,
      (() => {
        const split = tracedSplitForScene(scene(), geometry, tags, 8000);
        return split ? { allowed: split.allowed, remainder: split.remainder } : undefined;
      })()
    );
    assert.deepEqual(tracedEvents, legacy, "no remainder → no deviation");
  });

  // ------------------------------------------------------------------
  // 7. Benchmark seed pins
  // ------------------------------------------------------------------
  await pin("benchmark: the traced seed builder is deterministic and in-canvas", () => {
    const r = hasFixture ? null : null;
    const assetInput = {
      assetId: "up-trace-fixture",
      svg: '<path id="tr-1" d="M 0 0 L 10 10"/>',
      viewBox: { w: 100, h: 60 },
      strokes: 1,
    };
    const a = buildTracedBenchmarkProject("16:9", assetInput);
    const b = buildTracedBenchmarkProject("16:9", assetInput);
    assert.deepEqual(a, b);
    assert.equal(a.scenes[0].id, W1_TRACED_SCENE_ID);
    for (const pl of a.scenes[0].placements) {
      assert.ok(pl.placement.x >= 0 && pl.placement.y >= 0);
      assert.ok(pl.placement.x < a.width && pl.placement.y < a.height);
    }
    void r;
  });

  await pin("benchmark: the five subject slots exist with their policy ids", () => {
    assert.equal(W1_SUBJECT_SLOTS.length, 5);
    const ids = W1_SUBJECT_SLOTS.map((s) => s.id);
    assert.deepEqual(ids, ["science", "engineering", "islamic-history", "business", "general-education"]);
    const islamic = W1_SUBJECT_SLOTS.find((s) => s.id === "islamic-history");
    assert.equal(islamic?.policyId, "islamic-history", "the I.8 constraint rides the slot");
    const science = W1_SUBJECT_SLOTS.find((s) => s.id === "science");
    assert.equal(science?.status, "active");
    assert.deepEqual([...(science?.scenarioIds ?? [])], [...W1_SCENE_IDS]);
  });

  await pin("benchmark: the frozen W1 set is untouched (5 scenes, deterministic build)", () => {
    assert.equal(W1_SCENE_IDS.length, 5);
    assert.deepEqual(buildBenchmarkProject("16:9"), buildBenchmarkProject("16:9"));
    assert.deepEqual(buildBenchmarkProject("9:16"), buildBenchmarkProject("9:16"));
  });

  // ------------------------------------------------------------------
  // 8. P1 refinement pins (mission M1, proposal P1 — default OFF)
  // ------------------------------------------------------------------

  await pin("refine: OFF is byte-identical legacy (the additive-absent law)", async () => {
    const a = await traceRasterToStrokes(fixtureBytes as Buffer);
    const b = await traceRasterToStrokes(fixtureBytes as Buffer, { refine: false });
    assert.equal(a.svgFragment, b.svgFragment);
    assert.deepEqual(receiptWithoutMs(a), receiptWithoutMs(b));
    assert.equal(b.receipt.refined, false);
    assert.equal(b.receipt.mergedSegments, 0);
    assert.equal(b.receipt.smoothedStrokes, 0);
    assert.equal(b.receipt.curveCommands, 0);
  });

  await pin("refine: a T's crossbar merges through the junction (segment-count delta)", async () => {
    const png = await svgToPng(svgT);
    const legacy = await traceRasterToStrokes(png);
    const refined = await traceRasterToStrokes(png, { refine: true });
    const again = await traceRasterToStrokes(png, { refine: true });
    assert.equal(legacy.strokes, 3, `legacy keeps the three arms (got ${legacy.strokes})`);
    assert.equal(refined.strokes, 2, `refinement merges the crossbar (got ${refined.strokes})`);
    assert.equal(refined.receipt.mergedSegments, 1, "the receipt records the merge");
    assert.equal(refined.receipt.junctions, legacy.receipt.junctions, "junction topology invariant (the skeleton is untouched)");
    assert.equal(refined.svgFragment, again.svgFragment, "the refined trace is deterministic");
    assert.deepEqual(receiptWithoutMs(refined), receiptWithoutMs(again));
    const report = validateAsset({
      id: "t-refined",
      viewBox: refined.viewBox,
      tags: ["upload", "traced"],
      svg: refined.svgFragment,
    });
    assert.ok(report.ok, `validator findings: ${report.findings.map((f) => `${f.check}:${f.reason}`).join(" · ")}`);
  });

  await pin("refine: an X under refinement stays ≥2 strokes, beats legacy, keeps its junctions", async () => {
    const png = await svgToPng(svgX);
    const legacy = await traceRasterToStrokes(png);
    const refined = await traceRasterToStrokes(png, { refine: true });
    const again = await traceRasterToStrokes(png, { refine: true });
    assert.ok(legacy.strokes >= 3, `legacy splits the X (got ${legacy.strokes})`);
    assert.ok(refined.strokes >= 2, `an X never traces as ONE stroke (got ${refined.strokes})`);
    assert.ok(refined.strokes < legacy.strokes, "refinement absorbs the fragment strokes");
    assert.equal(refined.receipt.junctions, legacy.receipt.junctions, "junction topology invariant");
    assert.equal(refined.svgFragment, again.svgFragment);
    for (const m of refined.svgFragment.matchAll(/<path id="tr-\d+" d="([^"]+)"/g)) {
      assert.equal((m[1].match(/M /g) ?? []).length, 1, `path has one M: ${m[1].slice(0, 40)}`);
    }
  });

  await pin("refine: the merge stage is a fixpoint (re-merge finds nothing)", () => {
    const strokes = [
      { points: [{ x: 0, y: 10 }, { x: 25, y: 10 }] },
      { points: [{ x: 25, y: 10 }, { x: 50, y: 10 }] },
      { points: [{ x: 25, y: 10 }, { x: 25, y: 20 }] },
    ];
    const once = mergeStrokeFragments(strokes, TRACE_REFINE_DEFAULTS);
    assert.equal(once.merged, 1, "the collinear pair merges once");
    assert.equal(once.strokes.length, 2, "the hair stays (90° > the orphan tolerance)");
    const twice = mergeStrokeFragments(once.strokes, TRACE_REFINE_DEFAULTS);
    assert.equal(twice.merged, 0, "the merged stroke no longer ENDS at the junction");
    assert.deepEqual(twice.strokes, once.strokes);
  });

  await pin("refine: budgeted curves ride the validator and both command budgets", async () => {
    const png = await svgToPng(svgDiagram);
    const legacy = await traceRasterToStrokes(png);
    const refined = await traceRasterToStrokes(png, { refine: true });
    assert.ok(refined.receipt.refined);
    assert.ok(refined.receipt.smoothedStrokes >= 1, `the diagram's curved centerlines earn Q windows (got ${refined.receipt.smoothedStrokes})`);
    assert.ok(refined.receipt.curveCommands >= 1);
    assert.ok(refined.svgFragment.includes("Q "), "the fragment carries quadratic commands");
    assert.ok(refined.commands <= legacy.commands, "smoothing never increases the command cost");
    for (const m of refined.svgFragment.matchAll(/<path id="tr-\d+" d="([^"]+)"/g)) {
      assert.equal((m[1].match(/M /g) ?? []).length, 1);
      const cmds = countPathCommands(m[1]);
      assert.ok(cmds <= WB_TRACED_PATH_BUDGET, `path budget: ${cmds} ≤ ${WB_TRACED_PATH_BUDGET}`);
    }
    assert.ok(refined.commands <= 4096, `traced total budget: ${refined.commands} ≤ 4096`);
    const report = validateAsset({
      id: "diagram-refined",
      viewBox: refined.viewBox,
      tags: ["upload", "traced"],
      svg: refined.svgFragment,
    });
    assert.ok(report.ok, `validator findings: ${report.findings.map((f) => `${f.check}:${f.reason}`).join(" · ")}`);
  });

  await pin("refine: the upload wall stays default-OFF (opt-in belongs to the caller)", async () => {
    const png = await svgToPng(svgDiagram);
    const v = await validateUpload(png, "diagram.png", new Set());
    assert.ok(v.ok, v.ok ? "" : v.errors.join(" · "));
    if (v.ok) {
      assert.ok(v.trace, "the receipt rides the ok branch");
      assert.equal(v.trace.refined, false, "the wall never turns refinement on implicitly");
      assert.equal(v.trace.mergedSegments, 0);
    }
  });

  // ------------------------------------------------------------------
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.error(`FAILED PINS: ${failures.join(" · ")}`);
    process.exit(1);
  }
  console.log("ALL CHECKS PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
