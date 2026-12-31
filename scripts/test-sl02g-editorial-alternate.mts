// Genuine authenticated route and SQLite authority; no image bytes/provider.
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import type {AuthoredAlternateReview} from "../src/lib/ibismuh/authored-slide-alternate-review";
const mark="sl02g-"+randomUUID(),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");
const {POST:editorial}=await import("../src/app/api/videos/authored-slides/direction/editorial-review/route");
const users:string[]=[],orgs:string[]=[];
async function actor(role:string,suffix:string,orgId?:string){
  const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
  const user=await db.user.create({data:{name:"Fictional",email:mark+suffix+"@fixture.test",passwordHash:"fixture"}});users.push(user.id);
  await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
  const key=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
  const claims={s:"api" as const,jti:key.jti,uid:user.id};
  return {org:org.id,token:await signToken({...claims,exp:Math.floor(Date.now()/1000)+3600},secret),expired:await signToken({...claims,exp:Math.floor(Date.now()/1000)-60},secret)};
}
const owner=await actor("owner","a"),other=await actor("owner","b"),editor=await actor("editor","e",owner.org),viewer=await actor("viewer","v",owner.org);
const source=[
 "The fictional bridge has steel supports beneath a walking path, and the creator describes it in this lesson.",
 "First check the bridge; next mark the supports; finally review the path.",
 "A workshop contains a wooden scale model arranged on a small bench alongside a supplied plan.",
 "The bridge has no steel supports in the alternate fictional example, which is described only for comparison.",
 "A diagram shows a different shape with a green square drawn at its left edge.",
 "An imaginary ruler is placed next to the diagram while the creator discusses checking the outline.",
 "The lesson asks beginners to examine the supplied descriptions closely and discuss their differences in class.",
 "Finally the creator reminds viewers to review this source passage before drawing any factual conclusions."
].join(" ");
const body={action:"direct",topic:"Fictional bridge",aspect:"16:9",audience:"Students",purpose:"Explain a fictional example",script:source,contentPolicy:"standard"};
const request=(route:string,data:unknown,token?:string)=>new NextRequest("http://localhost/api/videos/authored-slides/direction"+route,{method:"POST",headers:{...(token?{authorization:"Bearer "+token}:{}),"content-type":"application/json"},body:JSON.stringify(data)});
async function fixture(org:string,terms:string[],rights="approved",faceStatus="none",safetyFlags:string[]=[]){
  return db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fixture",storageKey:"sl02f/"+randomUUID()+".png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional fixture",rightsStatus:rights,verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:terms,faceStatus,safetyFlags})}});
}
async function plan(data:unknown=body,token=owner.token):Promise<AuthoredSlideDirectionDraft>{
  const res=await direct(request("",data,token));assert.equal(res.status,200,await res.clone().text());return (await res.json()).draft;
}
const input=(draft:AuthoredSlideDirectionDraft)=>({action:"inspect",draft,expectedFingerprint:draft.draftFingerprint});
const compare=(draft:AuthoredSlideDirectionDraft,alternate:AuthoredSlideDirectionDraft,sceneRef:string)=>({action:"compare",draft,expectedFingerprint:draft.draftFingerprint,alternate,expectedAlternateFingerprint:alternate.draftFingerprint,sceneRef});
const post=(data:unknown,token=owner.token)=>editorial(request("/editorial-review",data,token));
async function review(data:unknown):Promise<AuthoredAlternateReview>{const res=await post(data);assert.equal(res.status,200,await res.clone().text());assert.equal(res.headers.get("cache-control"),"private, no-store");return (await res.json()).review;}
const originalFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw new Error("network forbidden");};
try{
 const allowed=await fixture(owner.org,["bridge","steel","supports","path"]),foreign=await fixture(other.org,["bridge","steel","supports"]);
 const draft=await plan(),before=JSON.stringify(draft),result=await review(input(draft));assert.equal(result.draftFingerprint,draft.draftFingerprint);assert.equal(result.observations.metrics.exactOrderedSource,true);assert.equal(result.observations.metrics.sourceWords,source.split(" ").length);assert.equal(result.observations.metrics.totalSlotMs,draft.rows.reduce((n,r)=>n+r.durationMs,0));assert.equal(result.alternate,undefined);
 assert.ok(draft.rows.some(r=>r.candidates.some(c=>c.asset.assetId===allowed.id)));assert.ok(draft.rows.every(r=>r.candidates.every(c=>c.asset.assetId!==foreign.id)));
 const scene=draft.rows.find(r=>r.layout==="steps");assert.ok(scene);const alternate=await plan({action:"regenerate",draft,sceneRef:scene.sceneRef,expectedFingerprint:draft.draftFingerprint});const comparison=compare(draft,alternate,scene.sceneRef),checked=await review(comparison);assert.equal(checked.alternate?.fingerprint,alternate.draftFingerprint);assert.equal(checked.alternate?.losesOrderedSteps,true);assert.equal(checked.alternate?.observations.metrics.exactOrderedSource,true);assert.deepEqual(checked.alternate?.retainedAssetIds,scene.candidates.map(c=>c.asset.assetId));assert.deepEqual(await review(comparison),checked);assert.equal(JSON.stringify(draft),before);assert.deepEqual(alternate.rows.filter(r=>r.sceneRef!==scene.sceneRef),draft.rows.filter(r=>r.sceneRef!==scene.sceneRef));
 const tampered=structuredClone(comparison);tampered.alternate.rows[0].headline="new unsupported text";assert.equal((await post(tampered)).status,409);
 const otherScene=draft.rows.find(r=>r.sceneRef!==scene.sceneRef);assert.ok(otherScene);const wrong=await plan({action:"regenerate",draft,sceneRef:otherScene.sceneRef,expectedFingerprint:draft.draftFingerprint});assert.equal((await post(compare(draft,wrong,scene.sceneRef))).status,409);
 const otherBrief=await plan({...body,audience:"Other audience"});assert.equal((await post(compare(draft,otherBrief,scene.sceneRef))).status,409);assert.equal((await post({...comparison,expectedFingerprint:"0".repeat(64)})).status,409);assert.equal((await post({...comparison,provider:"zai"})).status,400);
 assert.equal((await post(comparison,other.token)).status,409);assert.equal((await post(comparison,editor.token)).status,409);assert.equal((await post(comparison,viewer.token)).status,403);assert.equal((await post(comparison,owner.expired)).status,401);assert.equal((await editorial(request("/editorial-review",comparison))).status,401);
 assert.equal((await post({action:"inspect",draft:"x".repeat(270000),expectedFingerprint:"x"})).status,413);
 await db.mediaAsset.update({where:{id:allowed.id},data:{rightsStatus:"rejected"}});assert.equal((await post(comparison)).status,409);const fresh=await plan();assert.ok((await review(input(fresh))).observations.metrics.candidateSuggestions===0);
 const sensitive=await plan({...body,contentPolicy:"sensitive"});assert.equal((await review(input(sensitive))).observations.metrics.candidateSuggestions,0);
 const key="slide-editorial-review:"+owner.org,windowStart=BigInt(Math.floor(Date.now()/60000));await db.rateLimitCounter.upsert({where:{key_windowStart:{key,windowStart}},create:{key,windowStart,count:20},update:{count:20}});assert.equal((await post(input(fresh))).status,429);
 for(const count of [await db.video.count({where:{organizationId:{in:orgs}}}),await db.job.count({where:{organizationId:{in:orgs}}}),await db.usageRecord.count({where:{organizationId:{in:orgs}}}),await db.spendReservation.count({where:{organizationId:{in:orgs}}})])assert.equal(count,0);assert.equal(network,0);console.log("SL02G actual API: signed exact editorial observations, selected-only alternate, retained assets and ordered-step loss, wrong actor/tenant/role, stale catalog, valid-but-unrelated alternate, tamper, bounded rate/body; zero jobs/usage/spend/network. PASS");
}finally{globalThis.fetch=originalFetch;await db.rateLimitCounter.deleteMany({where:{key:{in:orgs.map(id=>"slide-editorial-review:"+id)}}});await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
