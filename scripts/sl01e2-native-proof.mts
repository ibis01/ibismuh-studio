// Run only on a disposable local Studio app + durable worker. A genuine
// canonical Slides creator revision journey. Source photo is documented CC0,
// not an actual seller's product. No external generation, speech or score.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import type { AuthoredSlidesState } from "../src/lib/ibismuh/authored-slides-contract";
import type { VideoDTO } from "../src/lib/ibismuh/types";
const base=process.env.SL01E2_BASE_URL,out=process.env.SL01E2_EVIDENCE_DIR,chrome=process.env.SL01E2_CHROME;
if(!base||!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!out||!chrome||process.env.NODE_ENV==="production"||!process.env.DATABASE_URL?.startsWith("file:")||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Explicit disposable local native proof required");
for(const line of (await readFile(".env","utf8")).split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
assert.equal(process.env.IBISMUH_STUDIO_EMAIL_MODE,"console");
const outDir:string=out;
assert.match(process.env.SL01E2_HEAD??"",/^[a-f0-9]{40}$/);assert.match(process.env.SL01E2_TREE??"",/^[a-f0-9]{40}$/);
assert.equal(execFileSync("git",["write-tree"],{encoding:"utf8"}).trim(),process.env.SL01E2_TREE);
assert.equal(execFileSync("git",["diff","--name-only"],{encoding:"utf8"}).trim(),"");
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER??"local","local");
await mkdir(outDir,{recursive:true});
const photo=process.env.SL01E2_PHOTO;
if(!photo)throw Error("Previously approved CC0 source file required");
const retained=process.env.SL01E2_RETAINED_RECEIPT,wav=process.env.SL01E2_RETAINED_WAV,oldVideo=process.env.SL01E2_RETAINED_MP4;assert.ok(retained&&wav&&oldVideo);
const originalPhotoSha="0ea082e426c36efaab6906e31f5216c15bb7e3262eaef182c8e2877058632175";
assert.equal(createHash("sha256").update(await readFile(photo)).digest("hex"),originalPhotoSha);
const {db}=await import("../src/lib/db");assert.equal(await db.video.count(),0);assert.equal(await db.providerCredential.count(),0);
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true}),req=page.request;
const token=randomUUID().slice(0,10),topic="How to choose a reliable business laptop",email="sl01e2-"+token+"@ibismuh.test",password=randomUUID()+"Aa1!";
let worker:ChildProcess|null=null,stub:Server|null=null,providerCalls=0;
const receipt:Record<string,unknown>={scope:"Actual canonical captioned V5 Slides creator revision, test-only reconstructed V4 measured candidate from exact retained E1 audio/receipt; fresh approval; 60s native captioned preview and export; no synthesis or music",head:process.env.SL01E2_HEAD,tree:process.env.SL01E2_TREE,chromium:browser.version()};
const sha=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const run=(exe:string,args:string[])=>execFileSync(exe,args,{maxBuffer:128*1024*1024});
const save=()=>writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2)+"\n");
const getState=async(id:string):Promise<AuthoredSlidesState>=>{const r=await req.get(base+`/api/videos/${id}/authored-slides`);assert.ok(r.ok(),await r.text());return r.json();};
async function waitReady(id:string,kind:"preview"|"final"){for(let i=0;i<2400;i++){const state=await getState(id);if(kind==="preview"?state.previewReadyIndices.includes(2):state.finalReady)return state;if(state.job?.status==="failed")throw Error(state.job.error??"Native render failed");await new Promise(r=>setTimeout(r,1500));}throw Error("Native queue proof timed out");}
function verifyVideo(file:string,frames:number,narrated=false){const p=JSON.parse(run("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file]).toString()),v=p.streams.find((x:{codec_type:string})=>x.codec_type==="video");assert.equal(p.streams.length,narrated?2:1);if(narrated){const a=p.streams.find((x:{codec_type:string})=>x.codec_type==="audio");assert.equal(a.codec_name,"aac");assert.equal(a.sample_rate,"48000");assert.equal(a.channels,2);assert.equal(Number(a.duration),60);}assert.equal(v.codec_name,"h264");assert.equal(v.width,1920);assert.equal(v.height,1080);assert.equal(v.pix_fmt,"yuv420p");assert.equal(v.avg_frame_rate,"30/1");const times=JSON.parse(run("ffprobe",["-v","error","-select_streams","v","-show_entries","frame=best_effort_timestamp_time","-of","json",file]).toString()).frames as {best_effort_timestamp_time:string}[];assert.deepEqual(times.map(f=>Math.round(Number(f.best_effort_timestamp_time)*30)),Array.from({length:frames},(_,i)=>i));const black=execFileSync("ffmpeg",["-v","error","-i",file,"-vf","blackframe=amount=98:threshold=25,metadata=mode=print:file=-","-an","-f","null","-"],{encoding:"utf8",maxBuffer:2*1024*1024});assert.ok(!black.includes("lavfi.blackframe.pblack"),"Unexpected black frame in authored deck");return {width:v.width,height:v.height,frames,durationSec:Number(p.format.duration),videoCodec:v.codec_name,audioStreams:narrated?1:0,blackFrames:0};}
receipt.source={title:"Laptop on a desk",creator:"Radek Grzybowski",license:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",sourcePage:"https://commons.wikimedia.org/wiki/File:Laptop_on_a_desk.jpg",originalPhotoSha,note:"Generic MacBook workspace, not HP model or actual seller inventory."};
const frames=(file:string)=>run("ffmpeg",["-v","error","-i",file,"-map","0:v:0","-f","framemd5","-"]).toString().split("\n").filter(l=>/^\d+,/.test(l)).map(l=>l.split(",").at(-1)?.trim());
async function samePreview(previewPath:string,finalPath:string,startFrame:number,count:number){
 const p=frames(previewPath),f=frames(finalPath).slice(startFrame,startFrame+count);
 assert.equal(p.length,count);assert.equal(f.length,count);
 const exact=p.filter((h,i)=>h===f[i]).length;
 if(exact===count)return {framesCompared:count,exactDecodedFrames:exact,minimumPSNRdB:"Infinity",minimumSSIM:1,passes:true};
 const filterPrefix=`[1:v]trim=start_frame=${startFrame}:end_frame=${startFrame+count},setpts=PTS-STARTPTS[b];[0:v]setpts=PTS-STARTPTS[a];[a][b]`;
 run("ffmpeg",["-v","error","-i",previewPath,"-i",finalPath,"-filter_complex_threads","1","-filter_complex",filterPrefix+"psnr=stats_file="+path.join(outDir,"psnr.txt"),"-frames:v",String(count),"-f","null","-"]);
 run("ffmpeg",["-v","error","-i",previewPath,"-i",finalPath,"-filter_complex_threads","1","-filter_complex",filterPrefix+"ssim=stats_file="+path.join(outDir,"ssim.txt"),"-frames:v",String(count),"-f","null","-"]);
 const psnr=(await readFile(path.join(outDir,"psnr.txt"),"utf8")).trim().split("\n").map(l=>Number(l.match(/psnr_avg:([^ ]+)/)?.[1].replace("inf","Infinity")));
 const ssim=(await readFile(path.join(outDir,"ssim.txt"),"utf8")).trim().split("\n").map(l=>Number(l.match(/All:([^ ]+)/)?.[1]));
 assert.equal(psnr.length,count);assert.equal(ssim.length,count);const minP=Math.min(...psnr),minS=Math.min(...ssim);
 return {framesCompared:count,exactDecodedFrames:exact,minimumPSNRdB:Number.isFinite(minP)?minP:"Infinity",minimumSSIM:minS,passes:minP>=40&&minS>=0.995};
}
async function downloadFinal(file:string){const download=page.getByLabel("Download authored slide deck MP4");await download.waitFor({timeout:60000});const downloading=page.waitForEvent("download");await download.click();await (await downloading).saveAs(file);}
async function renderFinal(id:string,file:string,n:number){
 const ack=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${id}/render`)&&r.request().method()==="POST");await page.getByLabel("Render authored narrated deck").click();const a=await ack;assert.ok(a.ok(),await a.text());await waitReady(id,"final");await downloadFinal(file);const result={...verifyVideo(file,n,true),sha256:sha(await readFile(file))};return result;
}
try{
 const reg=await req.post(base+"/api/auth/register",{data:{name:"SL01E2 fictional local proof",email,password}});assert.ok(reg.ok(),await reg.text());const a=await reg.json();if(a.verification?.url)await req.get(new URL(a.verification.url,base).href,{maxRedirects:0});
 const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
 const sentinel=createServer((_req,res)=>{providerCalls++;res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"This local sentinel must never be called"}));});stub=sentinel;await new Promise<void>(r=>sentinel.listen(0,"127.0.0.1",r));const localPort=(sentinel.address() as AddressInfo).port;
 const configured=await req.put(base+"/api/settings/ai",{data:{capability:"chat",provider:"openai",model:"sl01e2-never-call",baseUrl:`http://127.0.0.1:${localPort}`,apiKey:"fictional-local-key-not-real"}});assert.ok(configured.ok(),await configured.text());
 await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click({timeout:60000});await page.getByLabel("Build authored silent deck").click();await page.getByLabel("Authored deck title").fill(topic);
 // One coherent buyer guide, factual generic advice; never claims an actual unit or price.
 await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 const content=[
 ["photo","Choose a laptop that lasts",8,"A reliable business laptop starts with your work, not the logo or price.",[]],
 ["steps","Know what you need",8,"List your daily applications, video meetings, and travel needs before comparing laptops.",["Everyday applications","Video meetings","Portability"]],
 ["steps","Check the processor",8,"Compare the exact processor model and generation. A familiar brand name alone tells little.",["Exact model","Generation","Workload"]],
 ["steps","Memory and storage",8,"Check installed memory and storage capacity, plus whether upgrades are possible on that unit.",["Installed memory","SSD capacity","Upgrade options"]],
 ["steps","Inspect the display and keys",7,"Test the screen, keyboard, touchpad and ports. Look for damage or intermittent faults.",["Display","Keyboard and touchpad","Ports"]],
 ["steps","Check battery and charging",7,"Ask for a battery health report. Test charging and confirm a compatible charger.",["Battery health","Charging test","Compatible charger"]],
 ["steps","Verify the actual unit",7,"Confirm the configuration, condition, return terms and any warranty in writing before paying.",["Configuration","Condition","Written terms"]],
 ["statement","Choose with confidence",7,"Compare the evidence, not the sales pitch. Choose the laptop that fits your needs.",[]],
 ] as const;
 for(const [i,[layout,headline,seconds,narration,steps]] of content.entries()){
  const n=i+1;await page.getByLabel(`Slide ${n} design`).selectOption(layout);
  await page.getByLabel(`Slide ${n} headline`).fill(headline);
  await page.getByLabel(`Slide ${n} duration seconds`).selectOption(String(seconds));
  await page.getByLabel(`Slide ${n} narration`).fill(narration);
  for(const [j,label] of steps.entries())await page.getByLabel(`Slide ${n} step ${j+1}`).fill(label);
 }
 await page.getByLabel("Choose image for slide 1").click();await page.getByLabel("Slide 1 photo file").setInputFiles(photo);
 await page.getByLabel("Slide 1 photo rights",{exact:true}).selectOption("cc0");await page.getByLabel("Slide 1 photo creator").fill("Radek Grzybowski");await page.getByLabel("Slide 1 photo source").fill("https://commons.wikimedia.org/wiki/File:Laptop_on_a_desk.jpg");await page.getByLabel("Slide 1 photo rights attestation").check();
 const uploading=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");await page.getByLabel("Upload photo for slide 1").click();const uploaded=await uploading;assert.ok(uploaded.ok(),await uploaded.text());const {asset}=await uploaded.json();const actualAsset=await req.get(base+asset.previewUrl);assert.ok(actualAsset.ok());assert.equal(sha(await actualAsset.body()),asset.contentHash);receipt.asset=asset;
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);}
 await page.setViewportSize({width:1440,height:960});
 const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored narrated deck").click();const created=await creating;assert.ok(created.ok(),await created.text());const original:VideoDTO=(await created.json()).video;assert.equal(original.authoredSlideDeck?.version,4);assert.equal(original.hasVideo,false);assert.equal(await db.job.count({where:{organizationId:org}}),0);receipt.originalVideoId=original.id;receipt.originalDeck=original.authoredSlideDeck;await save();
 // This intentionally constructs a new isolated fixture candidate, not an
 // original production DB/job or an import endpoint. Exact E1 WAV+receipt retained.
 execFileSync(process.execPath,["--import","tsx","scripts/sl01e2-restore-narration-fixture.mts"],{env:{...process.env,SL01E2_FIXTURE_RESTORE:"1",SL01E2_FIXTURE_VIDEO_ID:original.id,SL01E2_RETAINED_RECEIPT:retained,SL01E2_RETAINED_WAV:wav},stdio:"inherit"});
 await page.reload({timeout:120000});await page.getByLabel("Authored local Slides workspace").waitFor({timeout:120000});
 const narrationUrl=(id:string)=>base+`/api/videos/${id}/authored-slides/narration`;
 let nr=await req.get(narrationUrl(original.id));assert.ok(nr.ok(),await nr.text());const candidate=await nr.json();assert.ok(candidate.narration);assert.equal(candidate.narration.approved,false);
 const originalReceipt=JSON.parse(await readFile(retained,"utf8"));assert.deepEqual(candidate.narration.receipt,originalReceipt.narration.receipt);assert.deepEqual(candidate.narration.rows,originalReceipt.narration.rows);
 const audition=await req.get(new URL(candidate.narration.audioUrl,base).href);assert.ok(audition.ok());assert.equal(sha(await audition.body()),sha(await readFile(wav)));receipt.originalCandidate=candidate.narration;await save();
 await page.getByLabel("Approve measured narration").click({timeout:120000});
 await page.getByText("Approved",{exact:true}).waitFor({timeout:60000});
 await page.getByLabel("Edit current deck").click({timeout:60000});assert.equal(await page.getByLabel("Burn measured captions").isChecked(),false);await page.getByLabel("Burn measured captions").check();
 const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");await page.getByLabel("Save new deck version").click();const saved=await saving;assert.ok(saved.ok(),await saved.text());const video:VideoDTO=(await saved.json()).video;assert.equal(video.authoredSlideDeck?.version,5);assert.notEqual(video.id,original.id);receipt.videoId=video.id;receipt.deck=video.authoredSlideDeck;
 assert.equal(await db.job.count({where:{organizationId:org}}),0);await page.getByText("Approved · reused",{exact:true}).waitFor({timeout:120000});nr=await req.get(narrationUrl(video.id));assert.ok(nr.ok(),await nr.text());const narrationState=await nr.json();assert.equal(narrationState.narration.approved,true);assert.equal(narrationState.narration.inheritedFromVideoId,original.id);assert.deepEqual(narrationState.narration.receipt,originalReceipt.narration.receipt);assert.deepEqual(narrationState.narration.rows,originalReceipt.narration.rows);
 const cap=narrationState.captions;assert.ok(cap);const words=(s:string)=>s.trim().split(/\s+/);assert.deepEqual(words(cap.cues.map((c:{text:string})=>c.text).join(" ")),words(originalReceipt.deck.rows.map((r:{narration:string})=>r.narration).join(" ")));assert.ok(cap.cues.every((c:{text:string})=>c.text.split("\n").length<=2));const srt=await req.get(new URL(cap.srtUrl,base).href);assert.ok(srt.ok(),await srt.text());await writeFile(path.join(out,"SL01E2-measured-captions.srt"),await srt.body());receipt.caption=cap;receipt.narration=narrationState.narration;await page.screenshot({path:path.join(out,"caption-review.png")});await save();
 if(process.argv.includes("--prepare-only")){
  await page.getByLabel("Select authored slide 2").click();const ack=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${video.id}/authored-slides`)&&r.request().method()==="POST");await page.getByLabel("Preview selected authored slide").click();assert.ok((await ack).ok());
  const statePath=process.env.SL01E2_LOCAL_AUTH_STATE;assert.ok(statePath?.startsWith("/tmp/"));await page.context().storageState({path:statePath});receipt.prepareOnly=true;receipt.providerCalls=providerCalls;await save();console.log("SL01E2 PREPARED",video.id);process.exitCode=0;
 }else{
 worker=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env:{...process.env,IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_CLAIM:"1"},detached:true,stdio:["ignore","inherit","inherit"]});
 await page.getByLabel("Select authored slide 2").click();const previewAck=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${video.id}/authored-slides`)&&r.request().method()==="POST");await page.getByLabel("Preview selected authored slide").click();assert.ok((await previewAck).ok());await waitReady(video.id,"preview");
 const preview=await req.get(base+`/api/videos/${video.id}/mp4?variant=scene-preview&n=2`);assert.ok(preview.ok());const previewPath=path.join(out,"SL01E2-preview.mp4");await writeFile(previewPath,await preview.body());receipt.preview={...verifyVideo(previewPath,240),sha256:sha(await readFile(previewPath))};await save();
 const finalPath=path.join(out,"SL01E2-captioned-laptop-guide.mp4");receipt.final=await renderFinal(video.id,finalPath,1800);receipt.parity=await samePreview(previewPath,finalPath,240,240);assert.ok((receipt.parity as {passes:boolean}).passes);const {verifyDecodedAuthoredCaptionProgram}=await import("../src/lib/ibismuh/authored-slide-captions");receipt.finalDecodedCaptions=await verifyDecodedAuthoredCaptionProgram(finalPath,path.join(out,"final-caption-mask-check"),cap.cues,{width:1920,height:1080},1800);await save();
 const pcm=(file:string)=>run("ffmpeg",["-v","error","-i",file,"-map","0:a:0","-c:a","pcm_s16le","-f","s16le","-"]);const prior=pcm(oldVideo),next=pcm(finalPath);assert.equal(prior.length,next.length);receipt.decodedAudio={priorSha:sha(prior),newSha:sha(next),identical:prior.equals(next),samplesPerChannel:next.length/4};assert.ok(prior.equals(next),"Caption-only export audio differs from retained E1");
 const jobs=await db.job.findMany({where:{organizationId:org},select:{kind:true,status:true,createdAt:true,startedAt:true,endedAt:true}});assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.kind==="render"&&j.status==="done"));assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);assert.equal(providerCalls,0);
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.screenshot({path:path.join(out,`ready-${width}.png`)});}
 const old=await db.video.findUniqueOrThrow({where:{id:original.id}});assert.equal(old.authoredSlideDeckJson,JSON.stringify(original.authoredSlideDeck));assert.equal(old.hasVideo,false);receipt.historicalFixturePreserved=true;
 receipt.jobs=jobs;receipt.providerCalls=providerCalls;receipt.paidUsageRecords=0;receipt.passes=true;await save();console.log("SL01E2 native creator PASS");}
}catch(err){receipt.passes=false;receipt.failure=String(err);await save();throw err;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}if(stub){const server=stub;await new Promise<void>(r=>server.close(()=>r()));}await browser.close();await db.$disconnect();}
