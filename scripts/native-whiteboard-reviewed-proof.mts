// Proposed proof-only harness. Copy with helper to scripts/ on approved branch.
// Calls only normal authenticated HTTP endpoints; never route injection or DB mutation.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync,spawnSync} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import {DatabaseSync} from "node:sqlite";
import {completedEvidenceSpans} from "../src/lib/ibismuh/topic-evidence-contract";
import {topic, reviewedLead, candidateClaims, creatorReviewInput,measuredProofClock} from "./claim-preflight.mjs";
import {loadLibrary} from "../src/lib/ibismuh/whiteboard/assets";
import {extendReviewedAudioSlots,assertWhiteboardAudioFits} from "../src/lib/ibismuh/whiteboard/audio-slot-clock";
import {wavDurationSec} from "../src/lib/ibismuh/wav";
import {estimateProjectFrames,buildGeometry} from "../src/lib/ibismuh/whiteboard/timing";
import {framePlanClock} from "../src/lib/ibismuh/whiteboard/tracks";
const base="http://127.0.0.1:3107";
const voiceBase="http://127.0.0.1:8880/v1";
const out=process.env.STUDIO_WB_EVIDENCE_DIR;
assert.ok(out && path.isAbsolute(out));
assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1");
const dbUrl=process.env.DATABASE_URL;assert.ok(dbUrl?.startsWith("file:/"));
assert.equal(process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST,"127.0.0.1");
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER,"local");
const uploadRoot=process.env.IBISMUH_STUDIO_UPLOAD_ROOT;
assert.ok(uploadRoot&&path.isAbsolute(uploadRoot));
assert.equal(process.env.STUDIO_PROOF_LOCAL_REFUSAL_PREFLIGHT,"passed");
await fs.mkdir(out,{recursive:true,mode:0o700});
let cookie="";
const sha=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const receipt:Record<string,unknown>={kind:"source-reviewed-native-whiteboard-proof",appHead:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),productionBase:process.env.STUDIO_PROOF_BASE_SHA,topic,voice:"kokoro/am_michael",voiceImage:"sha256:7929310c16edc45cdac134cba824e2bba8c47c831472d3be23d0dfc63c773935",complete:false};
const stamp=async(stage:string)=>{receipt.stage=stage;await fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2));};
async function api(p:string,body?:unknown,method=body===undefined?"GET":"POST",expect=200) {
 assert.ok(p.startsWith("/api/")&&!p.startsWith("//"));
 const response=await fetch(base+p,{method,redirect:"manual",headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120_000)});
 if(!cookie){const sc=response.headers.get("set-cookie");if(sc)cookie=sc.split(";")[0];}
 assert.equal(response.status,expect,method+" "+p.split("?")[0]+" refused HTTP"+response.status);
 return response.json();
}
const ffprobe=(file:string)=>JSON.parse(execFileSync("ffprobe",["-v","error","-show_format","-show_streams","-of","json",file],{encoding:"utf8",timeout:30_000}));
await stamp("runtime-preflight");
const ping=await fetch("http://127.0.0.1:8880/health",{signal:AbortSignal.timeout(15_000)});assert.ok(ping.ok);
const voices=await (await fetch(voiceBase+"/audio/voices",{signal:AbortSignal.timeout(15_000)})).json();
assert.ok(Array.isArray(voices.voices)&&voices.voices.some((v:{id:string})=>v?.id==="am_michael"),"exact desired Kokoro voice unavailable");
await stamp("runtime-admitted");
try {
 const created=await api("/api/auth/register",{email:"whiteboard-proof-"+randomBytes(6).toString("hex")+"@example.test",name:"Disposable proof owner",password:randomBytes(32).toString("base64url")},"POST",201);
 assert.ok(cookie&&created.verification?.url?.startsWith("/api/auth/verify-email?"));
 const verify=await fetch(base+created.verification.url,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(15_000)});
 assert.equal(verify.status,307);assert.equal(verify.headers.get("location"),"/?verified=ok");
 await api("/api/settings/ai",{capability:"tts",provider:"kokoro",model:"kokoro",baseUrl:voiceBase},"PUT");
 const settings=await api("/api/settings/ai");
 const selected=settings.capabilities.tts;
 assert.equal(selected.provider,"kokoro");assert.equal(selected.model,"kokoro");assert.equal(selected.baseUrl,voiceBase);assert.equal(selected.hasKey,false);
 for(const [k,c] of Object.entries(settings.capabilities) as [string,{hasKey:boolean;keys:Record<string,unknown>}][]){assert.equal(c.hasKey,false,k+" unexpectedly has credentials");assert.equal(Object.keys(c.keys).length,0);}
 assert.equal(settings.zai.hasKey,false);assert.equal(settings.unreadableKeys,undefined);
 assert.equal(settings.capabilities.chat.provider,"");assert.equal(settings.capabilities.chat.model,"");
 assert.equal(settings.capabilities.asr.provider,"kokoro");assert.equal(settings.capabilities.asr.model,"");assert.equal(settings.capabilities.asr.baseUrl,voiceBase);
 assert.ok(!settings.providers.asr.some((p:{id:string})=>p.id==="kokoro"));
 for(const name of ["image","video"])assert.equal(settings.capabilities[name].provider,"");
 receipt.providerPreflight={onlyConfiguredProvider:"kokoro (loopback TTS)",asr:"inherits unsupported Kokoro; refuses before transport",keys:"none",hermeticRefusalCheck:"passed",kernelTrace:"not performed"};
 await stamp("provider-admitted");
 const {snapshot}=await api("/api/research/evidence",{action:"retrieve",topic,approved:true});
 receipt.retrieved={responseSha256:snapshot.responseSha256,source:snapshot.sources.map(({id,pageId,revisionId,excerptSha256,permalink}:Record<string,unknown>)=>({id,pageId,revisionId,excerptSha256,permalink}))};
 const {review}=await api("/api/research/evidence",creatorReviewInput(snapshot,completedEvidenceSpans));
 assert.equal(review.script,candidateClaims.map(c=>c[1]).join(" "));
 assert.equal(review.kind,"creator-reviewed-claims-not-fact-verified");
 receipt.review={kind:review.kind,claims:review.claims,approvedLead:reviewedLead};
 await stamp("source-reviewed");
 const draft=await api("/api/videos",{topic,niche:"Education",tone:"Explainer",format:"story",renderMode:"whiteboard",lane:"whiteboard",voice:"am_michael",musicEnabled:false,reviewedEvidence:review});
 assert.equal(draft.reviewedDraft,true);const id=draft.video.id;
 assert.equal(draft.video.voice,"am_michael");
 const root="/api/videos/"+encodeURIComponent(id);
 const loadVideo=async()=>(await api(root)).video;
 const verifyNarration=(v:{scenes:{narration:string}[]})=>assert.deepEqual(v.scenes.map(s=>s.narration),candidateClaims.map(c=>c[1]));
 verifyNarration(draft.video);
 const prior=await api(root+"/whiteboard/workflow");
 assert.equal(prior.workflow.mode,"automatic");
 const binding=JSON.parse(prior.workflow.state.stages.script.outputArtifacts.reviewedSceneClaims);
 assert.equal(binding.length,candidateClaims.length);assert.deepEqual(binding.map((b:{claimId:string})=>b.claimId),review.claims.map((c:{id:string})=>c.id));
 receipt.currentBinding=binding;
 const generated=await api(root+"/whiteboard/workflow",{action:"run-automatic"});
 assert.ok(generated.automaticRun.ran.some((s:{stage:string})=>s.stage==="visuals"));
 const board=await api(root+"/whiteboard");
 assert.ok(board.project&&board.project.scenes.length===8);
 assert.equal(board.project.width,1920);assert.equal(board.project.height,1080);
 assert.deepEqual(board.project.scenes.map((s:{narration:string})=>s.narration),candidateClaims.map(c=>c[1]));
 const afterVisual=await api(root+"/whiteboard/workflow");
 const visualArtifacts=afterVisual.workflow.state.stages.visuals.outputArtifacts;
 const relations=JSON.parse(visualArtifacts.reviewedRelations??"[]");
 const treatments=JSON.parse(visualArtifacts.reviewedVisualTreatments??"[]");
 assert.equal(treatments.length,8);assert.equal(relations.length,8,"this exact source proof requires 8 source-reviewed relation boards");
 for(const r of relations){const claim=review.claims[r.index-1],scene=board.project.scenes[r.index-1];assert.equal(r.claimId,claim.id);assert.equal(r.narrationHash,sha(claim.text));assert.equal(r.assetId,scene.placements[0].assetId);assert.equal(r.plannedMs,scene.durationMs+(scene.pauseBeforeNextMs??0));assert.ok(r.plannedMs<=r.budgetMs);}
 receipt.reviewedRelations=relations;
 receipt.nativeBoard={revision:board.rev,scenes:board.project.scenes.map((s:{id:string;placements:unknown[];narration:string})=>({id:s.id,narrationHash:sha(s.narration),placements:s.placements.length})),width:board.project.width,height:board.project.height};
 await stamp("native-board-created");
 async function waitJob(kind:string,timeoutMs:number){
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
   const jobs=(await api("/api/jobs?limit=100")).jobs.filter((j:{entityId:string;kind:string})=>j.entityId===id&&j.kind===kind);
   assert.ok(jobs.length<=1,"duplicate job");
   const j=jobs[0];if(j?.status==="done")return {kind,status:j.status,durationMs:j.durationMs};
   if(["failed","interrupted","cancelled"].includes(j?.status))throw Error(kind+" terminal "+j.status);
   await sleep(3000);
  }
  throw Error(kind+" timeout; no retry");
 }
 const vo=await api(root+"/voiceover",{mode:"tts"},"POST",202);
 assert.equal(vo.accepted,true);
 const voiceJob=await waitJob("voiceover",10*60_000);const spoken=await loadVideo();
 assert.equal(spoken.hasVoiceover,true);assert.equal(spoken.voiceSource,"tts");assert.equal(spoken.voice,"am_michael");assert.ok(spoken.audioDuration>0);
 verifyNarration(spoken);
 // Read-only audit of isolated SQLite; no context bypass for creation or generation.
 const db=new DatabaseSync(dbUrl.slice(5),{readOnly:true});
 function costAudit(expectRender:boolean,validate=true){
  const jobs=db.prepare("SELECT kind,status,attempts FROM Job ORDER BY kind").all() as {kind:string;status:string;attempts:number}[];
  const usage=db.prepare("SELECT provider,capability,model,ok,costMicroUsd,inputTokens,outputTokens,COUNT(*) AS n FROM UsageRecord GROUP BY provider,capability,model,ok,costMicroUsd,inputTokens,outputTokens").all() as {provider:string;capability:string;model:string|null;ok:number;costMicroUsd:number;inputTokens:number;outputTokens:number;n:number}[];
  const localRefusal=(u:typeof usage[number])=>expectRender&&u.provider==="zai"&&u.capability==="chat"&&u.model===null&&u.ok===0&&u.inputTokens===0&&u.outputTokens===0&&u.costMicroUsd===0;
  const refused=usage.filter(localRefusal).reduce((n,u)=>n+u.n,0);
  const reads=db.prepare("SELECT sceneIndex,videoId,artifactId FROM UsageRecord WHERE provider='kokoro' ORDER BY sceneIndex").all() as {sceneIndex:number;videoId:string;artifactId:string}[];
  const reservations=(db.prepare("SELECT COUNT(*) AS n FROM SpendReservation").get() as {n:number}).n;
  const audit={jobs,usage,localRefusalRows:refused,asrWordAlignment:"not asserted; fallback local timing only",sceneUsage:reads.map(r=>r.sceneIndex),spendReservationRows:reservations,paidMicroUsd:usage.reduce((n,u)=>n+u.costMicroUsd*u.n,0),passed:false};
  receipt[expectRender?"finalCostAudit":"voiceCostAudit"]=audit; // preserve evidence before any assertion
  if(!validate)return audit;
  assert.deepEqual(jobs.map(j=>j.kind),expectRender?["voiceover","whiteboard"]:["voiceover"]);
  assert.ok(jobs.every(j=>j.attempts===1&&j.status==="done"),"duplicate/retry/failure job");
  assert.ok(usage.every(u=>u.costMicroUsd===0&&(u.provider==="kokoro"&&u.capability==="tts"&&u.model==="kokoro"&&u.ok===1||localRefusal(u))),"unexpected or charged provider");
  if(expectRender){
   // Each of eight bounded <28s scene WAVs may make ONE metered plain
   // ASR refusal. Detailed ASR is not metered. The normal QC adds precisely
   // one unconfigured VLM refusal. No selected chat/provider/key exists.
   assert.ok(refused>=1&&refused<=9,"unexpected local refusal count");
  }else assert.equal(refused,0);
  assert.equal(usage.filter(u=>u.provider==="kokoro").reduce((n,u)=>n+u.n,0),8);
  assert.deepEqual(reads.map(r=>r.sceneIndex),[1,2,3,4,5,6,7,8]);assert.ok(reads.every(r=>r.videoId===id&&Boolean(r.artifactId)));
  assert.equal(reservations,0);audit.passed=true;
  return audit;
 }
 receipt.voiceJob=voiceJob;
 let audioStage;for(let i=0;i<30;i++){audioStage=(await api(root+"/whiteboard/workflow")).workflow.state.stages.audio;if(audioStage.status==="READY_FOR_REVIEW"&&audioStage.outputArtifacts.source==="recorded")break;await sleep(1000);}
 assert.equal(audioStage?.status,"READY_FOR_REVIEW");assert.equal(audioStage?.outputArtifacts.source,"recorded");receipt.audioStage={status:audioStage.status,source:audioStage.outputArtifacts.source};
 // Local/non-held metering is deliberately fire-and-forget. Wait for the
 // recorded rows, not for another voiceover job or request. The bounded
 // window is read-only and refuses unexpected rows/counts.
 for(let i=0;i<30;i++){const n=(db.prepare("SELECT COUNT(*) AS n FROM UsageRecord WHERE provider='kokoro'").get() as {n:number}).n;if(n>=8)break;await sleep(1000);}
 costAudit(false);
 const voicedBoard=await api(root+"/whiteboard");
 assert.equal(Object.keys(voicedBoard.voMs).length,8);
 assert.ok(Object.values(voicedBoard.voMs).every(ms=>typeof ms==="number"&&ms>0));
 receipt.sceneAudioMs=voicedBoard.voMs;receipt.audioDuration=spoken.audioDuration;
 assert.deepEqual(voicedBoard.project,board.project,"native board changed during narration");
 // Reconstruct only the public native library DTO, never a fixture or new drawing.
 const uploaded=voicedBoard.library.filter((a:{uploaded?:boolean})=>a.uploaded);
 assert.equal(uploaded.length,8);
 const lib=loadLibrary(uploaded.map((a:{id:string;w:number;h:number;tags:string[];svg:string})=>({id:a.id,viewBox:{w:a.w,h:a.h},tags:a.tags,svg:a.svg})));
 const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
 assert.ok(/^[A-Za-z0-9_-]+$/.test(id));
 const videoFolder=path.join(uploadRoot,id);
 const segments=JSON.parse(await fs.readFile(path.join(videoFolder,"voiceover-segments.json"),"utf8"));
 assert.equal(segments.version,1);assert.equal(segments.segments.length,8);
 const measuredMs:Record<string,number>={};
 const audioRows=[];
 for(const [i,claim] of candidateClaims.entries()){
  const key="scene-"+(i+1),fileName="scene-"+String(i+1).padStart(2,"0")+".wav";
  const file=path.join(videoFolder,fileName),bytes=await fs.readFile(file);
  const ms=wavDurationSec(bytes)*1000,probe=ffprobe(file);
  assert.ok(ms>0&&ms<=28_000&&Math.abs(Number(probe.format.duration)*1000-ms)<1,"expected bounded measured WAV, one ASR refusal maximum per scene");
  assert.equal(voicedBoard.voMs[key],Math.round(ms));
  const segment=segments.segments[i];
  assert.equal(segment.sceneIndex,i+1);assert.equal(segment.chunkIndex,0);
  assert.equal(segment.text,claim[1]);assert.equal(segment.voice,"am_michael");assert.equal(segment.wavFile,fileName);
  assert.deepEqual(segment.charRange,[0,claim[1].length]);assert.ok(Math.abs(segment.sceneDurationSec*1000-ms)<=1);
  measuredMs[key]=ms;audioRows.push({sceneId:key,wavSha256:sha(bytes),bytes:bytes.length,measuredMs:ms});
 }
 receipt.measuredWavs=audioRows;
 const voMap=new Map(Object.entries(measuredMs));
 const predicted=extendReviewedAudioSlots(voicedBoard.project,voMap,new Set<string>(relations.map((r:{index:number})=>"scene-"+r.index)),geometry);
 assertWhiteboardAudioFits(predicted.project,voMap,geometry);
 const measured=measuredProofClock(predicted.project,measuredMs,(p:typeof predicted.project,v:Map<string,number>)=>estimateProjectFrames(p,v,geometry),framePlanClock);
 receipt.measuredClock=measured;receipt.predictedTimingChanges=predicted.changes;
 await stamp("measured-audio-preflight");
 assert.ok(measured.allSafe,"native measured WAV cannot fit; stop before export");
 assert.ok(measured.pacingPass,"native scene pacing exceeds measured speech budget; stop before export");
 await stamp("real-narration-complete");
 const queued=await api(root+"/whiteboard/render",{},"POST",202);
 assert.equal(queued.accepted,true);assert.equal(queued.scope,"full");
 const expectedRev=voicedBoard.rev+(predicted.changes.length?1:0);
 if(predicted.changes.length)assert.deepEqual(queued.timingReconciled,{rev:expectedRev,changes:predicted.changes});
 else assert.equal(queued.timingReconciled,undefined);
 const persisted=await api(root+"/whiteboard");
 assert.equal(persisted.rev,expectedRev);assert.deepEqual(persisted.project,predicted.project);assert.deepEqual(persisted.voMs,voicedBoard.voMs);
 const persistedWorkflow=(await api(root+"/whiteboard/workflow")).workflow.state;
 assert.equal(persistedWorkflow.stages.script.outputArtifacts.reviewedSceneClaims,prior.workflow.state.stages.script.outputArtifacts.reviewedSceneClaims);
 if(predicted.changes.length)assert.deepEqual(JSON.parse(persistedWorkflow.stages.visuals.outputArtifacts.measuredSlotRetiming),predicted.changes);
 receipt.reconciled={rev:expectedRev,changes:predicted.changes};
 await stamp("native-render-accepted");
 receipt.renderJob=await waitJob("whiteboard",25*60_000);
 const finished=await loadVideo();assert.equal(finished.hasVideo,true);assert.equal(finished.hasVoiceover,true);assert.equal(finished.musicEnabled,false);verifyNarration(finished);
 receipt.finalQc=finished.qc??null;receipt.captionsState=finished.captionsState??null;
 receipt.qualityAccepted=false;
 assert.equal(finished.videoUrl,root+"/mp4");
 const mp4=await fetch(base+finished.videoUrl,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(120_000)});assert.ok(mp4.ok);
 const bytes=Buffer.from(await mp4.arrayBuffer());assert.ok(bytes.length>100_000&&bytes.length<500_000_000);
 const file=path.join(out,"final.mp4");await fs.writeFile(file,bytes);
 receipt.mp4={sha256:sha(bytes),bytes:bytes.length};
 await stamp("native-export-captured-unverified");
 const probe=ffprobe(file);await fs.writeFile(path.join(out,"ffprobe.json"),JSON.stringify(probe,null,2));
 costAudit(true,false);await stamp("native-export-probed-unverified");
 const v=probe.streams.find((s:{codec_type:string})=>s.codec_type==="video");const a=probe.streams.find((s:{codec_type:string})=>s.codec_type==="audio");
 assert.equal(v.width,1920);assert.equal(v.height,1080);assert.equal(v.codec_name,"h264");assert.equal(a.codec_name,"aac");assert.ok(Math.abs(Number(probe.format.duration)-measured.totalSec)<=0.20,"decoded deliverable differs from frame-quantized native clock");
 const plan=estimateProjectFrames(persisted.project,voMap,geometry);
 const deliveredClock=framePlanClock(plan.sceneMs.map((ms,i)=>ms+plan.scenePauseMs[i]),persisted.project.fps);
 const indices:number[]=[];let offset=0;
 for(const slot of deliveredClock.scenes){indices.push(offset+Math.floor(slot.frames*.2),offset+slot.frames-2);offset+=slot.frames;}
 receipt.contactFrameIndices=indices;
 receipt.mp4={sha256:sha(bytes),bytes:bytes.length,durationSec:Number(probe.format.duration),fps:v.avg_frame_rate,width:v.width,height:v.height};
 execFileSync("ffmpeg",["-hide_banner","-v","error","-i",file,"-vf",`select='${indices.map(i=>"eq(n,"+i+")").join("+")}',scale=480:-1,tile=4x4`,"-frames:v","1",path.join(out,"contact.jpg")],{timeout:90_000});
 await stamp("native-export-and-contact-captured");
 const qc=spawnSync("ffmpeg",["-hide_banner","-v","info","-i",file,"-vf","blackdetect=d=0.5:pix_th=0.05","-af","silencedetect=n=-40dB:d=2","-f","null","-"],{encoding:"utf8",timeout:180_000,maxBuffer:4_000_000});assert.equal(qc.status,0,"final decode failed");const lines=(qc.stderr??"").split("\n").filter(l=>/black_start|silence_(start|end)/.test(l));await fs.writeFile(path.join(out,"decode-diagnostics.txt"),lines.join("\n")+"\n");receipt.decodeDiagnostics=lines;
 const finalBoard=await api(root+"/whiteboard");assert.equal(finalBoard.rev,expectedRev);assert.deepEqual(finalBoard.project,persisted.project);
 let reviewStage;for(let i=0;i<30;i++){reviewStage=(await api(root+"/whiteboard/workflow")).workflow.state.stages.review;if(["READY_FOR_REVIEW","BLOCKED","FAILED"].includes(reviewStage.status))break;await sleep(1000);}
 receipt.reviewStage={status:reviewStage?.status??null,qcStatus:reviewStage?.outputArtifacts?.qcStatus??null};
 const manifestRow=db.prepare("SELECT renderManifest FROM Video WHERE id=?").get(id) as {renderManifest:string};
 const renderManifest=JSON.parse(manifestRow.renderManifest);
 receipt.nativeRenderManifest={captionWindows:renderManifest.captionWindows??null,captionValidation:renderManifest.captionValidation??null,narrationAlignment:renderManifest.narrationAlignment??null,expectedCuts:renderManifest.expectedCuts??null,deliveryProfile:renderManifest.deliveryProfile??null};
 assert.equal(Number(v.nb_frames),deliveredClock.scenes.reduce((n,r)=>n+r.frames,0));
 assert.equal(renderManifest.captionWindows.length,8);
 for(const [i,w] of renderManifest.captionWindows.entries()){
  assert.ok(Math.abs(w.startSec-deliveredClock.scenes[i].startSec)<=.02);
  assert.ok(Math.abs(w.durationSec-deliveredClock.scenes[i].deliveredSec)<=.02);
 }
 const sceneClips=[];
 for(const [i,slot] of deliveredClock.scenes.entries()){
  const sp=ffprobe(path.join(videoFolder,"whiteboard","scene-"+(i+1)+".mp4"));
  const sv=sp.streams.find((x:{codec_type:string})=>x.codec_type==="video"),sa=sp.streams.find((x:{codec_type:string})=>x.codec_type==="audio");
  assert.equal(Number(sv.nb_frames),slot.frames);assert.ok(Number(sa.duration)*1000+1000/persisted.project.fps>=audioRows[i].measuredMs);
  sceneClips.push({sceneId:audioRows[i].sceneId,frames:Number(sv.nb_frames),audioDurationSec:Number(sa.duration),slot});
 }
 receipt.sceneClips=sceneClips;
 // Exact transport refusal validated separately; ensure the actual QC
 // acknowledges the missing chat vision selection, not a claimed pass.
 const textArtifactQc=finished.qc?.checks?.find((x:{id:string})=>x.id==="text-artifacts");
 assert.ok(textArtifactQc?.status==="unmeasured"&&/Choose a provider for chat/.test(textArtifactQc.detail??""));
 costAudit(true);db.close();
 receipt.complete=false;receipt.qualityStatus=finished.qc?.passed===true?"QC passed; human visual/listening review still required":"actual native export, QC not accepted; inspect failed/unmeasured checks and actual video"; await stamp("native-export-awaiting-provider-audit");
} catch(e) {
 receipt.complete=false;receipt.failure=String(e instanceof Error?e.message:e).replace(/(token|password|cookie)=[^&\s]+/gi,"$1=[redacted]").slice(0,300);await stamp(String(receipt.stage));throw Error("Native proof stopped; inspect sanitized receipt. No retry.");
}
