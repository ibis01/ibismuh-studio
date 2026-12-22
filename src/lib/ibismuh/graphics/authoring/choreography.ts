// GFX-SPRINT-05 — the motion choreography compiler (Phase 7).
//
// Animation as a DAG of semantic events with the GFX-05 composition ops
// (sequence / parallel / stagger / after / hold / followPath / focus /
// matchTransition), topological scheduling on INTEGER frames, and the
// law:
//
//   start = max(explicitEarliestStart, dependencyEndTimes + delayAfter)
//
// The easing story lives in contracts.EASING_POLICY (intents → the Stage-S
// closed curve table); an unsupported curve NAME cannot be expressed.
// Conflicting overlapping writes to one target+property refuse (validation
// reports AUTH-093; the scheduler re-checks on the SCHEDULED windows —
// dependencies move starts, so the overlap law re-applies post-schedule).
//
// PURE — no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import type { MotionEvent, SceneInstance } from "./contracts";
import { quadraticAt, type Vec2 } from "./geometry";

export interface ScheduleIssue {
  code: string;
  message: string;
}

export interface ScheduledEvent {
  event: MotionEvent;
  /** The effective integer start frame (the scheduling law). */
  start: number;
  end: number;
}

export interface EventSchedule {
  scheduled: ScheduledEvent[];
  issues: ScheduleIssue[];
}

/** Topological scheduling (Kahn, stable by input order — deterministic). */
export function scheduleEvents(events: readonly MotionEvent[]): EventSchedule {
  const issues: ScheduleIssue[] = [];
  const endAt = new Map<string, number>();
  const scheduled: ScheduledEvent[] = [];
  const done = new Set<string>();

  let pending = events.slice();
  let guard = 0;
  while (pending.length > 0 && guard <= events.length + 1) {
    const ready = pending.filter((e) => e.dependencies.every((d) => done.has(d)));
    if (ready.length === 0) {
      issues.push({
        code: "CHORE-010",
        message: `event dependency cycle among [${pending.map((e) => e.id).join(", ")}] — the DAG refuses`,
      });
      break;
    }
    for (const e of ready) {
      const depEnds = e.dependencies.map((d) => endAt.get(d) ?? 0);
      const delay = e.delayAfterDependencies ?? 0;
      const start = Math.max(e.startFrame, ...depEnds.map((n) => n + delay));
      const end = start + e.durationFrames;
      endAt.set(e.id, end);
      scheduled.push({ event: e, start, end });
      done.add(e.id);
    }
    pending = pending.filter((e) => !done.has(e.id));
    guard++;
  }

  // Post-schedule overlap law: dependencies can SHIFT starts — re-check
  // conflicting writes on the scheduled windows.
  for (let i = 0; i < scheduled.length; i++) {
    for (let j = i + 1; j < scheduled.length; j++) {
      const a = scheduled[i];
      const b = scheduled[j];
      if (a.event.targetId === b.event.targetId && a.event.property === b.event.property) {
        if (a.start < b.end && b.start < a.end) {
          issues.push({
            code: "CHORE-020",
            message: `conflicting writes after scheduling: "${a.event.id}" [${a.start}, ${a.end}) and "${b.event.id}" [${b.start}, ${b.end}) both drive ${a.event.property} on "${a.event.targetId}"`,
          });
        }
      }
    }
  }

  scheduled.sort((x, y) => x.start - y.start || (x.event.id < y.event.id ? -1 : x.event.id > y.event.id ? 1 : 0));
  return { scheduled, issues };
}

// ---------------------------------------------------------------------------
// The composition ops (Phase 7, verbatim vocabulary)
// ---------------------------------------------------------------------------

/** `sequence(events)` — chain each event onto the previous one's end. */
export function sequence(events: MotionEvent[]): MotionEvent[] {
  for (let i = 1; i < events.length; i++) {
    const prev = events[i - 1];
    const cur = events[i];
    if (!cur.dependencies.includes(prev.id)) cur.dependencies = [...cur.dependencies, prev.id];
  }
  return events;
}

/** `parallel(events)` — no ordering constraint is added; events may still
 *  carry their own explicit starts/dependencies. */
export function parallel(events: MotionEvent[]): MotionEvent[] {
  return events;
}

/** `stagger(events, intervalFrames)` — explicit integer-frame starts at a
 *  fixed interval (the entrance-stagger law: 2–5 frames at 24 fps). */
export function stagger(events: MotionEvent[], intervalFrames: number): MotionEvent[] {
  if (!Number.isInteger(intervalFrames) || intervalFrames < 0) {
    throw new Error("stagger: intervalFrames must be a non-negative integer");
  }
  return events.map((e, i) => ({
    ...e,
    startFrame: events[0].startFrame + i * intervalFrames,
  }));
}

/** `after(eventId, delayFrames)` — attach a delayed dependency. */
export function after(event: MotionEvent, eventId: string, delayFrames: number): MotionEvent {
  if (!Number.isInteger(delayFrames) || delayFrames < 0) {
    throw new Error("after: delayFrames must be a non-negative integer");
  }
  return {
    ...event,
    dependencies: event.dependencies.includes(eventId) ? event.dependencies : [...event.dependencies, eventId],
    delayAfterDependencies: delayFrames,
  };
}

