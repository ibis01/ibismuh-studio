// schedule-capacity.ts — THE CAPACITY-AWARE SEMANTIC DRAWING SCHEDULER
// (WB-03B-S). A PLANNING-STAGE extension of the existing beat scheduler —
// NOT a second scheduler, clock, renderer or rendering subsystem. The beat
// compiler (beat-plan.ts compileBeats) consumes the negotiation below when
// the `capacityAwareScheduling` law is on; everything else rides the
// existing laws byte-for-byte.
//
// THE DEFECT THIS RESOLVES (the WB-03B-R receipt): the certified guide set
// (319 guides, ~52k scene units of ink) rode ONE narration sentence window,
// the completion law crushed every stroke toward its 30 ms floor — sub-frame
// at 24 fps — and the effective velocities ran ~100× past the §5 law's own
// ceiling (170/319 and 183/319 strokes over the ceiling after the WP4
// redistribution). The underlying constraint is CAPACITY: the draw span
// cannot host the certified ink mass at the law's own speeds. This module
// MEASURES that capacity per guide and NEGOTIATES it against the narration
// windows through the ordered options (§4), instead of applying another
// arbitrary timing multiplier.
//
// LAWS THIS MODULE KEEPS:
//   - ONE LUT: every natural-time number below derives from the §5 law's
//     own distance-to-time LUT (timing.ts naturalVelocityTrace) — never a
//     second speed implementation. The minimum-feasible traversal rides the
//     SAME constants (the ceiling + the accel ramps) as the law's envelope.
//   - THE LOCKSTEP LAW SURVIVES: the scheduler only moves event WINDOWS;
//     the ink front, the reveal and the hand still consume naturalStrokeProgress
//     over the SAME scheduled (startMs, durationMs) — nothing here touches
//     the per-frame progress law.
//   - TYPED, NEVER SILENT: a production that cannot satisfy its constraints
//     returns a typed SchedulingConflict (§6). Nothing re-thresholds; the
//     report is the receipt.
//   - PURE AND DETERMINISTIC: same inputs → the same report, byte-for-byte.
//     No clock, no randomness, no fs.
//
// THE TIME-COMPRESSION ALGEBRA (§3): for a time-compression ratio r
// (natural / scheduled):
//     effective velocity     = natural velocity     × r
//     effective acceleration = natural acceleration × r²
// The unnormalized LUT is NEVER certified as proof of scheduled-motion
// compliance — every velocity/acceleration number the report carries is
// computed AFTER the scheduling normalization (r from the scheduled window).

import {
  CONNECTED_TIP_EPS,
  LEAD_IN_MS,
  NATURAL_VELOCITY,
  PATH_CONTOUR_GAP_MS,
  PATH_GAP_MS,
  naturalVelocityTrace,
  strokeVelocityRoleOf,
  type AssetGeometry,
  type StrokeVelocityRole,
} from "./timing";
import { eventPlacementKey } from "./storyboard";
import type { PathSegment } from "../render-kernel/svg";
import { sampleAtLength, totalLength } from "../render-kernel/svg";

export const SCHEDULE_CAPACITY_VERSION = "schedule-capacity/1";

// ---------------------------------------------------------------------------
// The frame clock (§5): at 24 fps one frame ≈ 41.67 ms. The observability
// floors derive from the fps the caller pins — never hardcoded.
// ---------------------------------------------------------------------------

export const FRAME_OBSERVABILITY = {
  /** A stroke spanning ≥ 2 rendered frames reads as deliberate motion. */
  framesFullyObservable: 2,
  /** Below 1 rendered frame of scheduled time a progressive stroke cannot
   *  show ANY partial ink — it completes between frames (a snap). */
  framesMinimumVisible: 1,
} as const;

export function frameMs(fps: number): number {
  return fps > 0 ? 1000 / fps : 41.667;
}

/** The scheduling floor for an ESSENTIAL progressive stroke: it must own at
 *  least one rendered frame so its ink front can show partial progress at
 *  all (the defect's 30 ms sub-frame floor is retired by THIS floor). */
export function observabilityFloorMs(fps: number): number {
  return Math.ceil(frameMs(fps) * FRAME_OBSERVABILITY.framesMinimumVisible);
}

// ---------------------------------------------------------------------------
// §3 — the per-guide capacity estimate
// ---------------------------------------------------------------------------

export interface GuideCapacity {
  role: StrokeVelocityRole;
  /** Asset-space arc length (scene units). */
  arcLengthUnits: number;
  /** Transformed screen-space length (px) — arc × the caller's screen scale
   *  (placement scale; camera zoom is a per-frame transform measured
   *  separately — this row states the PLACEMENT-transformed length). */
  screenLengthPx: number;
  /** Curvature profile summary: max |κ| (1/units) over the LUT's own
   *  resample + ±2 smoothing — the same arc discipline the LUT rides. */
  maxCurvature: number;
  /** Mean target velocity the law assigns over the arc (units/s). */
  naturalMeanVelocity: number;
  /** NATURAL MOTION DURATION (ms): the LUT's own time integral ∫ds/v —
   *  the pace the §5 law says this stroke wants. */
  naturalMs: number;
  /** MINIMUM FEASIBLE DURATION (ms): the same arc ridden at the law's
   *  ceiling (900 u/s) with the same launch/brake accel ramps — the
   *  fastest traversal the motion law physically permits. */
  minFeasibleMs: number;
  /** Max |acceleration| the natural traversal demands (units/s²). */
  naturalMaxAbsAccel: number;
  /** Max |velocity| the natural traversal reaches (units/s) — the r →
   *  effective-velocity algebra's base. */
  naturalMaxVelocity: number;
}

