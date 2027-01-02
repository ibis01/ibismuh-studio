// Server-side measured narration from the same exact scene mapping and
// durable object keys as the voiceover job. Never infer a source for a
// hand-authored id or manufacture a missing WAV.
import {get,stat,materialize} from "../storage";
import {existsSync,promises as fs} from "node:fs";
import {PermanentJobError} from "../permanent-failure";
import {sceneWavFile} from "../story";
import {wavDurationSec} from "../wav";
import {MAX_AUDIO_BYTES} from "../voice";
import {voFilesFor,whiteboardSceneWavIndex} from "./anchors-service";
import type {WhiteboardProject} from "./storyboard";

type StandingWav={key:string;size:number;localPath?:string};
const unavailable=(id:string)=>new PermanentJobError(`Scene ${id} has no readable measured narration. Restore its voiceover before rendering.`);
async function standingWav(videoId:string,sceneId:string,expected:ReadonlySet<number>,local:ReadonlyMap<string,string>):Promise<StandingWav|null>{
 const index=whiteboardSceneWavIndex(sceneId);if(index===null)return null;
 const key=`${videoId}/${sceneWavFile(index)}`,info=await stat(key);
 if(info){
  if(info.size<44||info.size>MAX_AUDIO_BYTES)throw unavailable(sceneId);
  return {key,size:info.size};
 }
 // Preserve a real legacy scratch WAV if the older workflow wrote it before
 // durable scene storage. A missing known story slot refuses on every worker.
 const localPath=local.get(sceneId);
 if(localPath){
  const info=await fs.stat(localPath).catch(()=>null);
  if(!info||info.size<44||info.size>MAX_AUDIO_BYTES)throw unavailable(sceneId);
  return {key,size:info.size,localPath};
 }
 if(expected.has(index))throw unavailable(sceneId);
 // A hand-authored numbered scene with no corresponding story row or
 // existing WAV is silent exactly as in the original voFilesFor mapping.
 return null;
}
export async function measuredWhiteboardWavs(videoId:string,scenes:WhiteboardProject["scenes"],expected:ReadonlySet<number>){
 const measured=new Map<string,number>(),local=voFilesFor(scenes,videoId);
 for(const scene of scenes){
  const wav=await standingWav(videoId,scene.id,expected,local);if(!wav)continue;
  const bytes=wav.localPath?await fs.readFile(/*turbopackIgnore: true*/ wav.localPath):await get(wav.key);
  const ms=wavDurationSec(bytes)*1000;
  if(bytes.length!==wav.size||!Number.isFinite(ms)||ms<=0)throw unavailable(scene.id);
  measured.set(scene.id,ms);
 }
 return measured;
}
// A different render worker may have no scratch copy. Resolve the same
// standing durable WAV rather than accidentally rendering a silent scene.
export async function materializedWhiteboardWavs(videoId:string,scenes:WhiteboardProject["scenes"],expected:ReadonlySet<number>){
 const files=new Map<string,string>(),local=voFilesFor(scenes,videoId);
 for(const scene of scenes){
  const wav=await standingWav(videoId,scene.id,expected,local);if(!wav)continue;
  const file=wav.localPath??await materialize(wav.key);
  if(!existsSync(/*turbopackIgnore: true*/ file))throw unavailable(scene.id);
  files.set(scene.id,file);
 }
 return files;
}
