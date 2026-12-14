/**
 * M1-C CANONICAL SKELETONIZATION AUDIT — independent reference engine.
 *
 * This file is a FRESH implementation of Zhang–Suen thinning written from
 * the original paper definition (T.Y. Zhang, C.Y. Suen, "A fast parallel
 * algorithm for thinning digital patterns", CACM 27(3), 1984). It is NOT a
 * renamed copy of the production code: the structure (padded decision
 * buffers, explicit decision records, snapshot callbacks) is its own.
 *
 *   Neighbour ring (paper figure):   P9  P2  P3
 *                                    P8  P1  P4
 *                                    P7  P6  P5
 *   P2 = N, P3 = NE, P4 = E, P5 = SE, P6 = S, P7 = SW, P8 = W, P9 = NW.
 *
 *   B(P1) = number of ink neighbours among P2..P9.
 *   A(P1) = number of 0 -> 1 transitions in the cyclic sequence
 *           P2, P3, ..., P9, P2.
 *
 *   Sub-iteration 1 deletes P1 iff: (a) 2 <= B <= 6; (b) A == 1;
 *                                   (c) P2*P4*P6 == 0; (d) P4*P6*P8 == 0.
 *   Sub-iteration 2 deletes P1 iff: (a) 2 <= B <= 6; (b) A == 1;
 *                                   (c') P2*P4*P8 == 0; (d') P2*P6*P8 == 0.
 *
 *   Both sub-iterations decide from the SAME snapshot (parallel semantics:
 *   flag during the scan, apply after it) and the image state carries over
 *   between sub-iterations.
 *
 * Scan domain: interior only (x in [1,w-2], y in [1,h-2]), matching the
 * production domain so that the ONLY difference from the production
 * skeletonizer is the condition set. Pixels in the outermost row/column are
 * never candidates (production behaviour).
 *
 * ISOLATED: nothing here is imported by production code.
 */

export type ConditionSet = "canonical" | "production";

export interface ZsOptions {
  /** "canonical" = the paper's conditions. "production" = the shipped
   *  trace.ts@ee5bd5d8 condition set (sub-iteration 1 second product is
   *  P2*P4*P8 instead of P4*P6*P8) — used to reproduce the production
   *  behaviour with instrumentation; the real production function is
   *  always run separately as arm A. */
  conditions: ConditionSet;
  /** Minimum B for deletion (paper: 2). 3 = the B>=3 experimental variant. */
  minB?: number;
  /** Maximum number of PASSES (one pass = up to two sub-iterations). */
  maxPasses?: number;
  /** Called after every sub-iteration with the current image state. */
  onSubIteration?: (state: Uint8Array, meta: SubIterationMeta) => void;
}

export interface DeletionRecord {
  pass: number;
  step: number; // 0 = sub-iteration 1, 1 = sub-iteration 2
  x: number;
  y: number;
  B: number;
  A: number;
  /** the four Zhang-Suen products evaluated at decision time (0 or 1) */
  p246: number; // P2*P4*P6
  p468: number; // P4*P6*P8
  p248: number; // P2*P4*P8
  p268: number; // P2*P6*P8
}

export interface SubIterationMeta {
  pass: number;
  step: number;
  deletions: DeletionRecord[];
  inkBefore: number;
  inkAfter: number;
}

export interface ZsResult {
  skel: Uint8Array;
  w: number;
  h: number;
  /** number of PASSes executed (each pass = up to two sub-iterations) */
  iterations: number;
  /** number of sub-iterations executed */
  subIterations: number;
  converged: boolean;
  guardReached: boolean;
  passDeleted: number[];
  deletions: DeletionRecord[];
}

