// P0 — the raster-to-stroke TRACING CORE (the whiteboard-production-system
// audit's P0-1, technique B: "Highest priority for Studio").
//
// One paragraph of design, from the committed plan: normalize (sharp) →
// grayscale + downscale to a fixed working size → adaptive (Otsu) threshold
// to a binary mask → isolated-pixel cleanup → connected-component census →
// Zhang-Suen skeletonization to 1px centerlines → junction-aware centerline
// following into polylines → Douglas-Peucker simplification (with a self-
// crossing guard that re-simplifies instead of emitting geometry the W3
// validator would refuse) → deterministic stroke ordering (reading-order
// bands, long structural strokes before short details) → a sanitized
// single-subpath `<path id d>` fragment that enters the EXISTING upload
// gates. An OPTIONAL P1 refinement stage (opts.refine — DEFAULT OFF, the
// additive-absent law) then merges collinear / short-orphan fragments
// through shared junction pixels and fits budgeted quadratic curves through
// the retained samples; every emitted path stays single-subpath and
// fixed-precision. Preview ≡ export is preserved by construction — traced
// strokes are ordinary geometry; frameAt and APPLY_FRAME_FN are untouched.
//
// PURE module law (the audit's words): no fs, no DB, no network. `sharp`
// decodes an IN-MEMORY Buffer only — it is the plan's named preprocessing
// dependency and nothing else crosses the boundary.
//
// Determinism law: fixed working size, fixed threshold rule, stable
// tie-breaking sorts everywhere, fixed decimal precision on emitted
// coordinates. Identical input bytes → byte-identical svgFragment (the
// unit battery pins the double-run equality). The receipt's per-stage `ms`
// numbers are the ONLY intentionally non-deterministic field — the
// determinism pin compares the FRAGMENT, not the receipt.
import sharp from "sharp";
import type { Metadata as SharpMetadata } from "sharp";
import { WB_TRACED_PATH_BUDGET, WB_TRACED_TOTAL_BUDGET } from "./trace-budget";

// ---------------------------------------------------------------------------
// Public shapes
// ---------------------------------------------------------------------------

/** The input-quality classification (the external review's recommendation
 *  A: not every photograph deserves strokes — reject unsuitable images
 *  with a useful explanation instead of generating poor animations). */
export type TraceQualityClass =
  | "icon"
  | "line-art"
  | "diagram"
  | "illustration"
  | "blank"
  | "dense"
  | "noisy"
  | "photo";

/** The classes the upload gate REJECTS (readable errors, the audit §4A). */
export const TRACED_REJECT_CLASSES: readonly TraceQualityClass[] = ["blank", "dense", "noisy", "photo"];

export interface TraceOptions {
  /** Longest working-axis edge (working px). Default 1024. */
  maxWorkingSize?: number;
  /** "otsu" (default) or a fixed 0-255 cutoff (ink = gray < threshold). */
  threshold?: "otsu" | number;
  /** Douglas-Peucker epsilon in working px. Default 1.2. */
  simplifyEpsilon?: number;
  /** Strokes shorter than this (working px of arc length) drop. Default 6. */
  minStrokeLenPx?: number;
  /** Stroke-count ceiling — the longest strokes win. Default 400. */
  maxStrokes?: number;
  /** P1 refinement (mission M1, proposal P1): after simplification, merge
   *  collinear / short-orphan fragments through a shared junction pixel and
   *  fit budgeted quadratic curves through the retained samples. DEFAULT
   *  OFF — the additive-absent law: legacy traces (and every document that
   *  embeds them) compose byte-identically until a caller opts in. */
  refine?: boolean;
}

export interface TraceReceipt {
  sourceFormat: "png" | "jpeg" | "webp";
  sourceBytes: number;
  sourceSize: { w: number; h: number };
  workingSize: { w: number; h: number };
  thresholdMode: "otsu" | "fixed";
  thresholdUsed: number;
  inkRatio: number;
  components: number;
  quality: TraceQualityClass;
  junctions: number;
  skeletonIterations: number;
  /** M1-C safeguard: components whose skeleton collapsed below the support
   *  floor and were re-thinned with the published Guo-Hall conditions. 0
   *  = every component's skeleton is the production Zhang-Suen result. */
  safeguardRethinned: number;
  strokesRaw: number;
  strokesKept: number;
  droppedShortStrokes: number;
  droppedForCap: number;
  droppedOverBudget: number;
  resimplifiedSelfCross: number;
  /** P1 refinement counters (all zero / false when `refine` is off). */
  refined: boolean;
  mergedSegments: number;
  smoothedStrokes: number;
  curveCommands: number;
  commands: number;
  viewBox: { w: number; h: number };
  ms: { decode: number; normalize: number; threshold: number; skeleton: number; trace: number; simplify: number; emit: number };
}

