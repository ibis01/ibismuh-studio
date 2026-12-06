// timeline-edit.ts — the TIMELINE EDIT CONTROLS (the parity review's Phase 4: "multi-track editing, range selection, snapping, ripple timing, lock/mute/solo, batch duration changes" — the pure model half).
//
// THE ONE-SOURCE LAW (draw-timeline-model.ts's own header, extended): this
// module owns NO timing state. Every function is a PURE transform over the
// doc's only timing store (`scene.animations`) or over the effective
// schedule's snap targets — an edit is a request the studio commits
// through its existing mutation paths (updateEvent/addEvent), never a
// second clock. The component layer composes these verbs into drag
// handles, magnetic snapping and ripple edits.
//
// THE LOCK LAW: a scene may carry `timelineLocks` — placement keys (or
// compound group ids) whose timing the editor refuses to touch. The verbs
// here enforce it server-side too (a locked key's retime/ripple returns
// null — fail-closed, the group ops' own law).
//
// THE ONE-HAND LAW WARNER: the fill law packs strokes back-to-back; an
// authored overlap means two strokes claim one clock window (the
// choreography compile already refuses one). findOverlaps is the QC lane's
// warning — the timeline SHOWS the pair, the author decides.
//
// Laws (pinned by scripts/test-whiteboard-timeline-edit.mts):
//   · PURE — arrays in, arrays out; never mutates; deterministic.
//   · IDENTITY — an edit replaces exactly ONE event (by reference
//     identity when the caller passes the schedule's own objects, else by
//     deep equality on the claim identity); everything else stays
//     byte-identical.
//   · FAIL-CLOSED — a locked key, an unknown event, a junk duration
//     refuses (null), never a silent half-edit.
//   · SNAP — nearest target within tolerance, ties break to the earlier
//     target; no targets → the raw time (rounded).
import type { AnimationEvent } from "./storyboard";
import { MIN_BAR_MS } from "./draw-timeline-model";
import type { WordAnchors } from "./timing";

/** The word text a snap tooltip shows — the anchors carry indexes, not
 *  text; the caller may attach an optional `narration` string beside the
 *  anchors (the label seam — a tolerant read, never a second anchor
 *  vocabulary; the engine's own WordAnchors type stays untouched). */
type AnchorsWithLabel = WordAnchors & { narration?: string };

function wordLabel(anchors: WordAnchors | undefined, index: number): string | undefined {
  const words = (anchors as AnchorsWithLabel | undefined)?.narration?.split(/\s+/);
  return words?.[index] !== undefined ? words[index] : undefined;
}

// ---------------------------------------------------------------------------
// Snap targets — the magnetic grid the timeline snaps to
// ---------------------------------------------------------------------------

export type SnapTargetKind = "event-start" | "event-end" | "word" | "scene-boundary" | "grid";

export interface SnapTarget {
  ms: number;
  kind: SnapTargetKind;
  /** The human label the timeline's tooltip shows ("the word \"bridge\""). */
  label?: string;
}

/** Build the scene's snap targets: the schedule's event edges, the word
 *  anchors' boundaries, the scene boundary, and (optionally) a grid. */
export function snapTargetsForScene(
  schedule: readonly AnimationEvent[],
  opts: { durationMs: number; anchors?: WordAnchors; gridMs?: number }
): SnapTarget[] {
  const targets: SnapTarget[] = [];
  for (const e of schedule) {
    targets.push({ ms: Math.round(e.startMs), kind: "event-start" });
    targets.push({ ms: Math.round(e.startMs + e.durationMs), kind: "event-end" });
  }
  for (const w of opts.anchors?.byWord ?? []) {
    const label = wordLabel(opts.anchors, w.index);
    targets.push({ ms: Math.round(w.startMs), kind: "word", ...(label !== undefined ? { label } : {}) });
    targets.push({ ms: Math.round(w.endMs), kind: "word", ...(label !== undefined ? { label } : {}) });
  }
  targets.push({ ms: Math.round(opts.durationMs), kind: "scene-boundary", label: "scene end" });
  if (opts.gridMs !== undefined && opts.gridMs > 0) {
    for (let t = 0; t <= opts.durationMs; t += opts.gridMs) {
      targets.push({ ms: t, kind: "grid" });
    }
  }
  return targets.sort((a, b) => a.ms - b.ms);
}

/** The nearest target within tolerance (ties break to the EARLIER target —
 *  deterministic). Returns null when nothing is in range. */
export function snapMs(
  tMs: number,
  targets: readonly SnapTarget[],
  toleranceMs = 90
): { ms: number; kind: SnapTargetKind; label?: string } | null {
  if (!Number.isFinite(tMs)) return null;
  let best: SnapTarget | null = null;
  let bestDist = Number.MAX_SAFE_INTEGER;
  for (const t of targets) {
    const dist = Math.abs(t.ms - tMs);
    if (dist < bestDist || (dist === bestDist && best !== null && t.ms < best.ms)) {
      if (dist <= toleranceMs) {
        best = t;
        bestDist = dist;
      }
    }
  }
  return best ? { ms: best.ms, kind: best.kind, ...(best.label !== undefined ? { label: best.label } : {}) } : null;
}

// ---------------------------------------------------------------------------
// The edit verbs — pure transforms over the doc's animations
// ---------------------------------------------------------------------------

