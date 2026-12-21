// GFX-SPRINT-03 — the SEMANTIC MOTION CHOREOGRAPHY system (WP-05).
//
// Motion must explain the subject (the sprint's own examples: sunlight
// TRAVELS to the cells, current FLOWS through connected cables, the letter
// RIDES the sorter, wheels ROTATE appropriately). This module is the
// reusable vocabulary that makes that the default authoring surface:
//
//   BeatTimeline        — named semantic events on the scene clock; related
//                         objects schedule THROUGH shared beats (the §8
//                         "shared semantic events" law) so a sunray "hit"
//                         and the panel's response cannot drift apart.
//   energyFlow          — a connector + travelling dots compiled from ONE
//                         cumulative route table (motion.ts's law): the
//                         flow visually IS the connection.
//   anticipation        — the pre-move that sells the main action.
//   settleOvershoot     — controlled overshoot on the scale channel.
//   staggeredEnters     — coordinated entrances (waves, reading order).
//   pulse / breathe     — meaning-preserving secondary motion (glow,
//                         charge indicators), bounded and slow.
//   zoomTo / panTo      — motivated camera moves about board anchors.
//   matchArrival        — cross-scene continuity arrivals (WP-06 seam).
//
// PURE — no fs, no DOM, no clock, no randomness. Authoring-side only:
// builders + battery + benchmarks; the engine core never imports this.
import type {
  ElementTween, GraphicsCameraKeyframe, GraphicsElement,
} from "./types";
import { compilePathFollow, cumulativeLengths, type RoutePoint } from "./motion";

// ---------------------------------------------------------------------------
// The Beat timeline — shared semantic events (the coordination law)
// ---------------------------------------------------------------------------

export class BeatTimeline {
  readonly sceneId: string;
  readonly sceneMs: number;
  private readonly beats = new Map<string, number>();

  constructor(sceneId: string, sceneMs: number) {
    this.sceneId = sceneId;
    this.sceneMs = sceneMs;
  }

  /** Declare a named beat at an absolute scene time. Re-declaring the same
   *  name at a DIFFERENT time throws (a beat is a shared contract — silent
   *  redefinition would desynchronize every consumer). */
  beat(name: string, atMs: number): this {
    if (atMs < 0 || atMs > this.sceneMs) {
      throw new Error(`beat "${name}" at ${atMs}ms outside the scene clock [0, ${this.sceneMs}] (${this.sceneId})`);
    }
    const prev = this.beats.get(name);
    if (prev !== undefined && prev !== atMs) {
      throw new Error(`beat "${name}" redeclared at ${atMs}ms (was ${prev}ms) — one contract per name (${this.sceneId})`);
    }
    this.beats.set(name, atMs);
    return this;
  }

  /** The beat's absolute ms. Unknown beats throw (typos must fail). */
  at(name: string): number {
    const t = this.beats.get(name);
    if (t === undefined) throw new Error(`beat "${name}" not declared in ${this.sceneId} (declared: ${[...this.beats.keys()].join(", ") || "none"})`);
    return t;
  }

  /** A beat plus a delta (the ergonomic form: `tl.after("sunlight-hit", 250)`). */
  after(name: string, deltaMs: number): number {
    return this.at(name) + deltaMs;
  }

  /** Declared beats in time order (deterministic; the QA sweep reads it). */
  ordered(): { name: string; atMs: number }[] {
    return [...this.beats.entries()]
      .map(([name, atMs]) => ({ name, atMs }))
      .sort((a, b) => a.atMs - b.atMs || (a.name < b.name ? -1 : 1));
  }
}

// ---------------------------------------------------------------------------
// energyFlow — connector + travelling dots from ONE route table
// ---------------------------------------------------------------------------

export interface EnergyFlowOptions {
  id: string;
  /** The route in scene units (the dot rides the SAME table the connector
   *  draws — the ONE-truth law: the line and the motion cannot disagree). */
  route: readonly RoutePoint[];
  color: string;
  dotColor: string;
  /** Enter/draw window for the connector. */
  atMs: number;
  drawMs: number;
  /** The travel window (after the connector lands by default). */
  travelMs?: number;
  travelDelayMs?: number;
  /** Dot diameter in px (the energy packet). */
  dotPx?: number;
  dotCount?: number;
  strokeWidth?: number;
  /** The connector's enter mechanism: "draw" strokes it along, "wipe"
   *  reveals left→right (horizontal legs). Default "draw". */
  mechanism?: "draw" | "wipe";
}

