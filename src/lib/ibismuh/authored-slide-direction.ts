// Deterministic editorial suggestions, not a fact generator or an AI provider.
import { createHmac,timingSafeEqual } from "node:crypto";
import { canonicalStringify,sha256Hex } from "./canonical";
import { atomizeNarration } from "./planners/story";
import { estimateNarrationMs } from "./planners";
import { completeDirectionSourceRows, COMPLETE_HEADLINE_REVIEW_PREFIX, selectDirectionHeadline } from "./authored-slide-direction-headline";
import { exact,obj,refuse,authorSlides } from "./authored-slides-source";
import { authoredSlideAssetDTO,authoredSlideAssetEligible } from "./authored-slide-assets";
import { assertCtx } from "./tenant";
import { db } from "./tenant-db";
import { getAuthSecret } from "./auth-token";
import type { AuthoredSlideDirectionDraft,AuthoredSlideDirectionInput,AuthoredSlideDirectionRow } from "./authored-slide-direction-contract";
import type { StudioRenderTx } from "./studio-render-queue";
import type { AuthoredSlideAssetDTO } from "./authored-slides-contract";

const normalize=(s:string)=>s.trim().replace(/\s+/g," ");
const inputKeys=["topic","script","aspect","audience","purpose","contentPolicy"];
const text=(v:unknown,max:number,name:string)=>{
  if(typeof v!=="string"||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v))return refuse("Provide "+name+" within "+max+" characters");
  return normalize(v);
};
export function parseDirectionInput(raw:unknown):AuthoredSlideDirectionInput{
  const r=obj(raw);exact(r,inputKeys);
  if(r.aspect!=="9:16"&&r.aspect!=="16:9")return refuse("Choose a supported canvas");
  if(r.contentPolicy!=="standard"&&r.contentPolicy!=="sensitive")return refuse("Choose the content policy");
  return {topic:text(r.topic,120,"a topic"),script:text(r.script,3000,"the factual source script (topic alone cannot generate facts)"),
    aspect:r.aspect,audience:text(r.audience,120,"an audience"),purpose:text(r.purpose,120,"a purpose"),contentPolicy:r.contentPolicy};
}
type Group={narration:string;durationMs:number;estimatedSpeechMs:number};
function exactAtomSeams(normalized:string):Set<number>{
  // Only trust existing Story atoms when they preserve source punctuation
  // and token identity exactly. Unknown seams are not treated as sentences.
  const atoms=atomizeNarration(normalized),seams=new Set<number>();
  if(atoms.map(a=>a.text).join(" ")===normalized){
    let index=0;for(const atom of atoms){index+=atom.text.split(" ").length;seams.add(index);}
  }
  return seams;
}
function hasMidAtomCuts(script:string,groups:Group[]):boolean{
  const seams=exactAtomSeams(script);let offset=0;
  return groups.slice(0,-1).some(g=>{offset+=g.narration.split(" ").length;return !seams.has(offset);});
}
export function groupDirectionScript(script:string):Group[]{
  const normalized=normalize(script),words=normalized.split(" ");
  // No invented filler. A short source requires more creator-provided material;
  // a long source requires explicit editing rather than truncation.
  if(words.length<80||words.length>220)return refuse("Supply 80–220 words of factual narration for 8–10 slides (60–90 seconds)");
  // Only accept existing Story atom seams if joining them preserves every
  // source token, including punctuation and abbreviations. Whitespace seams
  // remain a safe fallback for unsplittable/very long source sentences.
  const seams=exactAtomSeams(normalized);
  // Lexicographic objective: never trade a natural sentence/atom boundary
  // for better balance or layout when an all-seam 8–10 row plan fits.
  type Choice={cuts:number;cost:number;groups:Group[]};
  const better=(a:Choice,b:Choice|undefined)=>!b||a.cuts<b.cuts||a.cuts===b.cuts&&a.cost<b.cost;
  const choices=new Map<string,Choice>();
  choices.set("0:0:0",{cuts:0,cost:0,groups:[]});
  let best:Choice|undefined;
  // State: ordered token cursor, slide count, integer program seconds.
  // This bounded DAG preserves exact source tokens, fits every editor slot,
  // and prefers sentence seams plus similarly sized narration beats.
  const target=words.length/9;
  // Precompute bounded segment text/estimates once, not for every DAG state.
  const segments=words.map((_,start)=>{
    const result:{end:number;seconds:number;group:Group;cost:number}[]=[];
    for(let end=start+1;end<=Math.min(words.length,start+30);end++){
      const narration=words.slice(start,end).join(" ");
      if(narration.length>250)break;
      const estimatedSpeechMs=estimateNarrationMs(narration);
      const seconds=Math.max(8,Math.ceil((estimatedSpeechMs+400)/1000));
      if(seconds<=12)result.push({end,seconds,group:{narration,durationMs:seconds*1000,estimatedSpeechMs},
        cost:(end-start-target)**2-(explicitDirectionSteps(narration)?25:0)});
    }
    return result;
  });
  for(let count=0;count<10;count++){
    for(let start=0;start<words.length;start++){
      for(let sec=0;sec<=90;sec++){
        const prev=choices.get(count+":"+start+":"+sec);if(!prev)continue;
        for(const {end,seconds,group,cost:segmentCost} of segments[start]){
          if(sec+seconds>90)continue;
          const countAfter=count+1,left=words.length-end;
          if(left<Math.max(0,8-countAfter)||left>30*(10-countAfter))continue;
          const cuts=prev.cuts+(end===words.length||seams.has(end)?0:1),cost=prev.cost+segmentCost;
          const candidate={cuts,cost,groups:[...prev.groups,group]};
          if(end===words.length&&countAfter>=8&&sec+seconds>=60){
            if(better(candidate,best))best=candidate;
            continue;
          }
          const key=countAfter+":"+end+":"+(sec+seconds),old=choices.get(key);
          if(better(candidate,old))choices.set(key,candidate);
        }
      }
    }
  }
  if(!best)return refuse("Source cannot fit the bounded 8–10 slide / 60–90 second estimate; shorten or rewrite it without losing intended facts");
  if(best.groups.map(g=>g.narration).join(" ")!==normalized)return refuse("Direction source coverage changed",409);
  return best.groups;
}
type Candidate={asset:AuthoredSlideAssetDTO;terms:string[];rightsStamp:string};
const tokens=(s:string)=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const stop=new Set(["about","after","again","also","another","because","before","being","between","could","every","first","from","have","into","more","most","other","over","should","some","such","than","that","their","them","then","there","these","they","this","those","through","under","using","very","what","when","where","which","while","will","with","would","your"]);
const terms=(s:string)=>[...new Set(tokens(s).filter(w=>w.length>=4&&!stop.has(w)))];
async function catalog(policy:AuthoredSlideDirectionInput["contentPolicy"],reader:Pick<StudioRenderTx,"mediaAsset">=db):Promise<Candidate[]>{
  if(policy==="sensitive")return [];
  const ctx=assertCtx("authored slide direction");
  const rows=await reader.mediaAsset.findMany({where:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",rightsStatus:"approved",verificationStatus:"pass"},orderBy:[{createdAt:"desc"},{id:"asc"}],take:100});
  return rows.filter(authoredSlideAssetEligible).slice(0,40).flatMap(row=>{
    try{
      const metadata=JSON.parse(row.requestJson??"null");
      // Explicit metadata only: no URL/creator name guessed as image subject.
      // Unknown face/safety is not a reliable visual match.
      if(!metadata||!Array.isArray(metadata.safetyFlags)||metadata.safetyFlags.some((x:unknown)=>typeof x!=="string"||/restricted|nsfw|unsafe|religious|prominent/i.test(x))||metadata.faceStatus!=="none")return [];
      const words=terms([metadata.subject,metadata.action,metadata.tags].flatMap(v=>Array.isArray(v)?v.filter((x:unknown)=>typeof x==="string").slice(0,20):[]).join(" ").slice(0,1000));
      if(!words.length||(row.attributionText?.length??0)>400||(row.sourcePageUrl?.length??0)>1000)return [];
      return [{asset:authoredSlideAssetDTO(row),terms:words,rightsStamp:sha256Hex(canonicalStringify({rightsReviewedBy:row.rightsReviewedBy,rightsReviewedAt:row.rightsReviewedAt?.toISOString()??null,updatedAt:row.updatedAt.toISOString(),requestJson:row.requestJson,verificationJson:row.verificationJson}))}];
    }catch{return [];}
  });
}
function candidateMatches(narration:string,available:Candidate[]){
  const sceneTerms=new Set(terms(narration));
  return available.map(c=>({asset:c.asset,overlap:c.terms.filter(t=>sceneTerms.has(t))})).filter(c=>c.overlap.length>0)
    .sort((a,b)=>b.overlap.length-a.overlap.length||a.asset.assetId.localeCompare(b.asset.assetId)).slice(0,3)
    .map(c=>({asset:c.asset,matchReason:"Catalog metadata overlap: "+c.overlap.slice(0,5).join(", ")+" (review actual photo)"}));
}
export function explicitDirectionSteps(narration:string):string[]|undefined{
  // Only explicit ordering markers justify numbered cards. Keep the literal
  // full short source fragments, including qualifiers, with no invented data.
  const steps=narration.split(/;\s*/).map(x=>x.trim());
  if(steps.length<2||steps.length>4||steps.some(x=>x.length>32||!x))return;
  if(!/^(first|step 1)\b/i.test(steps[0]))return;
  for(let i=1;i<steps.length;i++){
    if(!/^(next|then|second|third|fourth|finally|last|step [2-4])\b/i.test(steps[i]))return;
    if(/^(finally|last)\b/i.test(steps[i])&&i!==steps.length-1)return;
    const explicit=steps[i].match(/^step ([2-4])\b/i);
    if(explicit&&Number(explicit[1])!==i+1)return;
    const ordinal=steps[i].match(/^(second|third|fourth)\b/i)?.[1].toLowerCase();
    if(ordinal&&["second","third","fourth"].indexOf(ordinal)!==i-1)return;
  }
  return steps;
}
function propose(g:Group,index:number,total:number,input:AuthoredSlideDirectionInput,available:Candidate[],variant:0|1,completeSource:boolean):AuthoredSlideDirectionRow{
 const role=index===0?"opening":index===total-1?"closing":"development";
 const candidates=input.contentPolicy==="standard"?candidateMatches(g.narration,available):[];
 const choice=selectDirectionHeadline({narration:g.narration,variant,contentPolicy:input.contentPolicy,completeSource,photoCandidate:candidates.length>0});
 if(!choice)return refuse("A source token is too long for the slide headline");
 const hint=choice.text;
 const steps=index>0&&variant===0?explicitDirectionSteps(g.narration):undefined;
 const objective=(role==="opening"?"Orient the audience":role==="closing"?"Close the supplied explanation":steps?"Present the supplied ordered actions":"Explain the source point")+" for "+input.audience+" ("+input.purpose+") using this source excerpt: “"+hint+"”.";
 return {sceneRef:"s"+(index+1),role,objective,headline:hint,layout:steps?"steps":"statement",...(steps?{steps}:{}),...g,
   visualBrief:input.contentPolicy==="sensitive"?"Text-only treatment; avoid depicting people or unreviewed sensitive subjects.":variant===0?"Show the subject described in this exact source excerpt: “"+hint+"”. Review the image before selecting.":"Consider a simple text card or a different literal image for: “"+hint+"”. Review factual and visual context.",
   candidates,timing:"estimated",motionSuggestion:steps?"Use the existing numbered step reveal, preserving the source order.":variant===0?"Use the existing restrained kinetic text reveal and cut.":"Consider the existing simpler text presentation; no new transition is applied.",variant};
}
function directionWarnings(input:AuthoredSlideDirectionInput,rows:AuthoredSlideDirectionRow[],completeSource:readonly boolean[]):string[]{
 const incomplete:string[]=[],cues:string[]=[];
 for(const [i,row] of rows.entries()){
  const selected=selectDirectionHeadline({narration:row.narration,variant:row.variant,contentPolicy:input.contentPolicy,completeSource:completeSource[i],photoCandidate:row.candidates.length>0});
  if(!selected||selected.text!==row.headline||selected.kind==="review-fragment")incomplete.push(row.sceneRef);
  else if(selected.kind==="topic-cue")cues.push(row.sceneRef);
 }
 return ["Rule-based suggestions only; factual source has not been independently checked.","Headlines are source excerpts; review context and complete narration before applying.","Estimated speech must fit actual measured local narration before final approval.","Image candidates reflect metadata, not verified semantic suitability. No image is selected automatically. Music is off.",
   ...(cues.length?["Review topic cues in "+cues.join(", ")+": exact short source phrases, not standalone factual claims. Check the full narration and actual photo."]:[]),
   ...(incomplete.length?[COMPLETE_HEADLINE_REVIEW_PREFIX+incomplete.join(", ")+": no complete compact source message or conservative topic cue was chosen. These literal excerpts may not express a complete idea; edit before approval."]:[]),
   ...(hasMidAtomCuts(input.script,rows)?["No complete-atom arrangement fits the current slide/time limits; some narration splits inside a source sentence or unrecognized boundary. Review before applying."]:[])];
}
type DraftBody=Omit<AuthoredSlideDirectionDraft,"draftFingerprint">;
function seal(body:DraftBody,orgId:string,userId:string,secret:string):AuthoredSlideDirectionDraft{
  const draftFingerprint=createHmac("sha256",secret).update("authored-slide-direction-v1\0").update(canonicalStringify({orgId,userId,body})).digest("hex");
  return {...body,draftFingerprint};
}
function validateCreatorShape(input:AuthoredSlideDirectionInput,rows:AuthoredSlideDirectionRow[]){
  if(rows.map(r=>r.narration).join(" ")!==input.script)return refuse("Draft no longer covers all source words in order",409);
  authorSlides({topic:input.topic,aspect:input.aspect,voice:"piper:en_US-joe-medium",rows:rows.map(r=>({headline:r.headline,layout:r.layout,durationMs:r.durationMs,narration:r.narration,...(r.steps?{steps:r.steps}:{})}))});
}
/** Same authenticated base/catalog authority used by model admission and publication. */
export async function verifyAuthoredDirectionDraft(raw:unknown,expectedFingerprint:unknown,reader:Pick<StudioRenderTx,"mediaAsset">=db):Promise<AuthoredSlideDirectionDraft>{
 const ctx=assertCtx("authored slide direction");if(!["owner","editor","admin"].includes(ctx.role))return refuse("Editor permission required",403);
 const secret=getAuthSecret();if(!secret)return refuse("Direction draft signing unavailable",503);
 const d=obj(raw),{draftFingerprint,...body}=d;
 if(typeof draftFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(draftFingerprint)||expectedFingerprint!==draftFingerprint)return refuse("Draft fingerprint changed",409);
 const expected=seal(body as unknown as DraftBody,ctx.organizationId,ctx.userId,secret).draftFingerprint;
 if(!timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(draftFingerprint,"hex")))return refuse("Stale, edited or foreign direction draft",409);
 const draft=d as unknown as AuthoredSlideDirectionDraft;
 const input=parseDirectionInput(Object.fromEntries(inputKeys.map(k=>[k,d[k]])));
 const available=await catalog(input.contentPolicy,reader);
 if(draft.version!==1||draft.method!=="rule-based"||sha256Hex(canonicalStringify(available))!==draft.catalogFingerprint)return refuse("Image catalog changed; direct a fresh draft",409);
 validateCreatorShape(input,draft.rows);return draft;
}
export async function directAuthoredSlides(raw:unknown):Promise<AuthoredSlideDirectionDraft>{
 const ctx=assertCtx("authored slide direction");if(!["owner","editor","admin"].includes(ctx.role))return refuse("Editor permission required",403);
 const secret=getAuthSecret();if(!secret)return refuse("Direction draft signing unavailable",503);
 const r=obj(raw);
 if(r.action==="direct"){
   exact(r,["action",...inputKeys]);const input=parseDirectionInput(Object.fromEntries(inputKeys.map(k=>[k,r[k]])));
   const groups=groupDirectionScript(input.script),available=await catalog(input.contentPolicy);
   const completeSource=completeDirectionSourceRows(input.script,groups,atomizeNarration(input.script));
   const rows=groups.map((g,i)=>propose(g,i,groups.length,input,available,0,completeSource[i]));
   validateCreatorShape(input,rows);
   return seal({...input,version:1,method:"rule-based",catalogFingerprint:sha256Hex(canonicalStringify(available)),rows,musicSuggestion:"off",
     warnings:directionWarnings(input,rows,completeSource)},ctx.organizationId,ctx.userId,secret);
 }
 if(r.action!=="regenerate")return refuse("Unsupported direction action");
 exact(r,["action","draft","sceneRef","expectedFingerprint"]);
 const d=obj(r.draft),{draftFingerprint,...body}=d;
 if(typeof draftFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(draftFingerprint)||r.expectedFingerprint!==draftFingerprint)return refuse("Draft fingerprint changed",409);
 const expected=seal(body as unknown as DraftBody,ctx.organizationId,ctx.userId,secret).draftFingerprint;
 if(!timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(draftFingerprint,"hex")))return refuse("Stale, edited or foreign direction draft",409);
 const draft=d as unknown as AuthoredSlideDirectionDraft;
 const input=parseDirectionInput(Object.fromEntries(inputKeys.map(k=>[k,d[k]])));
 const available=await catalog(input.contentPolicy);
 if(sha256Hex(canonicalStringify(available))!==draft.catalogFingerprint)return refuse("Image catalog changed; direct a fresh draft",409);
 const i=draft.rows.findIndex(row=>row.sceneRef===r.sceneRef);
 if(i<0)return refuse("Unknown scene reference",409);
 const selected=draft.rows[i],variant=selected.variant===0?1:0;
 const completeSource=completeDirectionSourceRows(input.script,draft.rows,atomizeNarration(input.script));
 const rows=draft.rows.map((row,index)=>index!==i?row:propose({narration:row.narration,durationMs:row.durationMs,estimatedSpeechMs:row.estimatedSpeechMs},i,draft.rows.length,input,available,variant,completeSource[i]));
 validateCreatorShape(input,rows);
 return seal({...body as unknown as DraftBody,rows,warnings:directionWarnings(input,rows,completeSource)},ctx.organizationId,ctx.userId,secret);
}
