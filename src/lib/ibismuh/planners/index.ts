// planners/index.ts — the planner input contract, shared deterministic
// helpers, and the planLane dispatch (master plan §4.2).
//
// Every lane planner compiles a validated StudioBrief into a PlannerOutput:
// stable scene ids (s1, s2, ...), declared estimate timing, honest fallback
// declarations, and a named LLM-pass result. THE LAW: a planner NEVER
// throws — the LLM pass is best-effort and every failure lands on the
// deterministic path; only UNKNOWN lanes fail closed (here, via the
// registry's resolveLane). estimateNarrationMs is THE shared timing
// estimator: ~380ms per word + 400ms punctuation pause, floor 1200ms.

import { LANE_REGISTRY, resolveLane, type VideoType } from "../studio-lanes";
import type { CameraPose, LaneScene, PlannerOutput, StudioBrief, TransitionId } from "../planner-types";
import { planClassic } from "./classic";
import { planStory } from "./story";
import { planWhiteboard } from "./whiteboard";
import { planGraphics } from "./graphics";
import { planCharacter } from "./character";
import { planSlides } from "./slides";
import { planAdvertisement } from "../advertisement/planner";
import { planPodcast } from "../podcast/planner";
// Slice C — the fallback's SELF-VERIFICATION: a lane-valid fallback must
// pass the lane payload admission law, or the planner refuses outright.
import { LanePayloadRefusal, validateLaneScenes } from "../lane-payload";
import { currentLaneContractStamp } from "../lane-contracts";
import { purposefulCameraPose } from "../kenburns-quality";

// ---------- re-exports (every lane planner is public through the barrel) ----------

export { planClassic } from "./classic";
export { planStory } from "./story";
export { planWhiteboard } from "./whiteboard";
export { planGraphics } from "./graphics";
export { planCharacter } from "./character";
export { planSlides } from "./slides";
export { planAdvertisement } from "../advertisement/planner";
export { planPodcast } from "../podcast/planner";

// ---------- the shared planner input ----------

export interface PlannerInput {
  brief: StudioBrief;
  aspect: "16:9" | "9:16" | "1:1";
  fps: number;
  voice: string;
  tone?: string;
}

// ---------- dispatch ----------

/**
 * Route a lane to its planner. Unknown lanes fail closed through the
 * registry (resolveLane throws); known lanes are wrapped in a safety net
 * so a planner crash still emits a valid, declared PlannerOutput.
 */
export async function planLane(lane: VideoType, input: PlannerInput): Promise<PlannerOutput> {
  const contract = resolveLane(lane); // fail closed on unknown lanes
  switch (contract.type) {
    case "classic":
      return guarded(contract.type, input, planClassic);
    case "story":
      return guarded(contract.type, input, planStory);
    case "whiteboard":
      return guarded(contract.type, input, planWhiteboard);
    case "graphics2d":
      return guarded(contract.type, input, planGraphics);
    case "character":
      return guarded(contract.type, input, planCharacter);
    case "slides":
      return guarded(contract.type, input, planSlides);
    // S4 — the advertisement engine joins the dispatch (the Gate-H
    // touchpoint set: ONE case here, the registry entry, and the engine's
    // own package — no renderer, no queue handler, no route branch).
    // The planner is PURE/synchronous — the guarded contract is async.
    case "advertisement":
      return guarded(contract.type, input, async (i) => planAdvertisement(i));
    // S5 — the podcast engine joins the dispatch (the same Gate-H shape:
    // ONE case, the registry entry, the engine's own package).
    case "podcast":
      return guarded(contract.type, input, async (i) => planPodcast(i));
  }
}

async function guarded(
  lane: VideoType,
  input: PlannerInput,
  plan: (input: PlannerInput) => Promise<PlannerOutput>,
): Promise<PlannerOutput> {
  try {
    return await plan(input);
  } catch (err) {
    return laneValidFallback(lane, input, err);
  }
}

/**
 * Slice C — THE LANE-VALID FALLBACK (the generic one-scene plan is DEAD).
 *
 * The old fallback emitted one bare sceneShell — structurally valid ONLY
 * because every lane field was optional: a whiteboard plan with no strokes,
 * a podcast plan with no speaker turns, an ad with no copy. The fallback
 * now satisfies the DECLARED lane's own payload law (the admission gate
 * would refuse it otherwise), never invents lane semantics (no counters,
 * no waveforms, no poses, no strokes beyond one honest placeholder ink
 * line for the whiteboard's draw machinery), and RECORDS its limitations.
 *
 * The receipt rides plannerMeta: the lane, the contract stamp the fallback
 * compiled under, the failure class, the fallback status, and the quality
 * limitations — a repair reads what was lost without re-deriving it.
 *
 * SELF-VERIFICATION: the fallback runs through validateLaneScenes — the
 * same law the admission gate enforces — so a fallback that would be
 * refused at admission can never be EMITTED here. If the fallback itself
 * fails (a bug), the typed refusal throws and render admission is
 * prevented: fail closed beats fail silent.
 */
