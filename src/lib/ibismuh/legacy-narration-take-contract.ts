// LNT-A pure manifest law. No storage writes, runtime activation or synthesis.
import { z } from "zod";
import { canonicalStringify, sha256Hex } from "./canonical";
import { DIRECT_VOICES } from "./providers/direct-voice-contract";

const id=z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const samples=z.number().int().positive().max(600*48000);
const offset=z.number().int().nonnegative().max(600*48000);
const pcm=z.object({sha256:digest,storageKey:z.string().min(1).max(350),samples,bytes:z.number().int().min(46).max(600*48000*2+44)}).strict();
const chunk=z.object({textSha256:digest,startSample:offset,endSample:samples}).strict();
const scene=z.object({sceneRef:id,index:z.number().int().min(1).max(99),narrationSha256:digest,startSample:offset,pcm,chunks:z.array(chunk).min(1).max(180)}).strict();
const schema=z.object({
 version:z.literal(1),videoId:id,organizationId:id,takeId:id,parentTakeId:id.nullable(),jobId:id,createdBy:id,
 sourceSha256:digest,format:z.enum(["story","script"]),lane:z.enum(["story","classic"]),
 voiceId:z.string().min(1).max(80),provider:z.enum(["kokoro-local","piper-local"]),model:z.string().min(1).max(100),
 transport:z.literal("local-direct"),speed:z.literal(1),sampleRate:z.number().int().min(8000).max(48000),channels:z.literal(1),
 scenes:z.array(scene).min(1).max(99),merged:pcm,
}).strict();
export type LegacyNarrationTakeManifest=z.infer<typeof schema>;
export type LegacyNarrationPcm=z.infer<typeof pcm>;

export function expectedLegacyTakeStorageKey(videoId:string,takeId:string,kind:"merged"|number,hash:string){
 id.parse(videoId);id.parse(takeId);digest.parse(hash);
 if(kind!=="merged"&&(!Number.isInteger(kind)||kind<1||kind>99))throw Error("Invalid legacy scene index");
 const part=kind==="merged"?"merged":`scene-${String(kind).padStart(2,"0")}`;
 return `${videoId}/narration-takes/${takeId}/${part}-${hash}.wav`;
}
function checkPcm(m:LegacyNarrationTakeManifest,p:LegacyNarrationPcm,kind:"merged"|number){
 if(p.storageKey!==expectedLegacyTakeStorageKey(m.videoId,m.takeId,kind,p.sha256))throw Error("Legacy take storage key is not bound to exact identity and content hash");
 if(p.bytes!==44+2*p.samples)throw Error("Legacy take PCM byte count mismatch");
}
export function validateLegacyNarrationTake(value:unknown):LegacyNarrationTakeManifest{
 const m=schema.parse(value),voice=DIRECT_VOICES.find(v=>v.voiceId===m.voiceId);
 if(!voice||m.provider!==`${voice.provider}-local`||m.model!==voice.model||m.sampleRate!==voice.sampleRate)throw Error("Unknown or mismatched exact local voice identity");
 if((m.format==="story")!==(m.lane==="story")||(m.lane==="classic"&&(!voice.classicNarration||m.scenes.length!==1)))throw Error("Local voice or take shape unavailable for lane");
 if(m.parentTakeId===m.takeId)throw Error("Legacy take cannot parent itself");
 const ids=new Set<string>(),indices=new Set<number>();let cursor=0,parts=0;
 for(const s of m.scenes){
  if(ids.has(s.sceneRef)||indices.has(s.index)||s.startSample!==cursor)throw Error("Duplicate legacy scene or noncontiguous sample clock");
  ids.add(s.sceneRef);indices.add(s.index);checkPcm(m,s.pcm,s.index);
  let chunkCursor=cursor;
  for(const c of s.chunks){
   if(c.startSample!==chunkCursor||c.endSample<=c.startSample||c.endSample>cursor+s.pcm.samples)throw Error("Invalid legacy sentence sample clock");
   chunkCursor=c.endSample;parts++;
  }
  cursor+=s.pcm.samples;
  if(chunkCursor!==cursor)throw Error("Legacy chunk sample clock does not cover the scene");
 }
 checkPcm(m,m.merged,"merged");
 if(parts>180||cursor>m.sampleRate*600||m.merged.samples!==cursor)throw Error("Legacy take exceeds exact measured scope or ten-minute cap");
 return m;
}
export function serializeLegacyNarrationTake(value:unknown){
 const manifest=validateLegacyNarrationTake(value),manifestJson=canonicalStringify(manifest);
 return {manifest,manifestJson,manifestSha256:sha256Hex(manifestJson)};
}
export function parseLegacyNarrationTake(manifestJson:string,expectedSha256:string){
 digest.parse(expectedSha256);
 if(typeof manifestJson!=="string"||manifestJson.length>300000||sha256Hex(manifestJson)!==expectedSha256)throw Error("Legacy take manifest digest or size refused");
 const result=serializeLegacyNarrationTake(JSON.parse(manifestJson));
 if(result.manifestJson!==manifestJson||result.manifestSha256!==expectedSha256)throw Error("Legacy take manifest is not canonical");
 return result.manifest;
}

