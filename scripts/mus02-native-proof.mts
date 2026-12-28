// Local-only actual Music Library + durable worker; original procedural
// Studio engine, no outside audio/provider, no speech or video render.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {spawn,execFileSync,type ChildProcess} from "node:child_process";
import {randomUUID,createHash} from "node:crypto";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import path from "node:path";
const base=process.env.MUS02_BASE_URL,out=process.env.MUS02_EVIDENCE_DIR,chrome=process.env.MUS02_CHROME;
if(!base||!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!out||!chrome||process.env.NODE_ENV==="production")throw Error("MUS02 requires explicit local fictional server, output and Chromium");
for(const line of (await readFile(".env","utf8")).split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
if(!process.env.DATABASE_URL?.startsWith("file:")||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Local disposable SQLite/file storage required");
await mkdir(out,{recursive:true});
const {db}=await import("../src/lib/db");assert.equal(await db.providerCredential.count(),0);
const token=randomUUID().slice(0,10),email="mus02-"+token+"@ibismuh.test",password=randomUUID()+"Aa1!";
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});
const page=await browser.newPage({viewport:{width:1440,height:960}}),req=page.request;
let worker:ChildProcess|null=null;
const evidence:Record<string,unknown>={scope:"Explicit fictional native original music library proof; actual worker and exact stored output; no new narration, video render or external providers.",chromium:browser.version(),token,samples:[]};
const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const save=()=>writeFile(path.join(out,"receipt.json"),JSON.stringify(evidence,null,2)+"\n");
async function json(method:string,url:string,data?:unknown){const r=await req.fetch(base+url,{method,data,timeout:120000});if(!r.ok())throw Error(method+" "+url+": "+r.status()+" "+(await r.text()).slice(0,300));return r.json();}
try{
 const reg=await json("POST","/api/auth/register",{name:"MUS02 fictional fixture",email,password});
 if(reg.verification?.url)await req.get(new URL(reg.verification.url,base).href,{maxRedirects:0});
 const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
 const writes:string[]=[];page.on("request",r=>{if(r.method()==="POST"&&(r.url().endsWith("/api/music")||r.url().endsWith("/api/music/original")))writes.push(r.url());});
 const beforeCount=await db.musicTrack.count({where:{organizationId:org}});
 await page.goto(base+"/#/music",{timeout:120000});
 const generate=page.getByLabel("Generate original music",{exact:true});
 await generate.waitFor({timeout:60000});
 await page.waitForFunction(()=>{const b=document.querySelector<HTMLButtonElement>("button[aria-label='Generate original music']");return !!b&&!b.disabled;},{},{timeout:60000});
 assert.equal(writes.length,0);assert.equal(await db.musicTrack.count({where:{organizationId:org}}),beforeCount);
 const env={...process.env,IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_CLAIM:"1",NODE_ENV:"development"};
 worker=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env,detached:true,stdio:["ignore","inherit","inherit"]});
 for(const c of [{mood:"documentary",energy:"medium",seed:20261228},{mood:"suspense",energy:"low",seed:20261229},{mood:"uplifting-ad",energy:"high",seed:20261230}]){
  await page.getByLabel("Original music composer").selectOption("studio-original-v2");await page.getByLabel("Original music mood").selectOption(c.mood);await page.getByLabel("Original music energy").selectOption(c.energy);await page.getByLabel("Original music duration").selectOption("15");await page.getByLabel("Original music seed").fill(String(c.seed));
  const generating=page.waitForResponse(r=>r.url().endsWith("/api/music/original")&&r.request().method()==="POST",{timeout:120000});await generate.click();const started=await generating;assert.ok(started.ok(),await started.text());
  const initial=(await started.json()).request;assert.ok(initial.recipeFingerprint&&initial.jobId);assert.equal(initial.controls.version,"studio-original-v2");
  const card=page.locator('[data-recipe-fingerprint="'+initial.recipeFingerprint+'"]');
  await card.getByRole("button",{name:"Approve original music to library"}).waitFor({timeout:180000});
  const state=(await json("GET","/api/music/original")).requests.find((r:{jobId:string})=>r.jobId===initial.jobId);
  assert.equal(state.status,"ready");assert.equal(state.controls.version,"studio-original-v2");assert.equal(state.durationSec,15);assert.ok(state.storageFingerprint&&state.auditionUrl);
  assert.equal((await json("GET","/api/music")).tracks.some((t:{id:string;isActive:boolean})=>t.id===state.trackId&&t.isActive),false);
  const response=await req.get(new URL(state.auditionUrl,base).href);assert.ok(response.ok(),await response.text());const bytes=await response.body();assert.equal(sha(bytes),state.storageFingerprint);
  const file=path.join(out,"MUS02-"+c.mood+".flac");await writeFile(file,bytes);
  const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file]).toString()),stream=probe.streams[0];
  assert.equal(probe.streams.length,1);assert.equal(stream.codec_name,"flac");assert.equal(stream.sample_rate,"48000");assert.equal(stream.channels,2);assert.equal(stream.time_base,"1/48000");assert.equal(Number(stream.duration_ts),720000);
  assert.ok(Math.abs(state.integratedLufs+16)<=2&&state.truePeakDbtp<=-1);
  const audio=card.getByLabel("Audition generated original music");
  await audio.evaluate(async(a:HTMLAudioElement)=>{a.preload="metadata";a.load();if(a.readyState<1)await new Promise<void>((resolve,reject)=>{a.addEventListener("loadedmetadata",()=>resolve(),{once:true});a.addEventListener("error",()=>reject(Error("Stored track cannot be decoded")),{once:true});setTimeout(()=>reject(Error("Metadata timeout")),20000);});});
  assert.ok(Math.abs(await audio.evaluate(a=>(a as HTMLAudioElement).duration)-15)<.1);
  const approving=page.waitForResponse(r=>r.url().endsWith("/api/music/original")&&r.request().method()==="POST",{timeout:120000});
  await card.getByRole("button",{name:"Approve original music to library"}).click();const approved=await approving;assert.ok(approved.ok(),await approved.text());
  const saved=(await approved.json()).request;assert.equal(saved.status,"approved");assert.equal(saved.controls.version,"studio-original-v2");assert.equal(saved.trackId,state.trackId);assert.equal(saved.storageFingerprint,state.storageFingerprint);
  assert.ok((await json("GET","/api/music")).tracks.some((t:{id:string;isActive:boolean})=>t.id===state.trackId&&t.isActive));
  (evidence.samples as unknown[]).push({version:"studio-original-v2",mood:c.mood,energy:c.energy,seed:c.seed,file,sha256:state.storageFingerprint,durationSec:state.durationSec,integratedLufs:state.integratedLufs,truePeakDbtp:state.truePeakDbtp,recipeFingerprint:state.recipeFingerprint,trackId:state.trackId});await save();
 }
 const created=await json("POST","/api/projects",{lane:"story",title:"Original music reuse proof",topic:"Fictional educational material",script:"A short fictional lesson.",voice:"kokoro:am_michael"});
 const native=await json("GET","/api/projects/"+created.project.id+"/music");assert.equal(native.selection.mode,"off");assert.equal(native.narrationReady,false);for(const sample of evidence.samples as {trackId:string}[])assert.ok(native.tracks.some((t:{id:string})=>t.id===sample.trackId));
 await page.reload();await page.getByText("Original music workshop",{exact:true}).waitFor({timeout:60000});
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:960});await generate.scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);await page.screenshot({path:path.join(out,"original-workshop-"+width+".png")});}
 assert.equal(writes.filter(u=>u.endsWith("/api/music")).length,0);assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
 evidence.nativeStory={musicMode:native.selection.mode,narrationReady:native.narrationReady,availableTracks:native.tracks.length};evidence.noAutomaticSeed=true;evidence.passes=true;await save();console.log("MUS02 native original music workshop PASS");
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
