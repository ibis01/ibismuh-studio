export interface TimedScene {
  id: string;
  narration: string;
  durationMs?: number;
}

type Limits = { sceneDurationMsMax: number; projectExplicitDurationMsMax: number };

// An authored cut wins over measured speech in both engines. Only propose
// extending that cut. Automatic scenes already follow the recording.
export function sceneReview<T extends TimedScene>(
  scenes: readonly T[],
  index: number,
  saved: readonly T[] | undefined,
  voice: Readonly<Record<string, number>> | undefined,
  limits: Limits,
) {
  const scene = scenes[index];
  if (!scene) return null;
  const original = saved?.find((s) => s.id === scene.id);
  const changed = !!original && original !== scene && JSON.stringify(original) !== JSON.stringify(scene);
  const mismatch = !!original && original.narration !== scene.narration;
  const ms = voice?.[scene.id];
  const measured = ms !== undefined && Number.isFinite(ms) && ms > 0 ? ms : null;
  const clipped = measured !== null && scene.durationMs !== undefined && measured > scene.durationMs;
  const target = clipped ? Math.ceil(measured + 350) : null;
  const otherMs = scenes.reduce((sum, item, i) => (i === index ? sum : sum + (item.durationMs ?? 0)), 0);
  const tooLong =
    target !== null &&
    (target > limits.sceneDurationMsMax || otherMs + target > limits.projectExplicitDurationMsMax);
  const next = scenes.findIndex((_, offset) => {
    const item = scenes[(index + offset + 1) % scenes.length];
    const duration = voice?.[item.id];
    return (
      offset < scenes.length - 1 &&
      item.durationMs !== undefined &&
      duration !== undefined &&
      Number.isFinite(duration) &&
      duration > item.durationMs
    );
  });
  return {
    measured,
    clipped,
    tooLong,
    mismatch,
    target: tooLong ? null : target,
    restore: changed ? original : null,
    nextClipped: next === -1 ? null : (index + next + 1) % scenes.length,
  };
}
