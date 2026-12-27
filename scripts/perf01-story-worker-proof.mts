// Explicit LOCAL-ONLY actual editor/worker export and restart proof. Synthetic
// repository fixtures, native Flite narration, no paid provider and no music.
// Run against a fresh fictional SQLite web process with enqueue-only enabled.
import assert from "node:assert/strict";
import { spawn, type ChildProcess, execFileSync } from "node:child_process";
import { chromium } from "playwright";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
const base=process.env.PERF01_BASE_URL??"http://127.0.0.1:3108", out=process.env.PERF01_EVIDENCE_DIR, chrome=process.env.PERF01_CHROME;
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!out||!chrome||process.env.NODE_ENV==="production")throw Error("local fixture paths and browser required");
for(const line of (await readFile(".env","utf8")).split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
if(!process.env.DATABASE_URL?.startsWith("file:")||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("only disposable local SQLite and local storage");
await mkdir(out,{recursive:true});
const {db}=await import("../src/lib/db"),storage=await import("../src/lib/ibismuh/storage");
assert.equal(await db.providerCredential.count(),0,"no paid provider credentials");
const hash=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const token=randomUUID().slice(0,8),title=`PERF01 queue proof ${token}`,email=`perf01-${token}@ibismuh.test`,password=randomUUID();
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});
const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true});
const req=page.request;let worker:ChildProcess|null=null;
const evidence:Record<string,unknown>={scope:"actual isolated normal editor export, repository-owned synthetic imagery, Flite fixture narration, no paid providers",token};
const save=()=>writeFile(path.join(out,"receipt.json"),JSON.stringify(evidence,null,2)+"\n");
const wait=async<T>(fn:()=>Promise<T|null>,ms=180000):Promise<T>=>{const end=Date.now()+ms;while(Date.now()<end){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,300));}throw Error("timed out waiting for worker proof");};
async function json(method:string,url:string,data?:unknown,want?:number){const r=await req.fetch(base+url,{method,data,timeout:180000});const val=await r.json().catch(()=>({}));if(want!==undefined?r.status()!==want:!r.ok())throw Error(`${method} ${url} ${r.status()} ${JSON.stringify(val).slice(0,300)}`);return val;}
function startWorker(){const env={...process.env,IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_CLAIM:"1",IBISMUH_STUDIO_LEASE_TTL_MS:"10000",NODE_ENV:"development"};
  const w=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env,detached:true,stdio:["ignore","inherit","inherit"]});worker=w;return w;}
