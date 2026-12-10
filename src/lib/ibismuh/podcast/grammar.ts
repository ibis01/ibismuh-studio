// podcast/grammar.ts — THE PODCAST ENGINE CORE (multi-engine S5).
//
// The second Gate-H engine: a REAL lane (LANE_CONTRACTS.podcast) whose
// creative thinking lives in THIS package. The conversation the creator
// writes (or the topic's own sentences, distributed across the named
// speakers) compiles into speaker turns; the show's opening and closing
// are the ONLY connective tissue the engine authors (Welcome to <show> /
// That's <show> — no invented claims, no invented dialogue). The VISUAL
// doc compiles into the graphics grammar (the shared-execution law): a
// speaker card per turn, and — when the REAL audio amplitudes ride the
// compile — a waveform visualizer whose bars ARE the audio.
//
// THE HONESTY LAWS (the battery pins every one):
//   - NO INVENTED DIALOGUE: the body turns are the creator's segments
//     verbatim, or the topic's own sentences distributed across the named
//     speakers. The engine authors only the intro/outro connectives
//     (Welcome to <show> / That's <show>), derived from the creator's own
//     show title and topic.
//   - NO INVENTED WAVE: a turn's waveform exists ONLY when the compile
//     receives that turn's real amplitude buckets (decoded from the
//     standing scene WAV). A turn without audio renders its speaker card
//     without the wave — DECLARED in the receipt, never faked (this is
//     the classic lane's own unsupported-list promise, kept here).
//   - STRUCTURE IS DECLARED: the host opens and closes, speakers
//     alternate; the receipt names the structure and every degradation.
//   - DETERMINISTIC WITHOUT PROVIDER: same brief → byte-identical plan
//     (the VOICE is the provider-gated half — the shared TTS stack the
//     voiceover stage already rides; the PLAN is pure).
//
// CLIENT-SAFE (the build receipt): this module must never import the
// planner barrel or anything server-only — the Podcast Studio panel
// compiles its preview CLIENT-SIDE through THIS module. The planLane
// seam lives in podcast/planner.ts and re-exports this surface.

// Slice A — kernel-owned shared primitives (never a whiteboard import).
import { estimateNarrationMs, splitSentences } from "../render-kernel/text";
import type { Placement } from "../render-kernel/svg";
import {
  capLine,
  nativeCameraFor,
  nativeEnterFor,
  nativeExitFor,
  NATIVE_PALETTE,
  remapPlacement,
  textPayload,
} from "../graphics/native-defaults";
import {
  GRAPHICS_BUDGETS,
  GRAPHICS_SURFACES,
  GRAPHICS_VERSION,
  type BarDatum,
  type GraphicsDoc,
  type GraphicsElement,
  type GraphicsScene,
} from "../graphics/types";

// ---------------------------------------------------------------------------
// The brief + the plan
// ---------------------------------------------------------------------------

/** The creator's podcast brief. The body conversation is the creator's OWN
 *  segments when provided; otherwise the topic's own sentences are
 *  distributed across the named speakers (still the creator's words). */
export interface PodcastBrief {
  /** The show name — REQUIRED (the intro/outro connectives derive from it). */
  showTitle: string;
  /** The conversation body source (creator-authored segments override). */
  topic: string;
  /** The named speakers, in turn order. The FIRST speaker hosts. */
  speakers: string[];
  /** Creator-authored lines (speaker + text), verbatim. */
  segments?: Array<{ speaker: string; text: string }>;
}

export type PodcastTurnRole = "intro" | "body" | "outro";

export interface PodcastTurn {
  id: string;
  role: PodcastTurnRole;
  /** The speaker this turn belongs to (the FIRST speaker is the host). */
  speaker: string;
  narration: string;
  /** The visual intent the doc compiles from (the /videos row carries it). */
  visual: string;
}

export interface PodcastPlan {
  brief: PodcastBrief;
  turns: PodcastTurn[];
}

/** The compile-time validation error — a named refusal, never a silent
 *  thinning of the required fields. */
