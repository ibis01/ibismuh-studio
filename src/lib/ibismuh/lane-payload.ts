// lane-payload.ts — THE LANE PAYLOAD ADMISSION LAW (Slice B of the
// multi-engine repair).
//
// The common planner envelope (plan-envelope.ts) stays the identity/timing/
// assets/narration/receipts/fingerprint contract. But the envelope's shape
// could not protect the LANES' own meaning: LaneScene's lane fields are
// OPTIONAL (paths?, components?, slide?, pose?), so a structurally valid
// plan could carry zero lane payloads and still compile, enqueue and
// render — a whiteboard plan with no strokes, a graphics plan with no
// components, a slides plan with no beats, an ad with an unsourced
// counter, a podcast scene that is not a speaker turn. THIS module is the
// admission gate between those worlds:
//
//   * validateLaneScenes — the PLANNER payload gate (the pipeline refuses
//     to persist a plan revision whose scenes violate the declared lane);
//   * validateGraphicsDocForLane — the RENDER admission gate for the
//     GraphicsDoc execution substrate (graphics2d / advertisement / podcast
//     rows), applied by the render job BEFORE chromium launches.
//
// The laws are PER LANE — sharing the GraphicsDoc substrate does not merge
// what a scene must mean (the governing principle: share execution
// infrastructure, never creative semantics):
//   whiteboard    — every scene ≥1 valid drawable path (the kernel's ONE
//                   path parser is the validity law, never a regex copy);
//   graphics2d    — every scene ≥1 valid component;
//   slides        — every scene carries a slide beat;
//   character     — every scene carries a pose plan OR its declared
//                   storyboard-fallback mode (the registry's declared
//                   degradation, never a silent absence);
//   advertisement — every scene ≥1 component; every statistic/citation
//                   component carries its provenance (an ad counter without
//                   a source is an invented number — the copy/counter law);
//   podcast       — every scene is a speaker turn (a named speaker headline
//                   + attributed speech); the MISSING WAVEFORM is NEVER a
//                   rejection — it is the honest declaration (the wave
//                   compiles from the standing WAVs after the voiceover
//                   stage) and rides the verdict's declarations verbatim.
//
// PURE + client-safe: no fs, no db, no providers. The battery
// (scripts/test-lane-payload.mts) pins every law.

import { pathSegments, totalLength } from "./render-kernel/svg";
import { GRAPHICS_ELEMENT_KINDS, type GraphicsDoc, type GraphicsScene } from "./graphics/types";
import type { GraphicComponent, LaneScene } from "./planner-types";
import type { VideoType } from "./lane-contracts";

// ---------- the closed rejection vocabulary ----------

export type LanePayloadRejectionCode =
  | "empty-scenes"
  | "whiteboard-no-valid-paths"
  | "graphics-no-valid-components"
  | "slides-no-slide-payload"
  | "character-no-pose-or-declared-fallback"
  | "advertisement-copy-law-violation"
  | "advertisement-counter-law-violation"
  | "podcast-no-speaker-turn-structure";

export const LANE_PAYLOAD_REJECTION_CODES: readonly LanePayloadRejectionCode[] = [
  "empty-scenes",
  "whiteboard-no-valid-paths",
  "graphics-no-valid-components",
  "slides-no-slide-payload",
  "character-no-pose-or-declared-fallback",
  "advertisement-copy-law-violation",
  "advertisement-counter-law-violation",
  "podcast-no-speaker-turn-structure",
];

export interface LanePayloadRejection {
  sceneId: string;
  code: LanePayloadRejectionCode;
  message: string;
}

export type LanePayloadVerdict =
  | { ok: true; lane: VideoType; declarations: string[] }
  | { ok: false; lane: VideoType; rejections: LanePayloadRejection[] };

