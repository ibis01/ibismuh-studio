// Real disposable DB and actual authenticated request handlers. No provider calls.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {blankPersonalCreation} from "../src/lib/ibismuh/personal-creation-draft-contract";
const mark="personal-draft-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {GET,PUT}=await import("../src/app/api/videos/authored-slides/creation-draft/route");
const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");
const {GET:exportAccount}=await import("../src/app/api/account/export/route");
const orgs:string[]=[],users:string[]=[];
async function org(suffix:string){const x=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});orgs.push(x.id);return x.id;}
async function session(userId:string,organizationId:string){const s=await db.session.create({data:{userId,organizationId,expiresAt:new Date(Date.now()+3600000)}});return await createSignedToken("session",3600,secret,{uid:userId,jti:s.id});}
async function actor(role:string,suffix:string,organizationId:string){const u=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional actor",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(u.id);await db.membership.create({data:{userId:u.id,organizationId,role}});return {id:u.id,organizationId,cookie:await session(u.id,organizationId)};}
function req(cookie:string,method="GET",body?:unknown,path="/api/videos/authored-slides/creation-draft"){return new NextRequest("http://localhost"+path,{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const data=async(res:Response,status=200)=>{assert.equal(res.status,status,await res.clone().text());return res.json();};
const script=["A fictional bridge example opens this source passage with steel supports and a carefully marked walking path.","The creator describes an imaginary river crossing with a wide walkway, a painted railing and measured dimensions.","This supplied story discusses a model workshop where wooden supports are laid out before assembly.","The fictional workshop uses paper diagrams to compare the supports, and no real measurements are claimed.","The creator describes a painted steel sample with a small square marker near the left edge.","Another imaginary picture shows the scale model resting beside a ruler without reporting its actual dimensions.","The supplied example describes a viewer checking the diagram from top to bottom at a workbench.","Finally, the creator closes this fictional lesson by reminding viewers to inspect the source and review the bridge example."].join(" ");
try{
 const aOrg=await org("a"),bOrg=await org("b"),cOrg=await org("c"),a=await actor("owner","a",aOrg),peer=await actor("editor","peer",aOrg),b=await actor("owner","b",bOrg);
 await db.membership.create({data:{userId:a.id,organizationId:bOrg,role:"editor"}});await db.membership.create({data:{userId:a.id,organizationId:cOrg,role:"viewer"}});
 const second=await session(a.id,aOrg),other=await session(a.id,bOrg),viewer=await session(a.id,cOrg);
 assert.equal((await GET(req(viewer))).status,403);assert.equal((await GET(new NextRequest("http://localhost/api/videos/authored-slides/creation-draft"))).status,401);
 const base=await data(await GET(req(a.cookie)));assert.equal(base.revision,null);assert.equal(base.draft,null);
 const input=blankPersonalCreation();input.form.expanded=true;input.form.topic="Fictional bridge";input.form.rows[0].headline="Unsaved manual headline";input.director.open=true;input.director.audience="New students";input.director.script=script;
 const envelope=(revision:string|null,draft:unknown=input,scopeToken=base.scopeToken,action="save")=>({action,expectedRevision:revision,scopeToken,draft});
 assert.equal((await PUT(req(second,"PUT",envelope(null)))).status,409);assert.equal((await PUT(req(peer.cookie,"PUT",envelope(null)))).status,409);assert.equal((await PUT(req(other,"PUT",envelope(null)))).status,409);assert.equal((await PUT(req(a.cookie,"PUT",envelope(null,{...input,providerResponse:{}})))).status,400);
 assert.equal((await PUT(req(a.cookie,"PUT",envelope(null,{...input,huge:"x".repeat(200000)})))).status,413);
 const fixture=await db.mediaAsset.create({data:{organizationId:aOrg,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fixture",storageKey:"fictional/private.png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional fixture",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["bridge","steel","supports"],faceStatus:"none",safetyFlags:[]})}});
 let proposal=(await data(await direct(req(a.cookie,"POST",{action:"direct",topic:input.form.topic,aspect:input.form.aspect,script,audience:input.director.audience,purpose:input.director.purposePreset,contentPolicy:"standard"},"/api/videos/authored-slides/direction")))).draft;
 assert.ok(proposal.rows.some((r:{candidates:unknown[]})=>r.candidates.length>0));
 proposal=(await data(await direct(req(a.cookie,"POST",{action:"regenerate",draft:proposal,expectedFingerprint:proposal.draftFingerprint,sceneRef:proposal.rows[1].sceneRef},"/api/videos/authored-slides/direction")))).draft;
 input.director.ruleDraft=proposal;input.director.lockedScenes=[proposal.rows[0].sceneRef];input.form.rows[0].pendingImage={assetId:fixture.id,contentHash:fixture.contentHash??""};
 const race=await Promise.all([PUT(req(a.cookie,"PUT",envelope(null))),PUT(req(a.cookie,"PUT",envelope(null)))]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const first=await data(await GET(req(a.cookie)));assert.equal(first.draft.director.ruleDraft.draftFingerprint,proposal.draftFingerprint);assert.deepEqual(first.draft.director.lockedScenes,input.director.lockedScenes);
 const stored=await db.personalCreationDraft.findFirst({where:{organizationId:aOrg,userId:a.id}});assert.ok(stored?.payloadJson);for(const forbidden of ["previewUrl","ruleDraft","candidates","storageKey","sourcePageUrl"])assert.ok(!stored.payloadJson.includes(forbidden));
 for(const x of [peer.cookie,b.cookie,other])assert.equal((await data(await GET(req(x)))).draft,null);
 const exportBody=await data(await exportAccount(req(a.cookie,"GET",undefined,"/api/account/export")));assert.equal(exportBody.data.personalCreationDrafts.length,1);
 await db.mediaAsset.update({where:{id:fixture.id},data:{rightsStatus:"rejected"}});const stale=await data(await GET(req(a.cookie)));assert.equal(stale.draft.director.ruleDraft,null);assert.equal(stale.draft.director.script,script);assert.equal(stale.draft.form.rows[0].headline,input.form.rows[0].headline);assert.equal(stale.draft.form.rows[0].pendingImage,null);assert.ok(stale.warning);
 const updates=await Promise.all([PUT(req(a.cookie,"PUT",envelope(first.revision,stale.draft))),PUT(req(a.cookie,"PUT",envelope(first.revision,stale.draft)))]);assert.deepEqual(updates.map(r=>r.status).sort(),[200,409]);
 const current=await data(await GET(req(a.cookie))),discard=await data(await PUT(req(a.cookie,"PUT",envelope(current.revision,null,base.scopeToken,"discard"))));assert.equal(discard.draft,null);assert.notEqual(discard.revision,current.revision);assert.equal((await PUT(req(a.cookie,"PUT",envelope(current.revision)))).status,409);assert.equal((await PUT(req(a.cookie,"PUT",envelope(null)))).status,409);
 await db.membership.deleteMany({where:{organizationId:aOrg,userId:a.id}});assert.equal(await db.personalCreationDraft.count({where:{organizationId:aOrg,userId:a.id}}),0);
 const where={organizationId:{in:orgs}};assert.equal(await db.video.count({where}),0);assert.equal(await db.job.count({where}),0);assert.equal(await db.usageRecord.count({where}),0);assert.equal(await db.spendReservation.count({where}),0);
 console.log("PERSONAL-DRAFT real session routes, actor/org/session isolation, CAS races, compact source revalidation, stale recovery, owner export, tombstone and cascade PASS");
}finally{await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
