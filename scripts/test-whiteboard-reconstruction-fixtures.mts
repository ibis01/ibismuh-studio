#!/usr/bin/env node
/**
 * Whiteboard reconstruction fixture battery — Unlimited-SVG Phase 0/1.
 *
 *   node --import tsx scripts/test-whiteboard-reconstruction-fixtures.mts
 *   (wired into `npm run check` beside test:whiteboard-trace)
 *
 * WHAT THIS IS: the fixture-only half of the reconstruction feasibility
 * gate. NO model inference runs here and NO model-output quality claim is
 * made anywhere (the honest NOT-TESTED verdicts live in
 * docs/whiteboard/unlimited-svg-feasibility-report.md). What IS proven,
 * against the REAL admission wall (upload.ts gates 1–4 + the W3 validator):
 *
 *   1. The fixed 8-reference dataset exists, is deterministic, and every
 *      input is hash-recorded — the exact corpus a real-inference Phase 1
 *      run consumes when a BF16 GPU is available.
 *   2. Model-shaped candidates meet the EXISTING wall fail-closed:
 *      hostile markup is neutralized (never stored), compound paths are
 *      refused (the teleport law), per-path and per-asset command budgets
 *      refuse overflow, the transport and viewBox walls refuse abuse, and
 *      a well-formed candidate is admitted whole.
 *   3. The recorded GAP: non-finite/garbage coordinates are silently
 *      DEGRADED by the path parser (the mangled token is dropped, the
 *      geometry shrinks, the candidate still passes). The reconstruction
 *      normalizer (Phase 3, master prompt §7.1) must add the fail-closed
 *      finiteness gate BEFORE parse; this battery pins today's behavior
 *      as the regression tripwire that proves the gap exists.
 *   4. The genuineness accounting (timing.ts drawingGenuineness) cannot
 *      be inflated by reveal-only content — the honesty law a
 *      reconstruction lane inherits for free.
 *
 * No DB, no network, no clock in the assertions (the receipt carries the
 * only timestamp). Pure inputs + sharp rasterize + sha256.
 */

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import {
  countPathCommands,
  parsePathData,
} from "../src/lib/ibismuh/whiteboard/svg";
import {
  validateUploadedSvg,
  sniffSvgUpload,
  WB_UPLOAD_MAX_BYTES,
  WB_UPLOAD_TOTAL_COMMAND_BUDGET,
} from "../src/lib/ibismuh/whiteboard/upload";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { extractAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { drawingGenuineness } from "../src/lib/ibismuh/whiteboard/timing";

const here = path.dirname(fileURLToPath(import.meta.url));
const receiptPath = path.join(here, "..", "validation", "wb-reconstruction-fixture-receipt.json");

const sha256 = (buf: Buffer): string => crypto.createHash("sha256").update(buf).digest("hex");

/** The unsupported-feature census a reconstruction normalizer must run
 *  BEFORE sanitization (the sanitizer NEUTRALIZES — a stripped feature
 *  leaves no record; the master prompt §7.1 law "do not silently permit
 *  an unsupported feature" needs the census to name them). */
function unsupportedFeatureCensus(svg: string): Record<string, number> {
  const features = [
    "script", "foreignObject", "image", "use", "animate", "animateTransform",
    "animateMotion", "set", "filter", "clipPath", "mask", "pattern",
    "linearGradient", "radialGradient", "text", "tspan",
  ];
  const census: Record<string, number> = {};
  for (const f of features) {
    const n = (svg.match(new RegExp(`<${f}[\\s>/]`, "gi")) ?? []).length;
    if (n > 0) census[f] = n;
  }
  return census;
}

// ---------------------------------------------------------------------------
// The receipt
// ---------------------------------------------------------------------------

const receipt: {
  battery: string;
  modelInferenceRun: false;
  references: Array<Record<string, unknown>>;
  candidates: Array<Record<string, unknown>>;
  recordedGap?: Record<string, unknown>;
} = {
  battery: "scripts/test-whiteboard-reconstruction-fixtures.mts",
  modelInferenceRun: false,
  references: [],
  candidates: [],
};

// ---------------------------------------------------------------------------
// 1. The fixed 8-reference feasibility dataset (INPUT fixtures)
// ---------------------------------------------------------------------------

interface ReferenceFixture {
  id: string;
  klass: string;
  w: number;
  h: number;
  svg: string;
}

/** Deterministic SVG sources; each is rasterized to PNG at test time and
 *  both hashes recorded. These are the INPUTS a real Unlimited-SVG
 *  inference run consumes — committed as source, never as binaries. */
const REFERENCES: ReferenceFixture[] = [
  {
    id: "ref-educational-diagram",
    klass: "educational-diagram",
    w: 900, h: 700,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 700">
  <circle cx="150" cy="120" r="60" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 260 180 C 300 120 380 110 430 160 C 470 120 560 120 600 170" fill="none" stroke="#222" stroke-width="5"/>
  <path d="M 120 520 L 300 320 L 480 520 Z" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 380 520 L 520 380 L 660 520 Z" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 160 200 C 200 260 240 300 300 330" fill="none" stroke="#888" stroke-width="4" stroke-dasharray="12 8"/>
  <path d="M 640 220 C 600 280 560 320 500 350" fill="none" stroke="#888" stroke-width="4" stroke-dasharray="12 8"/>
  <text x="90" y="210" font-family="sans-serif" font-size="30" fill="#222">sun</text>
  <text x="360" y="100" font-family="sans-serif" font-size="30" fill="#222">cloud</text>
  <text x="240" y="580" font-family="sans-serif" font-size="30" fill="#222">mountain</text>
  <text x="500" y="640" font-family="sans-serif" font-size="26" fill="#555">evaporation</text>
</svg>`,
  },
  {
    id: "ref-infrastructure",
    klass: "engineering-infrastructure",
    w: 1100, h: 800,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 800">
  <path d="M 60 620 L 1040 620" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 300 620 L 300 220 M 800 620 L 800 220" fill="none" stroke="#222" stroke-width="14"/>
  <path d="M 60 300 C 300 200 800 200 1040 300" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 300 220 C 420 260 680 260 800 220" fill="none" stroke="#222" stroke-width="5"/>
  <path d="M 150 620 L 150 680 M 350 620 L 350 680 M 750 620 L 750 680 M 950 620 L 950 680" fill="none" stroke="#222" stroke-width="12"/>
  <path d="M 60 680 L 1040 680" fill="none" stroke="#222" stroke-width="8"/>
  <text x="260" y="180" font-family="sans-serif" font-size="34" fill="#222">tower A</text>
  <text x="760" y="180" font-family="sans-serif" font-size="34" fill="#222">tower B</text>
  <text x="430" y="560" font-family="sans-serif" font-size="30" fill="#555">main span</text>
</svg>`,
  },
  {
    id: "ref-labelled-process",
    klass: "labelled-process",
    w: 900, h: 600,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 600">
  <rect x="60" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <rect x="350" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <rect x="640" y="220" width="200" height="140" rx="18" fill="none" stroke="#222" stroke-width="7"/>
  <path d="M 268 290 L 340 290 M 320 272 L 344 290 L 320 308" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 558 290 L 630 290 M 610 272 L 634 290 L 610 308" fill="none" stroke="#222" stroke-width="6"/>
  <text x="100" y="300" font-family="sans-serif" font-size="32" fill="#222">INPUT</text>
  <text x="380" y="300" font-family="sans-serif" font-size="30" fill="#222">PROCESS</text>
  <text x="672" y="300" font-family="sans-serif" font-size="32" fill="#222">OUTPUT</text>
  <text x="120" y="430" font-family="sans-serif" font-size="22" fill="#666">collect</text>
  <text x="400" y="430" font-family="sans-serif" font-size="22" fill="#666">transform</text>
  <text x="690" y="430" font-family="sans-serif" font-size="22" fill="#666">deliver</text>
</svg>`,
  },
  {
    id: "ref-character-prop",
    klass: "character-prop",
    w: 700, h: 900,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 900">
  <path d="M 200 260 C 200 170 500 170 500 260 L 500 380 C 500 440 200 440 200 380 Z" fill="#eef2ff" stroke="#222" stroke-width="8"/>
  <circle cx="290" cy="300" r="34" fill="#222"/>
  <circle cx="410" cy="300" r="34" fill="#222"/>
  <path d="M 300 370 C 340 400 360 400 400 370" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 350 170 L 350 110 M 330 110 L 370 110" fill="none" stroke="#222" stroke-width="8"/>
  <circle cx="350" cy="96" r="18" fill="#ffd24d" stroke="#222" stroke-width="5"/>
  <rect x="220" y="470" width="260" height="240" rx="24" fill="#dbe7ff" stroke="#222" stroke-width="8"/>
  <path d="M 220 540 L 480 540" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 220 480 C 120 500 120 620 200 640 M 480 480 C 580 500 580 620 500 640" fill="none" stroke="#222" stroke-width="8"/>
  <text x="260" y="800" font-family="sans-serif" font-size="36" fill="#222">the helper</text>
</svg>`,
  },
  {
    id: "ref-dense-infographic",
    klass: "dense-infographic",
    w: 1000, h: 1000,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">
  <rect x="40" y="40" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="520" y="40" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="40" y="540" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <rect x="520" y="540" width="440" height="420" fill="none" stroke="#222" stroke-width="6"/>
  <path d="M 90 400 L 150 320 L 210 350 L 270 240 L 330 280 L 390 180 L 450 220" fill="none" stroke="#d33" stroke-width="8"/>
  <path d="M 570 380 L 610 380 M 570 330 L 650 330 M 570 280 L 690 280 M 570 230 L 730 230 M 570 180 L 770 180" stroke="#225" stroke-width="22" fill="none"/>
  <path d="M 90 900 L 150 830 L 210 860 L 270 760" fill="none" stroke="#3a3" stroke-width="8"/>
  <path d="M 570 920 C 620 840 700 880 760 780 C 800 720 880 740 920 660" fill="none" stroke="#d33" stroke-width="8"/>
  <text x="70" y="110" font-family="sans-serif" font-size="40" fill="#222">GROWTH 47%</text>
  <text x="550" y="110" font-family="sans-serif" font-size="40" fill="#222">BUDGET 12M</text>
  <text x="70" y="610" font-family="sans-serif" font-size="40" fill="#222">REACH 82K</text>
  <text x="550" y="610" font-family="sans-serif" font-size="40" fill="#222">TREND UP</text>
</svg>`,
  },
  {
    id: "ref-portrait",
    klass: "portrait-aspect",
    w: 800, h: 1200,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1200">
  <circle cx="400" cy="300" r="140" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 100 1000 L 320 560 L 480 780 L 600 640 L 720 1000 Z" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 250 420 C 300 400 340 420 380 400 M 430 380 C 470 360 520 380 560 370" fill="none" stroke="#222" stroke-width="6"/>
  <text x="300" y="1120" font-family="sans-serif" font-size="44" fill="#222">vertical</text>
</svg>`,
  },
  {
    id: "ref-square",
    klass: "square-aspect",
    w: 1024, h: 1024,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <circle cx="512" cy="512" r="360" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 512 300 L 560 460 L 700 480 L 580 570 L 620 720 L 512 630 L 404 720 L 444 570 L 324 480 L 464 460 Z" fill="#fff2cc" stroke="#222" stroke-width="8"/>
  <circle cx="512" cy="512" r="70" fill="none" stroke="#222" stroke-width="10"/>
  <text x="420" y="940" font-family="sans-serif" font-size="40" fill="#222">settings</text>
</svg>`,
  },
  {
    id: "ref-landscape",
    klass: "landscape-aspect",
    w: 1280, h: 720,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
  <path d="M 0 720 L 520 720 L 620 420 L 660 420 L 760 720 L 1280 720" fill="none" stroke="#222" stroke-width="8"/>
  <path d="M 640 420 L 640 300 M 600 300 L 680 300" fill="none" stroke="#222" stroke-width="10"/>
  <path d="M 160 300 C 260 260 380 260 480 300 M 800 260 C 900 220 1020 220 1120 260" fill="none" stroke="#222" stroke-width="6"/>
  <circle cx="1100" cy="120" r="70" fill="none" stroke="#222" stroke-width="7"/>
  <text x="560" y="640" font-family="sans-serif" font-size="40" fill="#222">route 12</text>
</svg>`,
  },
];

test("reconstruction fixtures: the 8-reference dataset is complete, deterministic, hash-recorded", async () => {
  assert.equal(REFERENCES.length, 8, "the feasibility dataset carries exactly 8 references");
  for (const ref of REFERENCES) {
    const png = await sharp(Buffer.from(ref.svg)).png().toBuffer();
    const meta = await sharp(png).metadata();
    assert.equal(meta.width, ref.w, `${ref.id}: rasterized width`);
    assert.equal(meta.height, ref.h, `${ref.id}: rasterized height`);
    assert.ok(png.length > 512, `${ref.id}: rasterized PNG is non-trivial`);
    const row = {
      ref: ref.id,
      klass: ref.klass,
      sourceMime: "image/svg+xml",
      renderedMime: "image/png",
      width: ref.w,
      height: ref.h,
      svgSha256: sha256(Buffer.from(ref.svg)),
      pngSha256: sha256(png),
      pngBytes: png.length,
      // Real-inference fields the GPU run fills: model, revision, settings,
      // raw output hash, latency, peak VRAM — NOT TESTED this session.
      inference: "NOT TESTED (no GPU in this environment)",
    };
    receipt.references.push(row);
  }
});

// ---------------------------------------------------------------------------
// 2. Candidate fixtures through the REAL admission wall
// ---------------------------------------------------------------------------

const HAPPY_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <path id="c-outline" d="M 60 220 C 40 160 90 90 200 80 C 310 70 360 150 340 220 Z" fill="none" stroke="#222222" stroke-width="6" stroke-linecap="round"/>
  <path id="c-door" d="M 170 220 L 170 140 L 230 140 L 230 220" fill="none" stroke="#222222" stroke-width="5" stroke-linecap="round"/>
  <path id="c-window" d="M 260 160 L 300 160 L 300 200 L 260 200 Z" fill="#9cc3ff" stroke="none"/>
  <text id="c-label" x="150" y="270" font-family="sans-serif" font-size="28" fill="#222222">HOUSE</text>
</svg>`;

const HOSTILE_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <script>alert("xss")</script>
  <g onclick="steal()">
    <path id="h-outline" d="M 40 260 L 200 40 L 360 260 Z" fill="none" stroke="#222222" stroke-width="8"/>
    <a href="javascript:alert(1)"><path id="h-link" d="M 100 240 L 300 240" fill="none" stroke="#222222" stroke-width="6"/></a>
  </g>
  <image href="https://evil.example/x.png" width="10" height="10"/>
  <foreignObject width="10" height="10"><body>html</body></foreignObject>
  <animate attributeName="x" values="0;10"/>
  <filter id="f-blur"><feGaussianBlur stdDeviation="2"/></filter>
</svg>`;

const COMPOUND_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
  <path id="x-compound" d="M 40 260 L 120 60 L 200 260 Z M 220 260 L 300 60 L 380 260 Z" fill="none" stroke="#222222" stroke-width="6"/>
</svg>`;

const OVERFLOW_PATH_CANDIDATE = (() => {
  // One path, 600 commands (> the 512 per-path wall), well-formed geometry.
  let d = "M 20 280";
  for (let i = 1; i < 600; i++) d += ` L ${20 + i * 0.6} ${280 - (i % 3)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><path id="o-long" d="${d}" fill="none" stroke="#222222" stroke-width="6"/></svg>`;
})();

const OVERFLOW_TOTAL_CANDIDATE = (() => {
  // 5 paths × 450 commands = 2,250 (> the 2,048 per-asset wall), each path
  // under the 512 per-path wall — the TOTAL budget is the one that fires.
  const paths: string[] = [];
  for (let p = 0; p < 5; p++) {
    let d = `M 20 ${40 + p * 50}`;
    for (let i = 1; i < 450; i++) d += ` L ${20 + i * 0.8} ${40 + p * 50 + (i % 5)}`;
    paths.push(`<path id="t-${p}" d="${d}" fill="none" stroke="#222222" stroke-width="4"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${paths.join("")}</svg>`;
})();

const TRANSPORT_CANDIDATE = (() => {
  // > 256 KB of well-formed SVG (a giant comment is inert and legal markup).
  const pad = "<!-- " + "x".repeat(WB_UPLOAD_MAX_BYTES) + " -->";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${pad}<path id="tp" d="M 20 280 L 380 20" fill="none" stroke="#222222" stroke-width="6"/></svg>`;
})();