/** The curvature summary over the LUT's own resample discipline (8-unit
 *  steps, ±2 neighborhood smoothing). Pure. */
function curvatureSummary(segs: PathSegment[]): number {
  const L = totalLength(segs);
  if (!(L > 0)) return 0;
  const step = NATURAL_VELOCITY.sampleStep;
  const n = Math.max(8, Math.min(720, Math.ceil(L / step) + 1));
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
  let max = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2);
    const b = Math.min(n - 1, i + 2);
    let sum = 0;
    for (let k = a; k <= b; k++) sum += kappa[k];
    max = Math.max(max, sum / (b - a + 1));
  }
  return max;
}

/** The natural motion duration from the ONE LUT (§3): the trace's time
 *  integral, in ms. Pure; the trace itself is memoized inside timing.ts. */
export function naturalTraversalMs(segs: PathSegment[], role: StrokeVelocityRole): { naturalMs: number; maxV: number; maxA: number } {
  const trace = naturalVelocityTrace(segs, role);
  const L = totalLength(segs);
  if (trace.length < 2 || !(L > 0)) return { naturalMs: 0, maxV: 0, maxA: 0 };
  let t = 0;
  let maxV = 0;
  let maxA = 0;
  for (let i = 1; i < trace.length; i++) {
    const ds = (trace[i].s - trace[i - 1].s) * L;
    const vMid = Math.max(1e-6, (trace[i].v + trace[i - 1].v) / 2);
    t += ds / vMid;
    maxV = Math.max(maxV, trace[i].v, trace[i - 1].v);
    maxA = Math.max(maxA, Math.abs(trace[i].a));
  }
  return { naturalMs: Math.round(t * 1000), maxV, maxA };
}

/** The MINIMUM FEASIBLE traversal (§3): the law's own envelope — every
 *  sample rides the ceiling, the launch/brake ramps grow from the SAME
 *  launchFrac, and the SAME accel constraint bounds both directions. This
 *  is the fastest the §5 law permits, not a second speed law. */
export function minFeasibleTraversalMs(segs: PathSegment[]): number {
  const L = totalLength(segs);
  if (!(L > 0)) return 0;
  const cfg = NATURAL_VELOCITY;
  const n = Math.max(8, Math.min(720, Math.ceil(L / cfg.sampleStep) + 1));
  const ds = L / (n - 1);
  const v: number[] = new Array(n).fill(cfg.maxUnitsPerSec);
  v[0] = cfg.maxUnitsPerSec * cfg.launchFrac;
  v[n - 1] = cfg.maxUnitsPerSec * cfg.launchFrac;
  for (let i = 1; i < n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * cfg.accelUnitsPerSec2 * ds));
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * cfg.accelUnitsPerSec2 * ds));
  let t = 0;
  for (let i = 1; i < n; i++) t += ds / Math.max(1e-6, (v[i - 1] + v[i]) / 2);
  return Math.round(t * 1000);
}

/** The §3 capacity row for ONE drawable guide. `screenScale` is the
 *  placement scale (the camera transform is per-frame and measured in the
 *  render receipts — see maxScreenDisplacementPx). PURE. */
export function estimateGuideCapacity(segs: PathSegment[], role: StrokeVelocityRole, screenScale: number): GuideCapacity {
  const L = totalLength(segs);
  const nat = naturalTraversalMs(segs, role);
  return {
    role,
    arcLengthUnits: Math.round(L * 1000) / 1000,
    screenLengthPx: Math.round(L * screenScale * 1000) / 1000,
    maxCurvature: Math.round(curvatureSummary(segs) * 1e6) / 1e6,
    naturalMeanVelocity: nat.naturalMs > 0 ? Math.round((L / (nat.naturalMs / 1000)) * 1000) / 1000 : 0,
    naturalMs: nat.naturalMs,
    minFeasibleMs: minFeasibleTraversalMs(segs),
    naturalMaxAbsAccel: Math.round(nat.maxA * 1000) / 1000,
    naturalMaxVelocity: Math.round(nat.maxV * 1000) / 1000,
  };
}

// ---------------------------------------------------------------------------
// The time-compression algebra (§3) — r from the scheduled window.
// ---------------------------------------------------------------------------

/** Effective velocity AFTER the scheduling normalization:
 *  natural velocity × r where r = naturalMs / scheduledMs. */
export function effectiveVelocity(naturalMaxVelocity: number, naturalMs: number, scheduledMs: number): number {
  if (!(scheduledMs > 0)) return naturalMaxVelocity;
  const r = naturalMs / scheduledMs;
  return naturalMaxVelocity * r;
}

/** Effective acceleration AFTER the scheduling normalization:
 *  natural acceleration × r². */
export function effectiveAcceleration(naturalMaxAbsAccel: number, naturalMs: number, scheduledMs: number): number {
  if (!(scheduledMs > 0)) return naturalMaxAbsAccel;
  const r = naturalMs / scheduledMs;
  return naturalMaxAbsAccel * r * r;
}

