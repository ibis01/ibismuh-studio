// Actual isolated canonical API/DB fixture. Synthetic non-speech PCM tests
// receipt/authorization only; no local model inference or media-render claim.
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
const mark="sl01e3"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"sl01e3-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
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
 const lease=await claimJob(second.id,"sl01e3-fixture-worker");assert.equal(lease.claimed,true);const payload={version:1,deckFingerprint:fp};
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
 // Explicit approved V3 workshop fixture. A non-musical test tone is
 // admitted solely through the real workshop authority; no score composed.
 const {requestOriginalMusic,approveOriginalMusic}=await import("../src/lib/ibismuh/studio-original-music");
 const {originalMusicProviderFor,ORIGINAL_MUSIC_VERSION_V3,ORIGINAL_MUSIC_VERSION_V2}=await import("../src/lib/ibismuh/original-music-recipe");
 const {runProcess}=await import("../src/lib/ibismuh/proc"),{measureLoudness}=await import("../src/lib/ibismuh/audiomix");
 const bed=path.join(root,"synthetic-bed.flac");await runProcess("ffmpeg",["-nostdin","-y","-v","error","-f","lavfi","-i","aevalsrc=0.2*sin(2*PI*220*t):s=48000:d=60","-ac","2","-c:a","flac",bed],{timeoutMs:30000,label:"Non-musical SL01E3 authority tone"});
 const tone=await fs.readFile(bed),toneHash=sha(tone),loud=await measureLoudness(bed);assert.ok(loud);assert.ok(Math.abs(loud.integratedLUFS+16)<=2);assert.ok(loud.truePeakDBTP<=-1);
 async function seedWorkshop(version:typeof ORIGINAL_MUSIC_VERSION_V3|typeof ORIGINAL_MUSIC_VERSION_V2,actor:typeof owner,seed:number,durationSec=60){
   const request=await withCtx(actor.ctx,()=>requestOriginalMusic({version,mood:"documentary",energy:"low",durationSec,seed}));const job=await db.job.findUniqueOrThrow({where:{id:request.jobId}}),binding=JSON.parse(job.payload??"");
   const key=`original-music/${actor.ctx.organizationId}/${binding.trackId}/attempt-1-${toneHash}.flac`;await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),tone,{flag:"wx"});
   await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date(),progress:1,attempts:1}});
   const prov={version:1,jobId:job.id,recipeFingerprint:binding.recipeFingerprint,controls:binding.controls,recipe:binding.recipe,sha256:toneHash,bytes:tone.length,durationSec,sampleCount:durationSec*48000,integratedLufs:loud.integratedLUFS,truePeakDbtp:loud.truePeakDBTP};
   const track=await db.musicTrack.create({data:{id:binding.trackId,organizationId:actor.ctx.organizationId,name:"Fictional non-musical test fixture",moods:binding.recipe.engine.moods.join(","),genre:binding.recipe.engine.genre,filePath:key,fileSizeBytes:tone.length,durationSec,isOriginal:true,isActive:false,licenseType:"Ibismuh Studio Original",licenseCategory:"platform_owned",commercialUse:true,attributionRequired:false,licenseEvidence:"Synthetic authority fixture only; not V3 composed music",sourceProvider:originalMusicProviderFor(version),territory:"*",fingerprint:toneHash,storageFingerprint:toneHash,rightsVerifiedAt:new Date(),provenanceJson:canonicalStringify(prov)}});return {track,job};
 }
 const tr=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V3,owner,1961),oldVersion=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V2,owner,1962),foreignTrack=await seedWorkshop(ORIGINAL_MUSIC_VERSION_V3,foreign,1963);
 const {GET:tracks}=await import("../src/app/api/videos/authored-slide-music/route");const {GET:mixState,POST:mixAction}=await import("../src/app/api/videos/[id]/authored-slides/music/route");const {GET:mixAudio}=await import("../src/app/api/videos/[id]/authored-slides/music/audio/route");const {runAuthoredMusicJob}=await import("../src/lib/ibismuh/authored-slide-music-service");
 const controls={trackId:tr.track.id,gain:.12,fadeInSec:.5,fadeOutSec:1,duckIntensity:"standard"};const v6Input={...source,captions:true,music:controls,expectedFingerprint:newFp};const revise=(p:unknown)=>save(req(base(newId)+"/authored-slides/revisions",owner.token,p),scope(newId));
 assert.equal((await revise(v6Input)).status,409); // inactive candidate, no implicit approval
 await withCtx(owner.ctx,()=>approveOriginalMusic(tr.job.id));await withCtx(owner.ctx,()=>approveOriginalMusic(oldVersion.job.id));await withCtx(foreign.ctx,()=>approveOriginalMusic(foreignTrack.job.id));
 const catalog=await tracks(req("/api/videos/authored-slide-music",owner.token));assert.equal(catalog.status,200);assert.deepEqual((await catalog.json()).tracks.map((x:{id:string})=>x.id),[tr.track.id]);
 assert.equal((await revise({...v6Input,music:{...controls,trackId:oldVersion.track.id}})).status,404);assert.equal((await revise({...v6Input,music:{...controls,trackId:foreignTrack.track.id}})).status,404);assert.equal((await revise({...v6Input,music:{...controls,gain:0}})).status,400);
 // Seed a synthetic historical transport receipt only to verify exact source
 // selection. The native adapter independently rejects non-video bytes; no
 // renderer is called by this fixture and no picture parity is claimed.
 const picture=Buffer.from("SL01E3 synthetic transport only"),pictureHash=sha(picture),pictureKey=`${newId}/authored/${newFp}/final-fixture-1.mp4`;
 await fs.mkdir(path.dirname(path.join(root,pictureKey)),{recursive:true});await fs.writeFile(path.join(root,pictureKey),picture);
 const priorReceipt={fingerprint:newFp,sceneRef:null,key:pictureKey,sha256:pictureHash,bytes:picture.length,frames:1800,jobId:"fixture",leaseToken:1,version:5,aspect:"16:9",width:1920,height:1080,fps:30,audioStreams:1,blackFrames:0,narrationFingerprint:ref.fingerprint,captionFingerprint:v5.captions.fingerprint,captionQc:{contract:"authored-slide-captions-v5",cues:8,checkedCueFrames:8,checkedClearFrames:8,minGlyphRecall:1,minPanelRecall:1,frameCount:1800},narrationQc:{sourceSha256:assembled.receipt.sourceHash,sourceSamples:2880000,audioSamples:2880000,decodedSamples:2880512,primingSamples:1024,paddingSamples:512,integratedLUFS:-16,truePeakDBTP:-2}};
 await db.video.update({where:{id:newId},data:{hasVideo:true,status:"ready",authoredSlideArtifactsJson:JSON.stringify({final:priorReceipt})}});
 const created6=await revise(v6Input);assert.equal(created6.status,201,await created6.clone().text());const v6=(await created6.json()).video,id6=String(v6.id),fp6=v6.authoredSlideDeck.fingerprint;assert.equal(v6.authoredSlideDeck.version,6);assert.equal(v6.authoredSlideDeck.music.serverBoundTrack.trackHash,toneHash);
 const fresh6=await db.video.findUniqueOrThrow({where:{id:id6}});assert.ok(fresh6.hasVoiceover&&fresh6.musicEnabled&&fresh6.burnCaptions);assert.equal(fresh6.authoredSlideMusicJson,null);assert.equal(await db.job.count({where:{entityId:id6}}),0);
 const pv=await preview(req(base(id6)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:fp6}),scope(id6));assert.equal(pv.status,202);const pjob=await db.job.findFirstOrThrow({where:{entityId:id6,kind:"render",status:"pending"}}),pp=JSON.parse(pjob.payload??"").authoredSlides;assert.equal(pp.sceneRef,"s2");assert.ok(pp.narrationFingerprint&&pp.captionFingerprint);assert.equal(pp.musicFingerprint,undefined);assert.equal((await cancel(req(base(id6)+"/cancel",owner.token,{}),scope(id6))).status,200);
 const murl=base(id6)+"/authored-slides/music",prepare={action:"prepare",expectedFingerprint:fp6},actMix=(p:unknown,token=owner.token)=>mixAction(req(murl,token,p),scope(id6)),final6={mode:"slides",expectedFingerprint:fp6,music:true,subtitles:true};
 assert.equal((await actMix(prepare,viewer.token)).status,403);assert.equal((await actMix(prepare,foreign.token)).status,404);assert.equal((await render(req(base(id6)+"/render",owner.token,final6),scope(id6))).status,409);
 const competingMix=await Promise.all([actMix(prepare),actMix(prepare)]);assert.deepEqual(competingMix.map(r=>r.status).sort(),[202,409]);let j=await db.job.findFirstOrThrow({where:{entityId:id6,kind:"voiceover",status:"pending"}});
 assert.equal((await cancel(req(base(id6)+"/cancel",owner.token,{}),scope(id6))).status,200);assert.equal((await actMix(prepare)).status,202);j=await db.job.findFirstOrThrow({where:{entityId:id6,kind:"voiceover",status:"pending"}});
 const mixLease=await claimJob(j.id,"sl01e3-mix-fixture");assert.equal(mixLease.claimed,true);const mixPayload=JSON.parse(j.payload??"").authoredMusicMix;
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(j.id,mixLease.leaseToken+1,()=>runAuthoredMusicJob(id6,mixPayload)),/lease lost/i);await runWithJobLease(j.id,mixLease.leaseToken,()=>runAuthoredMusicJob(id6,mixPayload));});await db.job.update({where:{id:j.id},data:{status:"done",endedAt:new Date()}});
 const mState=await mixState(req(murl,owner.token),scope(id6));assert.equal(mState.status,200,await mState.clone().text());const m=(await mState.json()).mix;assert.equal(m.approved,false);assert.equal(m.qc.audioSamples,2880000);assert.ok(m.qc.truePeakDBTP<=-1);assert.equal((await render(req(base(id6)+"/render",owner.token,final6),scope(id6))).status,409);
 const aud=await mixAudio(req(murl+"/audio",owner.token),scope(id6));assert.equal(aud.status,200);const audible=Buffer.from(await aud.arrayBuffer());assert.equal(sha(audible),m.qc.sourceSha256);assert.equal((await mixAudio(req(murl+"/audio",foreign.token),scope(id6))).status,404);
 const approveMix={action:"approve",expectedFingerprint:fp6,expectedMixFingerprint:m.fingerprint};assert.equal((await actMix({...approveMix,expectedMixFingerprint:"0".repeat(64)})).status,409);assert.equal((await actMix(approveMix)).status,200);
 assert.equal((await render(req(base(id6)+"/render",owner.token,{...final6,music:false}),scope(id6))).status,400);
 const admitted=await render(req(base(id6)+"/render",owner.token,final6),scope(id6));assert.equal(admitted.status,202,await admitted.clone().text());const queued=await db.job.findFirstOrThrow({where:{entityId:id6,kind:"render",status:"pending"}}),sealed=JSON.parse(queued.payload??"").authoredSlides;assert.equal(sealed.musicFingerprint,m.fingerprint);assert.deepEqual(sealed.pictureSource,{videoId:newId,sha256:pictureHash});assert.equal((await cancel(req(base(id6)+"/cancel",owner.token,{}),scope(id6))).status,200);
 const mixRow=await db.video.findUniqueOrThrow({where:{id:id6}}),mixReceipt=JSON.parse(mixRow.authoredSlideMusicJson??"");const corrupted=Buffer.from(audible);corrupted[100]^=1;await fs.writeFile(path.join(root,mixReceipt.key),corrupted);assert.equal((await mixAudio(req(murl+"/audio",owner.token),scope(id6))).status,409);await fs.writeFile(path.join(root,mixReceipt.key),audible);
 await db.musicTrack.update({where:{id:tr.track.id},data:{isActive:false}});assert.equal((await render(req(base(id6)+"/render",owner.token,final6),scope(id6))).status,409);assert.equal((await mixAudio(req(murl+"/audio",owner.token),scope(id6))).status,409);
 // Explicit off revision remains recoverable even after revoked score.
 const off=await save(req(base(id6)+"/authored-slides/revisions",owner.token,{...source,captions:true,music:null,expectedFingerprint:fp6}),scope(id6));assert.equal(off.status,201,await off.clone().text());const offVideo=(await off.json()).video;assert.equal(offVideo.authoredSlideDeck.version,5);const offRow=await db.video.findUniqueOrThrow({where:{id:offVideo.id}});assert.equal(offRow.authoredSlideMusicJson,null);assert.equal(offRow.musicEnabled,false);assert.equal(offRow.hasVoiceover,true);
 assert.equal(networkCalls,0);assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);
 console.log("PASS SL01E3 real synthetic non-musical PCM/FLAC approved V3 authority, whole-mix durable prepare/approve, exact AAC samples, source picture binding, tamper/revoke/off and zero provider; synthetic historical transport only");
}finally{globalThis.fetch=before;for(const id of orgs)await db.organization.delete({where:{id}}).catch(()=>undefined);for(const id of users)await db.user.delete({where:{id}}).catch(()=>undefined);await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
