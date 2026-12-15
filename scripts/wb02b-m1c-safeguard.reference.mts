/**
 * M1-C SKELETON SAFEGUARD — REFERENCE COPY FOR THE WB-02B PERFORMANCE BENCH.
 *
 * PROVENANCE: verbatim copy of
 *   fix/m1c-skeleton-safeguard-2026-12-14 @ 822b5a84:
 *   src/lib/ibismuh/whiteboard/skeleton-safeguard.ts
 * (PR #106 — merged into the M1 feature branch, branch-only relative to
 * main; see PR #109 comparison.md §1). The WB-02B spec §17 requires the
 * M1-C safeguard measured under EQUIVALENT conditions before any
 * performance comparison — this vendored reference copy serves that
 * measurement ONLY:
 *   - NOT a production module (never imported from src/);
 *   - NOT a second skeletonization policy (WB-02B builds exclusively on
 *     canonical-thinning.ts; spec §3 forbids two production policies);
 *   - NOT registered in package.json (rides no battery — the benchmark
 *     imports it directly).
 * The file content below the header is byte-identical to the branch
 * original (verified by git show at bench execution time).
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