/** The scheduled duration at which the stroke exactly rides the law's
 *  ceiling: scheduled = natural × vMax / ceiling (compression r ≤ ceiling
 *  headroom). Below this the stroke EXCEEDS the motion ceiling. */
export function ceilingFloorMs(naturalMs: number, naturalMaxVelocity: number): number {
  const headroom = naturalMaxVelocity > 0 ? NATURAL_VELOCITY.maxUnitsPerSec / naturalMaxVelocity : Infinity;
  return (naturalMs / Math.min(headroom, Number.MAX_SAFE_INTEGER)) || 0;
}

// ---------------------------------------------------------------------------
// §5 — the frame observability classification
// ---------------------------------------------------------------------------

export type ObservabilityClass =
  /** scheduled ≥ 2 frames — the stroke reads as deliberate motion on its own. */
  | "independently-observable"
  /** a member of a contact-continuous stroke group whose SPAN reads as
   *  deliberate motion (≥ 2 frames) — the eye sees the group draw. */
  | "continuous-group-observable"
  /** an inherent micro-detail (its own natural time is sub-frame): the
   *  geometry itself is a visual tick, not a progressive drawing act. */
  | "intentional-instant-detail"
  /** the schedule compressed a progressive stroke below one rendered
   *  frame — a scheduling defect, counted by the contract. */
  | "unacceptably-compressed";

export interface ObservabilityInput {
  naturalMs: number;
  scheduledMs: number;
  essential: boolean;
  /** True when the guide rides a contact-continuous group (§4 option 1). */
  inContinuousGroup: boolean;
  /** The group's total scheduled span (0 when not in a group). */
  groupSpanMs: number;
}

/** THE CLASSIFICATION (§5). PURE. A stroke the GEOMETRY made sub-frame
 *  (natural < 1 frame) is intentional instant detail REGARDLESS of the
 *  schedule — the artwork authored a tick, not a motion. A progressive
 *  stroke (natural ≥ 1 frame) compressed below 1 frame is unacceptably
 *  compressed. Between one and two frames: observable on its own (≥ 1
 *  rendered frame with partial ink), or as a continuous group. */
export function classifyObservability(inp: ObservabilityInput, fps: number): ObservabilityClass {
  const f1 = frameMs(fps) * FRAME_OBSERVABILITY.framesMinimumVisible;
  const f2 = frameMs(fps) * FRAME_OBSERVABILITY.framesFullyObservable;
  if (inp.naturalMs > 0 && inp.naturalMs < f1) return "intentional-instant-detail";
  if (inp.scheduledMs >= f2) return "independently-observable";
  if (inp.scheduledMs >= f1) {
    return inp.inContinuousGroup && inp.groupSpanMs >= f2 ? "continuous-group-observable" : "independently-observable";
  }
  return "unacceptably-compressed";
}

// ---------------------------------------------------------------------------
// §4 — the semantic timing negotiation (the ordered options)
// ---------------------------------------------------------------------------

export type NegotiationOptionId =
  | "merge-continuous-guides"
  | "eliminate-pen-ups"
  | "redistribute-across-windows"
  | "use-scene-slack"
  | "narration-pauses"
  | "extend-scene-duration"
  | "creative-decision";

export interface NegotiationStep {
  option: NegotiationOptionId;
  /** Human-readable what the step did for THIS production. */
  applied: boolean;
  detail: string;
  /** The draw-time the step reclaimed or contributed (ms; informational). */
  deltaMs?: number;
}

export type SchedulingConflictCode =
  /** the draw demand exceeds the available window after every authorized
   *  option — the production needs a longer clock (option 6's number) or
   *  an explicit creative decision (option 7). */
  | "CAPACITY_EXCEEDS_WINDOW"
  /** an essential progressive stroke was scheduled below one rendered
   *  frame — the artwork cannot be read as drawing. */
  | "OBSERVABILITY_FLOOR_BREACH"
  /** scheduled compression pushes a stroke past the §5 motion ceiling. */
  | "MOTION_CEILING_EXCEEDED";

export interface SchedulingConflict {
  code: SchedulingConflictCode;
  message: string;
  negotiation: NegotiationStep[];
  /** The guides the conflict names (deterministic order). */
  affectedGuides: string[];
  /** The clock the production WOULD need (option 6's number, ms). */
  requiredDurationMs: number;
}

// ---------------------------------------------------------------------------
// §6 — the schedule feasibility contract
// ---------------------------------------------------------------------------

export interface GuideScheduleRow extends GuideCapacity {
  pathId: string;
  /** The placement instance the guide draws for (the claim-key grammar's
   *  instance half; equals the assetId for legacy placements). */
  placementKey: string;
  assetId: string;
  /** The object the guide belongs to (registered-ink object id; null when
   *  the caller has no registered document — plain drawing assets). */
  objectId: string | null;
  essential: boolean;
  /** The guide's semantic dependencies (the registered doc's vocabulary). */
  dependencies: string[];
  /** The scheduled window (the negotiation's output — or the audited
   *  event's own window for legacy schedules). */
  scheduledStartMs: number;
  scheduledMs: number;
  /** Time-compression ratio r = naturalMs / scheduledMs (>1 = faster than
   *  the law wants). */
  compressionRatio: number;
  effectiveVelocityMax: number;
  effectiveAccelMax: number;
  /** Pen-up travel INTO this stroke (asset-space units + scheduled ms). */
  penUpTravelUnits: number;
  penUpTravelMs: number;
  /** Contact continuity: the previous tip lands within CONNECTED_TIP_EPS
   *  of this stroke's start (no pen lift needed). */
  contactContinuous: boolean;
  /** The contact-continuous group id (monotonic; −1 when ungrouped). */
  groupId: number;
  observability: ObservabilityClass;
  /** The narration beat (sentence index) the guide's schedule rode. */
  beatSentence: number;
}