/** The typed refusal — thrown at admission, named in the job failure. */
export class LanePayloadRefusal extends Error {
  readonly lane: VideoType;
  readonly rejections: LanePayloadRejection[];
  constructor(lane: VideoType, rejections: LanePayloadRejection[]) {
    const head = rejections
      .slice(0, 3)
      .map((r) => `${r.sceneId}: ${r.message}`)
      .join(" · ");
    super(
      `lane payload refused for the ${lane} lane (${rejections.length} violation${rejections.length === 1 ? "" : "s"}): ${head}` +
        ` — the plan is not renderable until every scene satisfies the ${lane} payload law`,
    );
    this.name = "LanePayloadRefusal";
    this.lane = lane;
    this.rejections = rejections;
  }
}

// ---------- the planner-payload gate (LaneScene[]) ----------

const COMPONENT_KINDS: readonly string[] = [
  "headline", "statistic", "comparison", "timeline", "chart", "quote", "cta", "lower-third", "icon-group",
];
const SLIDE_TEMPLATES: readonly string[] = ["title", "title-body", "stat", "quote", "section", "closing"];

function reject(sceneId: string, code: LanePayloadRejectionCode, message: string): LanePayloadRejection {
  return { sceneId, code, message };
}

/** A drawable path is valid when the kernel's ONE path grammar flattens it
 *  into ≥1 polyline segment with REAL length (a garbage `d` may survive the
 *  tolerant command tokenizer, but it flattens to nothing — ink that can
 *  never draw is not ink). */
function validDrawablePath(p: { d: string } | undefined): boolean {
  if (!p || typeof p.d !== "string" || p.d.trim().length === 0) return false;
  try {
    const segs = pathSegments(p.d.trim());
    return segs.length > 0 && totalLength(segs) > 0;
  } catch {
    return false;
  }
}

function validComponent(c: GraphicComponent | undefined): boolean {
  if (!c || typeof c.id !== "string" || c.id.length === 0) return false;
  if (!COMPONENT_KINDS.includes(c.kind)) return false;
  if (typeof c.props !== "object" || c.props === null) return false;
  const l = c.layout;
  if (
    !l ||
    !Number.isFinite(l.x) || !Number.isFinite(l.y) || !Number.isFinite(l.w) || !Number.isFinite(l.h) ||
    l.w <= 0 || l.h <= 0 || l.x < 0 || l.y < 0 || l.x + l.w > 1.0001 || l.y + l.h > 1.0001
  ) {
    return false;
  }
  return true;
}

/** The advertisement counter law: a data-shaped component (statistic) is an
 *  HONEST number — it carries its provenance (citation field or a
 *  props.source declaration). An unsourced statistic is an invented
 *  number in an ad — refused, never rendered. */
function adCounterViolations(scene: LaneScene): string[] {
  const problems: string[] = [];
  for (const c of scene.components ?? []) {
    if (c.kind !== "statistic") continue;
    const sourced =
      typeof c.citation === "string" && c.citation.trim().length > 0
      || typeof c.props.source === "string" && (c.props.source as string).trim().length > 0;
    if (!sourced) problems.push(`"${c.id}"`);
  }
  return problems;
}

/** The podcast speaker-turn law: the scene's components must name the
 *  speaker (headline) AND attribute the speech (quote with attribution).
 *  A scene without the pair is not a turn — the generic-graphics fallback
 *  shape would render, but it would not BE a podcast scene. */
function podcastTurnViolations(scene: LaneScene): string[] {
  const comps = scene.components ?? [];
  const hasSpeaker = comps.some((c) => c.kind === "headline" && typeof c.props.text === "string" && (c.props.text as string).trim().length > 0);
  const hasAttributedSpeech = comps.some(
    (c) => (c.kind === "quote") && typeof c.props.attribution === "string" && (c.props.attribution as string).trim().length > 0,
  );
  const problems: string[] = [];
  if (!hasSpeaker) problems.push("no named speaker (headline)");
  if (!hasAttributedSpeech) problems.push("no attributed speech (quote)");
  return problems;
}

/**
 * Validate a lane's PLANNER payload before the plan persists and the queue
 * admits it. Returns the honest verdict: ok-with-declarations (e.g. the
 * podcast's missing-waveform honesty) or the named rejections.
 */
