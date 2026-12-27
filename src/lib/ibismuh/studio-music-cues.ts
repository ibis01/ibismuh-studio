// AU-02A: pure measured Story cue contract. All clocks are integer 48 kHz samples.
// A cue starts at its first beat; the outgoing source extends 500ms into the
// next cue for a deliberate equal-power transition. No implicit source looping.
import type { PlanBeat } from "./plan-envelope";
import type { StudioMusicCue, StudioMusicRegion } from "./studio-music-contract";

export const CUE_CROSSFADE_SAMPLES = 24000;
export const CUE_MOODS = ["calm", "warm", "reflective", "curious", "dramatic", "hopeful"] as const;
export const CUE_ENERGIES = ["low", "medium", "high"] as const;
export type CompiledMusicCue = StudioMusicCue & {
  beatIds: string[];
  startSample: number;
  endSample: number;
  sourceSamples: number;
  transitionSamples: number;
};

export function musicRegions(beats: PlanBeat[]): StudioMusicRegion[] {
  let cursor = 0;
  const ids = new Set<string>();
  return beats.map((b) => {
    const duration = b.narrationWindow.endMs - b.narrationWindow.startMs;
    if (!b.id || ids.has(b.id) || !Number.isInteger(duration) || duration <= 0 || b.narrationWindow.startMs * 48 !== cursor)
      throw new Error("invalid measured scene clock");
    ids.add(b.id);
    const startSample = cursor;
    cursor += duration * 48;
    return { beatId: b.id, label: b.visualIntent.slice(0, 120), startSample, endSample: cursor };
  });
}

export function compileMusicCues(cues: StudioMusicCue[], regions: StudioMusicRegion[], totalMs: number): CompiledMusicCue[] {
  if (cues.length < 2 || cues.length > 3 || cues.length > regions.length || regions[0]?.startSample !== 0 ||
      regions.at(-1)?.endSample !== totalMs * 48 || cues[0].firstBeatId !== regions[0].beatId)
    throw new Error("choose two or three ordered measured scene groups covering the Story");
  const starts = cues.map(c => regions.findIndex(r => r.beatId === c.firstBeatId));
  if (starts.some((v,i) => v < 0 || (i > 0 && v <= starts[i-1]))) throw new Error("cue boundaries must be distinct and in scene order");
  return cues.map((c,i) => {
    const portion = regions.slice(starts[i], starts[i+1] ?? regions.length);
    const last = portion.at(-1);
    if (!last) throw new Error("empty measured cue group");
    const startSample = portion[0].startSample, endSample = last.endSample;
    if (endSample - startSample < 96000) throw new Error("each music cue must cover at least two measured seconds");
    const transitionSamples = i < cues.length - 1 ? CUE_CROSSFADE_SAMPLES : 0;
    return { ...c, beatIds: portion.map(b => b.beatId), startSample, endSample, sourceSamples: endSample-startSample+transitionSamples, transitionSamples };
  });
}
