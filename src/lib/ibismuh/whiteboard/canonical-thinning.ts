// ---------------------------------------------------------------------------
// WB-02A — canonical thinning (Zhang–Suen + Guo–Hall), lookup-table driven.
//
// Milestone: WB-02A "canonical skeletonization, topology-preserving
// reconstruction and OpenCV differential verification" (Agent B — Drawing
// Geometry). This module is the EXPERIMENTAL canonical thinning engine; the
// production default stays trace.ts's legacy `skeletonize()` — the legacy
// path is byte-preserved and this module is opt-in only (spec §9, §18.3).
//
// MATHEMATICAL SPECIFICATION SOURCES (implemented from the published
// definitions; no third-party code reused — spec §5.4):
//   - Zhang, Suen — "A fast parallel algorithm for thinning digital
//     patterns", CACM 27(3):236-239, 1984. Two subiterations; conditions
//     2 ≤ B(P1) ≤ 6, A(P1) = 1, plus per-subiteration products:
//       sub 1: P2·P4·P6 = 0 and P4·P6·P8 = 0
//       sub 2: P2·P4·P8 = 0 and P2·P6·P8 = 0
//   - Guo, Hall — "Parallel thinning of binary digital images", CVGIP
//     49(3):245-270, 1989 (the subiteration order matches the OpenCV
//     ximgproc implementation the oracle pins: sub 1 m = (P6|P7|!P9)&P8,
//     sub 2 m = (P2|P3|!P5)&P4).
//   - Reference repositories (READ for verification only): opencv/opencv_contrib
//     modules/ximgproc/src/thinning.cpp @ 5.1.0 (offline oracle, NOT a
//     production dependency); gnipbao/whiteboard-video-engine (thinning
//     correctness principles only); scikit-image (method-property principle
//     only). The lookup tables here are GENERATED from the scalar predicates
//     below — never copied from OpenCV's precomputed arrays (spec §5.1, §8.4).
//
// NEIGHBORHOOD (paper figure):
//     p9  p2  p3
//     p8  p1  p4
//     p7  p6  p5
//   p1 is the evaluated foreground pixel; p2 = N, p3 = NE, p4 = E, p5 = SE,
//   p6 = S, p7 = SW, p8 = W, p9 = NW.
//
// BIT ORDER (spec §8.3): bit 0 = p2, bit 1 = p3, bit 2 = p4, bit 3 = p5,
//   bit 4 = p6, bit 5 = p7, bit 6 = p8, bit 7 = p9. OpenCV's LUTs use a
//   DIFFERENT byte order (bit 0 = p9 … bit 7 = p8, thinning.cpp@5.1.0); the
//   oracle comparison translates semantically — raw table indices are never
//   compared without translation (spec §8.3).
//
// TABLE CONVENTION (spec §8.4): 0 = preserve, 1 = delete, for a FOREGROUND
//   center pixel. Background centers are never eligible (the scan applies
//   tables only at foreground pixels; a background center stays 0).
//
// CONVERGENCE (spec §6.4): a full cycle = subiteration 1, apply, subiteration
//   2, apply. Both subiterations ALWAYS run. Convergence = a complete cycle
//   deleting zero pixels. A cycle-limit stop reports converged: false with
//   terminationReason: "cycle-limit" — an incomplete skeleton is never
//   certified as converged (spec §4.5).
//
// PADDING (spec §8.2): borderPolicy "zero-pad" — the mask is thinned on a
//   one-pixel zero-valued border, which is removed before returning. Output
//   dimensions equal input dimensions. OpenCV oracle inputs use the SAME
//   padding (spec §12).
//
// PURE module law: no fs, no DB, no network, no imports (the repo's
//   production-module convention).
// ---------------------------------------------------------------------------

/** Experimental thinning algorithm selection. "legacy" is handled by the
 *  caller (trace-experimental.ts / trace.ts's Stage 3) — this module rejects
 *  it with a readable error so the legacy implementation stays in exactly
 *  one place. */
export type ThinningAlgorithm = "legacy" | "zhang-suen" | "guo-hall";