export interface ScheduleFeasibilityReport {
  version: string;
  /** The deterministic fingerprint of what was measured (the scene clock +
   *  the law set) — receipts cite this. */
  fps: number;
  /** Available drawing time: the free span the schedule may occupy
   *  (lead-in → the presentation hold's edge). */
  availableDrawingTimeMs: number;
  /** REQUIRED drawing time at the negotiation's preferred pace: Σ natural
   *  + Σ pen-up travel (before any compression). */
  requiredDrawingTimeMs: number;
  /** SCHEDULED drawing time: Σ scheduled durations + Σ gaps actually used. */
  scheduledDrawingTimeMs: number;
  /** Σ non-contact gaps (the pen-up flights the schedule carries). */
  penUpTravelTimeMs: number;
  /** The narration's own scheduled span (the sentence windows' end). */
  narrationDurationMs: number;
  /** Max effective velocity AFTER the scheduling normalization
   *  (asset-space units/s; v_law × r). */
  maxEffectiveVelocity: number;
  /** Max effective acceleration AFTER the scheduling normalization
   *  (asset-space units/s²; a_law × r²). */
  maxEffectiveAcceleration: number;
  /** Max effective velocity in TRANSFORMED SCREEN space (px/s; the
   *  placement scale the caller supplies — camera zoom measured separately
   *  in the render receipts). */
  maxEffectiveScreenVelocityPxPerSec: number;
  overCapacityStrokeCount: number;
  unobservableEssentialStrokeCount: number;
  /** Per-beat semantic anchors: the beat's first stroke vs its own
   *  narration window (the redistribution's drift receipt). */
  semanticAnchors: Array<{ beatId: string; sentence: number; phrase: string; windowStartMs: number; firstStrokeStartMs: number; driftMs: number }>;
  /** The scene clock the production rides (ms). */
  finalPresentationDurationMs: number;
  /** The presentation hold at the clock's tail (ms). */
  presentationHoldMs: number;
  verdict: "feasible" | "conflict";
  conflicts: SchedulingConflict[];
  negotiation: NegotiationStep[];
  guides: GuideScheduleRow[];
}

// ---------------------------------------------------------------------------
// The audit engine — §6 over an ALREADY-SCHEDULED event list. This is the
// ONE measurement path for both the negotiation's output and the legacy
// schedules (the WB-03B-R audit rode the same arithmetic; the report now
// carries the contract).
// ---------------------------------------------------------------------------

export interface AuditScheduleInput {
  fps: number;
  durationMs: number;
  /** The placement scale per placement key (screen-space rows). */
  placementScaleOf?: (key: string) => number;
  /** Registered-ink membership: pathId → { objectId, essential, dependencies }. */
  guideMetaOf?: (assetId: string, pathId: string) => { objectId: string | null; essential: boolean; dependencies: string[] } | null;
  /** The velocity-role derivation (assetId, pathId → role). The caller
   *  passes the SAME derivation the scheduler rode (the asset role + the
   *  fillSweeps carve-out) — the audit must measure the motion the ink
   *  front actually rides (the lockstep law). Default: the id-only rule. */
  roleOf?: (assetId: string, pathId: string) => StrokeVelocityRole;
  /** The sentence windows + the beat assignment (beatSentence per guide).
   *  Absent ⇒ the anchors carry the whole-span window. */
  beatOf?: (placementKey: string, assetId: string, pathId: string) => number | null;
  beatPhrases?: ReadonlyMap<number, { beatId: string; phrase: string; startMs: number }>;
  /** The law set's presentation hold (the draw span's right edge). */
  holdMs: number;
  /** The narration's scheduled span (the sentence windows' end). */
  narrationSpanMs: number;
}

/** Audit ONE draw event list: capacity rows + scheduled outcome + the §6
 *  contract. PURE. Events must be the draw_path rows in schedule order. */
