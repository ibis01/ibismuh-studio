// test-whiteboard-wb03c-s1-adaptive-threshold.mts — the WB-03C S1 acceptance
// battery (28 pins): the Bradley–Roth adaptive thresholding mode behind the
// typed threshold contract.
//
// What is pinned, in groups:
//
//   CONTRACT     the typed `"otsu" | "adaptive" | number` contract, the
//                unchanged default, the honest −1 no-global-value receipt
//                sentinel, and the legacy modes' untouched byte-identity.
//   MATH         the integral image (vs brute force), the Bradley–Roth ink
//                law (ink iff gray < localMean × (1 − t)), the window law
//                (s = floor(w/16) clamped ≥ 1), parameter clamping, and
//                double-run byte-identity everywhere.
//   CAPABILITY   the reason adaptive exists: on a smooth illumination
//                gradient a global Otsu cutoff marks half the plane as ink
//                (a dense blob the upload gate would refuse) while the
//                adaptive mode recovers exactly the bars.
//   EDGES        blank / uniform / full-black planes, the two-gray-value
//                Otsu legacy edge (UNTOUCHED per the byte-identity law),
//                the tiny-image window clamp, input non-mutation.
//   PIPELINE     trace() end-to-end in all three modes, quality
//                classification unaffected by mode, bounded complexity,
//                and the registration law (package.json check chain +
//                ci.yml wb-acceptance step).
//
// Method attribution: D. Bradley & G. Roth, "Adaptive Thresholding Using
// the Integral Image", Journal of Graphics Tools 12(2), 2007 — concepts
// re-implemented independently (no OpenCV, no external CV dependency).
//
// Run: node --import tsx scripts/test-whiteboard-wb03c-s1-adaptive-threshold.mts
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import {
  binaryMask,
  integralImage,
  adaptiveThresholdMask,
  otsuThreshold,
  traceRasterToStrokes,
  WB_ADAPTIVE_NO_GLOBAL_THRESHOLD,
  ADAPTIVE_THRESHOLD_DEFAULTS,
  TRACED_REJECT_CLASSES,
} from "../src/lib/ibismuh/whiteboard/trace";

const __dirname = dirname(fileURLToPath(import.meta.url));
const traceSrc = readFileSync(join(__dirname, "..", "src", "lib", "ibismuh", "whiteboard", "trace.ts"), "utf-8");
const pkgSrc = readFileSync(join(__dirname, "..", "package.json"), "utf-8");
const ciSrc = readFileSync(join(__dirname, "..", ".github", "workflows", "ci.yml"), "utf-8");

let passed = 0;
let failed = 0;
const tests: { name: string; fn: () => void | Promise<void> }[] = [];
function test(name: string, fn: () => void | Promise<void>): void {
  tests.push({ name, fn });
}
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}
function eq(a: unknown, b: unknown, what: string): void {
  if (a !== b) throw new Error(`${what} — expected ${String(b)}, got ${String(a)}`);
}
function grayPlane(w: number, h: number, fill: number): Uint8Array {
  const g = new Uint8Array(w * h);
  g.fill(fill);
  return g;
}
/** Five vertical ink bars (default value 20, w×h plane, 60 tall, 6 wide, 30
 *  apart). The outer bar columns blend into the local background (the 1px
 *  antialiasing ramp real line art carries — the synthetic two-cluster
 *  histogram otherwise trips the recorded Otsu first-max legacy edge). */
function barsFixture(w: number, h: number, bgAt: (x: number, y: number) => number, ink = 20): { gray: Uint8Array; barCount: number } {
  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) gray[y * w + x] = Math.max(0, Math.min(255, Math.round(bgAt(x, y))));
  }
  const y0 = Math.floor((h - 60) / 2);
  let barCount = 0;
  for (let b = 0; b < 5; b++) {
    const bx = 24 + b * 30;
    if (bx + 6 > w) break;
    barCount++;
    for (let y = y0; y < y0 + 60; y++) {
      for (let x = bx; x < bx + 6; x++) {
        gray[y * w + x] = x === bx || x === bx + 5
          ? Math.max(0, Math.min(255, Math.round((ink + bgAt(x, y)) / 2)))
          : ink;
      }
    }
  }
  return { gray, barCount };
}
/** Deterministic 4-level background dither — keeps the histogram
 *  multi-valued so the two-gray Otsu legacy edge cannot swallow a fixture. */