export type ThinningBorderPolicy = "zero-pad";

export interface ThinningOptions {
  algorithm: ThinningAlgorithm;
  maxCycles: number;
  borderPolicy: ThinningBorderPolicy;
}

export interface ThinningCycleDiagnostic {
  cycle: number;
  firstSubiterationDeleted: number;
  secondSubiterationDeleted: number;
}

export interface ThinningResult {
  skeleton: Uint8Array;
  width: number;
  height: number;
  algorithm: ThinningAlgorithm;
  cycles: number;
  converged: boolean;
  terminationReason: "converged" | "cycle-limit";
  inputForegroundPixels: number;
  outputForegroundPixels: number;
  deletedPixels: number;
  cycleDiagnostics?: ReadonlyArray<ThinningCycleDiagnostic>;
}

/** Readable validation failure (the repo's error vocabulary: every failure
 *  names what went wrong and what to do instead). */
export class ThinningInputError extends Error {}

/** The default cycle budget. Real linework converges in ≪ 64 cycles (the
 *  legacy guard never trips on real linework — trace.ts's own note); the
 *  ceiling bounds pathological dense inputs. */
export const THINNING_DEFAULT_MAX_CYCLES = 64;
/** Hard ceiling for maxCycles — a positive bounded integer (spec §8.1). */
export const THINNING_MAX_CYCLES_CEILING = 4096;
/** Working-space pixel wall (matches the reconstruction lane's sharp guard:
 *  4096 × 4096). */
export const THINNING_MAX_PIXELS = 4096 * 4096;

/** The documented neighborhood bit order (spec §8.3). Index i of this array
 *  is the ring position feeding bit i of the neighborhood byte. */
export const THINNING_BIT_ORDER: readonly string[] = ["p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"];

// --- scalar predicates (generation-time + public reference) -----------------
// The BATTERY carries its own independently written copies of these
// predicates (scripts/test-whiteboard-wb02a-thinning.mts) — the tables must
// match THOSE for all 1,024 configurations, so this module's copy is not the
// test oracle (no circular test, spec §8.5).

export type Ring = readonly [number, number, number, number, number, number, number, number];

/** B(P1) = the eight neighbors' sum. */
export function ringSumB(ring: Ring): number {
  return ring[0] + ring[1] + ring[2] + ring[3] + ring[4] + ring[5] + ring[6] + ring[7];
}

/** A(P1) = zero→one transitions in the circular sequence p2,p3,…,p9,p2. */
export function ringTransitionsA(ring: Ring): number {
  let a = 0;
  for (let k = 0; k < 8; k++) if (ring[k] === 0 && ring[(k + 1) % 8] === 1) a++;
  return a;
}

/** Zhang–Suen deletion decision for a FOREGROUND center pixel.
 *  subiteration 0 = first (P2·P4·P6 / P4·P6·P8), 1 = second (P2·P4·P8 /
 *  P2·P6·P8). Returns 1 = delete, 0 = preserve. */
export function zhangSuenDeletionPredicate(ring: Ring, subiteration: 0 | 1): 0 | 1 {
  const p2 = ring[0], p4 = ring[2], p6 = ring[4], p8 = ring[6];
  const b = ringSumB(ring);
  if (b < 2 || b > 6) return 0;
  if (ringTransitionsA(ring) !== 1) return 0;
  if (subiteration === 0) {
    if (p2 * p4 * p6 !== 0) return 0;
    if (p4 * p6 * p8 !== 0) return 0;
  } else {
    if (p2 * p4 * p8 !== 0) return 0;
    if (p2 * p6 * p8 !== 0) return 0;
  }
  return 1;
}

/** Guo–Hall logical connectivity measure C: four arc terms, each 0 or 1. */
export function guoHallConnectivityC(ring: Ring): number {
  const p2 = ring[0], p3 = ring[1], p4 = ring[2], p5 = ring[3];
  const p6 = ring[4], p7 = ring[5], p8 = ring[6], p9 = ring[7];
  const not = (v: number) => (v ? 0 : 1);
  return (
    (not(p2) && (p3 || p4) ? 1 : 0) +
    (not(p4) && (p5 || p6) ? 1 : 0) +
    (not(p6) && (p7 || p8) ? 1 : 0) +
    (not(p8) && (p9 || p2) ? 1 : 0)
  );
}