function laneValidFallback(lane: VideoType, input: PlannerInput, cause: unknown): PlannerOutput {
  const narration = collapse(input.brief.script ?? input.brief.topic ?? "");
  const detail = cause instanceof Error ? cause.message.slice(0, 160) : String(cause).slice(0, 160);
  const limitations: string[] = [];
  const scene: LaneScene = {
    ...sceneShell(0, narration, `minimal declared scene for the ${lane} lane`),
  };

  switch (lane) {
    case "whiteboard": {
      // ONE honest placeholder ink line — a real drawable path the draw
      // machinery can schedule, never a fabricated illustration.
      scene.paths = [
        {
          id: "s1-fallback-ink",
          d: "M 200 360 L 1080 360",
          role: "underline",
          semanticGroup: "fallback",
          strokeMs: 1200,
          order: 0,
        },
      ];
      limitations.push("single placeholder ink line — the illustration pass crashed; no scene artwork was invented");
      break;
    }
    case "graphics2d": {
      scene.components = [
        { id: "s1-fallback-headline", kind: "headline", props: { text: captionFor(narration) }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } },
      ];
      limitations.push("single headline card — the component plan crashed; no charts, counters or motion were invented");
      break;
    }
    case "slides": {
      scene.slide = { template: "title", title: truncate(firstSentence(narration), 60) };
      limitations.push("single title slide — the deck plan crashed; no body content was invented");
      break;
    }
    case "character": {
      // The registry's OWN declared degradation (the storyboard-fallback
      // class) — never an invented pose plan.
      scene.mode = "storyboard-fallback";
      limitations.push("declared storyboard-fallback scene — the rig plan crashed; no poses or visemes were invented");
      break;
    }
    case "advertisement": {
      scene.components = [
        { id: "s1-fallback-headline", kind: "headline", props: { text: captionFor(narration) }, layout: { x: 0.1, y: 0.35, w: 0.8, h: 0.3 } },
      ];
      limitations.push("headline-only fallback — the spotlight compile crashed; NO counters or statistics were invented (the counter law holds in the fallback)");
      break;
    }
    case "podcast": {
      scene.components = [
        { id: "s1-fallback-speaker", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.12, w: 0.4, h: 0.18 } },
        { id: "s1-fallback-turn", kind: "quote", props: { text: captionFor(narration), attribution: "Host" }, layout: { x: 0.1, y: 0.4, w: 0.8, h: 0.3 } },
      ];
      limitations.push("single declared Host turn — the turn compile crashed; the waveform is never invented (it compiles from the REAL audio after the voiceover stage)");
      break;
    }
    case "classic":
    case "story":
      // The story-family lanes' payload IS the shared scene shell — the
      // bare scene is lane-valid here by definition.
      limitations.push("minimal single-scene plan — the planner crashed; the storyboard pass was lost");
      break;
  }

  const output: PlannerOutput = {
    lane,
    scenes: [scene],
    fallback: {
      mode: LANE_REGISTRY[lane].renderMode,
      reason: `planner hit an unexpected error — lane-valid minimal fallback emitted (${detail})`,
    },
    plannerMeta: {
      planner: LANE_REGISTRY[lane].planner,
      llmPass: "skipped",
      note: "planner crashed — a lane-valid fallback was emitted instead of throwing (Slice C: the generic one-scene plan is dead; the fallback satisfies the lane's own payload law and records its limitations)",
      failureClass: "planner-crash",
      contractStamp: currentLaneContractStamp(),
      fallbackStatus: "lane-valid-fallback",
      limitations,
    },
  };

  // SELF-VERIFICATION: the fallback must satisfy the lane's admission law.
  // A fallback that the admission gate would refuse is a BUG — fail closed
  // with the typed refusal (render admission prevented), never emit it.
  const verdict = validateLaneScenes(lane, output.scenes);
  if (!verdict.ok) {
    throw new LanePayloadRefusal(verdict.lane, verdict.rejections);
  }
  return output;
}

// ---------- timing estimate (THE shared estimator) ----------

