// Actual authenticated native Story/Slides fixture. Only the spawned test
// executable emits explicitly fictional PCM; no actual model, provider or render.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
const mark="stocknarration"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"stock-narration-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject,updateProject,getProjectState}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateNarrationReceipt,startRender}=await import("../src/lib/ibismuh/pipeline");
const {safeAssetPath}=await import("../src/lib/ibismuh/dto-mappers");
const {DIRECT_VOICES}=await import("../src/lib/ibismuh/providers/direct-voice-contract");
const {localNarrationIdentity,narrationReceiptMatchesVoice}=await import("../src/lib/ibismuh/providers/story-local-tts");
const {voicesForLane}=await import("../src/lib/ibismuh/studio-catalogs");
const {authorSlides,readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:save}=await import("../src/app/api/videos/[id]/authored-slides/revisions/route");
const {GET:state,POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {GET:audio}=await import("../src/app/api/videos/[id]/authored-slides/narration/audio/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {runAuthoredNarrationJob}=await import("../src/lib/ibismuh/authored-slide-narration");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");registerDefaultHandlers();
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
let orgId="",userId="",projectId="",calls=0;
const oldFetch=globalThis.fetch,refuse=()=>{calls++;throw Error("Network forbidden in native stock fixture");};globalThis.fetch=async()=>refuse();__installTestTransport(refuse);
const worker=path.join(root,"synthetic-voice-worker");
try {
 await fs.writeFile(worker,`#!/usr/bin/python3
import sys,json,wave,struct
from pathlib import Path
req=json.loads(Path(sys.argv[sys.argv.index('--request')+1]).read_text())
out=Path(sys.argv[sys.argv.index('--out')+1])
assert req['voice'] in ('kokoro:bf_emma','kokoro:af_heart') and req['purpose']=='project'
rate=24000
frames=48000
parts=[]
# Different fictional PCM for each chosen identity, not speech.
level=500 if req['voice']=='kokoro:bf_emma' else 700
for i,text in enumerate(req['texts']):
 with wave.open(str(out/f'{i:03d}.wav'),'wb') as f:
  f.setparams((1,2,rate,0,'NONE','not compressed'));f.writeframes(struct.pack('<h',level)*frames)
 parts.append({'frames':frames,'sampleRate':rate,'wallMs':1})
(out/'receipt.json').write_text(json.dumps({'voice':req['voice'],'purpose':'project','parts':parts,'modelLoadMs':1,'maxRssKiB':1}))
`,{mode:0o700});
 orgId=(await db.organization.create({data:{name:mark,slug:mark}})).id;
 userId=(await db.user.create({data:{email:mark+"@fixture.test",name:"Fictional",passwordHash:"fixture"}})).id;
 await db.membership.create({data:{organizationId:orgId,userId,role:"owner"}});
 const api=await db.apiToken.create({data:{userId,jti:mark,name:"fixture",expiresAt:new Date(Date.now()+3600000)}}),token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:userId},secret);
 const ctx={organizationId:orgId,userId,role:"owner"},scoped=<T>(f:()=>Promise<T>)=>withCtx(ctx,f);
 const req=(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
 assert.equal(voicesForLane("story")[0].id,"tongtong");assert.equal(voicesForLane("classic").filter(v=>v.id.includes(":")).length,2);
 const source={topic:"Fictional narrated fixture",aspect:"16:9",voice:"kokoro:bf_emma",rows:Array.from({length:8},(_,i)=>({layout:"statement",headline:`Slide ${i+1}`,durationMs:i<4?8000:7000,narration:`Fictional sentence ${i+1}.`}))};
 for(const v of DIRECT_VOICES){const d=authorSlides({...source,voice:v.voiceId}).deck;assert.equal(d.version,4);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(d)),d);assert.equal(localNarrationIdentity(v.voiceId)?.model,v.model);}
 assert.throws(()=>authorSlides({...source,voice:"kokoro:af_unknown"}),/voice/);
 await assert.rejects(scoped(()=>createProject({lane:"classic",topic:"Fixture",voice:source.voice})),/Classic supports Michael and Joe only/);
 await assert.rejects(scoped(()=>createProject({lane:"slides",topic:"Fixture",voice:source.voice})),/only in Story and Classic/);
 await assert.rejects(scoped(()=>createProject({lane:"story",topic:"Fixture",voice:"kokoro:af_unknown"})),/unknown voice/);
 const scenes=[{narration:"A fictional bridge is inspected.",visualIntent:"Illustrative bridge"},{narration:"The findings are recorded.",visualIntent:"Illustrative checklist"}];
 const story=await scoped(()=>createProject({lane:"story",topic:"Fictional bridge inspection",voice:source.voice,script:scenes.map(s=>s.narration).join("\n\n"),scenes}));projectId=story.project.id;
 const original=await scoped(()=>compilePlan(projectId));assert.equal(original.plannerMeta.llmPass,"skipped");
 await assert.rejects(scoped(()=>generateNarrationReceipt(projectId)),/not configured/);assert.equal(await db.audioReceiptRecord.count({where:{projectId}}),0);
 process.env.IBISMUH_LOCAL_TTS_PYTHON=worker;process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=root;
 const measured=await scoped(()=>generateNarrationReceipt(projectId));assert.equal(measured.audioReceipt.model,"Kokoro-82M-v1.0/bf_emma");assert.equal(measured.audioReceipt.durationMs,4000);assert.equal(measured.audioReceipt.sampleRate,24000);assert.equal(measured.audioReceipt.sentenceSpans?.length,2);assert.equal(measured.planRevision.plan.audioReceipt?.sourceHash,measured.audioReceipt.sourceHash);
 const asset=await db.assetRecord.findUniqueOrThrow({where:{id:measured.narrationAssetId}});assert.match(asset.storageKey,/narration-[a-f0-9]{64}\.wav$/);const originalBytes=await fs.readFile(safeAssetPath(asset.storageKey));
 await scoped(()=>updateProject(projectId,{voice:"kokoro:af_heart"}));assert.equal((await scoped(()=>getProjectState(projectId))).audioReceipt,null);
 assert.equal(narrationReceiptMatchesVoice(measured.audioReceipt,"kokoro:af_heart",scenes.map(s=>s.narration).join(" ")),false);
 await scoped(()=>compilePlan(projectId));const changed=await scoped(()=>generateNarrationReceipt(projectId));assert.equal(changed.audioReceipt.model,"Kokoro-82M-v1.0/af_heart");assert.notEqual(changed.audioReceipt.sourceHash,measured.audioReceipt.sourceHash);assert.deepEqual(await fs.readFile(safeAssetPath(asset.storageKey)),originalBytes);
 // A persisted unsupported namespace must never turn into tongtong fallback.
 await db.studioProject.update({where:{id:projectId},data:{voice:"kokoro:unknown"}});await assert.rejects(scoped(()=>generateNarrationReceipt(projectId)),/unknown local stock voice/);await assert.rejects(scoped(()=>compilePlan(projectId)),/unknown local stock voice/);await assert.rejects(scoped(()=>startRender(projectId)),/unknown local stock voice/);
 // Actual authored V4 → worker lease → verified PCM/approval. No render.
 const created=await create(req("/api/videos/authored-slides", source));assert.equal(created.status,201,await created.clone().text());const video=(await created.json()).video,id=video.id,fp=video.authoredSlideDeck.fingerprint;
 const scope={params:Promise.resolve({id})},url=`/api/videos/${id}/authored-slides/narration`,act=(body:unknown)=>action(req(url,body),scope);
 assert.equal(await db.job.count({where:{entityId:id}}),0);assert.equal((await render(req(`/api/videos/${id}/render`,{mode:"slides",expectedFingerprint:fp,music:false,subtitles:false}),scope)).status,409);
 assert.equal((await act({action:"generate",expectedFingerprint:fp})).status,202);const job=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}});const lease=await claimJob(job.id,"stock-fixture");assert.ok(lease.claimed);
 const payload={version:1,deckFingerprint:fp};await scoped(()=>assert.rejects(runWithJobLease(job.id,lease.leaseToken+1,()=>runAuthoredNarrationJob(id,payload)),/lease lost/i));
 await scoped(()=>runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredNarrationJob(id,payload)));
 await db.job.updateMany({where:{id:job.id,leaseToken:lease.leaseToken,status:"running"},data:{status:"done",endedAt:new Date()}});
 const ready=await state(req(url),scope);assert.equal(ready.status,200,await ready.clone().text());const narr=(await ready.json()).narration;assert.equal(narr.voice,source.voice);assert.equal(narr.receipt.model,"Kokoro-82M-v1.0/bf_emma");assert.equal(narr.receipt.durationMs,60000);assert.equal(narr.rows[0].speechSamples,96000);assert.equal(narr.rows.at(-1).endSample,2880000);assert.equal(narr.approved,false);
 const audition=await audio(req(url+"/audio"),scope);assert.equal(audition.status,200);assert.equal((await audition.arrayBuffer()).byteLength,44+2880000*4);
 assert.equal((await act({action:"approve",expectedFingerprint:fp,expectedNarrationFingerprint:narr.fingerprint})).status,200);
 const next=await save(req(`/api/videos/${id}/authored-slides/revisions`,{...source,voice:"kokoro:af_heart",expectedFingerprint:fp}),scope);assert.equal(next.status,201,await next.clone().text());const nextVideo=(await next.json()).video;assert.equal(nextVideo.authoredSlideDeck.voice,"kokoro:af_heart");assert.notEqual(nextVideo.authoredSlideDeck.fingerprint,fp);assert.equal((await db.video.findUniqueOrThrow({where:{id:nextVideo.id}})).authoredSlideNarrationJson,null);assert.ok((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideNarrationJson);
 assert.equal(await db.usageRecord.count({where:{organizationId:orgId}}),0);assert.equal(calls,0);
 console.log("PASS native stock narration: 14 exact deck identities, Classic/default gates, Story immutable measured revision and stale voice rejection; actual Slides leased synthetic PCM, explicit approval and changed-voice invalidation. Zero network/provider usage, no speech or render.");
}finally{__installTestTransport(null);globalThis.fetch=oldFetch;if(projectId)await fs.rm(safeAssetPath(projectId),{recursive:true,force:true});if(orgId)await db.organization.deleteMany({where:{id:orgId}});if(userId)await db.user.deleteMany({where:{id:userId}});await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