/** The independent reference engine. */
export function zsReference(
  mask: Uint8Array,
  w: number,
  h: number,
  opts: ZsOptions
): ZsResult {
  const minB = opts.minB ?? 2;
  const maxPasses = opts.maxPasses ?? 64;
  const conditions = opts.conditions;

  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  const deletions: DeletionRecord[] = [];
  const passDeleted: number[] = [];
  let pass = 0;
  let subIterations = 0;
  let converged = false;

  for (pass = 0; pass < maxPasses; pass++) {
    let passDeletions = 0;
    for (let step = 0; step < 2; step++) {
      const recs: DeletionRecord[] = [];
      const inkBefore = countInk(cur);
      // Decisions read `cur` (the snapshot); deletions land in `nxt`.
      nxt.set(cur);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          // Ring in paper order, computed from the snapshot.
          const p2 = cur[i - w];         // N
          const p3 = cur[i - w + 1];     // NE
          const p4 = cur[i + 1];         // E
          const p5 = cur[i + w + 1];     // SE
          const p6 = cur[i + w];         // S
          const p7 = cur[i + w - 1];     // SW
          const p8 = cur[i - 1];         // W
          const p9 = cur[i - w - 1];     // NW
          const ring = [p2, p3, p4, p5, p6, p7, p8, p9];
          let b = 0;
          for (let k = 0; k < 8; k++) b += ring[k];
          if (b < minB || b > 6) continue;
          let a = 0;
          for (let k = 0; k < 8; k++) if (ring[k] === 0 && ring[(k + 1) % 8] === 1) a++;
          if (a !== 1) continue;
          const p246 = p2 * p4 * p6;
          const p468 = p4 * p6 * p8;
          const p248 = p2 * p4 * p8;
          const p268 = p2 * p6 * p8;
          if (step === 0) {
            if (conditions === "canonical") {
              // (c) P2*P4*P6 == 0  and  (d) P4*P6*P8 == 0
              if (p246 !== 0 || p468 !== 0) continue;
            } else {
              // PRODUCTION trace.ts@ee5bd5d8 line 415 verbatim:
              // (c) P2*P4*P6 == 0  and  (d~) P2*P4*P8 == 0
              if (p246 !== 0 || p248 !== 0) continue;
            }
          } else {
            // (c') P2*P4*P8 == 0  and  (d') P2*P6*P8 == 0  (both sets agree)
            if (p248 !== 0 || p268 !== 0) continue;
          }
          nxt[i] = 0;
          recs.push({ pass, step, x, y, B: b, A: a, p246, p468, p248, p268 });
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      subIterations++;
      deletions.push(...recs);
      passDeletions += recs.length;
      const meta: SubIterationMeta = {
        pass,
        step,
        deletions: recs,
        inkBefore,
        inkAfter: countInk(cur),
      };
      if (opts.onSubIteration) opts.onSubIteration(cur, meta);
      // NOTE: BOTH sub-iterations always run (OpenCV's schedule); the pass
      // terminates only when the whole pass deleted nothing.
    }
    passDeleted.push(passDeletions);
    if (passDeletions === 0) {
      converged = true;
      break;
    }
  }

  return {
    skel: cur,
    w,
    h,
    iterations: pass,
    subIterations,
    converged,
    guardReached: !converged,
    passDeleted,
    deletions,
  };
}

// ---------------------------------------------------------------------------
// Guo-Hall (1989) two-subiteration parallel thinning — independent in-repo
// implementation of the published conditions (Guo & Hall, "Parallel thinning
// with two-subiteration algorithms", CACM 32(3) 1989), cross-validated
// against OpenCV ximgproc THINNING_GUOHALL (see m1c-cv2-arbitration).
//
// Conditions per sub-iteration (boolean variables are 0/1):
//   C  = ((!p2)&(p3|p4)) + ((!p4)&(p5|p6)) + ((!p6)&(p7|p8)) + ((!p8)&(p9|p2))
//   N1 = (p9|p2) + (p3|p4) + (p5|p6) + (p7|p8)
//   N2 = (p2|p3) + (p4|p5) + (p6|p7) + (p8|p9)
//   N  = min(N1, N2);  deletion needs 2 <= N <= 3
//   m(iter 0) = ((p6|p7|!p9) & p8);  m(iter 1) = ((p2|p3|!p5) & p4)
//   delete iff C == 1 && 2 <= N <= 3 && m == 0
// Parallel semantics: decisions from the sub-iteration snapshot.
// ---------------------------------------------------------------------------

