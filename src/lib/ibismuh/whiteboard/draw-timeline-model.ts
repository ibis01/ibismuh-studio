// WB-P5 Phase 4 (workstream A3) — the per-scene DRAWING/EVENT timeline's
// pure model.
//
// THE ONE-SOURCE LAW: this module owns NO timing state. The bars it
// classifies come from the SAME effective schedule the preview plays (the
// canvas's runtime report — beatSceneEvents, the seam the render and the
// editor share), and every edit it shapes is written back into the doc's
// ONLY timing store: `scene.animations` (the authored events the scheduler
// already treats as senior — the studio's precedence law). There is no
// second clock and no shadow schedule here; a drag is a mutation request,
// not a state.
//
// AUTHORED vs AUTO: the effective schedule carries the doc's explicit
// events VERBATIM (scheduleScene and compileBeats both push
// scene.animations by reference) followed by the fill law's derived work.
// Classification is therefore EXACT by object identity against the doc's
// own animations array — a derived bar the creator edits is CONVERTED by
// writing an explicit event with the same claimed identity (eventClaimKey
// — the ONE grammar in timing.ts), after which the scheduler claims that
// path/text and the derived copy disappears. The battery pins the loop.

import {
  eventClaimKey,
  estimateNarrationMs,
} from "./timing";
import { eventPlacementKey, placementKey, type AnimationEvent, type WhiteboardAssetPlacement } from "./storyboard";

// ---------------------------------------------------------------------------
// Bars and lanes
// ---------------------------------------------------------------------------

/** One drawable bar on the timeline: an event from the EFFECTIVE schedule
 *  (authored verbatim or fill-law derived) plus its classification. */
export interface TimelineBar {
  /** The event AS THE SCHEDULER EMITTED it (authored bars are the doc's
   *  own objects — reference identity is the law). */
  event: AnimationEvent;
  /** True = an explicit event from scene.animations (senior). False = the
   *  fill law derived it from the geometry. */
  authored: boolean;
  /** The claimed-key string when the scheduler claims this work
   *  (draw_path/write_text/reveal_color); null for move_object. */
  claimKey: string | null;
}

/** Classify the effective schedule's events against the doc's authored
 *  animations. PURE: reads references, builds nothing mutable. The events
 *  arrive sorted by startMs (the schedulers sort); the bars keep that
 *  order. */
export function classifyTimeline(
  events: readonly AnimationEvent[],
  authored: readonly AnimationEvent[]
): TimelineBar[] {
  const authoredSet = new Set<AnimationEvent>(authored);
  return events.map((event) => ({
    event,
    authored: authoredSet.has(event),
    claimKey: eventClaimKey(event),
  }));
}

/** One lane: a placement instance (its identity key) and its bars, in the
 *  scene's placement order. Events whose identity key matches NO placement
 *  (hand-authored orphans — an honest display, never hidden) land in the
 *  trailing ORPHAN lane. */
export interface TimelineLane {
  /** The placement identity key (eventPlacementKey); the orphan lane's
   *  key is the ORPHAN_LANE_KEY sentinel. */
  key: string;
  /** The placement when the lane is real (null for the orphan lane). */
  placement: WhiteboardAssetPlacement | null;
  bars: TimelineBar[];
}

export const ORPHAN_LANE_KEY = "::orphan::";

/** Group the bars into placement-ordered lanes. Pure. */
export function lanesFor(
  placements: readonly WhiteboardAssetPlacement[],
  bars: readonly TimelineBar[]
): TimelineLane[] {
  const byKey = new Map<string, TimelineBar[]>();
  const orphan: TimelineBar[] = [];
  for (const bar of bars) {
    const key = eventPlacementKey(bar.event);
    const known = placements.some((pl) => placementKey(pl) === key);
    if (!known) orphan.push(bar);
    else {
      const list = byKey.get(key) ?? [];
      list.push(bar);
      byKey.set(key, list);
    }
  }
  const lanes: TimelineLane[] = placements.map((pl) => ({
    key: placementKey(pl),
    placement: pl,
    bars: byKey.get(placementKey(pl)) ?? [],
  }));
  if (orphan.length > 0) {
    lanes.push({ key: ORPHAN_LANE_KEY, placement: null, bars: orphan });
  }
  return lanes;
}

// ---------------------------------------------------------------------------
// Edit shaping (pure transforms the component commits through the studio's
// existing mutation paths — updateEvent/addEvent; nothing here mutates)
// ---------------------------------------------------------------------------

/** The minimum bar duration (the studio's numeric inputs share the floor). */
export const MIN_BAR_MS = 50;

/** Clamp a bar's start into [0, durationMs] (integer). */
export function clampStart(startMs: number, durationMs: number): number {
  return Math.min(Math.max(0, Math.round(startMs)), Math.max(0, Math.round(durationMs)));
}

