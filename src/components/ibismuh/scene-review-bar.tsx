"use client";

import { SUBJECTS, type IllustrationDirection } from "@/lib/ibismuh/scene-illustration";
import { useMemo, useState } from "react";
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
  rebuild,
}: {
  scenes: T[];
  saved?: T[];
  index: number;
  voice?: Record<string, number>;
  clock: number;
  limits: Parameters<typeof sceneReview>[4];
  disabled: boolean;
  select: (index: number) => void;
  replace: (scene: T, preview?: boolean) => void;
  rebuild: (subjects: string[], direction: IllustrationDirection) => T;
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
      {saved?.some((item) => item.id === scene.id) && (
        <IllustrationPicker
          key={scene.id}
          disabled={disabled}
          preview={(subjects, direction) => {
            const replacement = rebuild(subjects, direction);
            if (
              !restore ||
              window.confirm(
                "Replace this scene’s unsaved visual edits? Restore scene returns to the last save.",
              )
            ) {
              replace(replacement, true);
            }
          }}
        />
      )}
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

function IllustrationPicker({
  disabled,
  preview,
}: {
  disabled: boolean;
  preview: (subjects: string[], direction: IllustrationDirection) => void;
}) {
  const [direction, setDirection] = useState<IllustrationDirection>("sequence");
  const [first, setFirst] = useState("lightbulb");
  const [second, setSecond] = useState("");
  const [error, setError] = useState("");
  const option = (id: string) => (
    <option key={id} value={id}>
      {id.replaceAll("-", " ")}
    </option>
  );
  return (
    <details>
      <summary className="cursor-pointer text-teal-200">Rebuild illustration</summary>
      <p className="my-2 text-white/70">
        Replaces the visuals, camera and motion in this scene. Narration and timing stay in place. Save
        to keep your changes.
      </p>
      <fieldset disabled={disabled} className="flex flex-wrap gap-2">
        <select
          className="rounded bg-slate-900 p-2"
          aria-label="Main subject"
          value={first}
          onChange={(e) => {
            setFirst(e.target.value);
            if (second === e.target.value) setSecond("");
          }}
        >
          {SUBJECTS.map(option)}
        </select>
        <select
          className="rounded bg-slate-900 p-2"
          aria-label="Second subject"
          value={second}
          onChange={(e) => setSecond(e.target.value)}
        >
          <option value="">Single subject</option>
          {SUBJECTS.filter((id) => id !== first).map(option)}
        </select>
        {second && (
          <select
            className="rounded bg-slate-900 p-2"
            aria-label="Illustration direction"
            value={direction}
            onChange={(e) => setDirection(e.target.value === "compare" ? "compare" : "sequence")}
          >
            <option value="sequence">Show a sequence</option>
            <option value="compare">Compare subjects</option>
          </select>
        )}
        <button
          type="button"
          className={action}
          onClick={() => {
            setError("");
            try {
              preview(second ? [first, second] : [first], second ? direction : "sequence");
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not rebuild this illustration.");
            }
          }}
        >
          Preview in scene
        </button>
      </fieldset>
      {error && (
        <p role="alert" className="mt-2 text-amber-200">
          {error}
        </p>
      )}
    </details>
  );
}
