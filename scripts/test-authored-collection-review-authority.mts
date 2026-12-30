// Prepared actual authenticated SQLite fixture. Must run only in a fresh
// explicitly prepared isolated DB. No public test route, storage bytes,
// provider calls or media. Unregistered until real authority integration.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {blankPersonalCreation} from "../src/lib/ibismuh/personal-creation-draft-contract";
const dir=process.env.COLLECTION_REVIEW_FIXTURE_DIR??"";
assert.match(dir,/^\/tmp\/collection-review-[A-Za-z0-9]+$/);
assert.equal(process.env.DATABASE_URL,"file:"+dir+"/fixture.sqlite");
process.env.IBISMUH_STUDIO_AUTH_SECRET=randomBytes(32).toString("hex");
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),raw=createPrisma();
const {createSessionRecord,createSessionToken,assertCtx}=await import("../src/lib/ibismuh/tenant");
const {SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {authenticateDraftScope}=await import("../src/lib/ibismuh/personal-creation-draft-http");
const {PERSONAL_CREATION_KIND}=await import("../src/lib/ibismuh/personal-creation-draft-kinds");
const {savePersonalCreation}=await import("../src/lib/ibismuh/personal-creation-draft");
const {directAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-direction");
const {authorSlides}=await import("../src/lib/ibismuh/authored-slides-source");
const {issueCollectionReview,verifyCollectionReviewCandidate,verifyCollectionReturnAuthority}=await import("../src/lib/ibismuh/authored-slide-collection-review-authority");
assert.equal(await raw.user.count(),0);assert.equal(await raw.video.count(),0);assert.equal(await raw.job.count(),0);
assert.equal(await raw.mediaAsset.count(),0);
const org=(await raw.organization.create({data:{name:"Fictional",slug:"collection-review-fixture"}})).id;
const foreignOrg=(await raw.organization.create({data:{name:"Fictional foreign",slug:"collection-review-foreign"}})).id;
async function actor(name:string,organizationId:string,role:string){
 const user=await raw.user.create({data:{email:name+"@collection.fixture.test",name:"Fictional",passwordHash:"fixture",emailVerifiedAt:new Date()}});
 await raw.membership.create({data:{organizationId,userId:user.id,role}});
 const session=await createSessionRecord({userId:user.id,organizationId}),token=await createSessionToken(user.id,session.id);assert.ok(token);return {user,token};
}
const owner=await actor("owner",org,"owner"),viewer=await actor("viewer",org,"viewer"),foreign=await actor("foreign",foreignOrg,"owner");
const anotherSession=await createSessionRecord({userId:owner.user.id,organizationId:org}),anotherToken=await createSessionToken(owner.user.id,anotherSession.id);assert.ok(anotherToken);
const req=(token:string)=>new NextRequest("http://localhost/api/fixture-collection-review",{method:"POST",headers:{cookie:SESSION_COOKIE+"="+token}});
const ownerReq=req(owner.token),scope=await authenticateDraftScope(ownerReq,PERSONAL_CREATION_KIND);
const oldFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error("Network forbidden in collection authority fixture");};
try{
 // Admitted fictional candidate metadata only; revocation will invalidate
 // the current signed catalog. Do not read or create actual asset bytes.
 const asset=await raw.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fixture",storageKey:"fictional-only.png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional fixture",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["collection","materials","objects","sorting"],faceStatus:"none",safetyFlags:[]})}});
 const input={topic:"Sorting classroom materials",audience:"Primary school pupils",purpose:"Explain sorting by observable property",aspect:"9:16" as const,contentPolicy:"standard" as const,script:"A teacher places four classroom objects on a table for a sorting activity. The collection contains a paper card, a wooden block, a metal spoon and a plastic lid. The first task asks children to group the objects according to the material they can observe. The teacher explains that a different question may lead to a different arrangement. A second task asks which objects are flat enough to stack together. The supplied classroom scene does not assign a hidden material or invent a measurement. Children describe the property that justifies each group before moving the object. Finish with the idea that sorting depends on the rule and that the rule should be stated clearly."};
 const signed=await scope.run(()=>directAuthoredSlides({action:"direct",...input}));
 const target=signed.rows.find(r=>r.narration==="The collection contains a paper card, a wooden block, a metal spoon and a plastic lid.");assert.ok(target);
 const form=blankPersonalCreation();form.form.topic=input.topic;form.form.aspect=input.aspect;form.form.voice="piper:en_US-joe-medium";
 form.director.audience=input.audience;form.director.purposePreset="Other";form.director.customPurpose=input.purpose;form.director.script=input.script;form.director.policy="standard";form.director.ruleDraft=signed;
 form.form.rows=signed.rows.map((r,i)=>({...form.form.rows[0],key:i+1,layout:r.layout,headline:r.headline,narration:r.narration,durationMs:r.durationMs,steps:r.steps??["",""]}));
 const saved=await scope.run(()=>savePersonalCreation(null,form));assert.ok(saved.revision);assert.equal(saved.warning,null);
 const parent=authorSlides({topic:input.topic,voice:form.form.voice,rows:signed.rows.map(r=>({headline:r.headline,layout:r.layout,durationMs:r.durationMs,narration:r.narration,...(r.steps?{steps:r.steps}:{})}))}).deck;
 assert.equal(parent.version,4);
 // Fictional explicit persisted standard policy. Current normal V4 creation
 // uses null; that real missing authority is separately refused below.
 const video=await raw.video.create({data:{organizationId:org,topic:input.topic,title:input.topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",aspectRatio:"9:16",frameRate:30,musicEnabled:false,burnCaptions:false,hasVoiceover:false,contentPolicy:"standard",authoredSlideDeckJson:JSON.stringify(parent)}});
 const request={videoId:video.id,sceneRef:target.sceneRef,expectedParentFingerprint:parent.fingerprint,expectedDraftRevision:saved.revision,expectedDirectionFingerprint:signed.draftFingerprint,scopeToken:scope.scopeToken};
 const before=await raw.video.findUniqueOrThrow({where:{id:video.id}});
 const reviewed=await issueCollectionReview(ownerReq,request);assert.equal(reviewed.reviewOnly,true);assert.equal(reviewed.renderApproved,false);
 const candidate=await verifyCollectionReviewCandidate(ownerReq,request,reviewed.receipt);assert.equal(candidate.renderApproved,false);assert.equal(JSON.parse(candidate.rawCandidate).version,7);
 // Deterministic held-return boundary exercise: use actual scope capture
 // and the same final gate invoked by both public-prototype return paths.
 // No test callback in the authority; do not claim a full in-flight race
 // until actual authenticated fixture executes.
 const captured=await scope.run(async()=>{const c=assertCtx("fictional held return");return {org:c.organizationId,user:c.userId,role:c.role,scopeToken:scope.scopeToken};});
 await verifyCollectionReturnAuthority(ownerReq,captured);
 await raw.membership.update({where:{userId_organizationId:{userId:owner.user.id,organizationId:org}},data:{role:"editor"}});
 await assert.rejects(verifyCollectionReturnAuthority(ownerReq,captured),/role changed/);
 // A still-authorized editor cannot reuse the original owner-bound receipt.
 await assert.rejects(verifyCollectionReviewCandidate(ownerReq,request,reviewed.receipt));
 await raw.membership.update({where:{userId_organizationId:{userId:owner.user.id,organizationId:org}},data:{role:"viewer"}});
 await assert.rejects(verifyCollectionReturnAuthority(ownerReq,captured));
 await raw.membership.update({where:{userId_organizationId:{userId:owner.user.id,organizationId:org}},data:{role:"owner"}});
 // A separate actual session is captured before its revocation. Same user
 // and same org are insufficient once the live session row is revoked.
 const heldSession=await createSessionRecord({userId:owner.user.id,organizationId:org}),heldToken=await createSessionToken(owner.user.id,heldSession.id);assert.ok(heldToken);
 const heldReq=req(heldToken),heldScope=await authenticateDraftScope(heldReq,PERSONAL_CREATION_KIND);
 const held=await heldScope.run(async()=>{const c=assertCtx("fictional held session");return {org:c.organizationId,user:c.userId,role:c.role,scopeToken:heldScope.scopeToken};});
 await verifyCollectionReturnAuthority(heldReq,held);
 await raw.session.update({where:{id:heldSession.id},data:{revokedAt:new Date()}});
 await assert.rejects(verifyCollectionReturnAuthority(heldReq,held));
 await assert.rejects(verifyCollectionReturnAuthority(req(anotherToken),held));
 assert.deepEqual(await raw.video.findUniqueOrThrow({where:{id:video.id}}),before);assert.equal(await raw.video.count(),1);
 for(const other of [req(viewer.token),req(foreign.token),req(anotherToken)])await assert.rejects(issueCollectionReview(other,request));
 for(const patch of [{expectedParentFingerprint:"b".repeat(64)},{expectedDirectionFingerprint:"b".repeat(64)},{expectedDraftRevision:"00000000-0000-0000-0000-000000000000"},{sceneRef:"s1"},{videoId:"missing"}])await assert.rejects(issueCollectionReview(ownerReq,{...request,...patch}));
 await assert.rejects(issueCollectionReview(ownerReq,{...request,manualEdited:false})); // no caller authority flags
 await assert.rejects(verifyCollectionReviewCandidate(ownerReq,request,{...reviewed.receipt,authorityFingerprint:"b".repeat(64)}));
 await assert.rejects(verifyCollectionReviewCandidate(ownerReq,request,{...reviewed.receipt,issuedAtMs:Date.now()-120000,expiresAtMs:Date.now()-60000}));
 await raw.video.update({where:{id:video.id},data:{contentPolicy:null}});await assert.rejects(issueCollectionReview(ownerReq,request));
 await raw.video.update({where:{id:video.id},data:{contentPolicy:"sensitive"}});await assert.rejects(issueCollectionReview(ownerReq,request));
 await raw.video.update({where:{id:video.id},data:{contentPolicy:"standard"}});
 const locked=structuredClone(form);locked.director.lockedScenes=[target.sceneRef];
 const lockedSaved=await scope.run(()=>savePersonalCreation(saved.revision,locked));
 await assert.rejects(issueCollectionReview(ownerReq,{...request,expectedDraftRevision:lockedSaved.revision}));
 const unlocked=await scope.run(()=>savePersonalCreation(lockedSaved.revision,form));
 const fresh={...request,expectedDraftRevision:unlocked.revision};
 await assert.rejects(verifyCollectionReviewCandidate(ownerReq,fresh,reviewed.receipt)); // old revision token invalid even same source
 const current=await issueCollectionReview(ownerReq,fresh);
 await raw.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});
 await assert.rejects(issueCollectionReview(ownerReq,fresh));await assert.rejects(verifyCollectionReviewCandidate(ownerReq,fresh,current.receipt));
 assert.equal(await raw.video.count(),1);assert.equal(await raw.job.count(),0);assert.equal(await raw.usageRecord.count(),0);assert.equal(await raw.spendReservation.count(),0);assert.equal(network,0);
 // Isolated, explicit fixture-only successor establishes a historical parent.
 await raw.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"approved"}});
 await raw.video.update({where:{id:video.id},data:{authoredSlideRootId:video.id,authoredSlideParentId:null,authoredSlideRevision:1,authoredSlideCurrentRootId:null}});
 await raw.video.create({data:{organizationId:org,topic:input.topic+" revised",title:input.topic+" revised",niche:"Education",format:"story",lane:"slides",renderMode:"slides",aspectRatio:"9:16",frameRate:30,musicEnabled:false,burnCaptions:false,hasVoiceover:false,contentPolicy:"standard",authoredSlideDeckJson:JSON.stringify(parent),authoredSlideRootId:video.id,authoredSlideParentId:video.id,authoredSlideRevision:2,authoredSlideCurrentRootId:video.id}});
 await assert.rejects(issueCollectionReview(ownerReq,fresh));
 // Long exact label qualifier fits the source but cannot fit legacy footer.
 const longer="The diagram labels a card, a block and a lid using arrows that point to each component of the fictional diagram.";
 const longInput={...input,script:input.script.replace(target.narration,longer)};
 const longSigned=await scope.run(()=>directAuthoredSlides({action:"direct",...longInput}));
 const longTarget=longSigned.rows.find(r=>r.narration===longer);assert.ok(longTarget,"Fixture must preserve the exact literal sentence; do not loosen this condition");
 const longForm=structuredClone(form);longForm.director.script=longInput.script;longForm.director.ruleDraft=longSigned;
 longForm.form.rows=longSigned.rows.map((r,i)=>({...longForm.form.rows[0],key:i+1,layout:r.layout,headline:r.headline,narration:r.narration,durationMs:r.durationMs,steps:r.steps??["",""]}));
 const longSaved=await scope.run(()=>savePersonalCreation(unlocked.revision,longForm));assert.equal(longSaved.warning,null);
 const longParent=authorSlides({topic:input.topic,voice:form.form.voice,rows:longSigned.rows.map(r=>({headline:r.headline,layout:r.layout,durationMs:r.durationMs,narration:r.narration,...(r.steps?{steps:r.steps}:{})}))}).deck;
 const longVideo=await raw.video.create({data:{organizationId:org,topic:input.topic,title:input.topic,niche:"Education",format:"story",lane:"slides",renderMode:"slides",aspectRatio:"9:16",frameRate:30,musicEnabled:false,burnCaptions:false,hasVoiceover:false,contentPolicy:"standard",authoredSlideDeckJson:JSON.stringify(longParent)}});
 const longReq={...fresh,videoId:longVideo.id,sceneRef:longTarget.sceneRef,expectedParentFingerprint:longParent.fingerprint,expectedDraftRevision:longSaved.revision,expectedDirectionFingerprint:longSigned.draftFingerprint};
 await assert.rejects(issueCollectionReview(ownerReq,longReq),/Literal card content/);
 // No actual asset, provider, job or video mutation by either refusal.
 assert.equal(await raw.job.count(),0);assert.equal(await raw.usageRecord.count(),0);assert.equal(await raw.spendReservation.count(),0);assert.equal(network,0);
 const ownerSession=await raw.session.findFirstOrThrow({where:{userId:owner.user.id,NOT:[{id:anotherSession.id},{id:heldSession.id}]}});
 await raw.session.update({where:{id:ownerSession.id},data:{revokedAt:new Date()}});
 await assert.rejects(issueCollectionReview(ownerReq,longReq));
 console.log(JSON.stringify({authenticatedFixture:true,readOnly:true,reviewOnly:true,renderApproved:false,actualDispatch:false,providerCalls:network}));
}finally{globalThis.fetch=oldFetch;await raw.$disconnect();}
