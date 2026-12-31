// Real SQLite/authenticated routes and bounded actual raster upload/decode.
// Transport receipt bytes are synthetic; native renderer proof is separate.
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import sharp from "sharp";

const mark="sl01c"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex");
const root=await fs.mkdtemp(path.join(os.tmpdir(),"sl01c-author-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const db=createPrisma();
const {signToken,createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {POST:upload,GET:list}=await import("../src/app/api/videos/authored-slide-assets/route");
const {GET:image}=await import("../src/app/api/media-assets/[id]/route");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {GET:state,POST:preview}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {POST:deleteAccount}=await import("../src/app/api/account/delete/route");
const {readAuthoredSlidesDeck,authorSlides,runAuthoredSlidesJob}=await import("../src/lib/ibismuh/authored-slides");
const {verifyAuthoredDeckImages}=await import("../src/lib/ibismuh/authored-slide-assets");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {put}=await import("../src/lib/ibismuh/storage");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
registerDefaultHandlers();
const orgs:string[]=[],users:string[]=[];
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const tokenRow=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:tokenRow.jti,uid:user.id},secret);
 return {ctx:{userId:user.id,organizationId:org.id,role},token};
}
const owner=await actor("owner","owner"),foreign=await actor("owner","foreign"),viewer=await actor("viewer","viewer");
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const request=(url:string,token:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const uploadPath="/api/videos/authored-slide-assets";
function uploadReq(token:string,bytes:Buffer,fields:Record<string,string>={rights:"owned",attested:"true",creator:"Fictional fixture creator"},headers:Record<string,string>={}){
 const form=new FormData();form.append("file",new File([new Uint8Array(bytes)],"fixture.png",{type:"image/png"}));
 for(const [k,v] of Object.entries(fields))form.append(k,v);
 return new NextRequest("http://localhost"+uploadPath,{method:"POST",headers:{authorization:"Bearer "+token,...headers},body:form});
}
// Plain synthetic test pixels, not content generation for production.
const fixture=await sharp({create:{width:97,height:53,channels:3,background:"#426b83"}}).png().toBuffer();
const fixture2=await sharp({create:{width:61,height:43,channels:3,background:"#a22531"}}).png().toBuffer();
const requestImage=(id:string,token:string,query="?authored=1")=>image(request(`/api/media-assets/${id}${query}`,token),{params:Promise.resolve({id})});
const before=globalThis.fetch;let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw new Error("Network forbidden in SL01C fixture");};
try{
 assert.equal((await upload(uploadReq(viewer.token,fixture))).status,403);
 assert.equal((await upload(uploadReq(owner.token,fixture,{rights:"owned",attested:"false",creator:"Fixture"}))).status,400);
 assert.equal((await upload(uploadReq(owner.token,fixture,{rights:"cc0",attested:"true",creator:"Fixture"}))).status,400);
 assert.equal((await upload(uploadReq(owner.token,Buffer.from("<svg></svg>")))).status,415);
 assert.equal((await upload(uploadReq(owner.token,fixture,undefined,{"content-length":String(20*1024*1024)}))).status,413);
 const first=await upload(uploadReq(owner.token,fixture));assert.equal(first.status,201,await first.clone().text());
 const {asset}=await first.json(),id=String(asset.assetId);
 assert.equal(asset.width,97);assert.equal(asset.height,53);assert.equal(asset.licenseLabel,"Creator-owned (uploader attested)");
 assert.equal("storageKey" in asset,false);assert.equal("rightsFingerprint" in asset,false);
 const row=await db.mediaAsset.findUniqueOrThrow({where:{id}});
 assert.equal(row.organizationId,owner.ctx.organizationId);assert.equal(row.sourceKind,"uploaded");assert.equal(row.rightsStatus,"approved");assert.equal(row.verificationStatus,"pass");
 assert.ok(row.storageKey?.startsWith("authored-slide-assets/"+owner.ctx.organizationId+"/"));
 assert.equal(row.rightsReviewedBy,owner.ctx.userId);
 assert.ok(row.storageKey);
 const normalized=await fs.readFile(path.join(root,row.storageKey));
 assert.equal(sha(normalized),row.contentHash);const meta=await sharp(normalized).metadata();
 assert.equal(meta.format,"webp");assert.equal(meta.width,97);assert.equal(meta.height,53);assert.equal(meta.exif,undefined);
 const dupe=await upload(uploadReq(owner.token,fixture));assert.equal(dupe.status,201,await dupe.clone().text());assert.equal((await dupe.json()).asset.assetId,id);
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.ctx.organizationId}}),1);
 // A same-hash pending or revoked record is not reapproved/duplicated.
 await db.mediaAsset.update({where:{id},data:{rightsStatus:"unreviewed",verificationStatus:"unverified"}});
 assert.equal((await upload(uploadReq(owner.token,fixture))).status,409);
 await db.mediaAsset.update({where:{id},data:{rightsStatus:"restricted",verificationStatus:"pass"}});
 assert.equal((await upload(uploadReq(owner.token,fixture))).status,409);
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.ctx.organizationId}}),1);
 await db.mediaAsset.update({where:{id},data:{rightsStatus:"approved",verificationStatus:"pass"}});
 const usage=await db.storageUsage.findUniqueOrThrow({where:{organizationId:owner.ctx.organizationId}});assert.equal(Number(usage.bytes),normalized.length);
 const second=await upload(uploadReq(owner.token,fixture2,{rights:"cc0",attested:"true",creator:"Fictional source creator",sourcePageUrl:"https://example.test/fictional-photo"}));
 assert.equal(second.status,201,await second.clone().text());const cc0=(await second.json()).asset;assert.equal(cc0.licenseLabel,"CC0-1.0 (uploader attested)");
 const otherRes=await upload(uploadReq(foreign.token,fixture));assert.equal(otherRes.status,201);const other=(await otherRes.json()).asset;
 const ownList=await list(request(uploadPath,owner.token));assert.deepEqual(new Set((await ownList.json()).assets.map((a:{assetId:string})=>a.assetId)),new Set([id,cc0.assetId]));
 const otherList=await list(request(uploadPath,foreign.token));assert.deepEqual((await otherList.json()).assets.map((a:{assetId:string})=>a.assetId),[other.assetId]);
 const thumb=await requestImage(id,owner.token);assert.equal(thumb.status,200);assert.equal(thumb.headers.get("cache-control"),"private, no-store");assert.deepEqual(Buffer.from(await thumb.arrayBuffer()),normalized);
 assert.equal((await requestImage(id,foreign.token)).status,404);
 assert.equal((await requestImage(id,owner.token,"")).status,404);
 assert.equal((await requestImage(id,owner.token,"?classic=1")).status,404);
 // Existing approved stock is reused through strict established still gate,
 // but a CC BY/unknown or unreviewed source is not admitted by this slice.
 const stockKey=`sl01c-fixture/${owner.ctx.organizationId}/stock.png`;
 await withCtx(owner.ctx,()=>put(stockKey,fixture));
 const stock=await db.mediaAsset.create({data:{organizationId:owner.ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fictional-author",storageKey:stockKey,contentHash:sha(fixture),bytes:fixture.length,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional repository test author",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({faceStatus:"none",safetyFlags:[]})}});
 const wrongStock=await db.mediaAsset.create({data:{organizationId:owner.ctx.organizationId,kind:"image",sourceKind:"stock",sourcePageUrl:"https://example.test/fictional",storageKey:stockKey,contentHash:sha(fixture),bytes:fixture.length,width:97,height:53,licenseLabel:"CC-BY-4.0",licenseUrl:"https://creativecommons.org/licenses/by/4.0/",attributionText:"Fictional",rightsStatus:"approved",verificationStatus:"pass"}});
 assert.equal((await requestImage(wrongStock.id,owner.token)).status,404);
 assert.equal((await requestImage(stock.id,owner.token)).status,200);
 const base={topic:"Fictional photo and steps",rows:[{layout:"photo",headline:"Photo",durationMs:2000,image:{assetId:id,fit:"contain"}},{layout:"steps",headline:"Compare the details",durationMs:3000,steps:["Read","Review"],image:{assetId:id,fit:"cover"}},{layout:"photo",headline:"Reused stock",durationMs:2000,image:{assetId:stock.id,fit:"contain"}}]};
 const sourceUrl="/api/videos/authored-slides";
 assert.equal((await create(request(sourceUrl,owner.token,{...base,rows:[{...base.rows[0],image:{assetId:other.assetId,fit:"contain"}},...base.rows.slice(1)]}))).status,404);
 assert.equal((await create(request(sourceUrl,owner.token,{...base,rows:[{...base.rows[0],image:{assetId:id,fit:"contain",storageKey:"untrusted"}},...base.rows.slice(1)]}))).status,400);
 assert.equal((await create(request(sourceUrl,owner.token,{...base,rows:[{...base.rows[0],image:{assetId:wrongStock.id,fit:"contain"}},...base.rows.slice(1)]}))).status,409);
 assert.equal((await create(request(sourceUrl,owner.token,{...base,rows:[{layout:"photo",headline:"Missing",durationMs:2000},...base.rows.slice(1)]}))).status,400);
 const created=await create(request(sourceUrl,owner.token,base));assert.equal(created.status,201,await created.clone().text());
 const video=(await created.json()).video,deck=video.authoredSlideDeck,videoId=String(video.id),ctx={params:Promise.resolve({id:videoId})};
 assert.equal(deck.version,3);assert.equal(deck.aspect,"9:16");assert.equal(deck.rows[0].image.assetId,id);assert.equal(deck.rows[1].image.fit,"cover");assert.equal(deck.rows[0].spec.useImage,true);
 assert.equal("storageKey" in deck.rows[0].image,false);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(deck)),deck);
 assert.throws(()=>authorSlides(base),/binding required/);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...deck,rows:deck.rows.map((r:{image?:unknown},i:number)=>i===0?{...r,image:{...deck.rows[0].image,fit:"cover"}}:r)})));
 const landscape=await create(request(sourceUrl,owner.token,{...base,aspect:"16:9"}));assert.equal(landscape.status,201);
 const l=(await landscape.json()).video.authoredSlideDeck;assert.equal(l.aspect,"16:9");assert.notEqual(l.fingerprint,deck.fingerprint);
 const materialized=await fs.mkdtemp(path.join(root,"attempt-"));
 await withCtx(owner.ctx,async()=>{const copies=await verifyAuthoredDeckImages(readAuthoredSlidesDeck(JSON.stringify(deck)),true,undefined,materialized);assert.equal(copies.size,3);const b=copies.get("s1");assert.ok(b);assert.equal(sha(await fs.readFile(b.path)),row.contentHash);assert.equal(b.width,97);});
 const statePath=`/api/videos/${videoId}/authored-slides`,mp4Path=`/api/videos/${videoId}/mp4?variant=scene-preview&n=2`;
 assert.equal((await state(request(statePath,foreign.token),ctx)).status,404);
 const posted=await preview(request(statePath,owner.token,{action:"preview",sceneRef:"s2",expectedFingerprint:deck.fingerprint}),ctx);assert.equal(posted.status,202);
 const job=await db.job.findFirstOrThrow({where:{entityId:videoId,status:"pending"}}),lease=await claimJob(job.id,"sl01c-fixture");assert.equal(lease.claimed,true);
 const vr=await db.video.findUniqueOrThrow({where:{id:videoId}});
 // Revocation between admission and actual worker start must fail before
 // Chromium or any alternative asset path is entered.
 await db.mediaAsset.update({where:{id},data:{rightsStatus:"restricted"}});
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(job.id,lease.leaseToken,()=>runAuthoredSlidesJob(vr,{fingerprint:deck.fingerprint,sceneRef:"s2"})),/rights/);});
 assert.equal((await state(request(statePath,owner.token),ctx)).status,409);
 assert.equal((await cancel(request(`/api/videos/${videoId}/cancel`,owner.token,{}),ctx)).status,200);
 await db.job.update({where:{id:job.id},data:{status:"cancelled",endedAt:new Date()}});
 // Explicit fixture restore of original metadata, never production auto reapproval.
 await db.mediaAsset.update({where:{id},data:{rightsStatus:"approved"}});
 const bytes=Buffer.from("synthetic transport fixture, not a render"),key=`${videoId}/authored/${deck.fingerprint}/s2-${job.id}-1.mp4`;
 await fs.mkdir(path.dirname(path.join(root,key)),{recursive:true});await fs.writeFile(path.join(root,key),bytes);
 const receipt={fingerprint:deck.fingerprint,sceneRef:"s2",key,sha256:sha(bytes),bytes:bytes.length,frames:90,jobId:job.id,leaseToken:1,version:3,aspect:"9:16",width:1080,height:1920,fps:30,audioStreams:0,blackFrames:0};
 await db.video.update({where:{id:videoId},data:{authoredSlideArtifactsJson:JSON.stringify({s2:receipt})}});
 assert.equal((await mp4(request(mp4Path,owner.token),ctx)).status,200);
 await db.mediaAsset.update({where:{id},data:{attributionText:"Changed creator"}});
 assert.equal((await mp4(request(mp4Path,owner.token),ctx)).status,409);
 await db.mediaAsset.update({where:{id},data:{attributionText:row.attributionText}});
 await fs.writeFile(path.join(root,row.storageKey),Buffer.alloc(normalized.length,1));
 assert.equal((await requestImage(id,owner.token)).status,404);
 assert.equal((await mp4(request(mp4Path,owner.token),ctx)).status,409);
 await fs.writeFile(path.join(root,row.storageKey),normalized);
 await db.video.update({where:{id:videoId},data:{authoredSlideArtifactsJson:JSON.stringify({s2:{...receipt,version:2}})}});
 assert.equal((await mp4(request(mp4Path,owner.token),ctx)).status,409);
 // Quota failure removes own inert reservation, never the approved objects.
 const oldQuota=process.env.IBISMUH_STUDIO_STORAGE_QUOTA_GB;
 const count=await db.mediaAsset.count({where:{organizationId:owner.ctx.organizationId}});
 process.env.IBISMUH_STUDIO_STORAGE_QUOTA_GB="0.0000001";
 try{assert.equal((await upload(uploadReq(owner.token,fixture2,{rights:"owned",attested:"true",creator:"Another fictional creator"}))).status,413);}
 finally{if(oldQuota===undefined)delete process.env.IBISMUH_STUDIO_STORAGE_QUOTA_GB;else process.env.IBISMUH_STUDIO_STORAGE_QUOTA_GB=oldQuota;}
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.ctx.organizationId}}),count);
 // Cap includes inert pending rows; no remote bytes are created by the
 // test's synthetic reserve rows. Existing duplicates remain reusable.
 await db.mediaAsset.createMany({data:Array.from({length:38},(_,i)=>({organizationId:owner.ctx.organizationId,kind:"image",sourceKind:"uploaded",storageKey:`authored-slide-assets/${owner.ctx.organizationId}/fictional-pending-${i}.webp`,licenseLabel:"Synthetic pending cap fixture",rightsStatus:"unreviewed"}))});
 assert.equal((await upload(uploadReq(owner.token,fixture2,{rights:"owned",attested:"true",creator:"Different fictional author"}))).status,429);
 assert.equal((await upload(uploadReq(owner.token,fixture))).status,201);
 await db.mediaAsset.deleteMany({where:{organizationId:owner.ctx.organizationId,licenseLabel:"Synthetic pending cap fixture"}});
 // Actual browser-session account deletion fixture: exact org-level private
 // upload prefix removed, other tenant prefix untouched. No real account data.
 const session=await db.session.create({data:{userId:foreign.ctx.userId,organizationId:foreign.ctx.organizationId,expiresAt:new Date(Date.now()+3600000)}});
 const cookie=await createSignedToken("session",3600,secret,{uid:foreign.ctx.userId,jti:session.id});
 assert.ok(cookie);
 const del=await deleteAccount(new NextRequest("http://localhost/api/account/delete",{method:"POST",headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},body:JSON.stringify({confirm:"DELETE"})}));
 assert.equal(del.status,200,await del.clone().text());
 assert.equal(await db.organization.findUnique({where:{id:foreign.ctx.organizationId}}),null);
 await assert.rejects(fs.stat(path.join(root,"authored-slide-assets",foreign.ctx.organizationId)),/ENOENT/);
 assert.ok((await fs.stat(path.join(root,"authored-slide-assets",owner.ctx.organizationId))).isDirectory());
 assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);assert.equal(networkCalls,0);
 console.log("SL01C actual raster/SQLite/API PASS: bounded upload, explicit owned/CC0 attestation, dedupe/quota, tenant/role, strict stock, immutable V3 source/fit, actual private materialized bytes, stale/revoked/tampered source refusal, transport/receipt, account-prefix cleanup and zero provider traffic (no actual media render)");
}finally{
 globalThis.fetch=before;
 await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
