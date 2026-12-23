// S64 — the Whiteboard Engine: narration timing, draw scheduling, and the
// frame plan. PURE — the deterministic heart the renderer merely applies.
//
// Laws:
//   - Narration rules the clock: a scene's duration is its VO file's
//     measured length when one exists, else the house 2.6-wps estimate
//     (the same constant the director lane uses), clamped to [4s, 30s].
//   - Drawing fills the narration window: after a lead-in (400ms) every
//     drawable path gets a length-weighted slice of the draw budget; the
//     scene closes on a hold (900ms) so the last stroke can breathe.
//   - The frame plan is a pure function of (project, assets, durations):
//     same inputs, same frames — the determinism the S64 record froze.
import {
  pathSegments,
  sampleAtLength,
  totalLength,
  transformPoint,
  type PathSegment,
  type Placement,
} from "./svg";
import {
  BOARD_EXIT_DEFAULT_MS,
  eventPlacementKey,
  placementKey,
  type AnimationEvent,
  type BoardExit,
  type BoardPolicy,
  type CameraEvent,
  type WhiteboardProject,
  type WhiteboardScene,
  type WhiteboardAssetPlacement,
} from "./storyboard";
// Type-only: erased at runtime, so the timing ← assets cycle cannot exist
// (assets.ts imports this module's text registries at init).
import type { AssetRole, HandPose } from "./assets";
// WB-03B-S — the guide-metadata vocabulary (type-only: no runtime edge —
// the engine's import graph stays acyclic).
import type { GeometryGuideMeta } from "./registered-ink";
// P0 — the traced-placement budgets (pure constants; no cycle: trace-budget
// imports nothing).
import { WB_TRACED_FADE_MS, tracedCapForWindow } from "./trace-budget";
// The quality-law layer (spec step 1) — pure constants + a resolver, no
// cycle (quality-profile imports nothing from this module).
import { resolveQualityLaws, type WhiteboardQualityLaws } from "./quality-profile";
// Slice A — the neutral text/frame-clock primitives live in the kernel;
// this module re-exports them (byte-identical) and consumes them locally.
import { estimateNarrationMs } from "../render-kernel/text";
import { frameCount } from "../render-kernel/frame-clock";

// Slice A re-exports — the PUBLIC surface is unchanged (every consumer of
// whiteboard/timing keeps its imports; graphics/advertisement/podcast now
// import the kernel directly).
export { estimateNarrationMs, WORDS_PER_SEC } from "../render-kernel/text";
export { frameCount } from "../render-kernel/frame-clock";
export const LEAD_IN_MS = 400;
export const HOLD_END_MS = 900;
// W2: exported for beat-plan.ts — the beat compiler reuses the fill law's
// arithmetic (ONE scheduler's numbers; never a second implementation).
export const PATH_GAP_MS = 130; // pen beat between ELEMENTS (the pen travels)
// P6 — the scribe-rhythm law: consecutive strokes of the SAME element flow
// with a tight contour lift (a letterform's contours are one word's motion,
// not 130ms of dead air per stroke — the acceptance render's 81-stroke
// title spent 10.4s of its 22.7s clock purely in uniform pen lifts, which
// is the single biggest "this is not a scribe" reading). The element
// boundary keeps PATH_GAP_MS: the pen visibly travels to the next element.
export const PATH_CONTOUR_GAP_MS = 44;
export const MIN_PATH_MS = 200; // even a dot takes a moment
export const MAX_PATH_MS = 2600; // even a long contour stays snappy
export const MS_PER_CHAR = 55; // text writing speed

// S139 — the naturalist pen laws.

/** The eased within-stroke progress (sine-in-out): the pen accelerates
 *  out of each stroke's start and settles into its end — constant-speed
 *  dash fronts read robotic; every reference engine eases per stroke.
 *  Endpoints exact (p=0→0, p=1→1): schedules, carried ink and the QC
 *  envelopes are untouched. THE one progress both the ink front and the
 *  hand ride (the lockstep law — the hand may never lead or trail the
 *  ink it is laying down). */
export function penProgress(p: number): number {
  const c = Number.isFinite(p) ? Math.max(0, Math.min(1, p)) : 0;
  // 4dp quantization: sub-pixel on any board (1000-unit stroke → 0.1-unit
  // steps), byte-stable across machines, and the mid-stroke half point
  // stays EXACTLY 0.5 (the wire-format pins ride through unchanged).
  return Math.round((0.5 - 0.5 * Math.cos(Math.PI * c)) * 10000) / 10000;
}

/** The hand's micro-tremble: two sines perpendicular to the stroke
 *  tangent (the 7.3:3 ratio pair the reference study credits), wrapped
 *  in sin(π·u) so the amplitude is ZERO at stroke ends, phase advanced
 *  by the golden angle per stroke ordinal — deterministic, never loops
 *  visibly. Scene units on the 1920-wide board. */
export const HAND_TREMBLE_SCALE = 1.15;
export function handTrembleOffset(u: number, ordinal: number): number {
  const p = Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0;
  if (p <= 0 || p >= 1) return 0; // exact endpoints — floating π residue never leaks
  const wrap = Math.sin(Math.PI * p);
  if (wrap <= 0) return 0;
  const ph = 2.399963 * ordinal;
  const o1 = Math.sin(2 * Math.PI * 7.3 * p + ph) * 1.8;
  const o2 = Math.sin(2 * Math.PI * 3.0 * p + ph * 1.7) * 0.7;
  return (o1 + o2) * wrap * HAND_TREMBLE_SCALE;
}

/** The pen-width breathing mirror constant — the applier multiplies the
 *  authored stroke-width by (0.78 + 0.22·sin(π·progress)) so the ink
 *  swells mid-stroke like real marker pressure. The SAME arithmetic is
 *  embedded in wb-page.ts's applier string (one formula, two riders —
 *  pinned together). */
export const PEN_WIDTH_BREATHE = { base: 0.78, amp: 0.22 } as const;

// ---------------------------------------------------------------------------
// WB-03B §5 — the NATURAL DRAWING VELOCITY law (qualityProfile law
// `naturalVelocity`). The S139 sine easing is ONE shape for every stroke —
// a 40-unit tick and a 900-unit structural contour accelerate identically,
// and curvature is invisible to it. The natural law re-times WITHIN each
// stroke's scheduled window (the windows themselves never move — the ONE
// scheduler's clock is untouched) with a deterministic, curvature-aware,
// acceleration-constrained distance-to-time LUT:
//
//   v(s)  = clamp(BASE · roleMult · 1/(1 + W·|κ(s)|), MIN, MAX)
//   v(s)  accel-constrained forward AND backward (v² = v₀² + 2·a·ds)
//   t(s)  = ∫ ds / v   (trapezoid over the resampled arc)
//   s(u)  = the normalized inverse, quantized 4dp, endpoints exact.
//
// THE LOCKSTEP LAW SURVIVES: the ink front (dashoffset / the WB-03A reveal
// masks), the reveal and the hand tip ALL consume this ONE mapping — the
// hand may still never lead or trail the ink it lays down. The LUT is pure
// arithmetic over the stroke's own geometry; a memo (bounded, keyed by a
// geometric fingerprint) only saves the recomputation and can never change
// a result. Off ⇒ penProgress, byte-identical.
// ---------------------------------------------------------------------------

export type StrokeVelocityRole = "outline" | "detail" | "fine" | "fill" | "hatch" | "od";

/** The §5 law's constants — scene units, deterministic, pinned by the
 *  WB-03B battery. */
export const NATURAL_VELOCITY = {
  /** Cruise speed for a straight outline stroke (scene units / second). */
  baseUnitsPerSec: 340,
  /** Curvature damping weight (κ in 1/units — a 90° turn over 20 units
   *  reads κ ≈ 0.079 and damps to ~0.93 of cruise). */
  curvatureWeight: 0.9,
  minUnitsPerSec: 60,
  maxUnitsPerSec: 900,
  /** Forward/backward acceleration ceiling (units/s²) — the v² = v₀² + 2as
   *  constraint that builds the launch and settle ramps. */
  accelUnitsPerSec2: 2600,
  /** Endpoint speed fraction: the pen enters and settles at ~30% of the
   *  local target (the LUT's own launch/brake — never a hard v=0). */
  launchFrac: 0.3,
  /** Arc resample step (scene units) — the LUT's table resolution. */
  sampleStep: 8,
} as const;

/** §5's role multipliers: broad fill sweeps run steadier and faster; fine
 *  detail slows down; overdraw shadows ride their base's pace. */
export const VELOCITY_ROLE_MULTIPLIER: Record<StrokeVelocityRole, number> = {
  outline: 1,
  detail: 0.88,
  fine: 0.72,
  fill: 1.18,
  hatch: 0.85,
  od: 0.9,
};

/** The stroke's velocity role from its own id + the asset role. Fill
 *  guides are the WB-03A fixture's `g-fx*` family (the scribble sweeps);
 *  `-h`/`-od` are the sketch pass's derived strokes. PURE. */
export function strokeVelocityRoleOf(pathId: string, assetRole?: string): StrokeVelocityRole {
  if (/-h$/.test(pathId)) return "hatch";
  if (/-od$/.test(pathId)) return "od";
  if (/(^|-)fx/.test(pathId)) return "fill";
  if (assetRole === "label" || assetRole === "annotation") return "detail";
  return "outline";
}

interface VelocityLut {
  /** u (normalized time) → s/L (normalized distance) — sorted by u. */
  us: number[];
  ss: number[];
}

const VELOCITY_LUT_MEMO = new Map<string, VelocityLut>();
const VELOCITY_LUT_MEMO_MAX = 1024;

function pathFingerprint(segs: PathSegment[], role: StrokeVelocityRole): string {
  const L = totalLength(segs);
  const first = segs[0]?.points[0];
  const lastSeg = segs[segs.length - 1];
  const last = lastSeg?.points[lastSeg.points.length - 1];
  const mid = sampleAtLength(segs, L / 2).point;
  const r3 = (n: number): number => Math.round(n * 1000) / 1000;
  return [
    role,
    segs.length,
    r3(L),
    first ? `${r3(first.x)},${r3(first.y)}` : "-",
    last ? `${r3(last.x)},${r3(last.y)}` : "-",
    `${r3(mid.x)},${r3(mid.y)}`,
  ].join("|");
}

/** THE distance-to-time LUT (§5). Pure over (segs, role); memoized by a
 *  geometric fingerprint — the memo is a cache, never a behavior change. */
export function strokeVelocityLut(segs: PathSegment[], role: StrokeVelocityRole): VelocityLut {
  const key = pathFingerprint(segs, role);
  const hit = VELOCITY_LUT_MEMO.get(key);
  if (hit) return hit;
  const L = totalLength(segs);
  if (!(L > 0)) return { us: [0, 1], ss: [0, 1] };
  const cfg = NATURAL_VELOCITY;
  // 1. Resample the arc.
  const n = Math.max(8, Math.min(720, Math.ceil(L / cfg.sampleStep) + 1));
  const ss: number[] = [];
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const s = (L * i) / (n - 1);
    ss.push(s);
    pts.push(sampleAtLength(segs, s).point);
  }
  // 2. Local curvature: the turn rate over the resampled arc, smoothed
  //    over a ±2 neighborhood (a corner spreads across ~3 samples — the
  //    pen slows INTO and OUT of the turn, not at one sample).
  const ds = L / (n - 1);
  const kappa = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    kappa[i] = Math.abs(d) / ds;
  }
  const smooth = kappa.map((_, i) => {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    let sum = 0;
    for (let k = a; k <= b; k++) sum += kappa[k];
    return sum / (b - a + 1);
  });
  // 3. The target speed law.
  const roleMult = VELOCITY_ROLE_MULTIPLIER[role];
  const target = smooth.map((k) => {
    const v = (cfg.baseUnitsPerSec * roleMult) / (1 + cfg.curvatureWeight * k);
    return Math.max(cfg.minUnitsPerSec, Math.min(cfg.maxUnitsPerSec, v));
  });
  // 4. Launch / settle: the pen enters and leaves each stroke slower than
  //    it cruises (the launch and brake ramps grow out of these endpoints).
  target[0] = target[0] * cfg.launchFrac;
  target[n - 1] = target[n - 1] * cfg.launchFrac;
  // 5. Acceleration constraints — v² ≤ v₀² + 2·a·ds, forward then backward.
  const v = [...target];
  for (let i = 1; i < n; i++) {
    const reach = Math.sqrt(v[i - 1] * v[i - 1] + 2 * cfg.accelUnitsPerSec2 * ds);
    if (v[i] > reach) v[i] = reach;
  }
  for (let i = n - 2; i >= 0; i--) {
    const reach = Math.sqrt(v[i + 1] * v[i + 1] + 2 * cfg.accelUnitsPerSec2 * ds);
    if (v[i] > reach) v[i] = reach;
  }
  // 6. Integrate time (trapezoid over speed) and normalize.
  const ts = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) {
    const vMid = Math.max(1e-6, (v[i - 1] + v[i]) / 2);
    ts[i] = ts[i - 1] + ds / vMid;
  }
  const T = ts[n - 1];
  const us = ts.map((t) => t / T);
  const lut: VelocityLut = { us, ss: ss.map((s) => s / L) };
  if (VELOCITY_LUT_MEMO.size >= VELOCITY_LUT_MEMO_MAX) VELOCITY_LUT_MEMO.clear();
  VELOCITY_LUT_MEMO.set(key, lut);
  return lut;
}

/** The §5 progress mapping: normalized time fraction u → normalized
 *  distance fraction. Linear interpolation over the LUT; 4dp quantized
 *  (the penProgress discipline — byte-stable, endpoints exact). Off-law
 *  callers never reach this; `penProgress` remains THE legacy mapping. */
export function naturalStrokeProgress(segs: PathSegment[], u: number, role: StrokeVelocityRole): number {
  const p = Number.isFinite(u) ? Math.max(0, Math.min(1, u)) : 0;
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  const { us, ss } = strokeVelocityLut(segs, role);
  // Binary search for the bracketing table row (us is non-decreasing).
  let lo = 0;
  let hi = us.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (us[mid] <= p) lo = mid;
    else hi = mid;
  }
  const span = us[hi] - us[lo];
  const f = span > 0 ? (p - us[lo]) / span : 0;
  return Math.round((ss[lo] + (ss[hi] - ss[lo]) * f) * 10000) / 10000;
}

/** The velocity + acceleration TRACE over one stroke (the §14 evidence):
 *  sampled (distanceFraction, speed units/s, acceleration units/s²) rows
 *  in TIME order. Pure — rebuilds the LUT arithmetic without the memo. */
