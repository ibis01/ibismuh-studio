"use client";
import {useEffect,useRef,useState} from "react";
import {Music2,Sparkles,Loader2,AudioLines} from "lucide-react";
import {Card} from "@/components/ui/card";
import {Button} from "@/components/ui/button";
import {ORIGINAL_MUSIC_MOODS,buildOriginalMusicRecipe} from "@/lib/ibismuh/studio-original-music-contract";
import type {OriginalMusicControls,OriginalMusicRequestDTO} from "@/lib/ibismuh/studio-original-music-contract";
import {defaultOriginalMusicEnergy,ORIGINAL_MUSIC_VERSION_V2,ORIGINAL_MUSIC_VERSION_V3} from "@/lib/ibismuh/original-music-recipe";
const running=(r:OriginalMusicRequestDTO)=>r.status==="queued"||r.status==="running";
const controlClass="min-h-11 w-full rounded-lg border border-white/10 bg-background/50 px-3 text-sm";
async function request<T>(body?:unknown,signal?:AbortSignal):Promise<T>{
 const res=await fetch("/api/music/original",{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:undefined,body:body?JSON.stringify(body):undefined,credentials:"same-origin",cache:"no-store",signal});
 const d=await res.json().catch(()=>null);if(!res.ok||!d)throw Error(d?.error??"Original music request failed ("+res.status+")");return d as T;
}
export function OriginalMusicWorkshop({onApproved}:{onApproved:()=>void}){
 const [controls,setControls]=useState<OriginalMusicControls>({version:ORIGINAL_MUSIC_VERSION_V3,mood:"documentary",energy:"medium",durationSec:45,seed:20261228});
 const [requests,setRequests]=useState<OriginalMusicRequestDTO[]>([]);
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [refreshKey,setRefreshKey]=useState(0);const inFlight=useRef(false);
 const hasRunning=requests.some(running);
 useEffect(()=>{const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  async function refresh(){try{const d=await request<{requests:OriginalMusicRequestDTO[]}>(undefined,controller.signal);if(controller.signal.aborted)return;if(!Array.isArray(d.requests))throw Error("Invalid original music request list");setRequests(d.requests);setLoading(false);if(d.requests.some(running))timer=setTimeout(()=>void refresh(),2000);}catch(e){if(!controller.signal.aborted){setLoading(false);setError(e instanceof Error?e.message:"Could not load requests");}}}
  void refresh();return()=>{controller.abort();if(timer)clearTimeout(timer);};
 },[hasRunning,refreshKey]);
 async function action(body:unknown){if(inFlight.current)return;inFlight.current=true;setBusy(true);setError(null);try{const d=await request<{request:OriginalMusicRequestDTO}>(body);setRequests(prev=>[d.request,...prev.filter(r=>r.jobId!==d.request.jobId)]);if(d.request.status==="approved")onApproved();}catch(e){setError(e instanceof Error?e.message:"Original music action failed");}finally{inFlight.current=false;setBusy(false);}}
 const seedValid=Number.isSafeInteger(controls.seed)&&controls.seed>=0&&controls.seed<=0xffffffff,arrangement=seedValid?buildOriginalMusicRecipe(controls):null;
 return <Card className="glass rounded-2xl p-4 sm:p-6 min-w-0">
 <div className="flex items-start gap-3"><div className="h-9 w-9 rounded-xl bg-brand-gradient grid place-items-center shrink-0"><Sparkles className="h-4 w-4 text-white"/></div><div className="min-w-0"><h3 className="font-semibold">Original music workshop</h3><p className="text-xs text-muted-foreground">Create an instrumental bed with the built-in Studio composer. No external music, copying, provider fees, or automatic generation. A new track stays out of your active library until approved.</p></div></div>
 <fieldset className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 disabled:opacity-70" disabled={busy||hasRunning||loading}>
 <label className="grid min-w-0 gap-1 text-xs">Composer<select aria-label="Original music composer" className={controlClass} value={controls.version??"studio-original-v1"} onChange={e=>{const {mood,energy,seed,durationSec}=controls;setControls({mood,energy,seed,durationSec,...(e.target.value===ORIGINAL_MUSIC_VERSION_V3?{version:ORIGINAL_MUSIC_VERSION_V3}:e.target.value===ORIGINAL_MUSIC_VERSION_V2?{version:ORIGINAL_MUSIC_VERSION_V2}:{})});}}><option value={ORIGINAL_MUSIC_VERSION_V3}>V3 · Expressive sections</option><option value={ORIGINAL_MUSIC_VERSION_V2}>V2 · Layered arrangement</option><option value="studio-original-v1">V1 · Original loop</option></select></label>
 <label className="grid min-w-0 gap-1 text-xs">Mood<select aria-label="Original music mood" className={controlClass} value={controls.mood} onChange={e=>{const mood=e.target.value as OriginalMusicControls["mood"];setControls(c=>({...c,mood,energy:defaultOriginalMusicEnergy(mood)}));}}>{ORIGINAL_MUSIC_MOODS.map(({id,label})=><option key={id} value={id}>{label}</option>)}</select></label>
 <label className="grid gap-1 text-xs">Energy and density<select aria-label="Original music energy" className={controlClass} value={controls.energy} onChange={e=>setControls(c=>({...c,energy:e.target.value as OriginalMusicControls["energy"]}))}><option value="low">Low · sparse</option><option value="medium">Medium · balanced</option><option value="high">High · more movement</option></select></label>
 <label className="grid gap-1 text-xs">Duration<select aria-label="Original music duration" className={controlClass} value={controls.durationSec} onChange={e=>setControls(c=>({...c,durationSec:Number(e.target.value)}))}>{[15,20,30,45,60,90].map(s=><option key={s} value={s}>{s} seconds</option>)}</select></label>
 <label className="grid min-w-0 gap-1 text-xs">Variation seed<input aria-label="Original music seed" type="number" min="0" max="4294967295" step="1" value={Number.isFinite(controls.seed)?controls.seed:""} className={controlClass} onChange={e=>setControls(c=>({...c,seed:e.target.valueAsNumber}))}/></label>
 <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4"><Button className="min-h-11" disabled={!seedValid} onClick={()=>void action({action:"generate",controls})} aria-label="Generate original music"><Music2 className="mr-2 h-4 w-4"/>{hasRunning?"Generation in progress":"Generate original music"}</Button><Button variant="outline" className="min-h-11" onClick={()=>{const seed=crypto.getRandomValues(new Uint32Array(1))[0];setControls(c=>({...c,seed}));}}>New variation seed</Button></div>
 </fieldset>
 <p className="text-xs text-muted-foreground mt-2">A seed identifies a repeatable arrangement. Generation does not add sound to a video. Native Story requires separate track or scene-cue approval; narration-only remains the default.</p>
 {arrangement&&<p className="text-xs text-muted-foreground mt-1" aria-label="Original arrangement settings">Pulse {arrangement.tempoBpm} BPM · {Math.round(arrangement.density*100)}% recipe density. {arrangement.version===ORIGINAL_MUSIC_VERSION_V3?"Expressive section arrangement (V3).":arrangement.version===ORIGINAL_MUSIC_VERSION_V2?"Layered phrase arrangement (V2).":"Original loop (V1)."} Actual composer recipe, not a music-quality forecast.</p>}
 {!seedValid&&<p role="alert" className="text-xs text-red-300">Enter an integer seed from 0 to 4294967295.</p>}
 {loading&&<p role="status" className="text-xs mt-3">Loading original music requests…</p>}
 {error&&<div className="grid gap-2 mt-3"><p role="alert" className="text-sm text-amber-300">{error}</p><Button variant="outline" className="w-fit min-h-11" onClick={()=>{setError(null);setRefreshKey(k=>k+1);}}>Refresh requests</Button></div>}
 <div className="mt-4 grid min-w-0 gap-2" aria-label="Original music requests">{requests.map(r=><div key={r.jobId} className="grid min-w-0 gap-2 rounded-xl border border-white/10 bg-background/30 p-3" data-recipe-fingerprint={r.recipeFingerprint}>
 <div className="flex flex-wrap justify-between gap-2"><strong className="text-sm break-words">{ORIGINAL_MUSIC_MOODS.find(m=>m.id===r.controls.mood)?.label??r.controls.mood} · {r.controls.energy} energy · {r.controls.version===ORIGINAL_MUSIC_VERSION_V3?"V3 sections":r.controls.version===ORIGINAL_MUSIC_VERSION_V2?"V2 arrangement":"V1 loop"}</strong><span role="status" className="rounded border border-white/10 p-1 text-xs flex gap-1 items-center">{running(r)&&<Loader2 className="h-3 w-3 animate-spin"/>}{r.status==="ready"?"Ready to audition":r.status==="approved"?"Approved to library":r.status}</span></div>
 <p className="text-xs text-muted-foreground">Seed {r.controls.seed} · {r.durationSec??r.controls.durationSec}s{r.integratedLufs!=null?" · "+r.integratedLufs.toFixed(1)+" LUFS":""}{r.truePeakDbtp!=null?" · "+r.truePeakDbtp.toFixed(1)+" dBTP":""}</p>
 {r.storageFingerprint&&<p className="text-xs break-all text-muted-foreground">Verified audio SHA-256: {r.storageFingerprint}</p>}{r.error&&<p role="alert" className="text-xs text-amber-300">{r.error}</p>}
 {r.auditionUrl&&<div className="grid min-w-0 gap-1"><label className="text-xs"><AudioLines className="inline h-3 w-3 mr-1"/>Exact generated track</label><audio key={r.storageFingerprint} controls preload="none" aria-label="Audition generated original music" className="w-full min-w-0 max-w-full" src={r.auditionUrl}/></div>}
 <div className="flex gap-2 flex-wrap">{running(r)&&<Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>void action({action:"cancel",jobId:r.jobId})}>Cancel generation</Button>}{r.status==="ready"&&<Button className="min-h-11" disabled={busy} onClick={()=>void action({action:"approve",jobId:r.jobId})} aria-label="Approve original music to library">Approve to library</Button>}</div></div>)}</div>
 </Card>;
}