export function validateLaneScenes(lane: VideoType, scenes: LaneScene[]): LanePayloadVerdict {
  if (!Array.isArray(scenes) || scenes.length === 0) {
    return {
      ok: false,
      lane,
      rejections: [reject("-", "empty-scenes", `the ${lane} plan carries zero scenes — nothing to admit`)],
    };
  }

  const rejections: LanePayloadRejection[] = [];
  const declarations: string[] = [];

  for (const scene of scenes) {
    switch (lane) {
      case "whiteboard": {
        const paths = scene.paths ?? [];
        const valid = paths.filter(validDrawablePath).length;
        if (valid === 0) {
          rejections.push(
            reject(scene.id, "whiteboard-no-valid-paths",
              `no valid drawable paths (${paths.length} declared, 0 parse) — a whiteboard scene without ink is not a whiteboard scene`),
          );
        }
        break;
      }
      case "graphics2d": {
        const comps = scene.components ?? [];
        const valid = comps.filter(validComponent).length;
        if (valid === 0) {
          rejections.push(
            reject(scene.id, "graphics-no-valid-components",
              `no valid components (${comps.length} declared, 0 legal) — a graphics scene needs at least one legal component`),
          );
        }
        break;
      }
      case "slides": {
        const slide = scene.slide;
        if (
          !slide ||
          !SLIDE_TEMPLATES.includes(slide.template) ||
          typeof slide.title !== "string" || slide.title.trim().length === 0
        ) {
          rejections.push(
            reject(scene.id, "slides-no-slide-payload",
              `no slide payload (template "${String((slide as { template?: unknown })?.template)}" is not a slide beat) — a slides scene without its beat is an empty deck page`),
          );
        }
        break;
      }
      case "character": {
        const pose = scene.pose;
        const poseValid = !!pose
          && Array.isArray(pose.poses) && pose.poses.length > 0
          && (pose.lipSync === "validated" || pose.lipSync === "disabled");
        const declaredFallback = typeof scene.mode === "string" && scene.mode.length > 0;
        if (!poseValid && !declaredFallback) {
          rejections.push(
            reject(scene.id, "character-no-pose-or-declared-fallback",
              "no pose plan and no declared per-scene fallback mode — the rig needs one or the registry's declared degradation, never a silent absence"),
          );
        }
        break;
      }
      case "advertisement": {
        const comps = scene.components ?? [];
        const valid = comps.filter(validComponent).length;
        if (valid === 0) {
          rejections.push(
            reject(scene.id, "graphics-no-valid-components",
              `no valid components (${comps.length} declared, 0 legal) — an ad shot needs its spotlight payload`),
          );
          break;
        }
        // The COPY law: the hook headline exists and is the product's own
        // line — an empty/whitespace headline is a silent ad with no words.
        const headline = comps.find((c) => c.kind === "headline");
        const headlineText = typeof headline?.props.text === "string" ? (headline.props.text as string).trim() : "";
        if (!headline || headlineText.length === 0) {
          rejections.push(
            reject(scene.id, "advertisement-copy-law-violation",
              "no headline copy — the spotlight grammar opens on the product's own line; an ad scene without its copy is not an ad"),
          );
        }
        // The COUNTER law: every statistic carries its provenance.
        const unsourced = adCounterViolations(scene);
        if (unsourced.length > 0) {
          rejections.push(
            reject(scene.id, "advertisement-counter-law-violation",
              `unsourced statistic component(s) ${unsourced.join(", ")} — an ad counter names where its number comes from (citation or props.source), never an invented figure`),
          );
        }
        break;
      }
      case "podcast": {
        const comps = scene.components ?? [];
        const problems = podcastTurnViolations(scene);
        if (problems.length > 0) {
          rejections.push(
            reject(scene.id, "podcast-no-speaker-turn-structure",
              `not a speaker turn: ${problems.join("; ")} — a podcast scene IS a turn, never a generic graphics card`),
          );
        }
        // The HONEST WAVEFORM: absence is declared, never rejected and
        // never fabricated — the wave compiles from the standing WAVs
        // after the voiceover stage.
        const hasWave = comps.some((c) => c.props && "waveform" in c.props);
        if (!hasWave) {
          declarations.push(
            `${scene.id}: waveform not yet compiled — the bars ride the REAL decoded audio after the voiceover stage (declared, never invented)`,
          );
        }
        break;
      }
      case "classic":
      case "story":
        // The story-family lanes' payload IS the shared scene shell (camera
        // kenburns poses are derived, not declared); nothing lane-specific
        // to admit beyond the envelope's own laws.
        break;
    }
  }

  return rejections.length > 0 ? { ok: false, lane, rejections } : { ok: true, lane, declarations };
}

