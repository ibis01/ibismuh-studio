// Actual authenticated local SQLite API. Hermetic source transport; no paid
// provider, external requests, render, fixture mutation beyond actor rows.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import {completedEvidenceSpans,claimSceneMap} from "../src/lib/ibismuh/topic-evidence-contract";
const mark="evidence-"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {POST}=await import("../src/app/api/research/evidence/route");
const {GET,PUT}=await import("../src/app/api/videos/authored-slides/creation-draft/route");
const {blankPersonalCreation}=await import("../src/lib/ibismuh/personal-creation-draft-contract");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const orgs:string[]=[],users:string[]=[];
async function actor(suffix:string,role="owner",orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional actor",passwordHash:"fixture",emailVerifiedAt:new Date()}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const sess=await db.session.create({data:{userId:user.id,organizationId:org.id,expiresAt:new Date(Date.now()+3600000)}});
 return {org:org.id,cookie:await createSignedToken("session",3600,secret,{uid:user.id,jti:sess.id})};
}
const owner=await actor("one"),foreign=await actor("two"),peer=await actor("peer","editor",owner.org),viewer=await actor("view","viewer",owner.org);
const req=(body:unknown,cookie=owner.cookie,path="/api/research/evidence",method="POST")=>new NextRequest("http://localhost"+path,{method,headers:{cookie:SESSION_COOKIE+"="+cookie,"content-type":"application/json"},...(method==="GET"?{}:{body:JSON.stringify(body)})});
const data=async(r:Response,status=200)=>{assert.equal(r.status,status,await r.clone().text());return r.json();};
const fixtures=[
 {topic:"Fictional solar eclipse",excerpt:"In this fictional teaching example the smaller moon crosses the line between the luminous star and the planet. A shadow falls across the surface of the planet during this rare alignment. Observers in different locations may see different amounts of the bright disk covered.",claims:["For this imaginary lesson, picture a bright star lighting a distant world while a small moon follows its orbit.","When the moon lines up directly between the star and world, it can interrupt some of the light arriving there.","The interruption creates a dark patch on the world, so a viewer in that patch experiences a change overhead.","People standing in separate places can see different parts of the star disappearing, depending on where the shadow reaches.","This example uses an imagined alignment to illustrate how the relative positions of three bodies affect what observers see."]},
 {topic:"Fictional bridge",excerpt:"A model bridge in a fictional workshop rests on vertical supports, which transfer the weight of the deck to the floor. A wide deck allows two miniature carts to pass. A drawing of the crossing shows the supports and railing.",claims:["Imagine a little bridge model built at a demonstration bench, with the crossing surface raised above the ground below.","Upright pieces beneath the crossing carry its load down to the workshop floor rather than leaving the deck unsupported.","The model has enough width on its upper deck for two tiny carts to move past one another.","A sketch of the crossing can help the audience recognize each support and the barrier along the side.","Looking at the drawing and model together helps students identify the parts that keep this imaginary crossing stable."]},
 {topic:"Fictional plant growth",excerpt:"In an imaginary biology demonstration, a seed absorbs water before its root emerges. The young plant develops a stem and leaves as growth continues. Different light conditions can be compared by observing two seed trays.",claims:["The fictional plant lesson begins with a seed exposed to moisture so that water can enter the seed.","A root is among the first structures to appear as the imagined seed starts developing into a young plant.","Later, students can look for the stem and leaves as the emerging plant develops beyond its earliest stage.","Two separate trays provide an example of how students might compare young plants growing under different amounts of light.","This imaginary experiment encourages students to observe the changes in the plant over time rather than guess from one picture."]}
];
let transport=0,network=0,mode="ok";const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{network++;throw Error("No global network permitted");};
__installTestTransport(async(url,init)=>{
 transport++;const u=new URL(String(url));assert.equal(u.origin,"https://en.wikipedia.org");assert.equal(u.pathname,"/w/api.php");assert.equal(u.searchParams.get("gsrlimit"),"2");assert.equal(u.searchParams.get("exchars"),"1200");assert.equal(init?.redirect,"manual");assert.equal(new Headers(init?.headers as HeadersInit).has("Authorization"),false);
 if(mode==="unavailable")return new Response(null,{status:503});if(mode==="redirect")return new Response(null,{status:302,headers:{Location:"https://example.test/unsafe"}});
 const f=fixtures.find(x=>x.topic===u.searchParams.get("gsrsearch"));assert.ok(f);
 return Response.json({query:{pages:[{ns:0,pageid:12,title:f.topic,revisions:[{revid:65,timestamp:"2026-12-01T00:00:00Z"}],extract:f.excerpt}]}});
});
try{
 const initial=transport;await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:false})),422);await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},viewer.cookie)),403);assert.equal(transport,initial);
 for(const [i,f] of fixtures.entries()){
  const {snapshot}=await data(await POST(req({action:"retrieve",topic:f.topic,approved:true})));
  assert.equal(snapshot.kind,"retrieved-encyclopedia-excerpt");assert.equal(snapshot.sources[0].permalink,"https://en.wikipedia.org/w/index.php?oldid=65");
  const source=snapshot.sources[0],spans=completedEvidenceSpans(source.excerpt);
  const claims=f.claims.map((text,j)=>({sourceId:source.id,start:spans[j%spans.length].start,end:spans[j%spans.length].end,text}));
  const input={action:"review",topic:f.topic,snapshot,claims,reviewed:true};
  if(i===0){
   await data(await POST(req({...input,reviewed:false})),422);
   await data(await POST(req({...input,modelProposal:"Earth is between the Sun and Moon"})),400);
   await data(await POST(req({...input,topic:"Wrong topic"})),409);
   await data(await POST(req({...input,snapshot:{...snapshot,sources:[{...source,excerpt:"Invented facts with a false eclipse mechanism."}]}})),409);
   await data(await POST(req({...input,claims:claims.map(c=>({...c,sourceId:"unknown"}))})),409);
   await data(await POST(req({...input,claims:[{...claims[0],start:1},...claims.slice(1)]})),400);
   await data(await POST(req({...input,claims:[claims[0],claims[0],...claims.slice(2)]})),400);
   await data(await POST(req(input,foreign.cookie)),409);await data(await POST(req(input,peer.cookie)),409);
  }
  const {review}=await data(await POST(req(input)));assert.equal(review.kind,"creator-reviewed-claims-not-fact-verified");assert.equal(review.script,f.claims.join(" "));
  const direct={action:"direct",topic:f.topic,script:review.script,aspect:"16:9",audience:"New students",purpose:"Explain a concept",contentPolicy:"standard",review};
  const {draft,sceneClaims}=await data(await POST(req(direct)));assert.equal(draft.rows.map((r:{narration:string})=>r.narration).join(" "),review.script);assert.deepEqual(sceneClaims,claimSceneMap(review,draft.rows));assert.equal(new Set(sceneClaims.flatMap((s:{claimIds:string[]})=>s.claimIds)).size,claims.length);
  if(i===0){
   await data(await POST(req({...direct,script:"Unsupported model-generated claim."})),409);
   await data(await POST(req({...direct,review:{...review,script:"tampered"}})),409);
   const inputDraft=blankPersonalCreation();inputDraft.form.topic=f.topic;inputDraft.director.audience="New students";inputDraft.director.script=review.script;inputDraft.director.reviewedEvidence=review;inputDraft.director.ruleDraft=draft;inputDraft.form.aspect="16:9";
   const endpoint="/api/videos/authored-slides/creation-draft";const base=await data(await GET(req(null,owner.cookie,endpoint,"GET")));
   const saved=await data(await PUT(req({action:"save",expectedRevision:base.revision,scopeToken:base.scopeToken,draft:inputDraft},owner.cookie,endpoint,"PUT")));
   const read=await data(await GET(req(null,owner.cookie,endpoint,"GET")));assert.deepEqual(read.draft.director.reviewedEvidence,review);assert.equal(read.draft.director.ruleDraft.draftFingerprint,draft.draftFingerprint);
   const stale=await data(await PUT(req({action:"save",expectedRevision:saved.revision,scopeToken:saved.scopeToken,draft:{...inputDraft,director:{...inputDraft.director,script:"Revised unauthenticated script"}}},owner.cookie,endpoint,"PUT")));
   assert.ok(stale.warning);assert.equal((await data(await GET(req(null,owner.cookie,endpoint,"GET")))).draft.director.reviewedEvidence,null);
  }
 }
 assert.equal(transport,initial+3);mode="unavailable";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),503);mode="redirect";await data(await POST(req({action:"retrieve",topic:fixtures[0].topic,approved:true},foreign.cookie)),503);assert.equal(transport,initial+5);assert.equal(network,0);
 const where={organizationId:{in:orgs}};assert.equal(await db.video.count({where}),0);assert.equal(await db.job.count({where}),0);assert.equal(await db.usageRecord.count({where}),0);assert.equal(await db.spendReservation.count({where}),0);
 console.log("Topic evidence: 3 unrelated authenticated fixture topics, exact reviewed scripts and claim-to-scene mappings; consent, source/scope/actor/span/script and duplicate tamper refused; verified private draft roundtrip; no model/provider/job/video/spend.");
}finally{__installTestTransport(null);globalThis.fetch=oldFetch;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
