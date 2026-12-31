// Real SQLite canonical authoring/revision APIs. Synthetic transport bytes
// are used only to pin historical artifact identity, not a render claim.
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import sharp from "sharp";
const mark="sl01d"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"sl01d-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {GET:history,POST:save}=await import("../src/app/api/videos/[id]/authored-slides/revisions/route");
const {GET:list}=await import("../src/app/api/videos/route");
const {GET:stats}=await import("../src/app/api/stats/route");
const {GET:schedule}=await import("../src/app/api/schedule/route");
const {GET:detail,DELETE:deleteVideo}=await import("../src/app/api/videos/[id]/route");
const {GET:state,POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {POST:upload}=await import("../src/app/api/videos/authored-slide-assets/route");
const {runAuthoredSlidesJob}=await import("../src/lib/ibismuh/authored-slides");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
registerDefaultHandlers();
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
const req=(url:string,token:string,body?:unknown,method?:string)=>new NextRequest("http://localhost"+url,{method:method??(body===undefined?"GET":"POST"),headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const scope=(id:string)=>({params:Promise.resolve({id})}),url=(id:string)=>"/api/videos/"+id,revUrl=(id:string)=>url(id)+"/authored-slides/revisions";
const source={topic:"Fictional deck",rows:[{layout:"statement",headline:"Original title",durationMs:2000},{layout:"steps",headline:"Original steps",durationMs:3000,steps:["One","Two"]},{layout:"statement",headline:"Original end",durationMs:2000}]};
const before=globalThis.fetch;let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw new Error("Network forbidden in SL01D fixture");};
const sha=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
async function created(input:unknown,token=owner.token){
 const res=await create(req("/api/videos/authored-slides",token,input));assert.equal(res.status,201,await res.clone().text());return (await res.json()).video;
}
const getHistory=(id:string,token=owner.token)=>history(req(revUrl(id),token),scope(id));
const postRev=(id:string,body:unknown,token=owner.token)=>save(req(revUrl(id),token,body),scope(id));
const deleteReq=(id:string,token=owner.token)=>deleteVideo(req(url(id),token,undefined,"DELETE"),scope(id));
try{
 const first=await created(source),id=String(first.id),fingerprint=String(first.authoredSlideDeck.fingerprint);
 const original=await db.video.findUniqueOrThrow({where:{id}});
 assert.equal(original.authoredSlideRootId,null);assert.equal(original.authoredSlideCurrentRootId,null);
 assert.deepEqual(first.authoredSlideLineage,{rootId:id,parentId:null,revision:1,current:true});
 const solo=await getHistory(id);assert.equal(solo.status,200);const h1=await solo.json();
 assert.equal(h1.rootId,id);assert.equal(h1.currentId,id);assert.equal(h1.versions.length,1);
 assert.equal((await getHistory(id,foreign.token)).status,404);
 assert.equal((await postRev(id,{...source,expectedFingerprint:fingerprint},viewer.token)).status,403);
 assert.equal((await postRev(id,{...source,expectedFingerprint:fingerprint},foreign.token)).status,404);
 assert.equal((await postRev(id,{...source,expectedFingerprint:"0".repeat(64)})).status,409);
 assert.equal((await postRev(id,{...source,expectedFingerprint:fingerprint})).status,409);
 assert.equal((await postRev(id,{...source,topic:"Forged",expectedFingerprint:fingerprint,rootId:foreign.ctx.organizationId})).status,400);
 // Historical receipt identity and exact bytes must survive later revisions.
 const oldBytes=Buffer.from("SL01D synthetic historical transport bytes"),oldKey=`${id}/authored/${fingerprint}/final-fixture-job-1.mp4`;
 await fs.mkdir(path.dirname(path.join(root,oldKey)),{recursive:true});await fs.writeFile(path.join(root,oldKey),oldBytes);
 const receiptJson=JSON.stringify({final:{fingerprint,sceneRef:null,key:oldKey,sha256:sha(oldBytes),bytes:oldBytes.length,frames:210,jobId:"fixture-job",leaseToken:1}});
 await db.video.update({where:{id},data:{authoredSlideArtifactsJson:receiptJson,hasVideo:true,status:"ready",videoDuration:7}});
 const active=await preview(req(url(id)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:fingerprint}),scope(id));assert.equal(active.status,202);
 const change={topic:"Fictional revised deck",aspect:"16:9",rows:[...source.rows.slice(0,2),{layout:"statement",headline:"Revised ending",durationMs:3000}],expectedFingerprint:fingerprint};
 assert.equal((await postRev(id,change)).status,409);
 assert.equal((await cancel(req(url(id)+"/cancel",owner.token,{}),scope(id))).status,200);
 // Actual append only, no artifact copy. Existing source+receipt bytes exact.
 const second=await postRev(id,change);assert.equal(second.status,201,await second.clone().text());const v2=(await second.json()).video,id2=String(v2.id);
 assert.notEqual(id2,id);assert.deepEqual(v2.authoredSlideLineage,{rootId:id,parentId:id,revision:2,current:true});assert.equal(v2.hasVideo,false);
 const old=await db.video.findUniqueOrThrow({where:{id}}),next=await db.video.findUniqueOrThrow({where:{id:id2}});
 assert.equal(old.authoredSlideDeckJson,original.authoredSlideDeckJson);assert.equal(old.authoredSlideArtifactsJson,receiptJson);
 assert.equal(old.authoredSlideCurrentRootId,null);assert.equal(old.authoredSlideRevision,1);assert.equal(next.authoredSlideCurrentRootId,id);assert.equal(next.authoredSlideArtifactsJson,null);
 const oldDetail=await detail(req(url(id),owner.token),scope(id));assert.equal(oldDetail.status,200);assert.equal((await oldDetail.json()).video.authoredSlideLineage.current,false);
 const oldDelivered=await mp4(req(url(id)+"/mp4",owner.token),scope(id));assert.equal(oldDelivered.status,200);assert.deepEqual(Buffer.from(await oldDelivered.arrayBuffer()),oldBytes);
 assert.equal((await mp4(req(url(id2)+"/mp4",owner.token),scope(id2))).status,404);
 assert.equal((await getHistory(id)).status,200);
 const history2=await (await getHistory(id2)).json();assert.deepEqual(history2.versions.map((r:{videoId:string;current:boolean;hasVideo:boolean})=>[r.videoId,r.current,r.hasVideo]),[[id2,true,false],[id,false,true]]);
 assert.equal(history2.currentId,id2);
 assert.equal((await postRev(id,change)).status,409);
 assert.equal((await preview(req(url(id)+"/authored-slides",owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:fingerprint}),scope(id))).status,409);
 assert.equal((await render(req(url(id)+"/render",owner.token,{mode:"slides",expectedFingerprint:fingerprint,music:false,subtitles:false}),scope(id))).status,409);
 // Direct stale worker still cannot use a synthetic legacy queue insertion.
 const illicit=await db.job.create({data:{organizationId:owner.ctx.organizationId,userId:owner.ctx.userId,kind:"render",entityId:id,status:"pending",payload:JSON.stringify({authoredSlides:{fingerprint,sceneRef:"s2"}})}});
 const lease=await claimJob(illicit.id,"sl01d-fixture-worker");assert.equal(lease.claimed,true);
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(illicit.id,lease.leaseToken,()=>runAuthoredSlidesJob(old,{fingerprint,sceneRef:"s2"})),/historical/);});
 await db.job.update({where:{id:illicit.id},data:{status:"cancelled",endedAt:new Date()}});
 assert.equal((await deleteReq(id)).status,409);assert.equal((await deleteReq(id2)).status,409);
 // Title-only explicit new version, same immutable deck fingerprint.
 const fp2=String(v2.authoredSlideDeck.fingerprint),titleOnly={topic:"Title-only revision",rows:change.rows,expectedFingerprint:fp2};
 const third=await postRev(id2,titleOnly);assert.equal(third.status,201,await third.clone().text());const v3=(await third.json()).video,id3=String(v3.id);
 assert.equal(v3.authoredSlideDeck.fingerprint,fp2);assert.equal(v3.authoredSlideLineage.revision,3);
 assert.equal((await postRev(id3,titleOnly)).status,409);
 // Competing append requests: exactly one current revision, one loser.
 const candidateA={...titleOnly,topic:"Concurrent A"},candidateB={...titleOnly,topic:"Concurrent B"};
 const competing=await Promise.all([postRev(id3,candidateA),postRev(id3,candidateB)]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[201,409]);
 const currentRes=competing.find(r=>r.status===201);assert.ok(currentRes);const current=(await currentRes.json()).video,id4=String(current.id);
 const lineage=await (await getHistory(id)).json();assert.equal(lineage.currentId,id4);assert.deepEqual(lineage.versions.map((r:{revision:number})=>r.revision),[4,3,2,1]);
 assert.equal(await db.video.count({where:{organizationId:owner.ctx.organizationId,authoredSlideRootId:id,authoredSlideCurrentRootId:{not:null}}}),1);
 // Actual canonical library filtered before status/pagination.
 const unrelated=await db.video.create({data:{organizationId:owner.ctx.organizationId,topic:"Unrelated legacy fixture",niche:"test"}});
 const library=await list(req("/api/videos",owner.token));assert.equal(library.status,200);assert.deepEqual(new Set((await library.json()).videos.map((v:{id:string})=>v.id)),new Set([id4,unrelated.id]));
 const ready=await list(req("/api/videos?status=ready",owner.token));assert.deepEqual((await ready.json()).videos,[]);
 const limited=await list(req("/api/videos?limit=1",owner.token));assert.equal((await limited.json()).videos.length,1);
 // Dashboard counts and scheduling chooser reflect one logical project;
 // previously scheduled historical versions and analytics stay exact.
 await db.scheduleSlot.create({data:{organizationId:owner.ctx.organizationId,videoId:id,title:"Existing selected historical version",slotDate:new Date()}});
 await db.videoStat.create({data:{organizationId:owner.ctx.organizationId,videoId:id,views:42,likes:3,comments:1}});
 const dashboard=await stats(req("/api/stats",owner.token));assert.equal(dashboard.status,200);
 const statsBody=(await dashboard.json()).stats;assert.equal(statsBody.total,2);assert.equal(statsBody.ready,0);assert.equal(statsBody.performance.views,42);
 const scheduleRes=await schedule(req("/api/schedule",owner.token));assert.equal(scheduleRes.status,200);
 const scheduleBody=await scheduleRes.json();assert.deepEqual(scheduleBody.schedulable,[]);assert.equal(scheduleBody.slots[0].videoId,id);
 // DB itself rejects cross-tenant root or parent edges and duplicate active/ordinal keys.
 const foreignDeck=await created({...source,topic:"Foreign fixture"},foreign.token);
 await assert.rejects(db.video.update({where:{id:foreignDeck.id},data:{authoredSlideRootId:id,authoredSlideRevision:1}}),/Foreign key constraint/);
 await assert.rejects(db.video.update({where:{id:foreignDeck.id},data:{authoredSlideParentId:id}}),/Foreign key constraint/);
 await assert.rejects(db.video.create({data:{organizationId:owner.ctx.organizationId,topic:"Duplicate active",niche:"test",authoredSlideRootId:id,authoredSlideParentId:id4,authoredSlideRevision:5,authoredSlideCurrentRootId:id}}),/Unique constraint/);
 await assert.rejects(db.video.create({data:{organizationId:owner.ctx.organizationId,topic:"Duplicate revision",niche:"test",authoredSlideRootId:id,authoredSlideParentId:id2,authoredSlideRevision:3}}),/Unique constraint/);
 const standalone=await created({...source,topic:"Standalone to delete"});assert.equal((await deleteReq(standalone.id)).status,200);
 // Revoked old image does not block replacing it in a new deliberate revision.
 const photo=await sharp({create:{width:44,height:33,channels:3,background:"#245f78"}}).png().toBuffer();
 const form=new FormData();form.append("file",new File([new Uint8Array(photo)],"fixture.png",{type:"image/png"}));form.append("rights","owned");form.append("attested","true");form.append("creator","Fictional creator");
 const uploaded=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:form}));
 assert.equal(uploaded.status,201,await uploaded.clone().text());const photoId=(await uploaded.json()).asset.assetId;
 const photoSource={topic:"Photo deck",rows:[{layout:"photo",headline:"Fictional photo",durationMs:2000,image:{assetId:photoId,fit:"contain"}},...source.rows.slice(1)]};
 const p=await created(photoSource),pid=String(p.id),pfp=String(p.authoredSlideDeck.fingerprint);
 await db.mediaAsset.update({where:{id:photoId},data:{rightsStatus:"restricted"}});
 assert.equal((await state(req(url(pid)+"/authored-slides",owner.token),scope(pid))).status,409);
 assert.equal((await getHistory(pid)).status,200);
 assert.equal((await postRev(pid,{...photoSource,topic:"Still revoked",expectedFingerprint:pfp})).status,409);
 const recovered=await postRev(pid,{...source,topic:"Photo replaced by explicit statement",expectedFingerprint:pfp});assert.equal(recovered.status,201,await recovered.clone().text());
 assert.equal((await recovered.json()).video.authoredSlideDeck.version,1);
 assert.equal((await mp4(req(url(pid)+"/mp4",owner.token),scope(pid))).status,409);
 assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);assert.equal(networkCalls,0);
 // Actual organization cascade with root/parent self-FKs on all versions.
 await db.organization.delete({where:{id:owner.ctx.organizationId}});
 assert.equal(await db.video.count({where:{organizationId:owner.ctx.organizationId}}),0);
 console.log("SL01D SQLite/API PASS: append-only current lineage, historical exact bytes/source/receipt, roles/tenant/stale/active/no-op/concurrent, DB FK and uniqueness, one library representative, revoked photo replacement, delete protections and whole-org cascade; zero network/provider traffic (synthetic transport, not video render)");
}finally{
 globalThis.fetch=before;
 await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
