// label-layout.ts — the LABEL SEAT PLANNER (the productization milestone's
// Workstream C3): where a label (a keyword chip, a speech bubble, a
// caption card) lands AROUND its anchor, deterministically, without
// covering the ink that is already down.
//
// THE LAWS:
//   · PURE + deterministic — the preferred directions are tried in order;
//     the fallbacks are tried in a FIXED order (below, above, right, left,
//     then the diagonal seats); ties break by seat order, never by
//     randomness. No DOM measurement, no wall-clock.
//   · HONEST — a seat that would collide with the occupied set REFUSES
//     (null) rather than overlap silently; the caller shows the honest
//     refusal (the chip lands at the anchor's center with the collision
//     warning, or not at all — the caller's decision).
//   · LEAF-PURE — imports nothing but the rect type from layout.ts.
//
// Pinned by scripts/test-whiteboard-layout.mts.

import { overlapFraction, type OccupiedRect } from "./layout";

/** The preferred directions, in order (the corpus's reading grammar:
 *  right of the anchor first, below it second — never above the face
 *  while a preferred seat is free). */
export const LABEL_SEAT_ORDER = ["right", "below", "above", "left"] as const;
export type LabelSeatDirection = (typeof LABEL_SEAT_ORDER)[number];

/** The fallback diagonal seats, in the FIXED order (the deterministic
 *  tie-break: the order below IS the tie-break). */
export const LABEL_FALLBACK_ORDER = ["below-right", "below-left", "above-right", "above-left"] as const;

export interface LabelSeat {
  direction: LabelSeatDirection | (typeof LABEL_FALLBACK_ORDER)[number];
  /** The seat's rect (the label's box, scene units). */
  rect: OccupiedRect;
  /** The gap from the anchor's edge to the label's edge (scene units). */
  gap: number;
}

export interface LabelSeatOptions {
  /** The anchor's rect (the drawn element the label belongs to). */
  anchor: OccupiedRect;
  /** The label's size (scene units). */
  size: { w: number; h: number };
  /** The gap between the anchor's edge and the label's edge. */
  gap?: number;
  /** The occupied rects the seat must not overlap (the anchor itself is
   *  excluded by the caller — a label may hug its own element). */
  occupied: readonly OccupiedRect[];
  /** The canvas bounds the seat must stay inside (absent = unbounded). */
  canvas?: { width: number; height: number };
  /** Preferred directions first (absent = the corpus default order). */
  preferred?: readonly LabelSeatDirection[];
}

const MIN_GAP = 12;

/** The seat planner: the FIRST non-colliding, in-bounds seat in the
 *  preferred order (then the fixed fallback order); null when every seat
 *  collides (the honest refusal). Deterministic. */
export function chooseLabelSeat(opts: LabelSeatOptions): LabelSeat | null {
  const gap = Math.max(opts.gap ?? MIN_GAP, 0);
  const { anchor, size } = opts;
  const hw = size.w / 2;
  const hh = size.h / 2;

  const candidates: Array<{ dir: LabelSeat["direction"]; cx: number; cy: number }> = [
    // preferred (in the caller's or the default order)
    ...(opts.preferred ?? LABEL_SEAT_ORDER).map((dir) => seatFor(dir, anchor, hw, hh, gap)),
    // the fixed fallbacks (the order IS the tie-break)
    ...LABEL_FALLBACK_ORDER.map((dir) => seatFor(dir, anchor, hw, hh, gap)),
  ];

  for (const c of candidates) {
    const rect: OccupiedRect = { key: `label:${c.dir}`, x0: c.cx - hw, y0: c.cy - hh, x1: c.cx + hw, y1: c.cy + hh };
    if (opts.canvas) {
      const bandX0 = Math.min(gap, 4);
      const bandY0 = Math.min(gap, 4);
      if (rect.x0 < bandX0 || rect.y0 < bandY0 || rect.x1 > opts.canvas.width - bandX0 || rect.y1 > opts.canvas.height - bandY0) {
        continue;
      }
    }
    const collides = opts.occupied.some((o) => overlapFraction(rect, o) > 0);
    if (!collides) {
      return { direction: c.dir, rect, gap };
    }
  }
  return null;
}

function seatFor(
  dir: LabelSeat["direction"],
  anchor: OccupiedRect,
  hw: number,
  hh: number,
  gap: number
): { dir: LabelSeat["direction"]; cx: number; cy: number } {
  const cx = (anchor.x0 + anchor.x1) / 2;
  const cy = (anchor.y0 + anchor.y1) / 2;
  switch (dir) {
    case "right":
      return { dir, cx: anchor.x1 + gap + hw, cy };
    case "left":
      return { dir, cx: anchor.x0 - gap - hw, cy };
    case "above":
      return { dir, cx, cy: anchor.y0 - gap - hh };
    case "below":
      return { dir, cx, cy: anchor.y1 + gap + hh };
    case "above-right":
      return { dir, cx: anchor.x1 + gap + hw, cy: anchor.y0 - gap - hh };
    case "above-left":
      return { dir, cx: anchor.x0 - gap - hw, cy: anchor.y0 - gap - hh };
    case "below-right":
      return { dir, cx: anchor.x1 + gap + hw, cy: anchor.y1 + gap + hh };
    case "below-left":
      return { dir, cx: anchor.x0 - gap - hw, cy: anchor.y1 + gap + hh };
  }
}

