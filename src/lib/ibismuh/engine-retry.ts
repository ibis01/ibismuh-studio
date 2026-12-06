// engine-retry.ts — the ONE storyboard-retry dispatch law (S76 create flow).
//
// The guided brief's autopilot routes the storyboard leg by lane: engine
// lanes (whiteboard / graphics) scaffold their native doc through
// /whiteboard/scaffold · /graphics/scaffold ($0 planners), every other
// story lane paints scene art through /storyboard. The retry path used to
// break that law: `resumeStage("storyboard")` always re-POSTed the
// storyboard-art route, so a failed whiteboard/graphics scaffold retried
// through the WRONG generation service (a paid AI-art job on a $0 engine
// lane — the storyboard route has no engine guard to refuse it).
//
// This module is the single dispatch law both the autopilot and the retry
// consume: the lane decision comes from here, only the call site knows how
// to perform it. It also carries the doc-probe contract — the engine GETs
// answer 200 with `project: null` / `doc: null` when no scaffold exists yet
// (whiteboard/route.ts :147-155, graphics/route.ts :108-116), which is what
// makes the retry idempotent: a scaffold that already landed satisfies the
// stage, and re-POSTing scaffold is refused (409) — or worse with
// force:true, would regenerate OVER the user's edited doc. Never force.
//
// PURE — no imports, no state, no side effects.
//
// The unit battery (scripts/test-engine-retry.mts) pins the helpers, the
// create-view dispatch, and the GET probe shapes together.

/** The two engine lanes — the closed set (mirror of render-lane.ts). */
export type EngineLaneMode = "whiteboard" | "graphics";

/**
 * The engine lane this renderMode rides, or null for every other lane
 * (story-art lanes, slides — anything that paints through /storyboard or
 * skips the storyboard stage entirely).
 */
export function engineLaneOf(renderMode: string): EngineLaneMode | null {
  if (renderMode === "whiteboard") return "whiteboard";
  if (renderMode === "graphics") return "graphics";
  return null;
}

/**
 * The GET probe path for a lane's engine doc (mounted under /api/videos/{id}).
 * The probe answers 200 with a null doc field when no scaffold exists — the
 * honest "not built yet", distinct from a failed request.
 */
export function engineDocProbePath(mode: EngineLaneMode): string {
  return mode === "whiteboard" ? "whiteboard" : "graphics";
}

/**
 * Whether the probe payload carries a scaffolded doc. The whiteboard GET
 * answers `{ project: <doc|null>, … }`; the graphics GET answers
 * `{ doc: <doc|null>, … }`. Anything else (a failed request, an unexpected
 * shape) reads as ABSENT — the retry then re-scaffolds, which the scaffold
 * route itself refuses (409) if the doc quietly landed in between: fail-safe
 * in both directions, and it never regenerates over an existing doc.
 */
export function engineDocPresent(mode: EngineLaneMode, payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const key = mode === "whiteboard" ? "project" : "doc";
  return (payload as Record<string, unknown>)[key] != null;
}