/** Clamp a bar's duration to ≥ MIN_BAR_MS (the numeric inputs' floor). */
export function clampDuration(durationMs: number): number {
  return Math.max(MIN_BAR_MS, Math.round(durationMs));
}

/** Snap a time to the grid (gridMs ≤ 0 or disabled → the input, rounded). */
export function snapTime(tMs: number, gridMs: number): number {
  if (!Number.isFinite(tMs)) return 0;
  if (!(gridMs > 0)) return Math.max(0, Math.round(tMs));
  return Math.max(0, Math.round(tMs / gridMs) * gridMs);
}

// ---------------------------------------------------------------------------
// WB-PRODUCTIZATION E3 — the timeline warnings: the mechanical lenses the
// editor displays (and the benchmark receipts record). PURE, deterministic,
// stable order (sub-floor bars first, then overlaps by start time).
//
//   · sub-floor-bar — an event shorter than MIN_BAR_MS (a bar the editor's
//     own numeric inputs cannot even represent — the honest flag);
//   · one-hand-overlap — two INK events (draw_path/write_text) running at
//     the same time: the board has ONE hand; the fill law never does this,
//     an authored event can (critical — the render will look broken);
//   · emphasis-ink-collision — a move_object overlapping an ink event of
//     the SAME element (the emphasis moves what is still being drawn);
//   · move-fight — two move_object events of the same element overlapping
//     (two motions fight over one placement; the last writer wins at the
//     render, which reads as a teleport).
// ---------------------------------------------------------------------------

export interface TimelineWarning {
  kind: "sub-floor-bar" | "one-hand-overlap" | "emphasis-ink-collision" | "move-fight";
  severity: "warning" | "critical";
  /** The element key the warning addresses (absent for a bare sub-floor). */
  key?: string;
  atMs: number;
  detail: string;
}

const INK_KINDS = new Set(["draw_path", "write_text"]);

export function timelineWarnings(bars: readonly TimelineBar[]): TimelineWarning[] {
  const warnings: TimelineWarning[] = [];
  const keyOf = (b: TimelineBar): string => eventPlacementKey(b.event);

  // 1. sub-floor bars
  for (const b of bars) {
    if (b.event.durationMs < MIN_BAR_MS) {
      warnings.push({
        kind: "sub-floor-bar",
        severity: "warning",
        key: keyOf(b),
        atMs: b.event.startMs,
        detail: `a ${b.event.type} bar runs ${b.event.durationMs}ms — below the ${MIN_BAR_MS}ms floor the editor's inputs share`,
      });
    }
  }

  // 2. one-hand overlaps: ink events pairwise (sorted by start; the pair
  //    check is the honest mechanical truth — the fill law never overlaps).
  const ink = bars.filter((b) => INK_KINDS.has(b.event.type));
  for (let i = 0; i < ink.length; i++) {
    for (let j = i + 1; j < ink.length; j++) {
      const a = ink[i].event;
      const b = ink[j].event;
      if (a.startMs < b.startMs + b.durationMs && b.startMs < a.startMs + a.durationMs) {
        warnings.push({
          kind: "one-hand-overlap",
          severity: "critical",
          key: keyOf(ink[j]),
          atMs: Math.max(a.startMs, b.startMs),
          detail: `two ink events draw at once (${keyOf(ink[i])} and ${keyOf(ink[j])}) — the board has ONE hand`,
        });
      }
    }
  }

  // 3. emphasis vs ink (same element) + 4. move fights
  const moves = bars.filter((b) => b.event.type === "move_object");
  for (const m of moves) {
    const mk = keyOf(m);
    for (const b of ink) {
      const bk = keyOf(b);
      if (bk !== mk) continue;
      if (m.event.startMs < b.event.startMs + b.event.durationMs && b.event.startMs < m.event.startMs + m.event.durationMs) {
        warnings.push({
          kind: "emphasis-ink-collision",
          severity: "warning",
          key: mk,
          atMs: Math.max(m.event.startMs, b.event.startMs),
          detail: `the emphasis moves "${mk}" while its ink is still drawing`,
        });
      }
    }
  }
  for (let i = 0; i < moves.length; i++) {
    for (let j = i + 1; j < moves.length; j++) {
      const a = moves[i].event;
      const b = moves[j].event;
      const ak = keyOf(moves[i]);
      const bk = keyOf(moves[j]);
      if (ak !== bk) continue;
      if (a.startMs < b.startMs + b.durationMs && b.startMs < a.startMs + a.durationMs) {
        warnings.push({
          kind: "move-fight",
          severity: "warning",
          key: ak,
          atMs: Math.max(a.startMs, b.startMs),
          detail: `two motions move "${ak}" at once — the last writer wins at the render (reads as a teleport)`,
        });
      }
    }
  }

  return warnings;
}

