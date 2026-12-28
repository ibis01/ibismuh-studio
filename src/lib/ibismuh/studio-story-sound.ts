// SND01 — explicit tenant-owned original wind/rain, never a provider or
// legacy auto-sound fallback. Immutable receipts bind exact program samples.
import { createHash, randomUUID } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { copyFile,lstat,mkdtemp,rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { MediaAsset,StudioProject } from "@prisma/client";
import { db } from "./tenant-db";
import { assertCtx,orgId } from "./tenant";
import { materialize,putFromPath,remove,stat as storageStat } from "./storage";
import { canonicalStringify,sha256Hex } from "./canonical";
import { audioReceiptHash,parseAudioReceipt } from "./audio-receipt";
import { narrationReceiptMatchesVoice } from "./providers/story-local-tts";
import { parsePlanEnvelope } from "./plan-envelope";
import { parseLaneDoc,loadProjectRow,safeAssetPath,HttpError,ACTIVE_JOB_STATES } from "./dto-mappers";
import { storyBoundaryClock } from "./story-boundary";
import { storyVideoAllowedForPolicy,verifiedStoryVideo } from "./story-asset-catalog";
import { renderOriginalStoryAmbience } from "./ambience";
import { runProcess } from "./proc";
import { STUDIO_SOUND_CATALOG,STUDIO_SOUND_OFF,STUDIO_SOUND_RATE,STUDIO_SOUND_MAX_GAIN,STUDIO_SOUND_SOURCE_SAMPLES,isStudioSoundKind,type StudioStorySoundControls,type StudioSoundCue,type StudioSoundKind,type StudioStorySoundRegion,type StudioStorySoundState,type BoundStudioSoundCue } from "./studio-sound-contract";
import type { StudioAmbienceCue } from "./studio-audio-mix";

type Tx=Parameters<Parameters<typeof db.$transaction>[0]>[0];
const HASH=/^[a-f0-9]{64}$/;
const RECIPE="story-original-ambience-v1",PROVIDER="local-original-ambience";
const SOURCE_URL="https://github.com/ibis01/ibismuh-studio/blob/ea1680043545550ac6b0f2b7f3666f6b38e142e9/src/lib/ibismuh/ambience.ts";
const LICENSE="Ibismuh Studio original procedural ambience — platform-owned";
const MAX_SOUND_BYTES=12*1024*1024, MAX_INPUT_BYTES=200*1024*1024;
type SourceReceipt={kind:StudioSoundKind;assetId:string;hash:string;bytes:number;sourceSamples:number;rightsFingerprint:string};
type VisualReceipt={sceneRef:string;assetId:string;catalogId:string;hash:string;rightsFingerprint:string};
export interface ApprovedStorySound {
  version:1;
  mode:"scenes";
  cues:StudioSoundCue[];
  compiledCues:BoundStudioSoundCue[];
  sources:SourceReceipt[];
  visuals:VisualReceipt[];
  projectId:string;
  organizationId:string;
  approvedBy:string;
  planRevisionId:string;
  planFingerprint:string;
  receiptHash:string;
  narrationHash:string;
  durationMs:number;
  policy:"standard";
  fingerprint:string;
}
const fail=(message:string,status=409):never=>{throw new HttpError(status,message);};
function allowed(project:StudioProject):boolean {
  try{const p=JSON.parse(project.briefJson).contentPolicy;return project.lane==="story"&&(p===undefined||p===null||p==="standard");}catch{return false;}
}
function exactCue(raw:unknown):StudioSoundCue{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail("invalid Story ambience cue",400);
  const c=raw as Record<string,unknown>;
  if(typeof c.sceneRef!=="string"||!c.sceneRef||c.sceneRef.length>128||!isStudioSoundKind(c.kind)||typeof c.gain!=="number"||!Number.isFinite(c.gain)||c.gain<=0||c.gain>STUDIO_SOUND_MAX_GAIN||Number(c.gain.toFixed(6))!==c.gain)
    return fail("invalid Story ambience scene, kind or gain",400);
  return{sceneRef:c.sceneRef,kind:c.kind,gain:c.gain};
}
export function validateStudioSoundControls(raw:unknown):StudioStorySoundControls {
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return fail("invalid Story sound controls",400);
  const c=raw as Record<string,unknown>;
  if(c.mode==="off"){
    if(c.cues!==undefined&&(!Array.isArray(c.cues)||c.cues.length))return fail("off does not accept ambience cues",400);
    return{mode:"off",cues:[],...(typeof c.expectedPlanRevisionId==="string"?{expectedPlanRevisionId:c.expectedPlanRevisionId}:{}),...(typeof c.expectedPlanFingerprint==="string"?{expectedPlanFingerprint:c.expectedPlanFingerprint}:{})};
  }
  if(c.mode!=="scenes"||typeof c.expectedPlanRevisionId!=="string"||!c.expectedPlanRevisionId||typeof c.expectedPlanFingerprint!=="string"||!HASH.test(c.expectedPlanFingerprint)||!Array.isArray(c.cues)||!c.cues.length||c.cues.length>60)
    return fail("explicit scene ambience and current plan identity required",400);
  const cues=c.cues.map(exactCue);
  if(new Set(cues.map(x=>x.sceneRef)).size!==cues.length)return fail("duplicate Story ambience scene",400);
  return{mode:"scenes",expectedPlanRevisionId:c.expectedPlanRevisionId,expectedPlanFingerprint:c.expectedPlanFingerprint,cues};
}
export function parseApprovedSound(value:string|null|undefined):ApprovedStorySound|null {
  if(value===null||value===undefined)return null;
  try{
    const p=JSON.parse(value) as ApprovedStorySound,{fingerprint,...body}=p;
    if(p.version!==1||p.mode!=="scenes"||p.policy!=="standard"||!HASH.test(fingerprint)||sha256Hex(canonicalStringify(body))!==fingerprint||
      !Array.isArray(p.cues)||!p.cues.length||p.cues.length>60||new Set(p.cues.map(c=>exactCue(c).sceneRef)).size!==p.cues.length||
      !Array.isArray(p.compiledCues)||p.compiledCues.length!==p.cues.length||!Array.isArray(p.sources)||!p.sources.length||p.sources.length>2||!Array.isArray(p.visuals)||p.visuals.length!==p.cues.length||
      ![p.projectId,p.organizationId,p.approvedBy,p.planRevisionId].every(x=>typeof x==="string"&&x.length>0)||![p.planFingerprint,p.receiptHash,p.narrationHash].every(x=>HASH.test(x))||!Number.isSafeInteger(p.durationMs)||p.durationMs<=0||p.durationMs>600000)
      return fail("stored sound approval is invalid");
    return p;
  }catch(e){if(e instanceof HttpError)throw e;return fail("stored sound approval is invalid");}
}
function rights(a:MediaAsset):string{
  return sha256Hex(canonicalStringify({id:a.id,organizationId:a.organizationId,kind:a.kind,sourceKind:a.sourceKind,provider:a.provider,providerAssetId:a.providerAssetId,storageKey:a.storageKey,hash:a.contentHash,bytes:a.bytes,durationMs:a.durationMs,
    licenseLabel:a.licenseLabel,licenseUrl:a.licenseUrl,licenseVersion:a.licenseVersion,sourcePageUrl:a.sourcePageUrl,rightsStatus:a.rightsStatus,rightsReviewedAt:a.rightsReviewedAt?.toISOString()??null,rightsReviewedBy:a.rightsReviewedBy,attributionRequired:a.attributionRequired,attributionText:a.attributionText,verificationStatus:a.verificationStatus,verificationJson:a.verificationJson,requestJson:a.requestJson}));
}
async function fileHash(file:string,max:number,expectedSize?:number):Promise<{hash:string;bytes:number}>{
  const info=await lstat(file).catch(()=>null);
  if(!info?.isFile()||info.size<1||info.size>max||(expectedSize!==undefined&&info.size!==expectedSize))return fail("approved Story sound or media file missing or changed");
  let bytes=0;const h=createHash("sha256");
  for await(const chunk of createReadStream(/*turbopackIgnore: true*/file)){bytes+=(chunk as Buffer).length;if(bytes>max)fail("approved media exceeds verification bound");h.update(chunk as Buffer);}
  if(bytes!==info.size)return fail("approved media file changed during verification");
  return{hash:h.digest("hex"),bytes};
}
async function materializeChecked(key:string,hash:string,bytes:number,max:number):Promise<string>{
  const info=await storageStat(key);
  if(!info||info.size!==bytes||bytes>max)return fail("approved Story sound or visual bytes changed or unavailable");
  const file=await materialize(key);
  if((await fileHash(file,max,bytes)).hash!==hash)return fail("approved Story sound or visual bytes changed");
  return file;
}
async function exactSourceProbe(file:string):Promise<void>{
  const {stdout}=await runProcess("ffprobe",["-v","error","-protocol_whitelist","file,pipe","-show_entries","stream=codec_type,codec_name,sample_rate,channels,duration_ts,time_base","-of","json",file],{timeoutMs:30000,label:"original ambience verification"});
  const streams=(JSON.parse(stdout) as {streams?:{codec_type?:string;codec_name?:string;sample_rate?:string;channels?:number;duration_ts?:number;time_base?:string}[]}).streams;
  if(!streams||streams.length!==1||streams[0].codec_type!=="audio"||streams[0].codec_name!=="pcm_s16le"||Number(streams[0].sample_rate)!==STUDIO_SOUND_RATE||streams[0].channels!==2||Number(streams[0].duration_ts)!==STUDIO_SOUND_SOURCE_SAMPLES||streams[0].time_base!=="1/48000")
    fail("original ambience does not contain exact 60s stereo PCM samples");
}
function sourceIdentity(kind:StudioSoundKind):string{return RECIPE+":"+kind;}
function sourceReceipt(a:MediaAsset,kind:StudioSoundKind):SourceReceipt{
  if(a.organizationId!==orgId()||a.kind!=="audio"||a.sourceKind!=="generated"||a.provider!==PROVIDER||a.providerAssetId!==sourceIdentity(kind)||a.videoId!==null||a.licenseLabel!==LICENSE||a.sourcePageUrl!==SOURCE_URL||
    a.rightsStatus!=="approved"||a.verificationStatus!=="pass"||a.durationMs!==60000||!a.storageKey?.startsWith(`story-sound/${orgId()}/${kind}/`)||!a.contentHash||!HASH.test(a.contentHash)||a.bytes<=0||a.bytes>MAX_SOUND_BYTES)
    return fail("original Story sound source rights or verification unavailable; review required");
  return{kind,assetId:a.id,hash:a.contentHash,bytes:a.bytes,sourceSamples:STUDIO_SOUND_SOURCE_SAMPLES,rightsFingerprint:rights(a)};
}
async function sourceRow(tx:Tx,kind:StudioSoundKind):Promise<MediaAsset|null>{
  return tx.mediaAsset.findFirst({where:{organizationId:orgId(),kind:"audio",sourceKind:"generated",provider:PROVIDER,providerAssetId:sourceIdentity(kind),videoId:null},orderBy:{createdAt:"asc"}});
}
async function sourceFile(a:MediaAsset,kind:StudioSoundKind):Promise<string>{
  const r=sourceReceipt(a,kind);
  if(!a.storageKey)return fail("original Story sound storage missing");
  const file=await materializeChecked(a.storageKey,r.hash,r.bytes,MAX_SOUND_BYTES);await exactSourceProbe(file);return file;
}
// The ONLY generation entry is an explicit approval, never preview/worker.
async function approveSource(kind:StudioSoundKind):Promise<MediaAsset>{
  const existing=await sourceRow(db,kind);
  if(existing){await sourceFile(existing,kind);return existing;}
  const ctx=assertCtx("approve original Story ambience");
  const dir=await mkdtemp(path.join(os.tmpdir(),"story-ambience-"));
  let key:string|null=null,retained=false;
  try{
    const output=path.join(dir,kind+".wav");
    await renderOriginalStoryAmbience(kind,output);
    await exactSourceProbe(output);
    const actual=await fileHash(output,MAX_SOUND_BYTES);
    key=`story-sound/${orgId()}/${kind}/${actual.hash}-${randomUUID()}.wav`;
    await putFromPath(key,output);
    const {lockStudioAdmission}=await import("./studio-render-queue");
    const selected=await db.$transaction(async tx=>{
      await lockStudioAdmission(tx,orgId());
      const prior=await sourceRow(tx,kind);if(prior)return prior;
      return tx.mediaAsset.create({data:{organizationId:ctx.organizationId,kind:"audio",sourceKind:"generated",provider:PROVIDER,providerAssetId:sourceIdentity(kind),videoId:null,
        sourcePageUrl:SOURCE_URL,storageKey:key,contentHash:actual.hash,bytes:actual.bytes,durationMs:60000,licenseLabel:LICENSE,licenseUrl:SOURCE_URL,licenseVersion:RECIPE,
        attributionRequired:false,rightsStatus:"approved",rightsReviewedBy:ctx.userId,rightsReviewedAt:new Date(),verificationStatus:"pass",
        verificationJson:canonicalStringify({recipe:RECIPE,kind,codec:"pcm_s16le",sampleRate:STUDIO_SOUND_RATE,channels:2,sourceSamples:STUDIO_SOUND_SOURCE_SAMPLES,hash:actual.hash}),
        requestJson:canonicalStringify({recipe:RECIPE,kind,original:true,nonMusical:true})}});
    });
    retained=selected.storageKey===key;
    await sourceFile(selected,kind);return selected;
  }finally{
    // If the transaction outcome is uncertain, don't remove a possibly
    // published exact source. Check durable catalog reference first.
    if(key&&!retained){const known=await db.mediaAsset.findFirst({where:{organizationId:ctx.organizationId,storageKey:key},select:{id:true}}).catch(()=>({id:"unknown"}));if(!known)await remove(key).catch(()=>undefined);}
    await rm(dir,{recursive:true,force:true});
  }
}
async function currentNarration(tx:Tx,project:StudioProject,verifyBytes=false){
  const rev=await tx.planRevision.findFirst({where:{id:project.currentPlanRevisionId??"",projectId:project.id,organizationId:orgId()}});
  if(!rev)return fail("compile Story plan first");
  const plan=parsePlanEnvelope(rev.planJson),doc=parseLaneDoc(rev.laneDocJson);
  const row=await tx.audioReceiptRecord.findFirst({where:{projectId:project.id,organizationId:orgId()},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  if(!row?.narrationAssetId||!plan.audioReceipt||plan.narration.source==="estimate")return fail("generate measured Story narration first");
  const receipt=parseAudioReceipt(row.receiptJson);
  if(audioReceiptHash(receipt)!==audioReceiptHash(plan.audioReceipt)||receipt.sourceHash!==row.sourceHash||!narrationReceiptMatchesVoice(receipt,project.voice,plan.narration.text))return fail("measured Story narration is stale");
  const a=await tx.assetRecord.findFirst({where:{id:row.narrationAssetId,projectId:project.id,organizationId:orgId(),kind:"audio"}});
  if(!a||a.contentHash!==receipt.sourceHash)return fail("measured narration asset is missing or stale");
  let narrationPath:string|null=null;
  if(verifyBytes){
    const local=safeAssetPath(a.storageKey);narrationPath=existsSync(local)?local:await materialize(a.storageKey);
    if((await fileHash(narrationPath,MAX_INPUT_BYTES,a.bytes)).hash!==receipt.sourceHash)return fail("measured narration bytes changed");
  }
  const fps=plan.fps;if(!Number.isSafeInteger(fps)||fps<1||STUDIO_SOUND_RATE%fps!==0)return fail("Story ambience requires an exact sample/frame clock");
  const clock=storyBoundaryClock(doc.scenes,plan.beats,receipt.durationMs,fps);
  const durations=clock?.durations??plan.beats.map(b=>b.narrationWindow.endMs-b.narrationWindow.startMs);
  const durationMs=durations.reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(durationMs)||durationMs<200||durationMs>600000||Math.abs(durationMs-receipt.durationMs)>100||doc.scenes.length!==durations.length)return fail("Story ambience composition clock differs from measured narration");
  const totalSamples=durationMs*48;let prior=0;
  const regions=doc.scenes.map((s,i)=>{
    const frames=clock?.clock.scenes[i].frameCount??Math.max(1,Math.round(durations[i]*fps/1000));
    const startSample=Math.min(totalSamples,prior*STUDIO_SOUND_RATE/fps);
    prior+=frames;
    const endSample=i===doc.scenes.length-1?totalSamples:Math.min(totalSamples,prior*STUDIO_SOUND_RATE/fps);
    if(!(endSample>startSample)||endSample-startSample>STUDIO_SOUND_SOURCE_SAMPLES)fail("Story ambience scene exceeds finite source clock");
    return {sceneRef:s.id,startSample,endSample,label:s.visualIntent,approved:false};
  });
  return {rev,plan,receipt,durationMs,narrationPath,regions};
}
type Narration=Awaited<ReturnType<typeof currentNarration>>;
async function visualBinding(tx:Tx,project:StudioProject,n:Narration,sceneRef:string,verifyBytes=false):Promise<VisualReceipt>{
  const a=await tx.assetRecord.findFirst({where:{projectId:project.id,organizationId:orgId(),assetId:`img-${sceneRef}`,sceneRef,sourceKind:"reused",kind:{in:["image","video"]}}});
  const manifest=n.plan.assets.find(x=>x.assetId===a?.assetId);
  if(!a||!manifest||manifest.tenantId!==orgId()||manifest.contentHash!==a.contentHash||manifest.storageKey!==a.storageKey||manifest.width!==a.width||manifest.height!==a.height||(a.kind==="video"&&(manifest.mediaKind!=="video"||manifest.durationMs!==a.durationMs)))return fail("Story ambience requires current plan-bound visual");
  const event=await tx.studioEvent.findFirst({where:{projectId:project.id,organizationId:orgId(),stage:"story-asset-decision",sceneRef},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  let d:{status?:string;assetId?:string;planRevisionId?:string;planFingerprint?:string;contentPolicy?:string;approvedContentHash?:string};
  try{d=JSON.parse(event?.message??"{}");}catch{return fail("Story ambience visual approval invalid");}
  if(d.status!=="approved"||!d.assetId||d.planRevisionId!==n.rev.id||d.planFingerprint!==n.plan.fingerprint||d.contentPolicy!=="standard"||(a.kind==="video"&&d.approvedContentHash!==a.contentHash))return fail("Story ambience requires current visual approval");
  const m=await tx.mediaAsset.findFirst({where:{id:d.assetId,organizationId:orgId(),storageKey:a.storageKey,kind:a.kind,OR:[{videoId:null},{videoId:project.id}]}});
  if(!m||m.contentHash!==a.contentHash||m.width!==a.width||m.height!==a.height||m.bytes!==a.bytes||m.verificationStatus!=="pass"||!m.licenseLabel||!m.sourcePageUrl||!m.licenseUrl||!["approved","provider-licensed","attribution-required"].includes(m.rightsStatus)||m.attributionRequired&&!m.attributionText||!storyVideoAllowedForPolicy(m,false)||(a.kind==="video"&&(!verifiedStoryVideo(m)||m.durationMs!==a.durationMs)))return fail("Story ambience visual rights or policy not verified");
  if(verifyBytes)await materializeChecked(a.storageKey,a.contentHash,a.bytes,MAX_INPUT_BYTES);
  return {sceneRef,assetId:a.id,catalogId:m.id,hash:a.contentHash,rightsFingerprint:rights(m)};
}
function compileCues(cues:StudioSoundCue[],n:Narration):BoundStudioSoundCue[]{
  const wanted=new Map(cues.map(c=>[c.sceneRef,c]));
  const out=n.regions.flatMap(r=>{const c=wanted.get(r.sceneRef);if(!c)return[];const half=Math.floor((r.endSample-r.startSample)/2);
    return[{...c,startSample:r.startSample,endSample:r.endSample,sourceStartSample:0,sourceSamples:STUDIO_SOUND_SOURCE_SAMPLES,fadeInSamples:Math.min(12000,half),fadeOutSamples:Math.min(12000,half)}];});
  if(out.length!==cues.length)return fail("unknown or duplicate Story ambience scene",400);
  return out;
}
async function validateBinding(tx:Tx,project:StudioProject,p:ApprovedStorySound,verifyBytes=false){
  if(!allowed(project)||p.projectId!==project.id||p.organizationId!==orgId()||project.soundSelectionJson!==canonicalStringify(p))return fail("sound approval is stale or refused by policy; approve again");
  const n=await currentNarration(tx,project,verifyBytes);
  if(p.planRevisionId!==n.rev.id||p.planFingerprint!==n.plan.fingerprint||p.receiptHash!==audioReceiptHash(n.receipt)||p.narrationHash!==n.receipt.sourceHash||p.durationMs!==n.durationMs)return fail("sound approval is stale for this plan or narration; approve again");
  const compiled=compileCues(p.cues,n);
  if(canonicalStringify(compiled)!==canonicalStringify(p.compiledCues))return fail("sound approval sample clock changed");
  const visuals:VisualReceipt[]=[];for(const cue of compiled)visuals.push(await visualBinding(tx,project,n,cue.sceneRef,verifyBytes));
  if(canonicalStringify(visuals)!==canonicalStringify(p.visuals))return fail("sound approval visual binding changed");
  const rows:MediaAsset[]=[];
  for(const kind of [...new Set(compiled.map(c=>c.kind))]){
    const row=await sourceRow(tx,kind);if(!row)return fail("approved original Story sound disappeared");
    rows.push(row);
  }
  if(canonicalStringify(rows.map((row,i)=>sourceReceipt(row,[...new Set(compiled.map(c=>c.kind))][i])))!==canonicalStringify(p.sources))return fail("approved sound rights or source binding changed");
  return {n,compiled,rows};
}
/** Metadata-only validation for queue/admission transaction, no provider or
 * file IO; physical copies verified outside transaction and again in worker. */
export async function validateStudioSoundBinding(tx:Tx,project:StudioProject,p:ApprovedStorySound|null):Promise<void>{
  if(p)await validateBinding(tx,project,p);
  else if(project.soundSelectionJson!==null&&project.soundSelectionJson!==undefined)fail("sound approval is missing from render binding");
}
export async function validatedStudioSound(project:StudioProject,p:ApprovedStorySound|null,scratch?:string):Promise<{narrationPath:string;totalMs:number;ambienceCues:StudioAmbienceCue[]}|null>{
  if(!p)return null;
  const {n,compiled,rows}=await validateBinding(db,project,p,true);
  if(!n.narrationPath)return fail("measured narration path missing");
  let narrationPath=n.narrationPath;
  if(scratch){narrationPath=path.join(scratch,"approved-sound-narration.wav");await copyFile(n.narrationPath,narrationPath);if((await fileHash(narrationPath,MAX_INPUT_BYTES)).hash!==p.narrationHash)return fail("approved narration bytes changed");}
  const paths=new Map<StudioSoundKind,string>();
  for(const [i,row] of rows.entries()){
    const r=p.sources[i];let file=await sourceFile(row,r.kind);
    if(scratch){const dst=path.join(scratch,`approved-sound-${i}.wav`);await copyFile(file,dst);if((await fileHash(dst,MAX_SOUND_BYTES,r.bytes)).hash!==r.hash)return fail("approved ambience bytes changed during materialization");file=dst;}
    paths.set(r.kind,file);
  }
  const ambienceCues=compiled.map(c=>{const file=paths.get(c.kind);if(!file)return fail("approved ambience source missing");return{path:file,gain:c.gain,startSample:c.startSample,endSample:c.endSample,sourceStartSample:c.sourceStartSample,sourceSamples:c.sourceSamples,fadeInSamples:c.fadeInSamples,fadeOutSamples:c.fadeOutSamples};});
  return{narrationPath,totalMs:n.durationMs,ambienceCues};
}
export async function getStudioStorySound(projectId:string):Promise<StudioStorySoundState>{
  const project=await loadProjectRow(projectId);if(project.lane!=="story")return fail("Story sound is available only for Story",400);
  let selected:ApprovedStorySound|null=null,stale=false;
  try{selected=parseApprovedSound(project.soundSelectionJson);}catch{stale=true;}
  const n=await currentNarration(db,project).catch(()=>null);
  const regions:StudioStorySoundRegion[]=[];
  for(const r of n?.regions??[]){
    let approved=false;try{if(n&&allowed(project)){await visualBinding(db,project,n,r.sceneRef);approved=true;}}catch{/* honest unapproved */}
    regions.push({...r,approved});
  }
  if(selected){try{const valid=await validateBinding(db,project,selected);for(const [i,row] of valid.rows.entries())await sourceFile(row,selected.sources[i].kind);}catch{stale=true;}}
  return {selection:selected?{mode:"scenes",cues:selected.cues,fingerprint:selected.fingerprint}:{...STUDIO_SOUND_OFF},narrationReady:n!==null,policyAllowsSound:allowed(project),stale,regions,catalog:STUDIO_SOUND_CATALOG};
}
export async function approveStudioSound(projectId:string,raw:unknown):Promise<StudioStorySoundState>{
  const ctx=assertCtx("approve Studio sound");
  if(!["owner","admin","editor"].includes(ctx.role))return fail("Story sound requires workspace edit permission",403);
  const project=await loadProjectRow(projectId);if(project.lane!=="story")return fail("Story sound is available only for Story",400);
  const controls=validateStudioSoundControls(raw);
  if(await db.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}}))return fail("cannot change sound while a render is active");
  let snapshot:ApprovedStorySound|null=null;
  if(controls.mode==="scenes"){
    if(!allowed(project))return fail("Story sound disabled by project content policy",403);
    const n=await currentNarration(db,project,true);
    if(controls.expectedPlanRevisionId!==n.rev.id||controls.expectedPlanFingerprint!==n.plan.fingerprint)return fail("Story sound revision changed; reload");
    const compiled=compileCues(controls.cues??[],n);
    // Refuse every unsafe/unapproved visual BEFORE generating even one sound.
    const visuals:VisualReceipt[]=[];for(const cue of compiled)visuals.push(await visualBinding(db,project,n,cue.sceneRef,true));
    const sources:SourceReceipt[]=[];
    for(const kind of [...new Set(compiled.map(c=>c.kind))])sources.push(sourceReceipt(await approveSource(kind),kind));
    const body:Omit<ApprovedStorySound,"fingerprint">={version:1,mode:"scenes",cues:compiled.map(c=>({sceneRef:c.sceneRef,kind:c.kind,gain:c.gain})),compiledCues:compiled,sources,visuals,projectId,organizationId:orgId(),approvedBy:ctx.userId,planRevisionId:n.rev.id,planFingerprint:n.plan.fingerprint,receiptHash:audioReceiptHash(n.receipt),narrationHash:n.receipt.sourceHash,durationMs:n.durationMs,policy:"standard"};
    snapshot={...body,fingerprint:sha256Hex(canonicalStringify(body))};
  }else{
    if(controls.expectedPlanRevisionId!==undefined&&controls.expectedPlanRevisionId!==project.currentPlanRevisionId)return fail("Story sound revision changed; reload");
    if(controls.expectedPlanFingerprint!==undefined){
      const current=await db.planRevision.findFirst({where:{id:project.currentPlanRevisionId??"",projectId,organizationId:orgId()},select:{fingerprint:true}});
      if(!current||current.fingerprint!==controls.expectedPlanFingerprint)return fail("Story sound revision changed; reload");
    }
  }
  const {lockStudioAdmission}=await import("./studio-render-queue");
  await db.$transaction(async tx=>{
    await lockStudioAdmission(tx,orgId());
    const changed=await tx.studioProject.updateMany({where:{id:projectId,organizationId:orgId(),updatedAt:project.updatedAt,currentPlanRevisionId:project.currentPlanRevisionId},data:{soundSelectionJson:snapshot?canonicalStringify(snapshot):null}});
    if(changed.count!==1)return fail("Story project changed while approving sound; reload");
    if(await tx.renderJob.findFirst({where:{projectId,organizationId:orgId(),state:{in:ACTIVE_JOB_STATES}},select:{id:true}}))return fail("cannot change sound while a render is active");
    if(snapshot){const fresh=await tx.studioProject.findFirst({where:{id:projectId,organizationId:orgId()}});if(!fresh)return fail("Story project missing");await validateStudioSoundBinding(tx,fresh,snapshot);}
  });
  return getStudioStorySound(projectId);
}
