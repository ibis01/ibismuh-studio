import assert from "node:assert/strict";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {NextRequest} from "next/server";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import type {StorySequenceReview} from "../src/lib/ibismuh/kb-story-sequence-review";
if(process.env.NODE_ENV==="production"||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Story rotation fixture requires disposable local SQLite");
const scratch=mkdtempSync(join(tmpdir(),"story-rotation-"));
process.env.DATABASE_URL="file:"+join(scratch,"fixture.db");
process.env.CHECKPOINT_DISABLE="1";process.env.PRISMA_TELEMETRY_INFORMATION="none";
execFileSync("node_modules/.bin/prisma",["db","push","--schema","prisma/schema.sqlite.prisma"],{env:process.env,stdio:"pipe",timeout:120000});
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {db}=await import("../src/lib/db"),{withCtx}=await import("../src/lib/ibismuh/tenant");
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {createProject}=await import("../src/lib/ibismuh/repo");
const {compilePlan}=await import("../src/lib/ibismuh/pipeline");
const {localNarrationIdentity,localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts");
const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const {GET,POST}=await import("../src/app/api/projects/[id]/story-assets/route");
const organizations:string[]=[],users:string[]=[];
async function actor(role:string,organizationId?:string){
 const org=organizationId?{id:organizationId}:await db.organization.create({data:{name:"Fictional KB04A",slug:"kb04a-"+randomUUID()}});if(!organizationId)organizations.push(org.id);
 const id=randomUUID(),u=await db.user.create({data:{name:"Synthetic",email:id+"@fixture.test",passwordHash:randomUUID(),emailVerifiedAt:new Date()}});users.push(u.id);
 await db.membership.create({data:{userId:u.id,organizationId:org.id,role}});
 const key=await db.apiToken.create({data:{userId:u.id,organizationId:org.id,jti:id,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",jti:key.jti,uid:u.id,exp:Math.floor(Date.now()/1000)+3600},secret);
 return{org:org.id,token,scoped:<T>(f:()=>Promise<T>)=>withCtx({organizationId:org.id,userId:u.id,role},f)};
}
try{
 const owner=await actor("owner"),foreign=await actor("owner"),viewer=await actor("viewer",owner.org);
 const voice="piper:en_US-joe-medium",identity=localNarrationIdentity(voice);assert(identity);
 const narration=["The kettle is boiling while a careful worker records a fictional temperature.","The kettle is boiling slowly."];
 const p=await owner.scoped(()=>createProject({lane:"story",topic:"tea",voice,contentPolicy:"standard",scenes:narration.map(n=>({narration:n}))})),id=p.project.id;
 const sourceHash=createHash("sha256").update("fictional sequence fixture").digest("hex"),durationMs=5000;
 const a=await db.assetRecord.create({data:{projectId:id,organizationId:owner.org,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:identity.provider,storageKey:"fictional/no-audio.wav",contentHash:sourceHash,durationMs,license:"Synthetic only",bytes:100}});
 const receipt=buildAudioReceipt({sourceHash,narrationTextHash:localNarrationTextHash(narration.join("\n\n")),durationMs,sampleRate:identity.sampleRate,channels:1,sentenceSpans:[{id:"s1",startMs:0,endMs:1000},{id:"s2",startMs:1000,endMs:5000}],normalization:{applied:false},provider:identity.provider,model:identity.model});
 await db.audioReceiptRecord.create({data:{projectId:id,organizationId:owner.org,sourceHash,durationMs,sampleRate:receipt.sampleRate,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:a.id}});
 const still=await db.mediaAsset.create({data:{organizationId:owner.org,kind:"image",sourceKind:"stock",provider:"fictional-fixture",providerAssetId:randomUUID(),sourcePageUrl:"https://example.test/fictional",storageKey:"fixture-only/no-media.png",contentHash:"b".repeat(64),bytes:100,width:1280,height:720,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",rightsStatus:"approved",verificationStatus:"pass",requestJson:JSON.stringify({subject:["kettle"],action:["boiling"],faceStatus:"none",safetyFlags:[]})}});
 const freshStill=await db.mediaAsset.create({data:{organizationId:owner.org,kind:"image",sourceKind:"stock",provider:"fictional-fixture",providerAssetId:randomUUID(),sourcePageUrl:"https://example.test/fictional-fresh",storageKey:"fixture-only/no-fresh-media.png",contentHash:"c".repeat(64),bytes:100,width:1280,height:720,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",rightsStatus:"approved",verificationStatus:"pass",requestJson:JSON.stringify({subject:["kettle"],action:["boiling"],faceStatus:"none",safetyFlags:[]})}});
 const rev=await owner.scoped(()=>compilePlan(id));assert.equal(rev.plan.narration.source,"sentence-timestamps");
 const ctx={params:Promise.resolve({id})},url="http://localhost/api/projects/"+id+"/story-assets";
 const req=(token:string,suffix="",data?:unknown)=>new NextRequest(url+suffix,{method:data?"POST":"GET",headers:{authorization:"Bearer "+token,...(data?{"content-type":"application/json"}:{})},...(data?{body:JSON.stringify(data)}:{})});
 const reload=async()=>{const r=await GET(req(owner.token),ctx);assert.equal(r.status,200);return r.json()};
 const [sceneA,sceneB]=rev.laneScenes;assert.ok(sceneA&&sceneB);
 const approve=async(sceneId:string)=>{const r=await POST(req(owner.token,"",{action:"approve",sceneId,assetId:still.id}),ctx);assert.equal(r.status,200,await r.text());};
 await approve(sceneA.id);
 const beforeRotation=await db.studioProject.findUniqueOrThrow({where:{id}}),eventCount=await db.studioEvent.count({where:{projectId:id}});
 const rotated=await reload(),first=rotated.scenes.find((r:{sceneId:string})=>r.sceneId===sceneA.id),second=rotated.scenes.find((r:{sceneId:string})=>r.sceneId===sceneB.id);
 const label="already chosen for another scene — may be an intentional repeat";
 assert.equal(first.selection.status,"approved");assert.equal(first.selection.assetId,still.id);
 const firstOwn=first.match.candidates.find((c:{asset:{id:string}})=>c.asset.id===still.id);assert.ok(firstOwn&&!firstOwn.reasons.includes(label));
 assert.equal(second.match.candidates[0].asset.id,freshStill.id);
 const repeat=second.match.candidates.find((c:{asset:{id:string}})=>c.asset.id===still.id);assert.ok(repeat?.reasons.includes(label));
 assert.deepEqual(await db.studioProject.findUniqueOrThrow({where:{id}}),beforeRotation);assert.equal(await db.studioEvent.count({where:{projectId:id}}),eventCount);
 // The creator may explicitly repeat a strong shot. Existing approval
 // and #210 sequence advice remain authoritative, not auto-selected.
 await approve(sceneB.id);
 const afterManual=await reload();assert.equal(afterManual.scenes.find((r:{sceneId:string})=>r.sceneId===sceneB.id).selection.assetId,still.id);
 const fresh=await reload(),query=(stamp=fresh.reviewFingerprint)=>"?"+new URLSearchParams({sequenceReview:"1",expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,expectedReviewFingerprint:stamp});
 const before=await db.studioProject.findUniqueOrThrow({where:{id}}),events=await db.studioEvent.count({where:{projectId:id}});
 const r=await GET(req(owner.token,query()),ctx);assert.equal(r.status,200);const review=(await r.json()).sequenceReview as StorySequenceReview;
 assert.equal(review.captionScenesChecked,2);assert.equal(review.selectedScenesChecked,2);
 assert(review.flags.some(f=>f.kind==="dense-caption"&&f.sceneNumber===1));assert(review.flags.some(f=>f.kind==="adjacent-source-reuse"&&f.sceneNumber===2));
 assert.deepEqual(await db.studioProject.findUniqueOrThrow({where:{id}}),before);assert.equal(await db.studioEvent.count({where:{projectId:id}}),events);
 assert.equal((await GET(req(foreign.token,query()),ctx)).status,404);assert.equal((await GET(req(viewer.token,query()),ctx)).status,403);
 assert.equal((await GET(req(owner.token,query("0".repeat(64))),ctx)).status,409);
 // A fake lock row only, never an admitted render or generic queue job.
 const fakeLock=await db.renderJob.create({data:{projectId:id,organizationId:owner.org,kind:"studio-render",state:"running",planFingerprint:rev.fingerprint}});
 try{
   const locked=await reload(),blocked=await GET(req(owner.token,query(locked.reviewFingerprint)),ctx);
   assert.equal(blocked.status,409);assert.match(await blocked.text(),/Finish the active render/);
 }finally{await db.renderJob.delete({where:{id:fakeLock.id}});}

 await db.mediaAsset.update({where:{id:still.id},data:{rightsStatus:"rejected"}});
 assert.equal((await GET(req(owner.token,query()),ctx)).status,409);
 const renewed=await reload(),clean=await GET(req(owner.token,query(renewed.reviewFingerprint)),ctx);assert.equal(clean.status,200);assert.equal((await clean.json()).sequenceReview.selectedScenesChecked,0);
 await db.audioReceiptRecord.deleteMany({where:{projectId:id,organizationId:owner.org}});
 const noReceipt=await reload(),unmeasured=await GET(req(owner.token,query(noReceipt.reviewFingerprint)),ctx);
 assert.equal(unmeasured.status,200);assert.equal((await unmeasured.json()).sequenceReview.captionScenesChecked,0);
 assert.equal(await db.job.count({where:{organizationId:owner.org}}),0);assert.equal(await db.renderJob.count({where:{projectId:id}}),0);
 assert.equal(await db.usageRecord.count({where:{organizationId:owner.org}}),0);assert.equal(await db.spendReservation.count({where:{organizationId:owner.org}}),0);
 console.log(JSON.stringify({scope:"actual authenticated route; fictional receipts and catalog metadata, no bytes",captionScenes:review.captionScenesChecked,selectedScenes:review.selectedScenesChecked,flags:review.flags,foreignViewerStaleRevokedActiveRefused:true,missingReceiptUnchecked:true,storyFreshRotationAdvisory:true,ownSceneNotMislabeled:true,manualRepeatPreserved:true,noMutationJobsUsageSpend:true}));
}finally{await db.studioProject.deleteMany({where:{organizationId:{in:organizations}}});await db.organization.deleteMany({where:{id:{in:organizations}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();rmSync(scratch,{recursive:true,force:true})}