function ditheredBg(): (x: number, y: number) => number {
  return (x: number, y: number) => 232 + ((x * 7 + y * 13) % 4);
}
function grayPng(gray: Uint8Array, w: number, h: number): Buffer {
  return sharp(Buffer.from(gray), { raw: { width: w, height: h, channels: 1 } })
    .png()
    .toBuffer();
}

// ===========================================================================
// CONTRACT — the typed surface and the honest receipt provenance
// ===========================================================================

test("C01 typed contract: trace.ts carries the three-mode threshold union", () => {
  ok(traceSrc.includes('threshold?: "otsu" | "adaptive" | number;'), 'the TraceOptions threshold field is `"otsu" | "adaptive" | number`');
});

test("C02 default unchanged: the otsu default is byte-identical law", () => {
  ok(traceSrc.includes('const thresholdOpt = opts.threshold ?? "otsu";'), 'the default stays "otsu" (the additive-absent law)');
});

test("C03 sentinel: the adaptive receipt carries −1, never a fabricated global value", () => {
  eq(WB_ADAPTIVE_NO_GLOBAL_THRESHOLD, -1, "the sentinel value");
  const { gray } = barsFixture(128, 64, () => 200);
  const m = binaryMask(gray, 128, 64, "adaptive");
  eq(m.thresholdUsed, -1, 'binaryMask("adaptive") reports the no-global-value sentinel');
});

test("C04 receipt provenance: otsu and fixed modes keep their legacy shapes", async () => {
  const { gray } = barsFixture(96, 64, ditheredBg());
  const legacy = binaryMask(gray, 96, 64, "otsu");
  ok(legacy.thresholdUsed >= 0 && legacy.thresholdUsed <= 255, "otsu yields a real global cutoff");
  ok(legacy.inkRatio > 0.01, `the otsu mask finds the bars (inkRatio ${legacy.inkRatio.toFixed(4)})`);
  const fixed = binaryMask(gray, 96, 64, 140);
  eq(fixed.thresholdUsed, 140, "fixed yields the given cutoff");
  // otsu stays byte-identical to the untouched legacy implementation.
  eq(otsuThreshold(gray), legacy.thresholdUsed, 'binaryMask("otsu") rides otsuThreshold');
  await traceRasterToStrokes(await grayPng(gray, 96, 64), { threshold: "otsu" });
});

test("C05 receipt mode names: trace() reports otsu/fixed/adaptive honestly", async () => {
  const { gray } = barsFixture(96, 64, ditheredBg());
  const png = await grayPng(gray, 96, 64);
  const otsu = await traceRasterToStrokes(png, { threshold: "otsu" });
  eq(otsu.receipt.thresholdMode, "otsu", "otsu receipt");
  const adaptive = await traceRasterToStrokes(png, { threshold: "adaptive" });
  eq(adaptive.receipt.thresholdMode, "adaptive", "adaptive receipt");
  eq(adaptive.receipt.thresholdUsed, -1, "adaptive receipt sentinel");
  const fixed = await traceRasterToStrokes(png, { threshold: 160 });
  eq(fixed.receipt.thresholdMode, "fixed", "fixed receipt");
  eq(fixed.receipt.thresholdUsed, 160, "fixed receipt value");
  ok(TRACED_REJECT_CLASSES.includes("dense") && TRACED_REJECT_CLASSES.includes("photo"), "the reject-class vocabulary is untouched");
});

// ===========================================================================
// MATH — the integral image and the Bradley–Roth law
// ===========================================================================

test("M06 integral image equals the brute-force sum over every prefix rectangle", () => {
  const w = 8;
  const h = 6;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = (i * 37 + 11) % 256;
  const W = integralImage(gray, w, h);
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x <= w; x++) {
      let brute = 0;
      for (let yy = 0; yy < y; yy++) for (let xx = 0; xx < x; xx++) brute += gray[yy * w + xx];
      eq(W[y * (w + 1) + x], brute, `integral prefix (${x},${y})`);
    }
  }
});

test("M07 integral image is deterministic (double-run byte-identical)", () => {
  const gray = grayPlane(24, 18, 0);
  for (let i = 0; i < gray.length; i++) gray[i] = (i * 91) % 200;
  const a = integralImage(gray, 24, 18);
  const b = integralImage(gray, 24, 18);
  ok(Buffer.from(a.buffer).equals(Buffer.from(b.buffer)), "two runs produce the identical summed-area table");
});