export interface GhResult {
  skel: Uint8Array;
  w: number;
  h: number;
  iterations: number;
  converged: boolean;
  guardReached: boolean;
  passDeleted: number[];
}

export function guoHallThinning(
  mask: Uint8Array,
  w: number,
  h: number,
  maxPasses = 256,
  onSubIteration?: (state: Uint8Array, meta: { pass: number; step: number }) => void
): GhResult {
  const b0 = (v: number) => (v ? 1 : 0);
  const not = (v: number) => (v ? 0 : 1);
  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  const passDeleted: number[] = [];
  let pass = 0;
  let converged = false;
  for (pass = 0; pass < maxPasses; pass++) {
    let passDeletions = 0;
    for (let iter = 0; iter < 2; iter++) {
      nxt.set(cur);
      let deleted = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          const p2 = b0(cur[i - w]);
          const p3 = b0(cur[i - w + 1]);
          const p4 = b0(cur[i + 1]);
          const p5 = b0(cur[i + w + 1]);
          const p6 = b0(cur[i + w]);
          const p7 = b0(cur[i + w - 1]);
          const p8 = b0(cur[i - 1]);
          const p9 = b0(cur[i - w - 1]);
          const cCount =
            (not(p2) & (p3 | p4) ? 1 : 0) +
            (not(p4) & (p5 | p6) ? 1 : 0) +
            (not(p6) & (p7 | p8) ? 1 : 0) +
            (not(p8) & (p9 | p2) ? 1 : 0);
          if (cCount !== 1) continue;
          const N1 = (p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8);
          const N2 = (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9);
          const N = Math.min(N1, N2);
          if (N < 2 || N > 3) continue;
          const m =
            iter === 0 ? (p6 | p7 | not(p9)) & p8 : (p2 | p3 | not(p5)) & p4;
          if (m !== 0) continue;
          nxt[i] = 0;
          deleted++;
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      passDeletions += deleted;
      if (onSubIteration) onSubIteration(cur, { pass, step: iter });
      // NOTE: both sub-iterations always run (OpenCV's schedule).
    }
    passDeleted.push(passDeletions);
    if (passDeletions === 0) {
      converged = true;
      break;
    }
  }
  return {
    skel: cur,
    w,
    h,
    iterations: pass,
    converged,
    guardReached: !converged,
    passDeleted,
  };
}

export function countInk(m: Uint8Array): number {
  let n = 0;
  for (let i = 0; i < m.length; i++) n += m[i];
  return n;
}

// ---------------------------------------------------------------------------
// Shared analysis utilities (fresh implementations, independent of the
// previous investigation's harness).
// ---------------------------------------------------------------------------

export const NEI8 = [
  [-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1],
] as const;