export interface TraceResult {
  /** Sanitized-ready SVG fragment: single-subpath `<path id d>` elements
   *  in draw order — the SAME shape the library assets carry. */
  svgFragment: string;
  viewBox: { w: number; h: number };
  strokes: number;
  commands: number;
  workingSize: { w: number; h: number };
  receipt: TraceReceipt;
}

/** Readable rejection — every failure names what went wrong and what to
 *  do instead (the upload gates' error vocabulary). */
export class TraceError extends Error {}

// ---------------------------------------------------------------------------
// Stage 1 — decode + normalize (sharp)
// ---------------------------------------------------------------------------

export interface GrayscaleImage {
  gray: Uint8Array;
  w: number;
  h: number;
  sourceW: number;
  sourceH: number;
  format: "png" | "jpeg" | "webp";
}

/** Decode PNG/JPEG/WebP bytes → single-channel grayscale working image,
 *  longest edge capped at maxWorkingSize (aspect preserved). sharp owns the
 *  codec reality; everything downstream is pure arithmetic on the buffer.
 *  WebP rides the SAME decoder since the §6.1 admission (the wall sniffs
 *  RIFF/WEBP and dispatches here — refusing the format it just admitted
 *  would make the wall's promise a lie). */
export async function grayscaleResize(bytes: Buffer, maxWorkingSize: number): Promise<GrayscaleImage> {
  let meta: SharpMetadata;
  try {
    meta = await sharp(bytes).metadata();
  } catch {
    throw new TraceError("the image could not be decoded — the file may be truncated or corrupt");
  }
  const format = meta.format;
  if (format !== "png" && format !== "jpeg" && format !== "webp") {
    throw new TraceError(`only PNG, JPEG and WebP raster images are supported (got ${format ?? "unknown"})`);
  }
  if (!meta.width || !meta.height || meta.width < 2 || meta.height < 2) {
    throw new TraceError(`the image is ${meta.width ?? 0}×${meta.height ?? 0}px — at least 2×2 is required to trace`);
  }
  const scale = Math.min(1, maxWorkingSize / Math.max(meta.width, meta.height));
  const w = Math.max(2, Math.round(meta.width * scale));
  const h = Math.max(2, Math.round(meta.height * scale));
  const { data, info } = await sharp(bytes)
    .grayscale()
    .resize(w, h, { fit: "fill", kernel: "lanczos3" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  // Defensive channel fold: grayscale raw normally lands 1 channel; a
  // palette oddity could surface 3/4 — average them (deterministic).
  const ch = info.channels;
  const gray = new Uint8Array(w * h);
  if (ch === 1) {
    gray.set(data.subarray(0, w * h));
  } else {
    for (let i = 0; i < w * h; i++) {
      let sum = 0;
      for (let c = 0; c < ch; c++) sum += data[i * ch + c];
      gray[i] = Math.round(sum / ch);
    }
  }
  return { gray, w, h, sourceW: meta.width, sourceH: meta.height, format };
}

// ---------------------------------------------------------------------------
// Stage 2 — threshold + mask + cleanup + census
// ---------------------------------------------------------------------------

/** Otsu's between-class variance maximum over the 256-bin histogram —
 *  deterministic, no randomness. A degenerate (single-bin) histogram
 *  falls back to the bin below the value so blank images yield ~0 ink. */
export function otsuThreshold(gray: Uint8Array): number {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let nonEmpty = 0;
  let lastBin = 0;
  for (let b = 0; b < 256; b++) {
    if (hist[b] > 0) {
      nonEmpty++;
      lastBin = b;
    }
  }
  if (nonEmpty <= 1) return Math.max(0, lastBin - 1);
  let sumAll = 0;
  for (let b = 0; b < 256; b++) sumAll += b * hist[b];
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let bestT = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      bestT = t;
    }
  }
  return bestT;
}

