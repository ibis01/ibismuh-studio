"use client";

import { useEffect, useState } from "react";
import { storyPreviewKey, type StoryTransitionPreviewDTO } from "@/lib/ibismuh/story-transition-preview-contract";
import type { TransitionStyle } from "@/lib/ibismuh/transitions";
import { ApiClientError, cancelStoryTransitionPreview, getStoryTransitionPreview, requestStoryTransitionPreview } from "./api-client";
import { useStudioTransport } from "./studio-store";

export function StoryTransitionPreviewControls({
  projectId, revisionId, fingerprint, sceneRef, style, sourceHashes, enabled, fps,
}:{
  projectId:string;revisionId:string;fingerprint:string;sceneRef:string;style:TransitionStyle;
  sourceHashes:[string,string]|null;enabled:boolean;fps:number;
}) {
  const key=storyPreviewKey(projectId,revisionId,sceneRef);
  const setReady=useStudioTransport(s=>s.setTransitionPreview);
  const requestSeek=useStudioTransport(s=>s.requestSeek);
  const [preview,setPreview]=useState<StoryTransitionPreviewDTO|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const fromHash=sourceHashes?.[0]??null,toHash=sourceHashes?.[1]??null;
  const matches=(p:StoryTransitionPreviewDTO|null)=>p&&p.projectId===projectId&&p.sceneRef===sceneRef&&p.planRevisionId===revisionId&&p.planFingerprint===fingerprint&&p.style===style&&p.fps===fps&&p.sourceHashes[0]===fromHash&&p.sourceHashes[1]===toHash;
  // One status request on mount or explicit action; poll only while a job
  // is genuinely active, never enqueue automatically. Stop on revision,
  // identity or policy change, unmount, or throttling.
  useEffect(()=>{
    const abort=new AbortController();
    let timer:ReturnType<typeof setTimeout>|null=null;
    if(!enabled||!fromHash||!toHash){setReady(key,null);return;}
    const sync=async()=>{
      try{
        const {preview:p}=await getStoryTransitionPreview(projectId,sceneRef,abort.signal);
        if(abort.signal.aborted)return;
        const valid=p&&p.projectId===projectId&&p.planRevisionId===revisionId&&p.planFingerprint===fingerprint&&p.sceneRef===sceneRef&&p.style===style&&p.fps===fps&&p.sourceHashes[0]===fromHash&&p.sourceHashes[1]===toHash?p:null;
        setPreview(valid);setError(null);
        setReady(key,valid?.status==="ready"&&valid.artifactUrl&&Date.parse(valid.expiresAt)>Date.now()?valid:null);
        if(valid?.status==="queued"||valid?.status==="running")timer=setTimeout(()=>void sync(),2500);
        else if(valid?.status==="ready"){
          const remaining=Date.parse(valid.expiresAt)-Date.now();
          if(remaining>0)timer=setTimeout(()=>{setReady(key,null);setPreview(p=>p?{...p,status:"expired",artifactUrl:null}:null);},remaining);
        }
      }catch(e){
        if(abort.signal.aborted)return;
        setReady(key,null);setPreview(null);
        if(e instanceof ApiClientError && e.status===429){
          setError("Preview status is rate limited. Retry when needed.");
          return;
        }
        setError(e instanceof Error?e.message:"Preview status unavailable");
      }
    };
    void sync();
    return()=>{abort.abort();if(timer)clearTimeout(timer);};
  },[projectId,revisionId,fingerprint,sceneRef,style,fps,fromHash,toHash,enabled,key,refresh,setReady]);
  const current=enabled&&matches(preview)?preview:null;
  const active=current?.status==="queued"||current?.status==="running";
  const ready=current?.status==="ready"&&Boolean(current.artifactUrl)&&Date.parse(current.expiresAt)>Date.now();
  const generate=async()=>{
    if(busy||active||!enabled)return;
    setBusy(true);setError(null);setReady(key,null);
    try{
      const {preview:p}=await requestStoryTransitionPreview(projectId,sceneRef,revisionId,fingerprint);
      if(matches(p)){setPreview(p);setRefresh(n=>n+1);}
      else setError("Preview response no longer matches this revision.");
    }catch(e){setError(e instanceof Error?e.message:"Preview could not be queued");}
    finally{setBusy(false);}
  };
  const cancel=async()=>{
    if(!current||!active||busy)return;
    setBusy(true);setReady(key,null);
    try{await cancelStoryTransitionPreview(projectId,current.id);setRefresh(n=>n+1);}
    catch(e){setError(e instanceof Error?e.message:"Could not cancel preview");}
    finally{setBusy(false);}
  };
  return <div className="grid gap-2 border-t border-border pt-2" aria-label="Rendered transition preview">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={()=>void generate()} disabled={!enabled||busy||active||Boolean(ready)} className="rounded border border-primary/60 px-3 py-2 text-xs text-primary disabled:opacity-40">
        {ready?"Preview ready":active?"Rendering preview…":busy?"Requesting…":"Render transition preview"}
      </button>
      {active&&<button type="button" onClick={()=>void cancel()} disabled={busy} className="rounded border border-border px-3 py-2 text-xs">Cancel preview</button>}
      <button type="button" onClick={()=>setRefresh(n=>n+1)} disabled={busy||!enabled} className="rounded border border-border px-3 py-2 text-xs">Refresh</button>
    </div>
    <p className="text-xs text-zinc-400" role="status">
      {!enabled?"Approve the exact current source pair before rendering a preview.":current?.status==="queued"?"Queued in the private render worker.":current?.status==="running"?"Rendering the real legacy effect…":ready?"Verified visual preview of the saved transition.":current?.status==="expired"?"Preview expired. Render again if needed.":current?.status==="failed"||current?.status==="cancelled"?current.error??"Preview did not complete.":"Not yet rendered. Preview uses actual source frames, not an approximation."}
    </p>
    {ready&&current?.artifactUrl&&current.startFrame!==null&&<>
      <video key={current.id} src={current.artifactUrl} controls muted playsInline preload="metadata" aria-label="Actual visual transition preview" className="w-full rounded bg-black" onError={()=>{setReady(key,null);setError("Verified preview media is unavailable. Refresh or render again.");}}/>
      <button type="button" onClick={()=>requestSeek(current.startFrame===null?0:current.startFrame*1000/fps,sceneRef)} className="justify-self-start rounded border border-border px-3 py-2 text-xs">Review in program monitor</button>
      <p className="text-xs text-zinc-500">Visual-only preview. Program narration and captions remain on their original measured clock.</p>
    </>}
    {error&&<p className="text-xs text-red-300" role="alert">{error}</p>}
  </div>;
}
