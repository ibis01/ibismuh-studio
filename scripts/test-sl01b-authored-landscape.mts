// SL01B: exact historical portrait identity, explicit versioned landscape
// admission, private receipt geometry, authenticated transport and guards.
// Synthetic transport bytes only, no rendering; the renderer has its own
// decoded pixel/frame battery and the normal canonical editor proof.
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

const mark="sl01b"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex");
const upload=await fs.mkdtemp(path.join(os.tmpdir(),"sl01b-author-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=upload;
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {GET:state,POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {authorSlides,readAuthoredSlidesDeck,runAuthoredSlidesJob}=await import("../src/lib/ibismuh/authored-slides");
const {authoredDeckAspect,authoredDeckDimensions}=await import("../src/lib/ibismuh/authored-slides-contract");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
registerDefaultHandlers();
const orgIds:string[]=[],userIds:string[]=[];
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});orgIds.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});userIds.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret);
 return {ctx:{userId:user.id,organizationId:org.id,role},token};
}
const owner=await actor("owner","owner"),foreign=await actor("owner","foreign"),viewer=await actor("viewer","viewer");
const request=(url:string,token:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const source={topic:"A fictional measured deck",rows:[{layout:"statement",headline:"A clear beginning",durationMs:2000},{layout:"steps",headline:"Follow the steps",durationMs:3000,steps:["First","Second"]},{layout:"bars",headline:"Example counts",durationMs:4000,bars:[{label:"A",value:5},{label:"B",value:15}]}]};
const sha=(b:string|Buffer)=>createHash("sha256").update(b).digest("hex");
const before=globalThis.fetch;let providerCalls=0;
globalThis.fetch=async()=>{providerCalls++;throw new Error("Network prohibited in SL01B fixture");};
try{
 const portrait=authorSlides(source).deck;
 const landscape=authorSlides({...source,aspect:"16:9"}).deck;
 // Frozen exact 11376edd V1 output, not newly generated expectation.
 assert.equal(portrait.fingerprint,"40b2877d12852ed9c8cd10694ee8768c1c260b861eaddeeec83a450f8ed6c61e");
 assert.equal(sha(JSON.stringify(portrait)),"ce9e873a81b9f35df2f040ac6ac7e95890a4a74b2ec3bdee6ae56dde28d9f129");
 assert.deepEqual(authorSlides({...source,aspect:"9:16"}).deck,portrait);
 assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(portrait)),portrait);
 assert.equal(portrait.version,1);assert.equal("aspect" in portrait,false);
 assert.equal(landscape.version,2);assert.equal(authoredDeckAspect(landscape),"16:9");
 assert.deepEqual(authoredDeckDimensions(portrait),{width:1080,height:1920,fps:30});
 assert.deepEqual(authoredDeckDimensions(landscape),{width:1920,height:1080,fps:30});
 assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(landscape)),landscape);
 assert.deepEqual(landscape.rows,portrait.rows);assert.notEqual(landscape.fingerprint,portrait.fingerprint);
 assert.throws(()=>authorSlides({...source,aspect:"1:1"}),/Unsupported/);
 assert.throws(()=>authorSlides({...source,aspect:null}),/Unsupported/);
 assert.throws(()=>authorSlides({...source,aspect:"16:9",version:2}),/Unknown/);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...portrait,aspect:"16:9"})),/Unknown/);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...landscape,aspect:"9:16"})),/Corrupt/);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...landscape,fingerprint:portrait.fingerprint})),/changed/);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...landscape,rows:landscape.rows.map((r,i)=>i===2?{...r,durationMs:5000}:r)})),/changed/);
 assert.equal((await create(request("/api/videos/authored-slides",viewer.token,{...source,aspect:"16:9"}))).status,403);
 async function createDeck(aspect?:string){
   const res=await create(request("/api/videos/authored-slides",owner.token,{...source,...(aspect?{aspect}:{})}));
   assert.equal(res.status,201,await res.clone().text());
   const {video}=await res.json(),id=String(video.id);
   return {video,id,ctx:{params:Promise.resolve({id})},row:await db.video.findUniqueOrThrow({where:{id}})};
 }
 const p=await createDeck(),l=await createDeck("16:9");
 assert.deepEqual(p.video.authoredSlideDeck,portrait);assert.deepEqual(l.video.authoredSlideDeck,landscape);
 assert.equal(p.row.aspectRatio,"9:16");assert.equal(l.row.aspectRatio,"16:9");
 assert.equal(l.row.frameRate,30);assert.equal(l.row.hasVoiceover,false);assert.equal(l.row.musicEnabled,false);
 assert.equal(p.row.authoredSlideDeckJson,JSON.stringify(portrait));assert.equal(l.row.authoredSlideDeckJson,JSON.stringify(landscape));
 const stateUrl=(id:string)=>`/api/videos/${id}/authored-slides`;
 const renderUrl=(id:string)=>`/api/videos/${id}/render`;
 const mediaUrl=(id:string)=>`/api/videos/${id}/mp4?variant=scene-preview&n=2`;
 assert.equal((await state(request(stateUrl(l.id),foreign.token),l.ctx)).status,404);
 assert.equal((await preview(request(stateUrl(l.id),foreign.token,{action:"preview",sceneRef:"s2",expectedFingerprint:landscape.fingerprint}),l.ctx)).status,404);
 assert.equal((await render(request(renderUrl(l.id),owner.token,{mode:"slides",music:false,subtitles:false,expectedFingerprint:landscape.fingerprint,aspect:"9:16"}),l.ctx)).status,400);
 assert.equal((await preview(request(stateUrl(l.id),owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:portrait.fingerprint}),l.ctx)).status,409);
 const queued=await preview(request(stateUrl(l.id),owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:landscape.fingerprint}),l.ctx);
 assert.equal(queued.status,202,await queued.clone().text());
 const job=await db.job.findFirstOrThrow({where:{entityId:l.id,status:"pending"}});
 assert.deepEqual(JSON.parse(job.payload??""),{authoredSlides:{fingerprint:landscape.fingerprint,sceneRef:"s2"}});
 const lease=await claimJob(job.id,"sl01b-fixture-worker");assert.equal(lease.claimed,true);
 // Real durable worker preflight fails BEFORE any render for forged geometry,
 // a different-format fingerprint, or a mismatched admitted scene.
 await withCtx(owner.ctx,async()=>{
   await assert.rejects(runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob({...l.row,aspectRatio:"9:16"},{fingerprint:landscape.fingerprint,sceneRef:"s2"})),/canvas changed/);
   await assert.rejects(runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob(l.row,{fingerprint:portrait.fingerprint,sceneRef:"s2"})),/binding changed/);
   await assert.rejects(runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob(l.row,{fingerprint:landscape.fingerprint,sceneRef:"s3"})),/differs from admitted job/);
 });
 assert.equal((await cancel(request(`/api/videos/${l.id}/cancel`,owner.token,{}),l.ctx)).status,200);
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob(l.row,{fingerprint:landscape.fingerprint,sceneRef:"s2"})),/Cancelled/);});
 await db.job.update({where:{id:job.id},data:{status:"cancelled",endedAt:new Date()}});
 // Persisted Video geometry drift is visible on every authenticated read.
 await db.video.update({where:{id:l.id},data:{aspectRatio:"9:16"}});
 assert.equal((await state(request(stateUrl(l.id),owner.token),l.ctx)).status,409);
 await db.video.update({where:{id:l.id},data:{aspectRatio:"16:9"}});
 // Real hash-verified byte transport with explicitly synthetic receipts; no
 // render/media proof claimed here. V1 old shape is exactly accepted.
 const bytes=Buffer.from("fictional SL01B transport bytes");const keyFor=(id:string,fingerprint:string)=>`${id}/authored/${fingerprint}/s2-${job.id}-1.mp4`;
 async function put(id:string,fingerprint:string){
   const key=keyFor(id,fingerprint);await fs.mkdir(path.dirname(path.join(upload,key)),{recursive:true});await fs.writeFile(path.join(upload,key),bytes);
   return {fingerprint,sceneRef:"s2",key,sha256:sha(bytes),bytes:bytes.length,frames:90,jobId:job.id,leaseToken:1};
 }
 const historic=await put(p.id,portrait.fingerprint),common=await put(l.id,landscape.fingerprint);
 const v2={...common,version:2,aspect:"16:9",width:1920,height:1080,fps:30,audioStreams:0,blackFrames:0};
 async function setReceipt(id:string,receipt:unknown){await db.video.update({where:{id},data:{authoredSlideArtifactsJson:JSON.stringify({s2:receipt})}});}
 await setReceipt(p.id,historic);
 const old=await mp4(request(mediaUrl(p.id),owner.token),p.ctx);assert.equal(old.status,200);assert.deepEqual(Buffer.from(await old.arrayBuffer()),bytes);
 const oldStatus=await state(request(stateUrl(p.id),owner.token),p.ctx);assert.deepEqual((await oldStatus.json()).previewReadyIndices,[2]);
 // Every cross-version/canvas case refuses, regardless of valid SHA.
 for(const wrong of [common,{...v2,version:1},{...v2,aspect:"9:16"},{...v2,width:1080,height:1920},{...v2,fps:24},{...v2,audioStreams:1},{...v2,blackFrames:1},{...v2,fingerprint:portrait.fingerprint},{...v2,key:historic.key},{...v2,frames:60}]){
   await setReceipt(l.id,wrong);assert.equal((await mp4(request(mediaUrl(l.id),owner.token),l.ctx)).status,409);
 }
 await setReceipt(p.id,{...historic,version:2,aspect:"16:9",width:1920,height:1080,fps:30,audioStreams:0,blackFrames:0});
 assert.equal((await mp4(request(mediaUrl(p.id),owner.token),p.ctx)).status,409);
 await setReceipt(p.id,historic);await setReceipt(l.id,v2);
 const delivered=await mp4(request(mediaUrl(l.id),owner.token),l.ctx);assert.equal(delivered.status,200);assert.deepEqual(Buffer.from(await delivered.arrayBuffer()),bytes);
 const ready=await state(request(stateUrl(l.id),owner.token),l.ctx);assert.deepEqual((await ready.json()).previewReadyIndices,[2]);
 assert.equal((await mp4(request(mediaUrl(l.id),foreign.token),l.ctx)).status,404);
 await fs.writeFile(path.join(upload,common.key),Buffer.alloc(bytes.length,1));
 assert.equal((await mp4(request(mediaUrl(l.id),owner.token),l.ctx)).status,409);
 assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);
 assert.equal(providerCalls,0);
 console.log("SL01B authored landscape PASS: frozen V1 bytes, explicit V2 geometry/fingerprint, tenant/role, stale/cross-aspect direct worker, durable cancellation, historical/V2 receipt/transport and tamper guards; zero network or paid usage (synthetic transport only)");
}finally{
 globalThis.fetch=before;
 await db.organization.deleteMany({where:{id:{in:orgIds}}});await db.user.deleteMany({where:{id:{in:userIds}}});await db.$disconnect();await fs.rm(upload,{recursive:true,force:true});
}
