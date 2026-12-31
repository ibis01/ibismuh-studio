// Actual authenticated handlers in a new disposable SQLite database; fictional
// metadata/text only. Never honor an existing application database or provider.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {randomBytes,randomUUID} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import {reviewAuthoredSlideHeadline} from "../src/lib/ibismuh/authored-slide-headline-review";
import type {HeadlineChoice,HeadlineReviewResponse} from "../src/lib/ibismuh/authored-slide-headline-contract";
const root=join(dirname(fileURLToPath(import.meta.url)),"..");
assert.ok(process.env.NODE_ENV!=="production"&&!process.env.VERCEL&&!process.env.FLY_MACHINE_ID&&!process.env.FLY_ALLOC_ID,"Local/CI fixture only");
assert.match(readFileSync(join(root,"node_modules/.prisma/client/schema.prisma"),"utf8"),/datasource db \{\s*provider = "sqlite"/,"Generate the exact local SQLite client first");
const scratch=mkdtempSync(join(tmpdir(),"sl02l-headline-")),secret=randomBytes(32).toString("hex"),mark="sl02l-"+randomUUID();
const overrides={DATABASE_URL:"file:"+join(scratch,"fixture.db"),IBISMUH_STUDIO_AUTH_SECRET:secret,IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_ENQUEUE_ONLY:"1"};
const prior=Object.fromEntries(Object.keys(overrides).map(k=>[k,process.env[k]]));Object.assign(process.env,overrides);
const originalFetch=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw Error("Provider/network forbidden in headline review fixture");};
let db:ReturnType<typeof import("../src/lib/ibismuh/prisma-factory.mjs")["createPrisma"]>|undefined;
try{
 execFileSync(join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env:{...process.env},stdio:"pipe",timeout:120000});
 const {NextRequest}=await import("next/server");
 const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),client=createPrisma();db=client;
 const {signToken}=await import("../src/lib/ibismuh/auth-token");
 const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");
 const {POST:editorial}=await import("../src/app/api/videos/authored-slides/direction/editorial-review/route");
 async function actor(role:string,suffix:string,orgId?:string){
  const org=orgId?{id:orgId}:await client.organization.create({data:{name:mark+suffix,slug:mark+suffix}});
  const user=await client.user.create({data:{name:"Fictional fixture",email:mark+suffix+"@fixture.test",passwordHash:"fixture-only"}});
  await client.membership.create({data:{userId:user.id,organizationId:org.id,role}});
  const key=await client.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
  const claims={s:"api" as const,jti:key.jti,uid:user.id};
  return {org:org.id,token:await signToken({...claims,exp:Math.floor(Date.now()/1000)+3600},secret),expired:await signToken({...claims,exp:Math.floor(Date.now()/1000)-60},secret)};
 }
 const owner=await actor("owner","a"),foreign=await actor("owner","b"),editor=await actor("editor","e",owner.org),viewer=await actor("viewer","v",owner.org);
 const asset=await client.mediaAsset.create({data:{organizationId:owner.org,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fixture",storageKey:"sl02l/"+randomUUID()+".png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional fixture",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["classroom","model","battery","lamp"],faceStatus:"none",safetyFlags:[]})}});
 const source=[
  "A classroom model shows a battery connected to a small lamp through a simple circuit.",
  "A ceramic bowl rests beside a wooden shelf with a paper card and a metal spoon.",
  "The small lamp does not emit light in the disconnected fictional example.",
  "A fictional notebook layout presents a narrow question column beside a large writing space.",
  "A classroom diagram displays a green square beside a blue triangle on a paper card.",
  "A wooden display stand supports a miniature model with a transparent body and a removable screw lid.",
  "A fictional workshop scene features a small wooden bench with a supplied design.",
  "A fictional community garden contains a rectangular plot beside a narrow garden path."
 ].join(" ");
 const body={action:"direct",topic:"Fictional classroom model",aspect:"16:9",audience:"Students",purpose:"Explain a fictional example",script:source,contentPolicy:"standard"};
 const request=(path:string,data:unknown,token?:string)=>new NextRequest("http://localhost/api/videos/authored-slides/direction"+path,{method:"POST",headers:{...(token?{authorization:"Bearer "+token}:{}),"content-type":"application/json"},body:JSON.stringify(data)});
 async function plan(data:unknown=body,token=owner.token):Promise<AuthoredSlideDirectionDraft>{
  const r=await direct(request("",data,token));assert.equal(r.status,200,await r.clone().text());return (await r.json()).draft;
 }
 const post=(data:unknown,token=owner.token)=>editorial(request("/editorial-review",data,token));
 const expectReview=async(data:unknown):Promise<HeadlineReviewResponse>=>{
  const r=await post(data);assert.equal(r.status,200,await r.clone().text());assert.equal(r.headers.get("cache-control"),"private, no-store");return (await r.json()).review;
 };
 const draft=await plan();const original=JSON.stringify(draft);
 const candidates=draft.rows.filter(r=>reviewAuthoredSlideHeadline({...r,contentPolicy:draft.contentPolicy}).status==="advisory");assert.ok(candidates.length>=2,"Synthetic fixture must permit actual review");
 const inspect=(d:AuthoredSlideDirectionDraft,sceneRef:string)=>({action:"headline-inspect",draft:d,expectedFingerprint:d.draftFingerprint,sceneRef});
 const chosen:HeadlineChoice[]=[];
 for(const row of candidates.slice(0,2)){
  const response=await expectReview(inspect(draft,row.sceneRef));
  assert.equal(response.action,"headline-inspect");
  if(response.action!=="headline-inspect"||response.review.status!=="advisory")throw Error("Missing actual scene advice");
  assert.equal(response.draftFingerprint,draft.draftFingerprint);assert.equal(response.sceneRef,row.sceneRef);
  assert.deepEqual(response.review,reviewAuthoredSlideHeadline({...row,contentPolicy:draft.contentPolicy}));
  const c=response.review.cues[0];assert.equal(row.narration.slice(c.start,c.end),c.text);
  chosen.push({sceneRef:row.sceneRef,start:c.start,end:c.end,text:c.text});
 }
 const confirm={action:"headline-confirm",draft,expectedFingerprint:draft.draftFingerprint,choices:chosen};
 assert.deepEqual(await expectReview(confirm),{version:1,method:"source-literal",action:"headline-confirm",draftFingerprint:draft.draftFingerprint,choices:chosen});
 assert.equal(JSON.stringify(draft),original);
 assert.equal((await post({...confirm,choices:[chosen[0],chosen[0]]})).status,400);
 assert.equal((await post({...confirm,choices:[chosen[0],{...chosen[1],text:"x".repeat(chosen[1].text.length)}]})).status,409);
 assert.equal((await post({...confirm,choices:[{...chosen[0],start:chosen[0].start+1,end:chosen[0].end+1}]})).status,409);
 assert.equal((await post({...confirm,provider:"zai"})).status,400);
 assert.equal((await post({...confirm,expectedFingerprint:"0".repeat(64)})).status,409);
 const forged=structuredClone(confirm);forged.draft.rows[0].headline="Different signed source";assert.equal((await post(forged)).status,409);
 assert.equal((await post(confirm,foreign.token)).status,409);assert.equal((await post(confirm,editor.token)).status,409);
 assert.equal((await post(confirm,viewer.token)).status,403);assert.equal((await post(confirm,owner.expired)).status,401);
 assert.equal((await editorial(request("/editorial-review",confirm))).status,401);
 const qualified=draft.rows.find(r=>r.narration.includes("does not"));assert.ok(qualified);
 const blocked=await expectReview(inspect(draft,qualified.sceneRef));assert.equal(blocked.action,"headline-inspect");if(blocked.action!=="headline-inspect")throw Error("Wrong review");
 assert.deepEqual(blocked.review,{status:"review-only",reason:"qualified-source",cues:[]});
 const sensitive=await plan({...body,contentPolicy:"sensitive"});
 const sensitiveReview=await expectReview(inspect(sensitive,sensitive.rows[0].sceneRef));
 assert.equal(sensitiveReview.action,"headline-inspect");if(sensitiveReview.action!=="headline-inspect")throw Error("Wrong review");
 assert.deepEqual(sensitiveReview.review,{status:"review-only",reason:"sensitive-source",cues:[]});
 assert.equal((await post({...confirm,draft:sensitive,expectedFingerprint:sensitive.draftFingerprint})).status,409);
 assert.equal((await post({action:"headline-inspect",draft:"x".repeat(270000),sceneRef:"s1",expectedFingerprint:draft.draftFingerprint})).status,413);
 await client.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});
 assert.equal((await post(confirm)).status,409,"Revoked catalog invalidates prior cue confirmation");
 const fresh=await plan();assert.equal((await post(inspect(fresh,fresh.rows[0].sceneRef))).status,200);
 // Explicitly exercise the existing shared organization bucket, not an
 // alternate/provider-specific bypass. Fresh scratch data only.
 const key="slide-editorial-review:"+owner.org,windowStart=BigInt(Math.floor(Date.now()/60000));await client.rateLimitCounter.upsert({where:{key_windowStart:{key,windowStart}},create:{key,windowStart,count:20},update:{count:20}});
 assert.equal((await post(inspect(fresh,fresh.rows[0].sceneRef))).status,429);
 for(const count of [await client.video.count(),await client.job.count(),await client.usageRecord.count(),await client.spendReservation.count()])assert.equal(count,0);
 assert.equal(JSON.stringify(draft),original);assert.equal(network,0);
 console.log("SL02L actual signed headline inspect/confirm: fresh exact spans, whole-batch stale/tamper/role/tenant/catalog refusal and shared body/rate guard; no videos/jobs/usage/reservations/provider fetch.");
}finally{
 try{if(db)await db.$disconnect();}finally{globalThis.fetch=originalFetch;for(const [k,v] of Object.entries(prior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}rmSync(scratch,{recursive:true,force:true});}
}