const DEGENERATE_VIEWBOX_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path id="dv" d="M 1 7 L 7 1" fill="none" stroke="#222222" stroke-width="1"/></svg>`;

const UNCLOSED_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><path id="uc" d="M 20 280 L 380 20" fill="none" stroke="#222222" stroke-width="6"/>`;

const NONFINITE_CANDIDATE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><path id="nf" d="M 100 100 L NaN 150 L 200 200" fill="none" stroke="#222222" stroke-width="6"/></svg>`;

const runWall = (svg: string, name: string) => {
  const raw = Buffer.from(svg);
  const result = validateUploadedSvg(raw, `${name}.svg`);
  const census = unsupportedFeatureCensus(svg);
  const row: Record<string, unknown> = {
    candidate: name,
    inputBytes: raw.length,
    unsupportedFeatureCensus: Object.keys(census).length > 0 ? census : undefined,
    admitted: result.ok,
    paths: result.ok ? result.paths : undefined,
    texts: result.ok ? result.texts : undefined,
    commands: result.ok ? result.commands : undefined,
    errors: result.ok ? undefined : result.errors,
  };
  receipt.candidates.push(row);
  return result;
};

test("reconstruction fixtures: a well-formed candidate passes the wall whole", () => {
  const result = runWall(HAPPY_CANDIDATE, "wb-recon-happy");
  assert.equal(result.ok, true, `happy candidate admitted: ${result.ok ? "" : result.errors.join("; ")}`);
  if (!result.ok) return;
  assert.ok(result.paths >= 3, "outline + door + window paths extracted");
  assert.equal(result.texts, 1, "the label text extracted");
  assert.ok(result.commands > 0 && result.commands <= WB_UPLOAD_TOTAL_COMMAND_BUDGET, "within the total budget");
  // The stored asset is the SANITIZED fragment, never the raw document.
  assert.ok(!result.asset.svg.includes("<svg"), "the stored markup is the inner fragment");
  // The fill rides its outline (the fill-after-outline law held at admission).
  const ex = extractAsset(result.asset);
  const fills = ex.paths.filter((p) => p.fill !== undefined && p.fill !== "none" && (p.stroke === undefined || p.stroke === "none"));
  assert.equal(fills.length, 1, "exactly one pure fill (the window)");
  assert.ok(ex.paths.findIndex((p) => p.id === "c-window") > ex.paths.findIndex((p) => p.id === "c-outline"), "fill after outline in document order");
});

test("reconstruction fixtures: hostile candidate is neutralized, census names every unsupported feature", () => {
  const census = unsupportedFeatureCensus(HOSTILE_CANDIDATE);
  for (const f of ["script", "foreignObject", "image", "animate", "filter"]) {
    assert.ok((census[f] ?? 0) > 0, `census records ${f} BEFORE sanitization`);
  }
  const result = runWall(HOSTILE_CANDIDATE, "wb-recon-hostile");
  // The pipeline's documented design: neutralize, not punish — the drawable
  // strokes SURVIVE, the executable/foreign content does not.
  assert.equal(result.ok, true, `hostile candidate neutralized and admitted: ${result.ok ? "" : result.errors.join("; ")}`);
  if (!result.ok) return;
  const stored = result.asset.svg;
  assert.ok(!/<script/i.test(stored), "no script residue");
  assert.ok(!/foreignObject/i.test(stored), "no foreignObject residue");
  assert.ok(!/<image/i.test(stored), "no embedded-image residue");
  assert.ok(!/<animate/i.test(stored), "no SMIL residue");
  assert.ok(!/on[a-z]+\s*=/.test(stored), "no event-handler residue");
  assert.ok(!/javascript:/i.test(stored), "no script-URL residue");
  // THE RECORDED BEHAVIOR: <filter> is NOT in the sanitizer's blocked list —
  // it passes through to the stored fragment (inert without its target, but
  // UNSUPPORTED by the engine's stroke grammar). The reconstruction
  // normalizer must census-and-policy this class BEFORE admission; this
  // assertion pins today's pass-through so the gap cannot regress silently.
  assert.ok(/<filter/i.test(stored), "filter elements pass the sanitizer today (the census, not the sanitizer, must name them)");
});

test("reconstruction fixtures: compound paths are REFUSED by the teleport law", () => {
  const result = runWall(COMPOUND_CANDIDATE, "wb-recon-compound");
  assert.equal(result.ok, false, "a two-subpath path must not ride the hand");
  assert.ok(
    result.errors.some((e) => /separate strokes|teleport|split it into one path per stroke/i.test(e)),
    `the refusal names the teleport law: ${result.errors.join("; ")}`
  );
  const asset = { id: "compound-probe", viewBox: { w: 400, h: 300 }, tags: ["upload"], svg: COMPOUND_CANDIDATE.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "") };
  const report = validateAsset(asset);
  const findings = report.findings.filter((f) => f.check === "teleport");
  assert.ok(findings.length > 0, "validateAsset names the teleport check directly");
});

test("reconstruction fixtures: per-path command budget refuses overflow (512 wall)", () => {
  assert.ok(countPathCommands(OVERFLOW_PATH_CANDIDATE.match(/\sd="([^"]+)"/)?.[1] ?? "") > 512, "the fixture really exceeds 512 commands");
  const result = runWall(OVERFLOW_PATH_CANDIDATE, "wb-recon-path-overflow");
  assert.equal(result.ok, false, "600-command path refused");
  assert.ok(result.errors.some((e) => /512/i.test(e)), `the refusal names the wall: ${result.errors.join("; ")}`);
});

test("reconstruction fixtures: per-asset total budget refuses overflow (2,048 wall)", () => {
  const result = runWall(OVERFLOW_TOTAL_CANDIDATE, "wb-recon-total-overflow");
  assert.equal(result.ok, false, "2,250-command asset refused");
  assert.ok(
    result.errors.some((e) => /2,?048/i.test(e)),
    `the refusal names the TOTAL wall: ${result.errors.join("; ")}`
  );
});

test("reconstruction fixtures: the 256 KB transport wall refuses oversized candidates", () => {
  const raw = Buffer.from(TRANSPORT_CANDIDATE);
  assert.ok(raw.length > WB_UPLOAD_MAX_BYTES, "the fixture really exceeds the transport wall");
  const result = runWall(TRANSPORT_CANDIDATE, "wb-recon-transport-overflow");
  assert.equal(result.ok, false, "oversized candidate refused before any parse");
  assert.ok(result.errors.some((e) => /256 KB|cap/i.test(e)), `the refusal names the cap: ${result.errors.join("; ")}`);
});

test("reconstruction fixtures: degenerate viewBox refused at the sniff", () => {
  const result = runWall(DEGENERATE_VIEWBOX_CANDIDATE, "wb-recon-degenerate-viewbox");
  assert.equal(result.ok, false, "an 8-unit viewBox cannot be placed");
  assert.ok(result.errors.some((e) => /viewBox/i.test(e)), `the refusal names the viewBox: ${result.errors.join("; ")}`);
});

test("reconstruction fixtures: malformed/unclosed documents refused at the sniff", () => {
  const result = runWall(UNCLOSED_CANDIDATE, "wb-recon-unclosed");
  assert.equal(result.ok, false, "an unclosed root is not a candidate");
  const sniff = sniffSvgUpload(Buffer.from(UNCLOSED_CANDIDATE));
  assert.ok(!("svg" in sniff) && sniff.errors.length > 0, "readable structural errors, not a mangled fragment");
});

// ---------------------------------------------------------------------------
// 3. THE RECORDED GAP — non-finite coordinates degrade silently today
// ---------------------------------------------------------------------------

test("reconstruction fixtures: RECORDED GAP — non-finite coordinates degrade instead of failing", () => {
  // Parse-level evidence: the garbage token is mangled (the 'N' is skipped,
  // 'a' is misread as an arc command), the point list SHRINKS, and every
  // gate passes — the candidate is ADMITTED with WRONG geometry.
  const cmds = parsePathData("M 100 100 L NaN 150 L 200 200");
  assert.equal(cmds.length, 4, "the tokenizer mangles the NaN token into 4 commands (M, empty L, stray a, L)");
  const asset = { id: "nan-probe", viewBox: { w: 400, h: 300 }, tags: ["upload"], svg: `<path id="nf" d="M 100 100 L NaN 150 L 200 200" fill="none" stroke="#222222" stroke-width="6"/>` };
  const ex = extractAsset(asset);
  assert.equal(ex.rejected.length, 0, "no rejection fires today");
  const report = validateAsset(asset);
  assert.equal(report.ok, true, "the validator passes the degraded geometry today");
  const result = runWall(NONFINITE_CANDIDATE, "wb-recon-nonfinite");
  assert.equal(result.ok, true, "ADMITTED today — the finiteness gate does not exist yet");
  // This is the tripwire: when the Phase 3 normalizer adds the fail-closed
  // finiteness check (master prompt §7.1), THIS assertion must be flipped
  // deliberately, and the receipt's recordedGap row moves to 'closed'.
  receipt.recordedGap = {
    id: "non-finite-coordinates-silently-degraded",
    evidence: "parsePathData('… L NaN 150 …') → 4 commands, geometry shrinks, admission passes",
    masterPromptClause: "§7.1 'Non-finite numeric values' must REJECT",
    status: "open — the reconstruction normalizer must gate finiteness BEFORE parse",
  };
});

test("reconstruction fixtures: admission is deterministic (byte-identical double run)", () => {
  const a = validateUploadedSvg(Buffer.from(HAPPY_CANDIDATE), "determinism.svg");
  const b = validateUploadedSvg(Buffer.from(HAPPY_CANDIDATE), "determinism.svg");
  assert.deepEqual(b, a, "same bytes in → byte-identical report out (the determinism law)");
});

// ---------------------------------------------------------------------------
// 4. The genuineness accounting cannot be inflated (timing.ts, pure)
// ---------------------------------------------------------------------------

test("reconstruction fixtures: drawingGenuineness reports 0 share for reveal-only content", () => {
  const revealOnly = [
    { type: "write_text", assetId: "a", textId: "t1", startMs: 0, durationMs: 100 },
    { type: "write_text", assetId: "a", textId: "t2", startMs: 100, durationMs: 100 },
    { type: "reveal_color", assetId: "b", startMs: 200, durationMs: 100 },
    { type: "reveal_color", assetId: "b", startMs: 300, durationMs: 100 },
  ] as Parameters<typeof drawingGenuineness>[0];
  const g = drawingGenuineness(revealOnly);
  assert.equal(g.progressiveShare, 0, "fills and wipes are NOT drawing — the no-false-success law");
  assert.equal(g.maskWipeTexts, 2);
  assert.equal(g.fadedReveals, 2);
});

test("reconstruction fixtures: drawingGenuineness counts strokes, handwriting and shares honestly", () => {
  const events = [
    { type: "draw_path", assetId: "a", pathId: "p1", startMs: 0, durationMs: 100 },
    { type: "draw_path", assetId: "a", pathId: "p2", startMs: 100, durationMs: 100 },
    { type: "draw_path", assetId: "t", pathId: "glyph-1", startMs: 200, durationMs: 100 },
    { type: "write_text", assetId: "b", textId: "t1", startMs: 300, durationMs: 100 },
    { type: "reveal_color", assetId: "b", startMs: 400, durationMs: 100 },
  ] as Parameters<typeof drawingGenuineness>[0];
  const g = drawingGenuineness(events, { glyphAssets: new Set(["t"]) });
  assert.equal(g.progressiveStrokes, 3);
  assert.equal(g.handwrittenStrokes, 1, "the glyph contour is counted as handwriting");
  assert.equal(g.progressiveShare, 0.6, "3 genuine of 5 drawable items");
});

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------

test("reconstruction fixtures: the receipt is written", () => {
  fs.mkdirSync(path.dirname(receiptPath), { recursive: true });
  receipt.modelInferenceRun = false;
  fs.writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + "\n");
  const refs = receipt.references.length;
  const admitted = receipt.candidates.filter((c) => c.admitted).length;
  const refused = receipt.candidates.filter((c) => !c.admitted).length;
  console.log(
    `\n[wb-reconstruction-fixtures] receipt → validation/wb-reconstruction-fixture-receipt.json\n` +
    `  references: ${refs}/8 hash-recorded (inference: NOT TESTED — no GPU)\n` +
    `  candidates through the REAL wall: ${receipt.candidates.length} (${admitted} admitted, ${refused} refused)\n` +
    `  recorded gap: ${receipt.recordedGap ? receipt.recordedGap.id : "none"}\n`
  );
  assert.equal(refs, 8);
  assert.equal(receipt.candidates.length, 9);
});
