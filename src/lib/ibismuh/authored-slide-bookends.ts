// Browser-only editorial suggestions for the current unsaved story.
// Reuse existing photo/steps layouts. These choices are not rights clearance,
// semantic verification, an automatic edit, or narration/render approval.
import {photoEditorialEligible,type AuthoredPhotoEditorialRole,type AuthoredSlideAspect,type AuthoredSlideAssetDTO,type AuthoredSlidePresentation} from "./authored-slides-contract";
import type {PhotoSignalSelection} from "./authored-photo-signal";
import {classicLocalSentences} from "./native-classic-contract";

export interface BookendRow {
 key:number;layout:"statement"|"steps"|"bars"|"photo";headline:string;narration:string;durationMs:number;
 image:AuthoredSlideAssetDTO|null;imageBusy:boolean;pendingImage?:{assetId:string;contentHash:string}|null;
 presentation?:AuthoredSlidePresentation;photoSignal?:PhotoSignalSelection;fit:"contain"|"cover";steps:string[];
}
export interface BookendContext {aspect:AuthoredSlideAspect;narrated:boolean;captions:boolean;music:boolean;}
type PhotoChoice={kind:"photo";id:string;targetKey:number;sourceKey:number;sourceIndex:number;asset:AuthoredSlideAssetDTO;role:AuthoredPhotoEditorialRole;terms:string[];sourceHeadline:string};
type RecapChoice={kind:"recap";id:string;targetKey:number;headline:string;steps:string[]};
export type BookendChoice=PhotoChoice|RecapChoice;
const stop=new Set("about again also almost another around because before being both could does each every first from have here into just last like many might more most much next only other over same should some such than that their them then there these they thing things this those through under very want were what when where which while will with would your yours look closely visible show shows image photo picture slide source help explain example".split(" "));
const terms=(s:string)=>[...new Set((s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]).filter(t=>t.length>=4&&!stop.has(t)&&/\p{L}/u.test(t)))];
const words=(s:string)=>s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const negated=(s:string)=>/\b(?:no|not|never|without|neither|nor|false|incorrect|cannot)\b|n['’]t\b/i.test(s);
const text=(s:string,max:number)=>s.trim().length>0&&s.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(s.trim());
const exactImage=(a:AuthoredSlideAssetDTO)=>a.assetId.trim().length>0&&/^[a-f0-9]{64}$/.test(a.contentHash)&&Number.isSafeInteger(a.width)&&a.width>0&&Number.isSafeInteger(a.height)&&a.height>0&&a.previewUrl===`/api/media-assets/${encodeURIComponent(a.assetId)}?authored=1`;
const vacant=(r:BookendRow)=>r.layout==="statement"&&!r.image&&!r.imageBusy&&!r.pendingImage&&!r.presentation&&!r.photoSignal&&text(r.headline,44)&&text(r.narration,250);
const contextEligible=(c:BookendContext)=>c.aspect==="16:9"&&c.narrated&&c.captions&&!c.music;
const identity=(row:BookendRow)=>[row.key,row.layout,row.headline,row.narration,row.durationMs,row.image,row.presentation,row.photoSignal,row.fit,row.steps,row.pendingImage,row.imageBusy];
function orderedRecap(row:BookendRow):{headline:string;steps:string[]}|null {
 // Only a creator-supplied explicit arrow sequence, and only a literal
 // question followed by the same terms exactly once in the stated answer.
 // The existing steps layout is a static visual recap, not a timed quiz.
 if(!row.headline.includes("→")||negated(row.narration))return null;
 const steps=row.headline.split("→").map(s=>s.trim());
 if(steps.length<2||steps.length>4||steps.some(s=>!text(s,24)||! /^[\p{L}\p{N}]+(?:[ -][\p{L}\p{N}]+){0,2}$/u.test(s)))return null;
 const sentences=classicLocalSentences(row.narration);
 if(sentences.length!==2||!sentences[0].endsWith("?")||!text(sentences[0],44)||sentences[1].endsWith("?"))return null;
 const answer=words(sentences[1]);let end=0;
 for(const label of steps){
   const needle=words(label),starts=answer.flatMap((_,i)=>needle.every((word,j)=>answer[i+j]===word)?[i]:[]);
   if(starts.length!==1||starts[0]<end)return null;
   end=starts[0]+needle.length;
 }
 return {headline:sentences[0],steps};
}
export function suggestBookends(rows:readonly BookendRow[],ctx:BookendContext):BookendChoice[] {
 if(!contextEligible(ctx)||rows.length<8||rows.length>10||rows.some(r=>r.imageBusy||r.presentation==="diagram-focus-v1")||rows.some(r=>!Number.isSafeInteger(r.key))||new Set(rows.map(r=>r.key)).size!==rows.length)return [];
 const out:BookendChoice[]=[];
 for(const targetIndex of [0,rows.length-1]){
   const target=rows[targetIndex];if(!vacant(target)||negated(target.headline+" "+target.narration))continue;
   const targetTerms=new Set(terms(target.headline+" "+target.narration));
   const nearby=rows[targetIndex===0?1:rows.length-2]?.image;
   const candidates:{choice:PhotoChoice;score:number}[]=[];
   rows.forEach((source,sourceIndex)=>{
     // Do not repeat the next/previous image immediately or recommend a
     // pending, cropped or unrelated source. Review actual pixels explicitly.
     if(sourceIndex<=0||sourceIndex>=rows.length-1||Math.abs(sourceIndex-targetIndex)<2||
       source.layout!=="photo"||!source.image||source.pendingImage||source.imageBusy||source.fit!=="contain"||
       source.image.assetId===nearby?.assetId||source.image.contentHash===nearby?.contentHash||!exactImage(source.image)||
       negated(source.headline+" "+source.narration)||!text(source.narration,250)||!text(source.headline,80))return;
     const h=terms(source.headline).filter(t=>targetTerms.has(t));
     const n=terms(source.narration).filter(t=>targetTerms.has(t)&&!h.includes(t));
     const shared=[...h,...n];if(!shared.length)return;
     const role=(["landscape-detail-v1","portrait-detail-v1"] as const).find(role=>photoEditorialEligible(role,{...ctx,layout:"photo",headline:target.headline,fit:"contain",image:source.image}));
     if(!role)return;
     const id=JSON.stringify([ctx,identity(target),identity(source),targetIndex,sourceIndex,nearby?.assetId,nearby?.contentHash,role]);
     candidates.push({choice:{kind:"photo",id,targetKey:target.key,sourceKey:source.key,sourceIndex,asset:source.image,role,terms:shared.slice(0,4),sourceHeadline:source.headline},score:3*h.length+n.length});
   });
   candidates.sort((a,b)=>b.score-a.score||a.choice.sourceIndex-b.choice.sourceIndex);
   const seen=new Set<string>();
   for(const {choice} of candidates){
     if(seen.has(choice.asset.contentHash))continue;
     seen.add(choice.asset.contentHash);out.push(choice);if(seen.size===2)break;
   }
   if(targetIndex===rows.length-1){
     const recap=orderedRecap(target);
     if(recap)out.push({kind:"recap",id:JSON.stringify([ctx,identity(target),targetIndex]),targetKey:target.key,...recap});
   }
 }
 return out;
}
/** Apply only the exact current choice, after the creator explicitly selects
 * it. No narration, durations, image rights, or other rows are changed. */
export function applyBookendChoice<T extends BookendRow>(rows:readonly T[],ctx:BookendContext,id:string):T[]|null {
 const choice=suggestBookends(rows,ctx).find(c=>c.id===id);if(!choice)return null;
 return rows.map(row=>row.key!==choice.targetKey?row:choice.kind==="photo"
   ?{...row,layout:"photo",image:choice.asset,pendingImage:null,fit:"contain",presentation:choice.role}
   :{...row,layout:"steps",headline:choice.headline,steps:[...choice.steps]});
}