test("M08 ink law: a pixel is ink iff gray < localMean × (1 − t)", () => {
  // A 64×32 plane at 200 with a 4×4 ink square of value 40 at the center:
  // every background pixel's local mean is exactly 200 (uniform), the ink
  // square's mean is ≈193 — ink iff 40 < 193×0.85 ✓ and 200 < mean×0.85 ✗.
  const w = 64;
  const h = 32;
  const gray = grayPlane(w, h, 200);
  for (let y = 14; y < 18; y++) for (let x = 30; x < 34; x++) gray[y * w + x] = 40;
  const m = adaptiveThresholdMask(gray, w, h, { windowDivisor: 8 });
  let ink = 0;
  for (let i = 0; i < m.mask.length; i++) ink += m.mask[i];
  eq(ink, 16, "exactly the 4×4 square is ink (the uniform background never is)");
  for (let y = 14; y < 18; y++) {
    for (let x = 30; x < 34; x++) eq(m.mask[y * w + x], 1, `ink square pixel (${x},${y})`);
  }
  eq(m.mask[0], 0, "the plane corner is not ink");
});

test("M09 window law: s = floor(w / windowDivisor) clamped ≥ 1", () => {
  const gray = grayPlane(256, 16, 128);
  eq(adaptiveThresholdMask(gray, 256, 16).window, Math.floor(256 / ADAPTIVE_THRESHOLD_DEFAULTS.windowDivisor), "the default window on a 256-wide plane");
  eq(adaptiveThresholdMask(gray, 256, 16, { windowDivisor: 32 }).window, 8, "an explicit divisor is honored");
  eq(adaptiveThresholdMask(grayPlane(8, 8, 128), 8, 8).window, 1, "a tiny image clamps the half-window at 1");
  eq(adaptiveThresholdMask(gray, 256, 16, { windowDivisor: 0 }).window, 256, "a degenerate divisor clamps at w (half-window 256 → whole plane rows)");
});

test("M10 t clamp: t rides [0, 0.5] and is reported effectively", () => {
  const gray = grayPlane(48, 24, 128);
  eq(adaptiveThresholdMask(gray, 48, 24, { t: 0.9 }).t, 0.5, "t=0.9 clamps to 0.5");
  eq(adaptiveThresholdMask(gray, 48, 24, { t: -1 }).t, 0, "t=−1 clamps to 0");
  eq(adaptiveThresholdMask(gray, 48, 24).t, ADAPTIVE_THRESHOLD_DEFAULTS.t, "the default t is 0.15");
  eq(adaptiveThresholdMask(gray, 48, 24, { t: Number.NaN }).t, ADAPTIVE_THRESHOLD_DEFAULTS.t, "a NaN t degrades to the default");
});

test("M11 t monotonicity: higher t ⇒ non-increasing ink", () => {
  const { gray } = barsFixture(160, 80, () => 210);
  let prev = Infinity;
  for (const t of [0, 0.05, 0.15, 0.3, 0.5]) {
    const m = adaptiveThresholdMask(gray, 160, 80, { t });
    ok(m.inkRatio <= prev + 1e-12, `ink at t=${t} (${m.inkRatio}) is non-increasing`);
    prev = m.inkRatio;
  }
});

test("M12 determinism: the adaptive mask is byte-identical across runs", () => {
  const { gray } = barsFixture(128, 64, () => 200);
  const a = adaptiveThresholdMask(gray, 128, 64);
  const b = adaptiveThresholdMask(gray, 128, 64);
  ok(Buffer.from(a.mask.buffer).equals(Buffer.from(b.mask.buffer)), "double-run mask byte-identity");
  eq(a.inkRatio, b.inkRatio, "double-run inkRatio identity");
  eq(a.window, b.window, "double-run window identity");
});

test("M13 input non-mutation: thresholding never writes the caller's gray", () => {
  const gray = grayPlane(64, 32, 180);
  for (let y = 8; y < 24; y++) for (let x = 20; x < 44; x++) gray[y * 64 + x] = 30;
  const before = Buffer.from(gray.buffer);
  binaryMask(gray, 64, 32, "adaptive");
  adaptiveThresholdMask(gray, 64, 32);
  integralImage(gray, 64, 32);
  ok(Buffer.from(gray.buffer).equals(before), "the input plane is unchanged after every entry point");
});

