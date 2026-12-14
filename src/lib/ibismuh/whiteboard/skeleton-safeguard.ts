/**
 * M1-C Stage 3.5 — the skeletonization safeguard (2026-12-14).
 *
 * THE DEFECT THIS GUARDS (established by the M1-C audit; receipts under
 * docs/whiteboard/benchmarks/m1-skeleton-investigation-2026-12-14/ and the
 * cv2 arbitration): Zhang-Suen thinning — under BOTH the shipped condition
 * set and the canonical one — converges to an unstable fixed point on
 * ANTIALIASED 45° diagonal linework. After the bulk erosion the remnant is a
 * 2px "double staircase" whose lane pixels satisfy every deletion condition
 * (B=2, A=1, all four products 0), so the line erases itself pass by pass:
 * the battery's X fixture collapses to a central stub (ink-IoU 0.0504, the
 * ~140px arms gone) and 2px diagonals collapse to ~5% coverage. The defect
 * is NOT visible to stroke-count pins; it needs a geometry/topology check.
 *
 * THE SAFEGUARD: after skeletonize(), every 8-connected mask component that
 * is STROKE-LIKE (fill ratio ink/bboxArea ≤ 0.5 — filled areas are excluded)
 * and whose skeleton support (fraction of ink within Chebyshev 2 of a
 * skeleton pixel) is below the floor is RE-THINNED with Guo-Hall (1989)
 * thinning — a published two-subiteration parallel algorithm in the same
 * class as Zhang-Suen (CACM 32(3), 359-373) whose conditions do not eat the
 * diagonal staircase phase. Measured (Phase 3/4 receipts): the X recovers to
 * 182px / 1 junction cluster / 4 endpoints, thin diagonals to full extent
 * with support 1.0; healthy fixtures (T, circle, diagram, multi-object,
 * handwriting) are byte-identical (the safeguard re-thins nothing). The
 * thresholds' calibration table lives in the M1-C report; the floor's
 * measured margin separates collapsed components (support 0.013-0.082) from
 * every healthy fixture (0.626-1.0).
 *
 * VALIDATION: the Guo-Hall implementation here was arbitrated 256/256
 * byte-identical against OpenCV ximgproc THINNING_GUOHALL on the exhaustive
 * 3x3 neighbourhood decision table and byte-identical on the X mask (the
 * same discipline that verified the canonical Zhang-Suen reading against
 * THINNING_ZHANGSUEN). No new dependency.
 *
 * INTEGRATION: trace.ts's pipeline calls safeguardSkeleton() between its
 * skeletonize() stage and followCenterlines() (the guarded call + the
 * receipt's safeguardRethinned field); the wiring ships as the byte-frozen
 * patch docs/baselines/m1c-trace-safeguard.patch against trace.ts blob
 * ee5bd5d8 (the contents-API transport caps file pushes at ~25KB, so the
 * 47.6KB trace.ts cannot ride a push — the recorded R5 precedent).
 *
 * PURE module law: no fs, no DB, no network, no imports.
 */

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
export function guoHallThinning(mask: Uint8Array, w: number, h: number): Uint8Array {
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
export function safeguardSkeleton(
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