// Future admission must derive this exact snapshot from the authorized row
// and immutable scene revisions, not accept caller-supplied hashes as truth.
const sourceSchema=z.object({
 version:z.literal(1),videoId:id,organizationId:id,videoRevisionSha256:digest,
 parentTakeId:id.nullable(),parentManifestSha256:digest.nullable(),
 format:z.enum(["story","script"]),lane:z.enum(["story","classic"]),voiceId:z.string().min(1).max(80),
 speed:z.literal(1),textPolicy:z.literal("literal-local-text-v1"),
 scriptSha256:digest,sceneArraySha256:digest,timelineSha256:digest.nullable(),shotPlanSha256:digest.nullable(),directorSha256:digest.nullable(),
 scenes:z.array(z.object({sceneRef:id,index:z.number().int().min(1).max(99),revision:z.number().int().positive(),narrationSha256:digest}).strict()).min(1).max(99),
}).strict();
export type LegacyNarrationSourceSnapshot=z.infer<typeof sourceSchema>;
export function bindLegacyNarrationSource(value:unknown){
 const source=sourceSchema.parse(value),voice=DIRECT_VOICES.find(v=>v.voiceId===source.voiceId);
 if(!voice||(source.format==="story")!==(source.lane==="story")||(source.lane==="classic"&&(!voice.classicNarration||source.scenes.length!==1)))throw Error("Invalid source voice/lane identity");
 if((source.parentTakeId===null)!==(source.parentManifestSha256===null))throw Error("Missing parent manifest binding");
 const refs=new Set<string>(),indices=new Set<number>();
 for(const s of source.scenes){if(refs.has(s.sceneRef)||indices.has(s.index))throw Error("Duplicate source scene identity");refs.add(s.sceneRef);indices.add(s.index);}
 return {source,sourceSha256:sha256Hex(canonicalStringify(source))};
}
export function assertLegacyTakeMatchesSource(value:unknown,snapshot:unknown){
 const manifest=validateLegacyNarrationTake(value),{source,sourceSha256}=bindLegacyNarrationSource(snapshot);
 if(manifest.sourceSha256!==sourceSha256||manifest.videoId!==source.videoId||manifest.organizationId!==source.organizationId||manifest.parentTakeId!==source.parentTakeId||manifest.voiceId!==source.voiceId||manifest.format!==source.format||manifest.lane!==source.lane||manifest.scenes.length!==source.scenes.length)throw Error("Legacy take source binding differs");
 for(const [i,row] of source.scenes.entries()){
  const s=manifest.scenes[i];
  if(s.sceneRef!==row.sceneRef||s.index!==row.index||s.narrationSha256!==row.narrationSha256)throw Error("Legacy narration scene binding differs");
 }
 return manifest;
}
