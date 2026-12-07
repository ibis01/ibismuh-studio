"use client";

// WB-P5 Phase 4 (workstream A3) — the per-scene DRAWING/EVENT timeline.
//
// WHAT THIS IS: the visual time editor for ONE whiteboard scene — bars for
// every drawable event the scene's schedule produces (strokes, text, fades,
// moves), derived from the SAME effective schedule the canvas plays (the
// runtime report — the one-source law; this component owns no timing
// state), with a shared playhead bound to the studio's transport.
//
// THE EDIT LAW: an AUTO bar (the fill law derived it) becomes AUTHORED the
// moment the creator edits it — the edit writes an explicit event with the
// same claimed identity into scene.animations (eventClaimKey — the ONE
// grammar), the scheduler claims that work, and the derived copy
// disappears. An AUTHORED bar edits in place (explicit timing is senior —
// the studio's precedence law). Nothing here writes any other timing
// store; the doc's animations array is the ONLY state.
//
// DISTINCTION IS HONEST: authored bars render solid; auto bars render
// translucent — the creator always sees which timings are theirs and which
// the scheduler chose. Derived bars cannot be deleted (they are not
// stored); authored bars can.

import { useCallback, useMemo, useRef, useState } from "react";

import type { AnimationEvent, WhiteboardAssetPlacement } from "@/lib/ibismuh/whiteboard/storyboard";
import {
  MIN_BAR_MS,
  ORPHAN_LANE_KEY,
  barFromDerived,
  clampDuration,
  clampStart,
  classifyTimeline,
  lanesFor,
  snapTime,
  timelineWarnings,
  type TimelineBar,
} from "@/lib/ibismuh/whiteboard/draw-timeline-model";

const ZOOMS = [16, 32, 64, 128, 256]; // px per second
const SNAP_STEPS = [0, 50, 100, 500]; // ms grids; 0 = off
const RULER_H = 22;
const LANE_H = 26;

export interface DrawTimelineProps {
  /** The scene's EFFECTIVE clock (the canvas runtime's — never a second
   *  derivation). */
  durationMs: number;
  /** The EFFECTIVE schedule (authored verbatim + fill-law derived). */
  events: readonly AnimationEvent[];
  /** The doc's own animations (authored) — reference identity is the
   *  classifier's law. */
  authored: readonly AnimationEvent[];
  /** The scene's placements (lane order). */
  placements: readonly WhiteboardAssetPlacement[];
  /** The shared playhead (the studio's transport time). */
  playheadMs: number;
  /** Select a placement (syncs the canvas + the palette highlight). */
  onSelect: (key: string | null) => void;
  /** Seek the shared playhead (the studio pauses + seeks). */
  onSeek: (tMs: number) => void;
  /** Edit an authored event in place (index into `authored`). */
  onEditAuthored: (index: number, patch: Partial<AnimationEvent>) => void;
  /** Convert a derived bar: write the explicit event that claims it. */
  onAuthorDerived: (ev: AnimationEvent) => void;
  /** Remove an authored event (index into `authored`). */
  onRemoveAuthored: (index: number) => void;
}

type DragState = {
  bar: TimelineBar;
  laneKey: string;
  mode: "move" | "resize";
  grabX: number;
  origStart: number;
  origDur: number;
  /** Live preview (snapped) while dragging. */
  startMs: number;
  durMs: number;
  alt: boolean;
};

function barLabel(bar: TimelineBar): string {
  const ev = bar.event;
  const detail =
    ev.type === "draw_path"
      ? ev.pathId
      : ev.type === "write_text"
        ? ev.textId
        : ev.type === "reveal_color"
          ? (ev.pathId ?? "color")
          : "move";
  return `${ev.type} ${detail}`;
}