const MS_PER_WORD = 380;
const PAUSE_MS = 400;
const MIN_SCENE_MS = 1200;

export function estimateNarrationMs(text: string): number {
  const words = text.trim().split(/\s+/).filter((w) => w.length > 0).length;
  const pauses = (text.match(/[.!?;:]/g) ?? []).length;
  return Math.max(MIN_SCENE_MS, words * MS_PER_WORD + pauses * PAUSE_MS);
}

// ---------- scene shell (stable ids, declared estimate, transition cycle) ----------

const TRANSITION_CYCLE: readonly TransitionId[] = ["cut", "fade", "fadeblack", "dissolve"];

export function transitionFor(index: number): TransitionId {
  const n = TRANSITION_CYCLE.length;
  return TRANSITION_CYCLE[((index % n) + n) % n];
}

/**
 * The common scene fields every lane shares: stable id ("s" + 1-based
 * index), declared estimate, cycled transition, first-sentence caption.
 */
export function sceneShell(index: number, narration: string, visualIntent: string) {
  return {
    id: `s${index + 1}`,
    index,
    narration,
    visualIntent,
    caption: captionFor(narration),
    estimatedDurationMs: estimateNarrationMs(narration),
    transitionIn: transitionFor(index),
  };
}

/** Ken Burns poses alternate zoom-in / zoom-out with smooth easing. */
export function kenburnsPose(index: number, shotBrief?: string, aspect: "16:9" | "9:16" | "1:1" = "16:9"): CameraPose {
  if (shotBrief?.trim()) {
    const pose = purposefulCameraPose({ shotBrief, index, outputAspect: aspect === "9:16" ? 9 / 16 : aspect === "1:1" ? 1 : 16 / 9 });
    return { start: pose.start, end: pose.end, easing: pose.easing };
  }
  const zoomIn = index % 2 === 0;
  return {
    start: zoomIn ? { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } : { x: 0, y: 0, w: 1, h: 1 },
    end: zoomIn ? { x: 0, y: 0, w: 1, h: 1 } : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
    easing: "smooth",
  };
}

// ---------- deterministic text helpers ----------

export function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** Sentence split without lookbehind (punctuation + optional closing quote). */
export function splitSentences(text: string): string[] {
  const normalized = collapse(text);
  if (normalized.length === 0) return [];
  const matches = normalized.match(/[^.!?]+[.!?]+(?:["”')\]]+)?|[^.!?]+$/g);
  return (matches ?? [normalized]).map((s) => s.trim()).filter((s) => s.length > 0);
}

export function firstSentence(text: string): string {
  return splitSentences(text)[0] ?? collapse(text);
}

/** Truncate to max chars (ellipsis included) on a word boundary. */
export function truncate(text: string, max: number): string {
  const t = collapse(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, Math.max(1, max - 1));
  const space = cut.lastIndexOf(" ");
  const body = space > Math.floor(max / 2) ? cut.slice(0, space) : cut;
  return `${body.trimEnd()}…`;
}

/** The caption law: first sentence, trimmed to 80 chars. */
export function captionFor(text: string): string {
  return truncate(firstSentence(text), 80);
}

export function firstWords(text: string, n: number): string {
  return collapse(text).split(/\s+/).filter(Boolean).slice(0, n).join(" ");
}

export function wordCount(text: string): number {
  return collapse(text).split(/\s+/).filter(Boolean).length;
}

export function clampInt(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, Math.round(n)));
}

/** FNV-1a 32-bit — deterministic, dependency-free hash for rotations. */
export function stableHash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Evenly group items into at most `groups` buckets (joined by spaces). */
export function groupEven(items: string[], groups: number): string[] {
  if (items.length === 0 || groups <= 0) return [];
  const base = Math.floor(items.length / groups);
  let extra = items.length % groups;
  const out: string[] = [];
  let cursor = 0;
  for (let g = 0; g < groups; g++) {
    const take = Math.min(base + (extra > 0 ? 1 : 0), items.length - cursor);
    if (extra > 0) extra--;
    const joined = items.slice(cursor, cursor + take).join(" ").trim();
    cursor += take;
    if (joined.length > 0) out.push(joined);
    if (cursor >= items.length) break;
  }
  return out;
}

// ---------- LLM answer narrowing ----------

/** Non-empty trimmed string, else null. */
export function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/** Object rows of a possibly-malformed LLM array, capped at `max`. */
export function asRecordArray(v: unknown, max: number): Array<Record<string, unknown>> {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x))
    .slice(0, max);
}
