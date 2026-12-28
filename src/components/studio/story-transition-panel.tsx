"use client";

import { useState } from "react";
import type { ProjectState } from "@/lib/ibismuh/api-dto";
import { TRANSITIONS, presetDurationSec, type TransitionStyle } from "@/lib/ibismuh/transitions";
import { StoryTransitionPreviewControls } from "./story-transition-preview-controls";
import { storyBoundaryClock } from "@/lib/ibismuh/story-boundary";
import { repairProject, type StoryAssetReviewDTO } from "./api-client";

type Style = TransitionStyle;
const transitionLabel=(style:Style)=>TRANSITIONS.find(item=>item.id===style)?.label??"Unsupported";

/** The existing legacy catalog is the only style authority. The API and
 * actual render/preview validation remain the admission authority. */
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
  const op = revision?.plan.timeline.ops.find((o) => o.op === "transition" && o.sceneRef === selectedRef && o.params?.contract === "story-boundary-v2");
  const [style, setStyle] = useState<Style>(authored?.style ?? "cut");
  const [durationMs, setDurationMs] = useState(authored&&authored.style!=="cut"?authored.requestedMs:500);
  const [replaceObsolete, setReplaceObsolete] = useState(false);
  const obsolete = scenes.some(scene => scene.storyBoundary && Number(scene.storyBoundary.version) !== 2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = ["queued", "leased", "running", "validating", "retry"].includes(state.project.renderState ?? "");
  const hasMeasuredClock = Boolean(state.audioReceipt && revision?.plan.audioReceipt);
  const model = (ref: string | undefined) => {
    const bound = state.assets.filter((a) => a.sceneRef === ref && (a.kind === "image" || a.kind === "video"));
    const review = reviews.find((r) => r.sceneId === ref);
    const approval = review?.selection;
    const catalogAsset = review?.match.candidates.find((candidate) => candidate.asset.id === approval?.assetId)?.asset;
    if (bound.length !== 1 || approval?.status !== "approved" || !catalogAsset?.checksum ||
      catalogAsset.checksum !== bound[0].contentHash || (catalogAsset.kind ?? "image") !== bound[0].kind) return null;
    return { bound: bound[0], catalogAsset };
  };
  const from = model(previous?.id), to = model(selected?.id);
  const overlapAvailable = Boolean(from && to && !(from.bound.kind === "video" && to.bound.kind === "video"));
  const reason = !selected || !previous ? "Select a scene after the opening scene." :
    !hasMeasuredClock ? "Measure narration before editing a boundary." :
    active ? "Wait until the current render finishes." :
    obsolete && !replaceObsolete ? "Obsolete held-frame transitions must be explicitly replaced before rendering." :
    !overlapAvailable ? "Moving transitions need approved still images or a verified still/stock pair. Two stock clips are not supported yet." : null;
  let clockError: string | null = null;
  let effectiveFrames = 0;
  if (previous && selected && revision && hasMeasuredClock && (!obsolete || replaceObsolete)) {
    try {
      const choices = scenes.map(s => {
        if (s.id === selected.id) return { ...s, storyBoundary: { version: 2 as const, style, requestedMs: style === "cut" ? 0 : durationMs, fromSceneRef: previous.id, toSceneRef: selected.id } };
        if (replaceObsolete && s.storyBoundary && Number(s.storyBoundary.version) !== 2) return { ...s, storyBoundary: undefined };
        return s;
      });
      const compiled = storyBoundaryClock(choices, revision.plan.beats, revision.plan.audioReceipt?.durationMs ?? null, revision.plan.fps);
      effectiveFrames = compiled?.clock.scenes[i].fadeFrames ?? 0;
      if (style !== "cut" && compiled) {
        for (const index of [i-1, i]) {
          const m = model(scenes[index].id);
          if (m?.bound.kind === "video") {
            const frames = compiled.clock.scenes[index].sourceFrameCount;
            const ms = Math.min(m.bound.durationMs ?? 0, m.catalogAsset.durationMs ?? 0);
            if (Math.floor(ms * revision.plan.fps / 1000) < frames) throw Error("Stock clip has insufficient genuine source footage for the moving overlap.");
          }
        }
      }
    } catch (e) { clockError = e instanceof Error ? e.message : "Invalid transition duration"; }
  }
  const canSave = Boolean(revision && previous && selected && hasMeasuredClock && !active && !clockError &&
    (!obsolete || replaceObsolete) && (style === "cut" || overlapAvailable) && onRepaired);
  const unchanged = Boolean(authored && Number(authored.version) === 2 && !obsolete) && (authored?.style ?? "cut") === style && (style === "cut" || authored?.requestedMs === durationMs);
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
        ...(obsolete && replaceObsolete ? { resetLegacyBoundaries: true } : {}),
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
        Applied: {authored && Number(authored.version) !== 2 ? "Obsolete — re-author required" : transitionLabel(authored?.style ?? "cut")}
        {authored?.style !== "cut" && typeof op?.params?.effectiveFrames === "number" ? ` · ${op.params.effectiveFrames} frames` : ""}
      </p>
      {obsolete && <label className="flex items-start gap-2 text-xs text-amber-300">
        <input type="checkbox" checked={replaceObsolete} onChange={e => setReplaceObsolete(e.target.checked)} disabled={active || busy}/>
        Explicitly remove all obsolete held-frame choices and save this new moving transition. Review the other boundaries again.
      </label>}
      <label className="grid gap-1 text-xs text-zinc-400">
        Transition style
        <select aria-label="Transition style" value={style} onChange={(e) => { const picked=e.target.value as Style;setStyle(picked);if(picked!=="cut")setDurationMs(Math.round(presetDurationSec(picked)*1000)); }} disabled={!previous || !hasMeasuredClock || active || busy} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary">
          {TRANSITIONS.map((item) => <option key={item.id} value={item.id} disabled={item.id!=="cut"&&!overlapAvailable}>{item.label}</option>)}
        </select>
      </label>
      {style !== "cut" && <label className="grid gap-1 text-xs text-zinc-400">
        Requested duration (ms)
        <input aria-label="Transition duration (ms)" type="number" min={200} max={1500} step={1} value={Number.isFinite(durationMs) ? durationMs : ""} onChange={(e) => setDurationMs(e.target.valueAsNumber)} disabled={busy || active || !overlapAvailable} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary" />
      </label>}
      {style !== "cut" && !clockError && effectiveFrames > 0 && revision && <p className="text-xs text-zinc-400">Effective: {effectiveFrames} frames ({Math.round(effectiveFrames * 1000 / revision.plan.fps)} ms)</p>}
      <p className="text-xs text-zinc-400" role="status">{reason ?? "Genuine moving legacy overlap. Narration, captions and timeline length remain unchanged."}</p>
      {clockError && <p role="alert" className="text-xs text-red-300">{clockError}</p>}
      <p className="text-xs text-zinc-500">Saving creates a new plan revision. Review current media and soundtrack approvals before rendering. The selected effect uses the existing legacy visual renderer. Complex effects need a genuine rendered preview before the program monitor can show them.</p>
      {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
      <button type="button" disabled={!canSave || busy || unchanged} onClick={() => void save()} className="justify-self-start rounded border border-primary/60 px-3 py-2 text-xs text-primary disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary">
        {busy ? "Saving transition…" : obsolete ? "Replace obsolete transitions" : "Save transition"}
      </button>
      {revision&&selected&&authored?.version===2&&authored.style!=="cut"&&
        <StoryTransitionPreviewControls key={`${revision.id}:${selected.id}`} projectId={state.project.id} revisionId={revision.id} fingerprint={revision.fingerprint} sceneRef={selected.id} style={authored.style} fps={revision.plan.fps} sourceHashes={from&&to?[from.bound.contentHash,to.bound.contentHash]:null} enabled={overlapAvailable&&!obsolete&&!active}/>}
    </section>
  );
}