export class PodcastBriefError extends Error {}

const BRIEF_FIELD_MAX = 200;
const SPEAKER_NAME_MAX = 40;
const SEGMENT_TEXT_MAX = 600;
/** The turn-count wall (the graphics project budget bounds it anyway). */
export const PODCAST_TURNS_MAX = 12;

function textField(raw: unknown, name: string, required: boolean, max = BRIEF_FIELD_MAX): string | undefined {
  if (raw === undefined || raw === null) {
    if (required) throw new PodcastBriefError(`the podcast brief needs "${name}"`);
    return undefined;
  }
  if (typeof raw !== "string") throw new PodcastBriefError(`"${name}" must be a string`);
  const v = raw.replace(/\s+/g, " ").trim();
  if (v.length === 0) {
    if (required) throw new PodcastBriefError(`the podcast brief needs "${name}"`);
    return undefined;
  }
  if (v.length > max) throw new PodcastBriefError(`"${name}" exceeds the ${max}-char wall — tighten it`);
  return v;
}

/** Fail-closed brief parse: showTitle, topic and ≥2 named speakers are the
 *  REQUIRED structure (a conversation needs a show, something to say and
 *  someone saying it); segments are optional (absent = the topic's own
 *  sentences distribute across the speakers). */
export function parsePodcastBrief(raw: unknown): PodcastBrief {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new PodcastBriefError("the podcast brief must be an object { showTitle, topic, speakers, segments? }");
  }
  const rec = raw as Record<string, unknown>;
  const showTitle = textField(rec.showTitle, "showTitle", true) as string;
  const topic = textField(rec.topic, "topic", true) as string;
  if (!Array.isArray(rec.speakers) || rec.speakers.length < 2) {
    throw new PodcastBriefError('the podcast brief needs "speakers" — at least two named speakers (the first hosts)');
  }
  if (rec.speakers.length > 4) {
    throw new PodcastBriefError("the podcast engine v1 carries at most four speakers");
  }
  const speakers = rec.speakers.map((s, i) => {
    const name = textField(s, `speakers[${i}]`, true, SPEAKER_NAME_MAX) as string;
    return name;
  });
  let segments: Array<{ speaker: string; text: string }> | undefined;
  if (rec.segments !== undefined && rec.segments !== null) {
    if (!Array.isArray(rec.segments)) throw new PodcastBriefError('"segments" must be an array of { speaker, text }');
    const rows: Array<{ speaker: string; text: string }> = [];
    for (let i = 0; i < rec.segments.length; i++) {
      const item = rec.segments[i];
      if (item === null || typeof item !== "object" || Array.isArray(item)) {
        throw new PodcastBriefError(`segments[${i}] must be { speaker, text }`);
      }
      const seg = item as Record<string, unknown>;
      const speaker = textField(seg.speaker, `segments[${i}].speaker`, true, SPEAKER_NAME_MAX) as string;
      if (!speakers.includes(speaker)) {
        throw new PodcastBriefError(
          `segments[${i}] names speaker "${speaker}" who is not in the brief's speakers (${speakers.join(", ")})`,
        );
      }
      const text = textField(seg.text, `segments[${i}].text`, true, SEGMENT_TEXT_MAX) as string;
      rows.push({ speaker, text });
    }
    if (rows.length > 0) segments = rows;
  }
  return { showTitle, topic, speakers, ...(segments ? { segments } : {}) };
}

// ---------------------------------------------------------------------------
// The compile — intro → body turns → outro
// ---------------------------------------------------------------------------

/** The intro line: the ONLY sentence the engine authors (the creator's own
 *  show title + the first topic sentence, connective tissue only). */
export function introLine(brief: PodcastBrief): string {
  const first = splitSentences(brief.topic)[0] ?? brief.topic;
  return `Welcome to ${brief.showTitle} — today: ${first}`;
}

/** The outro line: the ONLY other sentence the engine authors. */
export function outroLine(brief: PodcastBrief): string {
  return `That's ${brief.showTitle} for today.`;
}