/** 8-connected component count. */
export function components8(m: Uint8Array, w: number, h: number): number {
  const seen = new Uint8Array(m.length);
  const stack: number[] = [];
  let count = 0;
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    count++;
    stack.push(s);
    seen[s] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const y = (i - x) / w;
      for (const [dx, dy] of NEI8) {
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
  return count;
}

export interface Topology {
  ink: number;
  comps8: number;
  endpoints: number;
  junctionPixels: number;
  junctionClusters: number;
  /** ink pixels whose 8-neighbourhood contains >= 3 ink pixels */
  thickSpots: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export function topology(m: Uint8Array, w: number, h: number): Topology {
  const deg = new Uint8Array(m.length);
  let endpoints = 0;
  let junctionPixels = 0;
  let thickSpots = 0;
  const junctionIdx: number[] = [];
  let ink = 0;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      ink++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      let d = 0;
      for (const [dx, dy] of NEI8) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (m[ny * w + nx]) d++;
      }
      deg[i] = d;
      if (d === 1) endpoints++;
      if (d >= 3) {
        junctionPixels++;
        junctionIdx.push(i);
      }
      if (d >= 3) thickSpots++;
    }
  }
  // junction clusters: union deg>=3 pixels within Chebyshev distance 1
  const jset = new Set(junctionIdx);
  const seen = new Set<number>();
  let clusters = 0;
  for (const s of junctionIdx) {
    if (seen.has(s)) continue;
    clusters++;
    const stack = [s];
    seen.add(s);
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (jset.has(j) && !seen.has(j)) {
            seen.add(j);
            stack.push(j);
          }
        }
      }
    }
  }
  return {
    ink,
    comps8: components8(m, w, h),
    endpoints,
    junctionPixels,
    junctionClusters: clusters,
    thickSpots,
    bbox: { x0: ink ? x0 : -1, y0: ink ? y0 : -1, x1: ink ? x1 : -1, y1: ink ? y1 : -1 },
  };
}

/** Quadrant probe OUTSIDE a central box (the same 20%-of-max-dimension
 *  convention the previous harness used, for comparability).
 *  Returns [NW, NE, SE, SW]. */
export function quadrantCounts(m: Uint8Array, w: number, h: number, centerBox: number): [number, number, number, number] {
  const cx = w / 2;
  const cy = h / 2;
  const half = centerBox / 2;
  const q: [number, number, number, number] = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!m[i]) continue;
      if (Math.abs(x + 0.5 - cx) <= half && Math.abs(y + 0.5 - cy) <= half) continue;
      const left = x + 0.5 < cx;
      const top = y + 0.5 < cy;
      if (left && top) q[0]++;
      else if (!left && top) q[1]++;
      else if (!left && !top) q[2]++;
      else q[3]++;
    }
  }
  return q;
}

/** Fraction of mask pixels within Chebyshev distance r of a skeleton pixel,
 *  computed per quadrant (the "arm support" probe). */
export function quadrantSupport(
  mask: Uint8Array,
  skel: Uint8Array,
  w: number,
  h: number,
  centerBox: number,
  r = 2
): [number, number, number, number] {
  const cx = w / 2;
  const cy = h / 2;
  const half = centerBox / 2;
  const hit = [0, 0, 0, 0];
  const tot = [0, 0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!mask[i]) continue;
      if (Math.abs(x + 0.5 - cx) <= half && Math.abs(y + 0.5 - cy) <= half) continue;
      const left = x + 0.5 < cx;
      const top = y + 0.5 < cy;
      const qi = left && top ? 0 : !left && top ? 1 : !left && !top ? 2 : 3;
      tot[qi]++;
      // Chebyshev distance <= r to any skeleton pixel
      let near = false;
      for (let dy = -r; dy <= r && !near; dy++) {
        for (let dx = -r; dx <= r && !near; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          if (skel[ny * w + nx]) near = true;
        }
      }
      if (near) hit[qi]++;
    }
  }
  return tot.map((t, k) => (t > 0 ? hit[k] / t : 0)) as [number, number, number, number];
}

/** Skeleton thickness: the largest k such that some k x k all-ink square
 *  exists in the skeleton (1 = a 1px skeleton everywhere). */
export function skeletonThickness(m: Uint8Array, w: number, h: number): number {
  let k = 1;
  for (;;) {
    const kk = k + 1;
    let found = false;
    for (let y = 0; y + kk <= h && !found; y++) {
      for (let x = 0; x + kk <= w && !found; x++) {
        let all = true;
        for (let dy = 0; dy < kk && all; dy++) {
          for (let dx = 0; dx < kk; dx++) {
            if (!m[(y + dy) * w + x + dx]) {
              all = false;
              break;
            }
          }
        }
        if (all) found = true;
      }
    }
    if (!found) return k;
    k = kk;
    if (k > 64) return k; // hard stop
  }
}