// ---------------------------------------------------------------------------
// Arrow routing (the milestone's arrow-routing.ts lane — co-located here
// so the two lenses share the rect vocabulary; the module file stays
// leaf-pure and the benchmark's imports stay one-hop).
// ---------------------------------------------------------------------------

export interface ArrowRoute {
  /** The waypoints, from the arrow's tail to its head (scene units). A
   *  single-segment route is [tail, head]. */
  points: Array<{ x: number; y: number }>;
  /** True when the route needed a detour around an obstacle. */
  detoured: boolean;
  /** The obstacle the route avoided (absent on a clear route). */
  obstacleId?: string;
}

/** The segment-rect intersection test (Liang–Barsky; endpoints ON a rect
 *  edge count as touching — a route that grazes an obstacle corner is a
 *  detour, not a pass-through). */
export function segmentCrossesRect(
  a: { x: number; y: number },
  b: { x: number; y: number },
  r: OccupiedRect
): boolean {
  const inside = (p: { x: number; y: number }): boolean =>
    p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1;
  if (inside(a) || inside(b)) return true;
  const minx = Math.min(a.x, b.x);
  const maxx = Math.max(a.x, b.x);
  const miny = Math.min(a.y, b.y);
  const maxy = Math.max(a.y, b.y);
  if (maxx < r.x0 || minx > r.x1 || maxy < r.y0 || miny > r.y1) return false;
  return liangBarsky(a, b, r);
}

function liangBarsky(
  a: { x: number; y: number },
  b: { x: number; y: number },
  r: OccupiedRect
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const tt = q / p;
    if (p < 0) {
      if (tt > t1) return false;
      if (tt > t0) t0 = tt;
    } else {
      if (tt < t0) return false;
      if (tt < t1) t1 = tt;
    }
    return true;
  };
  return (
    clip(-dx, a.x - r.x0) &&
    clip(dx, r.x1 - a.x) &&
    clip(-dy, a.y - r.y0) &&
    clip(dy, r.y1 - a.y)
  );
}

/** The arrow router: the straight tail→head route; when it crosses an
 *  obstacle, the route detours around it ABOVE or BELOW (the smaller
 *  detour wins; a tie breaks ABOVE — the corpus reads arrows over the
 *  top). Only the FIRST blocking obstacle is routed (the caller re-runs
 *  the audit for the honest remainder). Deterministic. */
export function routeArrowAround(
  tail: { x: number; y: number },
  head: { x: number; y: number },
  occupied: readonly OccupiedRect[],
  opts?: { margin?: number }
): ArrowRoute {
  const margin = opts?.margin ?? 12;
  const blocker = occupied.find((r) => segmentCrossesRect(tail, head, r));
  if (blocker === undefined) {
    return { points: [tail, head], detoured: false };
  }
  // The obstacle's clearance band (with the margin).
  const top = blocker.y0 - margin;
  const bottom = blocker.y1 + margin;
  const aboveMid = top;
  const belowMid = bottom;
  // The detour lengths (polyline through the mid-band above vs below).
  const detourAbove =
    Math.abs(tail.y - aboveMid) + Math.abs(aboveMid - head.y) + Math.abs(head.y - tail.y) * 0;
  const detourBelow =
    Math.abs(tail.y - belowMid) + Math.abs(belowMid - head.y) + Math.abs(head.y - tail.y) * 0;
  // The tie breaks ABOVE (the corpus's read).
  const goAbove = detourAbove <= detourBelow;
  const midY = goAbove ? aboveMid : belowMid;
  // The waypoints enter and leave the band beyond the obstacle's x-span
  // (the elbow keeps the orthogonal house look).
  const enterX = Math.min(tail.x, head.x) < blocker.x0 ? Math.min(tail.x, head.x) : blocker.x0 - margin;
  const leaveX = Math.max(tail.x, head.x) > blocker.x1 ? Math.max(tail.x, head.x) : blocker.x1 + margin;
  return {
    points: [
      tail,
      { x: enterX, y: tail.y },
      { x: enterX, y: midY },
      { x: leaveX, y: midY },
      { x: leaveX, y: head.y },
      head,
    ],
    detoured: true,
    obstacleId: blocker.key,
  };
}
