"use client";

import { useMemo } from "react";
import { sceneReview, type TimedScene } from "@/lib/ibismuh/scene-review";

const action = "rounded-md border border-white/15 px-2.5 py-1.5 hover:bg-white/10 disabled:opacity-40";
const seconds = (ms: number) => (ms / 1000).toFixed(2) + "s";

export function SceneReviewBar<T extends TimedScene>({
  scenes,
  saved,
  index,
  voice,
  clock,
  limits,
  disabled,
  select,
  replace,
}: {
  scenes: T[];
  saved?: T[];
  index: number;
  voice?: Record<string, number>;
  clock: number;
  limits: Parameters<typeof sceneReview>[4];
  disabled: boolean;
  select: (index: number) => void;
  replace: (scene: T) => void;
}) {
  const state = useMemo(
    () => sceneReview(scenes, index, saved, voice, limits),
    [scenes, index, saved, voice, limits],
  );
  if (!state) return null;
  const { restore, target, nextClipped, measured, clipped, mismatch, tooLong } = state;
  const scene = scenes[index];
  return (
    <section
      aria-label="Scene review"
      className="space-y-2 rounded-xl border border-white/10 bg-white/5 p-3 text-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong>
          Scene {index + 1} of {scenes.length}
        </strong>
        <span className="text-white/65">
          {seconds(clock)} · {measured ? "Voice " + seconds(measured) : "No measured voice"}
        </span>
        {restore && <span className="text-amber-200">Edited</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          {nextClipped !== null && (
            <button
              type="button"
              className={action}
              disabled={disabled}
              onClick={() => select(nextClipped)}
            >
              Review cut in scene {nextClipped + 1}
            </button>
          )}
          {restore && (
            <button
              type="button"
              className={action}
              disabled={disabled}
              onClick={() => {
                if (
                  window.confirm(
                    "Restore scene " +
                      (index + 1) +
                      " from the last saved version? Only this scene’s unsaved edits will be removed.",
                  )
                )
                  replace(restore);
              }}
            >
              Restore scene
            </button>
          )}
        </div>
      </div>
      {measured && mismatch && (
        <p className="text-amber-200">
          The narration changed. Check the recording before adjusting timing.
        </p>
      )}
      {clipped && (
        <div className="flex flex-wrap items-center gap-2 text-amber-200" role="status">
          <span>The cut removes {seconds((measured ?? 0) - (scene.durationMs ?? 0))} of speech.</span>
          {tooLong && <span>Split the narration to stay within the duration limit.</span>}
          {target !== null && (
            <button
              type="button"
              disabled={disabled}
              className={action}
              onClick={() => replace({ ...scene, durationMs: target })}
            >
              Extend to {seconds(target)} with a 0.35s pause
            </button>
          )}
        </div>
      )}
    </section>
  );
}
