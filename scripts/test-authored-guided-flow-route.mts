// Canonical V10 authenticated create/approve/queue using actual converted
// fictional PCM bytes. No TTS provider, paid call or actual video rendering.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {NextRequest} from "next/server";
const mark="guided"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark)),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {runAuthoredSlidesJob}=await import("../src/lib/ibismuh/authored-slides");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {POST:revision}=await import("../src/app/api/videos/[id]/authored-slides/revisions/route");
const {assembleAuthoredNarration,getApprovedAuthoredNarration}=await import("../src/lib/ibismuh/authored-slide-narration");
const {readAuthoredSlidesDeck,authorSlides}=await import("../src/lib/ibismuh/authored-slides-source");
const {isAuthoredNarratedDeck}=await import("../src/lib/ibismuh/authored-slides-contract");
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
const rows=Array.from({length:8},(_,i)=>i===1?{layout:"steps",headline:"Heat travels through the laptop",durationMs:8000,narration,steps:labels,presentation:"guided-flow-v1"}:{layout:"statement",headline:"Fictional example",durationMs:8000,narration:"A fictional statement."});
const body={topic:"Fictional guided process",voice:"piper:en_US-joe-medium",aspect:"16:9",captions:true,rows};
const pcm=(ms:number)=>{const rate=22050,samples=Math.round(rate*ms/1000),out=Buffer.alloc(samples*2);for(let n=0;n<samples;n++)out.writeInt16LE(n%2?500:-500,n*2);return {wav:pcmToWav(out,rate,1,16),sampleRate:rate,channels:1,durationMs:ms};};
const beforeFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error("Network forbidden in guided test");};
async function makeMeasured(ms:number){
 const result=await create(req("/api/videos/authored-slides",owner.token,body));assert.equal(result.status,201,await result.clone().text());
 const video=(await result.json()).video,id=String(video.id),deck=readAuthoredSlidesDeck((await db.video.findUniqueOrThrow({where:{id}})).authoredSlideDeckJson??"");
 assert.equal(deck.version,10);assert.ok(isAuthoredNarratedDeck(deck));
 assert.equal((await action(req(base(id)+"/authored-slides/narration",owner.token,{action:"generate",expectedFingerprint:deck.fingerprint}),scope(id))).status,202);
 const job=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover",status:"pending"}}),lease=await claimJob(job.id,"guided-fixture");assert.equal(lease.claimed,true);
 const scratch=await fs.mkdtemp(path.join(root,"measure-")),parts=rows.flatMap((_,i)=>i===1?[pcm(ms),pcm(2200),pcm(2300)]:[pcm(4500)]);
 const measured=await assembleAuthoredNarration(deck,parts,scratch,async()=>{});
 const key=`${id}/authored/${deck.fingerprint}/narration-${job.id}-${lease.leaseToken}.wav`,binding={version:1,deckFingerprint:deck.fingerprint,voice:deck.voice,sourceSampleRate:measured.sourceSampleRate,rows:measured.rows,receipt:measured.receipt,key,bytes:measured.wav.length,jobId:job.id,leaseToken:lease.leaseToken};
 const fingerprint=sha(canonicalStringify(binding)),receipt={...binding,fingerprint,approval:null};
 await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),measured.wav);
 await db.video.update({where:{id},data:{authoredSlideNarrationJson:JSON.stringify(receipt),hasVoiceover:true}});
 await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date()}});
 return {id,deck,measured,key,fingerprint};
}
try{
 const standard=authorSlides({...body,rows:rows.map(r=>{const {presentation,...rest}=r;void presentation;return rest;})}).deck;assert.equal(standard.version,5);
 assert.throws(()=>authorSlides({...body,aspect:"9:16"}));assert.throws(()=>authorSlides({...body,captions:false}));assert.throws(()=>authorSlides({...body,rows:rows.map((r,i)=>i===1?{...r,narration:"All three steps happen in a single sentence."}:r)}));
 assert.equal((await create(req("/api/videos/authored-slides",viewer.token,body))).status,403);
 const good=await makeMeasured(2000),{id,deck,fingerprint}=good,fp=deck.fingerprint;
 const pre={action:"preview",sceneRef:"s2",expectedFingerprint:fp},final={mode:"slides",expectedFingerprint:fp,music:false,subtitles:true};
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,{...pre,guidedFlowFingerprint:"a".repeat(64)}),scope(id))).status,400);
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,pre),scope(id))).status,409);
 const approve={action:"approve",expectedFingerprint:fp,expectedNarrationFingerprint:fingerprint};
 assert.equal((await action(req(base(id)+"/authored-slides/narration",foreign.token,approve),scope(id))).status,404);
 assert.equal((await action(req(base(id)+"/authored-slides/narration",owner.token,approve),scope(id))).status,200);
 const approved=await withCtx(owner.ctx,()=>db.video.findUniqueOrThrow({where:{id}}).then(getApprovedAuthoredNarration));
 assert.ok(approved.captions);
 const plans=compileGuidedDeckPlans(deck,["s2"],{...approved,deckFingerprint:fp,captions:approved.captions});assert.ok(plans.ok);
 assert.equal((await preview(req(base(id)+"/authored-slides",owner.token,pre),scope(id))).status,202);
 const previewJob=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
 assert.deepEqual(JSON.parse(previewJob.payload??"").authoredSlides,{fingerprint:fp,sceneRef:"s2",narrationFingerprint:fingerprint,captionFingerprint:approved.captions.fingerprint,guidedFlowFingerprint:plans.fingerprint});
 if(process.argv.includes("--native")){
  const {chromium}=await import("playwright");await fs.access(chromium.executablePath());
  const lease=await claimJob(previewJob.id,"guided-native-fixture");assert.equal(lease.claimed,true);
  const video=await db.video.findUniqueOrThrow({where:{id}}),payload=JSON.parse(previewJob.payload??"").authoredSlides;
  await withCtx(owner.ctx,()=>runWithJobLease(previewJob.id,lease.leaseToken,()=>runAuthoredSlidesJob(video,payload)));
  const published=await db.video.findUniqueOrThrow({where:{id}}),receipt=JSON.parse(published.authoredSlideArtifactsJson??"").s2;
  assert.equal(receipt.version,10);assert.equal(receipt.frames,240);assert.equal(receipt.audioStreams,0);assert.equal(receipt.guidedFlowFingerprint,plans.fingerprint);assert.equal(receipt.guidedFlowQc[0].checkedFrames,240);assert.equal(receipt.captionQc.cues,3);
  const play=new NextRequest("http://localhost"+base(id)+"/mp4?variant=scene-preview&n=2",{headers:{authorization:"Bearer "+owner.token}});
  const playable=await mp4(play,scope(id));assert.equal(playable.status,200);assert.equal(sha(Buffer.from(await playable.arrayBuffer())),receipt.sha256);
  await db.job.update({where:{id:previewJob.id},data:{status:"done",endedAt:new Date()}});
  console.log("PASS V10 native worker published and served exact 240-frame guided preview with measured caption QC and plan fingerprint.");
 }else assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 assert.equal((await render(req(base(id)+"/render",owner.token,final),scope(id))).status,202);
 const finalJob=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
 assert.deepEqual(JSON.parse(finalJob.payload??"").authoredSlides,{fingerprint:fp,sceneRef:null,narrationFingerprint:fingerprint,captionFingerprint:approved.captions.fingerprint,guidedFlowFingerprint:plans.fingerprint});
 assert.equal((await cancel(req(base(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 const bad=await makeMeasured(900),badApprove={action:"approve",expectedFingerprint:bad.deck.fingerprint,expectedNarrationFingerprint:bad.fingerprint};
 const badResult=await action(req(base(bad.id)+"/authored-slides/narration",owner.token,badApprove),scope(bad.id));assert.equal(badResult.status,409,await badResult.clone().text());
 assert.match(await badResult.text(),/too short/);
 const revised=await revision(req(base(id)+"/authored-slides/revisions",owner.token,{...body,expectedFingerprint:fp,rows:rows.map((r,i)=>i===1?{...r,presentation:undefined}:r)}),scope(id));
 assert.equal(revised.status,201,await revised.clone().text());const revisedVideo=(await revised.json()).video;assert.equal(revisedVideo.authoredSlideDeck.version,5);
 assert.equal(network,0);
 console.log("PASS V10 normal authenticated create, exact approval, one shared preview/export plan seal, short timing refusal, tenant isolation, V5 revision and zero network; no actual speech or render.");
}finally{globalThis.fetch=beforeFetch;for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
