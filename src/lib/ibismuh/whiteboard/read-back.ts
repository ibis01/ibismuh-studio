// whiteboard/read-back.ts — THE EDIT-BACK ADAPTER (ADR 0002, multi-engine
// S6 — the roadmap's highest-risk seam, closed READ-ONLY first).
//
// THE SEAM: the universal timeline (Video.timeline — the assembled
// AssembledTimeline the Editing Studio edits) carries the composition
// clock; the whiteboard doc carries the DRAWING clock (scene.animations —
// the one-source law draw-timeline-model.ts owns). Before this module the
// two never met: a scene trimmed on the universal timeline changed the
// window the composition gives the drawing, and nothing told the editor.
//
// THE LAW (ADR 0002 decision 2, verbatim):
//   - READ-BACK ONLY: universal-doc state projects into the draw-timeline
//     model FOR DISPLAY/EDIT-PROJECTION. This module exports NO mutator —
//     the engine doc remains the single source of creative truth (no
//     write-back exists to bypass it). The battery deep-compares its
//     inputs before/after every call.
//   - ONE CLOCK: the projection never re-derives the drawing clock — it
//     READS the ClockReport the canvas runtime already produced (the same
//     derivation the preview, the render and the draw timeline share).
//     A second derivation here would be exactly the shadow schedule the
//     one-source law forbids.
//   - FAIL CLOSED: a timeline schema this build does not know projects as
//     `unknown-schema` (never guessed); a timeline scene with no matching
//     doc scene reports `scene-missing` (declared, never dropped); an
//     unknown duration shape refuses the scene.
//   - WHITEBOARD SCENES ONLY: the consumer scope is the whiteboard lane
//     (the roadmap's own gate); other lanes keep their existing seams.
//
// The verdict is EDITORIAL EVIDENCE, not a mutation: a scene whose drawn
// work does not fit the universal window reports the overrun WITH the
// draw-timeline model's own named remedies (overrunRemedies) — the studio
// strip can show them; applying one stays a human act through the existing
// editing surfaces.
//
// Pure and client-safe (the timeline studio strip imports this from the
// client): no fs, no db, no provider, no server-only module.

import {
  overrunRemedies,
  type ClockReport,
  type OverrunRemedy,
} from "./draw-timeline-model";
import type { AssembledTimeline } from "../timeline";

// ---------------------------------------------------------------------------
// The projection vocabulary
// ---------------------------------------------------------------------------

/** Why a scene projected the way it did. Fail-closed shapes are part of the
 *  vocabulary — the adapter never hides a mismatch. */
export type ReadBackStatus =
  | "projected"
  | "unknown-schema"
  | "scene-missing"
  | "invalid-window";

/** One scene's edit-back projection: what the universal clock gives the
 *  drawing, and whether the drawn work fits it. */
export interface SceneReadBack {
  sceneIndex: number;
  status: ReadBackStatus;
  /** The universal (composition) clock the timeline gives this scene. */
  universalClock?: { startSec: number; endSec: number; durationSec: number };
  /** The scene's OWN drawing clock, as the runtime reported it (verbatim —
   *  the one-source law: the adapter copies the report, never re-derives). */
  drawClock?: ClockReport;
  /** The editorial verdict: does the drawn work fit the universal window?
   *  `fits` ≤ the window (within the 15 ms rounding band the two-clock
   *  asserts use); `overrun` = the drawing needs MORE than the window gives
   *  (the remedies name the exits); `short` = the window runs measurably
   *  longer than the drawing (a hold gap — information, not an error). */
  verdict?: "fits" | "overrun" | "short";
  /** signed drawing−window delta in ms (positive = over the window). */
  deltaMs?: number;
  /** The draw-timeline model's own named remedies — ONLY when overrun. */
  remedies?: OverrunRemedy[];
}

/** The whole read-back: one projection per timeline scene (whiteboard
 *  scope), plus the doc-level verdict the strip header can show. */
export interface ReadBackProjection {
  /** The timeline schema the projection read (the fail-closed stamp). */
  schema: number;
  scenes: SceneReadBack[];
  summary: { projected: number; fits: number; overrun: number; short: number; notProjected: number };
}

/** The rounding band (ms) the house's two-clock asserts use — a scene whose
 *  drawing and window differ by less is a FIT (composition-clock rounding
 *  never reads as an editorial overrun). */
export const READ_BACK_FIT_BAND_MS = 15;

// ---------------------------------------------------------------------------
// The projection
// ---------------------------------------------------------------------------

/** Project the universal timeline into the draw-timeline model for the
 *  scenes the CALLER scopes (the whiteboard lane's scenes). PURE: both
 *  inputs are read, never written — the battery deep-compares them.
 *
 *  `drawClocks` maps sceneIndex → the ClockReport the canvas runtime
 *  derived for that doc scene (THE one clock derivation; a missing entry
 *  means the strip has no runtime clock for that scene yet — the
 *  projection reports `scene-missing` for it rather than estimating). */
export function readBackTimeline(
  timeline: AssembledTimeline,
  drawClocks: ReadonlyMap<number, ClockReport>,
): ReadBackProjection {
  // THE FAIL-CLOSED SCHEMA WALL: this build reads the assembled doc's own
  // stamps (1|2|3 — the AssembledTimeline schema law). A bigger/unknown
  // number means a writer this reader does not understand — nothing is
  // projected, the strip shows the honest refusal.
  if (timeline.schema !== 1 && timeline.schema !== 2 && timeline.schema !== 3) {
    return {
      schema: timeline.schema,
      scenes: [],
      summary: { projected: 0, fits: 0, overrun: 0, short: 0, notProjected: 0 },
    };
  }

  const scenes: SceneReadBack[] = [];
  const summary = { projected: 0, fits: 0, overrun: 0, short: 0, notProjected: 0 };

  for (const scene of timeline.scenes) {
    const draw = drawClocks.get(scene.index);
    if (!draw || !Number.isFinite(draw.durationMs) || draw.durationMs <= 0) {
      scenes.push({ sceneIndex: scene.index, status: "scene-missing" });
      summary.notProjected++;
      continue;
    }
    const durationSec = scene.endSec - scene.startSec;
    if (!Number.isFinite(durationSec) || durationSec <= 0) {
      scenes.push({ sceneIndex: scene.index, status: "invalid-window" });
      summary.notProjected++;
      continue;
    }
    const windowMs = Math.round(durationSec * 1000);
    const drawMs = Math.round(draw.durationMs + (draw.pauseMs ?? 0));
    const deltaMs = drawMs - windowMs;
    let verdict: SceneReadBack["verdict"];
    if (deltaMs > READ_BACK_FIT_BAND_MS) {
      verdict = "overrun";
      summary.overrun++;
    } else if (deltaMs < -READ_BACK_FIT_BAND_MS) {
      verdict = "short";
      summary.short++;
    } else {
      verdict = "fits";
      summary.fits++;
    }
    scenes.push({
      sceneIndex: scene.index,
      status: "projected",
      universalClock: {
        startSec: scene.startSec,
        endSec: scene.endSec,
        durationSec,
      },
      drawClock: draw,
      verdict,
      deltaMs,
      ...(verdict === "overrun" ? { remedies: overrunRemedies(draw) } : {}),
    });
    summary.projected++;
  }

  return { schema: timeline.schema, scenes, summary };
}
