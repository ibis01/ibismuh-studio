// KB-03 production polish: safe, source-aware Ken Burns direction and
// readable caption primitives. These helpers are pure so preview, planning
// and export can share the same decisions without introducing a second
// renderer.

export type FocalRegion = "left" | "center" | "right" | "top" | "bottom" | "upper-left" | "upper-right" | "lower-left" | "lower-right";

export interface CameraRect { x: number; y: number; w: number; h: number; }

export interface PurposefulCameraPose {
  move: "reveal" | "pan-left" | "pan-right" | "push-in" | "pull-out" | "hold";
  start: CameraRect;
  end: CameraRect;
  easing: "smooth";
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export function focalPoint(region: FocalRegion | string | null | undefined): { x: number; y: number } {
  switch (String(region ?? "center").toLowerCase()) {
    case "left": return { x: 0.28, y: 0.5 };
    case "right": return { x: 0.72, y: 0.5 };
    case "top": case "upper": return { x: 0.5, y: 0.3 };
    case "bottom": case "lower": return { x: 0.5, y: 0.7 };
    case "upper-left": case "top-left": return { x: 0.28, y: 0.3 };
    case "upper-right": case "top-right": return { x: 0.72, y: 0.3 };
    case "lower-left": case "bottom-left": return { x: 0.28, y: 0.7 };
    case "lower-right": case "bottom-right": return { x: 0.72, y: 0.7 };
    default: return { x: 0.5, y: 0.5 };
  }
}

/** Return a crop window that covers the output aspect and never loses the
 * requested focal point. Coordinates are normalized source coordinates. */
export function safeCropBounds(sourceWidth: number, sourceHeight: number, outputAspect: number, region: FocalRegion | string | null | undefined = "center", zoom = 1): CameraRect {
  const sw = Math.max(1, Number(sourceWidth) || 1);
  const sh = Math.max(1, Number(sourceHeight) || 1);
  const aspect = Number.isFinite(outputAspect) && outputAspect > 0 ? outputAspect : 16 / 9;
  const sourceAspect = sw / sh;
  const coverW = clamp(aspect / sourceAspect, 0, 1);
  const coverH = clamp(sourceAspect / aspect, 0, 1);
  const z = clamp(Number.isFinite(zoom) ? zoom : 1, 1, 1.35);
  const w = coverW / z;
  const h = coverH / z;
  const focal = focalPoint(region);
  return { x: clamp(focal.x - w / 2, 0, 1 - w), y: clamp(focal.y - h / 2, 0, 1 - h), w, h };
}

function briefHas(brief: string, pattern: RegExp): boolean { return pattern.test(brief.toLowerCase()); }

/** Choose one restrained camera action from the Director brief. Resolved
 * source geometry constrains focal-safe movement; unresolved planner poses
 * retain their established legacy behavior. */
export function purposefulCameraPose(input: { shotBrief: string; focalRegion?: FocalRegion | string | null; sourceWidth?: number; sourceHeight?: number; outputAspect?: number; index?: number }): PurposefulCameraPose {
  const brief = input.shotBrief ?? "";
  const region = input.focalRegion ?? "center";
  const aspect = input.outputAspect ?? 16 / 9;
  const focal = focalPoint(region);
  const base = safeCropBounds(input.sourceWidth ?? 1920, input.sourceHeight ?? 1080, aspect, region, 1);
  const tight = safeCropBounds(input.sourceWidth ?? 1920, input.sourceHeight ?? 1080, aspect, region, 1.12);
  const index = input.index ?? 0;
  const directional = focal.x < 0.42 ? "pan-right" : focal.x > 0.58 ? "pan-left" : (index % 2 ? "pan-right" : "pan-left");
  if (briefHas(brief, /\b(reveal|establish|wide|landscape|setting|journey|opening)\b/)) return { move: "reveal", start: tight, end: base, easing: "smooth" };
  if (briefHas(brief, /\b(hold|closing|share|sharing|rest|quiet|still)\b/)) return { move: "hold", start: base, end: base, easing: "smooth" };
  if (briefHas(brief, /\b(pan|travel|cross|pour\w*|flow|move\w*|follow|action)\b/)) {
    const shift = 0.12;
    const end = safeCropBounds(input.sourceWidth ?? 1920, input.sourceHeight ?? 1080, aspect, region, 1.05);
    const targetX = end.x + (directional === "pan-right" ? shift : -shift);
    // Pre-source planner poses are shared by Classic/Character and carry no
    // verified image geometry. Keep their established behavior byte-stable.
    // Only the resolved Story source may promise focal-safe framing.
    const resolvedSource = typeof input.sourceWidth === "number" && Number.isFinite(input.sourceWidth) && input.sourceWidth > 0 &&
      typeof input.sourceHeight === "number" && Number.isFinite(input.sourceHeight) && input.sourceHeight > 0;
    if (resolvedSource) {
      // Constrain the requested pan by both source bounds and the actual
      // narrow crop's retention interval. A modest 8% inside-crop margin
      // keeps the declared focal point away from the moving crop edge.
      // Both endpoint crops include the focal point, so interpolation
      // (including the shared smooth easing) does too. This does not infer
      // a semantic subject/face extent from a metadata point.
      const minX = Math.max(0, focal.x - end.w * 0.92);
      const maxX = Math.min(1 - end.w, focal.x - end.w * 0.08);
      end.x = clamp(targetX, minX, maxX);
    } else {
      end.x = clamp(targetX, 0, 1 - end.w);
    }
    return { move: directional, start: base, end, easing: "smooth" };
  }
  return { move: "push-in", start: base, end: tight, easing: "smooth" };
}

/** Resolve the camera after a Story asset is approved. Non-default camera
 * values are treated as authored overrides and are returned unchanged. */
export function cameraForResolvedStoryAsset(input: {
  existingCamera?: { start: CameraRect; end: CameraRect; easing: "smooth" | "linear" } | null;
  sceneIndex: number;
  shotBrief: string;
  focalRegion?: FocalRegion | string | null;
  sourceWidth: number;
  sourceHeight: number;
  outputAspect: number;
}): { start: CameraRect; end: CameraRect; easing: "smooth" } | { start: CameraRect; end: CameraRect; easing: "linear" } | null {
  const tight = { x: 0.1, y: 0.1, w: 0.8, h: 0.8 };
  const wide = { x: 0, y: 0, w: 1, h: 1 };
  const defaultStart = input.sceneIndex % 2 === 0 ? tight : wide;
  const defaultEnd = input.sceneIndex % 2 === 0 ? wide : tight;
  const current = input.existingCamera ?? null;
  const same = (a: CameraRect, b: CameraRect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
  // Match the complete canonical two-key default, not merely its start.
  // Any different end or easing is an authored choice and stays unchanged.
  const isPlannerDefault = !current || (same(current.start, defaultStart) && same(current.end, defaultEnd) && current.easing === "smooth");
  if (!isPlannerDefault || !input.focalRegion) return current;
  const pose = purposefulCameraPose({ shotBrief: input.shotBrief, focalRegion: input.focalRegion, sourceWidth: input.sourceWidth, sourceHeight: input.sourceHeight, outputAspect: input.outputAspect, index: input.sceneIndex });
  return { start: pose.start, end: pose.end, easing: pose.easing };
}

export interface ReadableCaption { text: string; lines: [string] | [string, string]; }

/** Split a caption without dropping or rewriting any token. Each returned
 * cue has at most two display lines; an unusually long single word is kept
 * intact rather than truncated. */
export function splitReadableCaptions(text: string, maxCharsPerLine = 42): ReadableCaption[] {
  const words = String(text ?? "").trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (words.length === 0) return [{ text: "", lines: [""] }];
  const chunks: ReadableCaption[] = [];
  let lines: string[] = [];
  let current = "";
  const flushLine = () => { if (current) { lines.push(current); current = ""; } };
  const flushChunk = () => {
    flushLine();
    if (lines.length) chunks.push({ text: lines.join("\n"), lines: lines.length === 1 ? [lines[0]] : [lines[0], lines[1]] });
    lines = [];
  };
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxCharsPerLine || !current) current = next;
    else {
      flushLine();
      if (lines.length === 2) flushChunk();
      current = word;
    }
  }
  flushChunk();
  return chunks;
}

