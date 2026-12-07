"use client";

// WB-PRODUCTIZATION Workstream E1 — the BEHAVIOUR INSPECTOR: the selected
// placement's three-stage model (entrance / emphasis / exit) as a Studio
// surface over the compile route.
//
// THE HONESTY LAWS (behaviours.ts's own contract, shown not hidden):
//   · enter "fade" and exit "fade" are UNSUPPORTED at element level — the
//     engine's opacity lane is the traced completion fade; the select
//     options carry that label and the compile reports the reason;
//   · exit "erase" is unsupported at element level (erasure rides the
//     board policy) — same honest labeling;
//   · easing is ADVISORY v1 — the engine's one motion law is easeInOut;
//     the field records intent and the inspector says so;
//   · the compile's refusals ride the report verbatim — nothing
//     half-applies silently;
//   · reset returns the element to the fill law's automatic drawing.
import { useMemo } from "react";
import {
  BEHAVIOUR_EASINGS,
  BEHAVIOUR_EMPHASIS_KINDS,
  BEHAVIOUR_ENTER_KINDS,
  BEHAVIOUR_EXIT_KINDS,
  type ElementBehaviourSpec,
} from "@/lib/ibismuh/whiteboard/behaviours";

const btn =
  "rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50";
const btnSolid = `${btn} bg-white text-black hover:bg-white/85`;
const btnGhost = `${btn} bg-white/10 hover:bg-white/20`;
const inputCls =
  "rounded-md border border-white/15 bg-black/30 px-1.5 py-0.5 text-xs tabular-nums text-white";
const selectCls =
  "rounded-md border border-white/10 bg-black/40 px-1.5 py-1 text-xs text-white";

const ENTER_LABELS: Record<string, string> = {
  draw: "draw (the fill law's own behaviour)",
  "pen-draw": "pen-draw (the hand leads)",
  fade: "fade — NOT SUPPORTED (the engine's opacity lane is the traced completion fade)",
  move: "move in",
  bounce: "bounce in",
  drag: "drag in",
  none: "none (the element sits, already drawn)",
};
const EXIT_LABELS: Record<string, string> = {
  none: "none",
  move: "move out",
  slingshot: "slingshot out",
  fade: "fade — NOT SUPPORTED (the compile refuses with the reason)",
  erase: "erase — NOT SUPPORTED at element level (erasure rides the board policy)",
};
const EMPHASIS_LABELS: Record<string, string> = {
  pulse: "pulse",
  shake: "shake",
  spin: "spin",
  bounce: "bounce dip",
};
const EASING_LABELS: Record<string, string> = {
  engine: "engine (advisory — the one motion law is easeInOut)",
  linear: "linear (advisory)",
  "ease-out": "ease-out (advisory)",
  spring: "spring (advisory)",
};

export interface BehaviourInspectorProps {
  sceneId: string;
  /** The selected placement's identity key (absent = nothing to inspect). */
  selKey: string | null;
  /** The selected placement's asset id (the header's honest name). */
  selAssetId: string | null;
  /** The spec as the doc carries it (absent = the automatic default). */
  spec: ElementBehaviourSpec | undefined;
  /** Write the spec (mutateScene — the doc's own mutation path, undoable). */
  onSpecChange: (spec: ElementBehaviourSpec | null) => void;
  /** The compile ride: POST the scene's specs through the behaviours route
   *  (the server's compile is the one writer of the emitted events). */
  onCompile: () => void;
  compiling: boolean;
  /** The last compile report's unsupported entries (verbatim). */
  unsupported: ReadonlyArray<{ key: string; stage: string; reason: string }>;
  disabled?: boolean;
}

