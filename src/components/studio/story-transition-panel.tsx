"use client";

import { useState } from "react";
import type { ProjectState } from "@/lib/ibismuh/api-dto";
import { TRANSITIONS } from "@/lib/ibismuh/transitions";
import { storyBoundaryClock } from "@/lib/ibismuh/story-boundary";
import { repairProject, type StoryAssetReviewDTO } from "./api-client";

type Style = "cut" | "fade";
const supported = TRANSITIONS.filter((item) => item.id === "cut" || item.id === "fade");

/** Only the two native Story operators proven by TR01 are selectable. The
 * legacy suggestions (transitionIn) were never exported; do not present them
 * as actual applied effects. The API is the final admission authority. */
export function StoryTransitionPanel({ state, selectedRef, reviews, onRepaired }: {
  state: ProjectState;
  selectedRef: string | null;
  reviews: StoryAssetReviewDTO[];
  onRepaired?: () => Promise<void>;
}) {
  const revision = state.planRevision;
  const scenes = revision?.laneScenes ?? [];
  const i = scenes.findIndex((s) => s.id === selectedRef);
  const selected = scenes[i];
  const previous = scenes[i - 1];
  const authored = selected?.storyBoundary;
  const op = revision?.plan.timeline.ops.find((o) => o.op === "transition" && o.sceneRef === selectedRef && o.params?.contract === "story-boundary-v1");
  const [style, setStyle] = useState<Style>(authored?.style === "fade" ? "fade" : "cut");
  const [durationMs, setDurationMs] = useState(authored?.style === "fade" ? authored.requestedMs : 500);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = ["queued", "leased", "running", "validating", "retry"].includes(state.project.renderState ?? "");
  const hasMeasuredClock = Boolean(state.audioReceipt && revision?.plan.audioReceipt);
  const model = (ref: string | undefined) => {
    const bound = state.assets.filter((a) => a.sceneRef === ref && (a.kind === "image" || a.kind === "video"));
    const review = reviews.find((r) => r.sceneId === ref);
    const approval = review?.selection;
    const catalogAsset = review?.match.candidates.find((candidate) => candidate.asset.id === approval?.assetId)?.asset;
    return bound.length === 1 && bound[0].kind === "image" && approval?.status === "approved" &&
      Boolean(catalogAsset?.checksum && catalogAsset.checksum === bound[0].contentHash);
  };
  const fadeAvailable = Boolean(previous && selected && model(previous.id) && model(selected.id));
  const reason = !selected || !previous ? "Select a scene after the opening scene." : !hasMeasuredClock ? "Measure narration before editing a boundary." : active ? "Wait until the current render finishes." : !fadeAvailable ? "Crossfade needs two approved, resolved still images. Motion clips keep Hard Cut." : null;
  let clockError: string | null = null;
  let effectiveFrames = 0;
  if (previous && selected && revision && hasMeasuredClock) {
    try {
      const choices = scenes.map(s => s.id === selected.id ? { ...s, storyBoundary: { version: 1 as const, style, requestedMs: style === "cut" ? 0 : durationMs, fromSceneRef: previous.id, toSceneRef: selected.id } } : s);
      const compiled = storyBoundaryClock(choices, revision.plan.beats, revision.plan.audioReceipt?.durationMs ?? null, revision.plan.fps);
      effectiveFrames = compiled?.clock.scenes[i].fadeFrames ?? 0;
    } catch (e) { clockError = e instanceof Error ? e.message : "Invalid transition duration"; }
  }
  const canSave = Boolean(revision && previous && selected && hasMeasuredClock && !active && !clockError && (style === "cut" || fadeAvailable) && onRepaired);
  const unchanged = Boolean(authored) && (authored?.style ?? "cut") === style && (style === "cut" || authored?.requestedMs === durationMs);
  const save = async () => {
    if (!canSave || !revision || !selected || busy || unchanged) return;
    setBusy(true); setError(null);
    try {
      await repairProject(state.project.id, {
        op: "scene-transition",
        sceneRef: selected.id,
        expectedPlanRevisionId: revision.id,
        expectedPlanFingerprint: revision.fingerprint,
        transition: { style, durationMs: style === "cut" ? 0 : durationMs },
      });
      await onRepaired?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Transition could not be saved.");
    } finally { setBusy(false); }
  };
  return (
    <section aria-label="Scene transition" className="grid gap-2 rounded border border-border bg-background/50 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-300">Incoming transition</h3>
        <span className="text-xs text-zinc-400">{previous && selected ? `${previous.id} → ${selected.id}` : "Opening scene"}</span>
      </div>
      <p className="text-xs text-zinc-400">
        Applied: {authored?.style === "fade" ? "Crossfade" : "Hard Cut"}
        {authored?.style === "fade" && typeof op?.params?.effectiveFrames === "number" ? ` · ${op.params.effectiveFrames} frames` : ""}
      </p>
      <label className="grid gap-1 text-xs text-zinc-400">
        Transition style
        <select aria-label="Transition style" value={style} onChange={(e) => setStyle(e.target.value as Style)} disabled={!previous || !hasMeasuredClock || active || busy} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary">
          {supported.map((item) => <option key={item.id} value={item.id} disabled={item.id === "fade" && !fadeAvailable}>{item.label}</option>)}
        </select>
      </label>
      {style === "fade" && <label className="grid gap-1 text-xs text-zinc-400">
        Requested duration (ms)
        <input aria-label="Transition duration (ms)" type="number" min={200} max={1500} step={50} value={Number.isFinite(durationMs) ? durationMs : ""} onChange={(e) => setDurationMs(e.target.valueAsNumber)} disabled={busy || active || !fadeAvailable} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary" />
      </label>}
      {style === "fade" && !clockError && effectiveFrames > 0 && revision && <p className="text-xs text-zinc-400">Effective: {effectiveFrames} frames ({Math.round(effectiveFrames * 1000 / revision.plan.fps)} ms)</p>}
      <p className="text-xs text-zinc-400" role="status">{reason ?? "Visual-only blend. Narration, captions and timeline length remain unchanged."}</p>
      {clockError && <p role="alert" className="text-xs text-red-300">{clockError}</p>}
      <p className="text-xs text-zinc-500">Saving creates a new plan revision. Review current media and soundtrack approvals before rendering. Other transition styles are not available in Story yet.</p>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <button type="button" disabled={!canSave || busy || unchanged} onClick={() => void save()} className="justify-self-start rounded border border-primary/60 px-3 py-2 text-xs text-primary disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary">
        {busy ? "Saving transition…" : "Save transition"}
      </button>
    </section>
  );
}