function stopWorker(w:ChildProcess|null){if(w?.pid&&w.exitCode===null){try{process.kill(-w.pid,"SIGKILL");}catch{/* already gone */}}}
try{
  const r=await json("POST","/api/auth/register",{name:"PERF01 fixture",email,password},201);
  if(r.verification?.url)await req.get(new URL(r.verification.url,base).href,{maxRedirects:0});
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
  const stories=[{narration:"A pot of tea begins with fresh water. Heat the kettle and prepare a clean cup.",visualIntent:"tea kettle boiling water"},{narration:"Add tea leaves, pour hot water into the pot, and let it steep. Pour the tea into a cup.",visualIntent:"tea leaves brewing pouring"}];
  for(let i=1;i<=2;i++){
    const bytes=await readFile(`scripts/golden/story/thumbs/story-0${i}.png`),checksum=hash(bytes),key=`perf01/${token}/scene-${i}.png`;
    await storage.put(key,bytes,{system:true});
    await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"fixture",providerAssetId:`${token}-${i}`,sourcePageUrl:"https://github.com/ibis01/ibismuh-studio",storageKey:key,contentHash:checksum,bytes:bytes.length,width:1920,height:1080,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionRequired:false,attributionText:"Repository synthetic fixture only",rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum,thumbnailKey:key}),requestJson:JSON.stringify({subject:["tea","kettle","water","leaves","pot","cup"],action:["heat","boiling","pouring","brewing","steep","pour"],focalRegion:"center",thumbnailKey:key,faceStatus:"none"})}});
  }
  const project=(await json("POST","/api/projects",{lane:"story",title,topic:"Preparing tea with kettle and tea leaves",voice:"tongtong",script:stories.map(s=>s.narration).join("\n\n"),scenes:stories})).project;
  const id=project.id,route=`/api/projects/${id}`;evidence.projectId=id;
  await json("POST",route+"/plan",{});
  await json("POST",route+"/narration",{});
  const before=await json("GET",route);
  assert.equal(before.audioReceipt.provider,"flite");
  const reviews=await json("GET",route+"/story-assets");
  for(const s of reviews.scenes){const candidate=s.match.candidates[0];assert.ok(candidate);await json("POST",route+"/story-assets",{action:"approve",sceneId:s.sceneId,assetId:candidate.asset.id});}
  await json("POST",route+"/assets",{});
  const prepared=await json("GET",route);
  evidence.input={plan:prepared.planRevision.plan.fingerprint,receipt:prepared.audioReceipt.sourceHash,assets:prepared.assets.map((x:{contentHash:string})=>x.contentHash)};
  await page.goto(base+"/studio",{timeout:120000});
  await page.getByLabel(`Open project ${title}`).click({timeout:60000});
  await page.getByRole("tab",{name:"Pipeline"}).click();
  await page.getByLabel("Burn visible captions into MP4").check();
  const submitted=page.waitForResponse(r=>r.url().endsWith(route+"/render")&&r.request().method()==="POST");
  await page.getByLabel("Start render").click();
  const accepted=await submitted;assert.ok(accepted.ok(),await accepted.text());const renderId=(await accepted.json()).job.id;
  const job=await db.job.findFirstOrThrow({where:{entityId:renderId,kind:"studio-render",organizationId:org}});
  assert.ok(job.payload);const bound=JSON.parse(job.payload);
  assert.equal(job.status,"pending");assert.equal(job.attempts,0);assert.equal(job.userId,user.id);assert.equal((await db.renderJob.findUniqueOrThrow({where:{id:renderId}})).state,"queued");
  // Duplicate actual HTTP route while enqueue-only, no second pairing or budget consumed.
  const dup=await Promise.all(Array.from({length:5},()=>req.post(base+route+"/render",{data:{action:"start",captionMode:"burned"}})));
  assert(dup.every(x=>x.status()===409));assert.equal(await db.job.count({where:{organizationId:org,kind:"studio-render"}}),1);
  evidence.admission={renderId,jobId:job.id,initialStatus:job.status,duplicates:dup.map(x=>x.status()),binding:bound};
  await save();
  const w1=startWorker();
  const first=await wait(async()=>{const q=await db.job.findUniqueOrThrow({where:{id:job.id}});const r=await db.renderJob.findUniqueOrThrow({where:{id:renderId}});return q.status==="running"&&r.state==="running"&&r.stage==="scene-render"?{q,r}:null;});
  stopWorker(w1);
  evidence.interruption={firstPid:w1.pid,firstToken:first.q.leaseToken,stage:first.r.stage,workerId:first.q.claimedBy};
  await save();
  const w2=startWorker();
  const settled=await wait(async()=>{const q=await db.job.findUniqueOrThrow({where:{id:job.id}}),r=await db.renderJob.findUniqueOrThrow({where:{id:renderId}});
    if(["failed","cancelled","retryable-failure","needs-repair"].includes(r.state))throw Error(r.failureDetail??r.state);
    return q.status==="done"&&r.state==="ready"?{q,r}:null;},240000);
  assert.equal(settled.q.attempts,2);assert.ok(settled.q.leaseToken>first.q.leaseToken);
  assert.ok(settled.r.outputKey?.includes(`lease-${settled.q.leaseToken}.mp4`));
  const {withCtx}=await import("../src/lib/ibismuh/tenant"),{runWithJobLease}=await import("../src/lib/ibismuh/queue"),{withStudioRenderExecution,studioRenderWrite}=await import("../src/lib/ibismuh/studio-render-queue");
  await assert.rejects(()=>withCtx({organizationId:org,userId:user.id,role:"owner"},()=>runWithJobLease(job.id,first.q.leaseToken,()=>withStudioRenderExecution(bound,()=>studioRenderWrite(tx=>tx.renderJob.update({where:{id:renderId},data:{label:"stale-writer"}}))))));
  evidence.recovery={secondPid:w2.pid,secondToken:settled.q.leaseToken,attempts:settled.q.attempts,outputKey:settled.r.outputKey,staleWriteRejected:true};
  const download=page.getByLabel("Download the validated render artifact");await download.waitFor({timeout:60000});
  const dl=page.waitForEvent("download");await download.click();await(await dl).saveAs(path.join(out,"worker-recovered.mp4"));
  const mp4=await readFile(path.join(out,"worker-recovered.mp4"));assert.equal(hash(mp4),settled.r.outputSha256);
  const srt=await req.get(base+route+"/export?part=srt");assert.ok(srt.ok());await writeFile(path.join(out,"worker-recovered.srt"),await srt.body());
  const after=await json("GET",route);assert.equal(after.planRevision.plan.fingerprint,prepared.planRevision.plan.fingerprint);assert.equal(after.audioReceipt.sourceHash,prepared.audioReceipt.sourceHash);
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",path.join(out,"worker-recovered.mp4")],{encoding:"utf8"}));
  evidence.export={sha256:hash(mp4),bytes:mp4.length,probe,state:settled.r.state,verified:true};
  evidence.passes=true;await save();await page.screenshot({path:path.join(out,"normal-editor-ready.png")});
  console.log("PERF01 actual Story crash/reclaim editor proof PASS "+JSON.stringify(evidence.recovery));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{stopWorker(worker);await browser.close();await db.$disconnect();}