/** Compile the brief into speaker turns. PURE and DETERMINISTIC. The body
 *  turns are the creator's segments verbatim (when present) or the topic's
 *  own sentences distributed across the speakers — alternating, host
 *  excluded from the body rotation so the conversation reads as a dialogue
 *  between the guests and the host opens/closes. */
export function compilePodcastPlan(brief: PodcastBrief): PodcastPlan {
  const host = brief.speakers[0];
  const turns: PodcastTurn[] = [
    {
      id: "turn-1",
      role: "intro",
      speaker: host,
      narration: introLine(brief),
      visual: `podcast intro — ${host} opens the show (speaker card + waveform)`,
    },
  ];
  const body: Array<{ speaker: string; text: string }> =
    brief.segments ?? distributeTopic(brief);
  body.forEach((seg) => {
    turns.push({
      id: `turn-${turns.length + 1}`,
      role: "body",
      speaker: seg.speaker,
      narration: seg.text,
      visual: `podcast turn — ${seg.speaker} speaks (speaker card + waveform)`,
    });
  });
  turns.push({
    id: `turn-${turns.length + 1}`,
    role: "outro",
    speaker: host,
    narration: outroLine(brief),
    visual: `podcast outro — ${host} closes the show (speaker card + waveform)`,
  });
  return { brief, turns };
}

/** The topic's own sentences distributed across the NON-host speakers
 *  (alternating). The host still opens and closes — the body is the
 *  conversation between the named voices. */
function distributeTopic(brief: PodcastBrief): Array<{ speaker: string; text: string }> {
  const guests = brief.speakers.slice(1);
  const sentences = splitSentences(brief.topic).filter((s) => s.trim() !== "");
  return sentences.map((text, i) => ({ speaker: guests[i % guests.length] ?? brief.speakers[0], text }));
}

// ---------------------------------------------------------------------------
// The deterministic QC receipt
// ---------------------------------------------------------------------------

/** The podcast pacing band: turns run LONGER than ad shots (a conversation
 *  breathes) but stay inside the scene budget. Violations are DECLARED. */
export const PODCAST_TURN_MS_MAX = 30_000;

export interface PodcastQualityReceipt {
  structure: {
    turns: number;
    speakers: string[];
    hostOpens: boolean;
    hostCloses: boolean;
    alternating: boolean;
  };
  waveform: {
    /** Buckets per waveform (the grammar's ONE bucket wall). */
    buckets: number;
    /** Turns whose compile received REAL amplitudes. */
    covered: number;
    /** Turns without audio — declared, never faked. */
    declaredMissing: string[];
  };
  pacing: {
    turnMs: number[];
    totalMs: number;
    violations: string[];
  };
  declared: string[];
}

/** The waveform bucket wall — ONE bar element per turn, the graphics
 *  grammar's own barDataMax. */
export const PODCAST_WAVEFORM_BUCKETS = GRAPHICS_BUDGETS.barDataMax;

/** The full QC receipt. PURE — the route, the studio panel and the battery
 *  read the SAME measurement. `waveformByTurn` carries the turns whose
 *  REAL amplitudes rode the compile (absent = declared missing). */
