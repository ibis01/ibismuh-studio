// GFX-SPRINT-02 — the reusable motion + composition vocabulary (GFX-02.md
// §B "solve composition across frames" and §C "build a reusable motion
// vocabulary"), as ONE pure authoring-side module.
//
// DESIGN LAW (the brief's own words, made structural):
//   - Motion Canvas' curve law: ONE cumulative-distance table per route;
//     the connector draws and the marker moves from THE SAME table.
//   - Remotion's interpolation law: frameAt stays the single clock; the
//     compiler emits CLAMPED, monotone keys onto the EXISTING dx/dy tween
//     channels (S129) — no new schema surface, no second evaluator.
//   - Lottie's TrimModifier law: sequential stroke reveal = per-path local
//     progress clamp((p × totalLength − priorLength) / strokeLength, 0, 1).
//     Expressed as AUTHORED semantic windows (the brief: "use authored
//     semantic groups when sequence matters") so simultaneous behavior
//     stays the untouched default.
//   - §B callout law: targets resolve by ELEMENT ID + named anchor with the
//     legacy absolute-coordinate fallback; candidate sides above/below/
//     left/right rank by collision area, leader crossings, distance — the
//     chosen side is STABLE (deterministic tie-break).
//   - §B collision law: broad rectangular intersection on transformed
//     boxes; containment (a window inside its house) is the permitted
//     relationship; findings are note-class (editorial reviews, the
//     engine never silently shrinks text).
//
// PURE — no fs, no DOM, no clock, no randomness. Same inputs → byte-
// identical outputs (the S64 law generalizes). Imports the grammar
// (types.ts), the compose defaults + placed state (compose.ts) and the
// metric seam (layout.ts) — never the reverse. Nothing in the engine core
// imports this file: it is the AUTHOR'S vocabulary (builders, battery,
// benchmarks), consumed at doc-construction time.
import type {
  ElementTween, GraphicsDoc, GraphicsElement, GraphicsScene,
} from "./types";
import { GRAPHICS_COMPOSE_DEFAULTS } from "./compose";
import { measureTextWidth, textMetricsInstalled } from "./layout";

// ---------------------------------------------------------------------------
// §C — the route table (Motion Canvas' ONE cumulative-distance law)
// ---------------------------------------------------------------------------

export interface RoutePoint { x: number; y: number }

/** The cumulative arc-length table of a polyline route: entry i is the
 *  distance from the FIRST vertex to vertex i. Zero-length spans
 *  contribute zero (the brief: "skip zero-length spans"). Pure. */
export function cumulativeLengths(points: readonly RoutePoint[]): number[] {
  const table: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    if (prev === undefined || curr === undefined) continue;
    table.push(table[table.length - 1] + Math.hypot(curr.x - prev.x, curr.y - prev.y));
  }
  return table;
}

/** The point at distance d along the route (binary search over the ONE
 *  table; the local segment interpolates). Clamped to [0, total] — the
 *  Remotion edge law (explicit extrapolation handling). Uneven segment
 *  lengths and corners fall out of the table; reverse seeks are safe
 *  because the mapping is a pure function of d. */
export function pointAtDistance(
  points: readonly RoutePoint[],
  table: readonly number[],
  d: number,
): RoutePoint {
  const total = table[table.length - 1] ?? 0;
  const t = d < 0 ? 0 : d > total ? total : d;
  // Binary search: the LAST segment whose start ≤ t.
  let lo = 0;
  let hi = table.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((table[mid] ?? 0) <= t) lo = mid + 1;
    else hi = mid;
  }
  const i = Math.max(1, lo);
  const a = points[i - 1];
  const b = points[i];
  if (a === undefined || b === undefined) return points[0] ?? { x: 0, y: 0 };
  const start = table[i - 1] ?? 0;
  const end = table[i] ?? 0;
  const span = end - start;
  if (span <= 0) return { ...b }; // zero-length span — skip, never divide
  const u = (t - start) / span;
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u };
}