/** Build a connected energy flow: the connector polyline + N dots that
 *  ride the route (compilePathFollow's vertex-exact law). The dots enter
 *  only AFTER the connector has drawn (the causality law: nothing flows
 *  through an unconnected cable). Returns [connector, ...dots]. */
export function energyFlow(opts: EnergyFlowOptions): GraphicsElement[] {
  const pts = [...opts.route];
  if (pts.length < 2) throw new Error(`energyFlow(${opts.id}): route needs ≥ 2 points`);
  const strokeW = opts.strokeWidth ?? 6;
  const connector: GraphicsElement = {
    id: `${opts.id}-wire`,
    kind: "shape",
    at: { x: 0, y: 0, scale: 1, rotateDeg: 0 },
    shape: { kind: "polyline", points: pts, stroke: opts.color, strokeWidth: strokeW },
    enter: {
      kind: opts.mechanism ?? "draw",
      durationMs: opts.drawMs,
      delayMs: opts.atMs,
      ease: "ease-out",
    },
  };
  const dots: GraphicsElement[] = [];
  const n = Math.max(1, opts.dotCount ?? 1);
  const dotPx = opts.dotPx ?? 22;
  const travelStart = opts.travelDelayMs ?? opts.atMs + opts.drawMs;
  const travelMs = opts.travelMs ?? opts.drawMs * 1.6;
  // Per-dot stagger so the flow reads as a stream, not a train. (The
  // cumulative table itself is re-derived inside compilePathFollow — the
  // ONE-table law lives there; this call site validates the route shape.)
  const table = cumulativeLengths(pts);
  if ((table[table.length - 1] ?? 0) <= 0) {
    throw new Error(`energyFlow(${opts.id}): route has zero length — degenerate geometry`);
  }
  const dotGapMs = n > 1 ? Math.min(420, Math.round(travelMs / (n + 1))) : 0;
  for (let i = 0; i < n; i++) {
    const start = travelStart + i * dotGapMs;
    const dur = travelMs;
    const p0 = pts[0] ?? { x: 0, y: 0 };
    dots.push({
      id: `${opts.id}-dot-${i + 1}`,
      kind: "icon",
      at: { x: p0.x - dotPx / 2, y: p0.y - dotPx / 2, scale: 1, rotateDeg: 0 },
      icon: {
        paths: ["M 12 12 m -3.4 0 a 3.4 3.4 0 1 0 6.8 0 a 3.4 3.4 0 1 0 -6.8 0"],
        color: opts.dotColor,
        fill: opts.dotColor,
        strokeWidth: 0.01,
        sizePx: Math.max(24, dotPx),
      },
      // The dot appears exactly when its travel starts (the causality law).
      enter: { kind: "fade", durationMs: 120, delayMs: Math.max(0, start - 120), ease: "linear" },
      tweens: [compilePathFollow({
        points: pts.map((p) => ({ x: p.x - dotPx / 2, y: p.y - dotPx / 2 })),
        delayMs: Math.max(0, start),
        durationMs: dur,
        // Even-sample with a vertex cap — long routes hit the key wall.
        maxKeys: 16,
        ease: "linear",
      })],
    });
  }
  return [connector, ...dots];
}

// ---------------------------------------------------------------------------
// anticipation / overshoot / settle — the animation-principles voice
// ---------------------------------------------------------------------------

/** Anticipation: a small pre-move AGAINST the upcoming action (the ball
 *  crouches before the jump). Emits ONE tween that pulls the element back
 *  by `amountPx` along `axis` during `preMs`, just before its enter begins
 *  (the enter then plays the main move — the tween's channel holds after
 *  its last key, so the enter's own slide/rise composes additively). */
export function anticipation(el: GraphicsElement, axis: "dx" | "dy", amountPx: number, preMs: number): ElementTween {
  const enterStart = el.enter.delayMs;
  if (preMs <= 0 || enterStart <= 0) {
    throw new Error(`anticipation(${el.id}): needs preMs > 0 and enter.delayMs > preMs (got preMs=${preMs}, enter=${enterStart}ms)`);
  }
  return {
    delayMs: Math.max(0, enterStart - preMs),
    durationMs: preMs,
    channels: [{
      channel: axis,
      keys: [
        { tMs: 0, value: 0, ease: "ease-out" },
        { tMs: preMs, value: amountPx, ease: "ease-in-out" },
      ],
    }],
  };
}