export interface BinaryMask {
  mask: Uint8Array;
  inkRatio: number;
  thresholdUsed: number;
}

/** Ink = gray strictly below the threshold (dark ink on white paper). */
export function binaryMask(gray: Uint8Array, w: number, h: number, threshold: "otsu" | number): BinaryMask {
  const t = threshold === "otsu" ? otsuThreshold(gray) : Math.max(0, Math.min(255, Math.round(threshold)));
  const mask = new Uint8Array(w * h);
  let ink = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] < t) {
      mask[i] = 1;
      ink++;
    }
  }
  return { mask, inkRatio: ink / (w * h), thresholdUsed: t };
}

/** Remove isolated ink pixels (no ink neighbor in the 8-neighborhood) —
 *  salt-noise the skeletonizer would turn into 1px dots. One deterministic
 *  pass into a fresh array (no in-place order dependence). */
export function removeIsolatedPixels(mask: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(mask.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (mask[ny * w + nx]) n++;
        }
      }
      if (n > 0) out[i] = 1;
    }
  }
  return out;
}

/** 4-connected component census (iterative stack flood fill — no
 *  recursion, deterministic row-major seeding). */
export function countComponents(mask: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  let count = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    count++;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
  }
  return count;
}

// The quality-class thresholds (exported for the battery's pins; the
// classification is deliberately CONSERVATIVE at the rejecting end —
// over-rejection costs real uploads, under-rejection costs one bad trace).
export const TRACE_QUALITY_THRESHOLDS = {
  /** ink pixels / total below this = essentially blank. */
  blankInkRatio: 0.002,
  /** ink coverage above this = solid areas / a photograph's tones. */
  denseInkRatio: 0.62,
  /** more components than this = photo noise, not deliberate linework. */
  noisyComponents: 5000,
  /** speckle noise: a big majority of TINY components (≤4px) is photo
   *  grain, not linework — catches mid-density noise the raw count
   *  misses (a 900-speck photograph has hundreds of components, each
   *  a dot). */
  noisyTinyFrac: 0.75,
  noisyMinComponents: 300,
  /** the combined photo shape: heavy coverage AND fragmented ink. */
  photoInkRatio: 0.28,
  photoComponents: 2500,
  /** few components + thin coverage = an icon. */
  iconComponents: 40,
  iconInkRatio: 0.06,
} as const;

export function classifyQuality(inkRatio: number, components: number, tinyFrac = 0): TraceQualityClass {
  const T = TRACE_QUALITY_THRESHOLDS;
  if (inkRatio < T.blankInkRatio) return "blank";
  if (inkRatio > T.denseInkRatio) return "dense";
  if (components > T.noisyComponents) return "noisy";
  if (components > T.noisyMinComponents && tinyFrac > T.noisyTinyFrac) return "noisy";
  if (inkRatio > T.photoInkRatio && components > T.photoComponents) return "photo";
  if (components <= T.iconComponents && inkRatio < T.iconInkRatio) return "icon";
  if (components <= 300) return "line-art";
  return "illustration";
}

/** 4-connected component census with the size statistics the quality
 *  classifier reads: count, the fraction of tiny (≤4px) components
 *  (photo grain), and the largest component's size. Iterative stack
 *  flood fill — no recursion, deterministic row-major seeding. */
export function componentStats(
  mask: Uint8Array,
  w: number,
  h: number
): { count: number; tinyFrac: number; largest: number } {
  const seen = new Uint8Array(mask.length);
  const stack: number[] = [];
  let count = 0;
  let tiny = 0;
  let largest = 0;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    count++;
    let size = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      size++;
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && mask[i - w] && !seen[i - w]) { seen[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && mask[i + w] && !seen[i + w]) { seen[i + w] = 1; stack.push(i + w); }
    }
    if (size <= 4) tiny++;
    if (size > largest) largest = size;
  }
  return { count, tinyFrac: count > 0 ? tiny / count : 0, largest };
}

/** The STRUCTURAL verdict (post-trace): noise's skeleton merges hundreds
 *  of unrelated specks into a couple of scribbles — strokes ≪ components.
 *  Real linework traces to at least one stroke per deliberate component
 *  (and usually many more: junctions split, hatches multiply). The ratio
 *  law catches mid-density grain the pre-trace census cannot see. */