export interface PathFollowOptions {
  /** The route (scene units). ≥ 2 points; the validator refuses degenerate
   *  shapes, the compiler clamps to the route ends. */
  points: readonly RoutePoint[];
  delayMs: number;
  durationMs: number;
  /** Per-key ease — "linear" is the explanatory-flow default (the brief:
   *  hold constant velocity for flow; ease cameras and settling objects).
   *  The SAME ease rides the dx and dy keys, so both axes break at the
   *  SAME times and the tip stays ON the route. */
  ease?: string;
  /** Even-sample fallback for routes with MORE vertices than the tween
   *  key wall (tweenKeysPerChannelMax 16). Vertex-exact keys are the
   *  default — the tip passes through every corner exactly. */
  maxKeys?: number;
}

/** §C — compile a directional route onto the EXISTING dx/dy tween
 *  channels: for progress p, clamp, multiply by the total length,
 *  binary-search the ONE cumulative table, interpolate the local segment.
 *  Keys sit at the ROUTE VERTICES (each key's time = its distance share of
 *  the window — the brief's own p×totalLength mapping), so within a
 *  segment the eased lerp reproduces the segment exactly and the tip lies
 *  ON the route at every t (uneven segments fall out of the key times;
 *  corners are keyframes; reverse seeks re-evaluate the same pure keys).
 *  Routes with more vertices than the tween key wall sample evenly
 *  instead (the chord then cuts dense vertex clusters — honest fallback).
 *  The element rides the route from its PLACED anchor — authors place the
 *  element at points[0] (the keys are deltas from there). */
export function compilePathFollow(opts: PathFollowOptions): ElementTween {
  const table = cumulativeLengths(opts.points);
  const total = table[table.length - 1] ?? 0;
  const ease = opts.ease ?? "linear";
  const maxKeys = Math.max(2, Math.min(16, Math.round(opts.maxKeys ?? 16)));
  // The key distances: every vertex when the vertices fit the wall, else
  // maxKeys evenly spaced shares of the total (first and last exact).
  let dists: number[];
  if (table.length <= maxKeys) {
    dists = [...table];
  } else {
    dists = [];
    for (let i = 0; i < maxKeys; i++) dists.push((total * i) / (maxKeys - 1));
  }
  const x0 = opts.points[0]?.x ?? 0;
  const y0 = opts.points[0]?.y ?? 0;
  const dxKeys: ElementTween["channels"][number]["keys"] = [];
  const dyKeys: ElementTween["channels"][number]["keys"] = [];
  let lastT = -1;
  dists.forEach((d, i) => {
    const p = pointAtDistance(opts.points, table, d);
    // Integer-ms keys at the distance share of the window, STRICTLY
    // ascending (the validator's key law); the final key lands exactly on
    // delayMs + durationMs (the route end holds — last-frame law).
    const isLast = i === dists.length - 1;
    let t = isLast ? opts.durationMs : Math.round((d / (total || 1)) * opts.durationMs);
    if (t <= lastT) t = lastT + 1;
    lastT = t;
    const easeName = ease as ElementTween["channels"][number]["keys"][number]["ease"];
    dxKeys.push({ tMs: t, value: p.x - x0, ease: easeName });
    dyKeys.push({ tMs: t, value: p.y - y0, ease: easeName });
  });
  return { delayMs: opts.delayMs, durationMs: opts.durationMs, channels: [
    { channel: "dx", keys: dxKeys },
    { channel: "dy", keys: dyKeys },
  ] };
}

// ---------------------------------------------------------------------------
// §C — the sequential stroke reveal (Lottie TrimModifier law, authored)
// ---------------------------------------------------------------------------

export interface DrawWindow { delayMs: number; durationMs: number }

/** Per-path draw windows for a multi-path artwork: path i owns exactly the
 *  slice of the global window its length share covers — the TrimModifier
 *  mapping clamp((p × totalLength − priorLength) / strokeLength, 0, 1),
 *  expressed as authored enter windows so frameAt's existing clamped
 *  enter evaluation produces it. Paths inherit the global ease's shape by
 *  construction (each window is the same linear share of the same span). */