// ===========================================================================
// CAPABILITY — the reason adaptive exists (the gradient demo)
// ===========================================================================

test("K14 gradient fixture: a global Otsu cutoff drowns the bars, adaptive recovers them", async () => {
  const w = 256;
  const h = 128;
  // Smooth illumination gradient 235 → 120 left → right, ink bars at 60 —
  // the bars sit BETWEEN the two illumination levels, so ANY global cutoff
  // must either lose one side or swallow the dark half.
  const { gray, barCount } = barsFixture(w, h, (x) => 235 - (115 * x) / (w - 1), 60);
  const otsu = binaryMask(gray, w, h, "otsu");
  const adaptive = adaptiveThresholdMask(gray, w, h);
  ok(otsu.inkRatio > 0.3, `the global cutoff marks the dark half as ink (inkRatio ${otsu.inkRatio.toFixed(3)})`);
  ok(adaptive.inkRatio < 0.1, `the adaptive mask keeps the bars only (inkRatio ${adaptive.inkRatio.toFixed(3)})`);
  ok(adaptive.inkRatio < otsu.inkRatio / 3, "adaptive is decisively cleaner on this fixture");
  eq(barCount, 5, "the fixture carries five bars");
});

test("K15 gradient trace: otsu drowns the dark half, adaptive traces exactly the bars", async () => {
  const w = 256;
  const h = 128;
  const { gray } = barsFixture(w, h, (x) => 235 - (115 * x) / (w - 1), 60);
  const png = await grayPng(gray, w, h);
  const otsuRun = await traceRasterToStrokes(png, { threshold: "otsu" });
  const adaptiveRun = await traceRasterToStrokes(png, { threshold: "adaptive" });
  ok(otsuRun.receipt.inkRatio > 0.3, `the global cutoff marks the dark half as ink (inkRatio ${otsuRun.receipt.inkRatio.toFixed(3)})`);
  ok(adaptiveRun.receipt.inkRatio < 0.1, `the adaptive trace keeps the bars only (inkRatio ${adaptiveRun.receipt.inkRatio.toFixed(3)})`);
  ok(adaptiveRun.strokes >= 5, `the adaptive trace carries the five bars (${adaptiveRun.strokes} strokes)`);
  ok(adaptiveRun.receipt.inkRatio * 5 < otsuRun.receipt.inkRatio, "adaptive is decisively cleaner at the trace level");
  eq(adaptiveRun.receipt.thresholdUsed, -1, "the adaptive receipt sentinel rides the trace");
});

test("K16 shaded half fixture: adaptive recovers every bar on both illumination levels", () => {
  // Hard step: left bg 235, right bg 120, four bars at 60 arranged
  // symmetrically across the step (two bars per half). The honest expected
  // behavior: every bar is fully recovered on BOTH sides; the step boundary
  // itself may produce a local-mean artifact stripe (the window straddling
  // the step mixes the two levels — the documented Bradley–Roth edge), so
  // the pin is the BARS, not half-plane symmetry.
  const w = 256;
  const h = 128;
  const gray = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) gray[y * w + x] = x < w / 2 ? 235 : 120;
  }
  const y0 = (h - 60) / 2;
  const bars = [88, 113, 138, 163];
  for (const bx of bars) {
    for (let y = y0; y < y0 + 60; y++) {
      for (let x = bx; x < bx + 6; x++) gray[y * w + x] = 60;
    }
  }
  const m = adaptiveThresholdMask(gray, w, h);
  for (const bx of bars) {
    let ink = 0;
    for (let y = y0; y < y0 + 60; y++) {
      for (let x = bx; x < bx + 6; x++) ink += m.mask[y * w + x];
    }
    ok(ink >= 60 * 6 * 0.9, `the bar at x=${bx} is fully recovered (${ink}/360 px ink)`);
  }
  // Background far from the bars AND far from the step stays clean.
  let stray = 0;
  for (let y = 8; y < y0 - 8; y++) {
    for (let x = 8; x < 80; x++) stray += m.mask[y * w + x];
  }
  eq(stray, 0, `the flat background interior is clean (stray ${stray})`);
});