export function naturalVelocityTrace(segs: PathSegment[], role: StrokeVelocityRole): Array<{ s: number; u: number; v: number; a: number }> {
  const L = totalLength(segs);
  if (!(L > 0)) return [];
  const cfg = NATURAL_VELOCITY;
  const n = Math.max(8, Math.min(720, Math.ceil(L / cfg.sampleStep) + 1));
  const ds = L / (n - 1);
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) pts.push(sampleAtLength(segs, (L * i) / (n - 1)).point);
  const kappa = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    kappa[i] = Math.abs(d) / ds;
  }
  const target = kappa.map((_, i) => {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    let sum = 0;
    for (let k = a; k <= b; k++) sum += kappa[k];
    const v = (cfg.baseUnitsPerSec * VELOCITY_ROLE_MULTIPLIER[role]) / (1 + cfg.curvatureWeight * (sum / (b - a + 1)));
    return Math.max(cfg.minUnitsPerSec, Math.min(cfg.maxUnitsPerSec, v));
  });
  target[0] = target[0] * cfg.launchFrac;
  target[n - 1] = target[n - 1] * cfg.launchFrac;
  const v = [...target];
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * cfg.accelUnitsPerSec2 * ds));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * cfg.accelUnitsPerSec2 * ds));
  const ts = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i++) ts[i] = ts[i - 1] + ds / Math.max(1e-6, (v[i - 1] + v[i]) / 2);
  const T = ts[n - 1];
  const rows: Array<{ s: number; u: number; v: number; a: number }> = [];
  for (let i = 0; i < n; i++) {
    // dv/dt = (dv/ds)·v_mid — the trapezoid mean keeps the reported
    // acceleration consistent with the v² build constraint (≤ a + slack).
    const vMid = i === 0 ? v[0] : (v[i] + v[i - 1]) / 2;
    const a = i === 0 ? 0 : ((v[i] - v[i - 1]) / ds) * vMid;
    rows.push({ s: Math.round((ss0(i) / L) * 10000) / 10000, u: Math.round((ts[i] / T) * 10000) / 10000, v: Math.round(v[i] * 1000) / 1000, a: Math.round(a * 1000) / 1000 });
  }
  function ss0(i: number): number {
    return (L * i) / (n - 1);
  }
  return rows;
}

export interface AssetGeometry {
  /** Flattened segments per drawable path id. */
  paths: Map<string, PathSegment[]>;
  /** Total path length per asset. */
  totalLen: number;
  /** WB-03B-S — the registered-ink guide metadata (objectId/essential/
   *  dependencies) when the asset carries a registered document; both
   *  scheduling surfaces build it through the SAME loadLibrary path (the
   *  parity law). Absent for plain drawing assets — additive, tolerant
   *  (every legacy consumer reads paths/totalLen only). */
  guides?: Map<string, GeometryGuideMeta>;
}

/** Estimated scene duration from narration (ms) — moved to
 *  render-kernel/text.ts (Slice A): graphics, advertisement and
 *  podcast were importing it FROM this whiteboard module. Re-exported
 *  above; the internal caller below rides the same function. */
// (the function itself lives in the kernel; sceneDurationMs keeps its law)

/** Effective scene duration: explicit > VO-provided > estimated. The
 *  caller supplies measured VO durations (renderer-side ffprobe); this
 *  module stays pure. */
export function sceneDurationMs(
  scene: WhiteboardScene,
  voMs: number | null,
  /** WB-P3 — the BEAT-OVERFLOW law's floor (the ink window), governing the
   *  DERIVED clocks only. Absent/null = the legacy behavior, byte-for-byte
   *  (the additive-absent law). The delivered frames proved a scene whose
   *  derived clock is shorter than its ink CUTS mid-draw (the cast
   *  half-drawn) — so a VO-derived or estimated clock rises to the
   *  scheduler's own minimal completing window. An AUTHORED clock is the
   *  author's measured intent and always stands senior (the frozen corpus's
   *  hand-tuned clocks; the frozen baseline's byte law — the floor may not
   *  move authored ink, and the scaffold's clock-fit writes honest floors
   *  as authored clocks at the planner seam). */
  inkFloorMs?: number | null
): number {
  if (scene.durationMs && scene.durationMs > 0) return Math.round(scene.durationMs);
  const derived = voMs && voMs > 0 ? Math.round(voMs + 350) : estimateNarrationMs(scene.narration);
  if (inkFloorMs != null && Number.isFinite(inkFloorMs) && inkFloorMs > derived) {
    return Math.round(inkFloorMs);
  }
  return derived;
}

// ---------------------------------------------------------------------------
// A-contract (the canonical timing and beat contract, 2026-12-08) — the two
// authored closing stages every scene may declare explicitly. Both are
// additive-absent: an absent field is byte-identical to the legacy shape.
// ---------------------------------------------------------------------------

/** The scene's authored READABILITY HOLD: the closing hold between the draw
 *  window's right edge and the scene clock's end — the pause the viewer gets
 *  to read the finished board before the cut. An authored `holdMs` stands
 *  senior (authored-timing law); ABSENT = the house default HOLD_END_MS
 *  (byte-identical legacy behavior). The scheduler's nominal window, the
 *  ink-window estimator and the traced-cap split all read THIS one helper
 *  (one hold, one law — never a second constant). */
export function sceneHoldMs(scene: Pick<WhiteboardScene, "holdMs">): number {
  const h = scene.holdMs;
  return typeof h === "number" && Number.isFinite(h) && h > 0 ? Math.round(h) : HOLD_END_MS;
}

/** The scene's authored PAUSE-BEFORE-NEXT: extra closing silence carried by
 *  THIS scene's tail (the explicit pause stage between scenes). It extends
 *  the scene's ABSOLUTE span (frames + tracks ride sceneTotalMs) but NEVER
 *  the draw window — the scheduler still runs on the base clock
 *  (sceneDurationMs), so a pause cannot stretch strokes into dead air.
 *  ABSENT = 0 (byte-identical). */
export function scenePauseMs(scene: Pick<WhiteboardScene, "pauseBeforeNextMs">): number {
  const p = scene.pauseBeforeNextMs;
  return typeof p === "number" && Number.isFinite(p) && p > 0 ? Math.round(p) : 0;
}

/** The scene's ABSOLUTE span: the scheduling clock (sceneDurationMs) plus
 *  the authored pause-before-next. The renderer's frame counts and the
 *  contract tracks ride THIS number; the scheduler never does. */
export function sceneTotalMs(
  scene: WhiteboardScene,
  voMs: number | null,
  inkFloorMs?: number | null
): number {
  return sceneDurationMs(scene, voMs, inkFloorMs) + scenePauseMs(scene);
}

/** A — the scene's drawable work count (the density gauge the planner's
 *  readable hold rides): ONE pass of the scheduler's own collection (the
 *  one-implementation law — no second cost model). */
export function sceneWorkCount(
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  opts?: SceneScheduleOpts
): number {
  return collectSceneWork(scene, geometry, opts).length;
}

// ---------------------------------------------------------------------------
// W4 — word anchors (S120 §3 W4): the ASR/captions lane's per-word timing,
// passed as an INPUT to the scheduler — never a doc field (the
// compile-only law: the validator and the serializer never see it).
// ---------------------------------------------------------------------------

// Slice A: WordAnchor/WordAnchors moved to render-kernel/text.ts (the
// character lane imported them FROM this whiteboard module); re-exported
// so every whiteboard consumer and pin is untouched.
export type { WordAnchor, WordAnchors } from "../render-kernel/text";
import type { WordAnchors } from "../render-kernel/text";

/** Validate + collapse anchors to their envelope [firstStart, lastEnd].
 *  Returns null when the anchors are absent or DEGENERATE (empty spans,
 *  non-monotonic indexes, negative starts, an envelope past the scene
 *  clock) — the caller then schedules exactly as if no anchors existed
 *  (the tolerant-read law: misheard ASR degrades to the estimator, it
 *  never corrupts the schedule). */
export function anchorEnvelope(
  anchors: WordAnchors | undefined,
  durationMs = Number.POSITIVE_INFINITY
): { startMs: number; endMs: number } | null {
  if (!anchors || anchors.byWord.length === 0) return null;
  const sorted = [...anchors.byWord].sort((a, b) => a.index - b.index);
  let prevIndex = -1;
  let startMs = Number.POSITIVE_INFINITY;
  let endMs = Number.NEGATIVE_INFINITY;
  for (const w of sorted) {
    if (!Number.isFinite(w.startMs) || !Number.isFinite(w.endMs)) return null;
    if (w.endMs < w.startMs) return null;
    if (w.index <= prevIndex) return null; // duplicate or unordered indexes
    prevIndex = w.index;
    if (w.startMs < startMs) startMs = w.startMs;
    if (w.endMs > endMs) endMs = w.endMs;
  }
  if (!(endMs > startMs) || startMs < 0 || endMs > durationMs) return null;
  return { startMs: Math.round(startMs), endMs: Math.round(endMs) };
}

/**
 * Schedule a scene: fill in animation events for every drawable path and
 * text element the placements bring, in draw order, inside the narration
 * window. Pre-existing events for an element are RESPECTED (the editor's
 * explicit timing is senior — the studio's precedence law).
 *
 * P0 — `opts` carries the traced-placement cap split (built by
 * tracedSplitForScene): over-cap paths of traced assets never become draw
 * events (the fill law cannot fit them — they would schedule past the
 * scene clock and stay invisible forever); instead they fade in as a
 * group at the stroke-completion boundary through the EXISTING
 * reveal_color grammar (no new event type). Absent opts → byte-for-byte
 * today's schedule (the fallback law).
 */
export interface SceneScheduleOpts {
  /** assetId → the path ids allowed to DRAW (first-cap, draw order). */
  allowed?: ReadonlyMap<string, ReadonlySet<string>>;
  /** "assetId::pathId" keys that fade-reveal at the boundary. */
  remainder?: readonly string[];
  /** D4 (genuine-stroke directive) — assetId → the authored per-asset
   *  drawing-speed weight (WhiteboardAsset.durWeight): the fill law's
   *  length weight multiplies it, so a 0.6-weighted emphasis asset draws
   *  proportionally faster inside the SAME window (the window edges never
   *  move — the fill law's QC contract). Absent map → ×1 → byte-identical
   *  schedules for every legacy caller (the additive-absent law). */
  durWeights?: ReadonlyMap<string, number>;
}

// Phase B — the opts keys above are documented as assetId-keyed and STAY
// so (the traced cap split builds them, keyed by placement key — see
// tracedSplitForScene; the legacy key IS the assetId, so every stored doc
// rides them unchanged).

// ---------------------------------------------------------------------------
// P0-B (excellence) — the text lead-in bound. The fill law paces ALL work
// to the window's right edge, and text items ride the sequential queue
// after paths — so a container-plus-text window (the key-phrase shape)
// spent its first half on the support and pushed the payload (the words)
// to 66 % of the scene (the D2 receipt: w1-phrase's first word at 4613 ms
// of 7000). The bound: the FIRST text starts no later than a fixed
// fraction of the window; the pre-text paths compress proportionally to
// their headroom above MIN_PATH_MS (the floors are load-bearing), and the
// freed time RE-ENTERS the payload — the words write slower instead of
// leaving dead air, and the draw span still ends at the window's right
// edge (the fill law's QC contract is untouched).
//
// Byte-identity by construction: a window without text, a text that
// already leads or already fits inside the bound, and a window whose
// paths have no compression headroom ALL return the input unchanged —
// the law is a no-op everywhere except the defect shape it fixes.
// ---------------------------------------------------------------------------

/** The text lead-in bound as a fraction of the draw window. 0.45 puts the
 *  payload's first word inside the window's first half — the narration
 *  names what the text says while the text is still arriving, not after
 *  the container has eaten the window. */
export const TEXT_LEAD_IN_MAX_FRAC = 0.45;

/**
 * Bound the first text item's start inside [winStart, winEnd]. PURE and
 * deterministic; integer-exact (the running-round distributes each
 * share without drift, so the total work time — and therefore the draw
 * span's end — is preserved to the millisecond).
 *
 * @param kinds the work items' kinds in schedule order
 * @param durs the scheduled durations (post fill factor, post floors)
 * @param gapMs the pen-lift gap between items
 * @param winStartMs the window's left edge (the fill law's winStart)
 * @param winEndMs the window's right edge (the fill law's winEnd)
 * @returns NEW durations (the input is never mutated)
 */
export function boundTextLeadIn(
  kinds: readonly ("path" | "text")[],
  durs: readonly number[],
  gapMs: number,
  winStartMs: number,
  winEndMs: number
): number[] {
  const out = [...durs];
  const firstText = kinds.indexOf("text");
  if (firstText <= 0) return out; // no text, or the text already leads
  const span = winEndMs - winStartMs;
  if (!(span > 0)) return out;
  let t = winStartMs;
  for (let i = 0; i < firstText; i++) t += durs[i] + gapMs;
  const deficit = t - (winStartMs + TEXT_LEAD_IN_MAX_FRAC * span);
  if (deficit <= 0) return out; // already inside the bound
  // Compression headroom: pre-text PATH durations above the house floor.
  const headroom: number[] = [];
  let total = 0;
  for (let i = 0; i < firstText; i++) {
    const h = kinds[i] === "path" ? Math.max(0, durs[i] - MIN_PATH_MS) : 0;
    headroom.push(h);
    total += h;
  }
  let freed = 0;
  if (total > 0) {
    const compress = Math.min(deficit, total);
    let acc = 0;
    let accR = 0;
    for (let i = 0; i < firstText; i++) {
      if (headroom[i] <= 0) continue;
      acc += (headroom[i] * compress) / total;
      const r = Math.round(acc) - accR;
      accR += r;
      const nr = Math.max(0, Math.min(r, out[i] - MIN_PATH_MS));
      out[i] -= nr;
      freed += nr;
    }
  }
  if (freed <= 0) return out; // the floors are load-bearing: no compression
  // The freed time re-enters the payload: the text items write slower,
  // proportionally to their own durations, integer-exact.
  const textIdx: number[] = [];
  let textSum = 0;
  for (let i = firstText; i < kinds.length; i++) {
    if (kinds[i] === "text") {
      textIdx.push(i);
      textSum += out[i];
    }
  }
  if (textSum > 0) {
    let acc = 0;
    let accR = 0;
    for (const i of textIdx) {
      acc += (out[i] * freed) / textSum;
      const r = Math.round(acc) - accR;
      accR += r;
      out[i] += r;
    }
  }
  return out;
}

/** WB-P5 Phase 4 — the ONE claimed-key grammar, extracted from the two
 *  inline copies (scheduleScene's claim set and beat-plan's claimedKeys)
 *  so the draw-timeline's authored/auto classifier classifies by the SAME
 *  law the schedulers enforce — no second implementation to drift.
 *  Returns the exact string the schedulers put in their claimed sets for
 *  an authored (explicit) event, or null for events the scheduler never
 *  claims (move_object is authored-only pass-through). Byte-identical to
 *  the expressions it replaces. */
