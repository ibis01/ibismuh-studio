"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import type {AuthoredSlideAssetDTO} from "@/lib/ibismuh/authored-slides-contract";
import type {CommonsStillCandidate} from "@/lib/ibismuh/commons-verified-still";

type PhotoPreview={candidate:CommonsStillCandidate;thumbnail:string;reviewToken:string;contentHash:string};
const endpoint="/api/videos/authored-slide-assets/commons";
const field="w-full min-w-0 rounded-lg border border-border bg-background/70 px-3 py-2 text-sm";
async function request(body:object){
 const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
 const data=await res.json();if(!res.ok)throw new Error(data.error??"Source request refused");return data;
}
export function CommonsPhotoReview({disabled,onBusy,onSelect}:{disabled?:boolean;onBusy:(busy:boolean)=>void;onSelect:(asset:AuthoredSlideAssetDTO)=>void}){
 const [query,setQuery]=useState(""),[publicQuery,setPublicQuery]=useState(false),[results,setResults]=useState<CommonsStillCandidate[]|null>(null),[rejected,setRejected]=useState(0);
 const [pageId,setPageId]=useState(""),[publicSource,setPublicSource]=useState(false);
 const validPageId=/^[1-9][0-9]{0,15}$/.test(pageId)&&Number.isSafeInteger(Number(pageId));
 const [preview,setPreview]=useState<PhotoPreview|null>(null),[subject,setSubject]=useState(""),[action,setAction]=useState(""),[face,setFace]=useState<"unknown"|"none"|"non-prominent"|"prominent">("unknown");
 const [reviewed,setReviewed]=useState(false),[safe,setSafe]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function work(fn:()=>Promise<void>){setBusy(true);onBusy(true);setError("");try{await fn();}catch(e){setError(e instanceof Error?e.message:"Source unavailable");}finally{setBusy(false);onBusy(false);}}
 function resetReview(){setPreview(null);setReviewed(false);setSafe(false);setSubject("");setAction("");setFace("unknown");}
 const locked=disabled||busy;
 return <fieldset disabled={locked} className="space-y-3 rounded-lg border border-border p-3 min-w-0">
  <legend className="px-1 text-sm font-medium">Find real source photos</legend>
  <p className="text-xs text-muted-foreground">Search Wikimedia Commons for CC0 photographs. Only the short public subject you enter is sent; your script and project are not sent. Verify the actual photo before adding it.</p>
  <label className="grid gap-1 text-xs">Public subject<input className={field} value={query} maxLength={80} placeholder="e.g. laptop heat pipe" onChange={e=>{setQuery(e.target.value);setPublicQuery(false);setResults(null);resetReview();}}/></label>
  <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={publicQuery} onChange={e=>setPublicQuery(e.target.checked)}/>I confirm this subject is public and may be searched on Wikimedia.</label>
  <Button type="button" size="sm" variant="outline" disabled={locked||!publicQuery||query.trim().length<3} onClick={()=>void work(async()=>{resetReview();setResults(null);const data=await request({action:"search",publicQuery:query,confirmedPublicQuery:true});setResults(data.candidates);setRejected(data.rejected.length);})}>Search Commons</Button>
  {results!==null&&<div className="space-y-2"><p role="status" className="text-xs text-muted-foreground">{results.length} candidates · {rejected} unverified or unsupported results excluded</p>{results.map(candidate=><div className="rounded-md border border-border p-2 break-words text-xs space-y-1" key={candidate.pageId}>
    <p className="font-medium">{candidate.title.replace(/^File:/,"")}</p><p>{candidate.creator} · {candidate.licenseLabel} · {candidate.width} × {candidate.height}</p>
    <a href={candidate.sourcePageUrl} target="_blank" rel="noreferrer noopener" className="underline">Source and rights</a>
    <Button type="button" size="sm" variant="ghost" disabled={locked} onClick={()=>void work(async()=>{resetReview();const data=await request({action:"preview",candidate});setPreview(data);})}>Verify and view photo</Button>
  </div>)}</div>}
  <div className="space-y-2 rounded-md border border-border p-2"><p className="text-xs font-medium">Open a known Commons file directly</p><p className="text-xs text-muted-foreground">If you already know the numeric Commons file page ID, enter it instead of searching. The current photo and rights still need verification.</p>
   <label className="grid gap-1 text-xs">Commons file page ID<input className={field} disabled={locked} inputMode="numeric" maxLength={16} value={pageId} placeholder="e.g. 123456" onChange={e=>{setPageId(e.target.value.trim());setPublicSource(false);resetReview();}}/></label>
   <label className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={locked} checked={publicSource} onChange={e=>setPublicSource(e.target.checked)}/>I confirm this is a public Commons file page ID.</label>
   <Button type="button" size="sm" variant="outline" aria-label="Verify exact Commons photo" className="max-w-full min-w-0 whitespace-normal h-auto py-2 text-center" disabled={locked||!validPageId||!publicSource} onClick={()=>void work(async()=>{resetReview();setResults(null);const data=await request({action:"preview-source",pageId:Number(pageId),confirmedPublicSource:true});setPreview(data);})}>Verify photo</Button>
  </div>
  {preview&&<div className="space-y-2 rounded-md border border-border p-2">
   <img src={preview.thumbnail} alt="Verified source photo for review" className="max-h-56 w-full rounded object-contain bg-muted"/>
   <p className="text-xs break-words">{preview.candidate.creator} · {preview.candidate.licenseLabel} · {preview.candidate.description}</p><a href={preview.candidate.sourcePageUrl} target="_blank" rel="noreferrer noopener" className="text-xs underline">Source and rights</a>
   <label className="grid gap-1 text-xs">What does this actually show?<input className={field} maxLength={64} value={subject} onChange={e=>setSubject(e.target.value)} placeholder="Observed subject"/></label>
   <label className="grid gap-1 text-xs">Visible action or context (optional)<input className={field} maxLength={64} value={action} onChange={e=>setAction(e.target.value)}/></label>
   <label className="grid gap-1 text-xs">Faces<select className={field} value={face} onChange={e=>setFace(e.target.value as typeof face)}><option value="unknown">Unknown / not verified</option><option value="none">No faces visible</option><option value="non-prominent">Non-prominent faces</option><option value="prominent">Prominent faces</option></select></label>
   <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>I reviewed the photo and its source rights; the image is relevant.</label>
   <label className="flex items-start gap-2 text-xs"><input type="checkbox" checked={safe} onChange={e=>setSafe(e.target.checked)}/>I reviewed for privacy and other restricted content.</label>
   <Button type="button" size="sm" disabled={locked||!reviewed||!safe||subject.trim().length<2} onClick={()=>void work(async()=>{const data=await request({action:"import",reviewToken:preview.reviewToken,confirmedRightsAndVisual:reviewed,confirmedNoRestrictedContent:safe,subject:[subject.trim()],observedAction:action.trim()?[action.trim()]:[],faceStatus:face});onSelect(data.asset);resetReview();setResults(null);})}>Add verified photo and select</Button>
  </div>}
  {busy&&<p role="status" className="text-xs">Checking source…</p>}{error&&<p role="alert" className="text-xs text-red-300 break-words">{error}</p>}
 </fieldset>;
}