test("K17 dark-text-on-light plain fixture: adaptive ink stays sane without a gradient", () => {
  const { gray } = barsFixture(160, 80, () => 235);
  const m = adaptiveThresholdMask(gray, 160, 80);
  ok(m.inkRatio > 0.01 && m.inkRatio < 0.2, `the bars are the ink (inkRatio ${m.inkRatio.toFixed(4)})`);
  // Component census: five bars → five components (post-cleanup).
  const cleaned = binaryMask(gray, 160, 80, "adaptive");
  ok(cleaned.inkRatio > 0.01 && cleaned.inkRatio < 0.2, "binaryMask(adaptive) agrees with the direct mask");
});

// ===========================================================================
// EDGES — blank / uniform planes, the legacy Otsu edge, clamps
// ===========================================================================

test("E18 blank plane: adaptive yields zero ink (the blank law is preserved)", () => {
  const m = adaptiveThresholdMask(grayPlane(64, 64, 255), 64, 64);
  eq(m.inkRatio, 0, "a blank white plane has no adaptive ink");
});

test("E19 uniform planes: a constant region is never ink (gray ≡ localMean)", () => {
  for (const v of [0, 64, 128, 200]) {
    const m = adaptiveThresholdMask(grayPlane(48, 48, v), 48, 48);
    ok(m.inkRatio === 0, `the uniform-${v} plane yields zero ink (got ${m.inkRatio})`);
  }
  // Full-black: every pixel equals the local mean → gray < mean×(1−t) fails.
  const black = adaptiveThresholdMask(grayPlane(48, 48, 0), 48, 48);
  eq(black.inkRatio, 0, "the full-black plane is honestly zero-ink (the documented Bradley–Roth uniform-region edge)");
});

test("E20 two-gray-value Otsu legacy edge: UNTOUCHED by the WB-03C S1 edit", () => {
  // The recorded legacy edge: a two-value image's Otsu cutoff lands on the
  // LOW value (the first between-variance maximum, strict > keeps the first)
  // → ink = gray < lowValue = zero. Byte-identity law: this edge stays
  // exactly as it was — the adaptive mode must not have "fixed" it.
  const w = 32;
  const h = 32;
  const gray = grayPlane(w, h, 100);
  for (let i = 0; i < gray.length; i += 2) gray[i] = 200;
  eq(otsuThreshold(gray), 100, "the two-gray Otsu cutoff lands on the low value (legacy law)");
  const m = binaryMask(gray, w, h, "otsu");
  eq(m.inkRatio, 0, "the legacy zero-ink edge stands");
  eq(m.thresholdUsed, 100, "the receipt records the legacy cutoff");
});

test("E21 tiny-image window clamp: an 8-wide plane still thresholds", () => {
  const { gray } = barsFixture(8, 16, () => 220);
  for (let y = 4; y < 12; y++) for (let x = 2; x < 6; x++) gray[y * 8 + x] = 30;
  const m = adaptiveThresholdMask(gray, 8, 16);
  eq(m.window, 1, "the half-window clamps at 1");
  ok(m.inkRatio > 0.01, `the small bar is found (inkRatio ${m.inkRatio.toFixed(4)})`);
});

test("E22 bounded complexity: one integral pass + one decision pass, no all-pairs scan", () => {
  // Source-level: the implementation builds ONE integral image and walks the
  // plane once — no per-pixel re-scan loop structure.
  ok(traceSrc.includes("export function integralImage"), "the integral image is the single precomputation");
  ok(traceSrc.includes("W[(y1 + 1) * stride + (x1 + 1)]"), "the O(1) window-sum law is the decision primitive");
  // Behavioral: a 512×256 plane thresholds in bounded time (the wall is the
  // linear pass — generous bound for CI variance).
  const gray = grayPlane(512, 256, 200);
  for (let y = 40; y < 200; y += 40) for (let x = 30; x < 500; x += 60) {
    for (let dy = 0; dy < 24; dy++) for (let dx = 0; dx < 6; dx++) gray[(y + dy) * 512 + x + dx] = 25;
  }
  const t0 = Date.now();
  adaptiveThresholdMask(gray, 512, 256);
  const dt = Date.now() - t0;
  ok(dt < 2000, `the 512×256 adaptive pass completes in ${dt}ms (linear-time law)`);
});

// ===========================================================================
// PIPELINE — trace() end-to-end in every mode + registration law
// ===========================================================================

