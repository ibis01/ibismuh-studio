// V11 normal authenticated source photo + guide, approved synthetic PCM;
// native selected preview in CI, no provider or full export.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {spawnSync} from "node:child_process";
import {NextRequest} from "next/server";
const mark="signal"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark)),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:upload}=await import("../src/app/api/videos/authored-slide-assets/route");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {runAuthoredSlidesJob}=await import("../src/lib/ibismuh/authored-slides");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {POST:revision}=await import("../src/app/api/videos/[id]/authored-slides/revisions/route");
const {assembleAuthoredNarration,getApprovedAuthoredNarration}=await import("../src/lib/ibismuh/authored-slide-narration");
const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {isAuthoredNarratedDeck}=await import("../src/lib/ibismuh/authored-slides-contract");
const {compilePhotoSignalDeckPlans}=await import("../src/lib/ibismuh/authored-photo-signal-deck");
const {compileGuidedDeckPlans}=await import("../src/lib/ibismuh/authored-guided-flow-deck");
const {canonicalStringify}=await import("../src/lib/ibismuh/canonical");
const {pcmToWav}=await import("../src/lib/ibismuh/wav");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const ids:{org:string;user:string}[]=[];
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}}),user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fixture",passwordHash:"fixture"}});
 ids.push({org:org.id,user:user.id});await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 return {ctx:{userId:user.id,organizationId:org.id,role},token:await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret)};
}
const owner=await actor("owner","a"),foreign=await actor("owner","b"),viewer=await actor("viewer","c");
const req=(url:string,token:string,body:unknown)=>new NextRequest("http://localhost"+url,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(body)});
const scope=(id:string)=>({params:Promise.resolve({id})}),base=(id:string)=>"/api/videos/"+id,sha=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"],narration="The chip gets hot. A metal plate carries heat. The cooling system releases heat.";
const pixels=await sharp({create:{width:720,height:480,channels:3,background:"#315682"}}).composite([{input:Buffer.from('<svg width="720" height="480"><rect x="195" y="160" width="290" height="120" rx="12" fill="#b2bdc9"/></svg>')}]).png().toBuffer();
const form=new FormData();form.append("file",new File([new Uint8Array(pixels)],"fixture.png",{type:"image/png"}));form.append("rights","owned");form.append("attested","true");form.append("creator","Fictional fixture");
const uploaded=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:form}));assert.equal(uploaded.status,201,await uploaded.clone().text());const {asset}=await uploaded.json();
const selection={assetSha256:asset.contentHash,label:"metal opening",sentenceIndex:1,region:{x:250,y:310,width:450,height:310}};
const photo={layout:"photo",headline:"Look inside the metal opening",durationMs:8000,narration:"Look closely at this part. The metal opening is visible.",image:{assetId:asset.assetId,fit:"contain"},presentation:"landscape-detail-v1",photoSignal:selection};
const rows=Array.from({length:8},(_,i)=>i===1?{layout:"steps",headline:"Heat travels through the laptop",durationMs:8000,narration,steps:labels,presentation:"guided-flow-v1"}:i===2?photo:{layout:"statement",headline:"Fictional example",durationMs:8000,narration:"A fictional statement."});
const body={topic:"Fictional source photo highlight",voice:"piper:en_US-joe-medium",aspect:"16:9",captions:true,rows};
const legacyBody={...body,rows:rows.map(r=>{const {photoSignal,...rest}=r;void photoSignal;return rest;})};
const pcm=(ms:number)=>{const rate=22050,samples=Math.round(rate*ms/1000),out=Buffer.alloc(samples*2);for(let n=0;n<samples;n++)out.writeInt16LE(n%2?500:-500,n*2);return {wav:pcmToWav(out,rate,1,16),sampleRate:rate,channels:1,durationMs:ms};};
const beforeFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error("Network forbidden in guided test");};
async function makeMeasured(ms:number,input=body){
 const result=await create(req("/api/videos/authored-slides",owner.token,input));assert.equal(result.status,201,await result.clone().text());
 const video=(await result.json()).video,id=String(video.id),deck=readAuthoredSlidesDeck((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideDeckJson??"");
 assert.equal(deck.version,11);assert.ok(isAuthoredNarratedDeck(deck));
 assert.equal((await action(req(base(id)+"/authored-slides/narration",owner.token,{action:"generate",expectedFingerprint:deck.fingerprint}),scope(id))).status,202);
 const job=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}}),lease=await claimJob(job.id,"guided-fixture");assert.equal(lease.claimed,true);
 const scratch=await fs.mkdtemp(path.join(root,"measure-")),parts=input.rows.flatMap((r,i)=>r.presentation==="guided-flow-v1"?[pcm(2000),pcm(2200),pcm(2300)]:i===2?[pcm(2000),pcm(ms)]:[pcm(4500)]);
 const measured=await assembleAuthoredNarration(deck,parts,scratch,async()=>{});
 const key=`${id}/authored/${deck.fingerprint}/narration-${job.id}-${lease.leaseToken}.wav`,binding={version:1,deckFingerprint:deck.fingerprint,voice:deck.voice,sourceSampleRate:measured.sourceSampleRate,rows:measured.rows,receipt:measured.receipt,key,bytes:measured.wav.length,jobId:job.id,leaseToken:lease.leaseToken};
 const fingerprint=sha(canonicalStringify(binding)),receipt={...binding,fingerprint,approval:null};
 await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),measured.wav);
 await db.video.update({where:{id},data:{authoredSlideNarrationJson:JSON.stringify(receipt),hasVoiceover:true}});
 await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date()}});
 return {id,deck,measured,key,fingerprint};
}
try{
 const legacy=await create(req("/api/videos/authored-slides",owner.token,legacyBody));assert.equal(legacy.status,201,await legacy.clone().text());const legacyVideo=(await legacy.json()).video;assert.equal(legacyVideo.authoredSlideDeck.version,10);const old=readAuthoredSlidesDeck(JSON.stringify(legacyVideo.authoredSlideDeck));assert.deepEqual(old,legacyVideo.authoredSlideDeck);
 const altered=(patch:Record<string,unknown>)=>({...body,rows:rows.map((r,i)=>i===2?{...r,...patch}:r)});
 for(const payload of [altered({photoSignal:{...selection,assetSha256:"e".repeat(64)}}),altered({photoSignal:{...selection,label:"invented"}}),altered({photoSignal:{...selection,startMs:10}}),altered({presentation:undefined}),{...body,captions:false}]){
   const blocked=await create(req("/api/videos/authored-slides",owner.token,payload));assert.ok([400,409].includes(blocked.status),await blocked.clone().text());
 }
 assert.equal((await create(req("/api/videos/authored-slides",viewer.token,body))).status,403);
 const foreignCreate=await create(req("/api/videos/authored-slides",foreign.token,body));assert.ok([404,409].includes(foreignCreate.status),await foreignCreate.clone().text());
 const good=await makeMeasured(3000),{id,deck,fingerprint}=good,fp=deck.fingerprint;
 const pre={action:"preview",sceneRef:"s3",expectedFingerprint:fp},final={mode:"slides",expectedFingerprint:fp,music:false,subtitles:true};
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,{...pre,photoSignalFingerprint:"a".repeat(64)}),scope(id))).status,400);
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,pre),scope(id))).status,409);
 const approve={action:"approve",expectedFingerprint:fp,expectedNarrationFingerprint:fingerprint};
 assert.equal((await action(req(base(id)+"/authored-slides/narration",foreign.token,approve),scope(id))).status,404);
 assert.equal((await action(req(base(id)+"/authored-slides/narration",owner.token,approve),scope(id))).status,200);
 const approved=await withCtx(owner.ctx,()=>db.video.findUniqueOrThrow({where:{id}}).then(getApprovedAuthoredNarration));
 assert.ok(approved.captions);
 const bind={...approved,deckFingerprint:fp,captions:approved.captions};const plans=compileGuidedDeckPlans(deck,["s2"],bind);assert.ok(plans.ok);const signals=compilePhotoSignalDeckPlans(deck,bind);assert.ok(signals.ok);assert.deepEqual(Object.keys(signals.plans),["s3"]);assert.deepEqual([signals.plans.s3.startMs,signals.plans.s3.endMs],[2000,5000]);assert.equal(compilePhotoSignalDeckPlans(deck,{...bind,captions:{fingerprint:"b".repeat(64)}}).ok,false);
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,pre),scope(id))).status,202);
 const previewJob=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
 assert.deepEqual(JSON.parse(previewJob.payload??"").authoredSlides,{fingerprint:fp,sceneRef:"s3",narrationFingerprint:fingerprint,captionFingerprint:approved.captions.fingerprint,guidedFlowFingerprint:plans.fingerprint,photoSignalFingerprint:signals.fingerprint});
 if(process.argv.includes("--native")){
  const {chromium}=await import("playwright");await fs.access(chromium.executablePath());
  const lease=await claimJob(previewJob.id,"guided-native-fixture");assert.equal(lease.claimed,true);
  const video=await db.video.findUniqueOrThrow({where:{id}}),payload=JSON.parse(previewJob.payload??"").authoredSlides;
  await withCtx(owner.ctx,()=>runWithJobLease(previewJob.id,lease.leaseToken,()=>runAuthoredSlidesJob(video,payload)));
  const published=await db.video.findUniqueOrThrow({where:{id}}),receipt=JSON.parse(published.authoredSlideArtifactsJson??"").s3;
  assert.equal(receipt.version,11);assert.equal(receipt.frames,240);assert.equal(receipt.audioStreams,0);assert.equal(receipt.guidedFlowFingerprint,plans.fingerprint);assert.deepEqual(receipt.guidedFlowQc,[]);assert.equal(receipt.photoSignalFingerprint,signals.fingerprint);assert.equal(receipt.photoSignalQcs[0].checkedFrames,240);assert.equal(receipt.photoSignalQcs[0].activeFrames,90);assert.equal(receipt.captionQc.cues,2);
  const play=new NextRequest("http://localhost"+base(id)+"/mp4?variant=scene-preview&n=3",{headers:{authorization:"Bearer "+owner.token}});
  const playable=await mp4(play,scope(id));assert.equal(playable.status,200);const actual=Buffer.from(await playable.arrayBuffer());assert.equal(sha(actual),receipt.sha256);
  assert.equal(receipt.captionQc.frameCount,240);assert.ok(receipt.captionQc.minGlyphRecall>=.98&&receipt.captionQc.minPanelRecall>=.95);assert.equal(receipt.photoEditorialQc[0].checkedFrames,240);
  // Carry the exact private gate's decoded marker test over to the actual
  // authorized worker/playback bytes; no duplicate native render in CI.
  const output=path.join(root,"native-photo-signal.mp4");await fs.writeFile(output,actual);
  const counts=[];
  for(const frame of [30,75,120,180,239]){
    const decoded=spawnSync("ffmpeg",["-nostdin","-v","error","-i",output,"-vf",`select=eq(n\\,${frame}),crop=1920:792:0:0,format=rgb24`,"-frames:v","1","-f","rawvideo","-"],{maxBuffer:8*1024*1024,timeout:60000});
    assert.equal(decoded.status,0,decoded.stderr.toString());assert.equal(decoded.stdout.length,1920*792*3);
    let yellow=0;for(let i=0;i<decoded.stdout.length;i+=3)if(decoded.stdout[i]>200&&decoded.stdout[i+1]>165&&decoded.stdout[i+1]<250&&decoded.stdout[i+2]<130)yellow++;
    assert.ok(frame>=60&&frame<150?yellow>2000:yellow<100,`Unexpected cue pixels at frame ${frame}: ${yellow}`);counts.push({frame,yellow});
  }
  console.log(JSON.stringify({nativeV11:true,actualSpeech:false,photoSignalQc:receipt.photoSignalQcs,captionQc:receipt.captionQc,decodedMarkerPixels:counts}));
  const wrong=await mp4(new NextRequest("http://localhost"+base(id)+"/mp4?variant=scene-preview&n=3",{headers:{authorization:"Bearer "+foreign.token}}),scope(id));assert.equal(wrong.status,404);
  await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"restricted"}});assert.equal((await mp4(play,scope(id))).status,409);
  await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"approved"}});
  await db.job.update({where:{id:previewJob.id},data:{status:"done",endedAt:new Date()}});
  console.log("PASS V11 native worker published and served exact 240-frame photo highlight, 90 active frames, measured captions, source isolation and plan fingerprint.");
 }else assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 assert.equal((await render(req(base(id)+"/render",owner.token,final),scope(id))).status,202);
 const finalJob=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
 assert.deepEqual(JSON.parse(finalJob.payload??"").authoredSlides,{fingerprint:fp,sceneRef:null,narrationFingerprint:fingerprint,captionFingerprint:approved.captions.fingerprint,guidedFlowFingerprint:plans.fingerprint,photoSignalFingerprint:signals.fingerprint});
 assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,{...pre,sceneRef:"s2"}),scope(id))).status,202);
 const other=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});assert.equal(JSON.parse(other.payload??"").authoredSlides.photoSignalFingerprint,signals.fingerprint);
 assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"restricted"}});assert.equal((await render(req(base(id)+"/render",owner.token,final),scope(id))).status,409);
 await db.mediaAsset.update({where:{id:asset.assetId},data:{rightsStatus:"approved"}});
 const bad=await makeMeasured(900),badApprove={action:"approve",expectedFingerprint:bad.deck.fingerprint,expectedNarrationFingerprint:bad.fingerprint};
 const badResult=await action(req(base(bad.id)+"/authored-slides/narration",owner.token,badApprove),scope(bad.id));assert.equal(badResult.status,409,await badResult.clone().text());
 assert.match(await badResult.text(),/too short/);
 const soloBody={...body,rows:rows.map((r,i)=>i===1?{layout:"statement",headline:"Fictional example",durationMs:8000,narration:"A fictional statement."}:r)};
 const solo=await makeMeasured(3000,soloBody);assert.equal((await action(req(base(solo.id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:solo.deck.fingerprint,expectedNarrationFingerprint:solo.fingerprint}),scope(solo.id))).status,200);
 assert.equal((await preview(req(base(solo.id)+"/authored-slides",owner.token,{...pre,expectedFingerprint:solo.deck.fingerprint}),scope(solo.id))).status,202);
 const soloJob=await db.job.findFirstOrThrow({where:{entityId:solo.id,kind:"render",status:"pending"}}),soloPayload=JSON.parse(soloJob.payload??"").authoredSlides;
 assert.match(soloPayload.photoSignalFingerprint,/^[a-f0-9]{64}$/);assert.ok(!("guidedFlowFingerprint" in soloPayload));
 assert.equal((await cancel(req(base(solo.id)+"/cancel",owner.token,{}),scope(solo.id))).status,200);
 const revised=await revision(req(base(id)+"/authored-slides/revisions",owner.token,{...legacyBody,expectedFingerprint:fp}),scope(id));
 assert.equal(revised.status,201,await revised.clone().text());const revisedVideo=(await revised.json()).video;assert.equal(revisedVideo.authoredSlideDeck.version,10);assert.equal(revisedVideo.hasVoiceover,true);assert.equal(revisedVideo.hasVideo,false);
 const {blankPersonalCreation,blankPersonalRow,parsePersonalCreationInput}=await import("../src/lib/ibismuh/personal-creation-draft-contract");
 const {matchesAuthoredSubmission}=await import("../src/lib/ibismuh/personal-creation-draft-submission-contract");
 const draft=blankPersonalCreation();draft.form.topic=body.topic;draft.form.aspect="16:9";draft.form.voice="piper:en_US-joe-medium";draft.form.captions=true;
 draft.form.rows=rows.map((r,i)=>({...blankPersonalRow(i+1,r.layout as "photo"|"steps"|"statement"),durationMs:r.durationMs,headline:r.headline,narration:r.narration,steps:r.steps??["","",""],...(r.presentation?{presentation:r.presentation as "guided-flow-v1"|"landscape-detail-v1"}:{}),...(r.photoSignal?{photoSignal:r.photoSignal}:{}),pendingImage:i===2?{assetId:asset.assetId,contentHash:asset.contentHash}:null}));
 const parsed=parsePersonalCreationInput(JSON.parse(JSON.stringify(draft)));assert.deepEqual(parsed.form.rows[2].photoSignal,selection);
 assert.ok(matchesAuthoredSubmission({...body,music:null},parsed.form));assert.ok(!matchesAuthoredSubmission({...legacyBody,music:null},parsed.form));
 const tamperedDraft=structuredClone(draft);assert.ok(tamperedDraft.form.rows[2].photoSignal);Object.assign(tamperedDraft.form.rows[2].photoSignal,{startMs:0});assert.throws(()=>parsePersonalCreationInput(tamperedDraft));
 const tamperedDeck=structuredClone(deck);if(tamperedDeck.version!==11)throw Error("Expected V11");assert.ok(tamperedDeck.rows[2].photoSignal);tamperedDeck.rows[2].photoSignal.label="invented";assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify(tamperedDeck)));
 assert.equal(network,0);
 console.log("PASS V11 normal authenticated source and draft selection, exact approval, shared preview/export plan seal, short timing refusal, tenant and rights isolation, V10 revision and zero network.");
}finally{globalThis.fetch=beforeFetch;for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