export function podcastQualityReceipt(
  plan: PodcastPlan,
  waveformByTurn?: ReadonlyMap<string, readonly number[]>,
): PodcastQualityReceipt {
  const host = plan.brief.speakers[0];
  const first = plan.turns[0];
  const last = plan.turns[plan.turns.length - 1];
  const body = plan.turns.filter((t) => t.role === "body");
  // Alternating = no two consecutive body turns share a speaker.
  let alternating = true;
  for (let i = 1; i < body.length; i++) {
    if (body[i]?.speaker === body[i - 1]?.speaker && body[i] !== undefined) {
      alternating = false;
      break;
    }
  }
  const declaredMissing: string[] = [];
  let covered = 0;
  for (const turn of plan.turns) {
    if (waveformByTurn?.get(turn.id)) covered++;
    else declaredMissing.push(`${turn.id} (${turn.speaker})`);
  }
  const turnMs = plan.turns.map((t) => estimateNarrationMs(t.narration));
  const totalMs = turnMs.reduce((a, b) => a + b, 0);
  const violations: string[] = [];
  plan.turns.forEach((t, i) => {
    const ms = turnMs[i];
    if (ms !== undefined && ms > PODCAST_TURN_MS_MAX) {
      violations.push(`${t.id} (${t.role}, ${t.speaker}) estimates ${ms}ms — over the ${PODCAST_TURN_MS_MAX}ms turn band`);
    }
  });
  const declared: string[] = [];
  if (!briefSegmentsPresent(plan)) {
    declared.push("no segments in the brief — the topic's own sentences distribute across the speakers");
  }
  return {
    structure: {
      turns: plan.turns.length,
      speakers: [...plan.brief.speakers],
      hostOpens: first?.speaker === host,
      hostCloses: last?.speaker === host,
      alternating,
    },
    waveform: {
      buckets: PODCAST_WAVEFORM_BUCKETS,
      covered,
      declaredMissing,
    },
    pacing: { turnMs, totalMs, violations },
    declared,
  };
}

function briefSegmentsPresent(plan: PodcastPlan): boolean {
  return plan.brief.segments !== undefined;
}

// ---------------------------------------------------------------------------
// The Scene[] emission (the /videos row narrations)
// ---------------------------------------------------------------------------

/** The Scene rows the voiceover stage speaks — one per turn, camera-free
 *  (the visual is the compiled doc). */
export function podcastVideoScenes(plan: PodcastPlan): Array<{
  index: number;
  title: string;
  narration: string;
  visual: string;
  camera: string;
  mood: string;
  caption: string;
  hostInScene: boolean;
  rehook: boolean;
  sfx: string;
}> {
  return plan.turns.map((t, i) => ({
    index: i + 1,
    title: capLine(`${t.speaker} — ${t.role}`, 80),
    narration: t.narration,
    visual: t.visual,
    camera: "zoom-in",
    mood: "calm",
    caption: adCaption(t.speaker),
    hostInScene: false,
    rehook: false,
    sfx: "none",
  }));
}

/** The caption clamp (the Scene.caption ≤45 wall) — display-only, riding
 *  the grammar locally (the sentence model is not needed for a name). */