export function eventClaimKey(e: {
  type: AnimationEvent["type"];
  assetId: string;
  placementId?: string;
  pathId?: string;
  textId?: string;
}): string | null {
  const k = eventPlacementKey(e);
  if (e.type === "draw_path") return `${k}::${e.pathId}`;
  if (e.type === "write_text") return `${k}::text:${e.textId}`;
  if (e.type === "reveal_color") return `${k}::color${e.pathId ? ":" + e.pathId : ""}`;
  return null;
}

/** One schedulable work item (WB-P1: extracted verbatim from scheduleScene
 *  so the ink-window estimator rides the EXACT same cost model — the
 *  one-implementation law; scheduleScene's behavior is unchanged). */
interface ScheduleWork {
  kind: "path" | "text";
  /** The library asset (geometry, text registries, roles). */
  assetId: string;
  /** Phase B — the placement instance the work belongs to. */
  key: string;
  id: string;
  weight: number; // relative cost
}

/** Collect the scene's drawable work in (placement order × asset draw
 *  order), with the S139 cost laws (retrace 0.45, hatch 0.55, text per
 *  character). Used by scheduleScene AND estimateSceneInkWindowMs. */
function collectSceneWork(
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  opts?: SceneScheduleOpts
): ScheduleWork[] {
  // WB-P5 Phase 4 — the claim set builds through eventClaimKey (the ONE
  // grammar; byte-identical strings).
  const claimed = new Set<string>(); // eventClaimKey outputs
  for (const e of scene.animations) {
    const ck = eventClaimKey(e);
    if (ck) claimed.add(ck);
  }
  const derivedFactor = (id: string): number =>
    id.endsWith("-od") ? 0.45 : id.endsWith("-h") ? 0.55 : 1;
  const work: ScheduleWork[] = [];
  const ordered = [...scene.placements].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const pl of ordered) {
    const geo = geometry.get(pl.assetId);
    if (!geo) continue;
    // Phase B — the placement instance identity: allowed-set lookup and
    // claim keys are keyed by it (the legacy key IS the assetId).
    const key = placementKey(pl);
    const allowedSet = opts?.allowed?.get(key) ?? opts?.allowed?.get(pl.assetId);
    for (const [pathId, segs] of geo.paths) {
      if (claimed.has(`${key}::${pathId}`)) continue;
      if (allowedSet && !allowedSet.has(pathId)) continue;
      const len = totalLength(segs) * pl.placement.scale;
      // D4 — the authored per-asset speed weight rides the ONE weight law
      // (absent → ×1 → byte-identical; the additive-absent law).
      const durW = opts?.durWeights?.get(pl.assetId) ?? 1;
      work.push({ kind: "path", assetId: pl.assetId, key, id: pathId, weight: Math.max(120, len) * derivedFactor(pathId) * durW });
    }
    const texts = TEXT_IDS_BY_ASSET.get(pl.assetId) ?? [];
    for (const textId of texts) {
      if (claimed.has(`${key}::text:${textId}`)) continue;
      const chars = TEXT_CHARS_BY_ID.get(`${pl.assetId}::${textId}`) ?? 12;
      work.push({ kind: "text", assetId: pl.assetId, key, id: textId, weight: 40 * chars });
    }
  }
  return work;
}

/** WB-P1 — the ink-window estimator: the MINIMAL scene clock the fill law
 *  completes (every stroke drawn before the window's right edge). It rides
 *  the scheduler ITSELF — scheduleScene is pure, so the estimator binary-
 *  searches the clock and asks the schedule whether its last stroke ends
 *  inside the nominal window (zero second cost-model implementations; the
 *  f-clamp arithmetic is the scheduler's own). The narrative lanes board
 *  ~20 extra strokes a narration-sized clock cannot carry — the delivered
 *  frames proved the cast half-drawn at the cut (the beat-overflow
 *  honesty). Pure + deterministic. */
