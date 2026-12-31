// LNT-A metadata-only. This fixture accepts only a fresh explicitly prepared disposable database.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {sha256Hex} from "../src/lib/ibismuh/canonical";
import {DIRECT_VOICES} from "../src/lib/ibismuh/providers/direct-voice-contract";
import {serializeLegacyNarrationTake,parseLegacyNarrationTake,expectedLegacyTakeStorageKey,bindLegacyNarrationSource,assertLegacyTakeMatchesSource,type LegacyNarrationTakeManifest} from "../src/lib/ibismuh/legacy-narration-take-contract";
const dbUrl=process.env.DATABASE_URL??"",dir=process.env.LNT_A_FIXTURE_DIR??"";
assert.match(dir,/^\/tmp\/lnt-a-[A-Za-z0-9]+$/);
const pg=dbUrl.startsWith("postgres://");
if(pg){
 const u=new URL(dbUrl);assert.equal(u.hostname,"127.0.0.1");assert.ok(Number(u.port)>=1024);assert.equal(u.username,"lnt_fixture");assert.match(u.password,/^[a-f0-9]{32}$/);assert.match(u.pathname,/^\/lnt_fixture_[a-f0-9]{12}$/);
 assert.equal((await readFile(join(dir,"fixture-db"),"utf8")).trim(),u.pathname.slice(1));assert.equal(u.search,"");assert.equal(u.hash,"");
}else assert.equal(dbUrl,"file:"+join(dir,"fixture.sqlite"));
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),raw=createPrisma();
const {db}=await import("../src/lib/ibismuh/tenant-db"),{withCtx}=await import("../src/lib/ibismuh/tenant"),{resolveLegacyNarrationTake}=await import("../src/lib/ibismuh/legacy-narration-take-resolver");
let calls=0;const origFetch=globalThis.fetch;globalThis.fetch=async()=>{calls++;throw Error("Network forbidden in LNT-A");};
try{
 assert.equal((await raw.apiToken.findUniqueOrThrow({where:{id:"auth_old_token"}})).organizationId,null,"Legacy token retains unknown organization");
 assert.equal((await raw.session.findUniqueOrThrow({where:{id:"auth_old_session"}})).membershipId,null,"Legacy session retains unknown membership identity");
 assert.equal((await raw.membership.findUniqueOrThrow({where:{id:"auth_old_member"}})).organizationId,"lnt_org_a");
 const old=await raw.video.findUniqueOrThrow({where:{id:"lnt_old_video"}});
 assert.equal(old.topic,"Old project");assert.equal(old.voice,"jam");assert.equal(old.audioDuration,42);assert.equal(old.hasVoiceover,true);assert.equal(old.hasVideo,true);assert.equal(old.currentLegacyNarrationTakeId,null);assert.equal(await raw.legacyNarrationTake.count(),0);
 const orgA=old.organizationId,orgB=(await raw.organization.create({data:{id:"lnt_org_b",name:"B",slug:"lnt_org_b"}})).id;
 const actor=await raw.user.create({data:{email:"lnt-fixture@example.test",name:"LNT synthetic",passwordHash:"fixture"}});
 const ctxA={organizationId:orgA,userId:actor.id,role:"editor"},ctxB={organizationId:orgB,userId:actor.id,role:"viewer"};
 const v=(await raw.video.create({data:{organizationId:orgA,topic:"Synthetic",niche:"education",format:"story",lane:"story"}})).id;
 const v2=(await raw.video.create({data:{organizationId:orgA,topic:"Different synthetic",niche:"education"}})).id;
 const foreign=(await raw.video.create({data:{organizationId:orgB,topic:"Foreign",niche:"education"}})).id;
 const voice=DIRECT_VOICES[0],sourceSha256=sha256Hex("fixture source"),takeId="lnt_take_one";
 function manifest(videoId=v,organizationId=orgA,take=takeId,parentTakeId:string|null=null,jobId="lnt_job_one"):LegacyNarrationTakeManifest{
  const make=(kind:"merged"|number,n:number)=>{const sha256=sha256Hex("synthetic PCM "+kind);return {sha256,storageKey:expectedLegacyTakeStorageKey(videoId,take,kind,sha256),samples:n,bytes:44+2*n};};
  return {version:1,videoId,organizationId,takeId:take,parentTakeId,jobId,createdBy:actor.id,sourceSha256,format:"story",lane:"story",voiceId:voice.voiceId,provider:"kokoro-local",model:voice.model,transport:"local-direct",speed:1,sampleRate:voice.sampleRate,channels:1,
   scenes:[{sceneRef:"scene-a",index:1,narrationSha256:sha256Hex("a"),startSample:0,pcm:make(1,24000),chunks:[{textSha256:sha256Hex("a"),startSample:0,endSample:24000}]},
    {sceneRef:"scene-b",index:3,narrationSha256:sha256Hex("b"),startSample:24000,pcm:make(3,48000),chunks:[{textSha256:sha256Hex("b1"),startSample:24000,endSample:48000},{textSha256:sha256Hex("b2"),startSample:48000,endSample:72000}]}],merged:make("merged",72000)};
 }
 const good=serializeLegacyNarrationTake(manifest());
 const oldHash=sha256Hex("fixture predecessor revisions");
 const src={version:1,videoId:v,organizationId:orgA,videoRevisionSha256:oldHash,parentTakeId:null,parentManifestSha256:null,format:"story",lane:"story",voiceId:voice.voiceId,speed:1,textPolicy:"literal-local-text-v1",scriptSha256:oldHash,sceneArraySha256:oldHash,timelineSha256:null,shotPlanSha256:null,directorSha256:null,
  scenes:good.manifest.scenes.map(s=>({sceneRef:s.sceneRef,index:s.index,revision:1,narrationSha256:s.narrationSha256}))};
 const binding=bindLegacyNarrationSource(src);
 assert.ok(assertLegacyTakeMatchesSource({...good.manifest,sourceSha256:binding.sourceSha256},src));
 assert.throws(()=>assertLegacyTakeMatchesSource({...good.manifest,sourceSha256:binding.sourceSha256},{...src,timelineSha256:oldHash}),/source binding/);
 assert.throws(()=>bindLegacyNarrationSource({...src,parentTakeId:"unbound"}),/parent manifest/);
 assert.throws(()=>bindLegacyNarrationSource({...src,scenes:[src.scenes[0],src.scenes[0]]}),/Duplicate/);
 const {BASELINE_SENTINELS,decideBaselinePrefix}=await import("./migrate-stage2.mjs");
 const prior=(table:string,column:string)=>table==="GroqDirectorGrant"&&column==="nativeJobBindingSignature";
 const table=(name:string)=>name==="LegacyNarrationTake",column=(name:string,col:string)=>prior(name,col)||name==="Video"&&col==="currentLegacyNarrationTakeId",index=(name:string,ix:string)=>name==="Video"&&ix==="Video_current_legacy_take_key";
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,table,prior,index).at(-1),"20261229190000_sl02j5_groq_native_job_binding");
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,table,column,()=>false).at(-1),"20261229190000_sl02j5_groq_native_job_binding");
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,()=>false,column,index).at(-1),"20261229190000_sl02j5_groq_native_job_binding");
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,table,column,index).at(-1),"20261230100000_legacy_narration_take_a");
 assert.deepEqual(parseLegacyNarrationTake(good.manifestJson,good.manifestSha256),good.manifest);
 const changed=(mutate:(m:LegacyNarrationTakeManifest)=>void)=>{const m=structuredClone(good.manifest);mutate(m);assert.throws(()=>serializeLegacyNarrationTake(m));};
 changed(m=>{m.scenes[1].startSample++});changed(m=>{m.scenes[1].index=1});changed(m=>{m.scenes[1].sceneRef="scene-a"});changed(m=>{m.scenes[1].chunks[1].startSample++});changed(m=>{m.scenes[0].pcm.bytes++});changed(m=>{m.scenes[0].pcm.storageKey="../audio.wav"});changed(m=>{m.merged.samples--});changed(m=>{m.parentTakeId=m.takeId});changed(m=>{m.model="unexpected"});changed(m=>{m.format="script"});changed(m=>{m.sampleRate=22050});assert.throws(()=>serializeLegacyNarrationTake({...good.manifest,unexpected:"x"}));
 assert.throws(()=>parseLegacyNarrationTake(good.manifestJson+" ",good.manifestSha256),/digest/);
 const noncanonical=JSON.stringify(good.manifest,null,1);assert.throws(()=>parseLegacyNarrationTake(noncanonical,sha256Hex(noncanonical)),/canonical/);
 async function insert(value:LegacyNarrationTakeManifest){
  const s=serializeLegacyNarrationTake(value),m=s.manifest;
  return raw.legacyNarrationTake.create({data:{id:m.takeId,videoId:m.videoId,organizationId:m.organizationId,parentTakeId:m.parentTakeId,jobId:m.jobId,createdBy:m.createdBy,sourceSha256:m.sourceSha256,manifestSha256:s.manifestSha256,manifestJson:s.manifestJson}});
 }
 const a=await insert(good.manifest);
 // No runtime activation: only this fixture writes a pointer.
 assert.deepEqual(await withCtx(ctxA,()=>resolveLegacyNarrationTake(v)),{kind:"historical-fixed-keys"});
 await raw.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:a.id}});
 assert.equal((await withCtx(ctxA,()=>resolveLegacyNarrationTake(v,sourceSha256))).kind,"immutable-metadata");
 assert.deepEqual(await withCtx(ctxB,()=>resolveLegacyNarrationTake(v,sourceSha256)),{kind:"not-found"});
 await assert.rejects(withCtx(ctxA,()=>resolveLegacyNarrationTake(v)),/stale/);
 await assert.rejects(withCtx(ctxA,()=>resolveLegacyNarrationTake(v,sha256Hex("stale"))),/stale/);
 await assert.rejects(raw.video.update({where:{id:v2},data:{currentLegacyNarrationTakeId:a.id}}));
 await assert.rejects(raw.video.update({where:{id:foreign},data:{currentLegacyNarrationTakeId:a.id}}));
 await assert.rejects(insert(manifest(v2,orgA,"bad-parent",a.id,"lnt_job_two")));
 await assert.rejects(insert(manifest(foreign,orgA,"bad-owner",null,"lnt_job_three")));
 await assert.rejects(insert(manifest(v,orgA,"duplicate-job",a.id)));
 assert.equal(await withCtx(ctxB,async()=>await db.legacyNarrationTake.count()),0);
 await assert.rejects(async()=>await db.legacyNarrationTake.count(),/Tenant context required/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationTake.update({where:{id:a.id},data:{manifestJson:"{}"}})),/append-only/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationTake.delete({where:{id:a.id}})),/append-only/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationTake.create({data:{id:"new",videoId:v,organizationId:orgA,jobId:"new-job",createdBy:actor.id,sourceSha256,manifestSha256:good.manifestSha256,manifestJson:good.manifestJson}})),/no runtime writers/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:a.id}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:null}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:{set:null}}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.updateMany({where:{id:v},data:{currentLegacyNarrationTakeId:null}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.upsert({where:{id:v},create:{organizationId:orgA,topic:"No write",niche:"education"},update:{currentLegacyNarrationTakeId:null}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.create({data:{organizationId:orgA,topic:"No write",niche:"education",currentLegacyNarrationTakeId:null}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.createMany({data:[{organizationId:orgA,topic:"No write",niche:"education",currentLegacyNarrationTakeId:null}]})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:v},data:{currentLegacyNarrationTake:{disconnect:true}}})),/not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.organization.update({where:{id:orgA},data:{videos:{update:{where:{id:v},data:{currentLegacyNarrationTakeId:null}}}}})),/not active/);
 assert.equal((await raw.video.findUniqueOrThrow({where:{id:v}})).currentLegacyNarrationTakeId,a.id);
 assert.equal((await withCtx(ctxA,()=>resolveLegacyNarrationTake(v,sourceSha256))).kind,"immutable-metadata");
 const historical=await withCtx(ctxA,async()=>await db.video.create({data:{organizationId:orgA,topic:"Historical omitted pointer",niche:"education"}}));
 assert.equal(historical.currentLegacyNarrationTakeId,null);
 assert.deepEqual(await withCtx(ctxA,()=>resolveLegacyNarrationTake(historical.id)),{kind:"historical-fixed-keys"});
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:v},data:{legacyNarrationTakes:{update:{where:{id:a.id},data:{manifestJson:"{}"}}}}})),/not active/);
 const child=await insert(manifest(v,orgA,"lnt_take_two",a.id,"lnt_job_four"));await raw.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:child.id}});
 assert.equal((await raw.legacyNarrationTake.findUniqueOrThrow({where:{id:a.id}})).manifestJson,a.manifestJson);
 await raw.legacyNarrationTake.update({where:{id:child.id},data:{manifestSha256:sha256Hex("bad digest")}});
 await assert.rejects(withCtx(ctxA,()=>resolveLegacyNarrationTake(v,sourceSha256)),/digest/);
 // Existing row lifetime: clear active pointer before cascading owning video.
 await raw.video.update({where:{id:v},data:{currentLegacyNarrationTakeId:null}});
 await raw.video.delete({where:{id:v}});assert.equal(await raw.legacyNarrationTake.count({where:{videoId:v}}),0);
 // B3a is schema-only: seed a fictional pending record through the test's
 // explicit raw client. This is not a production admission or valid B2 record.
 assert.equal(await raw.legacyNarrationAdmission.count(),0);
 const claimVideo=await raw.video.create({data:{organizationId:orgA,topic:"Fictional claim",niche:"education"}});
 const claim={admissionId:"fixture-admission",namespaceId:"fixture-namespace",namespaceClaimId:"fixture-namespace-claim",holdId:"fixture-hold",jobId:"fixture-job",organizationId:orgA,videoId:claimVideo.id,takeId:"fictional-take",actorId:actor.id,manifestSha256:sha256Hex("fixture manifest"),admissionBinding:sha256Hex("fixture binding"),recordJson:"{}",recordFingerprint:sha256Hex("{}"),reservedBytes:240n};
 await raw.legacyNarrationAdmission.create({data:claim});
 const other={...claim,admissionId:"other-admission",namespaceId:"other-namespace",namespaceClaimId:"other-namespace-claim",holdId:"other-hold",jobId:"other-job",takeId:"other-take"};
 // Distinct anchors are independently unique (including the compound scope).
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,namespaceId:claim.namespaceId}}));
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,namespaceClaimId:claim.namespaceClaimId}}));
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,holdId:claim.holdId}}));
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,jobId:claim.jobId}}));
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,takeId:claim.takeId}}));
 await assert.rejects(raw.legacyNarrationAdmission.create({data:{...other,organizationId:orgB}}));
 await assert.rejects(async()=>await db.legacyNarrationAdmission.count(),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationAdmission.findMany()),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxB,async()=>await db.legacyNarrationAdmission.findMany()),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationAdmission.create({data:other})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationAdmission.update({where:{admissionId:claim.admissionId},data:{reservedBytes:1n}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.legacyNarrationAdmission.delete({where:{admissionId:claim.admissionId}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.findUnique({where:{id:claimVideo.id},include:{legacyNarrationAdmissions:true}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.findMany({where:{legacyNarrationAdmissions:{some:{admissionId:claim.admissionId}}}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.findUnique({where:{id:claimVideo.id},select:{_count:{select:{legacyNarrationAdmissions:true}}}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.organization.findUnique({where:{id:orgA},include:{videos:{include:{legacyNarrationAdmissions:true}}}})),/admission ledger is not active/);
 await assert.rejects(withCtx(ctxA,async()=>await db.video.update({where:{id:claimVideo.id},data:{legacyNarrationAdmissions:{delete:{admissionId:claim.admissionId}}}})),/admission ledger is not active/);
 // The implicit all-relation count is a second access path, even though
 // its selector never names the ledger. Check its actual raw expansion.
 assert.equal((await raw.video.findUniqueOrThrow({where:{id:claimVideo.id},include:{_count:true}}))._count.legacyNarrationAdmissions,1);
 const implicitCounts=[
  ()=>db.video.findUnique({where:{id:claimVideo.id},include:{_count:true}}),
  ()=>db.video.findUnique({where:{id:claimVideo.id},select:{_count:true}}),
  ()=>db.organization.findUnique({where:{id:orgA},include:{videos:{include:{_count:true}}}}),
  ()=>db.organization.findUnique({where:{id:orgA},select:{videos:{select:{_count:true}}}}),
  ()=>db.video.findUnique({where:{id:claimVideo.id},include:{organization:{select:{videos:{include:{_count:true}}}}}}),
 ];
 for(const call of implicitCounts){
  await assert.rejects(async()=>await call(),/admission ledger is not active/);
  await assert.rejects(withCtx(ctxA,async()=>await call()),/admission ledger is not active/);
  await assert.rejects(withCtx(ctxB,async()=>await call()),/admission ledger is not active/);
 }
 // Negative controls: an unrelated implicit count and explicitly selected
 // non-private relation count retain ordinary Prisma behavior.
 assert.equal((await db.organization.findUniqueOrThrow({where:{id:orgA},include:{_count:true}}))._count.videos,await raw.video.count({where:{organizationId:orgA}}));
 assert.equal((await withCtx(ctxA,()=>db.video.findUniqueOrThrow({where:{id:claimVideo.id},include:{_count:{select:{activities:true}}}})))._count.activities,0);
 assert.equal(await withCtx(ctxA,()=>db.video.count({where:{id:claimVideo.id}})),1);
 // The DB, not a caller's deletion order, preserves this fictional hold.
 await assert.rejects(raw.video.delete({where:{id:claimVideo.id}}));
 assert.equal((await raw.legacyNarrationAdmission.findUniqueOrThrow({where:{admissionId:claim.admissionId}})).reservedBytes,240n);
 assert.equal(await raw.legacyNarrationAdmission.count(),1);
 assert.equal((await raw.video.findUniqueOrThrow({where:{id:claimVideo.id}})).currentLegacyNarrationTakeId,null);
 const b3Table=(name:string)=>table(name)||name==="PersonalCreationDraft"||name==="LegacyNarrationAdmission";
 const b3Column=(name:string,col:string)=>column(name,col)||name==="LegacyNarrationAdmission"&&col==="reservedBytes";
 const b3Index=(name:string,ix:string)=>index(name,ix)||name==="LegacyNarrationAdmission"&&ix==="LegacyNarrationAdmission_scope_key";
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,b3Table,b3Column,b3Index).at(-1),"20261230120000_legacy_narration_admission_b3a");
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,b3Table,b3Column,index).at(-1),"20261230110000_personal_creation_drafts");
 assert.equal(decideBaselinePrefix(BASELINE_SENTINELS,b3Table,column,b3Index).at(-1),"20261230110000_personal_creation_drafts");
 assert.equal(calls,0);
 console.log(JSON.stringify({ok:true,driver:pg?"postgres":"sqlite",predecessorPreserved:true,tenantAndVideoFK:true,appendOnlyGuard:true,explicitPointerClearRefused:true,nestedPointerWriteRefused:true,manifestRefusals:true,staleNoFallback:true,b3aSchemaOnly:true,b3aUniqueAnchors:true,b3aScopedGenericDenial:true,b3aImplicitCountDenial:true,b3aDeleteRetained:true,b3aSentinel:true,activation:false,networkAttempts:0}));
}finally{globalThis.fetch=origFetch;await raw.$disconnect();}