/** Deep identity match for one event (the caller may pass a copied bar's
 *  event — reference identity is not always available across the seam). */
function sameEvent(a: AnimationEvent, b: AnimationEvent): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

export interface EditOpts {
  /** The locked keys (placement keys or group ids) — edits touching them
   *  refuse (null). The event's placement key AND its group id both gate. */
  locked?: ReadonlySet<string>;
  /** The event's group id (when the caller resolved it) — a locked group
   *  refuses even when the event itself is not named by the lock. */
  groupId?: string;
}

function editLocked(e: AnimationEvent, opts?: EditOpts): boolean {
  if (opts?.locked === undefined) return false;
  const key = "placementId" in e && e.placementId ? e.placementId : e.assetId;
  if (opts.locked.has(key)) return true;
  if (opts.groupId !== undefined && opts.locked.has(opts.groupId)) return true;
  return false;
}

/** Retime one event: a new start and/or duration (duration floor
 *  MIN_BAR_MS). Returns the new array, or null when the event is unknown
 *  or locked. PURE — the input array and its events are never mutated. */
export function retimeEvent(
  events: readonly AnimationEvent[],
  target: AnimationEvent,
  next: { startMs?: number; durationMs?: number },
  opts?: EditOpts
): AnimationEvent[] | null {
  if (editLocked(target, opts)) return null;
  if (!events.some((e) => sameEvent(e, target))) return null;
  const startMs = next.startMs !== undefined ? Math.max(0, Math.round(next.startMs)) : target.startMs;
  const durationMs = next.durationMs !== undefined ? Math.max(MIN_BAR_MS, Math.round(next.durationMs)) : target.durationMs;
  if (startMs === target.startMs && durationMs === target.durationMs) {
    return [...events]; // a no-op edit still passes through the commit seam
  }
  return events.map((e) =>
    sameEvent(e, target)
      ? ({ ...e, startMs, durationMs } as AnimationEvent)
      : e
  );
}

/**
 * RIPPLE: shift every event whose start sits at/after `boundaryMs` by
 * `deltaMs` (the drag-handle ripple edit — the board's later work moves
 * with the edited bar). Locked events DO NOT move (they hold the wave);
 * the return names how many moved so the editor can show the receipt.
 * PURE.
 */
export function rippleEvents(
  events: readonly AnimationEvent[],
  boundaryMs: number,
  deltaMs: number,
  opts?: EditOpts
): { events: AnimationEvent[]; moved: number } {
  if (!Number.isFinite(deltaMs) || deltaMs === 0) return { events: [...events], moved: 0 };
  let moved = 0;
  const next = events.map((e) => {
    if (e.startMs < boundaryMs) return e;
    if (editLocked(e, opts)) return e;
    moved++;
    return { ...e, startMs: Math.max(0, Math.round(e.startMs + deltaMs)) } as AnimationEvent;
  });
  return { events: next, moved };
}

/** BATCH duration: every event matching the predicate rides the new
 *  duration (the multi-select's batch edit). Locked events refuse the
 *  batch — the return names the refusals. PURE. */
export function batchDuration(
  events: readonly AnimationEvent[],
  predicate: (e: AnimationEvent) => boolean,
  durationMs: number,
  opts?: EditOpts
): { events: AnimationEvent[]; changed: number; refused: string[] } {
  const refused: string[] = [];
  let changed = 0;
  const next = events.map((e) => {
    if (!predicate(e)) return e;
    if (editLocked(e, opts)) {
      refused.push("placementId" in e && e.placementId ? e.placementId : e.assetId);
      return e;
    }
    changed++;
    return { ...e, durationMs: Math.max(MIN_BAR_MS, Math.round(durationMs)) } as AnimationEvent;
  });
  return { events: next, changed, refused };
}

/** The event's claim key (eventClaimKey restated locally to keep this
 *  module leaf-pure over the timing import it already carries). */
export function claimKeyOf(e: AnimationEvent): string | null {
  if (e.type === "draw_path") return `${e.placementId ?? e.assetId}::${e.pathId}`;
  if (e.type === "write_text") return `${e.placementId ?? e.assetId}::text:${e.textId}`;
  if (e.type === "reveal_color") return `${e.placementId ?? e.assetId}::color${e.pathId ? ":" + e.pathId : ""}`;
  return null;
}

/** The OVERLAP warner: every pair of pen events (draw_path / write_text)
 *  whose clock windows intersect — the one-hand law's QC warning. The
 *  pairs come back in schedule order (deterministic). */
export function findOverlaps(
  events: readonly AnimationEvent[]
): { a: AnimationEvent; b: AnimationEvent }[] {
  const pen = events
    .filter((e): e is Extract<AnimationEvent, { type: "draw_path" | "write_text" }> => e.type === "draw_path" || e.type === "write_text")
    .sort((x, y) => x.startMs - y.startMs || x.durationMs - y.durationMs);
  const pairs: { a: AnimationEvent; b: AnimationEvent }[] = [];
  for (let i = 0; i < pen.length; i++) {
    for (let j = i + 1; j < pen.length; j++) {
      const a = pen[i];
      const b = pen[j];
      if (b.startMs >= a.startMs + a.durationMs) break; // sorted — the rest are clear
      pairs.push({ a, b });
    }
  }
  return pairs;
}