export function classifyStructure(strokes: number, components: number): "noisy" | null {
  if (components > 60 && strokes / Math.max(1, components) < 0.08) return "noisy";
  return null;
}

// ---------------------------------------------------------------------------
// Stage 3 — Zhang-Suen skeletonization
// ---------------------------------------------------------------------------

/** Zhang-Suen thinning to 1px centerlines. 8-neighborhood in the P2..P9
 *  order (N, NE, E, SE, S, SW, W, NW); two deleting sub-iterations per
 *  pass; stops when a full pass deletes nothing (or the 64-pass guard
 *  fires — a guard that never trips on real linework). Endpoints survive
 *  by construction (the 2 ≤ B ≤ 6 condition), so strokes stay connected. */
export function skeletonize(mask: Uint8Array, w: number, h: number): { skel: Uint8Array; iterations: number } {
  // The P2..P9 ring, row-major-relative: up, up-right, right, down-right,
  // down, down-left, left, up-left.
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
            cur[i + ZS[0][1] * w + ZS[0][0]],
            cur[i + ZS[1][1] * w + ZS[1][0]],
            cur[i + ZS[2][1] * w + ZS[2][0]],
            cur[i + ZS[3][1] * w + ZS[3][0]],
            cur[i + ZS[4][1] * w + ZS[4][0]],
            cur[i + ZS[5][1] * w + ZS[5][0]],
            cur[i + ZS[6][1] * w + ZS[6][0]],
            cur[i + ZS[7][1] * w + ZS[7][0]],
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

// ---------------------------------------------------------------------------
// Stage 3.5 — the skeletonization safeguard (M1-C, 2026-12-14)
//
// The defect this guards (established by the M1-C audit, receipts under
// docs/whiteboard/benchmarks/m1-skeleton-investigation-2026-12-14/ and the
// cv2 arbitration): Zhang-Suen thinning — under BOTH the shipped condition
// set and the canonical one — converges to an unstable fixed point on
// ANTIALIASED 45° diagonal linework. After the bulk erosion the remnant is a
// 2px "double staircase" whose lane pixels satisfy every deletion condition
// (B=2, A=1, all four products 0), so the line erases itself pass by pass:
// the battery's X fixture collapses to a central stub (ink-IoU 0.0504, the
// ~140px arms gone) and 2px diagonals collapse to ~5% coverage. The defect
// is NOT visible to stroke-count pins; it needs a geometry/topology check.
//
// The safeguard: after skeletonize(), every 8-connected mask component that
// is STROKE-LIKE (fill ratio ink/bboxArea ≤ 0.5 — filled areas are excluded)
// and whose skeleton support (fraction of ink within Chebyshev 2 of a
// skeleton pixel) is below the floor is RE-THINNED with Guo-Hall (1989)
// thinning — a published two-subiteration parallel algorithm in the same
// class as Zhang-Suen (CACM 32(3), 359-373) whose conditions do not eat the
// diagonal staircase phase. Measured (Phase 3/4 receipts): the X recovers to
// 182px / 1 junction cluster / 4 endpoints, thin diagonals to full extent
// with support 1.0; healthy fixtures (T, circle, diagram, multi-object,
// handwriting) are byte-identical (the safeguard re-thins nothing). The
// thresholds' calibration table lives in the M1-C report; the floor's
// measured margin separates collapsed components (support 0.013-0.082) from
// every healthy fixture (0.626-1.0).
//
// The Guo-Hall implementation here was arbitrated 256/256 byte-identical
// against OpenCV ximgproc THINNING_GUOHALL on the exhaustive 3x3
// neighbourhood decision table and byte-identical on the X mask (the same
// discipline that verified the canonical Zhang-Suen reading against
// THINNING_ZHANGSUEN). No new dependency.// ---------------------------------------------------------------------------

/** The safeguard's thresholds (exported for the battery's calibration pins). */
export const TRACE_SAFEGUARD_THRESHOLDS = {
  /** A component counts as stroke-like (safeguard-eligible) when
   *  ink / bboxArea ≤ this. Filled areas (the recorded bilevel-rect
   *  fixtures measure ~1.0) never trigger the safeguard. */
  fillCeiling: 0.5,
  /** Skeleton support below this = the thinning lost the component's
   *  geometry → re-thin it with Guo-Hall. Calibration: collapsed components
   *  measure 0.013-0.082; every measured healthy fixture ≥ 0.626. */
  supportFloor: 0.5,
} as const;

/** Guo-Hall (1989) two-subiteration parallel thinning. Decisions read the
 *  sub-iteration snapshot; both sub-iterations run per pass; the loop stops
 *  when a full pass deletes nothing (OpenCV's schedule). */
function guoHallThinning(mask: Uint8Array, w: number, h: number): Uint8Array {
  const not = (v: number) => (v ? 0 : 1);
  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  for (let pass = 0; pass < 256; pass++) {
    let passDeletions = 0;
    for (let iter = 0; iter < 2; iter++) {
      nxt.set(cur);
      let deleted = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          const p2 = cur[i - w];
          const p3 = cur[i - w + 1];
          const p4 = cur[i + 1];
          const p5 = cur[i + w + 1];
          const p6 = cur[i + w];
          const p7 = cur[i + w - 1];
          const p8 = cur[i - 1];
          const p9 = cur[i - w - 1];
          // C: the published transition count (== 1 means one connected
          // neighbour arc — the same locality law as Zhang-Suen's A = 1).
          const cCount =
            (not(p2) & (p3 | p4) ? 1 : 0) +
            (not(p4) & (p5 | p6) ? 1 : 0) +
            (not(p6) & (p7 | p8) ? 1 : 0) +
            (not(p8) & (p9 | p2) ? 1 : 0);
          if (cCount !== 1) continue;
          // N: the neighbour bound (endpoints N < 2 and interiors N > 3
          // never delete).
          const n1 = (p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8);
          const n2 = (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9);
          const n = Math.min(n1, n2);
          if (n < 2 || n > 3) continue;
          // m: the per-sub-iteration boundary product.
          const m = iter === 0 ? (p6 | p7 | not(p9)) & p8 : (p2 | p3 | not(p5)) & p4;
          if (m !== 0) continue;
          nxt[i] = 0;
          deleted++;
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      passDeletions += deleted;
    }
    if (passDeletions === 0) break;
  }
  return cur;
}

/** 8-connected components (iterative stack flood fill, row-major). */
function components8Indices(m: Uint8Array, w: number, h: number): number[][] {
  const seen = new Uint8Array(m.length);
  const out: number[][] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      comp.push(i);
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (m[j] && !seen[j]) {
            seen[j] = 1;
            stack.push(j);
          }
        }
      }
    }
    out.push(comp);
  }
  return out;
}