/** Controlled overshoot on the scale channel: 1 → 1+overshoot → 1 with
 *  ease-out up and ease-in-out back (the settle law — energy dissipates,
 *  it never oscillates forever). Window starts when the enter completes. */
export function settleOvershoot(el: GraphicsElement, amplitude: number, settleMs: number): ElementTween {
  const t0 = el.enter.delayMs + el.enter.durationMs;
  return {
    delayMs: t0,
    durationMs: settleMs,
    channels: [{
      channel: "scale",
      keys: [
        { tMs: 0, value: 1, ease: "ease-out" },
        { tMs: Math.round(settleMs * 0.4), value: 1 + amplitude, ease: "ease-out" },
        { tMs: settleMs, value: 1, ease: "ease-in-out" },
      ],
    }],
  };
}

/** A meaning-preserving pulse: n bounded cycles on opacity between 1 and
 *  dip (glow/attention). Bounded loops — nothing pulses forever (the
 *  "no constant movement" law). */
export function pulse(el: GraphicsElement, cycles: number, cycleMs: number, dip = 0.35): ElementTween {
  const keys: ElementTween["channels"][number]["keys"] = [];
  for (let c = 0; c < cycles; c++) {
    const base = c * cycleMs;
    keys.push({ tMs: base, value: 1, ease: "ease-in-out" });
    keys.push({ tMs: base + Math.round(cycleMs * 0.5), value: 1 - dip, ease: "ease-in-out" });
  }
  keys.push({ tMs: cycles * cycleMs, value: 1, ease: "ease-in-out" });
  return { delayMs: el.enter.delayMs + el.enter.durationMs, durationMs: cycles * cycleMs, channels: [{ channel: "opacity", keys }] };
}

/** Append tweens to an element (immutably) — the choreography compositor.
 *  Enforces the tween wall (4 per element) by refusing beyond it. */
export function withTweens(el: GraphicsElement, ...tweens: ElementTween[]): GraphicsElement {
  const existing = el.tweens ?? [];
  const merged = [...existing, ...tweens];
  if (merged.length > 4) {
    throw new Error(`withTweens(${el.id}): ${merged.length} tweens exceed the tweensPerElementMax wall (4)`);
  }
  return { ...el, tweens: merged };
}

// ---------------------------------------------------------------------------
// staggeredEnters — coordinated entrances (waves, reading order)
// ---------------------------------------------------------------------------

/** Stagger a set of elements' enter delays from `startMs`, `stepMs` apart
 *  (deterministic: array order = the reading order). Mutates element COPIES
 *  (builders own their arrays; the input objects are never aliased into
 *  the doc unchanged unless returned). */
export function staggeredEnters(els: GraphicsElement[], startMs: number, stepMs: number): GraphicsElement[] {
  return els.map((el, i) => ({
    ...el,
    enter: { ...el.enter, delayMs: startMs + i * stepMs },
  }));
}

// ---------------------------------------------------------------------------
// Camera — motivated moves about board anchors (the world→screen law)
// ---------------------------------------------------------------------------

/** The camera transform law (compose applier): screen = z·(p − c + t) + c
 *  with c the board center. Focusing (fx, fy) at zoom z therefore needs
 *  t = c − f. This helper compiles the keyframes. */
export function zoomTo(opts: {
  width: number; height: number;
  /** The focus point at the START of the move (null = the board center). */
  from?: { x: number; y: number } | null;
  zoomFrom?: number;
  /** The focus point and zoom at the END of the move. */
  to: { x: number; y: number };
  zoom: number;
  atMs: number;
  durationMs: number;
  ease?: GraphicsCameraKeyframe["ease"];
}): GraphicsCameraKeyframe[] {
  if (opts.zoom < 1 || opts.zoom > 4) throw new Error(`zoomTo: zoom ${opts.zoom} outside CAMERA_BOUNDS [1, 4]`);
  const cx = opts.width / 2, cy = opts.height / 2;
  const f0 = opts.from ?? null;
  const z0 = opts.zoomFrom ?? 1;
  const tx0 = f0 === null ? 0 : cx - f0.x;
  const ty0 = f0 === null ? 0 : cy - f0.y;
  return [
    { tMs: opts.atMs, zoom: z0, tx: tx0, ty: ty0, ease: opts.ease ?? "ease-in-out" },
    { tMs: opts.atMs + opts.durationMs, zoom: opts.zoom, tx: cx - opts.to.x, ty: cy - opts.to.y, ease: opts.ease ?? "ease-in-out" },
  ];
}

