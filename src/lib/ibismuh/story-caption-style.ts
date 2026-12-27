// KB-04 follow-up: one scaled lower-third geometry for Story canvas and MP4.
// The approved sample used ~76% width, two bold written lines and a dark card.
export const STORY_CAPTION_STYLE = { width: 1460 / 1920, height: 196 / 1080, bottom: 80 / 1080, radius: 24 / 1080, font: 62 / 1080, lineHeight: 76 / 1080, text: "#fafbfd", card: "rgba(16,19,24,0.88)" } as const;
export function storyCaptionLayout(width: number, height: number) {
  const boxW = Math.round(width * STORY_CAPTION_STYLE.width);
  const boxH = Math.round(height * STORY_CAPTION_STYLE.height);
  return { boxW, boxH, boxX: Math.round((width - boxW) / 2), boxY: Math.round(height - boxH - height * STORY_CAPTION_STYLE.bottom), radius: Math.max(2, Math.round(height * STORY_CAPTION_STYLE.radius)), fontPx: Math.max(10, Math.round(height * STORY_CAPTION_STYLE.font)), lineHeight: Math.max(12, Math.round(height * STORY_CAPTION_STYLE.lineHeight)) };
}
export interface StoryCaptionCue { text: string; startMs: number; endMs: number }
/** Verify the fingerprinted plan's cues retain every source word once, in order. */
export function validatedStoryCaptionCues(ops: readonly { op: string; startMs: number; endMs: number; params?: Record<string, unknown> }[], narration: string, durationMs: number): StoryCaptionCue[] {
  const expected = narration.trim().split(/\s+/).filter(Boolean).join(" ");
  const cues = ops.filter(op => op.op === "caption").map(op => ({ text: typeof op.params?.text === "string" ? op.params.text : "", startMs: op.startMs, endMs: op.endMs })).sort((a,b)=>a.startMs-b.startMs);
  let end = 0;
  for (const c of cues) {
    if (!c.text.trim() || c.text.split("\n").length > 2 || !Number.isFinite(c.startMs) || !Number.isFinite(c.endMs) || c.startMs < end || c.endMs <= c.startMs || c.endMs > durationMs) throw new Error("Story captions: invalid or overlapping cue window");
    end = c.endMs;
  }
  if (!cues.length || cues.map(c=>c.text).join(" ").split(/\s+/).filter(Boolean).join(" ") !== expected) throw new Error("Story captions: source narration coverage mismatch");
  return cues;
}