/** Guo–Hall N = min(N1, N2) — the neighbor bound (2 ≤ N ≤ 3 for deletion). */
export function guoHallN(ring: Ring): number {
  const p2 = ring[0], p3 = ring[1], p4 = ring[2], p5 = ring[3];
  const p6 = ring[4], p7 = ring[5], p8 = ring[6], p9 = ring[7];
  const or = (a: number, b: number) => (a || b ? 1 : 0);
  const n1 = or(p9, p2) + or(p3, p4) + or(p5, p6) + or(p7, p8);
  const n2 = or(p2, p3) + or(p4, p5) + or(p6, p7) + or(p8, p9);
  return n1 < n2 ? n1 : n2;
}

/** Guo–Hall deletion decision for a FOREGROUND center pixel.
 *  C == 1, 2 ≤ N ≤ 3, and the subiteration's directional constraint m == 0:
 *    sub 1: m = (P6 ∨ P7 ∨ ¬P9) ∧ P8
 *    sub 2: m = (P2 ∨ P3 ∨ ¬P5) ∧ P4
 *  (the OpenCV ximgproc@5.1.0 schedule the oracle pins — spec §7). */
export function guoHallDeletionPredicate(ring: Ring, subiteration: 0 | 1): 0 | 1 {
  const p2 = ring[0], p3 = ring[1], p4 = ring[2], p5 = ring[3];
  const p6 = ring[4], p7 = ring[5], p8 = ring[6], p9 = ring[7];
  if (guoHallConnectivityC(ring) !== 1) return 0;
  const n = guoHallN(ring);
  if (n < 2 || n > 3) return 0;
  const not = (v: number) => (v ? 0 : 1);
  const m =
    subiteration === 0
      ? (p6 || p7 || not(p9)) && p8
      : (p2 || p3 || not(p5)) && p4;
  if (m) return 0;
  return 1;
}

// --- lookup tables (GENERATED from the predicates — never copied) -----------

function generateTable(predicate: (ring: Ring, subiteration: 0 | 1) => 0 | 1, subiteration: 0 | 1): Uint8Array {
  const table = new Uint8Array(256);
  for (let idx = 0; idx < 256; idx++) {
    // bit order: bit0 = p2 … bit7 = p9 (THINNING_BIT_ORDER)
    const ring: Ring = [
      (idx & (1 << 0)) ? 1 : 0,
      (idx & (1 << 1)) ? 1 : 0,
      (idx & (1 << 2)) ? 1 : 0,
      (idx & (1 << 3)) ? 1 : 0,
      (idx & (1 << 4)) ? 1 : 0,
      (idx & (1 << 5)) ? 1 : 0,
      (idx & (1 << 6)) ? 1 : 0,
      (idx & (1 << 7)) ? 1 : 0,
    ];
    table[idx] = predicate(ring, subiteration);
  }
  return table;
}

/** [first-subiteration, second-subiteration] delete tables (0 = preserve,
 *  1 = delete, foreground centers only). */
export const ZHANG_SUEN_DELETE_TABLES: readonly [Uint8Array, Uint8Array] = [
  generateTable(zhangSuenDeletionPredicate, 0),
  generateTable(zhangSuenDeletionPredicate, 1),
];

export const GUO_HALL_DELETE_TABLES: readonly [Uint8Array, Uint8Array] = [
  generateTable(guoHallDeletionPredicate, 0),
  generateTable(guoHallDeletionPredicate, 1),
];

// --- input validation + normalization (spec §8.1) ---------------------------

export interface NormalizedInput {
  /** Fresh 0/1 buffer — the caller's buffer is never mutated. */
  mask: Uint8Array;
  width: number;
  height: number;
  inputForegroundPixels: number;
  /** The caller's raw value domain, recorded for evidence. */
  representation: "binary-01" | "binary-0255";
}