export function sequentialDrawWindows(
  pathLengths: readonly number[],
  delayMs: number,
  durationMs: number,
): DrawWindow[] {
  const total = pathLengths.reduce((s, l) => s + Math.max(0, l), 0);
  let prior = 0;
  const windows: DrawWindow[] = [];
  for (const len of pathLengths) {
    const safe = Math.max(0, len);
    const startD = total > 0 ? prior / total : 0;
    const endD = total > 0 ? (prior + safe) / total : 1;
    const startT = Math.round(delayMs + startD * durationMs);
    const endT = Math.max(startT + 1, Math.round(delayMs + endD * durationMs));
    windows.push({ delayMs: startT, durationMs: endT - startT });
    prior += safe;
  }
  return windows;
}

export interface SequentialIconSpec {
  id: string;
  /** Per-path 24-unit path-data strings (the library's design box). */
  paths: readonly string[];
  /** Each path's true arc length IN THE SAME UNITS the windows map (the
   *  caller measures via the same table — buildSequentialIcon recomputes
   *  24-box lengths itself, so pass the RAW path strings only). */
  at: GraphicsElement["at"];
  sizePx: number;
  color?: string;
  strokeWidth?: number;
  delayMs: number;
  durationMs: number;
  ease?: "ease-out" | "linear";
}

/** Build the elements of ONE sequential-draw artwork: a group that claims
 *  per-path child icons whose draw windows are the TrimModifier shares.
 *  Returns [group, ...children] in doc order — the builder spreads them
 *  into the scene's elements array (children must EXIST in the scene; the
 *  group claims them by id). The engine sees ordinary single-path icons
 *  with staggered draw windows; simultaneous multi-path behavior (the v1
 *  default) is untouched for every existing document. Children sit at the
 *  group origin — one placement, one opacity, one edit surface. */
export function buildSequentialIcon(spec: SequentialIconSpec): GraphicsElement[] {
  const children: GraphicsElement[] = [];
  // Lengths in the 24-box (the normalization scale is common to all paths,
  // so the share mapping is scale-invariant — windows are identical at
  // every sizePx). TOTAL length = the table's last entry.
  const lengths = spec.paths.map((d) => {
    const table = cumulativeLengths(pathPolyline24(d));
    return table[table.length - 1] ?? 0;
  });
  const windows = sequentialDrawWindows(lengths, spec.delayMs, spec.durationMs);
  spec.paths.forEach((d, i) => {
    const w = windows[i] ?? { delayMs: spec.delayMs, durationMs: spec.durationMs };
    children.push({
      id: `${spec.id}-stroke-${i + 1}`,
      kind: "icon",
      at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
      icon: {
        paths: [d],
        ...(spec.color !== undefined ? { color: spec.color } : {}),
        ...(spec.strokeWidth !== undefined ? { strokeWidth: spec.strokeWidth } : {}),
        sizePx: spec.sizePx,
      },
      enter: { kind: "draw", durationMs: w.durationMs, delayMs: w.delayMs, ease: spec.ease ?? "ease-out" },
    });
  });
  const group: GraphicsElement = {
    id: spec.id,
    kind: "group",
    at: spec.at,
    group: { children: children.map((c) => c.id) },
    // The required enter: an INSTANT fade (1 ms — the validator's > 0 law)
    // so the group never dims its children's choreography; the sequence
    // lives entirely in the per-path draw windows.
    enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" },
  };
  return [group, ...children];
}

/** Coarse a 24-box path-data string to a polyline for length estimation
 *  (M/L commands sampled at their points; curves approximate by control
 *  chords — the estimate ONLY drives window shares, the RENDERED length
 *  stays the composer's data-len truth). Pure, tiny, no path parser. */
function pathPolyline24(d: string): RoutePoint[] {
  const pts: RoutePoint[] = [];
  const re = /([ML])\s*(-?\d+(?:\.\d+)?)[\s,]+(-?\d+(?:\.\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d)) !== null) {
    pts.push({ x: Number(m[2]), y: Number(m[3]) });
  }
  return pts.length >= 2 ? pts : [{ x: 0, y: 0 }, { x: 1, y: 0 }];
}

