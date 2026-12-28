// SND01: explicit audition of the entire approved soundtrack, then a bounded
// sample-exact window. No independent window normalization or new source.
import { NextRequest, NextResponse } from "next/server";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { requireUser, orgId } from "@/lib/ibismuh/tenant";
import { errorResponse, HttpError, loadProjectRow } from "@/lib/ibismuh/dto-mappers";
import { parseApprovedMusic, validatedStudioMusic } from "@/lib/ibismuh/studio-music";
import { parseApprovedSound, validatedStudioSound } from "@/lib/ibismuh/studio-story-sound";
import { renderStudioSoundMix } from "@/lib/ibismuh/studio-audio-mix";
import { acquireStudioAudioPreview, releaseStudioAudioPreview } from "@/lib/ibismuh/studio-audio-preview-lock";
import { runProcess } from "@/lib/ibismuh/proc";
export const dynamic="force-dynamic";
export async function GET(req:NextRequest,{params}:{params:Promise<{id:string}>}) {
  const auth=await requireUser(req);
  if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  auth.enter();
  const org=orgId();
  let held=false,scratch:string|null=null;
  try {
    const id=(await params).id,project=await loadProjectRow(id);
    const sound=parseApprovedSound(project.soundSelectionJson),music=parseApprovedMusic(project.musicSelectionJson);
    if(!sound||req.nextUrl.searchParams.get("soundFingerprint")!==sound.fingerprint||
        (req.nextUrl.searchParams.get("musicFingerprint")??"")!==(music?.fingerprint??""))throw new HttpError(409,"Current combined audio approval is required");
    const startSample=Number(req.nextUrl.searchParams.get("startSample")??0);
    if(!Number.isSafeInteger(startSample)||startSample<0||startSample>=sound.durationMs*48)throw new HttpError(400,"Invalid audition window");
    if(!acquireStudioAudioPreview(org))return NextResponse.json({error:"Audio preview is busy; retry shortly"},{status:429,headers:{"Retry-After":"10"}});
    held=true;
    scratch=await mkdtemp(path.join(os.tmpdir(),"studio-sound-preview-"));
    const input=await validatedStudioSound(project,sound,scratch);
    if(!input)throw new HttpError(409,"Sound approval missing");
    const musicInput=music?await validatedStudioMusic(project,music,scratch):null;
    if(music&&(!musicInput||musicInput.totalMs!==input.totalMs))throw new HttpError(409,"Current music and ambience clocks differ");
    const checkCancelled=async()=>{if(req.signal.aborted)throw new Error("Preview cancelled");};
    const mix=await renderStudioSoundMix({...input,scratch,music:musicInput?{bedPath:musicInput.bedPath,mix:musicInput.mix,cues:musicInput.cues}:undefined,checkCancelled});
    await checkCancelled();
    const clip=path.join(scratch,"preview.wav"),endSample=Math.min(input.totalMs*48,startSample+20*48000);
    await runProcess("ffmpeg",["-nostdin","-y","-v","error","-protocol_whitelist","file,pipe","-i",mix.audioPath,"-af",`atrim=start_sample=${startSample}:end_sample=${endSample},asetpts=N/SR/TB`,"-ar","48000","-ac","2","-c:a","pcm_s16le",clip],{timeoutMs:30_000,label:"Studio approved ambience audition window"});
    const bytes=await readFile(clip);
    // The approved snapshots and source bytes are revalidated before the
    // response. An old request may never publish a current-sounding audition.
    const latest=await loadProjectRow(id),latestSound=parseApprovedSound(latest.soundSelectionJson),latestMusic=parseApprovedMusic(latest.musicSelectionJson);
    if(latestSound?.fingerprint!==sound.fingerprint||(latestMusic?.fingerprint??null)!==(music?.fingerprint??null))throw new HttpError(409,"Audio approvals changed during audition");
    await validatedStudioSound(latest,sound);
    if(music)await validatedStudioMusic(latest,music);
    await checkCancelled();
    return new NextResponse(new Uint8Array(bytes),{headers:{"Content-Type":"audio/wav","Content-Length":String(bytes.length),"Cache-Control":"private, no-store","X-Sound-Mix-Fingerprint":sound.fingerprint,"X-Music-Mix-Fingerprint":music?.fingerprint??""}});
  } catch(e){return errorResponse(e);}
  finally {if(held)releaseStudioAudioPreview(org);if(scratch)await rm(scratch,{recursive:true,force:true}).catch(()=>{});}
}