export function estimateSceneInkWindowMs(
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  opts?: SceneScheduleOpts
): number {
  // A-contract — the estimator honors the scene's authored readability
  // hold (absent = the house default; byte-identical).
  const holdMs = sceneHoldMs(scene);
  const completes = (clockMs: number): boolean => {
    if (clockMs < LEAD_IN_MS + holdMs + 400) return false;
    const events = scheduleScene(scene, clockMs, geometry, undefined, opts);
    if (events.length === 0) return true;
    const end = Math.max(...events.map((e) => e.startMs + e.durationMs));
    // The schedule's start times accumulate per-event rounding (≤1ms each,
    // ~events-count total) — the tolerance absorbs the arithmetic, not a
    // truncation (a truncated schedule overruns by SECONDS, not ms).
    return end <= clockMs - holdMs + 64;
  };
  // The schedule compresses (f ≥ 0.5 floor) or stretches (≤ 2.8); beyond
  // the stretch bound the window only adds hold — converge on the minimal
  // completing clock.
  let lo = 400;
  let hi = 240_000;
  if (!completes(hi)) return Math.round(hi); // unreachable in practice; fail loud, never lie
  while (hi - lo > 40) {
    const mid = Math.round((lo + hi) / 2);
    if (completes(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function scheduleScene(
  scene: WhiteboardScene,
  durationMs: number,
  geometry: Map<string, AssetGeometry>,
  anchors?: WordAnchors,
  opts?: SceneScheduleOpts
): AnimationEvent[] {
  const events: AnimationEvent[] = [];
  // Phase B — claimed keys are PLACEMENT-scoped: "key::pathId" where key is
  // the placement identity (placementKey). For every legacy doc the key IS
  // the assetId — byte-identical keys; with repeated placements each
  // instance claims its own paths. WB-P5 Phase 4: the set builds through
  // eventClaimKey (the ONE grammar).
  const claimed = new Set<string>(); // eventClaimKey outputs
  for (const e of scene.animations) {
    const ck = eventClaimKey(e);
    if (ck) claimed.add(ck);
    events.push(e);
  }

  // Collect work items in (placement order × asset draw order) — the ONE
  // collection (WB-P1: shared with estimateSceneInkWindowMs; the byte-
  // identical extraction keeps this schedule's arithmetic unchanged).
  const work = collectSceneWork(scene, geometry, opts);
  if (work.length === 0) return events;

  // Budget: the draw window minus lead-in/hold/gaps. W4: when word
  // anchors are present AND sane, the draw fills the SPOKEN window
  // [firstWord.start, lastWord.end] — the strokes land on the words that
  // introduce them, and the hold extends to the scene clock's own edge.
  // Absent/degenerate anchors → today's nominal window, byte-for-byte.
  const spoken = anchorEnvelope(anchors, durationMs);
  const winStart = spoken ? spoken.startMs : LEAD_IN_MS;
  // A-contract — the authored readability hold moves the nominal window's
  // right edge (the hold the viewer reads after the last stroke). Absent
  // hold = HOLD_END_MS — byte-identical.
  const holdMs = sceneHoldMs(scene);
  const winEnd = spoken ? spoken.endMs : durationMs - holdMs;
  // The pen-lift law (P6 scribe rhythm): consecutive strokes of the SAME
  // element flow with the tight contour lift; a NEW element takes the
  // element beat (PATH_GAP_MS — the pen visibly travels). S139 still
  // breathes: sparse boards (≤3 strokes) add +90ms to every lift.
  const gapAfter = (i: number): number => {
    const w = work[i];
    const next = work[i + 1];
    const base =
      w.kind === "path" && next !== undefined && next.kind === "path" && next.assetId === w.assetId
        ? PATH_CONTOUR_GAP_MS
        : PATH_GAP_MS;
    return work.length > 0 && work.length <= 3 ? base + 90 : base;
  };
  const gaps = work.reduce((a, _w, i) => a + (i < work.length - 1 ? gapAfter(i) : 0), 0);
  const avail = Math.max(1200, winEnd - winStart - gaps);
  const totalWeight = work.reduce((a, w) => a + w.weight, 0);
  // Raw durations: weight-shared ideals, snappiness-clamped; texts ride
  // their character-count model.
  let rawSum = 0;
  const raw: number[] = work.map((w) => {
    const ideal = (w.weight / totalWeight) * avail;
    const d =
      w.kind === "path"
        ? Math.max(MIN_PATH_MS, Math.min(MAX_PATH_MS, ideal))
        : Math.max(500, (TEXT_CHARS_BY_ID.get(`${w.assetId}::${w.id}`) ?? 12) * MS_PER_CHAR);
    rawSum += d;
    return d;
  });
  // The fill law (the S64 QC receipts): scale uniformly so the draw span
  // ENDS at the window's right edge (nominal: durationMs − HOLD_END_MS;
  // W4: the last spoken word's end) — capped raw schedules finished 3–6s
  // early, and the static tails failed frozen-frames/static-shots.
  // P6 — the compression floor rides 0.42 (was 0.5): with MIN_PATH_MS at
  // 200 the compressed stroke floor is the 96ms absolute floor; the scribe
  // pace is decided by the contour-gap law above, not by extra stroke time.
  const f = rawSum > 0 ? Math.min(2.8, Math.max(0.42, avail / rawSum)) : 1;
  // P0-B — the text lead-in bound rides the scheduled durations: pre-text
  // paths compress, the payload re-fills, the span end is preserved. A
  // no-op without text (byte-for-byte today's schedule). The model rides
  // the schedule's ACTUAL mean pre-text lift (the per-item pen-lift law
  // made the gaps heterogeneous: contour flow within an element, the
  // element beat at the boundary) — a uniform model would mispredict the
  // text's entry and the compression would free the wrong amount.
  const firstTextIdx = work.findIndex((w) => w.kind !== "path");
  const preTextGapMean =
    firstTextIdx > 0
      ? work.slice(0, firstTextIdx).reduce((a, _w, i) => a + gapAfter(i), 0) / firstTextIdx
      : PATH_GAP_MS;
  const durs = boundTextLeadIn(
    work.map((w) => w.kind),
    work.map((_, i) => Math.max(96, Math.round(raw[i] * f))),
    preTextGapMean,
    winStart,
    winEnd
  );
  let t = winStart;
  work.forEach((w, i) => {
    const durationMs = durs[i];
    // Phase B — the emitted event carries the placement address ONLY when
    // it differs from the assetId: every legacy schedule stays
    // byte-identical on the wire, and repeated instances are addressable.
    const addr = w.key === w.assetId ? {} : { placementId: w.key };
    if (w.kind === "path") {
      events.push({ type: "draw_path", assetId: w.assetId, ...addr, pathId: w.id, startMs: Math.round(t), durationMs });
    } else {
      events.push({ type: "write_text", assetId: w.assetId, ...addr, textId: w.id, startMs: Math.round(t), durationMs });
    }
    // The per-item pen lift: contour flow within the element, the element
    // beat at the boundary (no trailing lift after the last stroke).
    t += durationMs + (i < work.length - 1 ? gapAfter(i) : 0);
  });
  // P0 — the completion-boundary fade: the over-cap remainder of traced
  // placements reveals through the EXISTING reveal_color grammar (per-path;
  // the applier drives opacity for the marked stroke elements). The fade
  // starts when the last drawn stroke finishes and never outlasts the
  // scene clock. Explicit author events stay senior: a remainder path the
  // author already scheduled is not faded twice.
  const fadeKeys = (opts?.remainder ?? []).filter((k) => !claimed.has(k));
  if (fadeKeys.length > 0) {
    const boundary = Math.min(t, durationMs);
    const fadeStart = Math.max(0, Math.min(boundary, durationMs - WB_TRACED_FADE_MS));
    // Phase B — the remainder keys are placement-scoped ("key::pathId");
    // resolve each key back to its asset through the scene's placements so
    // the emitted reveal_color event keeps the library address AND the
    // instance address.
    const keyToAsset = new Map(scene.placements.map((pl) => [placementKey(pl), pl.assetId]));
    for (const key of fadeKeys) {
      const sep = key.indexOf("::");
      const instanceKey = key.slice(0, sep);
      const assetId = keyToAsset.get(instanceKey) ?? instanceKey;
      events.push({
        type: "reveal_color",
        assetId,
        ...(instanceKey === assetId ? {} : { placementId: instanceKey }),
        pathId: key.slice(sep + 2),
        startMs: Math.round(fadeStart),
        durationMs: WB_TRACED_FADE_MS,
      });
    }
  }
  return events.sort((a, b) => a.startMs - b.startMs);
}

// ---------------------------------------------------------------------------
// P0 — the traced-placement cap split (the one source the schedulers AND
// both surfaces read; one derivation, so the fade keys the setup pre-hides
// are byte-identical to the keys the scheduler excludes).
// ---------------------------------------------------------------------------

/** The draw window (the fill law's envelope) — extracted so the split
 * below computes the SAME window scheduleScene schedules inside. */
/** A-contract — `holdMs` is the scene's authored readability hold
 *  (sceneHoldMs); ABSENT argument = the house default (byte-identical). */
export function drawWindow(
  durationMs: number,
  anchors?: WordAnchors,
  holdMs: number = HOLD_END_MS
): { startMs: number; endMs: number } {
  const spoken = anchorEnvelope(anchors, durationMs);
  return {
    startMs: spoken ? spoken.startMs : LEAD_IN_MS,
    endMs: spoken ? spoken.endMs : durationMs - holdMs,
  };
}

export interface TracedPlacementSplit {
  /** placement key → the path ids allowed to DRAW (first-cap, draw order);
   *  the legacy key IS the assetId. */
  allowed: Map<string, Set<string>>;
  /** "key::pathId" keys the boundary fade reveals. */
  remainder: string[];
}

/** The cap split for one scene's traced placements: assets tagged
 * "traced" draw at most tracedCapForWindow(window) strokes PER PLACEMENT
 * (Phase B: per placement INSTANCE — two placements of one traced asset
 * each draw their own cap; the legacy single placement behaves
 * identically). The rest are the fade remainder. Returns null when no
 * traced placement overflows — every caller takes the byte-for-byte
 * legacy path (the fallback law). PURE + deterministic. */
export function tracedSplitForScene(
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  assetTags: ReadonlyMap<string, readonly string[]> | undefined,
  durationMs: number,
  anchors?: WordAnchors
): TracedPlacementSplit | null {
  const win = drawWindow(durationMs, anchors, sceneHoldMs(scene));
  const winMs = Math.max(1200, win.endMs - win.startMs);
  const capped = scene.placements.filter(
    (pl) => assetTags?.get(pl.assetId)?.includes("traced") ?? false
  );
  if (capped.length === 0) return null;
  const allowed = new Map<string, Set<string>>();
  const remainder: string[] = [];
  for (const pl of capped) {
    const key = placementKey(pl);
    const geo = geometry.get(pl.assetId);
    if (!geo) continue;
    const cap = tracedCapForWindow(winMs);
    const keep = new Set<string>();
    let n = 0;
    for (const pathId of geo.paths.keys()) {
      if (n < cap) {
        keep.add(pathId);
        n++;
      } else {
        remainder.push(`${key}::${pathId}`);
      }
    }
    allowed.set(key, keep);
  }
  if (remainder.length === 0) return null; // every traced asset fits the window
  return { allowed, remainder };
}

// Filled by assets.ts at module init (the asset library is static data —
// the pure scheduler needs its text lengths without touching markup).
export const TEXT_IDS_BY_ASSET = new Map<string, string[]>();
export const TEXT_CHARS_BY_ID = new Map<string, number>();

// W8 — filled by assets.ts at module init (the SAME injection law as the
// text registries above): asset id → viewBox dims, the pure eraser wipe's
// bounds input (the carried-ink union box needs each carried asset's own
// size; the scheduler cannot touch markup to measure it).
export const ASSET_SIZES_BY_ID = new Map<string, { w: number; h: number }>();

// ---------------------------------------------------------------------------
// The frame plan
// ---------------------------------------------------------------------------

/** WB-03B §6 — the hand's MEASURABLE phase (the state machine the spec
 *  names). Shipped in the payload ONLY when the `connectedPenFlow` law is
 *  on (additive: JSON.stringify drops the absent key — legacy payloads are
 *  byte-identical). The vocabulary: ENTER APPROACH CONTACT DRAW LIFT
 *  TRAVEL CONTACT DRAW LIFT EXIT HIDDEN. */
export type HandPhase = "enter" | "approach" | "contact" | "draw" | "lift" | "travel" | "exit" | "hidden";

export interface FrameHandState {
  visible: boolean;
  /** Scene-space point of the pen tip. */
  x: number;
  y: number;
  /** Pen rotation (radians) — path tangent + placement rotation. */
  angle: number;
  /** W7 — the pose: which hand sub-asset the page shows (write/draw ride
   *  the style hand; point/circle ride hand-point; rest rides hand-rest). */
  pose: HandPose;
  /** W7 — per-frame scale multiplier (the pen-lift breathe; 1 = none).
   *  The applier multiplies it with the project's hand.scale. */
  scale: number;
  /** The quality-profile tier (spec P0): the FINAL wrist rotation in
   *  degrees the applier applies (base + pose-family lean). Present only
   *  when the project's quality laws enable poseFamilies — the applier
   *  falls back to its own damped-lean arithmetic when absent (and
   *  JSON.stringify drops the key, so the legacy payload is byte-identical). */
  tiltDeg?: number;
  /** WB-03B §6 — the measurable hand phase. Present only when the
   *  connectedPenFlow law is on (the same additive-absent discipline). */
  phase?: HandPhase;
}

export interface FrameCameraState {
  cx: number;
  cy: number;
  scale: number;
}

export interface FrameState {
  /** Scene-relative time (ms). */
  tMs: number;
  /** pathId → draw progress 0..1, keyed "placementKey::pathId" (Phase B —
   *  the legacy key IS the assetId; repeated instances own separate keys). */
  draws: Map<string, number>;
  /** textId → write progress 0..1, keyed "placementKey::text:textId". */
  texts: Map<string, number>;
  /** placementKey (+'::'+pathId) → color reveal progress 0..1. */
  colors: Map<string, number>;
  /** placementKey → animated placement (move_object applied). */
  placements: Map<string, Placement>;
  /** W6 — the carried-ink layer (null = clean scene, no carry). The
   *  carried ink rides the SAME maps above (injected fully drawn), so the
   *  page's one applier needs no second machinery. */
  carried: CarriedFrameLayer | null;
  hand: FrameHandState;
  camera: FrameCameraState;
  /** The quality-profile tier (spec step 1): the applier's premium law
   *  flags. Present ONLY when the project's quality laws enable them —
   *  JSON.stringify drops the absent key, so the legacy payload (and the
   *  frozen fixtures) stay byte-identical. */
  quality?: { pressure: boolean };
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** The permanent gentle camera drift (a two-axis Lissajous, PURE and
 *  deterministic). Whiteboard ink growth is spatially tiny — a stroke
 *  extending one pixel per frame reads as a frozen frame to the house QC
 *  lenses, which are calibrated on cinematic FULL-FRAME motion (the slides
 *  mode survives them via constant zoompan). The drift keeps every frame
 *  alive; it swells ×3 while the canvas is still empty (the scene-open
 *  receipts: the freeze runs sat exactly on thin-ink scene starts) and
 *  settles to ±32px once the drawing is established. */
export function cameraDrift(tMs: number): { dx: number; dy: number } {
  const settle = 1 + 2 * Math.max(0, 1 - tMs / 4500);
  return {
    dx: 32 * settle * Math.sin((2 * Math.PI * tMs) / 3400),
    dy: 22 * settle * Math.sin((2 * Math.PI * tMs) / 5300 + 1.3),
  };
}

/** The DIRECTED lane's motion floor (W5). The QC lenses are calibrated on
 *  FULL-FRAME motion — a static camera starves them even while strokes
 *  draw (the W5 proof receipts: a fully-static directed camera failed
 *  frozen-frames at thin-ink stretches; a slower breath starved the
 *  noise floor at 0.3px/frame). So the motion floor is the SAME
 *  calibrated Lissajous the fallback uses — but its MEANING differs by
 *  lane: for a cameraless scene it is the blind absolute wander; for a
 *  keyed scene it is CONTENT-ANCHORED — it breathes around whatever the
 *  director framed (the keys lead, the floor follows). The demotion is
 *  real in the only sense that matters: the camera now goes where the
 *  CONTENT says, and the calibrated micro-motion can no longer wander
 *  away from it. */
export function directedBreath(tMs: number): { dx: number; dy: number } {
  return cameraDrift(tMs);
}

/** Interpolate the camera at scene time t (ms). S68: the empty-camera
 *  fallback centers on the PROJECT's own dimensions — the hardcoded 16:9
 *  center (960, 540) put a 9:16 board's viewport at its right edge (cx 960
 *  of a 1080-wide canvas). The validator leaves cameraless docs EMPTY and
 *  this fallback covers them, so stored docs and in-memory scenes agree.
 *
 *  W5 — the drift demotion (landed in the same slice as the director,
 *  camera-director.ts): the permanent Lissajous drift is the
 *  NO-CAMERA-KEYS fallback ONLY. A scene carrying camera keys — the
 *  content-driven director's or the author's — rides them with NO drift:
 *  the content decides where the camera looks. A cameraless scene keeps
 *  today's behavior byte-for-byte (the W1 baseline pin: the drift is
 *  load-bearing for the QC frozen-frame/static-shot lenses). */
export function cameraAt(
  scene: WhiteboardScene,
  width: number,
  height: number,
  tMs: number,
  keysOverride?: CameraEvent[]
): FrameCameraState {
  // G2 — the EFFECTIVE keys: an override (the render/editor seam's
  // effectiveCameraKeys) replaces the doc's own keys when provided;
  // absent → the doc's keys, byte-for-byte today's behavior. The
  // drift-vs-breath lane follows the EFFECTIVE set: directed keys are
  // KEYED scenes (content-anchored breath), an empty effective set is the
  // cameraless fallback (blind drift).
  const effective = keysOverride ?? scene.camera;
  const keys = effective.length > 0
    ? effective
    : [{ cx: width / 2, cy: height / 2, scale: 1, startMs: 0, durationMs: 0 }];
  let state = { cx: keys[0].cx, cy: keys[0].cy, scale: keys[0].scale };
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (tMs < k.startMs) break;
    const prev = keys[i - 1];
    const span = Math.max(1, k.durationMs);
    const u = Math.max(0, Math.min(1, (tMs - k.startMs) / span));
    const e = easeInOut(u);
    state = {
      cx: prev.cx + (k.cx - prev.cx) * e,
      cy: prev.cy + (k.cy - prev.cy) * e,
      scale: prev.scale + (k.scale - prev.scale) * e,
    };
  }
  if (effective.length === 0) {
    const drift = cameraDrift(tMs);
    return { cx: state.cx + drift.dx, cy: state.cy + drift.dy, scale: state.scale };
  }
  // W5: a keyed scene rides the DIRECTED lane's own motion floor — the
  // breathing around the content framing (NOT the fallback drift).
  const breath = directedBreath(tMs);
  return { cx: state.cx + breath.dx, cy: state.cy + breath.dy, scale: state.scale };
}

// ---------------------------------------------------------------------------
// W6 — the carried-ink layer (S120 §3): a continuous scene inherits the
// previous scene's ink as DATA — the carry plan is resolved from the
// PREVIOUS SCENE's placements (move_object applied at its end clock) and
// rides the SAME frame maps the scene's own strokes use (draws/texts/
// colors), so the page's one applier carries it with zero new machinery.
// ---------------------------------------------------------------------------

/** The carried ink PLAN for one scene (fixed for the scene's duration). */
export interface CarriedInkPlan {
  /** Carried placements keyed by their PLACEMENT identity (Phase B — the
   *  legacy key IS the assetId; a carried placement cannot be re-placed
   *  under its own key — the validator pins that), each resolved to its
   *  END-OF-PREVIOUS-SCENE placement. */
  placements: Map<string, Placement>;
  /** Phase B — the carried key → the library assetId (the geometry/text
   *  lookups the frame injection rides; the legacy key IS the assetId, so
   *  stored plans and the wire payload stay unchanged). */
  assetIds: Map<string, string>;
  /** The previous scene's reveal_color state at ITS end clock (key →
   *  progress), so fills carry AS SEEN. */
  colors: Map<string, number>;
  exit: BoardExit;
  transitionMs: number;
}

/** The shared exit state, precomputed per frame (the applier stays dumb). */
export interface CarriedExitState {
  /** fade: 1 → 0. */
  opacity: number;
  /** erase: the un-draw progress 0 → 1 (the dash law runs backwards). */
  erase: number;
  /** pan-away offset in scene units (dx negative = off the left edge). */
  dx: number;
  dy: number;
}

/** The carried layer of one frame (null = this scene carries nothing). */
export interface CarriedFrameLayer {
  placements: Map<string, Placement>;
  exit: CarriedExitState;
}

/** pan-away slides the layer by this multiple of the board width — two
 *  widths clear any sane placement (content fully on-board, the studio's
 *  and planner's invariant) without needing geometry at exit time. */
const PAN_AWAY_BOARD_WIDTHS = 2;

/**
 * Resolve what scene K+1 inherits from scene K, PURE. `prevDurationMs` is
 * the clock the previous scene actually ran (the estimator's clamped
 * value — the same one the render loop and the editor preview use).
 * Returns null for clean boards (the caller schedules exactly as before).
 */
export function resolveCarriedInk(
  prev: WhiteboardScene,
  prevDurationMs: number,
  board: BoardPolicy
): CarriedInkPlan | null {
  if (board.mode !== "continuous") return null;
  const wanted =
    board.carryPlacements && board.carryPlacements.length > 0
      ? new Set(board.carryPlacements)
      : null; // null = every placement carries
  // Phase B — the wanted set matches PLACEMENT IDENTITY first (a
  // placementId), falling back to the assetId (the legacy grammar). The
  // carried plan is keyed by each carried placement's identity.
  const isWanted = (pl: WhiteboardAssetPlacement): boolean =>
    wanted === null || wanted.has(placementKey(pl)) || wanted.has(pl.assetId);
  const placements = new Map<string, Placement>();
  const assetIds = new Map<string, string>();
  for (const pl of prev.placements) {
    if (!isWanted(pl)) continue;
    // The END-OF-PREVIOUS-SCENE placement: move_object runs to completion
    // (placementAt clamps progress at the scene's own clock).
    placements.set(placementKey(pl), placementAt(prev, pl, prevDurationMs));
    assetIds.set(placementKey(pl), pl.assetId);
  }
  const colors = new Map<string, number>();
  for (const e of prev.animations) {
    if (e.type !== "reveal_color") continue;
    const p = Math.max(0, Math.min(1, (prevDurationMs - e.startMs) / e.durationMs));
    if (p <= 0) continue;
    if (wanted && !wanted.has(eventPlacementKey(e)) && !wanted.has(e.assetId)) continue;
    colors.set(`${eventPlacementKey(e)}${e.pathId ? "::" + e.pathId : ""}`, p);
  }
  return {
    placements,
    assetIds,
    colors,
    exit: board.exit ?? "keep",
    transitionMs: board.transitionMs ?? BOARD_EXIT_DEFAULT_MS,
  };
}

// ---------------------------------------------------------------------------
// W8 — the eraser choreography. The blind review's finding: a carried-ink
// board-clear (BoardExit "erase") un-drew the ink through the dash law
// with NO agent performing it — the hand ignored the wipe entirely (or,
// before W7, vanished). The genuine engine's answer: during the erase
// window the hand HOLDS THE DUSTER and wipes the exact area it is
// clearing — a deterministic three-row zigzag over the carried ink's
// union box, entering from below-right (picking the duster up), and
// handing off to the pen's first-stroke start point at the window's end
// (joint-continuous with handAt's glide-in, no teleport).
//
// PURE + deterministic: same carried plan + clock + board dims →
// byte-identical state. The wipe drives NO ink — the dash law owns the
// un-draw (lockstep applies to laid ink; the wipe is the area agent).
// ---------------------------------------------------------------------------
export const ERASER_WIPE_PASSES = 3;
export const ERASER_WIPE_MARGIN = 90;
export const ERASER_ENTRY_SPAN = 0.15;
export const ERASER_EXIT_SPAN = 0.08;

/** The wipe's state at scene time t, or null outside the erase window /
 *  when the board is not erasing. `handoff` is the pen's first-stroke
 *  start point (the exit phase eases toward it) — null when the scene has
 *  no pen work (the duster exits the way it entered). */
export function eraserWipeAt(
  carried: CarriedInkPlan,
  tMs: number,
  width: number,
  height: number,
  handoff: { x: number; y: number } | null
): FrameHandState | null {
  if (carried.exit !== "erase") return null;
  const windowMs = Math.max(1, carried.transitionMs);
  if (tMs < 0 || tMs > windowMs) return null;
  // The carried ink's union box (placement origin + the asset's registered
  // viewBox dims; an unregistered size falls back to a 240-unit square at
  // the origin — deterministic, and the house library always registers).
  let lo = { x: Infinity, y: Infinity };
  let hi = { x: -Infinity, y: -Infinity };
  for (const [key, pl] of carried.placements) {
    const size = ASSET_SIZES_BY_ID.get(carried.assetIds.get(key) ?? key) ?? { w: 240, h: 240 };
    const x0 = pl.x;
    const y0 = pl.y;
    const x1 = pl.x + size.w * pl.scale;
    const y1 = pl.y + size.h * pl.scale;
    lo = { x: Math.min(lo.x, x0), y: Math.min(lo.y, y0) };
    hi = { x: Math.max(hi.x, x1), y: Math.max(hi.y, y1) };
  }
  if (!Number.isFinite(lo.x)) return null;
  const left = Math.max(0, lo.x - ERASER_WIPE_MARGIN);
  const right = Math.min(width, hi.x + ERASER_WIPE_MARGIN);
  const top = Math.max(0, lo.y - ERASER_WIPE_MARGIN);
  const bottom = Math.min(height, hi.y + ERASER_WIPE_MARGIN);
  const rowH = (bottom - top) / ERASER_WIPE_PASSES;
  // The sweep spans: entry (pick up the duster) → 3 rows with the vertical
  // connectors → exit (hand off toward the pen / leave). Normalized spans.
  const innerSpan = (1 - ERASER_ENTRY_SPAN - ERASER_EXIT_SPAN) / (ERASER_WIPE_PASSES * 2 - 1);
  const rowY = (i: number): number => top + rowH * (i + 0.5);
  const entry = { x: Math.min(width - 40, right + 220), y: Math.min(height - 40, bottom + 140) };
  type Way = { x: number; y: number; dir: -1 | 0 | 1 };
  const ways: Way[] = [];
  ways.push({ x: right, y: rowY(0), dir: -1 }); // entry ends at row-0's right edge
  for (let i = 0; i < ERASER_WIPE_PASSES; i++) {
    const toLeft = i % 2 === 0; // row 0 sweeps right→left, then zigzags
    ways.push({ x: toLeft ? left : right, y: rowY(i), dir: toLeft ? -1 : 1 });
    if (i + 1 < ERASER_WIPE_PASSES) ways.push({ x: toLeft ? left : right, y: rowY(i + 1), dir: 0 });
  }
  const u = Math.max(0, Math.min(1, tMs / windowMs));
  const at = (spanStart: number, spanEnd: number, a: Way, b: Way, lift = false): Way => {
    const g = easeInOut(Math.max(0, Math.min(1, (u - spanStart) / (spanEnd - spanStart))));
    const base = { x: a.x + (b.x - a.x) * g, y: a.y + (b.y - a.y) * g, dir: g >= 0.5 ? b.dir : a.dir };
    return lift ? { ...base, y: base.y - HAND_TRAVEL_LIFT * Math.sin(Math.PI * g) } : base;
  };
  let pos: Way;
  let angle = 0;
  if (u < ERASER_ENTRY_SPAN) {
    pos = at(0, ERASER_ENTRY_SPAN, { ...entry, dir: 0 }, ways[0], true);
  } else if (u >= 1 - ERASER_EXIT_SPAN) {
    const from = ways[ways.length - 1];
    const to: Way = handoff ? { x: handoff.x, y: handoff.y, dir: 0 } : { ...entry, dir: 0 };
    pos = at(1 - ERASER_EXIT_SPAN, 1, from, to, true);
  } else {
    const inner = u - ERASER_ENTRY_SPAN;
    const spanIdx = Math.min(ways.length - 2, Math.floor(inner / innerSpan));
    pos = at(
      ERASER_ENTRY_SPAN + spanIdx * innerSpan,
      ERASER_ENTRY_SPAN + (spanIdx + 1) * innerSpan,
      ways[spanIdx],
      ways[spanIdx + 1],
      ways[spanIdx + 1].dir === 0 // the vertical connectors lift the duster
    );
  }
  // The duster tilts INTO its sweep (a real wipe leans into the stroke);
  // the verticals keep the previous tilt (dir 0).
  angle = pos.dir === 0 ? angle : pos.dir * 0.05;
  return {
    visible: true,
    x: pos.x,
    y: pos.y,
    angle,
    pose: "erase",
    scale: 1,
  };
}

/**
 * The exit state at scene time t (PURE, deterministic, continuous at both
 * joints): fade unweights opacity, erase un-draws (dashoffset runs from 0
 * back to each stroke's length — the ink retreats along the stroke),
 * pan-away slides the layer off the left edge. All eased with the SAME
 * easeInOut the camera and move_object ride — one easing vocabulary.
 */
export function carriedExitAt(
  plan: CarriedInkPlan,
  width: number,
  tMs: number
): CarriedExitState {
  if (plan.exit === "keep") return { opacity: 1, erase: 0, dx: 0, dy: 0 };
  const u = Math.max(0, Math.min(1, tMs / Math.max(1, plan.transitionMs)));
  if (u >= 1) {
    switch (plan.exit) {
      case "fade": return { opacity: 0, erase: 0, dx: 0, dy: 0 };
      case "erase": return { opacity: 1, erase: 1, dx: 0, dy: 0 };
      default: return { opacity: 1, erase: 0, dx: -width * PAN_AWAY_BOARD_WIDTHS, dy: 0 };
    }
  }
  const e = easeInOut(u);
  switch (plan.exit) {
    case "fade": return { opacity: 1 - e, erase: 0, dx: 0, dy: 0 };
    case "erase": return { opacity: 1, erase: e, dx: 0, dy: 0 };
    default: return { opacity: 1, erase: 0, dx: -width * PAN_AWAY_BOARD_WIDTHS * e, dy: 0 };
  }
}

/** Placement at time t with move_object animations applied. Phase B —
 *  `pl` is the PLACEMENT INSTANCE (the move_object match is on the event's
 *  placement address: explicit placementId, else the assetId — the legacy
 *  match). */
export function placementAt(
  scene: WhiteboardScene,
  pl: WhiteboardAssetPlacement,
  tMs: number
): Placement {
  const key = placementKey(pl);
  let out = { ...pl.placement };
  for (const e of scene.animations) {
    if (e.type !== "move_object" || eventPlacementKey(e) !== key) continue;
    const u = Math.max(0, Math.min(1, (tMs - e.startMs) / e.durationMs));
    if (u <= 0) continue;
    const w = easeInOut(u);
    out = {
      x: out.x + (e.to.x - out.x) * w,
      y: out.y + (e.to.y - out.y) * w,
      scale: out.scale + (e.to.scale - out.scale) * w,
      rotateDeg: out.rotateDeg + (e.to.rotateDeg - out.rotateDeg) * w,
    };
  }
  return out;
}

/** The pen state at time t: follow the ACTIVE stroke; glide in before the
 *  first stroke; TRAVEL between strokes (W7 — the hand follows the path
 *  between a stroke's end and the next stroke's start instead of vanish-
 *  reappear: an eased lerp with a pen-lift bump, bounded by the two
 *  endpoints by construction); rest (wobbling) after the last. The S64
 *  freeze receipts: a hidden pen leaves stretches pixel-identical and the
 *  QC frozen-frames lens fires.
 *
 *  W7 poses: selected by the W3 role metadata of the target stroke
 *  (label → write, arrow → point, emphasis → circle, else draw; text
 *  targets write) — `roles` maps assetId → AssetRole (the library build).
 *  Determinism: same events + roles, byte-identical state. */
// ---------------------------------------------------------------------------
// The PREMIUM HAND LAWS (the VideoScribe/Doodly-standards spec, P0): stable
// tangent estimation, pose-family wrist response, phased pen-up travel,
// ink-aware parking and payload-safe occlusion. Every law is OFF unless the
// project's quality profile enables it (resolveQualityLaws) — the legacy
// frame plan is byte-identical with the laws absent.
// ---------------------------------------------------------------------------

/** A scene-space rectangle (the payload/ink bounds vocabulary). */
export interface WbRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The stable-tangent law: the hand's orientation follows the LOCAL path
 *  tangent estimated over a small ARC-LENGTH neighborhood (not the single
 *  noisy chord sampleAtLength returns), with the neighborhood SHRUNK near
 *  corners (a deliberate direction change must not be smoothed away).
 *  Also returns the neighborhood's curvature (the half-chord direction
 *  change, degrees) — the pose-family selector's input. PURE. */
export const STABLE_TANGENT_NEIGHBORHOOD = {
  minUnits: 10,
  maxUnits: 34,
  cornerDeg: 42,
} as const;

export interface StableTangent {
  angle: number;
  curvatureDeg: number;
}

export function stableStrokeAngle(segs: PathSegment[], atLen: number): StableTangent {
  const total = totalLength(segs);
  const t = Math.max(0, Math.min(total, Number.isFinite(atLen) ? atLen : 0));
  let d = Math.min(STABLE_TANGENT_NEIGHBORHOOD.maxUnits, Math.max(STABLE_TANGENT_NEIGHBORHOOD.minUnits, total * 0.05));
  const here = sampleAtLength(segs, t);
  const behind = sampleAtLength(segs, Math.max(0, t - d));
  const ahead = sampleAtLength(segs, Math.min(total, t + d));
  const a1 = Math.atan2(here.point.y - behind.point.y, here.point.x - behind.point.x);
  const a2 = Math.atan2(ahead.point.y - here.point.y, ahead.point.x - here.point.x);
  let da = Math.abs(a2 - a1);
  if (da > Math.PI) da = Math.PI * 2 - da;
  const curvatureDeg = Math.round(((da * 180) / Math.PI) * 10) / 10;
  // A corner: shrink the neighborhood so the deliberate direction change
  // is not averaged away (the spec's reduce-smoothing-near-corners law).
  if (curvatureDeg > STABLE_TANGENT_NEIGHBORHOOD.cornerDeg) {
    d = Math.max(STABLE_TANGENT_NEIGHBORHOOD.minUnits, d / 3);
  }
  const b2 = sampleAtLength(segs, Math.max(0, t - d));
  const ah2 = sampleAtLength(segs, Math.min(total, t + d));
  return {
    angle: Math.atan2(ah2.point.y - b2.point.y, ah2.point.x - b2.point.x),
    curvatureDeg,
  };
}

/** The pose-FAMILY law (spec P0): the wrist response is selected from the
 *  tangent's orientation class + curvature, not one global gain — a
 *  horizontal stroke may lean further than a tight arc without reading
 *  mechanical. The v1 art library exposes one tool silhouette per pose
 *  (the HAND_TIPS seam in assets.ts is reserved for art-level families),
 *  so v1 families modulate the WRIST RESPONSE (gain/clamp) — a visible,
 *  deterministic behavior change that never rotates a single bitmap
 *  through every direction. */
export const HAND_POSE_FAMILIES = {
  horizontal: { gain: 0.45, maxDeg: 30 },
  vertical: { gain: 0.25, maxDeg: 18 },
  diagonal: { gain: 0.35, maxDeg: 24 },
  tight: { gain: 0.15, maxDeg: 12 },
} as const;

export type HandPoseFamily = keyof typeof HAND_POSE_FAMILIES;

export function handPoseFamily(angleDeg: number, curvatureDeg: number): HandPoseFamily {
  if (curvatureDeg >= 40) return "tight";
  const a = (((Number.isFinite(angleDeg) ? angleDeg : 0) % 180) + 180) % 180;
  const devH = Math.min(a, 180 - a); // 0 = horizontal, 90 = vertical
  if (devH <= 30) return "horizontal";
  if (Math.abs(devH - 90) <= 30) return "vertical";
  return "diagonal";
}

/** The premium wrist rotation (degrees) for one frame state — the value
 *  the applier consumes verbatim when `FrameHandState.tiltDeg` ships
 *  (the payload carries the plan's number; no second formula in the page).
 *  Parked/eraser hands keep the aesthetic base — a parked hand does not
 *  lean into a stroke it is not making. PURE + exported for the unit pins. */
export function premiumHandTilt(angleRad: number, curvatureDeg: number, pose: HandPose): number {
  const rad = Number.isFinite(angleRad) ? angleRad : 0;
  if (pose === "rest" || pose === "erase") return HAND_TILT_BASE_DEG;
  // WB-03B §7 — the WRAP-SAFE sway. The raw-heading lean (deg · gain) spun
  // the wrist 2·maxDeg at every ±180° tangent wrap — a circular guide read
  // as a wrist spin, exactly the §7 defect ("a human hand does not rotate
  // through 360 degrees because the marker follows a circular path"). The
  // sway rides the stroke's DIAGONAL TENDENCY instead: a smooth 2θ
  // sinusoid — continuous around the full circle, zero on both axes, ±90
  // on the diagonals — so the wrist sways with the direction's slant and
  // NEVER rotates past the family clamp. The family table still selects
  // gain/clamp (horizontal strokes lean further than tight arcs).
  const deg = rad * (180 / Math.PI);
  const swayDeg = 90 * Math.sin(2 * rad);
  const f = HAND_POSE_FAMILIES[handPoseFamily(deg, curvatureDeg)];
  return HAND_TILT_BASE_DEG + Math.max(-f.maxDeg, Math.min(f.maxDeg, swayDeg * f.gain));
}

/** The phased pen-up travel law (spec P0): anticipation lift → eased arc
 *  travel → braking (the ease's deceleration half) → settle into the next
 *  stroke. Endpoints EXACT (u=0 → `from`, u=1 → `to`); every phase joint
 *  is value-continuous; short moves compress the phases and halve the
 *  lift (the direct route stays, acceleration and braking stay). `bulge`
 *  is the SIGNED lateral arc amplitude (0 = the direct route). PURE. */
export const HAND_TRAVEL_ANTICIPATE_FRAC = 0.2;
export const HAND_TRAVEL_SETTLE_FRAC = 0.22;

export interface TravelEndpoint {
  x: number;
  y: number;
  angle: number;
}

export interface PremiumTravelState {
  x: number;
  y: number;
  angle: number;
  lift: number;
  scaleBump: number;
}

export function interpolateWristTilt(from: number, to: number, u: number): number {
  // The rendered wrist is already bounded. Interpolating its angles directly
  // avoids a second oscillation when the unwrapped path tangent changes sign.
  const t = Math.min(1, Math.max(0, u));
  return from + (to - from) * t * t * (3 - 2 * t);
}

export function premiumTravelState(
  from: TravelEndpoint,
  to: TravelEndpoint,
  u: number,
  bulge = 0
): PremiumTravelState {
  const U = Math.max(0, Math.min(1, Number.isFinite(u) ? u : 0));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const short = dist < 60;
  const liftMax = short ? HAND_TRAVEL_LIFT * 0.5 : HAND_TRAVEL_LIFT;
  const A = short ? 0.15 : HAND_TRAVEL_ANTICIPATE_FRAC;
  const B = short ? 0.85 : 1 - HAND_TRAVEL_SETTLE_FRAC;
  let dAngle = (to.angle - from.angle) % (Math.PI * 2);
  if (dAngle > Math.PI) dAngle -= Math.PI * 2;
  if (dAngle < -Math.PI) dAngle += Math.PI * 2;
  let x: number;
  let y: number;
  let lift: number;
  let g: number;
  if (U < A) {
    // Anticipation: the pen LIFTS at the origin (ease-out rise) before it
    // moves — the spec's "small lift or anticipation".
    const k = U / A;
    lift = liftMax * (1 - (1 - k) * (1 - k));
    x = from.x;
    y = from.y;
    g = 0;
  } else if (U < B) {
    // The eased arc: easeInOut travel + the sine lateral bulge (zero at
    // both phase joints — the arc never displaces the endpoints).
    const v = (U - A) / (B - A);
    g = easeInOut(v);
    const arc = Math.sin(Math.PI * v);
    const px = dist > 0 ? -dy / dist : 0;
    const py = dist > 0 ? dx / dist : 0;
    x = from.x + dx * g + px * bulge * arc;
    y = from.y + dy * g + py * bulge * arc;
    lift = liftMax * (1 + (short ? 0.1 : 0.25) * arc);
  } else {
    // Settle: the tip holds the target while the lift decays — the hand
    // arrives BEFORE the stroke starts, touching down as the stroke begins.
    const w = (U - B) / (1 - B);
    lift = liftMax * (1 - w) * (1 - w);
    x = to.x;
    y = to.y;
    g = 1;
  }
  return {
    x,
    y,
    angle: from.angle + dAngle * g,
    lift,
    scaleBump: HAND_TRAVEL_SCALE_BUMP * (lift / HAND_TRAVEL_LIFT),
  };
}

/** The payload-detour law (spec P0 — payload-safe occlusion): when the
 *  straight pen-up route would cross a freshly revealed payload rectangle
 *  (a key word, a mark), the travel takes a lateral arc AWAY from the
 *  rect's center. Moves too short to detour keep the direct route (a
 *  brief crossing beats a teleport). PURE + deterministic. */
export const PAYLOAD_CLEAR_PAD = 24;
export const PAYLOAD_DETOUR_MIN_UNITS = 40;
export function payloadDetourBulge(from: TravelEndpoint, to: TravelEndpoint, rects: WbRect[]): number {
  if (rects.length === 0) return 0;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < PAYLOAD_DETOUR_MIN_UNITS) return 0;
  const px = -dy / dist;
  const py = dx / dist;
  let hit = false;
  let sign = 0;
  for (const r of rects) {
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const x = from.x + dx * t;
      const y = from.y + dy * t;
      if (x > r.x0 - PAYLOAD_CLEAR_PAD && x < r.x1 + PAYLOAD_CLEAR_PAD && y > r.y0 - PAYLOAD_CLEAR_PAD && y < r.y1 + PAYLOAD_CLEAR_PAD) {
        hit = true;
        const cx = (r.x0 + r.x1) / 2;
        const cy = (r.y0 + r.y1) / 2;
        sign += (x - cx) * px + (y - cy) * py >= 0 ? 1 : -1;
        break;
      }
    }
  }
  if (!hit) return 0;
  const amp = Math.min(90, Math.max(40, dist * 0.12));
  return (sign >= 0 ? 1 : -1) * amp;
}

/** The ink-aware park law (spec P0): the tail park point clears the
 *  finished-ink bounds AND every payload rectangle; the four park
 *  quadrants are tried in a deterministic order when the default is
 *  blocked, and the default wins when every quadrant is blocked (honest
 *  best effort — no teleport, no off-board park). PURE. */
export const HAND_PARK_CLEAR_PAD = 40;
export function handParkPointAvoiding(
  end: { x: number; y: number },
  width: number,
  height: number,
  avoid: WbRect[]
): { x: number; y: number } {
  const base = handParkPoint(end, width, height);
  if (avoid.length === 0) return base;
  const clear = (p: { x: number; y: number }): boolean =>
    !avoid.some(
      (r) =>
        p.x > r.x0 - HAND_PARK_CLEAR_PAD &&
        p.x < r.x1 + HAND_PARK_CLEAR_PAD &&
        p.y > r.y0 - HAND_PARK_CLEAR_PAD &&
        p.y < r.y1 + HAND_PARK_CLEAR_PAD
    );
  if (clear(base)) return base;
  const candidates = [
    { dx: -HAND_PARK_OFFSET.dx, dy: HAND_PARK_OFFSET.dy },
    { dx: HAND_PARK_OFFSET.dx, dy: -HAND_PARK_OFFSET.dy },
    { dx: -HAND_PARK_OFFSET.dx, dy: -HAND_PARK_OFFSET.dy },
  ];
  for (const c of candidates) {
    const p = {
      x: Math.min(Math.max(end.x + c.dx, HAND_PARK_MARGIN), width - HAND_PARK_MARGIN),
      y: Math.min(Math.max(end.y + c.dy, HAND_PARK_MARGIN), height - HAND_PARK_MARGIN),
    };
    if (clear(p)) return p;
  }
  return base;
}

// ---------------------------------------------------------------------------
// The ROLE PRESSURE PROFILES (spec P1 — make strokes feel authored): the
// page applier's premium width law. Each stroke role rides its own
// deterministic width curve — contours start lighter, breathe through the
// middle and taper near the end; technical arrows stay near-uniform;
// hatching and overdraws read narrower (a second pass of the same pen).
// THE applier embeds the same table (one table, two riders — the
// PEN_WIDTH_BREATHE mirror pattern), pinned together by the unit battery.
// Bounded: every multiplier stays inside [0.65, 1.35] — clean at 1080p.
// ---------------------------------------------------------------------------

export const PRESSURE_PROFILES = {
  outline: { base: 0.86, amp: 0.24, taper: 0.2 },
  label: { base: 0.82, amp: 0.18, taper: 0.06 },
  arrow: { base: 0.97, amp: 0.06, taper: 0 },
  emphasis: { base: 1.02, amp: 0.26, taper: 0.1 },
  fill: { base: 0.95, amp: 0.05, taper: 0 },
  hatch: { base: 0.75, amp: 0.05, taper: 0 },
  od: { base: 0.8, amp: 0.1, taper: 0.05 },
} as const;

export type PressureRole = keyof typeof PRESSURE_PROFILES;

export function pressureMultiplier(role: PressureRole, prog: number): number {
  const p = Number.isFinite(prog) ? Math.max(0, Math.min(1, prog)) : 0;
  const prof = PRESSURE_PROFILES[role] ?? PRESSURE_PROFILES.outline;
  const breathe = prof.base + prof.amp * Math.sin(Math.PI * p);
  return Math.round(breathe * (1 - prof.taper * p * p * p) * 1000) / 1000;
}

export function handAt(
  events: AnimationEvent[],
  scene: WhiteboardScene,
  geometry: Map<string, AssetGeometry>,
  tMs: number,
  roles?: Map<string, AssetRole>,
  dims?: { width: number; height: number },
  laws?: WhiteboardQualityLaws
): FrameHandState {
  const hidden: FrameHandState = { visible: false, x: 0, y: 0, angle: 0, pose: "rest", scale: 1 };
  // P5 — THE HAND PERMISSION LAW: the hand follows ONLY genuine progressive
  // draw paths. write_text events are BROWSER-TEXT WIPES (glyph-mode text
  // is converted to outline paths before extraction, so every write_text
  // that survives is a clip-rect reveal over a <text> node — the hand
  // riding it floated over text that reveals itself, positioned by a
  // CHARACTER-COUNT width model the mission explicitly forbids). The hand
  // is ABSENT for the whole browser-text wipe — as an ACTIVE pen competitor
  // AND as a non-pen occlusion window (a wipe in a pen gap is still a
  // wipe: the travel branch must not parade the hand across revealing
  // text). (Reveal timing keeps its own duration law — that is the wipe's
  // clock, not hand positioning.)
  type PenEvent = Extract<AnimationEvent, { type: "draw_path" }>;
  const pen: PenEvent[] = [];
  const nonPen: AnimationEvent[] = [];
  for (const e of events) {
    if (e.type === "draw_path") pen.push(e);
    else if (e.type === "write_text" || e.type === "reveal_color" || e.type === "move_object") nonPen.push(e);
  }
  if (pen.length === 0) return hidden;
  // P5 — the NON-PEN OCCLUSION WINDOWS: while a fill reveal (reveal_color)
  // or an object move (move_object) is ACTIVE, the hand is absent — the old
  // pen-up travel/park logic paraded the hand across artwork that was
  // revealing or sliding by other means. A pen stroke active in the SAME
  // frame still wins (the W8 lockstep law below is untouched).
  const nonPenActiveAt = (t: number): boolean =>
    nonPen.some((e) => t >= e.startMs && t < e.startMs + e.durationMs);
  // Chronological order for the gap scan (stable: startMs, then duration).
  const ordered = [...pen].sort((a, b) => a.startMs - b.startMs || a.durationMs - b.durationMs);
  // S139 — the tremble's per-stroke phase: the golden-angle ordinal of the
  // chronological order (stable across calls; the same events → the same
  // phase book, so the tremble never re-rolls between frames).

  const poseOf = (e: PenEvent): HandPose => {
    const role = roles?.get(e.assetId);
    if (role === "label") return "write";
    if (role === "arrow") return "point";
    if (role === "emphasis") return "circle";
    return "draw"; // outline, fill, and role-less assets
  };

  const ordinalOf = new Map<PenEvent, number>();
  ordered.forEach((e, i) => ordinalOf.set(e, i));

  // The premium helpers (spec P0) — every one is a no-op when its law
  // ---- is off; callers that omit `laws` never reach them.
  // WB-03B §5 — THE one progress mapping every consumer shares: the ink
  // front (frameAt's draws → dashoffset/reveal masks) and this hand ride
  // the same (stroke, role, law) → the lockstep law holds by construction.
  const velocityRoleFor = (e: PenEvent): StrokeVelocityRole => {
    const r = strokeVelocityRoleOf(e.pathId, roles?.get(e.assetId));
    return r === "fill" && !laws?.fillSweeps ? "outline" : r;
  };
  const progressOf = (e: PenEvent, rawP: number): number => {
    const p = Number.isFinite(rawP) ? Math.max(0, Math.min(1, rawP)) : 0;
    if (!laws?.naturalVelocity) return penProgress(p);
    const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
    if (!segs) return penProgress(p);
    return naturalStrokeProgress(segs, p, velocityRoleFor(e));
  };
  const phaseKey = (p: HandPhase): { phase: HandPhase } | Record<string, never> =>
    laws?.connectedPenFlow ? { phase: p } : {};
  const hiddenState = (): FrameHandState => ({ ...hidden, ...phaseKey("hidden") });
  const pathBBox = (segs: PathSegment[], base: Placement): WbRect | null => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const seg of segs) {
      for (const pt of seg.points) {
        const w = transformPoint(pt, base);
        if (w.x < x0) x0 = w.x;
        if (w.y < y0) y0 = w.y;
        if (w.x > x1) x1 = w.x;
        if (w.y > y1) y1 = w.y;
      }
    }
    if (!Number.isFinite(x0)) return null;
    return { x0, y0, x1, y1 };
  };
  // The PAYLOAD rectangles (spec P0 — payload-safe occlusion): the recently
  // completed ACCENT MARKS (emphasis-role strokes) — the semantic payloads
  // the hand must not hide at their reveal. Ink contours are incidental
  // and stay crossable. (The write_text branch rode the char-count width
  // model — dead with the P5 hand-permission law: the pen list is
  // draw_path-only, so written text never enters this scan.) PURE per
  // (events, tMs).
  const PAYLOAD_RECENT_MS = 3000;
  const payloadRectsBefore = (completedBefore: number): WbRect[] => {
    const rects: WbRect[] = [];
    for (const e of ordered) {
      const end = e.startMs + e.durationMs;
      if (end > completedBefore || end < completedBefore - PAYLOAD_RECENT_MS) continue;
      if (roles?.get(e.assetId) !== "emphasis") continue;
      const pl = scene.placements.find((p2) => placementKey(p2) === eventPlacementKey(e));
      const base = pl ? placementAt(scene, pl, tMs) : { x: 0, y: 0, scale: 1, rotateDeg: 0 };
      const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
      if (!segs) continue;
      const r = pathBBox(segs, base);
      if (r) rects.push(r);
    }
    return rects;
  };
  // The finished-ink bounds (the ink-aware park law's input): every stroke
  // path's transformed bbox, one rect per path (finer than a union).
  const inkBounds = (): WbRect[] => {
    const rects: WbRect[] = [];
    for (const e of ordered) {
      if (e.type !== "draw_path") continue;
      const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
      if (!segs) continue;
      const pl = scene.placements.find((p2) => placementKey(p2) === eventPlacementKey(e));
      const base = pl ? placementAt(scene, pl, tMs) : { x: 0, y: 0, scale: 1, rotateDeg: 0 };
      const r = pathBBox(segs, base);
      if (r) rects.push(r);
    }
    return rects;
  };

  // The pen-tip state on ONE stroke at progress p — the SAME evaluation the
  // active branch and the travel endpoints ride (one follow math).
  const strokePoint = (e: PenEvent, p: number): FrameHandState | null => {
    // Phase B — the event addresses its placement INSTANCE (explicit
    // placementId, else the assetId — the legacy match).
    const pl = scene.placements.find((p2) => placementKey(p2) === eventPlacementKey(e));
    const base = pl ? placementAt(scene, pl, tMs) : { x: 0, y: 0, scale: 1, rotateDeg: 0 };
    // P5 — the write_text branch (the character-count width model) is DEAD:
    // the pen list is draw_path-only, so this function's events are always
    // genuine strokes with real geometry. No char-count positioning exists
    // anywhere in the hand's path anymore.
    const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
    if (!segs) return null;
    const s = sampleAtLength(segs, p * totalLength(segs));
    // Premium (spec P0 — tangent-aware orientation): the angle rides the
    // STABLE arc-length neighborhood tangent (curvature-aware); legacy
    // keeps the raw chord sample. With the law off `tan` is null and
    // `angle === s.angle + rotation` — byte-identical.
    const tan = laws?.tangentOrientation ? stableStrokeAngle(segs, p * totalLength(segs)) : null;
    const angle = (tan ? tan.angle : s.angle) + (base.rotateDeg * Math.PI) / 180;
    const pt = transformPoint(s.point, base);
    // S139 — the micro-tremble rides the stroke's LOCAL normal (the hand
    // quivers across the line it is laying, amplitude zero at both ends,
    // phase owned by the stroke's ordinal). Applied after the placement
    // transform, using the SAME angle the hand pose consumes — one frame
    // of reference, no divergence.
    const off = handTrembleOffset(p, ordinalOf.get(e) ?? 0);
    return {
      visible: true,
      x: pt.x - Math.sin(angle) * off,
      y: pt.y + Math.cos(angle) * off,
      angle,
      pose: poseOf(e),
      scale: 1,
      // The premium wrist law: the FINAL rotation ships in the payload
      // (pose-family selected plan-side; the applier consumes the number).
      ...(laws?.poseFamilies ? { tiltDeg: premiumHandTilt(angle, tan?.curvatureDeg ?? 0, poseOf(e)) } : {}),
    };
  };

  // The ACTIVE stroke: the most recently started one with progress in [0,1).
  let active: PenEvent | null = null;
  for (const e of ordered) {
    const p = (tMs - e.startMs) / e.durationMs;
    if (p >= 0 && p < 1 && (!active || e.startMs >= active.startMs)) active = e;
  }

  const first = ordered[0];
  const last = pen.reduce((a, b) => (a.startMs + a.durationMs >= b.startMs + b.durationMs ? a : b));

  if (active) {
    // S139 — the hand rides the EASED progress (the same mapping the ink
    // front consumes — penProgress, or the WB-03B natural velocity LUT
    // when the law is on): the lockstep law survives every speed law —
    // the tip can never lead or trail the ink it lays down.
    const s = strokePoint(active, progressOf(active, (tMs - active.startMs) / active.durationMs));
    if (!s) return hiddenState();
    return { ...s, ...phaseKey("draw") };
  }

  // P5 — the NON-PEN OCCLUSION: no pen stroke is active and a fill reveal
  // or object move IS — the hand stands down (the mission's law: the hand
  // is absent during fill reveals and other non-pen events).
  if (nonPenActiveAt(tMs)) return hiddenState();

  // W7 — PEN-UP TRAVEL: the window between a stroke's end and the next
  // stroke's start (where the old plan hid the pen — the vanish-reappear
  // teleport). The hand crosses the gap on an eased line between the two
  // stroke endpoints, with a sine pen-lift bump (y up, slight scale) that
  // is ZERO at both joints — the tip never teleports, and the whole path
  // sits inside the two endpoints' bounding box minus the lift.
  for (let i = 0; i < ordered.length - 1; i++) {
    const a = ordered[i];
    const b = ordered[i + 1];
    const gapStart = a.startMs + a.durationMs;
    const gapEnd = b.startMs;
    if (gapEnd <= gapStart || tMs < gapStart || tMs >= gapEnd) continue;
    const from = strokePoint(a, 1);
    const to = strokePoint(b, 0);
    if (!from || !to) return hiddenState(); // degenerate geometry keeps the old mask
    const u = (tMs - gapStart) / (gapEnd - gapStart);
    const wrist = from.tiltDeg !== undefined && to.tiltDeg !== undefined
      ? { tiltDeg: interpolateWristTilt(from.tiltDeg, to.tiltDeg, u) }
      : {};
    // WB-03B §6 — CONNECTED-PEN FLOW: strokes that share a tip (the
    // junction within CONNECTED_TIP_EPS — the contours of one letterform,
    // the outline/fill seams of one shape) keep CONTACT: the pen never
    // lifts, the position holds the junction, the wrist eases from the
    // finished tangent to the next stroke's entry tangent. No
    // re-acceleration, no unnecessary hand movement between connected
    // strokes; the junction time still exists (the scheduler's gap) but
    // the hand spends it in contact, not in a hop.
    if (laws?.connectedPenFlow && Math.hypot(to.x - from.x, to.y - from.y) <= CONNECTED_TIP_EPS) {
      const g = easeInOut(Math.max(0, Math.min(1, u)));
      let dA = (to.angle - from.angle) % (Math.PI * 2);
      if (dA > Math.PI) dA -= Math.PI * 2;
      if (dA < -Math.PI) dA += Math.PI * 2;
      const pose = poseOf(b);
      return {
        visible: true,
        x: from.x + (to.x - from.x) * g,
        y: from.y + (to.y - from.y) * g,
        angle: from.angle + dA * g,
        pose,
        scale: 1,
        ...wrist,
        ...phaseKey("contact"),
      };
    }
    // Premium travel (spec P0 — eased pen-up travel + payload-safe
    // occlusion): anticipation lift → eased arc → braking → settle, with
    // a lateral detour when the straight route would cross a freshly
    // revealed payload rectangle. Legacy keeps the single-lift eased line.
    if (laws?.easedTravel || laws?.payloadOcclusion) {
      const rects = laws?.payloadOcclusion ? payloadRectsBefore(gapStart) : [];
      const bulge = laws?.payloadOcclusion ? payloadDetourBulge(from, to, rects) : 0;
      const t = premiumTravelState(from, to, u, bulge);
      const pose = poseOf(b);
      return {
        visible: true,
        x: t.x,
        y: t.y - t.lift,
        angle: t.angle,
        pose,
        scale: 1 + t.scaleBump,
        ...wrist,
        ...phaseKey(u < 0.5 ? "lift" : "travel"),
      };
    }
    const g = easeInOut(Math.max(0, Math.min(1, u)));
    const lift = Math.sin(Math.PI * u);
    // Shortest-path angle lerp (tangents can wrap ±π between strokes).
    let dAngle = (to.angle - from.angle) % (Math.PI * 2);
    if (dAngle > Math.PI) dAngle -= Math.PI * 2;
    if (dAngle < -Math.PI) dAngle += Math.PI * 2;
    return {
      visible: true,
      x: from.x + (to.x - from.x) * g,
      y: from.y + (to.y - from.y) * g - HAND_TRAVEL_LIFT * lift,
      angle: from.angle + dAngle * g,
      pose: poseOf(b), // the hand arrives holding the next stroke's tool
      scale: 1 + HAND_TRAVEL_SCALE_BUMP * lift,
      ...phaseKey(u < 0.5 ? "lift" : "travel"),
    };
  }

  if (tMs <= first.startMs) {
    const rest = strokePoint(first, 0);
    if (!rest) return hiddenState();
    if (first.startMs > 0) {
      // The pen ENTERS the frame fast and decelerates into the first
      // stroke (ease-out) — the scene-open receipt: a resting pen on an
      // empty canvas is indistinguishable from a frozen frame.
      // D7 — the entry clamps ride the REAL board (dims): the hardcoded
      // 1860/60 pair was the 1920-wide law and slightly off-path on
      // portrait/1:1 boards. At 1920 wide this is byte-identical.
      const boardW = dims?.width ?? 1920;
      const u = 1 - Math.pow(1 - Math.max(0, Math.min(1, tMs / first.startMs)), 2);
      const entryX = Math.min(boardW - 60, rest.x + 420);
      const entryY = Math.max(60, rest.y - 240);
      return { visible: true, x: entryX + (rest.x - entryX) * u, y: entryY + (rest.y - entryY) * u, angle: rest.angle, pose: rest.pose, scale: 1, ...phaseKey(u < 0.45 ? "enter" : "approach") };
    }
    return { ...rest, ...phaseKey("contact") };
  }
  const tail = strokePoint(last, 1);
  if (!tail) return hiddenState();
  const lastEnd = last.startMs + last.durationMs;
  const boardW = dims?.width ?? 1920;
  const boardH = dims?.height ?? 1080;
  const u = Math.max(0, Math.min(1, (tMs - lastEnd) / HAND_TAIL_GLIDE_MS));
  // WB-03B §11 — THE HAND EXIT: after the final authorized stroke the
  // marker lifts, glides OFF the board (down-right, the arm's own side),
  // and HIDES once the tip has cleared the board edge by the body extent
  // (the art never paints left of the tip column unrotated; the clear
  // covers the rotated lean). The finished artwork then holds with NO
  // stationary drawing hand — the presentation the P0-A on-board park
  // could not give (its park point is clamped INSIDE the board and the
  // hand stays visible through every hold frame — intentional parking,
  // a policy WB-03B §11 replaces for directed productions). Off = the
  // park laws verbatim (byte-identical).
  if (laws?.handExit) {
    const target = handExitPoint(tail, boardW, boardH);
    const t = premiumTravelState(tail, { x: target.x, y: target.y, angle: tail.angle }, u);
    if (t.x >= boardW + HAND_EXIT_TIP_CLEAR || t.y >= boardH + HAND_EXIT_TIP_CLEAR) {
      return { ...hidden, ...phaseKey("hidden") };
    }
    return {
      visible: true,
      x: t.x,
      y: t.y - t.lift,
      angle: t.angle,
      pose: "rest",
      scale: 1 + t.scaleBump,
      ...(laws?.poseFamilies ? { tiltDeg: premiumHandTilt(t.angle, 0, "rest") } : {}),
      ...phaseKey("exit"),
    };
  }
  // Premium tail (spec P0 — eased travel + ink-aware parking + payload
  // occlusion): the glide rides the phased travel law and the park point
  // clears the finished ink bounds AND the payload rectangles. Legacy
  // keeps the fixed-offset park (the P0-A excellence law, byte-identical).
  if (laws?.inkAwarePark || laws?.payloadOcclusion || laws?.easedTravel) {
    const avoid = [
      ...(laws?.inkAwarePark ? inkBounds() : []),
      ...(laws?.payloadOcclusion ? payloadRectsBefore(lastEnd) : []),
    ];
    const park = handParkPointAvoiding(tail, boardW, boardH, avoid);
    const t = premiumTravelState(tail, { x: park.x, y: park.y, angle: tail.angle }, u);
    return {
      visible: true,
      x: t.x,
      y: t.y - t.lift,
      angle: t.angle,
      pose: "rest",
      scale: 1 + t.scaleBump,
      ...(laws?.poseFamilies ? { tiltDeg: premiumHandTilt(t.angle, 0, "rest") } : {}),
      ...phaseKey("travel"),
    };
  }
  const g = easeInOut(u);
  const lift = Math.sin(Math.PI * u);
  const park = handParkPoint(tail, boardW, boardH);
  return {
    visible: true,
    x: tail.x + (park.x - tail.x) * g,
    y: tail.y + (park.y - tail.y) * g - HAND_TRAVEL_LIFT * lift,
    angle: tail.angle,
    pose: "rest",
    scale: 1 + HAND_TRAVEL_SCALE_BUMP * lift,
    ...phaseKey("travel"),
  };
}