export function captionCueWindow(startSec: number, endSec: number, nextStartSec?: number): { startSec: number; endSec: number } {
  const start = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  let end = Math.max(start + 0.15, Number.isFinite(endSec) ? endSec : start + 0.15);
  if (Number.isFinite(nextStartSec) && end > (nextStartSec as number) - 0.05) end = Math.max(start + 0.15, (nextStartSec as number) - 0.05);
  return { startSec: start, endSec: end };
}

/** Break a cue at word boundaries, never producing more than two lines. */
export function readableCaption(text: string, maxCharsPerLine = 42): ReadableCaption {
  return splitReadableCaptions(text, maxCharsPerLine)[0];
}

export const AUDIO_TARGETS = { integratedLUFS: -16, truePeakDBTP: -1 } as const;

/** Caption chunks partition the measured scene window exactly. Within-window
 * timing is proportional to words, never claimed as word-level ASR. */
export function storyCaptionWindows(text: string, startMs: number, endMs: number): Array<{ text: string; startMs: number; endMs: number }> {
  const chunks = splitReadableCaptions(text).filter((chunk) => chunk.text);
  const weights = chunks.map((chunk) => chunk.text.split(/\s+/).length);
  const total = weights.reduce((sum, count) => sum + count, 0);
  let cursor = 0;
  return chunks.map((chunk, i) => {
    const start = startMs + Math.round((endMs - startMs) * cursor / total);
    cursor += weights[i];
    const end = i === chunks.length - 1 ? endMs : startMs + Math.round((endMs - startMs) * cursor / total);
    return { text: chunk.text, startMs: start, endMs: end };
  });
}
