import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sanitizeSlideSpec } from "./slides";
import {inspectPhotoSignalSource,validPhotoSignalSelection,type PhotoSignalSelection} from "./authored-photo-signal";
import { inspectGuidedFlowSource } from "./authored-guided-flow-plan";
import { classicLocalSentences } from "./native-classic-contract";
import { isLocalNarrationVoiceId } from "./studio-catalogs";
import { canonicalStringify } from "./canonical";
import { diagramFocusEligible,isAuthoredPhotoEditorialRole,isLandscapePhotoSignalRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,authoredCaptionAppearance,CINEMATIC_CAPTION_APPEARANCE,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_NARRATED_MIN_MS,AUTHORED_SHORT_NARRATED_MIN_MS } from "./authored-slides-contract";
import type { AuthoredSlideInput,AuthoredSlidesDeck,AuthoredSlideImageRequest,AuthoredSlideImageBinding,AuthoredSlideImageRow,AuthoredSlideMusicControls,AuthoredSlideMusicTrackBinding,AuthoredPhotoEditorialRole } from "./authored-slides-contract";
export class AuthoredSlidesError extends Error { constructor(readonly status:number,message:string){super(message);} }
export const refuse=(message:string,status=400):never=>{throw new AuthoredSlidesError(status,message);};
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
export const obj=(v:unknown):Record<string,unknown>=>{
  if(!v||typeof v!=="object"||Array.isArray(v))return refuse("Expected an authored deck object");
  return v as Record<string,unknown>;
};
export const exact=(r:Record<string,unknown>,keys:string[])=>{if(Object.keys(r).some(k=>!keys.includes(k)))refuse("Unknown authored slide field");};
const txt=(v:unknown,n:number,label:string)=>{
  if(typeof v!=="string"||!v.trim()||v.trim().length>n||/[\u0000-\u001f\u007f]/.test(v))return refuse(label+" is missing, too long or invalid");
  return v.trim().replace(/\s+/g," ");
};
export const hex=/^[a-f0-9]{64}$/;
export function parseAuthoredImageRequest(raw:unknown):AuthoredSlideImageRequest {
 const r=obj(raw);exact(r,["assetId","fit"]);
 if(typeof r.assetId!=="string"||!/^[a-zA-Z0-9_-]{1,128}$/.test(r.assetId)||r.fit!=="contain"&&r.fit!=="cover")return refuse("Invalid authored image reference or fit");
 return {assetId:r.assetId,fit:r.fit};
}
export function requestedAuthoredImages(raw:unknown):{sceneRef:string;request:AuthoredSlideImageRequest}[]{
 const r=obj(raw),narrated=typeof r.voice==="string"&&isLocalNarrationVoiceId(r.voice);if(!Array.isArray(r.rows)||r.rows.length<(narrated?8:3)||r.rows.length>(narrated?10:7))return refuse(narrated?"Author 8–10 narrated slides":"Author 3–7 slides");
 return r.rows.flatMap((row,i)=>{const v=obj(row);return v.image===undefined?[]:[{sceneRef:"s"+(i+1),request:parseAuthoredImageRequest(v.image)}];});
}
export function validateAuthoredImageBinding(raw:unknown):AuthoredSlideImageBinding{
 const r=obj(raw);exact(r,["assetId","fit","contentHash","width","height","bytes","licenseLabel","licenseUrl","sourcePageUrl","attributionText","rightsFingerprint"]);
 const request=parseAuthoredImageRequest({assetId:r.assetId,fit:r.fit});
 if(typeof r.contentHash!=="string"||!hex.test(r.contentHash)||typeof r.rightsFingerprint!=="string"||!hex.test(r.rightsFingerprint)||
    typeof r.width!=="number"||!Number.isInteger(r.width)||r.width<1||r.width>8192||
    typeof r.height!=="number"||!Number.isInteger(r.height)||r.height<1||r.height>8192||r.width*r.height>56_000_000||
    typeof r.bytes!=="number"||!Number.isSafeInteger(r.bytes)||r.bytes<1||r.bytes>24*1024*1024||
    typeof r.licenseLabel!=="string"||!r.licenseLabel.trim()||r.licenseLabel.length>160||
    typeof r.attributionText!=="string"||!r.attributionText.trim()||r.attributionText.length>2000)return refuse("Invalid authored image metadata",409);
 for(const url of [r.licenseUrl,r.sourcePageUrl])if(url!==null){
   if(typeof url!=="string"||url.length>2000)return refuse("Invalid authored image URL",409);
   try{const parsed=new URL(url);if(parsed.protocol!=="https:"||parsed.username||parsed.password)return refuse("Invalid authored image URL",409);}catch{return refuse("Invalid authored image URL",409);}
 }
 return {...request,contentHash:r.contentHash,width:r.width,height:r.height,bytes:r.bytes,licenseLabel:r.licenseLabel,licenseUrl:r.licenseUrl as string|null,sourcePageUrl:r.sourcePageUrl as string|null,attributionText:r.attributionText,rightsFingerprint:r.rightsFingerprint};
}
/** Client input controls and server-only immutable track stamp. No raw key,
 * provider selection or caller-supplied rights metadata is accepted. */