// W7 — the pen-lift bump during inter-stroke travel: the tip rises this
// many scene units at mid-gap (zero at both joints — the sine keeps the
// continuity) and the hand grows by this scale fraction while lifted.
export const HAND_TRAVEL_LIFT = 26;
export const HAND_TRAVEL_SCALE_BUMP = 0.05;

// P0-A (excellence) — the tail park's law. The glide runs this long after
// the last stroke ends (the nominal hold is 900 ms, so the hand settles
// parked before the scene cut); the park point sits this far below-right
// of the last stroke endpoint, clamped this many units inside the board
// (the tip is the anchor — the hand body extends up-left INTO the board,
// so the clamp keeps the visible hand on the canvas for every house
// aspect).
export const HAND_TAIL_GLIDE_MS = 800;
export const HAND_PARK_OFFSET = { dx: 190, dy: 120 } as const;
export const HAND_PARK_MARGIN = 130;

// WB-03B §6/§11 — the connected-flow and hand-exit constants.
/** Two tips within this distance read as ONE junction — the pen stays in
 *  contact (no lift, no travel) across the gap. Contours of one shape
 *  share endpoints by construction; 2.5 scene units is sub-perceptual at
 *  every board scale and never swallows a REAL repositioning (the shortest
 *  deliberate pen hop in the corpus is ≥ 12 units). */