// ---------- the render gate (GraphicsDoc on the shared substrate) ----------

function docSceneHasValidElement(scene: GraphicsScene): boolean {
  const els = (scene as unknown as { elements?: unknown[] }).elements ?? [];
  for (const el of els) {
    if (typeof el !== "object" || el === null) continue;
    const e = el as { kind?: unknown; id?: unknown };
    if (typeof e.id === "string" && e.id.length > 0 && (GRAPHICS_ELEMENT_KINDS as readonly string[]).includes(String(e.kind))) {
      return true;
    }
  }
  return false;
}

/**
 * The RENDER admission gate for GraphicsDoc rows (graphics2d /
 * advertisement / podcast — the shared execution substrate). Applied by
 * the render job BEFORE chromium launches. The lane decides the law:
 *   advertisement — counter elements must carry their data provenance
 *     (CounterPayload.source); an unsourced ad counter is an invented
 *     number on a paying lane;
 *   podcast — the honest missing-waveform is a DECLARATION (the wave
 *     compiles after the voiceover stage), never a rejection;
 *   graphics2d — the base element law only.
 * The doc's own validator (parseGraphicsDoc) already refuses malformed
 * docs; THIS gate refuses WELL-FORMED docs that are not the LANE's
 * meaning.
 */
export function validateGraphicsDocForLane(lane: VideoType, doc: GraphicsDoc): LanePayloadVerdict {
  const rejections: LanePayloadRejection[] = [];
  const declarations: string[] = [];
  const scenes = doc.scenes ?? [];

  if (!Array.isArray(scenes) || scenes.length === 0) {
    return {
      ok: false,
      lane,
      rejections: [reject("-", "empty-scenes", `the ${lane} doc carries zero scenes — nothing to render`)],
    };
  }

  for (const scene of scenes) {
    if (!docSceneHasValidElement(scene)) {
      rejections.push(
        reject(scene.id, "graphics-no-valid-components",
          `no valid elements — a ${lane} scene renders nothing from an empty frame`),
      );
      continue;
    }
    if (lane === "advertisement") {
      // The ad counter law at the DOC level: counters must name their
      // source (the payload validator enforces from<to; the AD lane adds
      // the honesty wall).
      for (const el of (scene as unknown as { elements?: Array<{ id?: unknown; kind?: unknown; counter?: { source?: unknown } }> }).elements ?? []) {
        if (typeof el !== "object" || el === null) continue;
        const e = el as { id?: unknown; kind?: unknown; counter?: { source?: unknown } };
        if (e.kind !== "counter" || !e.counter) continue;
        const sourced = typeof e.counter.source === "string" && e.counter.source.trim().length > 0;
        if (!sourced) {
          rejections.push(
            reject(scene.id, "advertisement-counter-law-violation",
              `counter "${String(e.id)}" has no source — an ad counter names where its number comes from (CounterPayload.source)`),
          );
        }
      }
    }
    if (lane === "podcast") {
      const els = (scene as unknown as { elements?: Array<{ kind?: unknown }> }).elements ?? [];
      // The wave rides as bar/barChart elements compiled from the REAL
      // decoded turn audio; their absence is the honest declaration.
      const hasWave = els.some((e) => !!e && typeof e === "object" && (e.kind === "bar" || e.kind === "barChart"));
      if (!hasWave) {
        declarations.push(
          `${scene.id}: waveform bars not yet compiled — they ride the REAL decoded audio after the voiceover stage (declared, never invented)`,
        );
      }
    }
  }

  return rejections.length > 0 ? { ok: false, lane, rejections } : { ok: true, lane, declarations };
}
