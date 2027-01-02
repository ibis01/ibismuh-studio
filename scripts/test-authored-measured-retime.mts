// Actual isolated canonical API/DB fixture. Synthetic non-speech PCM tests
// receipt/authorization only; no local model inference or media-render claim.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
const mark="sl01e1"+randomBytes(4).toString("hex"),secret=randomBytes(32).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),"sl01e1-fixture-"));
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {GET:state,POST:action}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {runAuthoredNarrationJob}=await import("../src/lib/ibismuh/authored-slide-narration");
const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {claimJob,runWithJobLease}=await import("../src/lib/ibismuh/queue");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");registerDefaultHandlers();
const orgs:string[]=[],users:string[]=[];
async function actor(role:string,suffix:string,orgId?:string){
 const org=orgId?{id:orgId}:await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}});if(!orgId)orgs.push(org.id);
 const user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fictional",passwordHash:"fixture"}});users.push(user.id);
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:user.id},secret);
 return {ctx:{userId:user.id,organizationId:org.id,role},token};
}
const owner=await actor("owner","owner"),foreign=await actor("owner","foreign"),viewer=await actor("viewer","viewer",owner.ctx.organizationId);
const req=(url:string,token:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});
const scope=(id:string)=>({params:Promise.resolve({id})}),base=(id:string)=>`/api/videos/${id}`,nurl=(id:string)=>base(id)+"/authored-slides/narration";

const originalFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error("No network permitted");};
const {pcmToWav}=await import("../src/lib/ibismuh/wav");
const actual=!!process.env.MEASURED_AUDIO_DIR,parent=process.env.MEASURED_AUDIO_DIR??path.join(root,"synthetic");
if(!actual){
 await fs.mkdir(parent,{recursive:true});const samples=[178688,198144,225280,165888,181760,207504,156160,219136,199680],slotMs=[9000,8000,8000,8000,8000,8000,8000,8000,9000];
 await fs.writeFile(path.join(parent,"request.json"),JSON.stringify({voice:"kokoro:am_michael",texts:samples.map((_,i)=>`Fictional measurement sentence ${i+1}.`)}));
 await fs.writeFile(path.join(parent,"slots.json"),JSON.stringify(slotMs.map((slotMs,i)=>({sceneRef:`s${i+1}`,slotMs}))));
 await fs.writeFile(path.join(parent,"receipt.json"),JSON.stringify({voice:"kokoro:am_michael",modelLoadMs:0,maxRssKiB:0,parts:samples.map(frames=>({frames,sampleRate:24000,wallMs:0}))}));
 for(const [i,n] of samples.entries()){const pcm=Buffer.alloc(n*2);for(let j=0;j<n;j++)pcm.writeInt16LE(j%2?250:-250,j*2);await fs.writeFile(path.join(parent,String(i).padStart(3,"0")+".wav"),pcmToWav(pcm,24000,1,16));}
}
const request=JSON.parse(await fs.readFile(path.join(parent,"request.json"),"utf8"));
const slots=JSON.parse(await fs.readFile(path.join(parent,"slots.json"),"utf8"));
const source={topic:"Wind turbine",aspect:"16:9",voice:request.voice,captions:true,rows:request.texts.map((narration:string,i:number)=>({layout:"statement",headline:`Wind turbine concept ${i+1}`,durationMs:slots[i].slotMs,narration}))};
const {makeMeasuredTake,recoverMeasuredParts}=await import("../src/lib/ibismuh/authored-slide-measured-retime");
const {parseLocalNarrationWav}=await import("../src/lib/ibismuh/providers/story-local-tts");
try{
 const response=await create(req("/api/videos/authored-slides",owner.token,source));assert.equal(response.status,201,await response.clone().text());const id=(await response.json()).video.id;
 const initial=await db.video.findUniqueOrThrow({where:{id}}),deck=readAuthoredSlidesDeck(initial.authoredSlideDeckJson??"");assert.equal(deck.version,5);const fp=deck.fingerprint;
 const generate={action:"generate",expectedFingerprint:fp},renderBody={mode:"slides",expectedFingerprint:fp,music:false,subtitles:true};
 const act=(body:unknown,token=owner.token)=>action(req(nurl(id),token,body),scope(id));
 assert.equal((await act(generate)).status,202);
 const j=await db.job.findFirstOrThrow({where:{entityId:id,kind:"voiceover"}}),lease=await claimJob(j.id,"measured-fixture");assert.equal(lease.claimed,true);
 const parts=await Promise.all(request.texts.map(async (_:string,i:number)=>parseLocalNarrationWav(await fs.readFile(path.join(parent,String(i).padStart(3,"0")+".wav")),24000)));
 if(deck.version!==5)throw Error("Wrong deck");
 const provisional=makeMeasuredTake(deck,parts,id,j.id,lease.leaseToken);assert.ok(provisional);
 assert.deepEqual(provisional.take.rows.map(r=>r.nextMs),[9000,9000,10000,8000,8000,9000,8000,10000,9000]);
 const over=Buffer.alloc(24000*12*2);over.writeInt16LE(500,0);assert.throws(()=>makeMeasuredTake(deck,[parseLocalNarrationWav(pcmToWav(over,24000,1,16),24000),...parts.slice(1)],id,j.id,lease.leaseToken));
 const recovered=recoverMeasuredParts(deck,provisional.take,provisional.wav);assert.deepEqual(recovered.map(r=>Buffer.from(r.wav)),parts.map(r=>Buffer.from(r.wav)));
 const filename=path.join(root,provisional.take.key);
 // Hermetic worker seam: exact real premeasured batch, no new model inference.
 // The actual native local provider wrapper validates all returned PCM and receipt
 // fields; the actual production worker publishes under the live queue lease.
 const fixtureWorker=path.join(root,"fixture-worker.py"),counter=path.join(root,"fixture-count");
 await fs.writeFile(fixtureWorker,`#!/usr/bin/python3
import sys,json,pathlib,shutil
source=pathlib.Path(${JSON.stringify(parent)})
counter=pathlib.Path(${JSON.stringify(counter)})
request=json.loads(pathlib.Path(sys.argv[sys.argv.index("--request")+1]).read_text())
expected=json.loads((source/"request.json").read_text())
assert request["voice"]==expected["voice"] and request["texts"]==expected["texts"]
assert not counter.exists(), "duplicate fixture worker invocation"
counter.write_text("one")
out=pathlib.Path(sys.argv[sys.argv.index("--out")+1])
for f in source.glob("*.wav"): shutil.copyfile(f,out/f.name)
receipt=json.loads((source/"receipt.json").read_text())
if "purpose" in request: receipt["purpose"]=request["purpose"]
(out/"receipt.json").write_text(json.dumps(receipt))
`,{mode:0o700});
 process.env.IBISMUH_LOCAL_TTS_PYTHON=fixtureWorker;process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=parent;
 const sourcePayload={version:1,deckFingerprint:fp};
 await withCtx(owner.ctx,async()=>{
   await assert.rejects(runWithJobLease(j.id,lease.leaseToken+1,()=>runAuthoredNarrationJob(id,sourcePayload)),/lease lost/i);
   await runWithJobLease(j.id,lease.leaseToken,()=>runAuthoredNarrationJob(id,sourcePayload));
   // Simulate lost job-outcome acknowledgement after the committed receipt.
   await runWithJobLease(j.id,lease.leaseToken,()=>runAuthoredNarrationJob(id,sourcePayload));
 });
 // Simulate a new lease reclaim after the committed provisional receipt.
 await db.job.update({where:{id:j.id},data:{leaseToken:lease.leaseToken+1,leaseExpiresAt:new Date(Date.now()+60_000)}});
 await withCtx(owner.ctx,()=>runWithJobLease(j.id,lease.leaseToken+1,()=>runAuthoredNarrationJob(id,sourcePayload)));
 assert.equal(await fs.readFile(counter,"utf8"),"one");
 const measuredJob=await db.job.findUniqueOrThrow({where:{id:j.id}});assert.deepEqual(JSON.parse(measuredJob.resultJson??""),provisional.take);
 assert.deepEqual(await fs.readFile(filename),provisional.wav);
 await db.job.update({where:{id:j.id},data:{status:"done",endedAt:new Date()}});
 delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
 const getState=()=>state(req(nurl(id),owner.token),scope(id));
 assert.equal((await getState()).status,200);assert.equal((await (await getState()).json()).retimeRequired.fingerprint,provisional.take.fingerprint);
 assert.equal((await act(generate)).status,409);
 assert.equal((await render(req(base(id)+"/render",owner.token,renderBody),scope(id))).status,409);
 const retime={action:"retime",expectedFingerprint:fp,expectedTakeFingerprint:provisional.take.fingerprint};
 assert.equal((await act(retime,viewer.token)).status,403);
 assert.equal((await act(retime,foreign.token)).status,404);
 assert.equal((await act({...retime,expectedTakeFingerprint:"a".repeat(64)})).status,409);
 await db.job.update({where:{id:j.id},data:{cancelRequested:true}});assert.equal((await act(retime)).status,409);await db.job.update({where:{id:j.id},data:{cancelRequested:false}});
 await db.job.update({where:{id:j.id},data:{resultJson:JSON.stringify({...provisional.take,fingerprint:"0".repeat(64)})}});assert.equal((await act(retime)).status,409);await db.job.update({where:{id:j.id},data:{resultJson:JSON.stringify(provisional.take)}});

 const tampered=Buffer.from(provisional.wav);tampered[120]^=1;await fs.writeFile(filename,tampered);assert.equal((await act(retime)).status,409);await fs.writeFile(filename,provisional.wav);
 const result=await act(retime);assert.equal(result.status,201,await result.clone().text());const nextId=(await result.json()).video.id;
 assert.equal((await act(retime)).status,409);
 const next=await db.video.findUniqueOrThrow({where:{id:nextId}}),nextDeck=readAuthoredSlidesDeck(next.authoredSlideDeckJson??"");assert.equal(nextDeck.rows.reduce((n,r)=>n+r.durationMs,0),80000);
 const job=await db.job.findFirstOrThrow({where:{entityId:nextId,kind:"voiceover"}}),nextLease=await claimJob(job.id,"measured-reuse");assert.equal(nextLease.claimed,true);
 const payload=JSON.parse(job.payload??"").authoredNarration;
 await withCtx(owner.ctx,async()=>{await assert.rejects(runWithJobLease(job.id,nextLease.leaseToken+1,()=>runAuthoredNarrationJob(nextId,payload)),/lease lost/i);await runWithJobLease(job.id,nextLease.leaseToken,()=>runAuthoredNarrationJob(nextId,payload));});
 await db.job.update({where:{id:job.id},data:{status:"done",endedAt:new Date()}});
 const ready=await state(req(nurl(nextId),owner.token),scope(nextId));assert.equal(ready.status,200,await ready.clone().text());const body=await ready.json();assert.equal(body.narration.approved,false);
 assert.equal((await render(req(base(nextId)+"/render",owner.token,{...renderBody,expectedFingerprint:nextDeck.fingerprint}),scope(nextId))).status,409);
 const approval=await action(req(nurl(nextId),owner.token,{action:"approve",expectedFingerprint:nextDeck.fingerprint,expectedNarrationFingerprint:body.narration.fingerprint}),scope(nextId));assert.equal(approval.status,200,await approval.clone().text());
 const final=await state(req(nurl(nextId),owner.token),scope(nextId));assert.equal(final.status,200);const approved=await final.json();assert.equal(approved.narration.approved,true);assert.equal(approved.captions.cues.map((c:{text:string})=>c.text).join(" ").replace(/\s+/g," ").trim(),request.texts.join(" ").replace(/\s+/g," ").trim());
 const prior=await db.video.findUniqueOrThrow({where:{id}});assert.equal(prior.authoredSlideDeckJson,initial.authoredSlideDeckJson);assert.equal(prior.hasVoiceover,false);assert.equal(prior.authoredSlideNarrationJson,null);assert.equal(await db.job.count({where:{entityId:nextId,kind:"voiceover"}}),1);assert.equal(await db.usageRecord.count({where:{organizationId:owner.ctx.organizationId}}),0);
 console.log(`PASS measured ${actual?"actual":"synthetic"} PCM recovery: nine original sentence hashes, 74s to 80s, exact source deck preserved, normal retime route and worker reuse without synthesis, stale/foreign/role/tamper/lease refusal, approval only after complete native receipt. Actual v1 worker publication under real lease and lost-ack replay using hermetic copy of previously measured PCM; no second inference or video render.`);
}finally{globalThis.fetch=originalFetch;for(const id of orgs)await db.organization.delete({where:{id}}).catch(()=>undefined);for(const id of users)await db.user.delete({where:{id}}).catch(()=>undefined);await db.$disconnect();await fs.rm(root,{recursive:true,force:true});}
