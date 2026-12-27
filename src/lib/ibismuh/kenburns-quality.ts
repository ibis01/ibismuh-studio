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

/** Choose one restrained camera action from the Director brief. The end
 * frame is always focal-safe and no move exceeds an 18% normalized shift. */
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
    end.x = clamp(end.x + (directional === "pan-right" ? shift : -shift), 0, 1 - end.w);
    return { move: directional, start: base, end, easing: "smooth" };
  }
  return { move: "push-in", start: base, end: tight, easing: "smooth" };
}

export interface ReadableCaption { text: string; lines: [string] | [string, string]; }

export function captionCueWindow(startSec: number, endSec: number, nextStartSec?: number): { startSec: number; endSec: number } {
  const start = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  let end = Math.max(start + 0.15, Number.isFinite(endSec) ? endSec : start + 0.15);
  if (Number.isFinite(nextStartSec) && end > (nextStartSec as number) - 0.05) end = Math.max(start + 0.15, (nextStartSec as number) - 0.05);
  return { startSec: start, endSec: end };
}

/** Break a cue at word boundaries, never producing more than two lines. */
export function readableCaption(text: string, maxCharsPerLine = 42): ReadableCaption {
  const words = String(text ?? "").trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  if (words.length === 0) return { text: "", lines: [""] };
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxCharsPerLine || !current) current = next;
    else { lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  if (lines.length <= 2) return { text: lines.join("\\N"), lines: lines as [string] | [string, string] };
  const second = lines.slice(1).join(" ").slice(0, maxCharsPerLine).trimEnd();
  return { text: `${lines[0]}\\N${second}`, lines: [lines[0], second] };
}

export const AUDIO_TARGETS = { integratedLUFS: -16, truePeakDBTP: -1 } as const;