/** `hold(durationFrames)` — the spacer the sequence builders use: returns
 *  the frame an event following `frame` must start at. */
export function hold(frame: number, durationFrames: number): number {
  if (!Number.isInteger(durationFrames) || durationFrames <= 0) {
    throw new Error("hold: durationFrames must be a positive integer");
  }
  return frame + durationFrames;
}

/** `followPath(targetId, waypoints, opts)` — a position event pair whose
 *  tween keys ride the smoothed waypoint path (the document compiler
 *  samples the quadratic join). One event carries BOTH axes' waypoints;
 *  the compiler emits the dx/dy channel keys. */
export function followPath(
  targetId: string,
  waypoints: readonly Vec2[],
  opts: { id: string; startFrame: number; durationFrames: number; purpose?: MotionEvent["purpose"]; easing?: MotionEvent["easing"]; dependencies?: string[] },
): MotionEvent {
  if (waypoints.length < 2) {
    throw new Error("followPath: at least two waypoints are required");
  }
  return {
    id: opts.id,
    targetId,
    property: "position.x",
    from: waypoints[0][0],
    to: waypoints[waypoints.length - 1][0],
    startFrame: opts.startFrame,
    durationFrames: opts.durationFrames,
    easing: opts.easing ?? "standard",
    dependencies: opts.dependencies ?? [],
    purpose: opts.purpose ?? "movement",
    waypoints: waypoints.map((w) => [w[0], w[1]] as Vec2),
  };
}

/** `focus(targetId, durationFrames)` — the signaling pulse (the multimedia-
 *  learning emphasis law): a scale event the compiler turns into the
 *  element's emphasis motion. */
export function focus(
  targetId: string,
  opts: { id: string; startFrame: number; durationFrames: number; dependencies?: string[]; amount?: number },
): MotionEvent {
  return {
    id: opts.id,
    targetId,
    property: "scale",
    from: 1,
    to: opts.amount ?? 1.12,
    startFrame: opts.startFrame,
    durationFrames: opts.durationFrames,
    easing: "standard",
    dependencies: opts.dependencies ?? [],
    purpose: "emphasis",
  };
}

/** `matchTransition(sourceId, targetId)` — the continuity marker event:
 *  a fade the compiler pairs with the continuity module's anchor law. */
export function matchTransition(
  targetId: string,
  opts: { id: string; startFrame: number; durationFrames: number },
): MotionEvent {
  return {
    id: opts.id,
    targetId,
    property: "opacity",
    from: 0,
    to: 1,
    startFrame: opts.startFrame,
    durationFrames: opts.durationFrames,
    easing: "entrance",
    dependencies: [],
    purpose: "continuity",
  };
}

// ---------------------------------------------------------------------------
// Tween-key sampling (the compile-side helper the document compiler uses)
// ---------------------------------------------------------------------------

/** Sample the event's position path into (dx, dy) keys across the window:
 *  the waypoints' quadratic-smoothed polyline, evaluated at uniform
 *  normalized steps (bounded count — the tweenKeysPerChannelMax wall is
 *  respected by the compiler's own clamp). */
export function samplePathKeys(
  waypoints: readonly Vec2[],
  steps: number,
): Vec2[] {
  if (waypoints.length < 2) return [[waypoints[0]?.[0] ?? 0, waypoints[0]?.[1] ?? 0]];
  const pts: Vec2[] = [];
  const n = Math.max(2, Math.min(steps, 16)); // 17 keys total = the wall minus one
  for (let s = 0; s <= n; s++) {
    const t = s / n;
    const seg = Math.min(Math.floor(t * (waypoints.length - 1)), waypoints.length - 2);
    const local = waypoints.length > 2 ? t * (waypoints.length - 1) - seg : t;
    const a = waypoints[seg];
    const b = waypoints[seg + 1];
    // quadratic smoothing through the segment midpoint
    const mid: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    pts.push(quadraticAt(a, mid, b, local));
  }
  return pts;
}

/** The animated-instance predicate the compiler uses: an instance is
 *  animated if any event targets it (or the camera drives it via a
 *  parent's camera.* — parents move with their children implicitly). */
export function animatedInstanceIds(events: readonly MotionEvent[], instances: readonly SceneInstance[]): Set<string> {
  const ids = new Set<string>();
  for (const e of events) {
    if (e.targetId === "camera") continue;
    ids.add(e.targetId);
    // events on a parent move the whole subtree
    const inst = instances.find((i) => i.id === e.targetId);
    if (inst !== undefined) {
      let cursor = inst;
      const seen = new Set<string>([inst.id]);
      for (;;) {
        const parent = instances.find((i) => i.id === cursor.parentId);
        if (parent === undefined || seen.has(parent.id)) break;
        ids.add(parent.id);
        seen.add(parent.id);
        cursor = parent;
      }
    }
  }
  return ids;
}
