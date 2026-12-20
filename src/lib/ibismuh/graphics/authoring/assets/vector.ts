// GFX-SPRINT-05 — the asset layer's vector helpers.
//
// The tiny authoring DSL every asset family builds with: typed path
// command constructors (the doc grammar's exact M/L/Q/C/Z set), cubic
// circle approximation, groups, and color-reference shorthands. All pure;
// all outputs ride the typed VectorNode tree from contracts.ts.
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { AttachmentPoint, PathCommand, VectorNode } from "../contracts";
import type { Vec2 } from "../geometry";

/** The circle-to-cubic κ constant (the standard 0.5522847498·r). */
const K = 0.5522847498307936;

/** A full circle as 4 cubic segments (starts at 12 o'clock, clockwise). */
export function circle(cx: number, cy: number, r: number): PathCommand[] {
  const k = r * K;
  return [
    { cmd: "M", coords: [cx, cy - r] },
    { cmd: "C", coords: [cx + k, cy - r, cx + r, cy - k, cx + r, cy] },
    { cmd: "C", coords: [cx + r, cy + k, cx + k, cy + r, cx, cy + r] },
    { cmd: "C", coords: [cx - k, cy + r, cx - r, cy + k, cx - r, cy] },
    { cmd: "C", coords: [cx - r, cy - k, cx - k, cy - r, cx, cy - r] },
    { cmd: "Z", coords: [] },
  ];
}

/** An axis-aligned rounded-rectangle (quadratic corner radii). */
export function roundRect(x: number, y: number, w: number, h: number, r: number): PathCommand[] {
  const rr = Math.min(r, w / 2, h / 2);
  return [
    { cmd: "M", coords: [x + rr, y] },
    { cmd: "L", coords: [x + w - rr, y] },
    { cmd: "Q", coords: [x + w, y, x + w, y + rr] },
    { cmd: "L", coords: [x + w, y + h - rr] },
    { cmd: "Q", coords: [x + w, y + h, x + w - rr, y + h] },
    { cmd: "L", coords: [x + rr, y + h] },
    { cmd: "Q", coords: [x, y + h, x, y + h - rr] },
    { cmd: "L", coords: [x, y + rr] },
    { cmd: "Q", coords: [x, y, x + rr, y] },
    { cmd: "Z", coords: [] },
  ];
}

/** An ellipse via two cubic halves (cx, cy, radiusX, radiusY). */
export function ellipse(cx: number, cy: number, rx: number, ry: number): PathCommand[] {
  const kx = rx * K;
  const ky = ry * K;
  return [
    { cmd: "M", coords: [cx - rx, cy] },
    { cmd: "C", coords: [cx - rx, cy - ky, cx - kx, cy - ry, cx, cy - ry] },
    { cmd: "C", coords: [cx + kx, cy - ry, cx + rx, cy - ky, cx + rx, cy] },
    { cmd: "C", coords: [cx + rx, cy + ky, cx + kx, cy + ry, cx, cy + ry] },
    { cmd: "C", coords: [cx - kx, cy + ry, cx - rx, cy + ky, cx - rx, cy] },
    { cmd: "Z", coords: [] },
  ];
}

/** A smooth rolling ridge across [x0, x1]: piecewise quadratics THROUGH the
 *  peak points with sagging control points between them (the hills' and
 *  terrain's spine), closed down to a deep baseline (bands overpaint each
 *  other, so the closure depth just needs to clear the frame bottom). */
export function ridge(x0: number, x1: number, baseY: number, peaks: readonly Vec2[]): PathCommand[] {
  const cmds: PathCommand[] = [{ cmd: "M", coords: [x0, baseY] }];
  let cursor: Vec2 = [x0, baseY];
  for (const p of peaks) {
    const mx = (cursor[0] + p[0]) / 2;
    const my = Math.max(cursor[1], p[1]) + Math.abs(p[1] - cursor[1]) * 0.35 + 6;
    cmds.push({ cmd: "Q", coords: [mx, my, p[0], p[1]] });
    cursor = p;
  }
  const lastX = cursor[0];
  if (lastX < x1) {
    const mx = (lastX + x1) / 2;
    cmds.push({ cmd: "Q", coords: [mx, baseY + Math.abs(baseY - cursor[1]) * 0.35 + 6, x1, baseY] });
  }
  cmds.push({ cmd: "L", coords: [x1, baseY + 400] });
  cmds.push({ cmd: "L", coords: [x0, baseY + 400] });
  cmds.push({ cmd: "Z", coords: [] });
  return cmds;
}

export function group(id: string, children: readonly VectorNode[], tags?: readonly string[]): VectorNode {
  return { kind: "group", id, ...(tags !== undefined ? { tags } : {}), children };
}

export function path(
  id: string,
  commands: readonly PathCommand[],
  opts: { fill?: string; stroke?: string; strokeWidth?: number; opacity?: number; tags?: readonly string[] } = {},
): VectorNode {
  return {
    kind: "path",
    id,
    commands,
    ...(opts.fill !== undefined ? { fill: opts.fill } : {}),
    ...(opts.stroke !== undefined ? { stroke: opts.stroke } : {}),
    ...(opts.strokeWidth !== undefined ? { strokeWidth: opts.strokeWidth } : {}),
    ...(opts.opacity !== undefined ? { opacity: opts.opacity } : {}),
    ...(opts.tags !== undefined ? { tags: opts.tags } : {}),
  };
}

export function anchor(id: string, position: Vec2, direction?: Vec2): AttachmentPoint {
  return { id, position, ...(direction !== undefined ? { direction } : {}) };
}

/** Multi-bump silhouette across [x0, x1] — the clouds' and canopies' body:
 *  each bump is a cubic arc of the given radius over its chord. */
export function bumpLine(
  x0: number,
  y0: number,
  bumps: readonly { w: number; h: number }[],
  closeY: number,
): PathCommand[] {
  const cmds: PathCommand[] = [{ cmd: "M", coords: [x0, y0] }];
  let x = x0;
  for (const b of bumps) {
    const x2 = x + b.w;
    // cubic approximating a raised arc over the chord
    cmds.push({ cmd: "C", coords: [x + b.w * 0.18, y0 - b.h * 1.2, x2 - b.w * 0.18, y0 - b.h * 1.2, x2, y0] });
    x = x2;
  }
  cmds.push({ cmd: "L", coords: [x, closeY] });
  cmds.push({ cmd: "L", coords: [x0, closeY] });
  cmds.push({ cmd: "Z", coords: [] });
  return cmds;
}

/** A closed polygon from points. */
export function polygon(points: readonly Vec2[]): PathCommand[] {
  const cmds: PathCommand[] = [{ cmd: "M", coords: [points[0][0], points[0][1]] }];
  for (let i = 1; i < points.length; i++) {
    cmds.push({ cmd: "L", coords: [points[i][0], points[i][1]] });
  }
  cmds.push({ cmd: "Z", coords: [] });
  return cmds;
}
