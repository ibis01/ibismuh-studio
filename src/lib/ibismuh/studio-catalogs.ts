import { DIRECT_VOICES, type DirectStockVoiceId } from "./providers/direct-voice-contract";
// types.ts — THE BRIEF-LEVEL CATALOGS (formats, render modes, aspects, voices).
//
// These are the catalogs the API validates briefs against; the lane
// registry (video-lanes.ts) declares the six create presets as contracts
// over them. Kept deliberately small: the sandbox studio speaks exactly
// these ids — nothing else is accepted.

export interface FormatCatalogEntry {
  id: "script" | "story";
  label: string;
  desc: string;
}

export const FORMATS: readonly FormatCatalogEntry[] = [
  {
    id: "script",
    label: "Narration script",
    desc: "One flowing narration — the lane splits it into beats.",
  },
  {
    id: "story",
    label: "Scene story",
    desc: "Scene-by-scene structure with per-scene narration and visuals.",
  },
];

export interface RenderModeCatalogEntry {
  id: string;
  label: string;
  desc: string;
}

export const RENDER_MODES: readonly RenderModeCatalogEntry[] = [
  {
    id: "kenburns",
    label: "Smart Motion (Ken Burns)",
    desc: "Generated art with camera pans and zooms per scene.",
  },
  {
    id: "whiteboard",
    label: "Whiteboard engine",
    desc: "A hand draws every scene — deterministic stroke planning.",
  },
  {
    id: "graphics",
    label: "Motion graphics engine",
    desc: "Declarative 2D components — headlines, counters, charts.",
  },
  {
    id: "slides",
    label: "Keynote slides",
    desc: "A kinetic-typography slide deck, one designed slide per beat.",
  },
];

export type AspectId = "16:9" | "9:16" | "1:1";

export const RENDER_ASPECTS: readonly AspectId[] = ["16:9", "9:16", "1:1"];

export interface AspectGeometry {
  width: number;
  height: number;
}

/** The render geometry law: canonical pixel sizes per aspect (30fps lanes). */
export const ASPECT_GEOMETRY: Record<AspectId, AspectGeometry> = {
  "16:9": { width: 1280, height: 720 },
  "9:16": { width: 720, height: 1280 },
  "1:1": { width: 1080, height: 1080 },
};

/** Full-HD Story output is opt-in at the lane contract, not a global
 * geometry change for slides, classic, character or Whiteboard. */
export function studioGeometryForLane(lane: string, aspect: AspectId): AspectGeometry {
  return lane === "story" && aspect === "16:9" ? { width: 1920, height: 1080 } : ASPECT_GEOMETRY[aspect];
}

/** Keep already persisted 720p Story envelopes valid, while refusing arbitrary
 * geometries. Newly compiled Story plans always use the canonical full HD. */
export function studioGeometrySupported(lane: string, aspect: AspectId, width: number, height: number): boolean {
  const current = studioGeometryForLane(lane, aspect);
  const legacy = ASPECT_GEOMETRY[aspect];
  return (width === current.width && height === current.height) || (lane === "story" && width === legacy.width && height === legacy.height);
}

const CLOUD_VOICES = [
  { id: "tongtong", label: "Tongtong", desc: "Warm, friendly narrator" },
  { id: "xiaochen", label: "Xiaochen", desc: "Steady, professional narrator" },
  { id: "jam", label: "Jam", desc: "British storyteller" },
  { id: "kazi", label: "Kazi", desc: "Clear, standard explainer" },
  { id: "chuichui", label: "Chuichui", desc: "Lively, upbeat tone" },
] as const;

export const LOCAL_NARRATION_VOICES = DIRECT_VOICES.map(voice => ({
  id: voice.voiceId,
  label: `${voice.provider === "kokoro" ? "Kokoro" : "Piper"} ${voice.name}`,
  desc: voice.voiceId === "kokoro:am_michael" ? "Local CPU · expressive English · operator setup required" : voice.provider === "piper" ? (voice.voiceId==="piper:en_US-joe-medium"?"Local CPU · lighter English · operator setup required":voice.locale==="ar-JO"?"Local CPU · Arabic general speech · operator setup required":voice.locale==="en-GB"?"Local CPU · British English · operator setup required":"Local CPU · American English · operator setup required") : `Local CPU · ${voice.locale === "en-GB" ? "British" : "American"} English · operator setup required`,
}));
export const VOICES = [...CLOUD_VOICES, ...LOCAL_NARRATION_VOICES] as const;
export type VoiceId = (typeof VOICES)[number]["id"];
export type LocalNarrationVoiceId = DirectStockVoiceId;
export function isLocalNarrationVoiceId(v: string): v is LocalNarrationVoiceId {
  return LOCAL_NARRATION_VOICES.some(voice => voice.id === v);
}
export function isClassicLocalNarrationVoice(v:string):boolean {return DIRECT_VOICES.some(voice=>voice.voiceId===v&&voice.classicNarration);}
export function supportsLocalNarrationLane(lane:string):boolean { return lane==="story"||lane==="classic"; }
export function supportsLocalNarrationVoiceForLane(lane:string,voice:string):boolean {return isLocalNarrationVoiceId(voice)&&(lane==="story"||lane==="classic"&&isClassicLocalNarrationVoice(voice));}
export function isNativeClassicLocal(lane:string,voice:string):boolean { return lane==="classic"&&isClassicLocalNarrationVoice(voice); }
export function supportsStudioMusicControls(lane:string,voice:string):boolean { return lane==="story"||isNativeClassicLocal(lane,voice); }
export function usesDurableStudioRender(lane:string,voice:string):boolean { return lane==="story"||isNativeClassicLocal(lane,voice); }
export function voicesForLane(lane: string) {
  return lane==="story" ? VOICES : lane==="classic" ? [...CLOUD_VOICES,...LOCAL_NARRATION_VOICES.filter(v=>isClassicLocalNarrationVoice(v.id))] : CLOUD_VOICES;
}

export function isVoiceId(v: string): v is VoiceId {
  return VOICES.some((voice) => voice.id === v);
}
