// Explicitly disposable local fixtures; optional authorized real source
// verification uses the known prior public-domain photo, not a fake export.
import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {mkdtemp,readFile,writeFile,rm,mkdir} from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import sharp from "sharp";
import {resolveDatabaseUrl} from "../src/lib/ibismuh/datasource-url.mjs";
const url=resolveDatabaseUrl();
if(!url.startsWith("file:")||process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Disposable local SQLite required");
const scratch=await mkdtemp(path.join(os.tmpdir(),"mus04a-stills-"));
process.env.DATABASE_URL=url;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const {db}=await import("../src/lib/db");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan,generateAssetsForPlan}=await import("../src/lib/ibismuh/pipeline");
const {parseLaneDoc}=await import("../src/lib/ibismuh/dto-mappers");
const {parsePlanEnvelope}=await import("../src/lib/ibismuh/plan-envelope");
const {readVerifiedClassicStill,validateClassicApprovedAssets}=await import("../src/lib/ibismuh/classic-local-assets");
const org=await db.organization.create({data:{name:"MUS04A fictional visual fixture",slug:"mus04a-"+randomUUID()}});
const other=await db.organization.create({data:{name:"MUS04A foreign fixture",slug:"mus04a-"+randomUUID()}});
const user=await db.user.create({data:{email:"mus04a-"+randomUUID()+"@ibismuh.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});
const scope=<T>(fn:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:user.id,role:"owner"},fn);
const sha=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
try{
 const realSource=process.env.MUS04A_APPROVED_FIXTURE;
 const bytes=realSource?await readFile(realSource):await sharp({create:{width:96,height:64,channels:3,background:{r:71,g:115,b:151}}}).jpeg().toBuffer();
 const hash=sha(bytes);
 if(realSource)assert.equal(hash,"06f1c4b845a219b5690f2e977a89ab6af37177863f7f58edfd97a70a17d7b0c6");
 const metadata=await sharp(bytes).metadata();
 assert(metadata.width&&metadata.height);
 const storageKey=`${org.id}/classic-fixture.jpg`;
 await mkdir(path.join(scratch,"uploads",org.id),{recursive:true});
 const file=path.join(scratch,"uploads",storageKey);await writeFile(file,bytes);
 const base={kind:"image",sourceKind:"stock",storageKey,contentHash:hash,bytes:bytes.length,width:metadata.width,height:metadata.height,
   sourcePageUrl:realSource?"https://www.dvidshub.net/image/7632442/army-corps-engineers-supports-safe-military-infrastructure-europe-through-bridge-inspections":"https://example.test/synthetic-software-fixture",
   licenseUrl:realSource?"https://www.dvidshub.net/about/copyright":"https://example.test/synthetic-fixture-license",
   licenseLabel:realSource?"PDM-1.0":"TEST-FIXTURE-ONLY",verificationStatus:"pass",rightsStatus:"approved",
   requestJson:JSON.stringify({subject:["bridge","engineers","inspection"],action:["inspect","inspection"],faceStatus:"none",safetyFlags:[]})};
 const media=await db.mediaAsset.create({data:{...base,organizationId:org.id}});
 const foreign=await db.mediaAsset.create({data:{...base,organizationId:other.id}});
 assert.deepEqual(await scope(()=>readVerifiedClassicStill(media,false)),bytes);
 const created=await scope(()=>createProject({lane:"classic",voice:"piper:en_US-joe-medium",topic:"Bridge inspection",title:"Classic fictional fixture",aspect:"16:9",script:"Engineers inspect bridge structures. Inspection records identify visible changes. Engineers schedule maintenance when needed."}));
 const projectId=created.project.id;
 await scope(()=>compilePlan(projectId));
 const current=async()=>{
   const p=await db.studioProject.findUniqueOrThrow({where:{id:projectId}});
   const rev=await db.planRevision.findUniqueOrThrow({where:{id:p.currentPlanRevisionId??""}});
   return {p,rev,doc:parseLaneDoc(rev.laneDocJson),plan:parsePlanEnvelope(rev.planJson)};
 };
 const approve=async(still=media.id,changes:Record<string,unknown>={})=>{
   const {rev,doc}=await current();
   for(const s of doc.scenes)await db.studioEvent.create({data:{projectId,organizationId:org.id,stage:"story-asset-decision",sceneRef:s.id,
    message:JSON.stringify({sceneId:s.id,assetId:still,status:"approved",actor:user.id,mediaKind:"image",approvedContentHash:hash,
      planRevisionId:rev.id,planRevision:rev.revision,planFingerprint:rev.fingerprint,contentPolicy:"standard",...changes})}});
 };
 const validate=async()=>{const {p,rev,doc,plan}=await current();await scope(()=>validateClassicApprovedAssets(db,p,rev,doc,plan,true));};
 await assert.rejects(()=>scope(()=>generateAssetsForPlan(projectId)),/stale or missing approval/);
 await approve(foreign.id);
 await assert.rejects(()=>scope(()=>generateAssetsForPlan(projectId)),/rights\/content changed/);
 await approve();
 await writeFile(file,Buffer.from("tampered"));
 await assert.rejects(()=>scope(()=>generateAssetsForPlan(projectId)),/bytes missing or changed/);
 assert.equal(await db.assetRecord.count({where:{projectId}}),0);
 await writeFile(file,bytes);
 await scope(()=>generateAssetsForPlan(projectId));
 await assert.rejects(validate,/stale or missing approval/);
 await approve();
 await validate();
 {const {p,rev,doc,plan}=await current(); await assert.rejects(()=>withCtx({organizationId:other.id,userId:user.id,role:"owner"},()=>validateClassicApprovedAssets(db,p,rev,doc,plan,false)),/current local Classic revision/);}
 const bound=await db.assetRecord.findMany({where:{projectId,kind:"image"}});
 assert.equal(bound.length,(await current()).doc.scenes.length);
 assert(bound.every(a=>a.sourceKind==="reused"&&a.contentHash===hash&&a.storageKey===storageKey));
 await approve(media.id,{status:"declined"});
 await assert.rejects(validate,/stale or missing approval/);
 await approve();
 await db.mediaAsset.update({where:{id:media.id},data:{rightsStatus:"rejected"}});
 await assert.rejects(validate,/rights\/content changed/);
 await db.mediaAsset.update({where:{id:media.id},data:{rightsStatus:"approved",verificationStatus:"fail"}});
 await assert.rejects(validate,/rights\/content changed/);
 await db.mediaAsset.update({where:{id:media.id},data:{verificationStatus:"pass"}});
 await db.assetRecord.updateMany({where:{projectId,kind:"image"},data:{contentHash:"a".repeat(64)}});
 await assert.rejects(validate,/no longer matches/);
 await db.assetRecord.updateMany({where:{projectId,kind:"image"},data:{contentHash:hash}});
 await validate();
 await writeFile(file,Buffer.from("tampered"));
 await assert.rejects(validate,/bytes missing or changed/);
 await writeFile(file,bytes);
 await approve(media.id,{approvedContentHash:"b".repeat(64)});
 await assert.rejects(validate,/rights\/content changed/);
 await approve();await validate();
 console.log(JSON.stringify({result:"PASS",source:realSource?"verified prior DVIDS public-domain photo":"synthetic software-test image only",sha256:hash,width:metadata.width,height:metadata.height,scenes:bound.length,checks:["unapproved","foreign","tamper","no partial bind","recompile requires reapproval","manifest exact","decline","revoked","unverified","stale manifest","stale approval hash"]}));
}finally{
 await db.organization.deleteMany({where:{id:{in:[org.id,other.id]}}});await db.user.deleteMany({where:{id:user.id}});await db.$disconnect();
 await rm(scratch,{recursive:true,force:true});
}