// ---------------------------------------------------------------------------
// §B — placed boxes, callout target resolution, placement ranking
// ---------------------------------------------------------------------------

export interface Box { x: number; y: number; w: number; h: number }

/** The placed-state box of one element (local, before the element's own
 *  rotation — the composer bakes wipes in the same space). Text boxes use
 *  MEASURED glyph bounds when the metric seam is installed, the char-
 *  estimate fallback otherwise (layout.ts' ONE seam). The icon's box is
 *  its [0, sizePx] TOP-LEFT design box (the recorded normalization law —
 *  callers anchor icons by that truth, never by a centered guess). */
export function placedElementBox(scene: GraphicsScene, el: GraphicsElement): Box {
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  const at = el.at;
  if (el.kind === "headline" || el.kind === "subhead" || el.kind === "bullet") {
    const p = el.text;
    const sizePx = p?.sizePx ?? D.sizePx;
    const lines = (p?.text ?? "").split("\n");
    const widest = lines.reduce((s, l) => Math.max(s, textMetricsInstalled()
      ? measureTextWidth(l, sizePx, p?.weight ?? D.weight)
      : l.length * sizePx * D.bubbleCharW), 0);
    const h = lines.length * sizePx * D.textLineHeight;
    const align = p?.align ?? "center";
    const x = align === "left" ? at.x : align === "right" ? at.x - widest : at.x - widest / 2;
    return { x, y: at.y - h / 2, w: widest, h };
  }
  if (el.kind === "counter") {
    const sizePx = el.counter?.sizePx ?? D.sizePx;
    const str = String(el.counter?.to ?? "") + (el.counter?.unit ?? "");
    const w = textMetricsInstalled() ? measureTextWidth(str, sizePx, D.weight) : str.length * sizePx * D.bubbleCharW;
    return { x: at.x - w / 2, y: at.y - sizePx / 2, w, h: sizePx };
  }
  if (el.kind === "icon") {
    const size = el.icon?.sizePx ?? 48;
    return { x: at.x, y: at.y, w: size, h: size }; // top-left design box (recorded law)
  }
  if (el.kind === "shape") {
    const p = el.shape;
    if (p?.kind === "rect") { const w = p.w ?? D.shapeW, h = p.h ?? D.shapeH; return { x: at.x - w / 2, y: at.y - h / 2, w, h }; }
    if (p?.kind === "circle") { const r = p.r ?? D.shapeR; return { x: at.x - r, y: at.y - r, w: 2 * r, h: 2 * r }; }
    if (p?.kind === "line") { const w = p.w ?? D.lineW, h = p.h ?? 0; return { x: at.x - w / 2, y: at.y - h / 2, w, h: Math.max(h, 8) }; }
    if (p?.kind === "polyline") {
      // Pure extrema + the stroke pad — the SAME geometry the corrected
      // wipeClip (c2acaca) bakes. The v1 "include the origin" fallback is a
      // bug here: it blows the box up to cover the whole top-left quadrant
      // whenever every vertex is positive, flagging phantom collisions.
      const pts = p.points ?? [];
      if (pts.length < 2) return { x: at.x, y: at.y, w: 0, h: 0 };
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      const pad = (p.strokeWidth ?? D.shapeStrokeWidth) * (pts.length > 2 ? 2 : 0.5);
      const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
      return { x: at.x + minX, y: at.y + minY, w: Math.max(...xs) + pad - minX, h: Math.max(...ys) + pad - minY };
    }
    if (p?.kind === "path") {
      // GFX-04 §2 — the control hull: every command coordinate (control
      // points included — curve ⊆ control hull, the conservative broad
      // phase) plus the stroke pad. Broad-phase only; the rendered-mask
      // checks are the narrow phase.
      const cmds = p.commands ?? [];
      if (cmds.length === 0) return { x: at.x, y: at.y, w: 0, h: 0 };
      const xs: number[] = [], ys: number[] = [];
      for (const c of cmds) {
        for (let i = 0; i + 1 < c.coords.length; i += 2) {
          xs.push(c.coords[i]);
          ys.push(c.coords[i + 1]);
        }
      }
      if (xs.length === 0) return { x: at.x, y: at.y, w: 0, h: 0 };
      const pad = (p.strokeWidth ?? D.shapeStrokeWidth) * 0.5;
      const minX = Math.min(...xs) - pad, minY = Math.min(...ys) - pad;
      return { x: at.x + minX, y: at.y + minY, w: Math.max(...xs) + pad - minX, h: Math.max(...ys) + pad - minY };
    }
  }
  if (el.kind === "callout") {
    const lines = (el.callout?.text ?? "").split("\n");
    const w = Math.max(Math.max(...lines.map((l) => l.length), 1) * D.calloutSizePx * D.bubbleCharW + D.bubblePadPx * 2, D.bubbleMinW);
    const h = lines.length * D.calloutSizePx * D.bubbleLineHeight + D.bubblePadPx * 2;
    return { x: at.x - w / 2, y: at.y - h / 2, w, h };
  }
  if (el.kind === "barChart" || el.kind === "bar") {
    const w = 1920 * D.chartBoxFraction, h = 1080 * D.chartBoxFraction; // ½ surface centered on at (doc-size law)
    return { x: at.x - w / 2, y: at.y - h / 2, w, h };
  }
  if (el.kind === "group") {
    const kids = (el.group?.children ?? [])
      .map((cid) => scene.elements.find((c) => c.id === cid))
      .filter((c): c is GraphicsElement => c !== undefined);
    if (kids.length === 0) return { x: at.x, y: at.y, w: 0, h: 0 };
    const boxes = kids.map((k) => {
      const b = placedElementBox(scene, k);
      return { x: b.x + at.x, y: b.y + at.y, w: b.w, h: b.h };
    });
    const minX = Math.min(...boxes.map((b) => b.x)), minY = Math.min(...boxes.map((b) => b.y));
    return {
      x: minX, y: minY,
      w: Math.max(...boxes.map((b) => b.x + b.w)) - minX,
      h: Math.max(...boxes.map((b) => b.y + b.h)) - minY,
    };
  }
  return { x: at.x, y: at.y, w: 0, h: 0 };
}

