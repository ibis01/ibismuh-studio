"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { StudioStorySoundControls, StudioStorySoundState } from "@/lib/ibismuh/studio-sound-contract";
import { approveStudioStorySound, auditionStudioStorySound } from "./api-client";

export const studioSoundQueryKey = (id:string) => ["studio-story-sound",id] as const;
export const studioSoundSaveKey = (id:string) => ["studio-story-sound-save",id] as const;
const inputClass = "min-h-11 w-full rounded border border-input bg-background px-2 text-zinc-200";
type Cue = NonNullable<StudioStorySoundControls["cues"]>[number];

function SoundAudition({id,soundFingerprint,musicFingerprint,windows}:{id:string;soundFingerprint:string;musicFingerprint:string|null;windows:{sceneRef:string;startSample:number}[]}) {
  const [start,setStart] = useState(windows[0]?.startSample ?? 0);
  const [url,setUrl] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const controller = useRef<AbortController|null>(null), objectUrl = useRef<string|null>(null);
  function clear() {
    controller.current?.abort();
    controller.current=null;
    if(objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current=null;
  }
  useEffect(() => () => {
    controller.current?.abort();
    if(objectUrl.current) URL.revokeObjectURL(objectUrl.current);
  },[]);
  async function audition() {
    clear(); setUrl(null); setError(null); setBusy(true);
    const request = new AbortController(); controller.current=request;
    try {
      const bytes=await auditionStudioStorySound(id,soundFingerprint,musicFingerprint,start,request.signal);
      if(request.signal.aborted||controller.current!==request)return;
      objectUrl.current=URL.createObjectURL(bytes);setUrl(objectUrl.current);
    } catch(e) { if(!request.signal.aborted) setError(e instanceof Error?e.message:"Could not prepare audio audition"); }
    finally { if(controller.current===request){controller.current=null;setBusy(false);} }
  }
  return <div className="grid min-w-0 gap-2 rounded border border-border p-3">
    <label className="grid gap-1 text-xs">Listen at approved scene<select aria-label="Ambience audition scene" className={inputClass} disabled={busy} value={start} onChange={e=>{clear();setUrl(null);setStart(Number(e.target.value));}}>
      {windows.map((win,i)=><option key={win.sceneRef} value={win.startSample}>Selected scene {i+1} · {(win.startSample/48000).toFixed(2)}s</option>)}
    </select></label>
    <Button variant="outline" className="h-11 w-fit gap-2" disabled={busy} onClick={()=>void audition()} aria-label="Audition approved scene ambience">{busy?<Loader2 className="h-4 w-4 animate-spin"/>:<Volume2 className="h-4 w-4"/>}{busy?"Preparing mix…":"Audition approved sound mix"}</Button>
    <p className="text-xs text-zinc-400">A real window of the full normalized narration, selected ambience, and any approved music. Use Play to listen.</p>
    {error&&<p role="alert" className="text-xs text-red-300">{error}</p>}
    {url&&<audio controls preload="metadata" className="w-full min-w-0 max-w-full" src={url} aria-label="Approved scene ambience and narration audition"/>}
  </div>;
}

export function StudioStorySoundPanel({id,state,loading,error,disabled,reload,planRevisionId,planFingerprint,musicFingerprint,musicReady}:{id:string;state?:StudioStorySoundState;loading:boolean;error:boolean;disabled:boolean;reload:()=>void;planRevisionId:string|null;planFingerprint:string|null;musicFingerprint:string|null;musicReady:boolean}) {
  const queryClient=useQueryClient();
  const [draft,setDraft]=useState<Cue[]|null>(null);
  const saved=state?.selection.cues??[];
  const value=draft??saved;
  const dirty=JSON.stringify(value)!==JSON.stringify(saved);
  const savingRef=useRef(false);
  const save=useMutation({
    mutationKey:studioSoundSaveKey(id),
    mutationFn:(controls:StudioStorySoundControls)=>approveStudioStorySound(id,controls),
    onSuccess:next=>{queryClient.setQueryData(studioSoundQueryKey(id),next);setDraft(null);toast.success(next.selection.mode==="off"?"Scene ambience turned off":"Scene ambience approved");void queryClient.invalidateQueries({queryKey:["project",id]});},
    onError:e=>{toast.error(e instanceof Error?e.message:"Sound approval failed");void queryClient.invalidateQueries({queryKey:studioSoundQueryKey(id)});},
    onSettled:()=>{savingRef.current=false;},
  });
  const locked=disabled||save.isPending;
  const canChoose=Boolean(state?.narrationReady&&state.policyAllowsSound&&planRevisionId&&planFingerprint);
  function change(sceneRef:string,kind:Cue["kind"]|"off") {
    if(kind==="off"){setDraft(value.filter(c=>c.sceneRef!==sceneRef));return;}
    const previous=value.find(c=>c.sceneRef===sceneRef);
    setDraft([...value.filter(c=>c.sceneRef!==sceneRef),{sceneRef,kind,gain:previous?.gain??state?.catalog.find(c=>c.id===kind)?.defaultGain??0.1}].sort((a,b)=>(state?.regions.findIndex(r=>r.sceneRef===a.sceneRef)??0)-(state?.regions.findIndex(r=>r.sceneRef===b.sceneRef)??0)));
  }
  function approve() {
    if(savingRef.current||locked||(value.length>0&&(!planRevisionId||!planFingerprint)))return;
    savingRef.current=true;
    save.mutate({mode:value.length?"scenes":"off",expectedPlanRevisionId:planRevisionId??undefined,expectedPlanFingerprint:planFingerprint??undefined,cues:value});
  }
  const valid=value.every(c=>state?.regions.some(r=>r.sceneRef===c.sceneRef&&r.approved));
  return <Card className="studio-panel min-w-0 max-w-full border-border gap-3 py-4">
    <CardHeader className="px-4 pb-0 sm:px-5"><CardTitle className="flex items-center gap-2 text-sm text-zinc-200"><Volume2 className="h-4 w-4 text-primary"/>Scene ambience — optional</CardTitle></CardHeader>
    <CardContent className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 px-4 text-sm text-zinc-200 sm:px-5">
      <p className="text-xs text-zinc-400">Off by default. Choose original non-musical wind or rain only for approved scenes. No external audio provider; your narration remains the lead.</p>
      {loading&&<p role="status" className="text-xs">Loading saved scene sound approval…</p>}
      {error&&<div><p role="alert" className="text-xs text-amber-300">Scene sound settings could not be verified.</p><Button variant="outline" onClick={reload}>Reload sound settings</Button></div>}
      {state&&!error&&<>
        <p className="rounded border border-border bg-background/40 p-2 text-xs" aria-live="polite">Saved: {state.selection.mode==="off"?"Off — no scene ambience":state.stale?"Stale — approve again or turn off":`Approved — ${saved.length} scene ambience cue(s)`}</p>
        {state.stale&&<p role="alert" className="text-xs text-amber-300">The saved sound approval is stale. Review and approve again, or turn off before rendering.</p>}
        {!state.policyAllowsSound&&<p role="status" className="text-xs text-amber-300">Scene ambience is disabled by this content policy.</p>}
        {state.policyAllowsSound&&!state.narrationReady&&<p role="status" className="text-xs">Generate measured narration and approve scene media first.</p>}
        <fieldset disabled={locked} className="m-0 grid min-w-0 gap-2 border-0 p-0 disabled:opacity-65">
          {canChoose&&state.regions.map((r,i)=>{
            const cue=value.find(c=>c.sceneRef===r.sceneRef);
            return <div key={r.sceneRef} className="grid min-w-0 gap-2 rounded border border-border p-2">
              <p className="text-xs font-medium break-words">Scene {i+1} · {(r.startSample/48000).toFixed(2)}–{(r.endSample/48000).toFixed(2)}s {r.label??""}</p>
              <label className="grid gap-1 text-xs">Ambience<select aria-label={`Scene ${i+1} ambience`} className={inputClass} disabled={!r.approved} value={cue?.kind??"off"} onChange={e=>change(r.sceneRef,e.target.value as Cue["kind"]|"off")}><option value="off">Off</option>{state.catalog.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
              {!r.approved&&<p className="text-xs text-zinc-400">Approve this scene&apos;s visual asset first.</p>}
              {cue&&r.approved&&<label className="grid gap-1 text-xs">Ambience gain · {Math.round(cue.gain*100)}%<input aria-label={`Scene ${i+1} ambience gain`} type="range" min=".01" max=".12" step=".01" className="min-h-11 w-full accent-primary" value={cue.gain} onChange={e=>setDraft(value.map(c=>c.sceneRef===r.sceneRef?{...c,gain:Number(e.target.value)}:c))}/></label>}
            </div>;
          })}
          {!valid&&value.length>0&&<p role="alert" className="text-xs text-amber-300">One or more selected scenes are no longer approved. Clear the selection or approve current visual assets.</p>}
          {dirty&&<p className="text-xs text-amber-300">Unsaved changes do not affect the render.</p>}
          <div className="flex flex-wrap gap-2">
            <Button className="h-11" aria-label="Save scene ambience approval" disabled={locked||(!dirty&&!state.stale)||(!canChoose&&value.length>0)||!valid||(value.length>0&&(!planRevisionId||!planFingerprint))} onClick={approve}>{save.isPending?"Saving…":value.length?"Approve scene ambience":"Save ambience off"}</Button>
            {value.length>0&&<Button variant="outline" className="h-11" onClick={()=>setDraft([])}>Turn all ambience off</Button>}
            {dirty&&<Button variant="outline" className="h-11" onClick={()=>setDraft(null)}>Discard changes</Button>}
          </div>
        </fieldset>
        {state.selection.fingerprint&&!state.stale&&!dirty&&!locked&&musicReady&&<SoundAudition key={`${state.selection.fingerprint}:${musicFingerprint??"off"}`} id={id} soundFingerprint={state.selection.fingerprint} musicFingerprint={musicFingerprint} windows={state.regions.filter(r=>saved.some(c=>c.sceneRef===r.sceneRef))}/>}
      </>}
    </CardContent>
  </Card>;
}
