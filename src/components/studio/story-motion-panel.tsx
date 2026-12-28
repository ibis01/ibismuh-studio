"use client";

import { useState } from "react";
import type { ProjectState } from "@/lib/ibismuh/api-dto";
import { MOTION_DEFAULTS, MOTION_MODES, MOTION_CURVES, MOTION_INTENSITY_MIN, MOTION_INTENSITY_MAX, MOTION_MOVE_LABELS, motionRuns, type MotionSettings, type MotionMode, type MotionCurve } from "@/lib/ibismuh/motion";
import { setStoryMotion, type StoryAssetReviewDTO } from "./api-client";
import { useStudioTransport } from "./studio-store";

/** An explicit opt-in to the existing engine, never a replacement for the
 * scene's preserved two-key camera. Only the typed server operation can
 * authorize the plan; UI eligibility is advisory and fails visibly. */
export function StoryMotionPanel({ state, selectedRef, reviews, onRepaired }: {
  state: ProjectState;
  selectedRef: string | null;
  reviews: StoryAssetReviewDTO[];
  onRepaired?: () => Promise<void>;
}) {
  const rev = state.planRevision;
  const scene = rev?.laneScenes.find(s=>s.id===selectedRef);
  const applied = scene?.storyMotion;
  const [settings,setSettings] = useState<MotionSettings>(()=>({ ...(applied?.settings ?? MOTION_DEFAULTS) }));
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const active = ["queued","leased","running","validating","retry"].includes(state.project.renderState??"");
  const bound = state.assets.filter(a=>a.sceneRef===selectedRef&&(a.kind==="image"||a.kind==="video"));
  const review=reviews.find(r=>r.sceneId===selectedRef), approval=review?.selection;
  const catalog=review?.match.candidates.find(c=>c.asset.id===approval?.assetId)?.asset;
  const hasImage=Boolean(bound.length===1&&bound[0].kind==="image"&&bound[0].width&&bound[0].height&&bound[0].contentHash&&approval?.status==="approved"&&catalog?.checksum===bound[0].contentHash&&(catalog.kind??"image")==="image");
  const hasReceipt=Boolean(state.audioReceipt&&rev?.plan.audioReceipt);
  const canSet=Boolean(scene&&rev&&hasImage&&hasReceipt&&!active&&onRepaired&&!busy);
  const canReset=Boolean(scene&&rev&&applied&&!active&&onRepaired&&!busy);
  const reason=!scene?"Select a Story scene.":active?"Wait until the current render finishes.":!hasReceipt?"Measure narration before adding Smart Motion.":!hasImage?"Approve an exact verified still image in this revision. Stock clips retain their own native motion.":"Uses the established scene-aware Smart Motion planner on this still, with source-safe framing and measured timing.";
  const unchanged=Boolean(applied&&applied.settings.mode===settings.mode&&applied.settings.intensity===settings.intensity&&applied.settings.curve===settings.curve&&applied.settings.vary===settings.vary);
  const save=async(action:"set"|"reset")=>{
    if(!scene||!rev||(action==="set"?(!canSet||unchanged):!canReset))return;
    setBusy(true);setError(null);
    try {
      const identity={sceneRef:scene.id,expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint};
      await setStoryMotion(state.project.id, action==="set"?{...identity,action,settings}:{...identity,action});
      useStudioTransport.getState().clearProjectTransitionPreviews(state.project.id);
      await onRepaired?.();
    } catch (e) { setError(e instanceof Error?e.message:"Could not save this motion plan."); }
    finally { setBusy(false); }
  };
  let runs:ReturnType<typeof motionRuns>=[];
  if(applied) {
    try { runs=motionRuns(applied.plan,applied.sourceFrameCount); } catch { /* invalid binding must not masquerade as another camera */ }
  }
  return <section aria-label="Scene Smart Motion" className="grid gap-2 rounded border border-border bg-background/50 p-3">
    <div className="flex flex-wrap items-baseline justify-between gap-1">
      <h3 className="text-xs font-medium uppercase tracking-wide text-zinc-300">Smart Motion</h3>
      <span className="text-xs text-zinc-400">{applied?"Legacy motion engine":"Existing two-key camera"}</span>
    </div>
    {applied&&<div className="grid gap-1 rounded border border-border/60 p-2 text-xs text-zinc-300" role="region" aria-label="Applied motion plan">
      <p>{applied.plan.staticImage?"Static hold":applied.plan.move} · {runs.length} {runs.length===1?"camera run":"camera runs"}</p>
      <ol className="grid gap-1">
        {runs.map((r,i)=><li key={`${i}:${r.end}`} className="flex flex-wrap justify-between gap-1"><span>{i+1}. {MOTION_MOVE_LABELS[r.shot.kind]}</span><span className="text-zinc-500 tf-num">{((i? runs[i-1].end:0)/applied.fps).toFixed(2)}–{(r.end/applied.fps).toFixed(2)}s</span></li>)}
      </ol>
      <p className="text-zinc-500">{applied.sourceFrameCount} source frames, including any moving transition post-roll.</p>
    </div>}
    <label className="grid gap-1 text-xs text-zinc-400">Motion mode
      <select aria-label="Smart Motion mode" value={settings.mode} onChange={e=>setSettings(s=>({...s,mode:e.target.value as MotionMode}))} disabled={!canSet} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary">
        {MOTION_MODES.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
    </label>
    {settings.mode!=="off"&&<>
      <label className="grid gap-1 text-xs text-zinc-400">Intensity ({settings.intensity}%)
        <input aria-label="Smart Motion intensity" type="range" min={MOTION_INTENSITY_MIN} max={MOTION_INTENSITY_MAX} step={1} value={settings.intensity} onChange={e=>setSettings(s=>({...s,intensity:e.target.valueAsNumber}))} disabled={!canSet} className="w-full min-w-0 accent-primary" />
      </label>
      <label className="grid gap-1 text-xs text-zinc-400">Timing curve
        <select aria-label="Smart Motion curve" value={settings.curve} onChange={e=>setSettings(s=>({...s,curve:e.target.value as MotionCurve}))} disabled={!canSet} className="w-full min-w-0 rounded border border-input bg-card px-2 py-2 text-sm text-zinc-200 focus-visible:ring-2 focus-visible:ring-primary">
          {MOTION_CURVES.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-2 text-xs text-zinc-400"><input aria-label="Vary Smart Motion direction" type="checkbox" checked={settings.vary} onChange={e=>setSettings(s=>({...s,vary:e.target.checked}))} disabled={!canSet}/> Vary movement direction</label>
    </>}
    <p className="text-xs text-zinc-400" role="status">{reason}</p>
    <p className="text-xs text-zinc-500">Saving creates a new revision, preserving your existing camera for restoration. Review media and any soundtrack approvals before rendering; transition choices, narration and captions stay on their measured clocks.</p>
    {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={!canSet||unchanged} onClick={()=>void save("set")} className="rounded border border-primary/60 px-3 py-2 text-xs text-primary disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary">{busy?"Saving motion…":applied?"Update Smart Motion":"Apply Smart Motion"}</button>
      {applied&&<button type="button" disabled={!canReset} onClick={()=>void save("reset")} className="rounded border border-input px-3 py-2 text-xs text-zinc-300 disabled:opacity-40 focus-visible:ring-2 focus-visible:ring-primary">Restore previous camera</button>}
    </div>
  </section>;
}