function isPositiveInt(v: number): boolean {
  return Number.isInteger(v) && v > 0;
}

/** Validate dimensions + representation, normalize {0,1} and {0,255} masks
 *  to 0/1. Ambiguous or out-of-domain values are REJECTED, never thresholded
 *  silently (spec §8.1). Never mutates the caller's buffer. */
export function normalizeThinningInput(mask: Uint8Array, width: number, height: number): NormalizedInput {
  if (!isPositiveInt(width) || !isPositiveInt(height)) {
    throw new ThinningInputError(`thinning: width and height must be positive integers (got ${width} × ${height})`);
  }
  if (width * height > Number.MAX_SAFE_INTEGER) {
    throw new ThinningInputError("thinning: width × height exceeds the safe integer limit");
  }
  if (mask.length !== width * height) {
    throw new ThinningInputError(
      `thinning: mask length ${mask.length} does not match ${width} × ${height} = ${width * height}`
    );
  }
  if (width * height > THINNING_MAX_PIXELS) {
    throw new ThinningInputError(
      `thinning: ${width} × ${height} = ${width * height} pixels exceeds the working wall ${THINNING_MAX_PIXELS}`
    );
  }
  let sawOne = false;
  let saw255 = false;
  for (let i = 0; i < mask.length; i++) {
    const v = mask[i];
    if (v === 0) continue;
    if (v === 1) { sawOne = true; continue; }
    if (v === 255) { saw255 = true; continue; }
    throw new ThinningInputError(
      `thinning: unsupported mask value ${v} at index ${i} — supported representations are {0,1} and {0,255}`
    );
  }
  if (sawOne && saw255) {
    throw new ThinningInputError(
      "thinning: ambiguous mask mixes {0,1} and {0,255} values — normalize to one representation first"
    );
  }
  const out = new Uint8Array(mask.length);
  let fg = 0;
  if (saw255) {
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] === 255) { out[i] = 1; fg++; }
    }
    return { mask: out, width, height, inputForegroundPixels: fg, representation: "binary-0255" };
  }
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1) { out[i] = 1; fg++; }
  }
  return { mask: out, width, height, inputForegroundPixels: fg, representation: "binary-01" };
}

/** One-pixel zero border on every side (spec §8.2). */
export function padZeroBorder(mask: Uint8Array, w: number, h: number): { padded: Uint8Array; w: number; h: number } {
  const W = w + 2;
  const H = h + 2;
  const padded = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      padded[(y + 1) * W + (x + 1)] = mask[y * w + x];
    }
  }
  return { padded, w: W, h: H };
}

/** Strip the one-pixel border; output dims = original dims. */
export function removePadding(padded: Uint8Array, w: number, h: number): Uint8Array {
  const W = w + 2;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      out[y * w + x] = padded[(y + 1) * W + (x + 1)];
    }
  }
  return out;
}

// --- subiteration engine ----------------------------------------------------

/** One thinning subiteration: every decision reads the SAME immutable source
 *  snapshot (`src`); deletions land in `dst` and apply simultaneously (spec
 *  §6.3). `dst` is fully overwritten (dst.set(src) then cleared markers), so
 *  the two ping-pong buffers never alias decisions. Returns the deletion
 *  count. The padded border is background, so interior scanning covers every
 *  real pixel without per-neighbor bounds checks (spec §8.2). */
export function applySubiteration(
  src: Uint8Array,
  dst: Uint8Array,
  w: number,
  h: number,
  table: Uint8Array
): number {
  dst.set(src);
  let deleted = 0;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const i = row + x;
      if (src[i] === 0) continue;
      // bit0 = p2 (N), bit1 = p3 (NE), bit2 = p4 (E), bit3 = p5 (SE),
      // bit4 = p6 (S), bit5 = p7 (SW), bit6 = p8 (W), bit7 = p9 (NW)
      const index =
        src[i - w] |
        (src[i - w + 1] << 1) |
        (src[i + 1] << 2) |
        (src[i + w + 1] << 3) |
        (src[i + w] << 4) |
        (src[i + w - 1] << 5) |
        (src[i - 1] << 6) |
        (src[i - w - 1] << 7);
      if (table[index] === 1) {
        dst[i] = 0;
        deleted++;
      }
    }
  }
  return deleted;
}