export function auditSchedule(
  events: Array<{ type: "draw_path"; assetId: string; pathId: string; placementId?: string; startMs: number; durationMs: number }>,
  geometry: Map<string, AssetGeometry>,
  input: AuditScheduleInput
): ScheduleFeasibilityReport {
  const f1 = frameMs(input.fps) * FRAME_OBSERVABILITY.framesMinimumVisible;
  const guides: GuideScheduleRow[] = [];
  let prev: { key: string; assetId: string; tip: { x: number; y: number } } | null = null;
  let groupId = -1;
  const conflicts: SchedulingConflict[] = [];
  const overCapacity: string[] = [];
  const unobservable: string[] = [];
  let maxEffV = 0;
  let maxEffA = 0;
  let maxEffVScreen = 0;
  let scheduledSum = 0;
  let travelSum = 0;
  const negotiation: NegotiationStep[] = [];
  for (const e of events) {
    const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
    if (!segs || segs.length === 0) continue;
    const key = eventPlacementKey(e);
    const role = input.roleOf?.(e.assetId, e.pathId) ?? strokeVelocityRoleOf(e.pathId);
    const scale = input.placementScaleOf?.(key) ?? 1;
    const cap = estimateGuideCapacity(segs, role, scale);
    const meta = input.guideMetaOf?.(e.assetId, e.pathId) ?? null;
    // Contact continuity + grouping (asset-space tips, same placement instance).
    const start = segs[0].points[0];
    const lastSeg = segs[segs.length - 1];
    const end = lastSeg.points[lastSeg.points.length - 1];
    const contact = prev !== null && prev.key === key && prev.assetId === e.assetId && Math.hypot(start.x - prev.tip.x, start.y - prev.tip.y) <= CONNECTED_TIP_EPS;
    if (!contact) groupId += 1; // a fresh group per pen lift; contact chains share the group
    const travelUnits = prev && prev.key === key && prev.assetId === e.assetId ? Math.hypot(start.x - prev.tip.x, start.y - prev.tip.y) : 0;
    // WP5 (Issue #120 defect 4) — the KEY GUARD: inter-beat idle (narration
    // pauses, key changes, the gap before a DIFFERENT placement's first
    // stroke) is not pen-up travel. The clock gap counts only when the
    // previous guide is the SAME placement instance — the exact guard the
    // travelUnits arithmetic rides one line above; cross-key gaps ride 0.
    const penUpTravelMs = contact || !prev || prev.key !== key || prev.assetId !== e.assetId
      ? 0
      : e.startMs - (guides.length > 0 ? guides[guides.length - 1].scheduledStartMs + guides[guides.length - 1].scheduledMs : 0);
    const r = e.durationMs > 0 ? cap.naturalMs / e.durationMs : 1;
    const effV = effectiveVelocity(cap.naturalMaxVelocity, cap.naturalMs, e.durationMs);
    const effA = effectiveAcceleration(cap.naturalMaxAbsAccel, cap.naturalMs, e.durationMs);
    maxEffV = Math.max(maxEffV, effV);
    maxEffA = Math.max(maxEffA, effA);
    maxEffVScreen = Math.max(maxEffVScreen, effV * scale); // scene units/s → px/s via the placement scale
    const overCeiling = effV > NATURAL_VELOCITY.maxUnitsPerSec * 1.001;
    if (overCeiling) overCapacity.push(`${key}::${e.pathId}`);
    const essential = meta?.essential ?? false;
    // Group span: the open group's span is finalized lazily — compute after
    // the walk (second pass below).
    guides.push({
      ...cap,
      pathId: e.pathId,
      placementKey: key,
      assetId: e.assetId,
      objectId: meta?.objectId ?? null,
      essential,
      dependencies: meta?.dependencies ?? [],
      scheduledStartMs: e.startMs,
      scheduledMs: e.durationMs,
      compressionRatio: Math.round(r * 1000) / 1000,
      effectiveVelocityMax: Math.round(effV),
      effectiveAccelMax: Math.round(effA),
      penUpTravelUnits: Math.round(travelUnits * 1000) / 1000,
      penUpTravelMs: Math.max(0, Math.round(penUpTravelMs)),
      contactContinuous: contact,
      groupId,
      observability: "independently-observable",
      beatSentence: input.beatOf?.(key, e.assetId, e.pathId) ?? -1,
    });
    scheduledSum += e.durationMs;
    travelSum += contact ? 0 : Math.max(0, penUpTravelMs);
    prev = { key, assetId: e.assetId, tip: end };
  }
  // Second pass — the observability classification needs the group spans
  // (a group's span = ALL its members' durations, the chain's head included).
  const groupSpan = new Map<number, number>();
  const groupMembers = new Map<number, number>();
  for (const g of guides) {
    groupSpan.set(g.groupId, (groupSpan.get(g.groupId) ?? 0) + g.scheduledMs);
    groupMembers.set(g.groupId, (groupMembers.get(g.groupId) ?? 0) + 1);
  }
  for (const g of guides) {
    const inGroup = (groupMembers.get(g.groupId) ?? 0) > 1;
    g.observability = classifyObservability(
      { naturalMs: g.naturalMs, scheduledMs: g.scheduledMs, essential: g.essential, inContinuousGroup: inGroup, groupSpanMs: groupSpan.get(g.groupId) ?? 0 },
      input.fps
    );
    if (g.observability === "unacceptably-compressed") {
      unobservable.push(`${g.placementKey}::${g.pathId}`);
    }
  }
  // The typed conflicts (§6).
  const drawEnd = guides.length > 0 ? Math.max(...guides.map((g) => g.scheduledStartMs + g.scheduledMs)) : 0;
  const requiredMs = guides.reduce((a, g) => a + g.naturalMs, 0) + travelSum;
  if (overCapacity.length > 0) {
    conflicts.push({
      code: "MOTION_CEILING_EXCEEDED",
      message: `${overCapacity.length}/${guides.length} scheduled strokes exceed the §5 motion ceiling after the scheduling normalization (max effective velocity ${Math.round(maxEffV)} u/s vs the ${NATURAL_VELOCITY.maxUnitsPerSec} u/s ceiling) — the available draw span (${Math.round(drawEnd)} ms) cannot host the certified ink mass (${Math.round(guides.reduce((a, g) => a + g.arcLengthUnits, 0))} units) at the law's own speeds; the schedule compressed to complete the artwork and the violation is TYPED here, never silent.`,
      negotiation,
      affectedGuides: overCapacity,
      requiredDurationMs: Math.round(input.durationMs + Math.max(0, requiredMs - scheduledSum - travelSum)),
    });
  }
  if (unobservable.length > 0) {
    conflicts.push({
      code: "OBSERVABILITY_FLOOR_BREACH",
      message: `${unobservable.length} progressive stroke(s) were scheduled below one rendered frame (${f1.toFixed(1)} ms at ${input.fps} fps) — the artwork cannot be read as drawing.`,
      negotiation,
      affectedGuides: unobservable,
      requiredDurationMs: Math.round(input.durationMs + Math.max(0, requiredMs - scheduledSum - travelSum)),
    });
  }
  const semanticAnchors: ScheduleFeasibilityReport["semanticAnchors"] = [];
  if (input.beatPhrases) {
    for (const [sentence, meta] of input.beatPhrases) {
      const rows = guides.filter((g) => g.beatSentence === sentence);
      if (rows.length === 0) continue;
      const first = Math.min(...rows.map((g) => g.scheduledStartMs));
      semanticAnchors.push({
        beatId: meta.beatId,
        sentence,
        phrase: meta.phrase,
        windowStartMs: meta.startMs,
        firstStrokeStartMs: first,
        driftMs: Math.round(first - meta.startMs),
      });
    }
  }
  return {
    version: SCHEDULE_CAPACITY_VERSION,
    fps: input.fps,
    availableDrawingTimeMs: Math.max(0, input.durationMs - input.holdMs - LEAD_IN_MS),
    requiredDrawingTimeMs: Math.round(requiredMs),
    scheduledDrawingTimeMs: Math.round(scheduledSum + travelSum),
    penUpTravelTimeMs: Math.round(travelSum),
    narrationDurationMs: Math.round(input.narrationSpanMs),
    maxEffectiveVelocity: Math.round(maxEffV),
    maxEffectiveAcceleration: Math.round(maxEffA),
    maxEffectiveScreenVelocityPxPerSec: Math.round(maxEffVScreen),
    overCapacityStrokeCount: overCapacity.length,
    unobservableEssentialStrokeCount: guides.filter((g) => g.essential && g.observability === "unacceptably-compressed").length,
    semanticAnchors,
    finalPresentationDurationMs: Math.round(input.durationMs),
    presentationHoldMs: Math.round(input.holdMs),
    verdict: conflicts.length > 0 ? "conflict" : "feasible",
    conflicts,
    negotiation,
    guides,
  };
}