export default function BehaviourInspector({
  sceneId,
  selKey,
  selAssetId,
  spec,
  onSpecChange,
  onCompile,
  compiling,
  unsupported,
  disabled,
}: BehaviourInspectorProps) {
  const relevantUnsupported = useMemo(
    () => unsupported.filter((u) => u.key === selKey),
    [unsupported, selKey]
  );

  if (!selKey) {
    return (
      <div className="rounded-xl border border-white/10 bg-black/20 p-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-white/70">Behaviour</h3>
        <p className="mt-1.5 text-xs text-white/50">
          Select a placement on the board — its entrance, emphasis and exit stages inspect here.
        </p>
      </div>
    );
  }

  const enter = spec?.enter ?? "draw";
  const isMoveKind = enter === "move" || enter === "bounce" || enter === "drag";

  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-white/70">
        Behaviour — {selAssetId ?? selKey}
      </h3>
      <p className="mt-0.5 text-xs text-white/40">
        scene {sceneId} · {spec ? "authored spec" : "automatic (the fill law)"} — every change is an undoable doc edit
      </p>

      <div className="mt-2 space-y-2 text-xs text-white/70">
        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor="bh-enter">enter</label>
          <select
            id="bh-enter"
            value={enter}
            disabled={disabled}
            onChange={(e) =>
              onSpecChange({ ...(spec ?? {}), enter: e.target.value as ElementBehaviourSpec["enter"] })
            }
            className={selectCls}
          >
            {BEHAVIOUR_ENTER_KINDS.map((k) => (
              <option key={k} value={k}>
                {ENTER_LABELS[k] ?? k}
              </option>
            ))}
          </select>
          {isMoveKind && (
            <>
              <label htmlFor="bh-enter-ms">in</label>
              <input
                id="bh-enter-ms"
                type="number"
                min={200}
                step={50}
                value={spec?.enterMs ?? 500}
                disabled={disabled}
                onChange={(e) => onSpecChange({ ...(spec ?? {}), enterMs: Number(e.target.value) })}
                className={inputCls}
                aria-label="The entrance duration in ms (minimum 200)"
              />
              <span>ms</span>
            </>
          )}
        </div>

        <fieldset className="rounded-lg border border-white/10 p-2">
          <legend className="px-1 text-white/50">emphasis — runs once, after the ink is down</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="The emphasis kind"
              value={spec?.emphasis?.kind ?? ""}
              disabled={disabled}
              onChange={(e) => {
                const kind = e.target.value;
                if (kind === "") {
                  const { emphasis: _drop, ...rest } = spec ?? {};
                  onSpecChange(rest);
                } else {
                  onSpecChange({
                    ...(spec ?? {}),
                    emphasis: {
                      kind: kind as (typeof BEHAVIOUR_EMPHASIS_KINDS)[number],
                      startMs: spec?.emphasis?.startMs ?? 0,
                      durationMs: spec?.emphasis?.durationMs ?? 400,
                    },
                  });
                }
              }}
              className={selectCls}
            >
              <option value="">none</option>
              {BEHAVIOUR_EMPHASIS_KINDS.map((k) => (
                <option key={k} value={k}>
                  {EMPHASIS_LABELS[k] ?? k}
                </option>
              ))}
            </select>
            {(() => {
              const em = spec?.emphasis;
              if (!em) return null;
              return (
                <>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={em.startMs}
                    disabled={disabled}
                    onChange={(e) =>
                      onSpecChange({
                        ...(spec ?? {}),
                        emphasis: { ...em, startMs: Number(e.target.value) },
                      })
                    }
                    className={inputCls}
                    aria-label="The emphasis start in ms"
                  />
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={em.durationMs}
                    disabled={disabled}
                    onChange={(e) =>
                      onSpecChange({
                        ...(spec ?? {}),
                        emphasis: { ...em, durationMs: Number(e.target.value) },
                      })
                    }
                    className={inputCls}
                    aria-label="The emphasis duration in ms"
                  />
                </>
              );
            })()}
          </div>
        </fieldset>

        <fieldset className="rounded-lg border border-white/10 p-2">
          <legend className="px-1 text-white/50">exit — runs once, near the scene end</legend>
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="The exit kind"
              value={spec?.exit?.kind ?? "none"}
              disabled={disabled}
              onChange={(e) =>
                onSpecChange({
                  ...(spec ?? {}),
                  exit: {
                    kind: e.target.value as (typeof BEHAVIOUR_EXIT_KINDS)[number],
                    startMs: spec?.exit?.startMs ?? 0,
                    durationMs: spec?.exit?.durationMs ?? 500,
                  },
                })
              }
              className={selectCls}
            >
              {BEHAVIOUR_EXIT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {EXIT_LABELS[k] ?? k}
                </option>
              ))}
            </select>
            {(() => {
              const ex = spec?.exit;
              if (!ex) return null;
              return (
                <>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={ex.startMs}
                    disabled={disabled}
                    onChange={(e) =>
                      onSpecChange({ ...(spec ?? {}), exit: { ...ex, startMs: Number(e.target.value) } })
                    }
                    className={inputCls}
                    aria-label="The exit start in ms"
                  />
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={ex.durationMs}
                    disabled={disabled}
                    onChange={(e) =>
                      onSpecChange({ ...(spec ?? {}), exit: { ...ex, durationMs: Number(e.target.value) } })
                    }
                    className={inputCls}
                    aria-label="The exit duration in ms"
                  />
                </>
              );
            })()}
          </div>
        </fieldset>

        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor="bh-easing">easing</label>
          <select
            id="bh-easing"
            value={spec?.easing ?? "engine"}
            disabled={disabled}
            onChange={(e) => onSpecChange({ ...(spec ?? {}), easing: e.target.value as ElementBehaviourSpec["easing"] })}
            className={selectCls}
          >
            {BEHAVIOUR_EASINGS.map((k) => (
              <option key={k} value={k}>
                {EASING_LABELS[k] ?? k}
              </option>
            ))}
          </select>
        </div>

        {relevantUnsupported.length > 0 && (
          <div className="rounded-md border border-amber-400/30 bg-amber-400/10 px-2 py-1.5" role="alert">
            <p className="text-xs font-medium text-amber-100">The compile refused these stages (nothing half-applied):</p>
            <ul className="mt-1 list-inside list-disc text-xs text-amber-100/85">
              {relevantUnsupported.map((u) => (
                <li key={`${u.key}:${u.stage}`}>{u.stage} — {u.reason}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button onClick={onCompile} disabled={disabled || compiling} className={btnSolid} title="Compile the scene's behaviour specs into the event grammar (the server's compile is the one writer)">
            {compiling ? "Compiling…" : "Re-seat & compile"}
          </button>
          <button onClick={() => onSpecChange(null)} disabled={disabled || !spec} className={btnGhost} title="Reset to the automatic drawing (the spec is removed; the fill law takes over)">
            Reset to automatic
          </button>
        </div>
      </div>
    </div>
  );
}