// --- the canonical entry point ---------------------------------------------

/** Canonical, deterministic, topology-preserving-by-construction thinning
 *  (experimental; NOT the production default). Zhang–Suen and Guo–Hall, two
 *  subiterations per full cycle, simultaneous deletion, zero-pad borders,
 *  explicit convergence reporting (spec §6–§8). Never mutates the caller's
 *  mask. */
export function canonicalThinning(
  mask: Uint8Array,
  width: number,
  height: number,
  options: ThinningOptions
): ThinningResult {
  if (options.algorithm === "legacy") {
    throw new ThinningInputError(
      'thinning: algorithm "legacy" is trace.ts\'s Stage 3 skeletonize() — call that directly; this module implements only the canonical algorithms'
    );
  }
  if (options.borderPolicy !== "zero-pad") {
    throw new ThinningInputError(`thinning: unsupported borderPolicy ${String(options.borderPolicy)} — only "zero-pad" is defined`);
  }
  if (!Number.isInteger(options.maxCycles) || options.maxCycles < 1 || options.maxCycles > THINNING_MAX_CYCLES_CEILING) {
    throw new ThinningInputError(
      `thinning: maxCycles must be an integer in [1, ${THINNING_MAX_CYCLES_CEILING}] (got ${options.maxCycles})`
    );
  }

  const normalized = normalizeThinningInput(mask, width, height);
  const { padded, w, h } = padZeroBorder(normalized.mask, width, height);

  const tables =
    options.algorithm === "zhang-suen" ? ZHANG_SUEN_DELETE_TABLES : GUO_HALL_DELETE_TABLES;

  // Two ping-pong buffers, allocated once (spec §17.1 — no per-pixel or
  // per-cycle allocation).
  let current = padded;
  let next: Uint8Array = new Uint8Array(padded.length);

  const diagnostics: ThinningCycleDiagnostic[] = [];
  let cycles = 0;
  let converged = false;
  let terminationReason: ThinningResult["terminationReason"] = "cycle-limit";

  for (let cycle = 0; cycle < options.maxCycles; cycle++) {
    const first = applySubiteration(current, next, w, h, tables[0]);
    [current, next] = [next, current];
    const second = applySubiteration(current, next, w, h, tables[1]);
    [current, next] = [next, current];
    cycles++;
    diagnostics.push({ cycle: cycles, firstSubiterationDeleted: first, secondSubiterationDeleted: second });
    if (first + second === 0) {
      converged = true;
      terminationReason = "converged";
      break;
    }
  }

  const skeleton = removePadding(current, width, height);
  let outputForegroundPixels = 0;
  for (let i = 0; i < skeleton.length; i++) outputForegroundPixels += skeleton[i];

  return {
    skeleton,
    width,
    height,
    algorithm: options.algorithm,
    cycles,
    converged,
    terminationReason,
    inputForegroundPixels: normalized.inputForegroundPixels,
    outputForegroundPixels,
    deletedPixels: normalized.inputForegroundPixels - outputForegroundPixels,
    cycleDiagnostics: diagnostics,
  };
}

/** Convenience wrapper — canonical Zhang–Suen. */
export function zhangSuenThinning(mask: Uint8Array, width: number, height: number, maxCycles = THINNING_DEFAULT_MAX_CYCLES): ThinningResult {
  return canonicalThinning(mask, width, height, { algorithm: "zhang-suen", maxCycles, borderPolicy: "zero-pad" });
}

/** Convenience wrapper — canonical Guo–Hall. */
export function guoHallThinning(mask: Uint8Array, width: number, height: number, maxCycles = THINNING_DEFAULT_MAX_CYCLES): ThinningResult {
  return canonicalThinning(mask, width, height, { algorithm: "guo-hall", maxCycles, borderPolicy: "zero-pad" });
}
