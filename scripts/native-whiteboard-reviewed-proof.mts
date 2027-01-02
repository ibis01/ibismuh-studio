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
import {topic, reviewedLead, candidateClaims, creatorReviewInput} from "./claim-preflight.mjs";
const base="http://127.0.0.1:3107";
const voiceBase="http://127.0.0.1:8880/v1";
const out=process.env.STUDIO_WB_EVIDENCE_DIR;
assert.ok(out && path.isAbsolute(out));
assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1");
assert.ok(process.env.DATABASE_URL?.startsWith("file:/"));
assert.equal(process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST,"127.0.0.1");
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER,"local");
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
 for(const [k,c] of Object.entries(settings.capabilities) as [string,{hasKey:boolean}][])assert.equal(c.hasKey,false,k+" unexpectedly has credentials");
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
 receipt.nativeBoard={revision:board.rev,scenes:board.project.scenes.map((s:{id:string;placements:unknown[];narration:string})=>({id:s.id,narrationHash:sha(s.narration),placements:s.placements.length})),width:board.project.width,height:board.project.height};
 await stamp("native-board-created");
 async function waitJob(kind:string,timeoutMs:number){
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
   const jobs=(await api("/api/jobs")).jobs.filter((j:{entityId:string;kind:string})=>j.entityId===id&&j.kind===kind);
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
 const db=new DatabaseSync(process.env.DATABASE_URL!.slice(5),{readOnly:true});
 function costAudit(expectRender:boolean){
  const jobs=db.prepare("SELECT kind,status,attempts FROM Job ORDER BY kind").all() as {kind:string;status:string;attempts:number}[];
  assert.deepEqual(jobs.map(j=>j.kind),expectRender?["voiceover","whiteboard"]:["voiceover"]);
  assert.ok(jobs.every(j=>j.attempts===1&&j.status==="done"),"duplicate/retry/failure job");
  const usage=db.prepare("SELECT provider,capability,model,ok,costMicroUsd,COUNT(*) AS n FROM UsageRecord GROUP BY provider,capability,model,ok,costMicroUsd").all() as {provider:string;capability:string;model:string;ok:number;costMicroUsd:number;n:number}[];
  assert.ok(usage.every(u=>u.costMicroUsd===0&&(u.provider==="kokoro"&&u.capability==="tts"&&u.model==="kokoro"&&u.ok===1||u.provider==="internal")),"unexpected or charged provider");
  assert.equal(usage.filter(u=>u.provider==="kokoro").reduce((s,u)=>s+u.n,0),8);
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM SpendReservation").get() as {n:number}).n,0);
  return {jobs,usage,paidMicroUsd:0};
 }
 receipt.voiceJob=voiceJob;receipt.costAudit=costAudit(false);
 const voicedBoard=await api(root+"/whiteboard");
 assert.equal(Object.keys(voicedBoard.voMs).length,8);
 assert.ok(Object.values(voicedBoard.voMs).every(ms=>typeof ms==="number"&&ms>0));
 receipt.sceneAudioMs=voicedBoard.voMs;receipt.audioDuration=spoken.audioDuration;
 await stamp("real-narration-complete");
 const queued=await api(root+"/whiteboard/render",{},"POST",202);
 assert.equal(queued.accepted,true);assert.equal(queued.scope,"full");
 receipt.renderJob=await waitJob("whiteboard",25*60_000);
 const finished=await loadVideo();assert.equal(finished.hasVideo,true);assert.equal(finished.hasVoiceover,true);verifyNarration(finished);
 receipt.costAudit=costAudit(true);db.close();
 assert.equal(finished.videoUrl,root+"/mp4");
 const mp4=await fetch(base+finished.videoUrl,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(120_000)});assert.ok(mp4.ok);
 const bytes=Buffer.from(await mp4.arrayBuffer());assert.ok(bytes.length>100_000&&bytes.length<500_000_000);
 const file=path.join(out,"final.mp4");await fs.writeFile(file,bytes);
 const probe=ffprobe(file);const v=probe.streams.find((s:{codec_type:string})=>s.codec_type==="video");const a=probe.streams.find((s:{codec_type:string})=>s.codec_type==="audio");
 assert.equal(v.width,1920);assert.equal(v.height,1080);assert.equal(v.codec_name,"h264");assert.equal(a.codec_name,"aac");assert.ok(Number(probe.format.duration)>spoken.audioDuration*0.95);assert.ok(Number(probe.format.duration)<spoken.audioDuration*3);
 receipt.mp4={sha256:sha(bytes),bytes:bytes.length,durationSec:Number(probe.format.duration),fps:v.avg_frame_rate,width:v.width,height:v.height};
 await fs.writeFile(path.join(out,"ffprobe.json"),JSON.stringify(probe,null,2));
 // Decode real frames/audio and capture the diagnostics. Do not modify final.mp4.
 const qc=spawnSync("ffmpeg",["-hide_banner","-v","info","-i",file,"-vf","blackdetect=d=0.5:pix_th=0.05","-af","silencedetect=n=-40dB:d=2","-f","null","-"],{encoding:"utf8",timeout:180_000,maxBuffer:4_000_000});assert.equal(qc.status,0,"final decode failed");const lines=(qc.stderr??"").split("\n").filter(l=>/black_start|silence_(start|end)/.test(l));await fs.writeFile(path.join(out,"decode-diagnostics.txt"),lines.join("\n")+"\n");receipt.decodeDiagnostics=lines;
 execFileSync("ffmpeg",["-hide_banner","-v","error","-i",file,"-vf",`fps=${16/Number(probe.format.duration)},scale=480:-1,tile=4x4`,"-frames:v","1",path.join(out,"contact.jpg")],{timeout:90_000});
 receipt.complete=false;receipt.qualityStatus="actual export; provider HTTP count and human visual/listening review still required"; await stamp("native-export-awaiting-provider-audit");
} catch(e) {
 receipt.complete=false;receipt.failure=String(e instanceof Error?e.message:e).replace(/(token|password|cookie)=[^&\s]+/gi,"$1=[redacted]").slice(0,300);await stamp(String(receipt.stage));throw Error("Native proof stopped; inspect sanitized receipt. No retry.");
}