export default function DrawTimeline({
  durationMs,
  events,
  authored,
  placements,
  playheadMs,
  onSelect,
  onSeek,
  onEditAuthored,
  onAuthorDerived,
  onRemoveAuthored,
}: DrawTimelineProps) {
  const [zoomIdx, setZoomIdx] = useState(2); // 64 px/s
  const [snapIdx, setSnapIdx] = useState(2); // 100 ms
  const pxPerSec = ZOOMS[zoomIdx];
  const gridMs = SNAP_STEPS[snapIdx];
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const [dragPreview, setDragPreview] = useState<DragState | null>(null);

  const bars = useMemo(() => classifyTimeline(events, authored), [events, authored]);
  // WB-PRODUCTIZATION E3 — the mechanical warnings ride the SAME bars the
  // editor shows (the one-source law extends to the lens).
  const warnings = useMemo(() => timelineWarnings(bars), [bars]);
  const lanes = useMemo(() => lanesFor(placements, bars), [placements, bars]);
  const pxWidth = Math.max((durationMs / 1000) * pxPerSec, 1);

  const authoredIndexOf = useCallback(
    (bar: TimelineBar): number => authored.indexOf(bar.event),
    [authored]
  );

  const timeToX = useCallback((tMs: number) => (tMs / 1000) * pxPerSec, [pxPerSec]);
  const xToTime = useCallback(
    (px: number) => clampStart((px / pxPerSec) * 1000, durationMs),
    [pxPerSec, durationMs]
  );

  // ---- drag (pointer-captured on the bar; window move/up while active) ----
  const beginDrag = (bar: TimelineBar, laneKey: string, mode: "move" | "resize", e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      bar,
      laneKey,
      mode,
      grabX: e.clientX,
      origStart: bar.event.startMs,
      origDur: bar.event.durationMs,
      startMs: bar.event.startMs,
      durMs: bar.event.durationMs,
      alt: e.altKey,
    };
    setDragPreview(dragRef.current);
    onSelect(laneKey === ORPHAN_LANE_KEY ? null : laneKey);
    window.addEventListener("pointermove", onDragMove);
    window.addEventListener("pointerup", onDragUp, { once: true });
  };

  const onDragMove = (e: PointerEvent) => {
    const st = dragRef.current;
    if (!st) return;
    const dtMs = ((e.clientX - st.grabX) / pxPerSec) * 1000;
    const grid = e.altKey ? 0 : gridMs;
    if (st.mode === "move") {
      const start = clampStart(snapTime(st.origStart + dtMs, grid), durationMs);
      st.startMs = start;
      st.durMs = st.origDur;
    } else {
      const end = snapTime(st.origStart + st.origDur + dtMs, grid);
      const dur = clampDuration(Math.max(MIN_BAR_MS, end - st.origStart));
      st.durMs = dur;
      st.startMs = st.origStart;
    }
    st.alt = e.altKey;
    setDragPreview({ ...st });
  };

  const onDragUp = () => {
    window.removeEventListener("pointermove", onDragMove);
    const st = dragRef.current;
    dragRef.current = null;
    setDragPreview(null);
    if (!st) return;
    commitBar(st.bar, st.startMs, st.durMs);
  };

  const commitBar = (bar: TimelineBar, startMs: number, durMs: number) => {
    const unchanged = startMs === bar.event.startMs && durMs === bar.event.durationMs;
    if (unchanged) return; // a click, not a drag — selection already handled
    if (bar.authored) {
      const idx = authoredIndexOf(bar);
      if (idx >= 0) onEditAuthored(idx, { startMs, durationMs: durMs });
      return;
    }
    const explicit = barFromDerived(bar, startMs, durMs);
    if (explicit) onAuthorDerived(explicit);
  };

  // ---- keyboard nudging on a focused bar ----
  const nudgeBar = (bar: TimelineBar, laneKey: string, e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Enter" && e.key !== "Delete" && e.key !== "Backspace") return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Enter") {
      onSeek(bar.event.startMs);
      return;
    }
    if (e.key === "Delete" || e.key === "Backspace") {
      if (!bar.authored) return; // derived bars are not stored — nothing to delete
      const idx = authoredIndexOf(bar);
      if (idx >= 0) onRemoveAuthored(idx);
      return;
    }
    // The arrow-key step is a FIXED 100ms base (never zero) — Alt+Arrow
    // RESIZES by the base (the grid bypasses, it does not zero the step);
    // Shift multiplies ×10. Move nudges ride the snap grid when it stands.
    const dir = e.key === "ArrowRight" ? 1 : -1;
    const base = 100 * (e.shiftKey ? 10 : 1) * dir;
    if (e.altKey) {
      const dur = clampDuration(bar.event.durationMs + base);
      commitBar(bar, bar.event.startMs, dur);
    } else {
      const start = clampStart(snapTime(bar.event.startMs + base, gridMs), durationMs);
      commitBar(bar, start, bar.event.durationMs);
    }
  };

  // ---- ruler scrub (the shared playhead) ----
  const scrubTo = useCallback(
    (clientX: number) => {
      const body = bodyRef.current;
      if (!body) return;
      const rect = body.getBoundingClientRect();
      onSeek(xToTime(clientX - rect.left));
    },
    [onSeek, xToTime]
  );
  const onRulerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    scrubTo(e.clientX);
    const move = (ev: PointerEvent) => scrubTo(ev.clientX);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // ---- fit zoom ----
  const fitZoom = () => {
    const el = scrollRef.current;
    if (!el || durationMs <= 0) return;
    const target = (el.clientWidth - 8) / (durationMs / 1000);
    let best = 0;
    for (let i = 0; i < ZOOMS.length; i++) {
      if (ZOOMS[i] <= target) best = i;
    }
    setZoomIdx(best);
  };

  // Ruler tick labels: enough spacing between labels at this zoom.
  const labelEvery = Math.max(1, Math.ceil(28 / pxPerSec));
  const seconds = Math.ceil(durationMs / 1000);

  // The live preview for a bar under drag (its own render overrides).
  const previewFor = (bar: TimelineBar): { startMs: number; durMs: number } | null => {
    if (!dragPreview || dragPreview.bar !== bar) return null;
    return { startMs: dragPreview.startMs, durMs: dragPreview.durMs };
  };

  return (
    <div className="rounded-lg border border-white/10 bg-black/20 p-2" aria-label="Scene draw timeline">
      {warnings.length > 0 && (
        <div className="mb-1.5 rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-1" role="status" aria-label="Timeline warnings">
          <ul className="list-inside list-disc text-xs text-amber-100/90">
            {warnings.slice(0, 4).map((w, i) => (
              <li key={`${w.kind}:${w.atMs}:${i}`} className={w.severity === "critical" ? "font-medium" : ""}>
                {w.detail}
              </li>
            ))}
          </ul>
          {warnings.length > 4 && <p className="mt-0.5 text-xs text-amber-100/60">+{warnings.length - 4} more warning{warnings.length - 4 === 1 ? "" : "s"}</p>}
        </div>
      )}
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-white/40">
          Draw timeline — drag to retime; auto bars become authored when edited
        </p>
        <div className="ml-auto flex items-center gap-1.5 text-xs">
          <button
            onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
            disabled={zoomIdx === 0}
            className="rounded bg-white/5 px-1.5 py-0.5 text-white/60 hover:bg-white/15 disabled:opacity-40"
            aria-label="Zoom out"
            title="Zoom out"
          >
            −
          </button>
          <span className="w-12 text-center tabular-nums text-white/40">{pxPerSec} px/s</span>
          <button
            onClick={() => setZoomIdx((i) => Math.min(ZOOMS.length - 1, i + 1))}
            disabled={zoomIdx === ZOOMS.length - 1}
            className="rounded bg-white/5 px-1.5 py-0.5 text-white/60 hover:bg-white/15 disabled:opacity-40"
            aria-label="Zoom in"
            title="Zoom in"
          >
            +
          </button>
          <button onClick={fitZoom} className="rounded bg-white/5 px-1.5 py-0.5 text-white/60 hover:bg-white/15" title="Fit the scene to the width">
            Fit
          </button>
          <button
            onClick={() => setSnapIdx((i) => (i + 1) % SNAP_STEPS.length)}
            className={`rounded px-1.5 py-0.5 ${gridMs > 0 ? "bg-white/15 text-white/80" : "bg-white/5 text-white/50"} hover:bg-white/20`}
            title="Cycle the snap grid (hold Alt while dragging to bypass)"
          >
            Snap {gridMs > 0 ? `${gridMs}ms` : "off"}
          </button>
        </div>
      </div>

      {bars.length === 0 ? (
        <p className="py-3 text-center text-xs text-white/40">
          No drawable events — the fill law has nothing to schedule for this scene.
        </p>
      ) : (
        <div ref={scrollRef} className="overflow-x-auto tf-scroll">
          <div style={{ width: pxWidth + 112 }} className="relative">
            {/* ruler — the shared playhead's scrub surface */}
            <div
              className="relative cursor-ew-resize select-none border-b border-white/10"
              style={{ height: RULER_H, marginLeft: 112 }}
              onPointerDown={onRulerDown}
              role="slider"
              aria-label="Playhead position"
              aria-valuemin={0}
              aria-valuemax={Math.round(durationMs)}
              aria-valuenow={Math.round(playheadMs)}
              tabIndex={0}
              onKeyDown={(e) => {
                const step = (gridMs > 0 ? gridMs : 100) * (e.shiftKey ? 10 : 1);
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  onSeek(clampStart(playheadMs - step, durationMs));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  onSeek(clampStart(playheadMs + step, durationMs));
                } else if (e.key === "Home") {
                  e.preventDefault();
                  onSeek(0);
                } else if (e.key === "End") {
                  e.preventDefault();
                  onSeek(durationMs);
                }
              }}
            >
              {Array.from({ length: seconds + 1 }, (_, s) => (
                <div
                  key={s}
                  className="absolute top-0 h-full border-l border-white/15"
                  style={{ left: timeToX(s * 1000) }}
                  aria-hidden
                >
                  {s % labelEvery === 0 && (
                    <span className="absolute -top-0.5 left-0.5 text-xs tabular-nums leading-none text-white/35">{s}s</span>
                  )}
                </div>
              ))}
            </div>

            {/* lanes */}
            <div ref={bodyRef} className="relative" style={{ marginLeft: 0 }}>
              {lanes.map((lane) => {
                const label = lane.placement
                  ? lane.key
                  : lane.key === ORPHAN_LANE_KEY
                    ? "(orphan events)"
                    : lane.key;
                return (
                  <div key={lane.key} className="flex items-stretch" style={{ height: LANE_H }}>
                    <button
                      onClick={() => onSelect(lane.key === ORPHAN_LANE_KEY ? null : lane.key)}
                      className={`w-28 shrink-0 truncate border-r border-white/10 px-1.5 text-left text-xs leading-none ${
                        lane.placement ? "text-white/50 hover:text-white/80" : "text-amber-200/60"
                      }`}
                      title={`${label} — ${lane.bars.length} event${lane.bars.length === 1 ? "" : "s"}`}
                    >
                      {label}
                    </button>
                    <div
                      className="relative flex-1 border-b border-white/5"
                      onPointerDown={() => onSelect(lane.key === ORPHAN_LANE_KEY ? null : lane.key)}
                    >
                      {lane.bars.map((bar, bi) => {
                        const preview = previewFor(bar);
                        const startMs = preview ? preview.startMs : bar.event.startMs;
                        const durMs = preview ? preview.durMs : bar.event.durationMs;
                        const left = timeToX(startMs);
                        const width = Math.max(2, (durMs / 1000) * pxPerSec);
                        const isReveal = bar.event.type === "reveal_color";
                        const isMove = bar.event.type === "move_object";
                        return (
                          <div
                            key={`${barLabel(bar)}-${bi}`}
                            role="button"
                            tabIndex={0}
                            aria-label={`${barLabel(bar)} — ${bar.authored ? "authored" : "auto"} — ${(startMs / 1000).toFixed(2)}s for ${(durMs / 1000).toFixed(2)}s`}
                            title={`${barLabel(bar)} · ${bar.authored ? "authored (explicit event)" : "auto (fill law)"} · ${startMs}ms + ${durMs}ms\nDrag to move · edge to resize · ←/→ nudge · Alt+←/→ resize · Enter seeks · Del removes (authored)`}
                            onPointerDown={(e) => beginDrag(bar, lane.key, "move", e)}
                            onKeyDown={(e) => nudgeBar(bar, lane.key, e)}
                            className={`absolute top-1 h-[18px] cursor-grab select-none rounded-sm text-xs leading-[18px] active:cursor-grabbing ${
                              isReveal
                                ? "border border-dashed border-white/40 bg-white/10"
                                : isMove
                                  ? "border border-white/50 bg-transparent text-white/70"
                                  : bar.authored
                                    ? "bg-white/85 text-black"
                                    : "bg-white/25 text-white/80"
                            } ${preview ? "opacity-80 ring-1 ring-amber-300" : ""}`}
                            style={{ left, width }}
                          >
                            <span className="pointer-events-none block truncate px-1">
                              {width > 64 ? barLabel(bar) : ""}
                            </span>
                            {/* resize edge */}
                            <span
                              className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/40"
                              onPointerDown={(e) => beginDrag(bar, lane.key, "resize", e)}
                              aria-hidden
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* the shared playhead */}
              <div
                className="pointer-events-none absolute top-0 w-0.5 bg-amber-300"
                style={{ left: 112 + timeToX(playheadMs), height: lanes.length * LANE_H }}
                aria-hidden
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