export const CONNECTED_TIP_EPS = 2.5;
/** The exit hide rule: the hand hides once the TIP is this far past the
 *  board edge — the painted body extends right/down of the tip column, so
 *  the tip clearing the edge by the rotated body extent leaves ZERO hand
 *  pixels on the board (the WB-03B battery verifies the zero pixel-wise). */
export const HAND_EXIT_TIP_CLEAR = 560;
/** The exit glide target beyond the tail end (down-right — the right
 *  hand's own side); x is additionally pushed past the hide line so the
 *  glide always crosses it inside the tail window. */
export const HAND_EXIT_TARGET = { dx: 620, dy: 420 } as const;

/** WB-03B-R WP5 — the DIRECTED presentation hold: when the handExit law is
 *  on, the draw window reserves this much tail so the finishing sequence
 *  (complete → lift → exit → hide) lands with the finished artwork held
 *  alone for ~2.5 s — the §11 presentation — instead of the 900 ms house
 *  default that left the hand parked (or the board idle) through the final
 *  seconds. An existing policy knob (the hold), law-gated. */
export const WB03B_PRESENTATION_HOLD_MS = 2800;

/** The §11 exit target for a tail hand at `end`: off the board's
 *  bottom-right, far enough that the hide rule fires inside the glide.
 *  `height` names the board's edge for the diagonal's intent — the glide's
 *  y grows past it via HAND_EXIT_TARGET.dy. PURE + deterministic. */
