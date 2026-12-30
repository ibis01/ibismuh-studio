"use client";

import {useDraftField,usePersonalCreationDraft} from "./personal-creation-draft-provider";
import type {PersonalSlideDirector} from "@/lib/ibismuh/personal-creation-draft-contract";
import { useEffect, useRef, useState } from "react";
import { Clapperboard, ChevronDown, RefreshCw, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { AuthoredSlideAssetDTO, AuthoredSlideAspect } from "@/lib/ibismuh/authored-slides-contract";
import { AuthoredSlidesModelDirection } from "./authored-slides-model-direction";
import type { ModelDirectionDraft } from "@/lib/ibismuh/authored-slide-model-contract";
import type { AuthoredSlideDirectionDraft } from "@/lib/ibismuh/authored-slide-direction-contract";
import type { AuthoredAlternateReview } from "@/lib/ibismuh/authored-slide-alternate-review";
import type { AuthoredSlideVisualAdvice } from "@/lib/ibismuh/authored-slide-visual-advice-contract";

const treatmentLabels={statement:"Text / statement", "ordered-steps":"Keep the ordered steps", "review-photo":"Review a possible photo"};
const treatmentReasons:Record<AuthoredSlideVisualAdvice["rows"][number]["reason"],string>={
  "existing-literal-steps":"The supplied narration explicitly contains these ordered steps. Preserve their sequence.",
  "sensitive-text":"Sensitive content: retain text rather than suggesting imagery.",
  "no-candidate":"No current admitted matching metadata. Keep this text design or review a photo manually.",
  "lexical-negation":"The source contains a negation word; a literal photo match could be misleading. Review context.",
  "weak-overlap":"No single candidate shares two distinct meaningful literal terms. Keep the text design.",
  "two-or-more-meaningful-terms":"One candidate shares at least two distinct meaningful metadata terms. Inspect the actual photo and its context before choosing."
};

const field="w-full min-w-0 rounded-lg border border-border bg-background/70 px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";
const normalize=(value:string)=>value.trim().replace(/\s+/g," ");
const purposeOptions=["Explain a concept","Educate an audience","Demonstrate a product","Tell a factual story","Other"];
type Choices=Record<string,AuthoredSlideAssetDTO>;
type PendingAlternate={key:string;sceneRef:string;draft:AuthoredSlideDirectionDraft;review:AuthoredAlternateReview};
class EditorialRequestError extends Error {constructor(message:string,public readonly status:number){super(message);}}
async function requestEditorial(body:unknown):Promise<AuthoredAlternateReview>{
  const response=await fetch("/api/videos/authored-slides/direction/editorial-review",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new EditorialRequestError(typeof data.error==="string"?data.error:"Editorial review unavailable",response.status);return data.review;
}
function compareRequest(draft:AuthoredSlideDirectionDraft,alternate:AuthoredSlideDirectionDraft,sceneRef:string){return {action:"compare",draft,expectedFingerprint:draft.draftFingerprint,alternate,expectedAlternateFingerprint:alternate.draftFingerprint,sceneRef};}
function validComparison(review:AuthoredAlternateReview,base:AuthoredSlideDirectionDraft,alternate:AuthoredSlideDirectionDraft,sceneRef:string){return review?.version===1&&review.draftFingerprint===base.draftFingerprint&&review.alternate?.fingerprint===alternate.draftFingerprint&&review.alternate.sceneRef===sceneRef;}

async function requestDirection(body:unknown):Promise<AuthoredSlideDirectionDraft>{
  const response=await fetch("/api/videos/authored-slides/direction",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new EditorialRequestError(typeof data.error==="string"?data.error:`Direction unavailable (${response.status})`,response.status);return data.draft;
}

/** A proposal only. Existing create/revision and media approvals remain the authority. */
export function AuthoredSlidesDirection({initialOpen,topic,aspect,narrated,disabled,initialScript,revision,onApply}:{initialOpen:boolean;revision:{videoId:string;expectedFingerprint:string}|null;topic:string;aspect:AuthoredSlideAspect;narrated:boolean;disabled?:boolean;initialScript:string;onApply:(draft:AuthoredSlideDirectionDraft|ModelDirectionDraft,assets:Choices)=>void}){
  const ctx=usePersonalCreationDraft(),personal=revision?null:ctx,restored=personal?.hasDraft?personal.draft.director:null;
  const persist=<K extends keyof PersonalSlideDirector>(key:K,value:PersonalSlideDirector[K])=>personal?.change(old=>({...old,director:{...old.director,[key]:value}}));
  const [open,setOpen]=useDraftField(initialOpen||restored?.open===true,v=>persist("open",v)),[audience,setAudience]=useDraftField(restored?.audience??"",v=>persist("audience",v)),[purposePreset,setPurposePreset]=useDraftField(restored?.purposePreset??purposeOptions[0],v=>persist("purposePreset",v)),[customPurpose,setCustomPurpose]=useDraftField(restored?.customPurpose??"",v=>persist("customPurpose",v)),[script,setScript]=useDraftField(restored?.script??initialScript,v=>persist("script",v)),[policy,setPolicy]=useDraftField<"standard"|"sensitive">(restored?.policy??"standard",v=>persist("policy",v));
  const purpose=purposePreset==="Other"?(normalize(customPurpose)||"Other"):purposePreset;
  const [modelActive,setModelActive]=useState(false);
  const [draft,setDraft]=useDraftField<AuthoredSlideDirectionDraft|null>(restored?.ruleDraft??null,v=>persist("ruleDraft",v)),[choices,setChoices]=useState<Choices>({}),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState<string|null>(null),[applied,setApplied]=useState(false);
  const [lockedScenes,setLockedScenes]=useDraftField<string[]>(restored?.lockedScenes??[],v=>persist("lockedScenes",v));
  const [editorial,setEditorial]=useState<AuthoredAlternateReview|null>(null),[pending,setPending]=useState<PendingAlternate|null>(null);
  const contextKey=JSON.stringify([normalize(topic),aspect,normalize(audience),purpose,policy,normalize(script),revision?.videoId,revision?.expectedFingerprint,disabled,narrated,modelActive,draft?.draftFingerprint]);
  const [pendingContext,setPendingContext]=useState(contextKey);
  if(pendingContext!==contextKey){setPendingContext(contextKey);setPending(null);}
  const epoch=useRef({value:0});
  useEffect(()=>{const version=epoch.current;version.value++;return()=>{version.value++;};},[contextKey,modelActive]);
  const [advice,setAdvice]=useState<AuthoredSlideVisualAdvice|null>(null),[previewRows,setPreviewRows]=useState<string[]>([]);
  const [adviceExpired,setAdviceExpired]=useState(false),[catalogStale,setCatalogStale]=useState(false);
  useEffect(()=>{if(!advice)return;const timer=setTimeout(()=>{setAdvice(null);setAdviceExpired(true);},advice.validForMs);return()=>clearTimeout(timer);},[advice]);
  const stale=!!draft&&(catalogStale||!!personal?.warning&&personal.draft.director.ruleDraft?.draftFingerprint!==draft.draftFingerprint||draft.topic!==normalize(topic)||draft.aspect!==aspect||draft.audience!==normalize(audience)||draft.purpose!==purpose||draft.contentPolicy!==policy||draft.script!==normalize(script));
  const currentPending=!stale&&pending?.key===contextKey&&!disabled&&!modelActive?pending:null;
  const currentEditorial=!stale&&draft&&editorial?.draftFingerprint===draft.draftFingerprint?editorial:null;
  const currentAdvice=!stale&&draft&&advice?.draftFingerprint===draft.draftFingerprint?advice:null;
  function clearAdvice(){setAdvice(null);setAdviceExpired(false);setPreviewRows([]);}
  async function reviewAdvice(){
    if(!draft||stale||busy||modelActive)return;
    setBusy("advice");setAdvice(null);setAdviceExpired(false);setError(null);
    try{
      const response=await fetch("/api/videos/authored-slides/direction/advice",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({draft,expectedFingerprint:draft.draftFingerprint})});
      const body=await response.json().catch(()=>({}));
      if(!response.ok){if(response.status===409){setCatalogStale(true);setPreviewRows([]);}throw new Error(typeof body.error==="string"?body.error:"Visual advice unavailable");}
      const next=body.advice as AuthoredSlideVisualAdvice;
      if(!next||next.version!==1||next.method!=="metadata-only"||next.draftFingerprint!==draft.draftFingerprint||next.validForMs!==60000||next.rows.length!==draft.rows.length||next.rows.some((r,i)=>r.sceneRef!==draft.rows[i].sceneRef))throw new Error("Visual advice does not match this draft");
      setAdvice(next);
    }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(null);}
  }
  async function direct(){
    setBusy("draft");setError(null);setApplied(false);clearAdvice();setPending(null);setEditorial(null);setLockedScenes([]);try{const next=await requestDirection({action:"direct",topic:topic.trim(),aspect,audience:audience.trim(),purpose,contentPolicy:policy,script});setDraft(next);setCatalogStale(false);setChoices({});}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(null);}
  }
  function reviewFailure(e:unknown){if(e instanceof EditorialRequestError&&e.status===409){setCatalogStale(true);setPreviewRows([]);setPending(null);}setError(e instanceof Error?e.message:String(e));}
  async function inspectEditorial(){
    if(!draft||stale||busy||modelActive||currentPending||disabled)return;const requestEpoch=epoch.current.value;
    setBusy("editorial");setError(null);try{const next=await requestEditorial({action:"inspect",draft,expectedFingerprint:draft.draftFingerprint});if(epoch.current.value!==requestEpoch)return;if(next?.version!==1||next.draftFingerprint!==draft.draftFingerprint||next.observations.status!=="evaluated")throw new Error("Editorial review does not match this draft");setEditorial(next);}catch(e){if(epoch.current.value===requestEpoch)reviewFailure(e);}finally{setBusy(null);}
  }
  async function regenerate(sceneRef:string){
    if(!draft||stale||busy||modelActive||currentPending||disabled||lockedScenes.includes(sceneRef))return;const requestEpoch=epoch.current.value,key=contextKey;
    setBusy(sceneRef);setError(null);setPending(null);
    try{const next=await requestDirection({action:"regenerate",draft,sceneRef,expectedFingerprint:draft.draftFingerprint});if(epoch.current.value!==requestEpoch)return;
      const review=await requestEditorial(compareRequest(draft,next,sceneRef));if(epoch.current.value!==requestEpoch)return;
      if(!validComparison(review,draft,next,sceneRef))throw new Error("Alternate does not match this draft");setPending({key,sceneRef,draft:next,review});
    }catch(e){if(epoch.current.value===requestEpoch)reviewFailure(e);}finally{setBusy(null);}
  }
  async function confirmAlternate(){
    if(!draft||!currentPending||busy||stale||modelActive||disabled||lockedScenes.includes(currentPending.sceneRef))return;const requestEpoch=epoch.current.value,selected=currentPending;
    setBusy("use-alternate");setError(null);
    try{const fresh=await requestEditorial(compareRequest(draft,selected.draft,selected.sceneRef));if(epoch.current.value!==requestEpoch)return;
      if(!fresh.alternate||!validComparison(fresh,draft,selected.draft,selected.sceneRef))throw new Error("Alternate is no longer current");
      setChoices(current=>{const copy={...current},choice=copy[selected.sceneRef];if(choice&&!fresh.alternate?.retainedAssetIds.includes(choice.assetId))delete copy[selected.sceneRef];return copy;});
      setDraft(selected.draft);setEditorial({version:1,draftFingerprint:selected.draft.draftFingerprint,observations:fresh.alternate.observations});setPending(null);clearAdvice();
    }catch(e){if(epoch.current.value===requestEpoch)reviewFailure(e);}finally{setBusy(null);}
  }
  function reject(){setPending(null);setEditorial(null);setLockedScenes([]);clearAdvice();setCatalogStale(false);setDraft(null);setChoices({});setError(null);setApplied(false);}
  return <section aria-label="Slides Creative Director" className="min-w-0 overflow-hidden rounded-xl border border-primary/35 bg-primary/5">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 p-4"><div className="flex min-w-0 flex-1 gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary"><Clapperboard className="h-5 w-5" aria-hidden/></span><div className="min-w-0"><h3 className="font-semibold">Creative Director</h3><span className="text-xs font-semibold uppercase tracking-wide text-primary">Rule-based · no AI provider</span><p className="mt-1 text-xs text-muted-foreground">Turn your fact-checked script into a reviewable scene plan. Nothing is created, rendered, or approved until you choose.</p></div></div><Button type="button" variant="outline" size="sm" aria-label="Direct my video" aria-expanded={open} disabled={disabled||modelActive||!!busy} onClick={()=>setOpen(v=>!v)}>{open?"Hide director":"Direct my video"}<ChevronDown className={open?"rotate-180 h-4 w-4":"h-4 w-4"} aria-hidden/></Button></div>
    {applied&&<p role="status" className="px-4 pb-3 text-sm text-primary">Direction applied to editable slide fields below. No new project, job or approval has been created.</p>}
    {open&&<div className="space-y-4 border-t border-primary/20 p-3 sm:p-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2"><label className="grid min-w-0 gap-1 text-xs">Intended audience<input className={field} aria-label="Director audience" maxLength={120} disabled={disabled||modelActive||!!busy||!!currentPending} value={audience} onChange={e=>setAudience(e.target.value)} placeholder="e.g. beginner students"/></label><label className="grid min-w-0 gap-1 text-xs">Purpose<select className={field} aria-label="Director purpose" disabled={disabled||modelActive||!!busy||!!currentPending} value={purposePreset} onChange={e=>setPurposePreset(e.target.value)}>{purposeOptions.map(option=><option key={option}>{option}</option>)}</select></label></div>
      {purposePreset==="Other"&&<label className="grid min-w-0 gap-1 text-xs">Custom purpose<input className={field} aria-label="Director custom purpose" maxLength={120} value={customPurpose} disabled={disabled||modelActive||!!busy||!!currentPending} onChange={e=>setCustomPurpose(e.target.value)} placeholder="Optional: describe your intended outcome"/></label>}
      <label className="grid min-w-0 gap-1 text-xs">Source script (80–220 words; your supplied facts)<textarea aria-label="Director source script" className={field} rows={6} maxLength={3000} disabled={disabled||modelActive||!!busy||!!currentPending} value={script} onChange={e=>setScript(e.target.value)} placeholder="Paste your complete factual narration, in the order you want it spoken. A topic alone is not enough."/><span className="text-muted-foreground">The director preserves source words in order, preferring sentence boundaries. It does not research, fact-check, or invent information. Draft timings are estimates, not measured speech.</span></label>
      <label className="grid min-w-0 gap-1 text-xs">Content handling<select className={field} aria-label="Director content policy" value={policy} disabled={disabled||modelActive||!!busy} onChange={e=>setPolicy(e.target.value==="sensitive"?"sensitive":"standard")}><option value="standard">Standard · suggest eligible library visuals</option><option value="sensitive">Sensitive · text-only direction</option></select></label>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{topic.trim()?`${aspect} · 8–10 scenes · estimated 60–90 seconds`:"Enter a deck title above first."}</p><Button type="button" aria-label="Draft storyboard direction" disabled={disabled||modelActive||!!busy||!topic.trim()||!audience.trim()||!script.trim()} onClick={()=>void direct()}>{busy==="draft"?"Planning…":"Draft storyboard"}</Button></div>
      {error&&<p role="alert" className="break-words rounded-lg border border-red-500/25 p-3 text-sm text-red-300">{error}</p>}
      {draft&&<div className="space-y-3" aria-label="Director storyboard review"><div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-semibold">Review the proposed story arc</h4><p className="text-xs text-muted-foreground">{draft.rows.length} scenes · {draft.rows.reduce((n,row)=>n+row.durationMs,0)/1000}s proposed · narration preserved · music off</p></div><span className="rounded-full border border-primary/30 px-2 py-1 text-xs text-primary">Not saved</span></div>
      {stale&&<p role="status" className="rounded-lg border border-amber-500/30 p-2 text-xs text-amber-300">{catalogStale?"The current image catalog changed. Draft again before applying or reviewing photos.":"The brief, script or format has changed. Draft again to review the current input."}</p>}
      {draft.warnings.length>0&&<ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{draft.warnings.map((w,i)=><li key={i} className="break-words">{w}</li>)}</ul>}
      <AuthoredSlidesModelDirection key={draft.draftFingerprint} base={draft} revision={revision} stale={stale} disabled={disabled||!!busy||!!currentPending} narrated={narrated} onModelActive={setModelActive} onApply={(result,assets)=>{onApply(result,assets);clearAdvice();setApplied(true);setDraft(null);setChoices({});setOpen(false);}}/>
      <div aria-label="Editorial observations" className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
        <h5 className="text-sm font-semibold">Editorial observations</h5><p className="text-xs text-muted-foreground">Source-bound checks of repetition, declared layout variety and estimated pacing. Not a quality grade or measured speech.</p>
        <Button type="button" variant="outline" size="sm" disabled={disabled||modelActive||!!busy||stale||!!currentPending} onClick={()=>void inspectEditorial()}>{busy==="editorial"?"Checking…":"Inspect editorial plan"}</Button>
        {currentEditorial&&<><p role="status" className="text-xs">{currentEditorial.observations.metrics.sourceWords} source words preserved · {currentEditorial.observations.metrics.layoutChanges} layout changes · {currentEditorial.observations.metrics.repeatedHeadlineRows} repeated headlines</p><ul className="list-disc pl-4 text-xs space-y-1">{currentEditorial.observations.advisory.map((f,i)=><li key={i} className="break-words">{f.sceneRef?`${f.sceneRef.toUpperCase()}: `:""}{f.message}</li>)}</ul></>}
      </div>
      <div aria-label="Visual treatment review" className="space-y-2 rounded-lg border border-primary/25 bg-background/60 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h5 className="text-sm font-semibold">Visual treatment adviser</h5><p className="text-xs text-muted-foreground">Optional metadata-only advice. It does not inspect image bytes, assess semantic suitability, or change the storyboard.</p></div>
        <Button type="button" variant="outline" size="sm" aria-label="Review visual treatment" disabled={disabled||modelActive||!!busy||stale||!!currentPending} onClick={()=>void reviewAdvice()}>{busy==="advice"?"Reviewing…":currentAdvice?"Refresh visual advice":"Review visual treatment"}</Button></div>
        {currentAdvice&&<p role="status" className="text-xs text-primary">Current draft advice · view only · no automatic image selection</p>}
        {adviceExpired&&!currentAdvice&&!stale&&<p role="status" className="text-xs text-muted-foreground">Visual advice expired. Refresh to recheck current catalog metadata.</p>}
      </div>
      <div className="grid min-w-0 gap-3">{draft.rows.map((row,i)=><article key={row.sceneRef} aria-label={`Director scene ${i+1}`} className="min-w-0 space-y-2 rounded-lg border border-border bg-card/80 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold text-primary">{String(i+1).padStart(2,"0")} · {row.role} · {row.durationMs/1000}s</p><div className="flex flex-wrap gap-1"><Button type="button" variant="ghost" size="sm" aria-label={`Lock director scene ${i+1}`} aria-pressed={lockedScenes.includes(row.sceneRef)} disabled={disabled||modelActive||!!busy||stale||!!currentPending} onClick={()=>setLockedScenes(current=>current.includes(row.sceneRef)?current.filter(r=>r!==row.sceneRef):[...current,row.sceneRef])}>{lockedScenes.includes(row.sceneRef)?"Locked":"Lock"}</Button><Button type="button" variant="ghost" size="sm" aria-label={`Regenerate director scene ${i+1}`} disabled={disabled||modelActive||!!busy||stale||!!currentPending||lockedScenes.includes(row.sceneRef)} onClick={()=>void regenerate(row.sceneRef)}><RefreshCw className="h-3.5 w-3.5" aria-hidden/>{busy===row.sceneRef?"Revising…":"Try alternate"}</Button></div></div><h5 className="break-words font-semibold">{row.headline}</h5><p className="break-words text-xs text-muted-foreground">Objective: {row.objective}</p><p className="break-words text-xs"><strong>Composition:</strong> {row.layout==="steps"?"Process / steps":"Title / statement"} · {row.motionSuggestion}</p>{row.steps&&<ul className="list-decimal space-y-1 pl-5 text-xs">{row.steps.map((step,j)=><li key={j} className="break-words">{step}</li>)}</ul>}<p className="break-words text-xs"><strong>Visual brief:</strong> {row.visualBrief}</p><details className="rounded border border-border/60 bg-background/40 p-2"><summary className="cursor-pointer text-xs font-medium">Source narration · {(row.estimatedSpeechMs/1000).toFixed(1)}s estimated</summary><p className="mt-2 break-words whitespace-pre-wrap text-sm">{row.narration}</p></details>
      {currentPending?.sceneRef===row.sceneRef&&(()=>{const next=currentPending.draft.rows[i],impact=currentPending.review.alternate,choice=choices[row.sceneRef];if(!impact)return null;return <div aria-label={`Alternate preview for scene ${i+1}`} className="space-y-3 rounded-lg border border-primary/40 bg-background/80 p-3">
        <h5 className="font-semibold text-sm">Compare alternate · not applied</h5><div className="grid min-w-0 gap-2 sm:grid-cols-2"><div className="min-w-0 rounded border border-border p-2"><p className="text-xs text-muted-foreground">Current</p><p className="break-words text-sm font-semibold">{row.headline}</p><p className="text-xs">{row.layout} · {row.motionSuggestion}</p></div><div className="min-w-0 rounded border border-primary/30 p-2"><p className="text-xs text-primary">Alternate</p><p className="break-words text-sm font-semibold">{next.headline}</p><p className="text-xs">{next.layout} · {next.motionSuggestion}</p><p className="break-words text-xs">{next.visualBrief}</p></div></div>
        <p className="text-xs text-muted-foreground">Narration, estimated slot, role and every other scene stay unchanged. An accepted alternate changes the base draft; any model result for the old base is no longer current.</p>{impact.losesOrderedSteps&&<p className="text-xs text-amber-300">This alternate removes the numbered step layout. Keep current to preserve that visual sequence; spoken steps are unchanged.</p>}
        <p className="text-xs">{!choice?"No current image selection.":impact.retainedAssetIds.includes(choice.assetId)?"Your selected image is retained.":"Your selected image will be cleared because it no longer matches the admitted candidates."}</p>
        <p className="text-xs text-muted-foreground">Plan layout changes: {currentPending.review.observations.metrics.layoutChanges} → {impact.observations.metrics.layoutChanges}. Repeated headlines: {currentPending.review.observations.metrics.repeatedHeadlineRows} → {impact.observations.metrics.repeatedHeadlineRows}. These are observations, not improvement scores.</p>
        <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={()=>setPending(null)}>Keep current</Button><Button type="button" size="sm" disabled={!!busy} onClick={()=>void confirmAlternate()}>{busy==="use-alternate"?"Rechecking…":"Use alternate"}</Button></div>
      </div>;})()}
      {currentAdvice&&<div aria-label={`Visual advice for scene ${i+1}`} className="space-y-1 rounded-lg border border-primary/25 bg-primary/5 p-2 text-xs">
        <p className="font-semibold text-primary">Suggested treatment: {treatmentLabels[currentAdvice.rows[i].recommendation]}</p>
        <p className="break-words text-muted-foreground">{treatmentReasons[currentAdvice.rows[i].reason]}</p>
        {currentAdvice.rows[i].recommendation==="review-photo"&&<p className="text-muted-foreground">{currentAdvice.rows[i].maxDistinctMeaningfulOverlap} distinct meaningful terms in a single candidate. Metadata only, not an approval.</p>}
      </div>}
      {row.candidates.length?<div className="space-y-2"><p className="text-xs text-muted-foreground">Library matches (optional, metadata-based; check actual image relevance)</p><Button type="button" variant="outline" size="sm" aria-label={`Inspect director photos for scene ${i+1}`} aria-expanded={!stale&&previewRows.includes(row.sceneRef)} disabled={disabled||modelActive||!!busy||stale||!!currentPending} onClick={()=>setPreviewRows(current=>current.includes(row.sceneRef)?current.filter(ref=>ref!==row.sceneRef):[...current,row.sceneRef])}>{!stale&&previewRows.includes(row.sceneRef)?"Hide photos":"Inspect photos"}</Button><div className="grid min-w-0 gap-2 sm:grid-cols-2">{row.candidates.map(({asset,matchReason})=><button type="button" key={asset.assetId} aria-label={`Select director image ${asset.assetId} for scene ${i+1}`} aria-pressed={choices[row.sceneRef]?.assetId===asset.assetId} disabled={disabled||modelActive||!!busy||stale||!!currentPending} onClick={()=>setChoices(current=>{const next={...current};if(next[row.sceneRef]?.assetId===asset.assetId)delete next[row.sceneRef];else next[row.sceneRef]=asset;return next;})} className={`min-w-0 rounded-lg border p-2 text-left ${choices[row.sceneRef]?.assetId===asset.assetId?"border-primary bg-primary/10":"border-border"}`}>{!stale&&previewRows.includes(row.sceneRef)&&<img src={asset.previewUrl} alt="Eligible library candidate" className="h-20 w-full rounded bg-muted/40 object-contain"/>}<p className="mt-1 break-words text-xs">{matchReason}</p><p className="break-words text-xs text-muted-foreground">{asset.licenseLabel} · {asset.attributionText}</p>{choices[row.sceneRef]?.assetId===asset.assetId&&<span className="text-xs text-primary">Selected</span>}</button>)}</div></div>:<p className="text-xs text-muted-foreground">{policy==="sensitive"?"Sensitive direction: no visual or music suggestions.":"No verified matching photo suggested. Keep the text design or choose an image manually in the editor."}</p>}
      </article>)}</div>
      <div className="rounded-lg border border-primary/20 bg-background/60 p-3 space-y-2"><p className="text-xs text-muted-foreground">Use this as a starting point. Applying replaces the unsaved slide fields only; then edit headlines, text, timing, layouts and images before saving. Music resets to Off; you can choose an eligible score separately. No music or voice approval is granted.</p>{!narrated&&<p className="text-xs text-primary">Choose a local narrator above before applying this narrated storyboard.</p>}<div className="flex flex-wrap gap-2"><Button type="button" aria-label="Apply director storyboard" disabled={disabled||modelActive||!!busy||stale||!!currentPending||!narrated} onClick={()=>{onApply(draft,choices);clearAdvice();setApplied(true);setDraft(null);setChoices({});setOpen(false);}}><Check className="h-4 w-4" aria-hidden/>Apply to editable slides</Button><Button type="button" variant="outline" aria-label="Reject director storyboard" disabled={disabled||modelActive||!!busy} onClick={reject}><X className="h-4 w-4" aria-hidden/>Reject draft</Button></div></div>
      </div>}
    </div>}
  </section>;
}
