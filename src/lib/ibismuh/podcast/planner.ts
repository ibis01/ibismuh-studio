// podcast/planner.ts — THE PODCAST ENGINE'S planLane SEAM (multi-engine S5).
// The engine CORE lives in podcast/grammar.ts (client-safe, pure — the
// Podcast Studio panel compiles its preview through it); THIS module is the
// server-side planner seam (the barrel's sceneShell) and re-exports the
// grammar surface so server consumers keep one import path. The route and
// the panel import grammar.ts DIRECTLY (never the barrel — the Turbopack
// client-graph law the S4 build fix documented).

import type { GraphicComponent, LaneScene, PlannerBeatRow, PlannerOutput } from "../planner-types";
import { sceneShell, truncate, type PlannerInput } from "../planners/index";
import {
  compilePodcastPlan,
  podcastQualityReceipt,
  type PodcastBrief,
  type PodcastTurn,
} from "./grammar";

// The grammar surface re-exported (one import path for server consumers).
export {
  PODCAST_TURNS_MAX,
  PODCAST_TURN_MS_MAX,
  PODCAST_WAVEFORM_BUCKETS,
  PodcastBriefError,
  assertPodcastPlanBudget,
  compilePodcastPlan,
  introLine,
  outroLine,
  parsePodcastBrief,
  podcastGraphicsDoc,
  podcastQualityReceipt,
  podcastVideoScenes,
  waveformBars,
  type PodcastBrief,
  type PodcastPlan,
  type PodcastQualityReceipt,
  type PodcastTurn,
  type PodcastTurnRole,
  type WaveformByTurn,
} from "./grammar";

// ---------------------------------------------------------------------------
// The universal seam — planLane's podcast planner
// ---------------------------------------------------------------------------

const HEADLINE_LAYOUT = { x: 0.08, y: 0.08, w: 0.84, h: 0.18 };
const MAIN_LAYOUT = { x: 0.08, y: 0.3, w: 0.84, h: 0.52 };

/** The turn's universal main component: a quote of the turn's own line —
 *  the creator's words (or the engine's two derived connectives), never a
 *  synthesized claim. */
function mainComponentFor(turn: PodcastTurn): GraphicComponent {
  return {
    id: `${turn.id}-main`,
    kind: "quote",
    props: { text: truncate(turn.narration, 120), attribution: turn.speaker },
    layout: MAIN_LAYOUT,
  };
}

/** The planLane seam (planners/index dispatch). The pipeline's StudioBrief
 *  maps onto the structured brief: topic = show + topic (the rich path is
 *  the Podcast Studio's own brief), tone = the speaker roster is NOT
 *  derivable from the pipeline brief — the seam compiles the two-speaker
 *  default (Host/Guest names from the brief's character fields when the
 *  pipeline carries them) and the topic's sentences distribute. */
export function planPodcast(input: PlannerInput): PlannerOutput {
  const speakers = [
    input.brief.characterName?.trim() || "Host",
    input.brief.characterDescription?.trim().slice(0, 40) || "Guest",
  ];
  const structured: PodcastBrief = {
    showTitle: truncate(input.brief.topic, 60) || "The Show",
    topic: input.brief.script ?? input.brief.topic,
    speakers,
  };
  const plan = compilePodcastPlan(structured);
  const receipt = podcastQualityReceipt(plan);

  const scenes: LaneScene[] = plan.turns.map((turn, i) => ({
    ...sceneShell(i, turn.narration, turn.visual),
    components: [
      { id: `${turn.id}-headline`, kind: "headline", props: { text: turn.speaker }, layout: HEADLINE_LAYOUT },
      mainComponentFor(turn),
    ],
  }));

  const beats: PlannerBeatRow[] = plan.turns.map((turn, i) => ({
    sceneId: `s${i + 1}`,
    concept: `${turn.speaker} (${turn.role})`,
    visualIntent: turn.visual,
    candidateIds: plan.brief.speakers,
    selectedIds: [turn.speaker],
    order: plan.turns.map((t) => t.speaker),
    confidence: 0.9,
    timingSource: "estimateNarrationMs (the house clock)",
    ...(receipt.pacing.violations.length > 0 ? { fallback: receipt.pacing.violations.join("; ") } : {}),
    reason: `podcast structure: turn ${i + 1} of ${plan.turns.length} is ${turn.speaker}'s ${turn.role}${turn.role === "intro" ? " (the host opens)" : turn.role === "outro" ? " (the host closes)" : ""}`,
  }));

  return {
    lane: "podcast",
    scenes,
    fallback: {
      mode: "kinetic-doc",
      reason: "the waveform visualizer is a GraphicsDoc on the shared graphics execution — image-free, the wave rides the REAL audio at render-adjacent compile",
    },
    plannerMeta: {
      planner: "podcast-engine (speaker turns)",
      llmPass: "skipped",
      note: `deterministic speaker-turn compile — ${plan.turns.length} turns, host opens+closes, waveform covered 0/${plan.turns.length} turns (the wave compiles from the standing WAVs after the voiceover stage; re-compile then)${receipt.pacing.violations.length > 0 ? `; pacing: ${receipt.pacing.violations.join("; ")}` : ""}${receipt.declared.length > 0 ? `; declared: ${receipt.declared.join("; ")}` : ""}`,
      beats,
    },
  };
}