// ---------------------------------------------------------------------------
// The negotiation (§4) — the beat compiler's capacity branch. Consumed by
// beat-plan.ts compileBeats when the capacityAwareScheduling law is on.
// ---------------------------------------------------------------------------

/** A work item as the beat compiler sees it (the path/text rows). */
export interface CapacityItem {
  kind: "path" | "text";
  assetId: string;
  key: string;
  id: string;
  /** The legacy weight law's ideal duration (texts ride it; paths carry it
   *  only when the LUT cannot — zero-length guards). */
  legacyMs: number;
  /** The guide's segs (path items only). */
  segs?: PathSegment[];
  /** The capacity row (path items only). */
  capacity?: GuideCapacity;
  essential: boolean;
}

export interface NegotiateWindowInput {
  /** The beat's window AFTER the existing borrow (the redistribution's own
   *  option 3/4 — the beat-plan borrow IS the redistribution + slack). */
  windowMs: number;
  fps: number;
  /** The presentation hold the scene rides (the report's tail number). */
  holdMs: number;
  /** Whether the caller AUTHORIZED the clock extension (§4 option 6). When
   *  true and the window still cannot host the demand, the items ride the
   *  required (natural) span — the caller re-derives the clock — and the
   *  conflict names the required number. When false, the schedule compresses
   *  to fit (completeness outranks) and EVERY compressed stroke is typed. */
  clockExtensionAuthorized: boolean;
}

export interface NegotiateWindowOutput {
  /** The per-item scheduled durations (same order as the input items). */
  durationsMs: number[];
  /** The per-item gap AFTER each item (the pen-up flight to the next). */
  gapsMs: number[];
  /** The negotiation's typed outcome for THIS beat's window. */
  conflicts: SchedulingConflict[];
  negotiation: NegotiationStep[];
  /** The span the window WOULD need at the negotiation's preferred pace. */
  requiredMs: number;
  scheduledMs: number;
}

/** THE NEGOTIATION for one beat window (§4, options in order):
 *
 *  1. merge-continuous-guides — contact-continuous successors (tip within
 *     CONNECTED_TIP_EPS) schedule with NO pen-up gap: one continuous
 *     observable stroke group (the observability classifier reads groups).
 *  2. eliminate-pen-ups — the remaining same-asset gaps keep the house
 *     contour beat only where the pen REALLY lifts; cross-asset flights
 *     keep PATH_GAP_MS (a necessary travel). The windows' free span is
 *     consumed by DRAWING, not by standing gaps.
 *  3. redistribute-across-windows + 4. use-scene-slack — the caller's
 *     window borrow (beat-plan's redistribution) already widened the window
 *     to the free draw span; this step RECORDS it in the negotiation log.
 *  5. narration-pauses — the micro-pause law is the beat compiler's own
 *     step (recorded here when the law is on).
 *  6. extend-scene-duration — when authorized and the demand still exceeds
 *     the window, the items ride the REQUIRED (natural) span; the caller
 *     re-derives the clock from requiredClockMs and re-plans.
 *  7. creative-decision — when NOT authorized, the schedule compresses to
 *     fit (the completion law: artwork completeness outranks pace) and
 *     every compression past a stroke's declared limits is TYPED.
 *
 * The compression respects ONE hard floor: an essential progressive stroke
 * never drops below one rendered frame (the observability floor). The
 * motion ceiling is NOT a hard floor — compressing past it is the typed
 * MOTION_CEILING_EXCEEDED conflict, never a silent acceleration.
 */