function adCaption(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= 45 ? t : `${t.slice(0, 44).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// The GraphicsDoc compile (the EXECUTION doc — waveform-via-graphics)
// ---------------------------------------------------------------------------

/** The real audio amplitudes a compile MAY receive: turn id → 0..1 peaks
 *  (decoded server-side from the standing WAVs). Absent = no wave for that
 *  turn — DECLARED, never faked. */
export type WaveformByTurn = ReadonlyMap<string, readonly number[]>;

function podcastElement(
  id: string,
  kind: "headline" | "subhead" | "barChart",
  at: Placement,
  order: number,
  payload: Partial<GraphicsElement>,
): GraphicsElement {
  return { id, kind, at, enter: nativeEnterFor(kind, order), ...payload };
}

function surfaceFor(aspect: string): readonly [number, number] {
  if (aspect === "9:16") return GRAPHICS_SURFACES[1] as readonly [number, number];
  if (aspect === "1:1") return GRAPHICS_SURFACES[2] as readonly [number, number];
  return GRAPHICS_SURFACES[0] as readonly [number, number];
}

/** The waveform bars: the REAL amplitudes, scaled to the bar grammar's
 *  0..100 display range. Exactly PODCAST_WAVEFORM_BUCKETS buckets (the
 *  grammar's barDataMax wall); a shorter reading pads with the last real
 *  value (never a zero invented out of thin air — the pad is a visual
 *  hold of the measured tail, declared in the battery). */
export function waveformBars(amplitudes: readonly number[]): BarDatum[] {
  const scaled = amplitudes.map((a) => Math.max(0, Math.min(1, a)) * 100);
  const out: BarDatum[] = [];
  for (let i = 0; i < PODCAST_WAVEFORM_BUCKETS; i++) {
    const v = scaled[Math.min(i, scaled.length - 1)] ?? 0;
    out.push({ label: `${i + 1}`, value: Math.round(v) });
  }
  return out;
}

/** Compile the plan into a VALIDATED GraphicsDoc. PURE, deterministic.
 *  `waveforms` (real amplitudes) is OPTIONAL: a turn without its audio
 *  renders the speaker card WITHOUT the wave — the honesty law. */
export function podcastGraphicsDoc(
  plan: PodcastPlan,
  aspect: "16:9" | "9:16" | "1:1",
  waveforms?: WaveformByTurn,
): GraphicsDoc {
  const [width, height] = surfaceFor(aspect);
  const show = plan.brief.showTitle;

  const draft: GraphicsScene[] = plan.turns.map((turn, i) => {
    const elements: GraphicsElement[] = [];
    elements.push(
      podcastElement("speaker", "headline", remapPlacement({ x: 960, y: 300, scale: 1, rotateDeg: 0 }, width, height), 0, {
        text: { ...textPayload("headline", capLine(turn.speaker, 80)), sizePx: 64, color: NATIVE_PALETTE.headline },
      }),
    );
    elements.push(
      podcastElement("show", "subhead", remapPlacement({ x: 960, y: 170, scale: 1, rotateDeg: 0 }, width, height), 0, {
        text: { ...textPayload("subhead", capLine(show, 120)), color: NATIVE_PALETTE.kicker },
      }),
    );
    elements.push(
      podcastElement("line", "subhead", remapPlacement({ x: 960, y: 430, scale: 1, rotateDeg: 0 }, width, height), 0, {
        text: { ...textPayload("subhead", capLine(turn.narration, 160)), color: NATIVE_PALETTE.subhead },
      }),
    );
    const amplitudes = waveforms?.get(turn.id);
    if (amplitudes && amplitudes.length > 0) {
      // THE WAVEFORM IS THE AUDIO: the bars are the decoded peaks.
      elements.push(
        podcastElement("waveform", "barChart", remapPlacement({ x: 960, y: 760, scale: 1, rotateDeg: 0 }, width, height), 0, {
          bar: { data: waveformBars(amplitudes) },
        }),
      );
    }
    return { id: `scene-${i + 1}`, narration: turn.narration, background: "#ffffff", elements };
  });

  // The staged exit + camera breathe — the graphics scaffold's pass,
  // mirrored (ONE choreography vocabulary).
  const staged: GraphicsScene[] = draft.map((scene) => {
    const sceneMs = estimateNarrationMs(scene.narration);
    const counts = new Map<string, number>();
    for (const el of scene.elements) counts.set(el.kind, (counts.get(el.kind) ?? 0) + 1);
    const seen = new Map<string, number>();
    const elements = scene.elements.map((el) => {
      const order = seen.get(el.kind) ?? 0;
      seen.set(el.kind, order + 1);
      const count = counts.get(el.kind) ?? 1;
      return { ...el, exit: nativeExitFor(el.kind, order, sceneMs, count) };
    });
    return { ...scene, elements, camera: nativeCameraFor(sceneMs) };
  });

  return {
    version: GRAPHICS_VERSION,
    title: `Podcast — ${capLine(show, 100)}`.slice(0, 120),
    width,
    height,
    fps: 30,
    scenes: staged,
  };
}

// ---------------------------------------------------------------------------
// Budget guard
// ---------------------------------------------------------------------------

export function assertPodcastPlanBudget(plan: PodcastPlan): void {
  if (plan.turns.length > PODCAST_TURNS_MAX) {
    throw new PodcastBriefError(`the conversation compiles ${plan.turns.length} turns — over the ${PODCAST_TURNS_MAX}-turn wall`);
  }
  if (plan.turns.length > GRAPHICS_BUDGETS.scenesPerProject) {
    throw new PodcastBriefError(`the conversation compiles ${plan.turns.length} turns — over the ${GRAPHICS_BUDGETS.scenesPerProject}-scene project budget`);
  }
}