export function parseAuthoredMusicControls(raw:unknown):AuthoredSlideMusicControls{
 const r=obj(raw);exact(r,["trackId","gain","fadeInSec","fadeOutSec","duckIntensity"]);
 const bound=(v:unknown,min:number,max:number)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
 if(typeof r.trackId!=="string"||!/^om-[a-f0-9]{64}$/.test(r.trackId)||!bound(r.gain,.01,.3)||!bound(r.fadeInSec,0,10)||!bound(r.fadeOutSec,0,10)||!["off","subtle","standard","strong"].includes(String(r.duckIntensity)))return refuse("Select one approved V3 track, gain .01–.30, fades 0–10s, and valid ducking");
 return {trackId:r.trackId,gain:r.gain as number,fadeInSec:r.fadeInSec as number,fadeOutSec:r.fadeOutSec as number,duckIntensity:r.duckIntensity as AuthoredSlideMusicControls["duckIntensity"]};
}
export function validateAuthoredMusicTrackBinding(raw:unknown):AuthoredSlideMusicTrackBinding{
 const r=obj(raw);exact(r,["trackId","trackHash","rightsFingerprint","name","licenseType","licenseUrl","attributionText","sourceSamples"]);
 if(typeof r.trackId!=="string"||!/^om-[a-f0-9]{64}$/.test(r.trackId)||typeof r.trackHash!=="string"||!hex.test(r.trackHash)||typeof r.rightsFingerprint!=="string"||!hex.test(r.rightsFingerprint)||typeof r.name!=="string"||!r.name.trim()||r.name.length>256||r.licenseType!=="Ibismuh Studio Original"||r.licenseUrl!==null&&typeof r.licenseUrl!=="string"||r.attributionText!==null&&typeof r.attributionText!=="string"||!Number.isSafeInteger(r.sourceSamples)||Number(r.sourceSamples)<=0)return refuse("Invalid approved music source stamp",409);
 return {trackId:r.trackId,trackHash:r.trackHash,rightsFingerprint:r.rightsFingerprint,name:r.name,licenseType:r.licenseType,licenseUrl:r.licenseUrl as string|null,attributionText:r.attributionText as string|null,sourceSamples:Number(r.sourceSamples)};
}
/** Server-only bindings are resolved by the tenant catalog before compilation;
 * the user supplies exactly assetId + fit, never source metadata or paths. */