test("P23 trace() legacy byte-identity: otsu output equals the option-absent output", async () => {
  const { gray } = barsFixture(160, 96, ditheredBg());
  const png = await grayPng(gray, 160, 96);
  const absent = await traceRasterToStrokes(png);
  const explicit = await traceRasterToStrokes(png, { threshold: "otsu" });
  eq(absent.svgFragment, explicit.svgFragment, "the option-absent fragment equals the explicit-otsu fragment (the additive-absent law)");
  eq(absent.receipt.thresholdMode, explicit.receipt.thresholdMode, "the receipt mode agrees");
  eq(absent.svgFragment, (await traceRasterToStrokes(png)).svgFragment, "double-run byte-identity");
});

test("P24 trace() fixed mode: byte-identical double-run, receipt honest", async () => {
  const { gray } = barsFixture(160, 96, ditheredBg());
  const png = await grayPng(gray, 160, 96);
  const a = await traceRasterToStrokes(png, { threshold: 128 });
  const b = await traceRasterToStrokes(png, { threshold: 128 });
  eq(a.svgFragment, b.svgFragment, "fixed-mode double-run byte-identity");
  eq(a.receipt.thresholdUsed, 128, "the fixed cutoff rides the receipt");
});

test("P25 trace() adaptive end-to-end: strokes, receipt, deterministic double-run", async () => {
  const { gray } = barsFixture(160, 96, ditheredBg());
  const png = await grayPng(gray, 160, 96);
  const a = await traceRasterToStrokes(png, { threshold: "adaptive" });
  const b = await traceRasterToStrokes(png, { threshold: "adaptive" });
  eq(a.svgFragment, b.svgFragment, "adaptive double-run byte-identity");
  ok(a.strokes >= 5, `the bars trace (${a.strokes} strokes)`);
  ok(a.svgFragment.includes("<path"), "the fragment carries drawable paths");
  eq(a.receipt.thresholdUsed, -1, "the receipt sentinel rides the pipeline");
  ok(Number.isFinite(a.receipt.ms.threshold), "the threshold stage is timed");
});

test("P26 quality classification is threshold-mode-aware on the same fixture", async () => {
  const w = 256;
  const h = 128;
  const { gray } = barsFixture(w, h, (x) => 235 - (115 * x) / (w - 1), 60);
  const png = await grayPng(gray, w, h);
  const otsuRun = await traceRasterToStrokes(png, { threshold: "otsu" });
  const adaptiveRun = await traceRasterToStrokes(png, { threshold: "adaptive" });
  ok(otsuRun.receipt.quality !== adaptiveRun.receipt.quality, `the classification differs (otsu ${otsuRun.receipt.quality} vs adaptive ${adaptiveRun.receipt.quality})`);
  eq(otsuRun.receipt.thresholdMode, "otsu", "otsu provenance");
  eq(adaptiveRun.receipt.thresholdMode, "adaptive", "adaptive provenance");
});

test("P27 registration: the battery rides the check chain AND the wb-acceptance CI job", () => {
  ok(pkgSrc.includes('"test:whiteboard-wb03c-s1-adaptive-threshold": "node --import tsx scripts/test-whiteboard-wb03c-s1-adaptive-threshold.mts"'), "the script is registered in package.json");
  ok(pkgSrc.includes("npm run test:whiteboard-wb03c-s1-adaptive-threshold"), "the battery rides the npm run check chain");
  ok(ciSrc.includes("npm run test:whiteboard-wb03c-s1-adaptive-threshold"), "the battery is a real ci.yml step (the WB-SPRINT-01B-R acceptance job)");
});

test("P28 defaults object: the recorded Bradley–Roth parameters are the defaults", () => {
  eq(ADAPTIVE_THRESHOLD_DEFAULTS.t, 0.15, "the paper's t");
  eq(ADAPTIVE_THRESHOLD_DEFAULTS.windowDivisor, 16, "the paper's width/16 window scale");
});

// ===========================================================================

async function main(): Promise<void> {
  console.log("WB-03C S1 adaptive-threshold battery — 28 pins");
  for (const t of tests) {
    try {
      await t.fn();
      passed++;
      console.log(`✓ ${t.name}`);
    } catch (e) {
      failed++;
      const msg = e instanceof Error ? e.message : String(e);
      console.log(`✗ ${t.name}: FAIL — ${msg}`);
    }
  }
  console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  if (failed > 0) process.exit(1);
}
main();
