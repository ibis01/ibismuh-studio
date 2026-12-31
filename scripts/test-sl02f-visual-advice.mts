// Genuine authenticated route and SQLite authority; no image bytes/provider.
import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import {NextRequest} from "next/server";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import type {AuthoredSlideVisualAdvice} from "../src/lib/ibismuh/authored-slide-visual-advice-contract";
import {adjacentSolePhotoReviewHints} from "../src/lib/ibismuh/authored-slide-photo-repetition";
const mark="sl02f-"+randomUUID(),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");
const {POST:advice}=await import("../src/app/api/videos/authored-slides/direction/advice/route");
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
 "The steel supports connect the bridge path to its base in this supplied example.",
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
const input=(draft:AuthoredSlideDirectionDraft)=>({draft,expectedFingerprint:draft.draftFingerprint});
async function review(draft:AuthoredSlideDirectionDraft,token=owner.token):Promise<AuthoredSlideVisualAdvice>{
  const res=await advice(request("/advice",input(draft),token));assert.equal(res.status,200,await res.clone().text());assert.equal(res.headers.get("cache-control"),"private, no-store");const data=(await res.json()).advice;assert.deepEqual(Object.keys(data).sort(),["draftFingerprint","method","rows","validForMs","version"]);assert.equal(data.validForMs,60000);assert.equal(data.draftFingerprint,draft.draftFingerprint);assert.deepEqual(data.rows.map((r:{sceneRef:string})=>r.sceneRef),draft.rows.map(r=>r.sceneRef));return data;
}
const originalFetch=globalThis.fetch;let network=0;
globalThis.fetch=async()=>{network++;throw new Error("external/network fetch forbidden");};
try{
  const allowed=await fixture(owner.org,["bridge","steel","supports"]),weak=await fixture(owner.org,["diagram"]),foreign=await fixture(other.org,["bridge","steel","supports","path"]),revoked=await fixture(owner.org,["bridge","steel"],"rejected"),unsafe=await fixture(owner.org,["bridge","steel"],"approved","none",["unsafe"]),unknown=await fixture(owner.org,["bridge","steel"],"approved","unknown");
  const draft=await plan(),before=JSON.stringify(draft),result=await review(draft);
  const candidates=draft.rows.flatMap(r=>r.candidates.map(c=>c.asset.assetId));
  assert.ok(candidates.includes(allowed.id)&&candidates.includes(weak.id));for(const f of [foreign,revoked,unsafe,unknown])assert.ok(!candidates.includes(f.id));
  assert.ok(result.rows.some(r=>r.recommendation==="review-photo"));
  assert.equal(draft.rows.map(r=>r.narration).join(" "),source);
  assert.deepEqual(draft.rows.slice(0,2).map(r=>[r.sceneRef,r.layout,r.candidates.map(c=>c.asset.assetId)]),[["s1","statement",[allowed.id]],["s2","statement",[allowed.id]]]);
  assert.deepEqual([...adjacentSolePhotoReviewHints(draft,result,[],[])],["s2"]);
  assert.equal(adjacentSolePhotoReviewHints(draft,result,["s2"],[]).size,0);
  assert.equal(adjacentSolePhotoReviewHints(draft,result,[],["s2"]).size,0);
  assert.ok(result.rows.some(r=>r.recommendation==="ordered-steps"));
  assert.ok(result.rows.some(r=>r.reason==="lexical-negation"));
  assert.ok(result.rows.some(r=>r.reason==="weak-overlap"));
  assert.ok(result.rows.some(r=>r.reason==="no-candidate"));
  assert.equal(JSON.stringify(draft),before);assert.deepEqual(await review(draft),result);
  for(const r of result.rows){assert.deepEqual(Object.keys(r).sort(),["maxDistinctMeaningfulOverlap","reason","recommendation","sceneRef"]);assert.equal("assetId" in r,false);}
  const tampered=structuredClone(input(draft));tampered.draft.rows[0].candidates[0].asset.assetId=foreign.id;
  const fakeReason=structuredClone(input(draft));fakeReason.draft.rows[0].candidates[0].matchReason="invented match";
  for(const invalid of [tampered,fakeReason,{...input(draft),expectedFingerprint:"0".repeat(64)}])assert.equal((await advice(request("/advice",invalid,owner.token))).status,409);
  assert.equal((await advice(request("/advice",{...input(draft),provider:"zai"},owner.token))).status,400);
  assert.equal((await advice(request("/advice",input(draft),other.token))).status,409);
  assert.equal((await advice(request("/advice",input(draft),editor.token))).status,409);
  assert.equal((await advice(request("/advice",input(draft),viewer.token))).status,403);
  assert.equal((await advice(request("/advice",input(draft),owner.expired))).status,401);
  assert.equal((await advice(request("/advice",input(draft)))).status,401);
  assert.equal((await advice(request("/advice",{draft:"x".repeat(140000)},owner.token))).status,413);
  const sensitive=await plan({...body,contentPolicy:"sensitive"}),sensitiveResult=await review(sensitive);
  assert.ok(sensitiveResult.rows.every(r=>r.recommendation!=="review-photo"));assert.ok(sensitive.rows.every(r=>r.candidates.length===0));
  const scene=draft.rows.find(r=>r.layout==="steps");assert.ok(scene);
  const alternate=await plan({action:"regenerate",draft,sceneRef:scene.sceneRef,expectedFingerprint:draft.draftFingerprint});
  assert.deepEqual(alternate.rows.filter(r=>r.sceneRef!==scene.sceneRef),draft.rows.filter(r=>r.sceneRef!==scene.sceneRef));
  const altAdvice=await review(alternate);assert.notEqual(altAdvice.draftFingerprint,result.draftFingerprint);
  assert.notEqual(altAdvice.rows.find(r=>r.sceneRef===scene.sceneRef)?.recommendation,"ordered-steps");
  await db.mediaAsset.update({where:{id:allowed.id},data:{rightsStatus:"rejected"}});
  assert.equal((await advice(request("/advice",input(draft),owner.token))).status,409);
  const fresh=await plan();assert.ok((await review(fresh)).rows.every(r=>r.recommendation!=="review-photo"));
  await db.mediaAsset.delete({where:{id:weak.id}});
  assert.equal((await advice(request("/advice",input(fresh),owner.token))).status,409);
  const noImages=await plan();assert.ok((await review(noImages)).rows.every(r=>r.recommendation!=="review-photo"));
  const newAsset=await fixture(owner.org,["bridge","steel"]);
  const newDraft=await plan();
  await db.mediaAsset.update({where:{id:newAsset.id},data:{requestJson:JSON.stringify({subject:["bridge","steel"],faceStatus:"unknown",safetyFlags:[]})}});
  assert.equal((await advice(request("/advice",input(newDraft),owner.token))).status,409);
  const key="slide-visual-advice:"+owner.org,windowStart=BigInt(Math.floor(Date.now()/60000));
  await db.rateLimitCounter.upsert({where:{key_windowStart:{key,windowStart}},create:{key,windowStart,count:20},update:{count:20}});
  const limited=await advice(request("/advice",input(noImages),owner.token));assert.equal(limited.status,429);assert.ok(Number(limited.headers.get("retry-after"))>=1);
  for(const count of [await db.video.count({where:{organizationId:{in:orgs}}}),await db.job.count({where:{organizationId:{in:orgs}}}),await db.usageRecord.count({where:{organizationId:{in:orgs}}}),await db.spendReservation.count({where:{organizationId:{in:orgs}}})])assert.equal(count,0);
  assert.equal(network,0);
  console.log("SL02F authenticated native advice API: exact signed draft, all three treatment recommendations, sensitive/negation/weak/no-candidate, foreign actor/tenant/roles/expired token, tampering, revoked/deleted/changed catalog, bounded rate/body, no plan/asset assignments/jobs/usage/spend/network. PASS");
}finally{
  globalThis.fetch=originalFetch;
  await db.rateLimitCounter.deleteMany({where:{key:{in:orgs.map(id=>"slide-visual-advice:"+id)}}});
  await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();
}
