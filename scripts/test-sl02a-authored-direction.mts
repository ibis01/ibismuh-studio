// Real SQLite/API/provider sentinel. No media generation, asset fetch or jobs.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { performance } from "node:perf_hooks";
import type { AuthoredSlideDirectionDraft } from "../src/lib/ibismuh/authored-slide-direction-contract";
import {selectDirectionHeadline,completeDirectionSourceRows,COMPLETE_HEADLINE_REVIEW_PREFIX} from "../src/lib/ibismuh/authored-slide-direction-headline";
const mark="sl02a"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST}=await import("../src/app/api/videos/authored-slides/direction/route");
const {groupDirectionScript,explicitDirectionSteps}=await import("../src/lib/ibismuh/authored-slide-direction");
const {authorSlides}=await import("../src/lib/ibismuh/authored-slides-source");
const orgs:string[]=[],users:string[]=[];
async function actor(role:string,suffix:string,orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret);
 return {org:org.id,token};
}
const owner=await actor("owner","owner"),foreign=await actor("owner","foreign"),viewer=await actor("viewer","viewer",owner.org),editor=await actor("editor","editor",owner.org);
const script=[
 "A fictional bridge example opens this source passage with steel supports and a carefully marked walking path.",
 "The creator describes an imaginary river crossing with a wide walkway, a painted railing and measured dimensions.",
 "This supplied story discusses a model workshop where wooden supports are laid out before assembly.",
 "The fictional workshop uses paper diagrams to compare the supports, and no real measurements are claimed.",
 "The creator describes a painted steel sample with a small square marker near the left edge.",
 "Another imaginary picture shows the scale model resting beside a ruler without reporting its actual dimensions.",
 "The supplied example describes a viewer checking the diagram from top to bottom at a workbench.",
 "Finally, the creator closes this fictional lesson by reminding viewers to inspect the source and review the bridge example."
].join(" ");
const body={action:"direct",topic:"Fictional bridge example",script,aspect:"16:9",audience:"New students",purpose:"Explain a fictional example",contentPolicy:"standard"};
const endpoint="http://localhost/api/videos/authored-slides/direction";
const request=(data:unknown,token=owner.token)=>new NextRequest(endpoint,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(data)});
async function send(data:unknown,token=owner.token){return POST(request(data,token));}
async function draftOf(data:unknown,token=owner.token):Promise<AuthoredSlideDirectionDraft>{const result=await send(data,token);assert.equal(result.status,200,await result.clone().text());assert.equal(result.headers.get("Cache-Control"),"private, no-store");return (await result.json()).draft;}
async function stock(org:string,id:string,rightsStatus="approved",faceStatus="none",safetyFlags:string[]=[]){
 return db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"fictional-fixture",sourcePageUrl:"https://example.test/fixture",storageKey:"fictional/"+id+".png",contentHash:"a".repeat(64),bytes:320,width:97,height:53,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Fictional fixture",rightsStatus,verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["bridge","steel","supports"],faceStatus,safetyFlags})}});
}
const before=globalThis.fetch;let networkCalls=0;globalThis.fetch=async()=>{networkCalls++;throw Error("Network forbidden in direction fixture");};
try{
 // Same production selector on unrelated subjects, without a topic whitelist.
 const pick=(narration:string,patch:Partial<Parameters<typeof selectDirectionHeadline>[0]>={})=>selectDirectionHeadline({narration,variant:0,contentPolicy:"standard",completeSource:true,photoCandidate:false,...patch});
 for(const source of ["Electricity needs a complete path to flow.","Sunlight warms the water.","A repair starts with a visual check.","A chain carries force to the rear wheel."]){
   assert.deepEqual(pick(source),{text:source,kind:"complete-source"});
 }
 const exactRows=[{narration:"Sunlight warms the water."},{narration:"A repair starts with a visual check."}];
 const exactScript=exactRows.map(r=>r.narration).join(" ");
 assert.deepEqual(completeDirectionSourceRows(exactScript,exactRows,exactRows.map(r=>({text:r.narration}))),[true,true]);
 const mixed=[{narration:"Sunlight warms"},{narration:"the water. A repair starts with a visual check."}];
 assert.deepEqual(completeDirectionSourceRows(exactScript,mixed,exactRows.map(r=>({text:r.narration}))),[false,false]);
 assert.deepEqual(completeDirectionSourceRows("Rain falls, then water flows.",[{narration:"Rain falls,"},{narration:"then water flows."}],[{text:"Rain falls,"},{text:"then water flows."}]),[false,false]);
 assert.deepEqual(completeDirectionSourceRows(exactScript,exactRows,[{text:"Changed source."}]),[false,false]);
 const cueSource="A fictional bridge example opens this source passage with steel supports and a carefully marked walking path.";
 const cue=pick(cueSource,{photoCandidate:true});assert.ok(cue&&cue.kind==="topic-cue"&&cue.text.length<=40);
 assert.ok((" "+cueSource+" ").includes(" "+cue.text+" "));
 for(const patch of [{contentPolicy:"sensitive" as const},{completeSource:false}])assert.notEqual(pick(cueSource,{photoCandidate:true,...patch})?.kind,"topic-cue");
 const qualified="The small lamp does not emit light in the disconnected fictional example.";
 assert.notEqual(pick(qualified,{photoCandidate:true})?.kind,"topic-cue");
 assert.notEqual(pick("The ordinary fictional table contains a paper card and exactly 25 objects.",{variant:1,photoCandidate:true})?.kind,"topic-cue");
 assert.equal(pick("A fragment with no terminal boundary",{completeSource:false})?.kind,"review-fragment");
 assert.equal(pick("x".repeat(81)),null);

 const asset=await stock(owner.org,"approved"),other=await stock(foreign.org,"foreign"),revoked=await stock(owner.org,"revoked","rejected"),unsafe=await stock(owner.org,"restricted","approved","none",["unsafe"]),unknown=await stock(owner.org,"unknown","approved","unknown");
 assert.equal((await send(body,viewer.token)).status,403);
 assert.equal((await POST(new NextRequest(endpoint,{method:"POST",body:JSON.stringify(body)}))).status,401);
 assert.equal((await send({...body,script:""})).status,400);assert.equal((await send({...body,script:"Brief topic only"})).status,400);
 assert.equal((await send({...body,provider:"zai"})).status,400);
 assert.equal((await send({...body,contentPolicy:"unknown"})).status,400);
 assert.equal((await send({...body,script:"x".repeat(9000)})).status,400);
 assert.equal((await send({...body,script:"x".repeat(140000)})).status,413);
 const first=await draftOf(body);assert.equal(first.version,1);assert.equal(first.method,"rule-based");assert.equal(first.musicSuggestion,"off");assert.deepEqual(await draftOf(body),first);
 assert.ok(first.rows.length>=8&&first.rows.length<=10);assert.equal(first.rows.map(r=>r.narration).join(" "),script);
 const total=first.rows.reduce((sum,r)=>sum+r.durationMs,0);assert.ok(total>=60000&&total<=90000);
 for(const r of first.rows){assert.ok(r.narration.includes(r.headline));assert.ok(r.narration.length<=250&&r.headline.length<=80);assert.equal(r.timing,"estimated");assert.ok(r.estimatedSpeechMs<=r.durationMs);assert.ok(r.candidates.length<=3);assert.ok(r.layout==="statement"||r.layout==="steps");assert.equal("image" in r,false);}
 const candidateIds=first.rows.flatMap(r=>r.candidates.map(c=>c.asset.assetId));assert.ok(candidateIds.includes(asset.id));const compactCue=first.rows.find(r=>r.headline==="fictional bridge example"&&r.candidates.some(c=>c.asset.assetId===asset.id));assert.ok(compactCue,"Authenticated director uses an exact compact cue when a verified-catalog photo candidate has a long excerpt");assert.ok(first.warnings.some(w=>w.startsWith("Review topic cues in ")&&w.includes(compactCue.sceneRef)),"A chosen topic cue is explicitly labelled for source/photo review");for(const forbidden of [other,revoked,unsafe,unknown])assert.ok(!candidateIds.includes(forbidden.id));
 // Bounded four-way authenticated handler batches (not production load).
 // Exercise actual DB context/tenant separation while direction is concurrent.
 async function timedDirection(data:unknown,actorToken=owner.token){
   const t=performance.now(),draft=await draftOf(data,actorToken);
   return {draft,ms:performance.now()-t};
 }
 const duplicates=await Promise.all(Array.from({length:4},()=>timedDirection(body)));
 for(const result of duplicates)assert.deepEqual(result.draft,first,"Concurrent identical same-actor draft must be byte-stable");
 const concurrent=await Promise.all([
   timedDirection(body,owner.token),timedDirection(body,editor.token),
   timedDirection(body,foreign.token),timedDirection({...body,contentPolicy:"sensitive"},owner.token)
 ]);
 assert.deepEqual(concurrent[0].draft,first);
 assert.deepEqual(concurrent[1].draft.rows,first.rows);
 assert.notEqual(concurrent[1].draft.draftFingerprint,first.draftFingerprint,"Other authorized actor gets distinct signature");
 for(const [i,allowed] of [[0,asset.id],[1,asset.id],[2,other.id]] as const){
   const ids=concurrent[i].draft.rows.flatMap(r=>r.candidates.map(c=>c.asset.assetId));
   assert.ok(ids.length>0);assert.ok(ids.every(id=>id===allowed),"Concurrent context must not leak other tenant or rejected image");
 }
 assert.notEqual(concurrent[2].draft.draftFingerprint,first.draftFingerprint);
 assert.ok(concurrent[3].draft.rows.every(r=>r.candidates.length===0&&r.visualBrief.includes("Text-only")));
 for(const result of concurrent)assert.equal(result.draft.rows.map(r=>r.narration).join(" "),script);
 const burstMs=[...duplicates,...concurrent].map(r=>r.ms).sort((a,b)=>a-b);
 const pct=(p:number)=>burstMs[Math.ceil(p*burstMs.length)-1].toFixed(1);
 console.log("SL02A bounded concurrent intent: 2x4 actual authenticated handler requests, 8/8 success, p50="+pct(.5)+"ms p95="+pct(.95)+"ms (local fixture only)");
 const creator={topic:first.topic,aspect:first.aspect,voice:"piper:en_US-joe-medium",rows:first.rows.map(r=>({layout:r.layout,headline:r.headline,narration:r.narration,durationMs:r.durationMs,...(r.steps?{steps:r.steps}:{})}))};
 assert.equal(authorSlides(creator).deck.version,4);
 const action={action:"regenerate",draft:first,sceneRef:first.rows[1].sceneRef,expectedFingerprint:first.draftFingerprint};
 const next=await draftOf(action);assert.notEqual(next.draftFingerprint,first.draftFingerprint);assert.notDeepEqual(next.rows[1],first.rows[1]);assert.equal(next.rows[1].narration,first.rows[1].narration);
 assert.deepEqual(next.rows.filter((_,i)=>i!==1),first.rows.filter((_,i)=>i!==1));
 assert.equal((await send(action,foreign.token)).status,409);assert.equal((await send(action,editor.token)).status,409);
 assert.equal((await send({...action,expectedFingerprint:"0".repeat(64)})).status,409);
 assert.equal((await send({...action,sceneRef:"unknown"})).status,409);
 const tampered=structuredClone(action);tampered.draft.rows[0].narration="Invented fact";assert.equal((await send(tampered)).status,409);
 const sensitive=await draftOf({...body,contentPolicy:"sensitive"});assert.ok(sensitive.rows.every(r=>r.candidates.length===0));assert.ok(sensitive.rows.every(r=>r.visualBrief.includes("Text-only")));
 await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});assert.equal((await send(action)).status,409);
 const refreshed=await draftOf(body);assert.ok(refreshed.rows.every(r=>r.candidates.length===0));
 assert.deepEqual(explicitDirectionSteps("First check the bridge; next mark the supports; finally review the path."),["First check the bridge","next mark the supports","finally review the path."]);assert.equal(explicitDirectionSteps("River width 20; supports 3; cost 25"),undefined);assert.equal(explicitDirectionSteps("First inspect; finally review; next test"),undefined);
 const orderedScript=script.replace("The fictional workshop uses paper diagrams to compare the supports, and no real measurements are claimed.","First check the bridge; next mark the supports; finally review the path.");
 const ordered=await draftOf({...body,script:orderedScript});assert.ok(ordered.rows.some(r=>r.layout==="steps"&&r.steps?.length===3),"Actual explicit ordered source becomes a steps card");assert.equal(ordered.rows.map(r=>r.narration).join(" "),orderedScript);
 const orderedRow=ordered.rows.find(r=>r.layout==="steps");assert.ok(orderedRow);const orderedAlt=await draftOf({action:"regenerate",draft:ordered,sceneRef:orderedRow.sceneRef,expectedFingerprint:ordered.draftFingerprint});assert.equal(orderedAlt.rows.find(r=>r.sceneRef===orderedRow.sceneRef)?.layout,"statement");
 const circuit="Electricity needs a complete path to flow. A simple circuit links an energy source to a component using conducting wires. Think of a battery and small lamp connected in a loop. The battery provides a voltage, and the conducting path allows current to flow. First connect the battery; then close the switch; finally observe the lamp. Opening the switch breaks the path, so current stops flowing. A closed circuit lets the lamp convert electrical energy into light and heat. Remember that voltage can exist even when no current flows through an open path. Always use a low-voltage battery for a practice circuit, not a household socket.";
 const circuitDraft=await draftOf({...body,script:circuit});
 assert.deepEqual(circuitDraft.rows.map(r=>r.narration),circuit.match(/[^.]+\./g)?.map(x=>x.trim()),"Prefer feasible nine whole source sentences to mid-sentence balance");
 assert.ok(!circuitDraft.warnings.some(w=>w.includes("splits inside")));
 assert.equal(circuitDraft.rows[0].headline,"Electricity needs a complete path to flow.","A complete concise source message must replace the old clipped prefix");
 const punctuationFree=Array.from({length:100},(_,i)=>"token"+(i+1)).join(" ");
 const fallback=await draftOf({...body,script:punctuationFree});
 assert.equal(fallback.rows.map(r=>r.narration).join(" "),punctuationFree);
 assert.ok(fallback.warnings.some(w=>w.includes("splits inside")),"Unavoidable fallback split explicitly disclosed");
 assert.ok(fallback.warnings.some(w=>w.startsWith(COMPLETE_HEADLINE_REVIEW_PREFIX)&&fallback.rows.every(r=>w.includes(r.sceneRef))),"Every unresolved literal fragment must be named for review");
 const difficult=Array.from({length:10},(_,i)=>`Example ${i+1}, never alter the source's exact punctuation, including e.g. 2.5 units, unless the creator changes it.`).join(" ");
 assert.equal(groupDirectionScript(difficult).map(g=>g.narration).join(" "),difficult);
 const worst=Array.from({length:220},(_,i)=>"word"+(i+1)).join(" "),worstStart=performance.now();
 try{const groups=groupDirectionScript(worst);assert.equal(groups.map(g=>g.narration).join(" "),worst);}catch(err){assert.match(String(err),/cannot fit/);}
 console.log("SL02A bounded 220-word grouping "+(performance.now()-worstStart).toFixed(1)+"ms");
 const durations:number[]=[];for(let i=0;i<8;i++){const t=performance.now();await draftOf(body);durations.push(performance.now()-t);}
 durations.sort((a,b)=>a-b);
 // Existing distributed fixed-window limiter is enforced for this CPU
 // endpoint even for owner/admin. Seed its current fictional org bucket
 // to the boundary, avoiding dozens of unnecessary compute calls.
 const windowStart=BigInt(Math.floor(Date.now()/60000));
 await db.rateLimitCounter.upsert({where:{key_windowStart:{key:"slide-direction:"+owner.org,windowStart}},create:{key:"slide-direction:"+owner.org,windowStart,count:40},update:{count:40}});
 const limited=await send(body);assert.equal(limited.status,429);assert.ok(Number(limited.headers.get("Retry-After"))>=1);
 await db.rateLimitCounter.deleteMany({where:{key:"slide-direction:"+owner.org}});

 assert.equal(await db.video.count({where:{organizationId:{in:orgs}}}),0);assert.equal(await db.job.count({where:{organizationId:{in:orgs}}}),0);assert.equal(await db.usageRecord.count({where:{organizationId:{in:orgs}}}),0);assert.equal(networkCalls,0);
 console.log("SL02A source-direction actual SQLite/API PASS: exact ordered narration, compiler-valid rows, deterministic repeat, bounded estimated slots, tenant/actor/catalog signed stale refusal, sensitive text-only, no auto asset/creation/job/provider; 8 warm HTTP handler samples p95="+durations[Math.ceil(.95*durations.length)-1].toFixed(1)+"ms (local fixture, not capacity)");
}finally{globalThis.fetch=before;await db.organization.deleteMany({where:{id:{in:orgs}}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
