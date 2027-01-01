// Actual isolated canonical API/DB fixture. Synthetic non-speech PCM tests
// receipt/authorization only; no local model inference or media-render claim.
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { NextRequest } from "next/server";
const mark="sl01e2"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"sl01e2-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:uploadPhoto}=await import("../src/app/api/videos/authored-slide-assets/route");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:save}=await import("../src/app/api/videos/[id]/authored-slides/revisions/route");
const {GET:state,POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {GET:srt}=await import("../src/app/api/videos/[id]/authored-slides/narration/captions/route");
const {POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {GET:audio}=await import("../src/app/api/videos/[id]/authored-slides/narration/audio/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {POST:legacyVoiceover}=await import("../src/app/api/videos/[id]/voiceover/route");
const {assembleAuthoredNarration,runAuthoredNarrationJob}=await import("../src/lib/ibismuh/authored-slide-narration");
const {readAuthoredSlidesDeck,authorSlides}=await import("../src/lib/ibismuh/authored-slides-source");
const {canonicalStringify}=await import("../src/lib/ibismuh/canonical");
const {pcmToWav}=await import("../src/lib/ibismuh/wav");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");registerDefaultHandlers();
const orgs:string[]=[],users:string[]=[];
async function actor(role:string,suffix:string,orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret);
 return {ctx:{userId:user.id,organizationId:org.id,role},token};
}
const owner=await actor("owner","owner"),foreign=await actor("owner","foreign"),viewer=await actor("viewer","viewer",owner.ctx.organizationId);
const req=(url:string,token:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const scope=(id:string)=>({params:Promise.resolve({id})}),base=(id:string)=>`/api/videos/${id}`,nurl=(id:string)=>base(id)+"/authored-slides/narration";
const source={topic:"Fictional narrated fixture",aspect:"16:9",voice:"piper:en_US-joe-medium",rows:Array.from({length:8},(_,i)=>({layout:"statement",headline:`Slide ${i+1}`,durationMs:i<4?8000:7000,narration:`Fictional sentence ${i+1}.`}))};
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const before=globalThis.fetch;let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw Error("Network forbidden in E1 fixture");};
try{
 const silent={topic:"Legacy",rows:[{layout:"statement",headline:"One",durationMs:2000},{layout:"statement",headline:"Two",durationMs:2000},{layout:"statement",headline:"Three",durationMs:2000}]};
 const legacy=authorSlides(silent).deck;assert.equal(legacy.version,1);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(legacy)),legacy);
 assert.throws(()=>authorSlides({...source,voice:"cloud-voice"}),/voice/);assert.throws(()=>authorSlides({...source,rows:source.rows.slice(0,7)}),/8–10/);assert.throws(()=>authorSlides({...source,rows:source.rows.map(r=>({...r,durationMs:6000}))}),/60–90/);assert.throws(()=>authorSlides({...source,rows:source.rows.map(r=>({...r,narration:""}))}),/Narration/);
 const created=await create(req("/api/videos/authored-slides",owner.token,source));assert.equal(created.status,201,await created.clone().text());const v=(await created.json()).video,id=String(v.id),fp=String(v.authoredSlideDeck.fingerprint);
 const initial=await db.video.findUniqueOrThrow({where:{id}});assert.equal(initial.hasVoiceover,false);assert.equal(initial.authoredSlideNarrationJson,null);assert.equal(await db.job.count({where:{entityId:id}}),0);
 const deck=readAuthoredSlidesDeck(initial.authoredSlideDeckJson??"");assert.equal(deck.version,4);if(deck.version!==4)throw Error("Wrong version");
 const generate={action:"generate",expectedFingerprint:fp};const renderBody={mode:"slides",expectedFingerprint:fp,music:false,subtitles:false};
 const getState=(token=owner.token)=>state(req(nurl(id),token),scope(id));const act=(body:unknown,token=owner.token)=>action(req(nurl(id),token,body),scope(id));
 assert.equal((await getState(foreign.token)).status,404);assert.equal((await act(generate,viewer.token)).status,403);assert.equal((await act({...generate,expectedFingerprint:"0".repeat(64)})).status,409);
 assert.equal((await legacyVoiceover(req(base(id)+"/voiceover",owner.token,{}),scope(id))).status,409);
 assert.equal((await render(req(base(id)+"/render",owner.token,renderBody),scope(id))).status,409);
 const competing=await Promise.all([act(generate),act(generate)]);assert.deepEqual(competing.map(r=>r.status).sort(),[202,409]);
 const first=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover"}});assert.equal(first.maxAttempts,2);assert.deepEqual(JSON.parse(first.payload??""),{authoredNarration:{version:1,deckFingerprint:fp}});
 const revision={...source,topic:"Next revision",expectedFingerprint:fp};
 assert.equal((await save(req(base(id)+"/authored-slides/revisions",owner.token,revision),scope(id))).status,409);
 assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);assert.equal((await db.job.findUniqueOrThrow({where:{id:first.id}})).status,"cancelled");
 assert.equal((await act(generate)).status,202);const second=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}});
 const lease=await claimJob(second.id,"sl01e2-fixture-worker");assert.equal(lease.claimed,true);const payload={version:1,deckFingerprint:fp};
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(second.id,lease.leaseToken+1,()=>runAuthoredNarrationJob(id,payload)),/lease lost/i);await assert.rejects(runWithJobLease(second.id,lease.leaseToken,()=>runAuthoredNarrationJob(id,{...payload,deckFingerprint:"0".repeat(64)})),/payload differs/);await assert.rejects(runWithJobLease(second.id,lease.leaseToken,()=>runAuthoredNarrationJob(id,payload)),/not configured/);});
 assert.equal((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideNarrationJson,null);
 // No real synthesis: measured 100ms fixture PCM, zero post-speech pad, exact
 // converted samples and a synthetic storage receipt seeded for auth tests.
 const pcm=Buffer.alloc(2205*2);for(let i=0;i<2205;i++)pcm.writeInt16LE(i%2?200:-200,i*2);
 const fixture={wav:pcmToWav(pcm,22050,1,16),sampleRate:22050,channels:1,durationMs:100};
 const long=Buffer.alloc(22050*9*2);long.writeInt16LE(500,0);
 const scratch=await fs.mkdtemp(path.join(root,"fixture-"));
 await assert.rejects(assembleAuthoredNarration(deck,[{...fixture,wav:pcmToWav(long,22050,1,16)},...Array(7).fill(fixture)],scratch,async()=>{}),/does not fit/);
 const assembled=await assembleAuthoredNarration(deck,Array(8).fill(fixture),scratch,async()=>{});assert.equal(assembled.wav.length,44+2880000*4);assert.equal(assembled.receipt.durationMs,60000);assert.equal(assembled.rows.length,8);assert.equal(assembled.rows[0].speechSamples,4800);assert.equal(assembled.rows.at(-1)?.endSample,2880000);assert.equal(assembled.receipt.sentenceSpans.length,8);assert.equal(assembled.receipt.wordSpans,undefined);
 const key=`${id}/authored/${fp}/narration-${second.id}-${lease.leaseToken}.wav`,binding={version:1,deckFingerprint:fp,voice:deck.voice,sourceSampleRate:assembled.sourceSampleRate,rows:assembled.rows,receipt:assembled.receipt,key,bytes:assembled.wav.length,jobId:second.id,leaseToken:lease.leaseToken};
 const fingerprint=sha(canonicalStringify(binding)),receipt={...binding,fingerprint,approval:null};
 await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),assembled.wav);
 await db.video.update({where:{id},data:{authoredSlideNarrationJson:JSON.stringify(receipt),hasVoiceover:true}});await db.job.update({where:{id:second.id},data:{status:"done",endedAt:new Date()}});
 const ready=await getState();assert.equal(ready.status,200,await ready.clone().text());assert.equal((await ready.json()).narration.approved,false);
 assert.equal((await render(req(base(id)+"/render",owner.token,renderBody),scope(id))).status,409);
 const approve={action:"approve",expectedFingerprint:fp,expectedNarrationFingerprint:fingerprint};assert.equal((await act(approve,viewer.token)).status,403);assert.equal((await act({...approve,expectedNarrationFingerprint:"a".repeat(64)})).status,409);
 const audition=await audio(req(nurl(id)+"/audio",owner.token),scope(id));assert.equal(audition.status,200);assert.equal(audition.headers.get("Cache-Control"),"private, no-store");assert.equal(sha(Buffer.from(await audition.arrayBuffer())),assembled.receipt.sourceHash);assert.equal((await audio(req(nurl(id)+"/audio",foreign.token),scope(id))).status,404);
 assert.equal((await act(approve)).status,200);assert.equal((await (await getState()).json()).narration.approved,true);
 const approved=await db.video.findUniqueOrThrow({where:{id}});
 assert.equal((await render(req(base(id)+"/render",owner.token,renderBody),scope(id))).status,202);
 const renderJob=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});assert.deepEqual(JSON.parse(renderJob.payload??""),{authoredSlides:{fingerprint:fp,sceneRef:null,narrationFingerprint:fingerprint}});
 assert.equal((await save(req(base(id)+"/authored-slides/revisions",owner.token,revision),scope(id))).status,409);
 assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 const changed=Buffer.from(assembled.wav);changed[100]^=1;await fs.writeFile(path.join(root,key),changed);
 assert.equal((await audio(req(nurl(id)+"/audio",owner.token),scope(id))).status,409);assert.equal((await render(req(base(id)+"/render",owner.token,renderBody),scope(id))).status,409);
 await fs.writeFile(path.join(root,key),assembled.wav);
 // Genuine append-only V5 creation references the earlier approved take;
 // it never creates a new voice job or copies the earlier private WAV.
 const captioned={...source,captions:true,expectedFingerprint:fp};
 const next=await save(req(base(id)+"/authored-slides/revisions",owner.token,captioned),scope(id));assert.equal(next.status,201,await next.clone().text());const nextVideo=(await next.json()).video,newId=String(nextVideo.id),newRow=await db.video.findUniqueOrThrow({where:{id:newId}}),newFp=nextVideo.authoredSlideDeck.fingerprint;
 assert.equal(nextVideo.authoredSlideDeck.version,5);assert.equal(newRow.burnCaptions,true);assert.equal(newRow.hasVoiceover,true);assert.equal(newRow.authoredSlideArtifactsJson,null);assert.equal(await db.job.count({where:{entityId:newId}}),0);
 assert.equal((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideNarrationJson,approved.authoredSlideNarrationJson);
 const ref=JSON.parse(newRow.authoredSlideNarrationJson??"");assert.equal(ref.version,2);assert.equal(ref.sourceVideoId,id);assert.equal(ref.sourceFingerprint,fingerprint);assert.equal(ref.sourceHash,assembled.receipt.sourceHash);assert.equal(ref.targetVideoId,newId);assert.equal(ref.key,undefined);assert.equal(ref.jobId,undefined);assert.notEqual(ref.fingerprint,fingerprint);
 await withCtx(owner.ctx,async()=>{const service=await import("../src/lib/ibismuh/authored-slide-narration");await service.authoredNarrationState(newRow);});
 const newState=()=>state(req(nurl(newId),owner.token),scope(newId));const nr=await newState();assert.equal(nr.status,200,await nr.clone().text());const v5=await nr.json();assert.equal(v5.narration.inheritedFromVideoId,id);assert.equal(v5.narration.approved,true);assert.equal(v5.narration.receipt.sourceHash,assembled.receipt.sourceHash);assert.equal(v5.captions.timingSource,"sentence-timestamps/proportional-words");assert.equal(v5.captions.cues.length,8);
 assert.deepEqual(v5.captions.cues.map((c:{text:string})=>c.text),source.rows.map(r=>r.narration));
 assert.deepEqual(v5.captions.cues.map((c:{startMs:number;endMs:number})=>[c.startMs,c.endMs]),assembled.receipt.sentenceSpans.map(s=>[s.startMs,s.endMs]));
 const download=await srt(req(nurl(newId)+"/captions",owner.token),scope(newId));assert.equal(download.status,200);const srtText=await download.text();assert.ok(srtText.includes("00:00:00,000 --> 00:00:00,100\nFictional sentence 1."));assert.equal((await srt(req(nurl(id)+"/captions",owner.token),scope(id))).status,409);assert.equal((await srt(req(nurl(newId)+"/captions",foreign.token),scope(newId))).status,404);
 assert.equal(sha(Buffer.from(await (await audio(req(nurl(newId)+"/audio",owner.token),scope(newId))).arrayBuffer())),assembled.receipt.sourceHash);
 // Invalid or stale source bytes, source reference/approval and mismatched
 // final captions setting must fail instead of silently rendering unscored.
 const finalV5={mode:"slides",expectedFingerprint:newFp,music:false,subtitles:true};
 assert.equal((await render(req(base(newId)+"/render",owner.token,{...finalV5,subtitles:false}),scope(newId))).status,400);
 const pre={action:"preview",sceneRef:"s2",expectedFingerprint:newFp};
 assert.equal((await preview(req(base(newId)+"/authored-slides",owner.token,pre),scope(newId))).status,202);
 let v5Job=await db.job.findFirstOrThrow({where:{entityId:newId,status:"pending"}});assert.deepEqual(JSON.parse(v5Job.payload??""),{authoredSlides:{fingerprint:newFp,sceneRef:"s2",narrationFingerprint:ref.fingerprint,captionFingerprint:v5.captions.fingerprint}});
 assert.equal((await cancel(req(base(newId)+"/cancel",owner.token,{}),scope(newId))).status,200);
 assert.equal((await render(req(base(newId)+"/render",owner.token,finalV5),scope(newId))).status,202);v5Job=await db.job.findFirstOrThrow({where:{entityId:newId,status:"pending"}});assert.deepEqual(JSON.parse(v5Job.payload??""),{authoredSlides:{fingerprint:newFp,sceneRef:null,narrationFingerprint:ref.fingerprint,captionFingerprint:v5.captions.fingerprint}});assert.equal((await cancel(req(base(newId)+"/cancel",owner.token,{}),scope(newId))).status,200);
 await fs.writeFile(path.join(root,key),changed);assert.equal((await newState()).status,409);assert.equal((await render(req(base(newId)+"/render",owner.token,finalV5),scope(newId))).status,409);await fs.writeFile(path.join(root,key),assembled.wav);
 const oldApproved=JSON.parse(approved.authoredSlideNarrationJson??"");await db.video.update({where:{id},data:{authoredSlideNarrationJson:JSON.stringify({...oldApproved,approval:null})}});assert.equal((await newState()).status,409);await db.video.update({where:{id},data:{authoredSlideNarrationJson:approved.authoredSlideNarrationJson}});
 const {fingerprint:unused,...refBody}=ref;assert.equal(unused,ref.fingerprint);
 const unrelated=await db.video.create({data:{organizationId:foreign.ctx.organizationId,topic:"Foreign take",niche:"fixture"}});const fake={...refBody,sourceVideoId:unrelated.id};await db.video.update({where:{id:newId},data:{authoredSlideNarrationJson:JSON.stringify({...fake,fingerprint:sha(canonicalStringify(fake))})}});assert.equal((await newState()).status,409);await db.video.update({where:{id:newId},data:{authoredSlideNarrationJson:newRow.authoredSlideNarrationJson}});
 // Explicit V9 captioned photo revision uses the same real auth/rights path
 // and the exact existing fictional approved non-speech source (no TTS).
 const photoBytes=await sharp({create:{width:480,height:640,channels:3,background:"#3764aa"}}).png().toBuffer();
 const form=new FormData();form.append("file",new File([new Uint8Array(photoBytes)],"fictional-v9.png",{type:"image/png"}));form.append("rights","owned");form.append("attested","true");form.append("creator","Fictional V9 test author");
 const uploaded=await uploadPhoto(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:form}));assert.equal(uploaded.status,201,await uploaded.clone().text());
 const asset=(await uploaded.json()).asset;
 const v9Input={...source,captions:true,expectedFingerprint:newFp,rows:source.rows.map((r,i)=>i===1?{...r,layout:"photo",image:{assetId:asset.assetId,fit:"contain"},presentation:"portrait-detail-v1"}:r)};
 const voiceJobs=await db.job.count({where:{kind:"voiceover",organizationId:owner.ctx.organizationId}});
 assert.equal((await save(req(base(newId)+"/authored-slides/revisions",foreign.token,v9Input),scope(newId))).status,404);
 const v9Response=await save(req(base(newId)+"/authored-slides/revisions",owner.token,v9Input),scope(newId));assert.equal(v9Response.status,201,await v9Response.clone().text());
 const v9=(await v9Response.json()).video,v9Id=String(v9.id),v9Fp=String(v9.authoredSlideDeck.fingerprint);
 assert.equal(v9.authoredSlideDeck.version,9);assert.equal(v9.authoredSlideDeck.audioMode,"narrated-captioned");assert.equal(v9.authoredSlideDeck.rows[1].presentation,"portrait-detail-v1");
 assert.equal((await save(req(base(newId)+"/authored-slides/revisions",owner.token,v9Input),scope(newId))).status,409);
 const v9Status=await state(req(nurl(v9Id),owner.token),scope(v9Id));assert.equal(v9Status.status,200);const v9Narration=await v9Status.json();
 assert.equal(v9Narration.narration.approved,true);assert.equal(v9Narration.narration.receipt.sourceHash,assembled.receipt.sourceHash);assert.deepEqual(v9Narration.captions.cues,v5.captions.cues);
 assert.equal(await db.job.count({where:{kind:"voiceover",organizationId:owner.ctx.organizationId}}),voiceJobs);
 assert.equal((await preview(req(base(v9Id)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:newFp}),scope(v9Id))).status,409);
 assert.equal((await preview(req(base(v9Id)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:v9Fp}),scope(v9Id))).status,202);
 let v9Job=await db.job.findFirstOrThrow({where:{entityId:v9Id,status:"pending"}});assert.deepEqual(JSON.parse(v9Job.payload??""),{authoredSlides:{fingerprint:v9Fp,sceneRef:"s2",narrationFingerprint:v9Narration.narration.fingerprint,captionFingerprint:v9Narration.captions.fingerprint}});
 assert.equal((await cancel(req(base(v9Id)+"/cancel",owner.token,{}),scope(v9Id))).status,200);
 assert.equal((await render(req(base(v9Id)+"/render",owner.token,{...finalV5,expectedFingerprint:v9Fp}),scope(v9Id))).status,202);
 v9Job=await db.job.findFirstOrThrow({where:{entityId:v9Id,status:"pending"}});assert.deepEqual(JSON.parse(v9Job.payload??""),{authoredSlides:{fingerprint:v9Fp,sceneRef:null,narrationFingerprint:v9Narration.narration.fingerprint,captionFingerprint:v9Narration.captions.fingerprint}});
 assert.equal((await cancel(req(base(v9Id)+"/cancel",owner.token,{}),scope(v9Id))).status,200);
 // A legacy 100ms measured take cannot be reinterpreted as a balanced
 // profile. Refusal happens before changing current revision or approval.
 const shortProfile={...v9Input,expectedFingerprint:v9Fp,captionProfile:"balanced-readable-v1"};
 const refusedProfile=await save(req(base(v9Id)+"/authored-slides/revisions",owner.token,shortProfile),scope(v9Id));
 assert.equal(refusedProfile.status,409);assert.match(await refusedProfile.text(),/too dense/);
 assert.equal((await db.video.findUniqueOrThrow({where:{id:v9Id}})).authoredSlideCurrentRootId,(await db.video.findUniqueOrThrow({where:{id:v9Id}})).authoredSlideRootId);
 assert.deepEqual((await (await state(req(nurl(v9Id),owner.token),scope(v9Id))).json()).captions.cues,v9Narration.captions.cues);
 // Positive normal authenticated creation/revision/approval/queue seam.
 // The PCM here is deliberately synthetic, not measured speech or a video proof.
 const balancedRootInput={...source,topic:"Fictional balanced caption profile",captions:true,rows:source.rows.map((r,i)=>i===1?{...r,layout:"photo",narration:"A metal plate touches the chip and carries heat away, helping the processor stay cool.",image:{assetId:asset.assetId,fit:"contain"},presentation:"portrait-detail-v1"}:r)};
 const oldProfileCreated=await create(req("/api/videos/authored-slides",owner.token,balancedRootInput));assert.equal(oldProfileCreated.status,201,await oldProfileCreated.clone().text());
 const oldProfileVideo=(await oldProfileCreated.json()).video,oldProfileId=String(oldProfileVideo.id),oldProfileFp=oldProfileVideo.authoredSlideDeck.fingerprint;
 const oldProfileDeck=readAuthoredSlidesDeck((await db.video.findUniqueOrThrow({where:{id:oldProfileId}})).authoredSlideDeckJson??"");assert.equal(oldProfileDeck.version,9);if(oldProfileDeck.version!==9||oldProfileDeck.audioMode!=="narrated-captioned")throw Error("Expected V9");
 const newVoiceResponse=await action(req(nurl(oldProfileId),owner.token,{action:"generate",expectedFingerprint:oldProfileFp}),scope(oldProfileId));assert.equal(newVoiceResponse.status,202);
 const fixtureVoiceJob=await db.job.findFirstOrThrow({where:{entityId:oldProfileId,kind:"voiceover",status:"pending"}}),fixtureLease=await claimJob(fixtureVoiceJob.id,"balanced-fixture-worker");assert.equal(fixtureLease.claimed,true);
 const frameCount=Math.round(22050*5.561),fixturePcm=Buffer.alloc(frameCount*2);for(let i=0;i<frameCount;i++)fixturePcm.writeInt16LE(Math.round(800*Math.sin(2*Math.PI*220*i/22050)),i*2);
 const measured=await assembleAuthoredNarration(oldProfileDeck,Array(8).fill({wav:pcmToWav(fixturePcm,22050,1,16),sampleRate:22050,channels:1,durationMs:5561}),await fs.mkdtemp(path.join(root,"balanced-fixture-")),async()=>{});
 const fixtureKey=`${oldProfileId}/authored/${oldProfileFp}/narration-${fixtureVoiceJob.id}-${fixtureLease.leaseToken}.wav`;
 const fixtureBinding={version:1,deckFingerprint:oldProfileFp,voice:oldProfileDeck.voice,sourceSampleRate:measured.sourceSampleRate,rows:measured.rows,receipt:measured.receipt,key:fixtureKey,bytes:measured.wav.length,jobId:fixtureVoiceJob.id,leaseToken:fixtureLease.leaseToken};
 const fixtureFingerprint=sha(canonicalStringify(fixtureBinding));
 await fs.mkdir(path.dirname(path.join(root,fixtureKey)),{recursive:true});await fs.writeFile(path.join(root,fixtureKey),measured.wav);
 await db.video.update({where:{id:oldProfileId},data:{authoredSlideNarrationJson:JSON.stringify({...fixtureBinding,fingerprint:fixtureFingerprint,approval:null}),hasVoiceover:true}});
 await db.job.update({where:{id:fixtureVoiceJob.id},data:{status:"done",endedAt:new Date()}});
 assert.equal((await action(req(nurl(oldProfileId),owner.token,{action:"approve",expectedFingerprint:oldProfileFp,expectedNarrationFingerprint:fixtureFingerprint}),scope(oldProfileId))).status,200);
 const oldProfileState=await (await state(req(nurl(oldProfileId),owner.token),scope(oldProfileId))).json();assert.ok(oldProfileState.captions.cues.some((c:{text:string;startMs:number;endMs:number})=>c.text==="cool."&&c.endMs-c.startMs<400));
 const beforeProfileJobs=await db.job.count({where:{organizationId:owner.ctx.organizationId,kind:"voiceover"}});
 const upgrade={...balancedRootInput,expectedFingerprint:oldProfileFp,captionProfile:"balanced-readable-v1"};
 const newProfileResponse=await save(req(base(oldProfileId)+"/authored-slides/revisions",owner.token,upgrade),scope(oldProfileId));assert.equal(newProfileResponse.status,201,await newProfileResponse.clone().text());
 const newProfileVideo=(await newProfileResponse.json()).video,profileId=String(newProfileVideo.id),profileFp=newProfileVideo.authoredSlideDeck.fingerprint;
 assert.equal(newProfileVideo.authoredSlideDeck.captionProfile,"balanced-readable-v1");assert.notEqual(profileFp,oldProfileFp);
 const profileState=await (await state(req(nurl(profileId),owner.token),scope(profileId))).json();
 assert.equal(profileState.narration.approved,true);assert.equal(profileState.narration.inheritedFromVideoId,oldProfileId);assert.equal(profileState.narration.receipt.sourceHash,measured.receipt.sourceHash);
 assert.notEqual(profileState.captions.fingerprint,oldProfileState.captions.fingerprint);
 const normalize=(str:string)=>str.trim().split(/\s+/).join(" ");assert.equal(normalize(profileState.captions.cues.map((c:{text:string})=>c.text).join(" ")),normalize(oldProfileState.captions.cues.map((c:{text:string})=>c.text).join(" ")));
 assert.ok(profileState.captions.cues.every((c:{startMs:number;endMs:number})=>c.endMs-c.startMs>=1334));
 assert.deepEqual((await (await state(req(nurl(oldProfileId),owner.token),scope(oldProfileId))).json()).captions,oldProfileState.captions);
 assert.equal(await db.job.count({where:{organizationId:owner.ctx.organizationId,kind:"voiceover"}}),beforeProfileJobs);
 assert.equal((await preview(req(base(profileId)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:profileFp}),scope(profileId))).status,202);
 const queuedProfile=await db.job.findFirstOrThrow({where:{entityId:profileId,status:"pending"}});assert.deepEqual(JSON.parse(queuedProfile.payload??""),{authoredSlides:{fingerprint:profileFp,sceneRef:"s2",narrationFingerprint:profileState.narration.fingerprint,captionFingerprint:profileState.captions.fingerprint}});
 assert.equal((await cancel(req(base(profileId)+"/cancel",owner.token,{}),scope(profileId))).status,200);
 const styleResponse=await save(req(base(profileId)+"/authored-slides/revisions",owner.token,{...balancedRootInput,expectedFingerprint:profileFp,captionAppearance:"cinema-dark-v1"}),scope(profileId));
 assert.equal(styleResponse.status,201,await styleResponse.clone().text());
 const styled=(await styleResponse.json()).video,styledId=String(styled.id),styledFp=styled.authoredSlideDeck.fingerprint;
 assert.equal(styled.authoredSlideDeck.captionAppearance,"cinema-dark-v1");assert.equal(styled.authoredSlideDeck.captionProfile,"balanced-readable-v1");assert.notEqual(styledFp,profileFp);
 const styledState=await (await state(req(nurl(styledId),owner.token),scope(styledId))).json();
 assert.deepEqual(styledState.captions.cues,profileState.captions.cues);
 assert.equal(styledState.narration.approved,true);assert.equal(styledState.narration.receipt.sourceHash,measured.receipt.sourceHash);
 assert.equal(await db.job.count({where:{organizationId:owner.ctx.organizationId,kind:"voiceover"}}),beforeProfileJobs);
 assert.deepEqual((await (await state(req(nurl(profileId),owner.token),scope(profileId))).json()).captions,profileState.captions);
 const revertProfile=await save(req(base(styledId)+"/authored-slides/revisions",owner.token,{...balancedRootInput,expectedFingerprint:styledFp,captionProfile:null,captionAppearance:null}),scope(styledId));assert.equal(revertProfile.status,201,await revertProfile.clone().text());assert.equal((await revertProfile.json()).video.authoredSlideDeck.fingerprint,oldProfileFp);
 console.log("PASS authenticated balanced caption profile: immutable same-clock source, exact old version, no new voice job, correct queue binding and explicit reset");
 await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"restricted"}});assert.equal((await render(req(base(v9Id)+"/render",owner.token,{...finalV5,expectedFingerprint:v9Fp}),scope(v9Id))).status,409);
 // Explicit reset removes the photo role and returns exact historical V5
 // content while preserving both old immutable revisions.
 const reset=await save(req(base(v9Id)+"/authored-slides/revisions",owner.token,{...source,captions:true,expectedFingerprint:v9Fp}),scope(v9Id));assert.equal(reset.status,201,await reset.clone().text());const resetVideo=(await reset.json()).video,resetId=String(resetVideo.id);assert.equal(resetVideo.authoredSlideDeck.version,5);assert.equal(resetVideo.authoredSlideDeck.fingerprint,newFp);
 // A changed text/clock receives no reused approval; V5 previews and final
 // refuse until newly measured & approved via the normal voice path.
 const edit={...source,captions:true,expectedFingerprint:newFp,rows:source.rows.map((r,i)=>i===0?{...r,narration:"Changed sentence."}:r)};
 const altered=await save(req(base(resetId)+"/authored-slides/revisions",owner.token,edit),scope(resetId));assert.equal(altered.status,201,await altered.clone().text());const alteredVideo=(await altered.json()).video,alteredId=String(alteredVideo.id);const fresh=await db.video.findUniqueOrThrow({where:{id:alteredId}});assert.equal(fresh.hasVoiceover,false);assert.equal(fresh.authoredSlideNarrationJson,null);assert.equal((await preview(req(base(alteredId)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:alteredVideo.authoredSlideDeck.fingerprint}),scope(alteredId))).status,409);assert.equal((await render(req(base(alteredId)+"/render",owner.token,{...finalV5,expectedFingerprint:alteredVideo.authoredSlideDeck.fingerprint}),scope(alteredId))).status,409);
 assert.equal((await newState()).status,200);assert.equal((await audio(req(nurl(id)+"/audio",owner.token),scope(id))).status,200);
 assert.equal(networkCalls,0);assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);
 await import("./test-sl01e2-balanced-caption-profile.mts");
 await import("./test-slides-cinematic-caption-overlay.mts");
 console.log("PASS SL01E2 canonical V5/V9 exact retained measured caption windows, same-lineage immutable approval, no new voice job, exact SRT/queue, foreign/tamper/refusal, source edit invalidation; synthetic PCM only");
}finally{globalThis.fetch=before;for(const id of orgs)await db.organization.delete({where:{id}}).catch(()=>undefined);for(const id of users)await db.user.delete({where:{id}}).catch(()=>undefined);await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