/** Build the EXPLICIT event that converts a derived bar into an authored
 *  one (the creator grabbed an auto bar). Copies ONLY the identity + the
 *  edited timing — a shallow copy of a scheduler-emitted event is exactly
 *  its shape, but the per-type rebuild makes that contract explicit (no
 *  derived-only field can leak into the doc). */
export function barFromDerived(bar: TimelineBar, startMs: number, durationMs: number): AnimationEvent | null {
  const ev = bar.event;
  const placement = "placementId" in ev && ev.placementId ? { placementId: ev.placementId } : {};
  const s = clampStart(startMs, Number.MAX_SAFE_INTEGER);
  const d = clampDuration(durationMs);
  switch (ev.type) {
    case "draw_path":
      return { type: "draw_path", assetId: ev.assetId, ...placement, pathId: ev.pathId, startMs: s, durationMs: d };
    case "write_text":
      return { type: "write_text", assetId: ev.assetId, ...placement, textId: ev.textId, startMs: s, durationMs: d };
    case "reveal_color":
      return {
        type: "reveal_color",
        assetId: ev.assetId,
        ...placement,
        ...(ev.pathId ? { pathId: ev.pathId } : {}),
        startMs: s,
        durationMs: d,
      };
    case "move_object":
      return { type: "move_object", assetId: ev.assetId, ...placement, startMs: s, durationMs: d, to: ev.to };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// A4 — the ink-floor seam's honest report
// ---------------------------------------------------------------------------

/** Where the scene's clock came from (the same precedence sceneDurationMs
 *  applies: authored > VO-measured > estimate). */
export type ClockSource = "authored" | "vo" | "estimate";

/** The clock report the canvas's runtime derives (ONE derivation, shared
 *  by the transport, the timeline and the warning below). */
export interface ClockReport {
  /** The EFFECTIVE scene clock (what the preview and the render both run):
   *  the BASE scheduling clock (the ink window's own law) — the authored
   *  pause-before-next rides `pauseMs` separately so a pause can never
   *  mask an ink deficit. */
  durationMs: number;
  /** The fill law's minimal completing clock for this scene's ink (null
   *  when the caller could not derive it — honest absence). */
  inkFloorMs: number | null;
  source: ClockSource;
  /** A-contract — the scene's authored pause-before-next (absent/0 = none).
   *  The absolute span the transport runs = durationMs + pauseMs. */
  pauseMs?: number;
}

// ---------------------------------------------------------------------------
// A-contract — the overrun REMEDIES (the plan's §A ask: dense scenes report
// the exact overrun AND the named remedies, never a silent carry).
// ---------------------------------------------------------------------------

/** The named remedies for a scene whose ink does not fit its spoken beat —
 *  the closed vocabulary the diagnostics surface (the studio maps each to
 *  human text + an actionable control where one exists). */
export type OverrunRemedy = "extend-beat" | "reduce-density" | "compress-ink" | "split-scene";

/** The remedies for an authored clock that cuts its ink (the deficit case).
 *  Derived clocks ride the floor — no remedies to offer. Pure. */
export function overrunRemedies(report: ClockReport): OverrunRemedy[] {
  if (!inkFloorDeficit(report)) return [];
  return ["extend-beat", "reduce-density", "compress-ink", "split-scene"];
}

/** The authored-clock-vs-ink-floor verdict (A4): an AUTHORED clock below
 *  the ink floor CUTS the drawing mid-stroke (the byte law keeps the
 *  author senior — so this is a WARNING with numbers, never a silent
 *  retiming). Derived clocks already ride the floor (no deficit). Pure. */
export function inkFloorDeficit(report: ClockReport): { deficitMs: number; authored: boolean } | null {
  if (report.inkFloorMs == null || !Number.isFinite(report.inkFloorMs)) return null;
  if (report.source !== "authored") return null;
  const deficit = Math.round(report.inkFloorMs - report.durationMs);
  if (deficit <= 0) return null;
  return { deficitMs: deficit, authored: true };
}

/** The drawing workload's honest share of the narration budget (A4's
 *  voice-aware numbers): how much of the scene clock the ink needs vs the
 *  spoken/estimated budget. Returns null when either side is unknown. */
export function inkShareOfBudget(report: ClockReport, narration: string): { inkMs: number; budgetMs: number; ratio: number } | null {
  if (report.inkFloorMs == null || !Number.isFinite(report.inkFloorMs) || report.inkFloorMs <= 0) return null;
  const budget = estimateNarrationMs(narration);
  if (!(budget > 0)) return null;
  return {
    inkMs: Math.round(report.inkFloorMs),
    budgetMs: budget,
    ratio: Math.round((report.inkFloorMs / budget) * 100) / 100,
  };
}