/** Mean/Max Chebyshev distance from every ground-truth centerline sample to
 *  the nearest skeleton pixel (direction 1), and the reverse coverage:
 *  mean/max distance from every skeleton pixel to the nearest ground-truth
 *  sample (direction 2 — small means no spurs/duplicates). */
export function centerlineDeviation(
  gt: { x: number; y: number }[],
  skel: Uint8Array,
  w: number,
  h: number
): { gtToSkelMean: number; gtToSkelMax: number; skelToGtMean: number; skelToGtMax: number; skelToGtP95: number } {
  const skelPts: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (skel[y * w + x]) skelPts.push({ x, y });
    }
  }
  const nearest = (p: { x: number; y: number }, pts: { x: number; y: number }[]): number => {
    let best = Infinity;
    for (const q of pts) {
      const d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
      if (d < best) best = d;
      if (best === 0) return 0;
    }
    return best;
  };
  const d1 = gt.map((p) => nearest(p, skelPts));
  const d2 = skelPts.map((p) => nearest(p, gt));
  const mean = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const sorted = [...d2].sort((a, b) => a - b);
  const p95 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(0.95 * sorted.length))] : 0;
  return {
    gtToSkelMean: Number(mean(d1).toFixed(3)),
    gtToSkelMax: d1.length ? Math.max(...d1) : 0,
    skelToGtMean: Number(mean(d2).toFixed(3)),
    skelToGtMax: d2.length ? Math.max(...d2) : 0,
    skelToGtP95: p95,
  };
}

/** Nearest-neighbour distance field of the skeleton (Chebyshev), for the
 *  mask-coverage probes (distance capped at cap). */
export function skeletonDistanceField(skel: Uint8Array, w: number, h: number, cap = 8): Uint8Array {
  const dist = new Uint8Array(w * h).fill(cap);
  const pts: { x: number; y: number }[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (skel[y * w + x]) pts.push({ x, y });
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let best = cap;
      for (const p of pts) {
        const d = Math.max(Math.abs(p.x - x), Math.abs(p.y - y));
        if (d < best) best = d;
        if (best === 0) break;
      }
      dist[y * w + x] = best;
    }
  }
  return dist;
}

/** Nearest-neighbour Chebyshev distance from each point to a point set. */
export function distToSet(p: { x: number; y: number }, pts: { x: number; y: number }[]): number {
  let best = Infinity;
  for (const q of pts) {
    const d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
    if (d < best) best = d;
    if (best === 0) return 0;
  }
  return best;
}

/** Render a binary mask to PNG (ink black on white), nearest-neighbour
 *  upscale, optional colour overlay painting `overlay` pixels red. */
export async function renderMaskPng(
  m: Uint8Array,
  w: number,
  h: number,
  scale: number,
  file: string,
  overlay?: Uint8Array
): Promise<void> {
  const sharp = (await import("sharp")).default;
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    let r = 255, g = 255, b = 255;
    if (m[i]) { r = 0; g = 0; b = 0; }
    if (overlay && overlay[i]) { r = 220; g = 0; b = 0; }
    raw[i * 3] = r;
    raw[i * 3 + 1] = g;
    raw[i * 3 + 2] = b;
  }
  await sharp(raw, { raw: { width: w, height: h, channels: 3 } })
    .resize(w * scale, h * scale, { kernel: "nearest" })
    .png()
    .toFile(file);
}

/** Export a mask for the Python (scikit-image) bridge. */
export function maskToJson(mask: Uint8Array, w: number, h: number): string {
  return JSON.stringify({ w, h, rows: Array.from({ length: h }, (_, y) => Array.from(mask.subarray(y * w, (y + 1) * w)).join("")) });
}

/** Parse the Python bridge's skeleton JSON back into a Uint8Array. */
export function jsonToMask(json: string, w: number, h: number): Uint8Array {
  const obj = JSON.parse(json) as { w: number; h: number; rows: string[] };
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = obj.rows[y][x] === "1" ? 1 : 0;
  }
  return out;
}