export function handExitPoint(
  end: { x: number; y: number },
  width: number,
  _height: number
): { x: number; y: number } {
  return {
    x: Math.max(end.x + HAND_EXIT_TARGET.dx, width + HAND_EXIT_TIP_CLEAR + 160),
    y: end.y + HAND_EXIT_TARGET.dy,
  };
}

/** The neutral park point for a tail hand whose last stroke ended at
 *  `end`: offset below-right, clamped inside the [width × height] board
 *  with the hand's own margin. PURE + deterministic. */
export function handParkPoint(
  end: { x: number; y: number },
  width: number,
  height: number
): { x: number; y: number } {
  return {
    x: Math.min(Math.max(end.x + HAND_PARK_OFFSET.dx, HAND_PARK_MARGIN), width - HAND_PARK_MARGIN),
    y: Math.min(Math.max(end.y + HAND_PARK_OFFSET.dy, HAND_PARK_MARGIN), height - HAND_PARK_MARGIN),
  };
}

// Text anchors (asset-space) — registered by assets.ts.
export const TEXT_ANCHORS = new Map<string, { x: number; y: number; size: number }>();

// ---------------------------------------------------------------------------
// D1 (genuine-stroke directive, 2026-11-30) — the hand's DIRECTION lean.
//
// `handAt` has always computed `FrameHandState.angle` (the stroke tangent +
// placement rotation, radians; shortest-path lerped across pen lifts) — and
// the applier ignored it, rendering a fixed aesthetic tilt. The lean law:
// the plan's angle is DAMPED and CLAMPED, never followed fully — a hand
// that aligns its pen with every tangent reads robotic (the reference
// engines' hand sprites barely rotate); a hand that never responds to
// direction reads dead. gain 0.3, clamp ±24°, on top of the −32° aesthetic
// base. THE applier embeds the same three numbers (one formula, two riders
// — the PEN_WIDTH_BREATHE mirror pattern), pinned together by the unit
// battery.
// ---------------------------------------------------------------------------

