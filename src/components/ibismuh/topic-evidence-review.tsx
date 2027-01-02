"use client";
import {useEffect,useRef,useState} from "react";
import {Button} from "@/components/ui/button";
import {evidenceWords,completedEvidenceSpans as spans,type TopicEvidenceSnapshot,type TopicEvidenceClaimInput,type ReviewedTopicEvidence} from "@/lib/ibismuh/topic-evidence-contract";
const field="w-full min-w-0 rounded border border-border bg-background px-2 py-1 text-sm";
async function post(body:unknown){
 const res=await fetch("/api/research/evidence",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await res.json().catch(()=>({}));if(!res.ok)throw Error(typeof data.error==="string"?data.error:"Evidence unavailable");return data;
}
export function TopicEvidenceReview({topic,disabled,review,onReviewed,onClear}:{topic:string;disabled:boolean;review:ReviewedTopicEvidence|null;onReviewed:(r:ReviewedTopicEvidence)=>void;onClear:()=>void}){
 const [approved,setApproved]=useState(false),[checked,setChecked]=useState(false),[snapshot,setSnapshot]=useState<TopicEvidenceSnapshot|null>(null),[claims,setClaims]=useState<TopicEvidenceClaimInput[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[pageIdsInput,setPageIdsInput]=useState(""),[pagesApproved,setPagesApproved]=useState(false);
 const parts=pageIdsInput.trim().split(/\s*,\s*/u),pageIds=parts.map(Number),validPageIds=parts.length<=2&&parts.every(x=>/^[1-9]\d*$/u.test(x))&&pageIds.every(Number.isSafeInteger)&&new Set(pageIds).size===pageIds.length;
 const epoch=useRef({value:0});useEffect(()=>{const state=epoch.current;state.value++;return()=>{state.value++;};},[]);
 const words=claims.reduce((n,c)=>n+evidenceWords(c.text).length,0);
 function choose(sourceId:string){const source=snapshot?.sources.find(s=>s.id===sourceId),span=source&&spans(source.excerpt)[0];return {sourceId,start:span?.start??0,end:span?.end??0,text:""};}
 async function retrieve(exactPages=false){const version=epoch.current.value;setBusy(true);setError("");setSnapshot(null);setClaims([]);setChecked(false);
  try{const r=await post(exactPages?{action:"retrieve-pages",topic,pageIds,approved:pagesApproved}:{action:"retrieve",topic,approved});if(version!==epoch.current.value)return;setSnapshot(r.snapshot as TopicEvidenceSnapshot);}
  catch(e){if(version===epoch.current.value)setError(e instanceof Error?e.message:"Evidence unavailable");}finally{if(version===epoch.current.value)setBusy(false);}
 }
 async function compile(){const version=epoch.current.value;setBusy(true);setError("");
  try{const r=await post({action:"review",topic,snapshot,claims,reviewed:checked});if(version!==epoch.current.value)return;onReviewed(r.review as ReviewedTopicEvidence);}
  catch(e){if(version===epoch.current.value)setError(e instanceof Error?e.message:"Evidence review unavailable");}finally{if(version===epoch.current.value)setBusy(false);}
 }
 const update=(i:number,patch:Partial<TopicEvidenceClaimInput>)=>{setChecked(false);setClaims(old=>old.map((c,j)=>j===i?{...c,...patch}:c));};
 return <section className="space-y-3 rounded-lg border border-border p-3 text-xs" aria-label="Research public topic evidence">
  <h4 className="font-semibold text-sm">Research this public topic</h4>
  <p>Retrieve encyclopedia excerpts to support your own narration. These are not primary sources or independently fact-checked. Check the linked revision and corroborate important claims with authoritative sources.</p>
  {review&&<div className="space-y-2 rounded border border-primary/30 p-2"><p role="status">Reviewed evidence retained for {review.claims.length} claims. It records your review and source references, not factual verification or final video citations.</p>{review.snapshot.sources.map(s=><a key={s.id} href={s.permalink} target="_blank" rel="noreferrer" className="block underline">{s.title} · observed revision {s.revisionId}</a>)}<Button type="button" size="sm" variant="outline" disabled={disabled||busy} onClick={onClear}>Clear reviewed evidence</Button></div>}
  <label className="flex gap-2 items-start"><input type="checkbox" checked={approved} disabled={disabled||busy} onChange={e=>setApproved(e.target.checked)}/> This is a public, non-private topic. Search English Wikipedia with this topic only.</label>
  <Button type="button" size="sm" variant="outline" disabled={!approved||!topic.trim()||busy||disabled} onClick={()=>void retrieve()}>Retrieve evidence</Button>
  <div className="space-y-2 min-w-0 rounded border border-border p-2">
   <p>Already know the English Wikipedia page ID? Retrieve one or two exact current pages instead of keyword search. Review the observed revision and excerpt before using claims.</p>
   <label className="block">Wikipedia page IDs<input className={field} value={pageIdsInput} maxLength={34} disabled={disabled||busy} placeholder="123, 456" onChange={e=>{setPageIdsInput(e.target.value);setPagesApproved(false);}}/></label>
   <label className="flex gap-2 items-start"><input type="checkbox" checked={pagesApproved} disabled={disabled||busy} onChange={e=>setPagesApproved(e.target.checked)}/> I selected these public pages for this topic; retrieve only these page IDs.</label>
   <Button type="button" size="sm" variant="outline" className="max-w-full min-w-0 whitespace-normal h-auto py-2 text-center" disabled={!validPageIds||!pagesApproved||!topic.trim()||busy||disabled} onClick={()=>void retrieve(true)}>Retrieve exact pages</Button>
  </div>
  {snapshot&&<><p>Retrieved {new Date(snapshot.retrievedAt).toLocaleString()}. Text © Wikipedia contributors, <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>. Bounded current excerpts may omit context. Do not copy extended passages into narration.</p>
   {snapshot.sources.map(s=><article key={s.id} className="space-y-1 rounded border border-border p-2"><a className="font-medium underline" href={s.permalink} target="_blank" rel="noreferrer">{s.title} · observed revision {s.revisionId}</a><p className="whitespace-pre-wrap break-words">{s.excerpt}</p></article>)}
   <p>Choose an evidence excerpt and write each factual claim in your own words. The approved claims become the script directly; their order is narration order.</p>
   {claims.map((claim,i)=>{const source=snapshot.sources.find(s=>s.id===claim.sourceId),options=source?spans(source.excerpt):[];return <div className="grid gap-2 border border-border rounded p-2" key={i}>
    <label>Claim {i+1} source<select className={field} disabled={disabled||busy} value={claim.sourceId} onChange={e=>update(i,choose(e.target.value))}>{snapshot.sources.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
    <label>Evidence excerpt<select className={field} disabled={disabled||busy} value={claim.start+":"+claim.end} onChange={e=>{const [start,end]=e.target.value.split(":").map(Number);update(i,{start,end});}}>{options.map(s=><option key={s.start} value={s.start+":"+s.end}>{s.text}</option>)}</select></label>
    <label>Original factual narration<textarea className={field} disabled={disabled||busy} maxLength={250} value={claim.text} onChange={e=>update(i,{text:e.target.value})}/></label>
    <Button type="button" size="sm" variant="ghost" disabled={disabled||busy} onClick={()=>{setClaims(old=>old.filter((_,j)=>i!==j));setChecked(false);}}>Remove claim</Button>
   </div>;})}
   <Button type="button" size="sm" variant="outline" disabled={disabled||busy||claims.length>=16} onClick={()=>{const s=snapshot.sources.find(s=>spans(s.excerpt).length>0);if(s){setClaims(c=>[...c,choose(s.id)]);setChecked(false);}else setError("No complete evidence excerpt available.");}}>Add reviewed claim</Button>
   <p>{words} / 80–220 words</p>
   <label className="flex gap-2 items-start"><input type="checkbox" checked={checked} disabled={disabled||busy} onChange={e=>setChecked(e.target.checked)}/> I checked every claim against the cited source and verified important facts. This is my original narration, not copied source text or unchecked AI output.</label>
   <Button type="button" size="sm" disabled={disabled||busy||!checked||words<80||words>220||claims.length<3} onClick={()=>void compile()}>Use reviewed claims as narration</Button>
  </>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
