// Actual common/native private draft routes against disposable fixture DB.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {CREATION_LANES,blankCommonCreation,blankStudioBrief} from "../src/lib/ibismuh/common-creation-draft-contract";
const marker="common-creation-draft-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const common=await import("../src/app/api/videos/creation-draft/route"),studio=await import("../src/app/api/projects/creation-draft/route"),slides=await import("../src/app/api/videos/authored-slides/creation-draft/route");
const orgs:string[]=[],users:string[]=[];
async function actor(suffix:string,role:string,existingOrg?:string){const organizationId=existingOrg??(await db.organization.create({data:{name:marker+suffix,slug:marker+suffix}})).id;if(!existingOrg)orgs.push(organizationId);const user=await db.user.create({data:{email:marker+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(user.id);await db.membership.create({data:{organizationId,userId:user.id,role}});const session=await db.session.create({data:{userId:user.id,organizationId,expiresAt:new Date(Date.now()+3600000)}});return{organizationId,userId:user.id,cookie:await createSignedToken("session",3600,secret,{uid:user.id,jti:session.id})};}
const url=(kind:string)=>"http://localhost/api/"+kind+"/creation-draft";
function req(kind:string,cookie:string,method="GET",body?:unknown){return new NextRequest(url(kind),{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});}
async function good(r:Response){assert.equal(r.status,200,await r.clone().text());return r.json();}
try{
 const a=await actor("a","owner"),peer=await actor("peer","editor",a.organizationId),b=await actor("b","owner"),viewer=await actor("viewer","viewer",a.organizationId);
 const x=await good(await common.GET(req("videos",a.cookie))),y=await good(await studio.GET(req("projects",a.cookie)));assert.notEqual(x.scopeToken,y.scopeToken);assert.equal(x.draft,null);assert.equal(y.draft,null);
 assert.equal((await common.GET(req("videos",viewer.cookie))).status,403);assert.equal((await studio.GET(req("projects",viewer.cookie))).status,403);
 assert.equal((await common.PUT(req("videos",a.cookie,"PUT",{action:"save",expectedRevision:null,scopeToken:y.scopeToken,draft:blankCommonCreation()}))).status,409);
 let commonRevision:string|null=null,studioRevision:string|null=null;
 for(const lane of CREATION_LANES){const cx={...blankCommonCreation(),pickedType:lane,topic:`Fictional common ${lane}`,customScript:"Private unfinished source",step:1},sy={...blankStudioBrief(),lane,title:`Fictional native ${lane}`,titleTouched:true,topic:`Fictional native ${lane}`,script:"Private unfinished source"};
  const saved=await good(await common.PUT(req("videos",a.cookie,"PUT",{action:"save",expectedRevision:commonRevision,scopeToken:x.scopeToken,draft:cx})));commonRevision=saved.revision;assert.deepEqual((await good(await common.GET(req("videos",a.cookie)))).draft,cx);
  const native=await good(await studio.PUT(req("projects",a.cookie,"PUT",{action:"save",expectedRevision:studioRevision,scopeToken:y.scopeToken,draft:sy})));studioRevision=native.revision;assert.deepEqual((await good(await studio.GET(req("projects",a.cookie)))).draft,sy);
 }
 for(const actor of [peer,b]){assert.equal((await good(await common.GET(req("videos",actor.cookie)))).draft,null);assert.equal((await good(await studio.GET(req("projects",actor.cookie)))).draft,null);}
 assert.equal((await good(await slides.GET(req("videos/authored-slides",a.cookie)))).draft,null);
 const envelope={action:"save",expectedRevision:commonRevision,scopeToken:x.scopeToken,draft:{...blankCommonCreation(),channelId:"foreign-or-missing",characterId:"foreign-or-missing",music:{...blankCommonCreation().music,trackId:"foreign-or-missing",enabled:true}}};const sanitized=await good(await common.PUT(req("videos",a.cookie,"PUT",envelope)));assert.equal(sanitized.draft.channelId,"none");assert.equal(sanitized.draft.characterId,"none");assert.equal(sanitized.draft.music.trackId,null);assert.equal(sanitized.draft.music.enabled,false);assert.ok(sanitized.warning);
 const race=await Promise.all([common.PUT(req("videos",a.cookie,"PUT",{...envelope,expectedRevision:sanitized.revision,draft:blankCommonCreation()})),common.PUT(req("videos",a.cookie,"PUT",{...envelope,expectedRevision:sanitized.revision,draft:blankCommonCreation()}))]);assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
 const old=await good(await studio.GET(req("projects",a.cookie)));const discard=await good(await studio.PUT(req("projects",a.cookie,"PUT",{action:"discard",expectedRevision:old.revision,scopeToken:y.scopeToken,draft:null})));assert.equal(discard.draft,null);assert.equal((await studio.PUT(req("projects",a.cookie,"PUT",{action:"save",expectedRevision:old.revision,scopeToken:y.scopeToken,draft:blankStudioBrief()}))).status,409);assert.ok((await good(await common.GET(req("videos",a.cookie)))).draft);
 const where={organizationId:{in:orgs}};assert.equal(await db.video.count({where}),0);assert.equal(await db.studioProject.count({where}),0);assert.equal(await db.job.count({where}),0);assert.equal(await db.usageRecord.count({where}),0);assert.equal(await db.spendReservation.count({where}),0);
 console.log("COMMON-DRAFT actual 16 lane/surface route roundtrips, isolated kind/actor/tenant, forbidden Viewer/scope, stale reference refusal, concurrent CAS and tombstone PASS; zero production side effects");
}finally{await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