export function authorSlides(raw:unknown,bindings:ReadonlyMap<string,AuthoredSlideImageBinding>=new Map(),musicBinding?:AuthoredSlideMusicTrackBinding):{topic:string;deck:AuthoredSlidesDeck}{
 const input=obj(raw);exact(input,["topic","rows","aspect","voice","captions","music","captionProfile","captionAppearance","durationProfile"]);
 const captionProfile=input.captionProfile??null;if(captionProfile!==null&&captionProfile!=="balanced-readable-v1")return refuse("Unknown measured caption pacing profile");
 const captionAppearance=input.captionAppearance??null;if(captionAppearance!==null&&captionAppearance!==CINEMATIC_CAPTION_APPEARANCE)return refuse("Unknown authored caption appearance");
 const durationProfile=input.durationProfile??null;if(durationProfile!==null&&durationProfile!==SHORT_NARRATED_DURATION_PROFILE)return refuse("Unknown authored duration profile");
 const voice=input.voice;
 if(voice!==undefined&&(typeof voice!=="string"||!isLocalNarrationVoiceId(voice)))return refuse("Select an approved local narration voice");
 const narrated=typeof voice==="string"&&isLocalNarrationVoiceId(voice);
 const controls=input.music===undefined||input.music===null?null:parseAuthoredMusicControls(input.music);
 if(controls&&!narrated||!!controls!==!!musicBinding)return refuse("Music requires an explicit narrated deck and verified source",409);
 if(durationProfile&&(!narrated||input.captions!==true||input.aspect!=="16:9"||controls))return refuse("Short narrated timing requires captioned landscape local narration without music");
 if(input.captions!==undefined&&typeof input.captions!=="boolean"||input.captions===true&&!narrated)return refuse("Captions require explicit local narrated deck");
 // Missing/explicit portrait is the historical representation. Only an
 // explicit landscape choice creates a different immutable version.
 if(input.aspect!==undefined&&input.aspect!=="9:16"&&input.aspect!=="16:9")return refuse("Unsupported authored deck aspect");
 const topic=txt(input.topic,180,"Topic"),data=input.rows;
 if(!Array.isArray(data)||data.length<(narrated?8:3)||data.length>(narrated?10:7))return refuse(narrated?"Author 8–10 narrated slides":"Author 3–7 slides");
 let total=0,images=0;
 const focusScenes=new Set<string>(),guidedScenes=new Set<string>(),photoSignals=new Map<string,PhotoSignalSelection>();
 const editorialScenes=new Map<string,AuthoredPhotoEditorialRole>();
 const rows:(AuthoredSlideImageRow&{narration?:string})[]=data.map((entry,i)=>{
   const r=obj(entry);exact(r,["durationMs","layout","headline","steps","bars","source","image","presentation","photoSignal",...(narrated?["narration"]:[])]);
   const durationMs=r.durationMs,layout=r.layout;
   if(typeof durationMs!=="number"||!Number.isInteger(durationMs)||durationMs%1000!==0||durationMs<(narrated?6000:2000)||durationMs>(narrated?12000:8000))return refuse(narrated?"Narrated slide duration must be 6–12 whole seconds":"Slide duration must be 2–8 whole seconds");
   total+=durationMs;
   if(!["statement","steps","bars","photo"].includes(String(layout))||i===0&&layout!=="statement"&&layout!=="photo")return refuse("First slide must be a statement or a photo hero");
   const sceneRef="s"+(i+1);
   let image:AuthoredSlideImageBinding|undefined;
   if(r.image!==undefined){
     if(layout!=="photo"&&layout!=="steps")return refuse("An image is only supported on photo or steps slides");
     const requested=parseAuthoredImageRequest(r.image),bound=bindings.get(sceneRef);
     if(!bound)return refuse("Verified tenant image binding required",409);
     image=validateAuthoredImageBinding(bound);
     if(image.assetId!==requested.assetId||image.fit!==requested.fit)return refuse("Authored image reference differs from verified binding",409);
     images++;
   }
   if(layout==="photo"&&!image)return refuse("A photo hero requires a verified image");
   if(bindings.has(sceneRef)!==!!image)return refuse("Unexpected authored image binding",409);
   const headline=txt(r.headline,80,"Headline");
   if(r.presentation!==undefined){
     if(r.presentation==="diagram-focus-v1"){
       if(!image||!diagramFocusEligible({aspect:input.aspect==="16:9"?"16:9":"9:16",narrated,layout:String(layout),headline,fit:image.fit,image}))return refuse("Diagram focus requires a silent landscape photo, contain fit, near-landscape verified image and concise title; turn it off explicitly to change format");
       focusScenes.add(sceneRef);
     }else if(r.presentation==="guided-flow-v1"){
       if(!narrated||input.captions!==true||input.aspect!=="16:9"||controls||layout!=="steps"||image||headline.length>44)return refuse("Guided process requires a captioned landscape, no music or slide image, and a concise steps title");
       guidedScenes.add(sceneRef);
     }else{
       if(!isAuthoredPhotoEditorialRole(r.presentation)||!image||!photoEditorialEligible(r.presentation,{aspect:input.aspect==="16:9"?"16:9":"9:16",narrated,captions:input.captions===true,music:!!controls,layout:String(layout),headline,fit:image.fit,image}))return refuse("Photo editorial presentation requires an eligible contained photo, concise title, landscape output, and silent or captioned local narration without music");
       editorialScenes.set(sceneRef,r.presentation);
     }
   }
   const specRaw:Record<string,unknown>={layout,headline,accent:"blue",useImage:!!image};
   if(layout==="steps"){
     if(r.bars!==undefined||r.source!==undefined)return refuse("Unexpected steps fields");
     if(!Array.isArray(r.steps)||r.steps.length<2||r.steps.length>4)return refuse("Enter 2–4 steps");
     specRaw.steps=r.steps.map((s,k)=>({label:txt(s,32,"Step"),n:String(k+1).padStart(2,"0")}));
   }else if(layout==="bars"){
     if(r.steps!==undefined)return refuse("Unexpected bars fields");
     if(!Array.isArray(r.bars)||r.bars.length<2||r.bars.length>4)return refuse("Enter 2–4 bars");
     const bars=r.bars.map(b=>{const row=obj(b);exact(row,["label","value"]);const v=row.value;if(typeof v!=="number"||!Number.isFinite(v)||v<=0||String(v).length>14||String(v).includes("e"))return refuse("Bar values must be positive bounded decimal numbers");return {label:txt(row.label,28,"Bar label"),value:v};});
     const max=Math.max(...bars.map(b=>b.value));
     if(bars.some(b=>b.value/max<0.04))return refuse("Smallest bar must be at least 4% of maximum (no visually misleading clamping)");
     specRaw.number=String(max);specRaw.subLabel="Maximum entered value";specRaw.bars=bars.map(b=>({label:b.label,valueText:String(b.value),weight:b.value/max,highlight:false}));
     specRaw.source=r.source===undefined?"Creator-entered values (not independently verified)":txt(r.source,80,"Source");
   }else if(r.steps!==undefined||r.bars!==undefined||r.source!==undefined)return refuse("Unexpected statement fields");
   const spec=sanitizeSlideSpec(specRaw),narration=narrated?txt(r.narration,250,"Narration"):undefined;
   if(guidedScenes.has(sceneRef)){
     if(narration===undefined)return refuse("Guided narration required");
     const guided=inspectGuidedFlowSource({labels:spec.steps.map(s=>s.label),narration,sentences:classicLocalSentences(narration),durationMs});
     if(!guided.ok)return refuse(sceneRef+": "+guided.reason);
   }
   if(r.photoSignal!==undefined){
     if(!narration||!image||!narrated||input.captions!==true||input.aspect!=="16:9"||controls||!isLandscapePhotoSignalRole(r.presentation)||!validPhotoSignalSelection(r.photoSignal))return refuse("A reviewed photo highlight requires a captioned landscape editorial photo and local narration");
     const review=inspectPhotoSignalSource(r.photoSignal,image.contentHash,narration);if(!review.ok)return refuse(sceneRef+": "+review.reason);
     photoSignals.set(sceneRef,{assetSha256:r.photoSignal.assetSha256,label:r.photoSignal.label,sentenceIndex:r.photoSignal.sentenceIndex,region:{...r.photoSignal.region}});
   }
   return {sceneRef,durationMs,spec,...(image?{image}:{}),...(narration!==undefined?{narration}:{})};
 });
 const minMs=durationProfile?AUTHORED_SHORT_NARRATED_MIN_MS:AUTHORED_NARRATED_MIN_MS;
 if(narrated?(total<minMs||total>90_000):total>30_000)return refuse(narrated?`Narrated deck duration must be ${minMs/1000}–90 seconds`:"Deck duration exceeds 30 seconds");
 if(bindings.size!==images)return refuse("Unexpected authored image binding",409);
 if(captionProfile&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!=="16:9"||controls))return refuse("Balanced captions require captioned landscape photo editorial Slides without music; turn off the profile to change format");
 if(captionAppearance&&(!(editorialScenes.size||guidedScenes.size)||!narrated||input.captions!==true||input.aspect!=="16:9"||controls))return refuse("Cinematic captions require captioned landscape editorial or guided Slides without music");
 if(photoSignals.size){
   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!=="16:9")return refuse("Reviewed photo highlights require captioned landscape narration without music");
   const signalRows=rows.map(r=>({...r,narration:r.narration??refuse("Narration required"),...(guidedScenes.has(r.sceneRef)?{presentation:"guided-flow-v1" as const}:editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{}),...(photoSignals.has(r.sceneRef)?{photoSignal:photoSignals.get(r.sceneRef)}:{})}));
   const body={version:11 as const,audioMode:"narrated-captioned" as const,aspect:"16:9" as const,voice,captionMode:"burned" as const,...(captionProfile?{captionProfile:"balanced-readable-v1" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:signalRows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(guidedScenes.size){
   if(!narrated||focusScenes.size||controls||input.captions!==true||input.aspect!=="16:9")return refuse("Guided process requires captioned landscape narration and cannot share silent focus or soundtrack recipes");
   const guidedRows=rows.map(r=>({...r,narration:r.narration??refuse("Narration required"),...(guidedScenes.has(r.sceneRef)?{presentation:"guided-flow-v1" as const}:editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{})}));
   const body={version:10 as const,audioMode:"narrated-captioned" as const,aspect:"16:9" as const,voice,captionMode:"burned" as const,...(captionProfile?{captionProfile:"balanced-readable-v1" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:guidedRows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(editorialScenes.size){
   if(focusScenes.size)return refuse("Diagram focus and editorial photo roles cannot share a deck; explicitly reset one recipe");
   const editorialRows=rows.map(r=>({...r,...(editorialScenes.has(r.sceneRef)?{presentation:editorialScenes.get(r.sceneRef)}:{})}));
   if(narrated){
     const body={version:9 as const,audioMode:"narrated-captioned" as const,aspect:"16:9" as const,voice,captionMode:"burned" as const,...(captionProfile?{captionProfile:"balanced-readable-v1" as const}:{}),...(captionAppearance?{captionAppearance}:{}),...(durationProfile?{durationProfile}:{}),rows:editorialRows.map(r=>({...r,narration:r.narration??refuse("Narration required")}))};
     return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
   }
   const body={version:9 as const,audioMode:"silent" as const,aspect:"16:9" as const,rows:editorialRows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(narrated&&controls&&musicBinding){
   const track=validateAuthoredMusicTrackBinding(musicBinding);
   if(track.trackId!==controls.trackId||track.sourceSamples<total*48)return refuse("Approved V3 music is shorter than the authored program or mismatched",409);
   const body={version:6 as const,aspect:input.aspect==="16:9"?"16:9" as const:"9:16" as const,voice,captionMode:input.captions===true?"burned" as const:"clean" as const,music:{...controls,serverBoundTrack:track},rows:rows.map(r=>({...r,narration:r.narration??refuse("Narration required")}))};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(narrated&&input.captions===true){
   const body={version:5 as const,aspect:input.aspect==="16:9"?"16:9" as const:"9:16" as const,voice,captionMode:"burned" as const,...(durationProfile?{durationProfile}:{}),rows:rows.map(r=>({...r,narration:r.narration??refuse("Narration required")}))};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(narrated){
   const body={version:4 as const,aspect:input.aspect==="16:9"?"16:9" as const:"9:16" as const,voice,rows:rows.map(r=>({...r,narration:r.narration??refuse("Narration required")}))};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(focusScenes.size){
   const body={version:8 as const,aspect:"16:9" as const,rows:rows.map(r=>({...r,...(focusScenes.has(r.sceneRef)?{presentation:"diagram-focus-v1" as const}:{})}))};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 if(images){
   const body={version:3 as const,aspect:input.aspect==="16:9"?"16:9" as const:"9:16" as const,rows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 // The no-image path keeps the historical row shape and byte identity.
 const legacyRows=rows.map(({sceneRef,durationMs,spec})=>({sceneRef,durationMs,spec}));
 if(input.aspect==="16:9"){
   const body={version:2 as const,aspect:"16:9" as const,rows:legacyRows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 const body={version:1 as const,rows:legacyRows};
 return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
}
export function readAuthoredSlidesDeck(raw:string):AuthoredSlidesDeck {
 let deck:AuthoredSlidesDeck;try{deck=JSON.parse(raw);}catch{return refuse("Corrupt authored deck",409);}
 if(!deck||(deck.version!==1&&deck.version!==2&&deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)||(deck.version===2||deck.version===8||deck.version===9||deck.version===10||deck.version===11)&&deck.aspect!=="16:9"||(deck.version===3||deck.version===4||deck.version===5||deck.version===6)&&deck.aspect!=="16:9"&&deck.aspect!=="9:16"||!Array.isArray(deck.rows)||typeof deck.fingerprint!=="string"||!hex.test(deck.fingerprint))return refuse("Corrupt authored deck",409);
 // Exact version shape: version 1 must never acquire a canvas key.
 if((deck.version===10||deck.version===11)&&deck.audioMode!=="narrated-captioned")return refuse("Invalid guided audio mode",409);
 if(deck.version===9&&deck.audioMode!=="silent"&&deck.audioMode!=="narrated-captioned")return refuse("Invalid editorial audio mode",409);
 if(Object.keys(deck).some(k=>!((deck.version===9||deck.version===10||deck.version===11)?(deck.audioMode==="silent"?["version","audioMode","aspect","rows","fingerprint"]:["version","audioMode","aspect","voice","captionMode","captionProfile","captionAppearance","durationProfile","rows","fingerprint"]):deck.version===6?["version","aspect","voice","captionMode","music","rows","fingerprint"]:deck.version===5?["version","aspect","voice","captionMode","durationProfile","rows","fingerprint"]:deck.version===4?["version","aspect","voice","rows","fingerprint"]:deck.version!==1?["version","aspect","rows","fingerprint"]:["version","rows","fingerprint"]).includes(k)))return refuse("Unknown authored deck field",409);
 // Reconstruct original author input, revalidate complete normalized spec.
 const bindings=new Map<string,AuthoredSlideImageBinding>();
 const rows:AuthoredSlideInput[]=deck.rows.map(r=>{
   const s=r.spec;
   if(!s||!["statement","steps","bars","photo"].includes(s.layout))return refuse("Invalid deck layout",409);
   if(r.image!==undefined){
     if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)return refuse("Legacy deck cannot carry an image",409);
     bindings.set(r.sceneRef,validateAuthoredImageBinding(r.image));
   }
   if(r.presentation!==undefined&&(deck.version===8?r.presentation!=="diagram-focus-v1":deck.version===9?!isAuthoredPhotoEditorialRole(r.presentation):(deck.version===10||deck.version===11)?r.presentation!=="guided-flow-v1"&&!isAuthoredPhotoEditorialRole(r.presentation):true))return refuse("Historical or mismatched deck cannot carry a photo presentation",409);
   return {durationMs:r.durationMs,layout:s.layout as AuthoredSlideInput["layout"],headline:s.headline,
    ...(r.presentation!==undefined?{presentation:r.presentation}:{}),
    ...(r.photoSignal!==undefined?{photoSignal:r.photoSignal}:{}),
    ...(r.image?{image:{assetId:r.image.assetId,fit:r.image.fit}}:{}),
    ...("narration" in r?{narration:r.narration}:{}),
    ...(s.layout==="steps"?{steps:s.steps.map(x=>x.label)}:{}),
    ...(s.layout==="bars"?{bars:s.bars.map(x=>({label:x.label,value:Number(x.valueText)})),source:s.source??""}:{})};
 });
 const expected=authorSlides({topic:"Verification",rows,...(deck.version!==1?{aspect:deck.aspect}:{}),...(isAuthoredNarratedDeck(deck)?{voice:deck.voice}:{}) ,...(isAuthoredCaptionedDeck(deck)?{captions:true}:{}),...((deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode==="narrated-captioned"&&deck.captionProfile!==undefined?{captionProfile:deck.captionProfile}:{}),...(authoredCaptionAppearance(deck)?{captionAppearance:authoredCaptionAppearance(deck)}:{}),...(authoredDurationProfile(deck)?{durationProfile:authoredDurationProfile(deck)}:{}),...(deck.version===6?{music:{trackId:deck.music.trackId,gain:deck.music.gain,fadeInSec:deck.music.fadeInSec,fadeOutSec:deck.music.fadeOutSec,duckIntensity:deck.music.duckIntensity}}:{})},bindings,deck.version===6?deck.music.serverBoundTrack:undefined).deck;
 if(!isDeepStrictEqual(expected,deck))return refuse("Authored deck fingerprint or normalized content changed",409);
 return deck;
}
