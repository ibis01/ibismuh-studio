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
const {claimJob,runWithJobLease,writeOutcomeIfLeased}=await import("../src/lib/ibismuh/queue");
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
async function makeMeasured(ms:number,input=body,illustration:boolean|"topology"=false){
 const result=await create(req("/api/videos/authored-slides",owner.token,input));assert.equal(result.status,201,await result.clone().text());
 const video=(await result.json()).video,id=String(video.id),deck=readAuthoredSlidesDeck((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideDeckJson??"");
 assert.equal(deck.version,11);assert.ok(isAuthoredNarratedDeck(deck));
 assert.equal((await action(req(base(id)+"/authored-slides/narration",owner.token,{action:"generate",expectedFingerprint:deck.fingerprint}),scope(id))).status,202);
 const job=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}}),lease=await claimJob(job.id,"guided-fixture");assert.equal(lease.claimed,true);
 const scratch=await fs.mkdtemp(path.join(root,"measure-")),parts=input.rows.flatMap((r,i)=>r.presentation==="guided-flow-v1"?[pcm(2000),pcm(2200),pcm(2300)]:i===2?(illustration==="topology"?[pcm(1600),pcm(2400),pcm(ms),pcm(1700),pcm(1500)]:illustration?[pcm(2000),pcm(ms),pcm(2000)]:[pcm(2000),pcm(ms)]):[pcm(4500)]);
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
  assert.equal(await writeOutcomeIfLeased(previewJob.id,lease.leaseToken,{status:"done",endedAt:new Date(),progress:1,error:null}),true);
  assert.equal((await db.job.findUniqueOrThrow({where:{id:previewJob.id}})).status,"done");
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
 // Source-bound short V11 preserves historical take and forces changed-clock approval.
 const shortBody={...body,durationProfile:"short-narrated-v1",rows:rows.map(r=>({...r,durationMs:7000}))};
 const shortRevision=await revision(req(base(revisedVideo.id)+"/authored-slides/revisions",owner.token,{...shortBody,expectedFingerprint:revisedVideo.authoredSlideDeck.fingerprint}),scope(revisedVideo.id));
 assert.equal(shortRevision.status,201,await shortRevision.clone().text());const {video:shortVideo}=await shortRevision.json();
 assert.equal(shortVideo.authoredSlideDeck.version,11);assert.equal(shortVideo.authoredSlideDeck.durationProfile,"short-narrated-v1");
 assert.equal(shortVideo.hasVoiceover,false);assert.equal(shortVideo.hasVideo,false);
 assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(shortVideo.authoredSlideDeck)),shortVideo.authoredSlideDeck);
 assert.equal((await preview(req(base(shortVideo.id)+"/authored-slides",owner.token,{...pre,expectedFingerprint:shortVideo.authoredSlideDeck.fingerprint}),scope(shortVideo.id))).status,409);
 assert.equal((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideDeckJson,JSON.stringify(deck));
 const short=await makeMeasured(3000,shortBody),shortFp=short.deck.fingerprint;
 assert.equal((await action(req(base(short.id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:shortFp,expectedNarrationFingerprint:short.fingerprint}),scope(short.id))).status,200);
 const shortApproved=await withCtx(owner.ctx,()=>db.video.findUniqueOrThrow({where:{id:short.id}}).then(getApprovedAuthoredNarration));
 assert.equal(shortApproved.source.samples,2688000);assert.ok(shortApproved.captions);
 const shortBind={...shortApproved,deckFingerprint:shortFp,captions:shortApproved.captions},shortSignals=compilePhotoSignalDeckPlans(short.deck,shortBind);
 assert.ok(shortSignals.ok);assert.deepEqual([shortSignals.plans.s3.startMs,shortSignals.plans.s3.endMs],[2000,5000]);
 assert.equal(shortApproved.captions.cues.find(c=>c.sceneRef==="s3")?.startMs,14000);
 assert.equal((await render(req(base(short.id)+"/render",owner.token,{...final,expectedFingerprint:shortFp}),scope(short.id))).status,202);
 assert.equal((await cancel(req(base(short.id)+"/cancel",owner.token,{}),scope(short.id))).status,200);
 console.log("PASS short V11 revision retains old take without false inheritance, approved new source highlights and shifted captions.");
 // Original browser-generated process art uses the same verified raster and
 // measured single-region route, not a new deck version or special renderer.
 const {suggestProcessIllustration,processIllustrationSignal}=await import("../src/lib/ibismuh/authored-process-illustration");
 const processText="First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.";
 const diagram=suggestProcessIllustration(processText,8000);assert.ok(diagram);
 const png=await sharp(Buffer.from(diagram.svg)).png().toBuffer();
 const diagramForm=new FormData();diagramForm.append("file",new File([new Uint8Array(png)],"diagram.png",{type:"image/png"}));diagramForm.append("rights","owned");diagramForm.append("attested","true");diagramForm.append("creator","Fictional original illustration");
 const diagramUpload=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:diagramForm}));assert.equal(diagramUpload.status,201,await diagramUpload.clone().text());
 const diagramAsset=(await diagramUpload.json()).asset;
 assert.deepEqual([diagramAsset.width,diagramAsset.height],[1600,1000]);
 const focus=processIllustrationSignal(diagram,diagramAsset.contentHash,1);assert.ok(focus);
 const diagramBody={...body,rows:rows.map((r,i)=>i===2?{...photo,headline:"Heat follows a path",narration:processText,image:{assetId:diagramAsset.assetId,fit:"contain"},photoSignal:focus}:r)};
 const illustrated=await makeMeasured(2500,diagramBody,true),illustratedFp=illustrated.deck.fingerprint;
 assert.equal((await action(req(base(illustrated.id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:illustratedFp,expectedNarrationFingerprint:illustrated.fingerprint}),scope(illustrated.id))).status,200);
 const illustratedApproved=await withCtx(owner.ctx,()=>db.video.findUniqueOrThrow({where:{id:illustrated.id}}).then(getApprovedAuthoredNarration));assert.ok(illustratedApproved.captions);
 const illustratedPlan=compilePhotoSignalDeckPlans(illustrated.deck,{...illustratedApproved,deckFingerprint:illustratedFp,captions:illustratedApproved.captions});assert.ok(illustratedPlan.ok);assert.deepEqual([illustratedPlan.plans.s3.startMs,illustratedPlan.plans.s3.endMs],[2000,4500]);
 assert.equal((await preview(req(base(illustrated.id)+"/authored-slides",owner.token,{...pre,expectedFingerprint:illustratedFp}),scope(illustrated.id))).status,202);
 const illustrationJob=await db.job.findFirstOrThrow({where:{entityId:illustrated.id,kind:"render",status:"pending"}});
 if(process.argv.includes("--native")){
  const lease=await claimJob(illustrationJob.id,"illustrated-process-fixture");assert.equal(lease.claimed,true);
  const video=await db.video.findUniqueOrThrow({where:{id:illustrated.id}});
  await withCtx(owner.ctx,()=>runWithJobLease(illustrationJob.id,lease.leaseToken,()=>runAuthoredSlidesJob(video,JSON.parse(illustrationJob.payload??"").authoredSlides)));
  const published=await db.video.findUniqueOrThrow({where:{id:illustrated.id}}),receipt=JSON.parse(published.authoredSlideArtifactsJson??"").s3;
  assert.equal(receipt.version,11);assert.equal(receipt.frames,240);assert.equal(receipt.photoSignalQcs[0].activeFrames,75);assert.equal(receipt.photoSignalQcs[0].checkedFrames,240);assert.equal(receipt.captionQc.cues,3);
  const playable=await mp4(new NextRequest("http://localhost"+base(illustrated.id)+"/mp4?variant=scene-preview&n=3",{headers:{authorization:"Bearer "+owner.token}}),scope(illustrated.id));assert.equal(playable.status,200);assert.equal(sha(Buffer.from(await playable.arrayBuffer())),receipt.sha256);
  // Direct handler invocation does not persist the real queue executor's terminal outcome.
  assert.equal(await writeOutcomeIfLeased(illustrationJob.id,lease.leaseToken,{status:"done",endedAt:new Date(),progress:1,error:null}),true);
  assert.equal((await db.job.findUniqueOrThrow({where:{id:illustrationJob.id}})).status,"done");
  console.log("PASS native 240-frame original schematic with 75 source-timed focus frames; verified playback bytes and three captions.");
 }else assert.equal((await cancel(req(base(illustrated.id)+"/cancel",owner.token,{}),scope(illustrated.id))).status,200);
 console.log("PASS original process illustration authenticated upload, immutable saved deck, exact measured focus and native queue admission.");
 // Unfamiliar topic, no symbol vocabulary or topic-specific renderer. The
 // reviewed source cycle uses exactly the same upload and V11 preview path.
 const {suggestSourceTopologyIllustration}=await import("../src/lib/ibismuh/authored-process-illustration");
 const waterText="First, ocean water evaporates. Next, vapor condenses into clouds. Then, rain falls on land. Finally, runoff reaches the ocean. The cycle repeats.";
 const waterDiagram=suggestSourceTopologyIllustration(waterText,10000);assert.ok(waterDiagram);assert.equal(waterDiagram.topology,"cycle");
 const waterPng=await sharp(Buffer.from(waterDiagram.svg)).png().toBuffer();
 const waterForm=new FormData();waterForm.append("file",new File([new Uint8Array(waterPng)],"water-cycle.png",{type:"image/png"}));waterForm.append("rights","owned");waterForm.append("attested","true");waterForm.append("creator","Original source diagram");
 const waterUpload=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:waterForm}));assert.equal(waterUpload.status,201,await waterUpload.clone().text());
 const waterAsset=(await waterUpload.json()).asset;assert.deepEqual([waterAsset.width,waterAsset.height],[1600,1000]);
 const waterSignal=processIllustrationSignal(waterDiagram,waterAsset.contentHash,1);assert.ok(waterSignal);
 const waterSentences=["Have you ever wondered where rain comes from?","Sunlight warms water and some changes into invisible vapor.",waterText,"When moist air cools, vapor can form tiny drops in clouds.","When cloud droplets grow large, they can fall as rain.","Some rain flows downhill into streams and rivers.","Some water soaks into the ground and moves underground.","Can you name four steps in the surface water cycle?"];
 const waterBody={...body,captionAppearance:"cinema-dark-v1",topic:"Why the water cycle keeps moving",rows:waterSentences.map((sentence,i)=>i===2?{...photo,headline:"Water keeps moving",durationMs:10000,narration:sentence,image:{assetId:waterAsset.assetId,fit:"contain"},presentation:"landscape-feature-v2",photoSignal:waterSignal}:{layout:"statement",headline:i===0?"Where does rain come from?":"Water cycle lesson",durationMs:8000,narration:sentence})};
 const water=await makeMeasured(2000,waterBody,"topology"),waterFp=water.deck.fingerprint;
 assert.equal((await action(req(base(water.id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:waterFp,expectedNarrationFingerprint:water.fingerprint}),scope(water.id))).status,200);
 const waterApproved=await withCtx(owner.ctx,()=>db.video.findUniqueOrThrow({where:{id:water.id}}).then(getApprovedAuthoredNarration));assert.ok(waterApproved.captions);
 const waterPlan=compilePhotoSignalDeckPlans(water.deck,{...waterApproved,deckFingerprint:waterFp,captions:waterApproved.captions});assert.ok(waterPlan.ok);assert.deepEqual([waterPlan.plans.s3.startMs,waterPlan.plans.s3.endMs],[1600,4000]);assert.equal(waterPlan.plans.s3.label,"condenses");
 assert.equal((await preview(req(base(water.id)+"/authored-slides",owner.token,{...pre,expectedFingerprint:waterFp}),scope(water.id))).status,202);
 const waterJob=await db.job.findFirstOrThrow({where:{entityId:water.id,kind:"render",status:"pending"}});
 if(process.argv.includes("--native")){
   const lease=await claimJob(waterJob.id,"source-cycle-fixture");assert.equal(lease.claimed,true);
   const video=await db.video.findUniqueOrThrow({where:{id:water.id}});await withCtx(owner.ctx,()=>runWithJobLease(waterJob.id,lease.leaseToken,()=>runAuthoredSlidesJob(video,JSON.parse(waterJob.payload??"").authoredSlides)));
   const published=await db.video.findUniqueOrThrow({where:{id:water.id}}),receipt=JSON.parse(published.authoredSlideArtifactsJson??"").s3;
   assert.equal(receipt.frames,300);assert.equal(receipt.captionQc.appearance,"cinema-dark-v1");assert.ok(receipt.captionQc.minBackdropRecall>=.99);assert.equal(receipt.photoSignalQcs[0].activeFrames,72);assert.equal(receipt.photoSignalQcs[0].checkedFrames,300);
   const q=receipt.photoEditorialQc[0];assert.equal(q.role,"landscape-feature-v2");assert.equal(q.checkedFrames,300);assert.ok(q.maxContentBottom<=792&&q.minContrast>=4.5&&q.maxBitmapArea>=829000);
   const playable=await mp4(new NextRequest("http://localhost"+base(water.id)+"/mp4?variant=scene-preview&n=3",{headers:{authorization:"Bearer "+owner.token}}),scope(water.id));assert.equal(playable.status,200);const actual=Buffer.from(await playable.arrayBuffer());assert.equal(sha(actual),receipt.sha256);
   const clip=path.join(root,"source-cycle.mp4");await fs.writeFile(clip,actual);
   // The closure arrow is on the left; sample the actual upper-right
   // highlight region, not the accent headline or closure arrow.
   for(const frame of [30,70,150]){
     const d=spawnSync("ffmpeg",["-nostdin","-v","error","-i",clip,"-vf",`select=eq(n\\,${frame}),crop=650:415:1250:0,format=rgb24`,"-frames:v","1","-f","rawvideo","-"],{maxBuffer:4*1024*1024,timeout:60000});assert.equal(d.status,0,d.stderr.toString());
     let yellow=0;for(let i=0;i<d.stdout.length;i+=3)if(d.stdout[i]>200&&d.stdout[i+1]>165&&d.stdout[i+1]<250&&d.stdout[i+2]<130)yellow++;
     assert.ok(frame===70?yellow>400:yellow<100,`Water-cycle marker mismatch frame ${frame}: ${yellow}`);
   }
   // Both graph connector gutters must remain continuously visible
   // during the exact active cue, not merely have a valid signal rectangle.
   // These crops cover the measured settled native 16:9 source bitmap lanes.
   for(const [x,kind] of [[1760,"teal"],[660,"amber"]] as const){
     const d=spawnSync("ffmpeg",["-nostdin","-v","error","-i",clip,"-vf",`select=eq(n\\,90),crop=80:220:${x}:290,format=rgb24`,"-frames:v","1","-f","rawvideo","-"],{maxBuffer:1024*1024,timeout:60000});
     assert.equal(d.status,0,d.stderr.toString());assert.equal(d.stdout.length,80*220*3);
     let visibleRows=0;
     for(let y=0;y<220;y++){
       let colored=0;
       for(let px=0;px<80;px++){
         const i=(y*80+px)*3,r=d.stdout[i],g=d.stdout[i+1],b=d.stdout[i+2];
         if(kind==="teal"?r<155&&g>150&&b>140&&g-r>40:r>190&&g>90&&g<215&&b<145)colored++;
       }
       if(colored>=3)visibleRows++;
     }
     assert.ok(visibleRows>=210,`Connector gutter ${kind} obstructed during cue: ${visibleRows}/220 visible rows`);
   }
   if(process.env.STUDIO_FEATURE_EVIDENCE==="1"){
     const dir=path.resolve("out/slides-premium-feature-evidence");await fs.mkdir(dir,{recursive:true});
     const sample=spawnSync("ffmpeg",["-nostdin","-v","error","-i",clip,"-vf","select=eq(n\\,90)","-frames:v","1",path.join(dir,"source-water-cycle.png")],{maxBuffer:1024*1024,timeout:60000});assert.equal(sample.status,0,sample.stderr.toString());
   }
   // Release the real leased fixture slot after verifying every published byte.
   assert.equal(await writeOutcomeIfLeased(waterJob.id,lease.leaseToken,{status:"done",endedAt:new Date(),progress:1,error:null}),true);
   assert.equal((await db.job.findUniqueOrThrow({where:{id:waterJob.id}})).status,"done");
   console.log("PASS native water cycle source topology",JSON.stringify({frames:300,activeFrames:72,area:q.maxBitmapArea,contrast:q.minContrast,contentBottom:q.maxContentBottom}));
 }else assert.equal((await cancel(req(base(water.id)+"/cancel",owner.token,{}),scope(water.id))).status,200);
 console.log("PASS unfamiliar-topic source cycle: exact reviewed source, real upload, five-sentence measured clock and existing native admission.");

 // Both new explicit feature treatments preserve the old native admission and
 // use the same measured narration, source binding, caption decoder and queue.
 const photoFixtures=[
   {name:"fan.jpg",sha:"da752ab8647bbb12eb1af5f3952999141ee91af3ffa6e6e6ff9317e61f8c20cd",creator:"Flanoz",url:"https://commons.wikimedia.org/w/index.php?oldid=1199106534&title=File%3ALaptop_fan.jpg",dimensions:[900,1200]},
   {name:"pipe.jpg",sha:"17d87ab4864391cc2ca2c2f8446b9698ef964697c4e0e1fd5557bd7e21ef07f7",creator:"Epbernard; retouched by Jacek Halicki",url:"https://commons.wikimedia.org/w/index.php?oldid=1049403989&title=File%3ALaptop_CPU_Heat_Pipe_Cross_Section.jpg",dimensions:[1200,815]},
 ];
 const featureAssets=[];
 for(const fixture of photoFixtures){
   const bytes=await fs.readFile(new URL("./fixtures/slides-feature/"+fixture.name,import.meta.url));assert.equal(sha(bytes),fixture.sha);
   const form=new FormData();form.append("file",new File([new Uint8Array(bytes)],fixture.name,{type:"image/jpeg"}));form.append("rights","cc0");form.append("attested","true");form.append("creator",fixture.creator);form.append("sourcePageUrl",fixture.url);
   const response=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:form}));assert.equal(response.status,201,await response.clone().text());
   const {asset:checked}=await response.json();assert.deepEqual([checked.width,checked.height],fixture.dimensions);featureAssets.push(checked);
 }
 const [portraitAsset,landscapeAsset]=featureAssets;
 const featureBody={...body,captionAppearance:"cinema-dark-v1",rows:rows.map((r,i)=>i===0?{...r,layout:"photo",headline:"Why does your laptop get warm?",narration:"That warmth is a clue that it is working.",presentation:"portrait-feature-v2",image:{assetId:portraitAsset.assetId,fit:"contain"}}:i===2?{...photo,headline:"Heat travels through a pipe",narration:"Look inside this heat pipe. Its hollow interior is visible.",presentation:"landscape-feature-v2",image:{assetId:landscapeAsset.assetId,fit:"contain"},photoSignal:{assetSha256:landscapeAsset.contentHash,label:"hollow interior",sentenceIndex:1,region:{x:540,y:290,width:225,height:195}}}:r)};
 for(const invalid of [{...featureBody,captionAppearance:"invalid"},{...featureBody,captions:false},{...featureBody,rows:featureBody.rows.map((r,i)=>i===2?{...r,image:{assetId:portraitAsset.assetId,fit:"contain"}}:r)},{...featureBody,rows:featureBody.rows.map((r,i)=>i===2?{...r,headline:"Thiswordisdeliberatelytooverylong"}:r)}]) {
   const response=await create(req("/api/videos/authored-slides",owner.token,invalid));assert.ok([400,409].includes(response.status),await response.clone().text());
 }
 const feature=await makeMeasured(3000,featureBody),featureFp=feature.deck.fingerprint;
 assert.equal("captionAppearance" in feature.deck&&feature.deck.captionAppearance,"cinema-dark-v1");
 assert.equal(feature.deck.rows[0].presentation,"portrait-feature-v2");assert.equal(feature.deck.rows[2].presentation,"landscape-feature-v2");
 assert.equal(deck.rows[2].presentation,"landscape-detail-v1");assert.notEqual(featureFp,fp);
 assert.equal((await action(req(base(feature.id)+"/authored-slides/narration",owner.token,{action:"approve",expectedFingerprint:featureFp,expectedNarrationFingerprint:feature.fingerprint}),scope(feature.id))).status,200);
 const {photoEditorialBitmapBounds}=await import("../src/lib/ibismuh/authored-slides-contract");
 for(const index of [1,3]){
   const sceneRef="s"+index;
   const requested=await preview(req(base(feature.id)+"/authored-slides",owner.token,{...pre,sceneRef,expectedFingerprint:featureFp}),scope(feature.id));assert.equal(requested.status,202,await requested.clone().text());
   if(process.argv.includes("--native")){
     const job=await db.job.findFirstOrThrow({where:{entityId:feature.id,kind:"render",status:"pending"}}),lease=await claimJob(job.id,"photo-feature-fixture");assert.equal(lease.claimed,true);
     const video=await db.video.findUniqueOrThrow({where:{id:feature.id}});await withCtx(owner.ctx,()=>runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob(video,JSON.parse(job.payload??"").authoredSlides)));
     const published=await db.video.findUniqueOrThrow({where:{id:feature.id}}),receipt=JSON.parse(published.authoredSlideArtifactsJson??"")[sceneRef],row=feature.deck.rows[index-1],q=receipt.photoEditorialQc[0];
     assert.ok(row.image);const oldRole=index===1?"portrait-detail-v1":"landscape-detail-v1",newRole=index===1?"portrait-feature-v2":"landscape-feature-v2";
     assert.equal(q.role,newRole);assert.equal(q.checkedFrames,240);assert.ok(q.maxBitmapArea>1.05*photoEditorialBitmapBounds(oldRole,true,row.image).maxArea);assert.ok(q.maxContentBottom<=792&&q.minTitleGap>=12&&q.minContrast>=4.5);
     assert.equal(receipt.captionQc.frameCount,240);assert.equal(receipt.captionQc.appearance,"cinema-dark-v1");assert.ok(receipt.captionQc.minBackdropRecall>=.99);assert.equal(receipt.captionQc.cues,index===1?1:2);assert.deepEqual(receipt.photoSignalQcs.map((x:{activeFrames:number})=>x.activeFrames),index===3?[90]:[]);
     const playable=await mp4(new NextRequest("http://localhost"+base(feature.id)+"/mp4?variant=scene-preview&n="+index,{headers:{authorization:"Bearer "+owner.token}}),scope(feature.id));assert.equal(playable.status,200);const actual=Buffer.from(await playable.arrayBuffer());assert.equal(sha(actual),receipt.sha256);
     const stored=published.authoredSlideArtifactsJson??"";
     const tampered=JSON.parse(stored);delete tampered[sceneRef].captionQc.appearance;delete tampered[sceneRef].captionQc.minBackdropRecall;
     await db.video.update({where:{id:feature.id},data:{authoredSlideArtifactsJson:JSON.stringify(tampered)}});
     assert.equal((await mp4(new NextRequest("http://localhost"+base(feature.id)+"/mp4?variant=scene-preview&n="+index,{headers:{authorization:"Bearer "+owner.token}}),scope(feature.id))).status,409);
     await db.video.update({where:{id:feature.id},data:{authoredSlideArtifactsJson:stored}});
     // Save only these public fictional fixture frames in CI, not customer data.
     if(process.env.STUDIO_FEATURE_EVIDENCE==="1"){
       const dir=path.resolve("out/slides-premium-feature-evidence");await fs.mkdir(dir,{recursive:true});
       const clip=path.join(root,"feature-"+index+".mp4");await fs.writeFile(clip,actual,{flag:"wx"});
       const image=path.join(dir,newRole+".png");
       const sample=spawnSync("ffmpeg",["-nostdin","-v","error","-i",clip,"-vf","select=eq(n\\,120)","-frames:v","1",image],{maxBuffer:1024*1024,timeout:60000});assert.equal(sample.status,0,sample.stderr.toString());
       const meta=await sharp(image).metadata();assert.deepEqual([meta.width,meta.height],[1920,1080]);
     }
     // runWithJobLease simulates the handler only; the real queue executor
     // separately persists its fenced terminal outcome. Prove admission still
     // rejects a second preview until that outcome is committed.
     const blocked=await preview(req(base(feature.id)+"/authored-slides",owner.token,{...pre,sceneRef:index===1?"s3":"s1",expectedFingerprint:featureFp}),scope(feature.id));assert.equal(blocked.status,409,await blocked.clone().text());assert.match(await blocked.text(),/A deck job is active/);
     assert.equal(await writeOutcomeIfLeased(job.id,lease.leaseToken,{status:"done",endedAt:new Date(),progress:1,error:null}),true);
     assert.equal((await db.job.findUniqueOrThrow({where:{id:job.id}})).status,"done");
     console.log("PASS native premium photo feature",sceneRef,JSON.stringify({role:q.role,area:q.maxBitmapArea,contrast:q.minContrast,contentBottom:q.maxContentBottom}));
   }else assert.equal((await cancel(req(base(feature.id)+"/cancel",owner.token,{}),scope(feature.id))).status,200);
 }
 console.log("PASS premium photo feature request, immutable deck, measured narration approval, source cue, queue and refusal gates.");
 assert.equal(network,0);
 console.log("PASS V11 normal authenticated source and draft selection, exact approval, shared preview/export plan seal, short timing refusal, tenant and rights isolation, V10 revision and zero network.");
}finally{globalThis.fetch=beforeFetch;for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
