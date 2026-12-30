// Operator-owned local roots only. Presence is not model/hash verification.
import { lstat, stat } from "node:fs/promises";
import { isAbsolute, parse, resolve, sep } from "node:path";
import { DIRECT_VOICES, extraPiperVoice, EXTRA_PIPER_FILE_LIMITS } from "./direct-voice-contract";

export function localVoiceModelSelection(voiceId:string){
  const voice=DIRECT_VOICES.find(v=>v.voiceId===voiceId);
  if(!voice)return null;
  const extra=extraPiperVoice(voiceId);
  const directory=extra?process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR:process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
  if(!directory||!isAbsolute(directory)||extra&&resolve(directory)!==directory)return null;
  return {directory,voice,extra};
}

// Presence-only check. The Python child independently refuses symlinks at
// every opened component and verifies hashes on copies before model load.
async function regularExtraPath(path:string,limit?:number):Promise<boolean>{
  const root=parse(path).root;
  const parts=path.slice(root.length).split(sep);
  let current=root;
  for(let i=0;i<parts.length;i++){
    if(!parts[i]||parts[i]==="."||parts[i]==="..")return false;
    current=resolve(current,parts[i]);
    const info=await lstat(current);
    if(info.isSymbolicLink())return false;
    const last=i===parts.length-1;
    if(last&&limit!==undefined){
      if(!info.isFile()||info.size<1||info.size>limit)return false;
    }else if(!info.isDirectory())return false;
  }
  return true;
}
export async function localVoiceFilesPresent(selection:NonNullable<ReturnType<typeof localVoiceModelSelection>>):Promise<boolean>{
  if(selection.extra){
    if(!await regularExtraPath(selection.directory))return false;
    const limits=[EXTRA_PIPER_FILE_LIMITS.model,EXTRA_PIPER_FILE_LIMITS.config,EXTRA_PIPER_FILE_LIMITS.card];
    for(const [i,file] of selection.voice.files.entries()){
      if(!await regularExtraPath(resolve(selection.directory,file),limits[i]))return false;
    }
    return true;
  }
  if(!(await stat(selection.directory)).isDirectory())return false;
  for(const file of selection.voice.files){
    const info=await stat(resolve(selection.directory,file));
    if(!info.isFile()||info.size===0)return false;
  }
  return true;
}