/** §B-QA — the ART-EXTREMA box of an icon: the drawn path's coordinate
 *  hull on the 24-unit design grid, scaled by sizePx/24 and the frame
 *  scale, offset by the top-left anchor. The placed design box
 *  ([0, sizePx] square) remains the ANCHORING truth (the recorded law —
 *  callers anchor icons by it); THIS box is the QA broad-phase truth.
 *  A sparse silhouette (a mountain triangle inside its square, the
 *  recovered rain defect) must not bless whatever sits in the square's
 *  empty region. Control points join the hull (curve ⊆ control hull),
 *  so the result is a conservative superset of the painted ink. Arc
 *  commands (A) contribute their endpoint only — radii/flags are not
 *  coordinates. Null when no path numbers parse; callers fall back to
 *  the design box. Pure, deterministic, allocation-light. */
export function iconArtBox(el: GraphicsElement): Box | null {
  const p = el.icon;
  if (p === undefined || p.paths === undefined || p.paths.length === 0) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let found = false;
  for (const d of p.paths) {
    for (const cmd of d.split(/(?=[A-Za-z])/)) {
      const letter = cmd[0];
      if (letter === undefined || !/[A-Za-z]/.test(letter)) continue;
      const nums = (cmd.slice(1).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      if (nums.length === 0) continue; // Z — no coordinates
      const pts: [number, number][] = [];
      if (letter === "A" || letter === "a") {
        // rx ry rot largeArc sweep x y — only the endpoint is geometry.
        if (nums.length >= 2) pts.push([nums[nums.length - 2], nums[nums.length - 1]]);
      } else {
        for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
      }
      for (const [x, y] of pts) {
        found = true;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (!found) return null;
  const size = p.sizePx ?? GRAPHICS_COMPOSE_DEFAULTS.sizePx;
  const k = (size / 24) * el.at.scale;
  return { x: el.at.x + minX * k, y: el.at.y + minY * k, w: (maxX - minX) * k, h: (maxY - minY) * k };
}

export type CalloutAnchor = "top" | "bottom" | "left" | "right" | "center";

/** §B — resolve a callout target by ELEMENT ID + named anchor (the placed
 *  box's edge point). The returned absolute coordinate is what authors
 *  bake into the legacy `pointsAt` field — the absolute-coordinate
 *  fallback IS the baked result, byte-stable for existing docs. */
export function resolveCalloutTarget(
  scene: GraphicsScene,
  targetId: string,
  anchor: CalloutAnchor = "bottom",
): { x: number; y: number } {
  const el = scene.elements.find((e) => e.id === targetId);
  if (el === undefined) throw new Error(`resolveCalloutTarget: no element "${targetId}" in scene ${scene.id}`);
  const b = placedElementBox(scene, el);
  switch (anchor) {
    case "top": return { x: b.x + b.w / 2, y: b.y };
    case "bottom": return { x: b.x + b.w / 2, y: b.y + b.h };
    case "left": return { x: b.x, y: b.y + b.h / 2 };
    case "right": return { x: b.x + b.w, y: b.y + b.h / 2 };
    case "center": return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }
}

export interface CalloutPlacement {
  side: "top" | "bottom" | "left" | "right";
  at: { x: number; y: number };
  pointsAt: { x: number; y: number };
  collisionArea: number;
  crossings: number;
  distance: number;
}

/** §B — candidate-side ranking for a callout around a target. Tries the
 *  four sides at a standoff; ranks by collision area with every OTHER
 *  element's placed box, then leader crossings, then distance; ties break
 *  in the fixed order bottom → top → right → left (reading gravity — the
 *  STABLE side law: same scene → same side, always). Pure. */
export function solveCalloutPlacement(
  scene: GraphicsScene,
  doc: GraphicsDoc,
  calloutId: string,
  targetId: string,
  standoff = 96,
): CalloutPlacement {
  const target = scene.elements.find((e) => e.id === targetId);
  if (target === undefined) throw new Error(`solveCalloutPlacement: no target "${targetId}"`);
  const self = scene.elements.find((e) => e.id === calloutId);
  const text = self?.callout?.text ?? "";
  const D = GRAPHICS_COMPOSE_DEFAULTS;
  const lines = text.split("\n");
  const bw = Math.max(Math.max(...lines.map((l) => l.length), 1) * D.calloutSizePx * D.bubbleCharW + D.bubblePadPx * 2, D.bubbleMinW);
  const bh = lines.length * D.calloutSizePx * D.bubbleLineHeight + D.bubblePadPx * 2;
  const tb = placedElementBox(scene, target);
  const others = scene.elements
    .filter((e) => e.id !== calloutId && e.id !== targetId && e.kind !== "group")
    .map((e) => placedElementBox(scene, e));
  const cands: CalloutPlacement[] = [];
  const sides: CalloutPlacement["side"][] = ["bottom", "top", "right", "left"];
  for (const side of sides) {
    let at: { x: number; y: number };
    let pointsAt: { x: number; y: number };
    if (side === "bottom") { pointsAt = { x: tb.x + tb.w / 2, y: tb.y + tb.h }; at = { x: pointsAt.x, y: pointsAt.y + standoff + bh / 2 }; }
    else if (side === "top") { pointsAt = { x: tb.x + tb.w / 2, y: tb.y }; at = { x: pointsAt.x, y: pointsAt.y - standoff - bh / 2 }; }
    else if (side === "right") { pointsAt = { x: tb.x + tb.w, y: tb.y + tb.h / 2 }; at = { x: pointsAt.x + standoff + bw / 2, y: pointsAt.y }; }
    else { pointsAt = { x: tb.x, y: tb.y + tb.h / 2 }; at = { x: pointsAt.x - standoff - bw / 2, y: pointsAt.y }; }
    const box: Box = { x: at.x - bw / 2, y: at.y - bh / 2, w: bw, h: bh };
    let collisionArea = 0;
    let crossings = 0;
    const distance = Math.hypot(at.x - pointsAt.x, at.y - pointsAt.y);
    for (const o of others) {
      collisionArea += overlapArea(box, o);
      crossings += segBoxCrossings(pointsAt, at, o);
    }
    // Off-board penalty (safe-area law at 5% margins): a candidate that
    // leaves the 5% safe rect collides with the frame itself.
    const mx = doc.width * 0.05, my = doc.height * 0.05;
    if (box.x < mx || box.y < my || box.x + box.w > doc.width - mx || box.y + box.h > doc.height - my) {
      collisionArea += (doc.width * doc.height) / 10;
    }
    // Quantize the ranking terms (0.01 px² / 0.01 px): mirrored candidates
    // build their offsets through different float paths (y+h/2 vs y−h/2),
    // and an unquantized distance makes the STABLE-SIDE tie-break lose to a
    // 1e-13 float hair — measured on a real fixture, fixed here.
    cands.push({
      side, at, pointsAt,
      collisionArea: Math.round(collisionArea * 100) / 100,
      crossings,
      distance: Math.round(distance * 100) / 100,
    });
  }
  cands.sort((a, b) =>
    a.collisionArea - b.collisionArea ||
    a.crossings - b.crossings ||
    a.distance - b.distance ||
    sides.indexOf(a.side) - sides.indexOf(b.side));
  return cands[0];
}

// ---------------------------------------------------------------------------
// §B — the collision detector (note-class; containment is permitted)
// ---------------------------------------------------------------------------

export interface CollisionFinding {
  sceneId: string;
  a: string;
  b: string;
  overlapArea: number;
  /** "partial" = a genuine collision; "containment" would never be listed. */
  kind: "partial";
}

/** Broad rectangular collision detection across a scene's PLACED boxes
 *  (motion extremes tested by the caller sampling frameAt positions — the
 *  placed state is the composition truth the applier lands on). Permitted
 *  relationship: CONTAINMENT (the intersection ≥ 95% of the smaller box —
 *  a window inside its house). Partial overlaps are note-class findings;
 *  the engine never moves or shrinks elements silently. Pure. */
export function detectCollisions(
  doc: GraphicsDoc,
  sceneId?: string,
): CollisionFinding[] {
  const out: CollisionFinding[] = [];
  for (const scene of doc.scenes) {
    if (sceneId !== undefined && scene.id !== sceneId) continue;
    const els = scene.elements.filter((e) => e.kind !== "group");
    const boxes = els.map((e) => ({ id: e.id, box: placedElementBox(scene, e) }));
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const A = boxes[i], B = boxes[j];
        if (A === undefined || B === undefined) continue;
        const ov = overlapArea(A.box, B.box);
        if (ov <= 0) continue;
        const minArea = Math.min(A.box.w * A.box.h, B.box.w * B.box.h);
        if (minArea > 0 && ov >= minArea * 0.95) continue; // containment — permitted
        out.push({ sceneId: scene.id, a: A.id, b: B.id, overlapArea: Math.round(ov), kind: "partial" });
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// shared geometry (module-private, pure)
// ---------------------------------------------------------------------------

function overlapArea(a: Box, b: Box): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** The number of times the segment p→q crosses INTO the box's open span
 *  (slab method, per axis; the leader-crossings ranking term). */
function segBoxCrossings(p: { x: number; y: number }, q: { x: number; y: number }, box: Box): number {
  let crossings = 0;
  const inside = (pt: { x: number; y: number }): boolean =>
    pt.x >= box.x && pt.x <= box.x + box.w && pt.y >= box.y && pt.y <= box.y + box.h;
  const a = inside(p), b = inside(q);
  if (a !== b) crossings++;
  // Vertical slab crossings along the segment.
  const dx = q.x - p.x, dy = q.y - p.y;
  for (const edge of [box.x, box.x + box.w]) {
    if (dx !== 0) {
      const t = (edge - p.x) / dx;
      if (t > 0 && t < 1) {
        const y = p.y + dy * t;
        if (y >= box.y && y <= box.y + box.h && !inside(p) && !inside(q)) crossings++;
      }
    }
  }
  return crossings;
}