/** Return the camera to the full board (the establishing-shot law: zoom
 *  back out after the detail). */
export function zoomOut(opts: {
  width: number; height: number;
  atMs: number; durationMs: number;
  ease?: GraphicsCameraKeyframe["ease"];
}): GraphicsCameraKeyframe[] {
  return [
    { tMs: opts.atMs, zoom: 1, tx: 0, ty: 0, ease: opts.ease ?? "ease-in-out" },
    { tMs: opts.atMs + opts.durationMs, zoom: 1, tx: 0, ty: 0, ease: opts.ease ?? "ease-in-out" },
  ];
}

// ---------------------------------------------------------------------------
// matchArrival — the continuity seam (WP-06): an object that left scene N
// at position P re-enters scene N+1 FROM P (a match transition, not a
// disconnected slide-in). The tween rides dx/dy; the element's `at` is the
// NEW home.
// ---------------------------------------------------------------------------

export interface MatchArrival {
  /** Where the object WAS at the end of the previous scene (scene units —
   *  the anchor of its previous placement box). */
  from: { x: number; y: number };
  /** The element's NEW `at` (its home in this scene). */
  to: { x: number; y: number };
  atMs: number;
  durationMs: number;
  ease?: ElementTween["channels"][number]["keys"][number]["ease"];
  /** Optional scale match (the object arrives at the previous scale). */
  scaleFrom?: number;
}

/** Build the arrival tween for a continuing object: it starts exactly at
 *  `from` and lands on its new home (the §9 position/scale continuity
 *  law). The element must be placed at `to` and hidden until `atMs`. */
export function matchArrivalTween(a: MatchArrival): ElementTween {
  const dx = a.from.x - a.to.x;
  const dy = a.from.y - a.to.y;
  const channels: ElementTween["channels"] = [{
    channel: "dx",
    keys: [
      { tMs: 0, value: dx, ease: a.ease ?? "ease-in-out" },
      { tMs: a.durationMs, value: 0, ease: a.ease ?? "ease-in-out" },
    ],
  }, {
    channel: "dy",
    keys: [
      { tMs: 0, value: dy, ease: a.ease ?? "ease-in-out" },
      { tMs: a.durationMs, value: 0, ease: a.ease ?? "ease-in-out" },
    ],
  }];
  if (a.scaleFrom !== undefined) {
    channels.push({
      channel: "scale",
      keys: [
        { tMs: 0, value: a.scaleFrom, ease: a.ease ?? "ease-in-out" },
        { tMs: a.durationMs, value: 1, ease: a.ease ?? "ease-in-out" },
      ],
    });
  }
  return { delayMs: a.atMs, durationMs: a.durationMs, channels };
}

/** The continuity ledger (WP-06): register an object once per appearance
 *  (sceneId → placement) and the ledger produces the NEXT scene's arrival
 *  (same identity, matched position). Cross-scene state = the object's
 *  last placed anchor. */
export class ContinuityLedger {
  private readonly last = new Map<string, { sceneId: string; at: { x: number; y: number } }>();

  /** Record where a continuing object rests at the end of a scene. */
  settle(sceneId: string, objectId: string, at: { x: number; y: number }): void {
    this.last.set(objectId, { sceneId, at });
  }

  /** The previous rest point, or null when the object is new. */
  previous(objectId: string): { sceneId: string; at: { x: number; y: number } } | null {
    return this.last.get(objectId) ?? null;
  }
}

// ---------------------------------------------------------------------------
// The frame-consistency seam (WP-07 support): what a counter SHOWS at t
// ---------------------------------------------------------------------------

/** The eased progress of a window at t (clamped; the destination-key
 *  convention). Pure — the data-model consistency test samples THIS so
 *  charts, counters and labels can be proven to agree per frame. */
export function windowProgress(tMs: number, delayMs: number, durationMs: number): number {
  if (durationMs <= 0) return tMs >= delayMs ? 1 : 0;
  if (tMs <= delayMs) return 0;
  if (tMs >= delayMs + durationMs) return 1;
  return (tMs - delayMs) / durationMs;
}

/** A linear-value counter's displayed value at t (the count ease is
 *  linear in the engine's count semantics — the SAME function the QA
 *  battery samples for the chart agreement law). */
export function counterValueAt(tMs: number, from: number, to: number, delayMs: number, durationMs: number): number {
  const p = windowProgress(tMs, delayMs, durationMs);
  return from + (to - from) * p;
}
