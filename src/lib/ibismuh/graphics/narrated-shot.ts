import type { GraphicsScene } from "./types";

// Retime a compiled vector shot to whole frames without changing its source.
// Only explicit element motions and tween tracks can be stretched safely.
export function narratedShot(source: GraphicsScene, seconds: number, fps: number): GraphicsScene {
  if (!source.durationMs || !Number.isFinite(seconds) || seconds <= 0 || !Number.isInteger(fps) || fps <= 0)
    throw new Error("Expected a timed shot, positive audio length and frame rate");
  const scene = structuredClone(source);
  const frames = Math.ceil(Math.max(source.durationMs / 1000, seconds + 0.45) * fps);
  const duration = Math.round(frames * 1000 / fps);
  const scale = duration / source.durationMs;
  const time = (ms: number) => Math.round(ms * scale);
  for (const el of scene.elements) {
    if (el.sprite || el.counter) throw new Error("Frame sequences and counters require their own clock");
    for (const move of [el.enter, el.exit, el.emphasis, ...el.tweens ?? []]) {
      if (!move) continue;
      const start = time(move.delayMs);
      const end = time(move.delayMs + move.durationMs);
      if ("channels" in move) for (const channel of move.channels) for (const key of channel.keys)
        key.tMs = time(move.delayMs + key.tMs) - start;
      move.durationMs = end - start;
      move.delayMs = start;
    }
  }
  if (scene.events?.length) throw new Error("Retiming timed sound cues requires an explicit cue map");
  for (const key of scene.camera ?? []) key.tMs = time(key.tMs);
  scene.durationMs = duration;
  return scene;
}