export function negotiateWindow(items: CapacityItem[], input: NegotiateWindowInput): NegotiateWindowOutput {
  const f1 = observabilityFloorMs(input.fps);
  const n = items.length;
  const durationsMs = items.map((it) => Math.max(1, Math.round(it.kind === "path" ? it.capacity?.naturalMs ?? it.legacyMs : it.legacyMs)));
  const gapsMs = new Array<number>(Math.max(0, n - 1)).fill(0);
  const negotiation: NegotiationStep[] = [];
  const conflicts: SchedulingConflict[] = [];
  // Options 1 + 2 — the pen-up economics.
  let merged = 0;
  for (let i = 0; i + 1 < n; i++) {
    const a = items[i];
    const b = items[i + 1];
    if (a.kind !== "path" || b.kind !== "path" || !a.segs || !b.segs) {
      gapsMs[i] = PATH_GAP_MS;
      continue;
    }
    const aLast = a.segs[a.segs.length - 1].points[a.segs[a.segs.length - 1].points.length - 1];
    const bFirst = b.segs[0].points[0];
    const d = Math.hypot(bFirst.x - aLast.x, bFirst.y - aLast.y);
    if (d <= CONNECTED_TIP_EPS) {
      gapsMs[i] = 0; // option 1 — one continuous group, no pen-up
      merged += 1;
    } else if (a.assetId === b.assetId && a.key === b.key) {
      gapsMs[i] = PATH_CONTOUR_GAP_MS; // option 2 — a real lift keeps the house contour beat
    } else {
      gapsMs[i] = PATH_GAP_MS; // a necessary cross-element flight
    }
  }
  // Options 1-2 eliminate the STANDING gap mass: record the reclaim.
  const legacyGapSum = n > 1 ? (n - 1) * PATH_CONTOUR_GAP_MS : 0;
  const gapSum = gapsMs.reduce((a, g) => a + g, 0);
  negotiation.push({
    option: "merge-continuous-guides",
    applied: merged > 0,
    detail: `${merged} contact-continuous junction(s) scheduled with no pen-up — one continuous observable stroke group each.`,
    deltaMs: merged > 0 ? Math.max(0, Math.round(merged * PATH_CONTOUR_GAP_MS - gapSum)) : 0,
  });
  negotiation.push({
    option: "eliminate-pen-ups",
    applied: true,
    detail: `pen-up gaps ride the necessary flights only (${gapSum} ms total vs the standing ${(n - 1) * PATH_CONTOUR_GAP_MS} ms).`,
    deltaMs: Math.max(0, legacyGapSum - gapSum),
  });
  negotiation.push({
    option: "redistribute-across-windows",
    applied: true,
    detail: "the beat window rides the fill law's redistribution (the free draw span up to the next beat's start or the presentation hold's edge).",
  });
  negotiation.push({
    option: "use-scene-slack",
    applied: true,
    detail: "the presentation hold is the scene's own tail law; the draw span consumed the slack the hold policy allows.",
  });
  // The demand vs the window.
  const naturalSum = durationsMs.reduce((a, d) => a + d, 0) + gapSum;
  if (naturalSum <= input.windowMs) {
    negotiation.push({
      option: "narration-pauses",
      applied: false,
      detail: "the window hosts the natural pace — no pauses needed.",
    });
    negotiation.push({
      option: "extend-scene-duration",
      applied: false,
      detail: "the clock already hosts the demand.",
    });
    return { durationsMs, gapsMs, conflicts, negotiation, requiredMs: Math.round(naturalSum), scheduledMs: Math.round(naturalSum) };
  }
  // The window cannot host the natural pace. Option 5 is the beat
  // compiler's micro-pause law (recorded); option 6 decides the outcome.
  negotiation.push({
    option: "narration-pauses",
    applied: false,
    detail: "the micro-pause law rides the beat compiler's own budget; it cannot reclaim the span this demand needs.",
  });
  if (input.clockExtensionAuthorized) {
    // Option 6 — ride the REQUIRED span (the caller re-derives the clock
    // from requiredClockMs and re-plans; the events below are the honest
    // natural-pace schedule the extended clock hosts).
    negotiation.push({
      option: "extend-scene-duration",
      applied: true,
      detail: `authorized — the schedule rides the required ${Math.round(naturalSum)} ms span (the caller re-derives the clock and re-plans).`,
      deltaMs: Math.round(naturalSum - input.windowMs),
    });
    return { durationsMs, gapsMs, conflicts, negotiation, requiredMs: Math.round(naturalSum), scheduledMs: Math.round(naturalSum) };
  }
  // Option 7 — compress to fit (completeness outranks pace) and TYPE every
  // stroke past its declared limits.
  negotiation.push({
    option: "extend-scene-duration",
    applied: false,
    detail: "not authorized — the schedule compresses to fit the window and every compression past a stroke's declared limits is typed below.",
  });
  negotiation.push({
    option: "creative-decision",
    applied: true,
    detail: "the typed conflict is the production's explicit request: authorize the longer clock, or accept the typed compression.",
  });
  const gapsAtFloor = gapsMs.map((g) => (g > 0 ? Math.max(18, Math.round(g * 0.5)) : 0));
  const gapSumFloor = gapsAtFloor.reduce((a, g) => a + g, 0);
  const availForDurations = Math.max(1, input.windowMs - gapSumFloor);
  // THE VISIBILITY FLOOR IS STRUCTURAL: EVERY progressive stroke (natural ≥
  // one rendered frame) keeps at least one rendered frame — the schedule
  // never commits the sub-frame defect the 30 ms legacy floor allowed. The
  // motion ceiling is NOT a hard floor — compressing past it is the typed
  // MOTION_CEILING_EXCEEDED conflict, never a silent acceleration.
  //
  // The compression scale solves Σ max(floor_i, natural_i · scale) =
  // availForDurations by bisection (monotone; 90 fixed iterations —
  // deterministic, no randomness, no clock). When even the floored sum
  // exceeds the window (the visibility floors dominate), the schedule
  // overflows into the presentation hold — itself part of the typed
  // conflict the production reports.
  const floorsMs = items.map((it) => (it.kind === "path" ? ((it.capacity?.naturalMs ?? 0) >= f1 ? f1 : 1) : Math.max(96, it.legacyMs)));
  const naturalAll = durationsMs;
  const flooredSumAt = (s: number): number => naturalAll.reduce((a, d, i) => a + Math.max(floorsMs[i], d * s), 0);
  let lo = 0;
  let hi = 1;
  if (flooredSumAt(1) <= availForDurations) {
    // Even the natural pace fits the window once the gaps gave way — ride it.
    hi = 1;
    lo = 1;
  } else {
    for (let iter = 0; iter < 90; iter++) {
      const mid = (lo + hi) / 2;
      if (flooredSumAt(mid) > availForDurations) hi = mid;
      else lo = mid;
    }
  }
  const scale = lo;
  const compressed = items.map((_, i) => Math.max(floorsMs[i], Math.round(naturalAll[i] * scale)));
  // The rounding residual walks back off the durations that still have
  // headroom above their floors (deterministic, in order).
  let overflow = compressed.reduce((a, d) => a + d, 0) - availForDurations;
  for (let i = 0; overflow > 0 && i < n; i++) {
    const head = compressed[i] - floorsMs[i];
    if (head > 0) {
      const take = Math.min(head, overflow);
      compressed[i] -= take;
      overflow -= take;
    }
  }
  // The typed conflicts, per stroke.
  const overCeiling: string[] = [];
  const subFrame: string[] = [];
  let scheduledSum = gapSumFloor;
  for (let i = 0; i < n; i++) {
    const it = items[i];
    if (it.kind !== "path" || !it.capacity) {
      scheduledSum += compressed[i];
      continue;
    }
    const sched = compressed[i];
    scheduledSum += sched;
    const effV = effectiveVelocity(it.capacity.naturalMaxVelocity, it.capacity.naturalMs, sched);
    if (effV > NATURAL_VELOCITY.maxUnitsPerSec * 1.001) {
      overCeiling.push(`${it.key}::${it.id}`);
    }
    if (it.capacity.naturalMs >= f1 && sched < f1) {
      // Structurally unreachable through THIS negotiation (the visibility
      // floor above) — the typed breach fires only when an audited schedule
      // (a legacy fill) committed the sub-frame defect.
      subFrame.push(`${it.key}::${it.id}`);
    }
  }
  if (overCeiling.length > 0) {
    conflicts.push({
      code: "MOTION_CEILING_EXCEEDED",
      message: `${overCeiling.length}/${n} strokes exceed the §5 motion ceiling after the compression the unauthorized window forced (required ${Math.round(naturalSum)} ms vs the ${Math.round(input.windowMs)} ms window). The compression is TYPED, never silent.`,
      negotiation,
      affectedGuides: overCeiling,
      requiredDurationMs: Math.round(LEAD_IN_MS + naturalSum + input.holdMs),
    });
  }
  if (subFrame.length > 0) {
    conflicts.push({
      code: "OBSERVABILITY_FLOOR_BREACH",
      message: `${subFrame.length} essential progressive stroke(s) fell below one rendered frame (${f1.toFixed(1)} ms at ${input.fps} fps).`,
      negotiation,
      affectedGuides: subFrame,
      requiredDurationMs: Math.round(LEAD_IN_MS + naturalSum + input.holdMs),
    });
  }
  return { durationsMs: compressed, gapsMs: gapsAtFloor, conflicts, negotiation, requiredMs: Math.round(naturalSum), scheduledMs: Math.round(scheduledSum) };
}

/** The REQUIRED scene clock (§4 option 6's number): lead-in + the ordered
 *  demand + the presentation hold. The caller sets scene.durationMs to
 *  THIS when it authorizes the natural duration, then re-plans. */
export function requiredClockMs(negotiate: { requiredMs: number }, holdMs: number): number {
  return Math.round(LEAD_IN_MS + negotiate.requiredMs + holdMs);
}