/** The damped fraction of the stroke direction that becomes wrist lean. */
export const HAND_TILT_GAIN = 0.3;
/** The lean clamp (degrees) — direction responds, the wrist never snaps. */
export const HAND_TILT_MAX_DEG = 24;
/** The aesthetic base tilt (degrees) — the pose art's authored resting angle. */
export const HAND_TILT_BASE_DEG = -32;

/** The applier's final hand rotation for one frame-state angle (radians).
 *  PURE + exported so the unit battery pins the applier's embedded copy
 *  against THIS law (the mirror pattern). */
export function handTiltDeg(angleRad: number): number {
  const deg = (Number.isFinite(angleRad) ? angleRad : 0) * (180 / Math.PI);
  const lean = Math.max(-HAND_TILT_MAX_DEG, Math.min(HAND_TILT_MAX_DEG, deg * HAND_TILT_GAIN));
  return HAND_TILT_BASE_DEG + lean;
}

/** Compute one frame's full state. PURE.
 *
 *  W6 — `carried` is the resolved carry plan (resolveCarriedInk); the
 *  carried ink injects into the SAME maps the scene's own strokes use:
 *  every path fully drawn, every text fully written, fills as the
 *  previous scene left them. Absent/null → byte-for-byte today's frame. */
export function frameAt(
  project: WhiteboardProject,
  scene: WhiteboardScene,
  events: AnimationEvent[],
  geometry: Map<string, AssetGeometry>,
  tMs: number,
  carried?: CarriedInkPlan | null,
  roles?: Map<string, AssetRole>,
  cameraKeys?: CameraEvent[]
): FrameState {
  // The quality laws (spec step 1): resolved from the project's stamp —
  // absent/unknown = every law off (byte-identical legacy). One resolver,
  // consumed by the reveal mapping below AND handed to handAt (WB-03B §5:
  // the ink front and the hand share the law object, so they cannot
  // disagree about which speed law is on).
  const laws = resolveQualityLaws(project.qualityProfile);
  const draws = new Map<string, number>();
  const texts = new Map<string, number>();
  const colors = new Map<string, number>();
  for (const e of events) {
    const p = Math.max(0, Math.min(1, (tMs - e.startMs) / e.durationMs));
    // S139 — every reveal rides the eased pen progress (one speed law for
    // ink, text wipes and the hand); carried ink pins p=1 which penProgress
    // preserves exactly. WB-03B §5 — when the natural-velocity law is on,
    // draw strokes ride the curvature-aware distance-to-time LUT instead
    // (texts keep penProgress — a browser-text wipe is a mask reveal, not
    // a pen move). Phase B — the keys are placement-scoped (the legacy key
    // IS the assetId; repeated instances own separate keys).
    let pe: number;
    if (e.type === "draw_path" && laws.naturalVelocity) {
      const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
      if (segs) {
        const role = strokeVelocityRoleOf(e.pathId, roles?.get(e.assetId));
        pe = naturalStrokeProgress(segs, p, role === "fill" && !laws.fillSweeps ? "outline" : role);
      } else {
        pe = penProgress(p);
      }
    } else {
      pe = penProgress(p);
    }
    const k = eventPlacementKey(e);
    if (e.type === "draw_path") draws.set(`${k}::${e.pathId}`, pe);
    else if (e.type === "write_text") texts.set(`${k}::text:${e.textId}`, pe);
    else if (e.type === "reveal_color") colors.set(`${k}${e.pathId ? "::" + e.pathId : ""}`, pe);
  }
  const placements = new Map<string, Placement>();
  for (const pl of scene.placements) {
    placements.set(placementKey(pl), placementAt(scene, pl, tMs));
  }
  let carriedLayer: CarriedFrameLayer | null = null;
  if (carried && carried.placements.size > 0) {
    for (const [key, pl] of carried.placements) {
      placements.set(key, pl);
      // The scheduler's fill law draws EVERY drawable path of a placed
      // asset by scene end (the W2/W4 schedules included), so carrying all
      // of the asset's paths ≡ the previous scene's end visual. Phase B —
      // the carried key resolves to its library asset through the plan's
      // assetIds map (the legacy key IS the assetId).
      const assetId = carried.assetIds.get(key) ?? key;
      const geo = geometry.get(assetId);
      if (geo) for (const pathId of geo.paths.keys()) draws.set(`${key}::${pathId}`, 1);
      for (const textId of TEXT_IDS_BY_ASSET.get(assetId) ?? []) {
        texts.set(`${key}::text:${textId}`, 1);
      }
      for (const [k, v] of carried.colors) {
        if (k === key || k.startsWith(key + "::")) colors.set(k, v);
      }
    }
    carriedLayer = {
      placements: carried.placements,
      exit: carriedExitAt(carried, project.width, tMs),
    };
  }
  // W8 — the eraser choreography: while a carried-ink board-clear runs
  // (exit "erase"), the hand HOLDS THE DUSTER over the area it is clearing
  // instead of ignoring the wipe. The pen keeps its lockstep law: any pen
  // event already active in this frame wins (the duster never interrupts
  // laid ink), and the wipe's exit phase hands off to the pen's
  // first-stroke start point so the pose change stays joint-continuous.
  // Non-erase exits (keep/fade/pan-away) never enter — byte-identical.
  const carriedPlan = carried ?? null;
  // E-contract — REDUCED MOTION: the nonessential motion lanes (the hand's
  // entry/travel/tremble/park dance, the W8 duster wipe, the camera's
  // drift/breath/travels) come OFF; the ink stays genuine and every event
  // keeps its clock (the information is the ink, not the hand's journey).
  // Default (absent/"full") = byte-identical.
  const reducedMotion = (project as { motion?: "full" | "reduced" }).motion === "reduced";
  // (The quality laws were resolved at the TOP of frameAt — WB-03B §5: the
  // reveal mapping and the hand share the ONE law object.)
  const baseHand = handAt(events, scene, geometry, tMs, roles, { width: project.width, height: project.height }, laws);
  let hand: FrameHandState = baseHand;
  if (carriedLayer && carriedLayer.exit.erase > 0 && carriedPlan?.exit === "erase") {
    const penActive = events.some(
      (e) => (e.type === "draw_path" || e.type === "write_text") && tMs >= e.startMs && tMs < e.startMs + e.durationMs
    );
    if (!penActive) {
      // The handoff target: handAt's own state at the moment the override
      // ends (the window boundary, or the first pen start when the pen
      // begins inside the window). Easing toward THAT point keeps the
      // pose change joint-continuous with whatever handAt shows next —
      // no teleport at the boundary.
      let firstPenStart: number | null = null;
      for (const e of events) {
        if (e.type === "draw_path" || e.type === "write_text") {
          firstPenStart = firstPenStart === null ? e.startMs : Math.min(firstPenStart, e.startMs);
        }
      }
      const boundaryMs = Math.min(
        Math.max(1, carriedPlan.transitionMs),
        firstPenStart ?? Math.max(1, carriedPlan.transitionMs)
      );
      const handoff = handAt(events, scene, geometry, boundaryMs, roles, { width: project.width, height: project.height }, laws);
      const wipe = eraserWipeAt(carriedPlan, tMs, project.width, project.height, handoff && handoff.visible ? { x: handoff.x, y: handoff.y } : null);
      if (wipe) hand = wipe;
    }
  }
  return {
    tMs,
    draws,
    texts,
    colors,
    placements,
    carried: carriedLayer,
    // Merge resolution (G-series + W8): the hand rides W8's duster-aware
    // local (`hand`), the camera rides the G2 cameraKeys override. Reduced
    // motion overrides BOTH: the hand is off (its journey is not the
    // information), the camera holds the full board (no drift, no travel).
    hand: reducedMotion ? { visible: false, x: 0, y: 0, angle: 0, pose: "rest", scale: 1 } : hand,
    camera: reducedMotion
      ? { cx: project.width / 2, cy: project.height / 2, scale: 1 }
      : cameraAt(scene, project.width, project.height, tMs, cameraKeys),
    // The premium applier flags (spec step 1): present only when the
    // pressure-profile law is on — the payload stays byte-identical
    // otherwise (JSON.stringify drops the absent key).
    ...(laws.pressureProfiles ? { quality: { pressure: true } } : {}),
  };
}

/** Frame count for a scene duration — moved to the kernel
 *  (render-kernel/frame-clock.ts, Slice A); re-exported above. */

// ---------------------------------------------------------------------------
// S65 (E1) — the render frame budget (pure, so CI can pin it).
//
// The renderer MUST refuse a project whose estimated frame count exceeds
// this budget BEFORE chromium launches (E0 audit §6 risk 4: chromium memory
// on 4GB workers for long videos). 25,920 frames = 18 min at 24 fps — the
// validator's explicit-duration budgets (storyboard.ts WB_BUDGETS) already
// cap author intent at 15 min; this is the hard wall that also bounds
// VO-measured durations the validator cannot see. Arithmetic for the
// record: 24 fps × 1080 s = 25,920; a 30 fps project hits it at 14.4 min.
// ---------------------------------------------------------------------------

export const WB_RENDER_FRAME_BUDGET = 25_920;

/**
 * Total estimated frames for a project — the exact durations the renderer
 * will use (explicit > VO-measured > narration estimate), so the pre-flight
 * and the render loop can never disagree. Pure: the caller supplies VO
 * durations (renderer-side ffprobe); this module stays pure.
 */
export function estimateProjectFrames(
  project: WhiteboardProject,
  voMsBySceneId: Map<string, number>,
  /** WB-P3 — the ink floors ride the scheduler's own estimator when the
   *  caller supplies the library geometry (the renderer does; the battery
   *  callers that omit it keep the byte-identical legacy clocks). */
  geometry?: Map<string, AssetGeometry>
): { totalFrames: number; sceneMs: number[]; /** A-contract — the per-scene
   *  authored pause-before-next (0 when absent). The ABSOLUTE span of scene
   *  i = sceneMs[i] + scenePauseMs[i]; the scheduler keeps the base clock. */
  scenePauseMs: number[] } {
  const sceneMs: number[] = [];
  const scenePause: number[] = [];
  let totalFrames = 0;
  for (const scene of project.scenes) {
    const inkFloor = geometry ? estimateSceneInkWindowMs(scene, geometry) : null;
    const ms = sceneDurationMs(scene, voMsBySceneId.get(scene.id) ?? null, inkFloor);
    // A-contract — the authored pause-before-next extends the scene's
    // ABSOLUTE span (frames + tracks) but never the scheduling clock.
    const pauseMs = scenePauseMs(scene);
    sceneMs.push(ms);
    scenePause.push(pauseMs);
    totalFrames += frameCount(ms + pauseMs, project.fps);
  }
  return { totalFrames, sceneMs, scenePauseMs: scenePause };
}

/** Build the asset geometry map from raw path data (renderer-agnostic).
 *  WB-03B-S — the rows MAY carry the registered-ink guide metadata (the
 *  capacity scheduler's semantic vocabulary); absent meta schedules
 *  byte-identically (the additive-absent law). */
export function buildGeometry(
  assets: { id: string; paths: { id: string; d: string }[]; guides?: Map<string, GeometryGuideMeta> }[]
): Map<string, AssetGeometry> {
  const geo = new Map<string, AssetGeometry>();
  for (const a of assets) {
    const paths = new Map<string, PathSegment[]>();
    let totalLen = 0;
    for (const p of a.paths) {
      const segs = pathSegments(p.d);
      paths.set(p.id, segs);
      totalLen += totalLength(segs);
    }
    geo.set(a.id, a.guides ? { paths, totalLen, guides: a.guides } : { paths, totalLen });
  }
  return geo;
}

// ---------------------------------------------------------------------------
// D6 (genuine-stroke directive, 2026-11-30) — the GENUINENESS RECEIPT.
//
// The directive's honesty law: "the system does not falsely report success
// when only a static image has been revealed." The engine's drawing IS
// genuine (dash reveal on real geometry), but the render result never
// STATED the accounting. `drawingGenuineness` classifies one scene's
// scheduled events into what was genuinely drawn vs revealed by other
// means, and computes the progressive share — a scene that only wipes text
// and fades fills reports 0 share, loudly. PURE over (events, opts).
// ---------------------------------------------------------------------------

export interface DrawingGenuineness {
  /** draw_path events — strokes revealed along their own geometry (the
   *  genuine progressive drawing; includes handwriting contours). */
  progressiveStrokes: number;
  /** Of those, the handwriting outlines (glyph-mode text contours and
   *  generated underlines) — handwriting is stroke drawing, counted in
   *  BOTH numbers. */
  handwrittenStrokes: number;
  /** write_text events — the marker wipe (a mask reveal over browser
   *  text), NOT drawing. */
  maskWipeTexts: number;
  /** reveal_color events — fades (fill reveals + the traced remainder),
   *  NOT drawing. */
  fadedReveals: number;
  /** Of those, the traced-placement completion fades (over-cap raster
   *  remainder — the honest-labeled reveal). */
  tracedRemainderFades: number;
  /** progressiveStrokes / (progressiveStrokes + maskWipeTexts +
   *  fadedReveals), 3dp; 0 when nothing drawable was scheduled. A scene
   *  that only reveals reports 0 — the no-false-success law. */
  progressiveShare: number;
}

/** Classify one scene's schedule into genuine drawing vs reveals. PURE.
 *  `glyphAssets` carries the library's glyph-mode asset ids (handwriting
 *  contours); `remainderKeys` carries the traced split's fade keys
 *  ("placementKey::pathId" — the exact keys the scheduler emitted). */
export function drawingGenuineness(
  events: AnimationEvent[],
  opts?: {
    glyphAssets?: ReadonlySet<string>;
    remainderKeys?: ReadonlySet<string>;
  }
): DrawingGenuineness {
  let progressiveStrokes = 0;
  let handwrittenStrokes = 0;
  let maskWipeTexts = 0;
  let fadedReveals = 0;
  let tracedRemainderFades = 0;
  for (const e of events) {
    if (e.type === "draw_path") {
      progressiveStrokes += 1;
      if (opts?.glyphAssets?.has(e.assetId)) handwrittenStrokes += 1;
    } else if (e.type === "write_text") {
      maskWipeTexts += 1;
    } else if (e.type === "reveal_color") {
      fadedReveals += 1;
      const key = `${eventPlacementKey(e)}${e.pathId ? "::" + e.pathId : ""}`;
      if (opts?.remainderKeys?.has(key)) tracedRemainderFades += 1;
    }
  }
  const denom = progressiveStrokes + maskWipeTexts + fadedReveals;
  return {
    progressiveStrokes,
    handwrittenStrokes,
    maskWipeTexts,
    fadedReveals,
    tracedRemainderFades,
    progressiveShare: denom > 0 ? Math.round((progressiveStrokes / denom) * 1000) / 1000 : 0,
  };
}
