// advertisement/planner.ts — THE ADVERTISEMENT ENGINE'S planLane SEAM
// (multi-engine S4). The engine CORE lives in advertisement/grammar.ts
// (client-safe, pure — the Ad Studio panel compiles its preview through
// it); THIS module is the server-side planner seam: it imports the barrel
// (planners/index) for the shared sceneShell helpers and re-exports the
// grammar surface so the battery and any server consumer keep one import
// path. The route and the panel import grammar.ts DIRECTLY (never the
// barrel — the Turbopack client-graph law).

import type { GraphicComponent, LaneScene, PlannerBeatRow, PlannerOutput } from "../planner-types";
import { sceneShell, truncate, type PlannerInput } from "../planners/index";
import {
  compileAdPlan,
  adQualityReceipt,
  briefNumbers,
  deriveCta,
  type AdBrief,
  type AdShot,
} from "./grammar";

// The grammar surface re-exported (one import path for server consumers).
export {
  AD_SHOT_MS_MAX,
  AD_TOTAL_MS_MAX,
  AdBriefError,
  assertAdPlanBudget,
  adGraphicsDoc,
  adHookScore,
  adQualityReceipt,
  adVideoScenes,
  compileAdPlan,
  deriveCta,
  hookLine,
  parseAdBrief,
  type AdBrief,
  type AdPlan,
  type AdQualityReceipt,
  type AdShot,
  type AdShotRole,
} from "./grammar";

// ---------------------------------------------------------------------------
// The universal seam — planLane's advertisement planner
// ---------------------------------------------------------------------------

/** The component layout rects (stacked, never overlapping — the graphics2d
 *  planner's law, mirrored). */
const HEADLINE_LAYOUT = { x: 0.08, y: 0.08, w: 0.84, h: 0.18 };
const MAIN_LAYOUT = { x: 0.08, y: 0.3, w: 0.84, h: 0.52 };
const CITATION_LAYOUT = { x: 0.08, y: 0.86, w: 0.84, h: 0.07 };

/** The shot's universal main component: a REAL brief number → statistic
 *  (cited); otherwise the role's honest kind (no invented data — the
 *  pseudo-stat law does NOT cross into advertising). */
function mainComponentFor(shot: AdShot, brief: AdBrief): GraphicComponent {
  const number = briefNumbers(brief)[0];
  if (shot.role === "value" && number !== undefined) {
    return {
      id: `${shot.id}-main`,
      kind: "statistic",
      props: { value: number.raw, label: truncate(brief.objective ?? brief.product, 40) },
      layout: MAIN_LAYOUT,
    };
  }
  if (shot.role === "cta") {
    return { id: `${shot.id}-main`, kind: "cta", props: { text: truncate(deriveCta(brief), 80) }, layout: MAIN_LAYOUT };
  }
  // hook / proof (and a numberless value): the pull-quote of the shot's
  // own narration — the creator's words, never a synthesized claim.
  return {
    id: `${shot.id}-main`,
    kind: "quote",
    props: { text: truncate(shot.narration, 120), attribution: "creator brief" },
    layout: MAIN_LAYOUT,
  };
}

/** The planLane seam (planners/index dispatch). Same AdPlan, the universal
 *  LaneScene emission. The LLM pass is "skipped" BY DECLARATION — this
 *  lane's deterministicWithoutProvider truth is real. The pipeline's
 *  StudioBrief maps onto the structured brief: topic = product, script =
 *  objective (the rich path is the Ad Studio's own brief). */
export function planAdvertisement(input: PlannerInput): PlannerOutput {
  const structured: AdBrief = {
    product: input.brief.topic,
    ...(input.brief.script ? { objective: input.brief.script } : {}),
  };
  const plan = compileAdPlan(structured);
  const receipt = adQualityReceipt(plan);

  const scenes: LaneScene[] = plan.shots.map((shot, i) => {
    const comps: GraphicComponent[] = [
      { id: `${shot.id}-headline`, kind: "headline", props: { text: shot.title }, layout: HEADLINE_LAYOUT },
      mainComponentFor(shot, structured),
    ];
    // The citation rides ONLY when a real brief number is rendered (the
    // data-provenance law — a cited claim is the creator's own).
    const number = briefNumbers(structured)[0];
    if (shot.role === "value" && number !== undefined) {
      comps.push({
        id: `${shot.id}-citation`,
        kind: "lower-third",
        props: { source: "creator brief" },
        layout: CITATION_LAYOUT,
        citation: "creator brief",
      });
    }
    return {
      ...sceneShell(i, shot.narration, shot.visual),
      components: comps,
    };
  });

  const beats: PlannerBeatRow[] = plan.shots.map((shot, i) => ({
    sceneId: `s${i + 1}`,
    concept: shot.role,
    visualIntent: shot.visual,
    candidateIds: ["hook", "value", "proof", "cta"],
    selectedIds: [shot.role],
    order: plan.shots.map((s) => s.role),
    confidence: receipt.hook.cliches.length === 0 ? 0.9 : 0.5,
    timingSource: "estimateNarrationMs (the house clock)",
    ...(receipt.pacing.violations.length > 0 ? { fallback: receipt.pacing.violations.join("; ") } : {}),
    reason: `spotlight grammar: shot ${i + 1} of 4 is the ${shot.role} — ${shot.role === "cta" ? "the playbook's cta-present law pins it last" : "the push-through order is fixed"}`,
  }));

  return {
    lane: "advertisement",
    scenes,
    fallback: {
      mode: "kinetic-doc",
      reason: "the ad doc is a GraphicsDoc on the shared graphics execution — image-free, no assets or camera generation involved",
    },
    plannerMeta: {
      planner: "advertisement-engine (spotlight grammar)",
      llmPass: "skipped",
      note: `deterministic spotlight compile — hook ${receipt.hook.score}/100, cta ${receipt.cta.present ? "lands" : "MISSING"}, pacing ${receipt.pacing.violations.length === 0 ? "inside the band" : receipt.pacing.violations.join("; ")}${receipt.declared.length > 0 ? `; declared: ${receipt.declared.join("; ")}` : ""}`,
      beats,
    },
  };
}