/** The M1-C safeguard (see the block comment above). Returns the skeleton
 *  to trace, the number of re-thinned components, and the component count. */
function safeguardSkeleton(
  mask: Uint8Array,
  skel: Uint8Array,
  w: number,
  h: number
): { skel: Uint8Array; rethinned: number; components: number } {
  const T = TRACE_SAFEGUARD_THRESHOLDS;
  const comps = components8Indices(mask, w, h);
  const failing: number[][] = [];
  for (const comp of comps) {
    // fill ratio: filled areas are never safeguard-eligible
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (const i of comp) {
      const x = i % w;
      const y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    const fill = area > 0 ? comp.length / area : 1;
    if (fill > T.fillCeiling) continue;
    // skeleton support: fraction of the component's ink within Chebyshev 2
    // of a skeleton pixel
    let hit = 0;
    for (const i of comp) {
      const x = i % w;
      const y = (i - x) / w;
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) {
        for (let dx = -2; dx <= 2 && !near; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (skel[ny * w + nx]) near = true;
        }
      }
      if (near) hit++;
    }
    if (comp.length > 0 && hit / comp.length >= T.supportFloor) continue;
    failing.push(comp);
  }
  if (failing.length === 0) return { skel, rethinned: 0, components: comps.length };
  // re-thin ONLY the failing components' pixels and splice their skeletons
  const sub = new Uint8Array(mask.length);
  for (const comp of failing) for (const i of comp) sub[i] = 1;
  const gh = guoHallThinning(sub, w, h);
  const out = Uint8Array.from(skel);
  for (let i = 0; i < out.length; i++) if (sub[i]) out[i] = gh[i];
  return { skel: out, rethinned: failing.length, components: comps.length };
}

// ---------------------------------------------------------------------------
// Stage 4 — junction-aware centerline following
// ---------------------------------------------------------------------------