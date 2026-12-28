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
const base=process.env.SL01D_BASE_URL,out=process.env.SL01D_EVIDENCE_DIR,chrome=process.env.SL01D_CHROME;
if(!base||!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!out||!chrome||process.env.NODE_ENV==="production"||!process.env.DATABASE_URL?.startsWith("file:")||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3")throw Error("Explicit disposable local native proof required");
for(const line of (await readFile(".env","utf8")).split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
assert.equal(process.env.IBISMUH_STUDIO_EMAIL_MODE,"console");
const outDir:string=out;
assert.match(process.env.SL01D_HEAD??"",/^[a-f0-9]{40}$/);assert.match(process.env.SL01D_TREE??"",/^[a-f0-9]{40}$/);
assert.equal(execFileSync("git",["write-tree"],{encoding:"utf8"}).trim(),process.env.SL01D_TREE);
assert.equal(execFileSync("git",["diff","--name-only"],{encoding:"utf8"}).trim(),"");
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER??"local","local");
await mkdir(outDir,{recursive:true});
const photo=process.env.SL01D_PHOTO;
if(!photo)throw Error("Previously approved CC0 source file required");
const originalPhotoSha="0ea082e426c36efaab6906e31f5216c15bb7e3262eaef182c8e2877058632175";
assert.equal(createHash("sha256").update(await readFile(photo)).digest("hex"),originalPhotoSha);
const {db}=await import("../src/lib/db");assert.equal(await db.video.count(),0);assert.equal(await db.providerCredential.count(),0);
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true}),req=page.request;
const token=randomUUID().slice(0,10),topic="Everyday laptop guide",email="sl01d-"+token+"@ibismuh.test",password=randomUUID()+"Aa1!";
let worker:ChildProcess|null=null,stub:Server|null=null,providerCalls=0;
const receipt:Record<string,unknown>={scope:"Actual canonical Slides original and append-only edited version, native portrait photo layouts, selected revised preview, full exports, prior byte-preservation, no narration/music or paid provider",head:process.env.SL01D_HEAD,tree:process.env.SL01D_TREE,chromium:browser.version()};
const sha=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const run=(exe:string,args:string[])=>execFileSync(exe,args,{maxBuffer:128*1024*1024});
const save=()=>writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2)+"\n");
const getState=async(id:string):Promise<AuthoredSlidesState>=>{const r=await req.get(base+`/api/videos/${id}/authored-slides`);assert.ok(r.ok(),await r.text());return r.json();};
async function waitReady(id:string,kind:"preview"|"final"){for(let i=0;i<1000;i++){const state=await getState(id);if(kind==="preview"?state.previewReadyIndices.includes(2):state.finalReady)return state;if(state.job?.status==="failed")throw Error(state.job.error??"Native render failed");await new Promise(r=>setTimeout(r,1500));}throw Error("Native queue proof timed out");}
function verifyVideo(file:string,frames:number){const p=JSON.parse(run("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file]).toString()),v=p.streams.find((x:{codec_type:string})=>x.codec_type==="video");assert.equal(p.streams.length,1);assert.equal(v.codec_name,"h264");assert.equal(v.width,1080);assert.equal(v.height,1920);assert.equal(v.pix_fmt,"yuv420p");assert.equal(v.avg_frame_rate,"30/1");const times=JSON.parse(run("ffprobe",["-v","error","-select_streams","v","-show_entries","frame=best_effort_timestamp_time","-of","json",file]).toString()).frames as {best_effort_timestamp_time:string}[];assert.deepEqual(times.map(f=>Math.round(Number(f.best_effort_timestamp_time)*30)),Array.from({length:frames},(_,i)=>i));const black=execFileSync("ffmpeg",["-v","error","-i",file,"-vf","blackframe=amount=98:threshold=25,metadata=mode=print:file=-","-an","-f","null","-"],{encoding:"utf8",maxBuffer:2*1024*1024});assert.ok(!black.includes("lavfi.blackframe.pblack"),"Unexpected black frame in authored deck");return {width:v.width,height:v.height,frames,durationSec:Number(p.format.duration),videoCodec:v.codec_name,audioStreams:0,blackFrames:0};}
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
 const ack=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${id}/render`)&&r.request().method()==="POST");await page.getByLabel("Render authored silent deck").click();const a=await ack;assert.ok(a.ok(),await a.text());await waitReady(id,"final");await downloadFinal(file);const result={...verifyVideo(file,n),sha256:sha(await readFile(file))};return result;
}
try{
 const reg=await req.post(base+"/api/auth/register",{data:{name:"SL01D fictional local proof",email,password}});assert.ok(reg.ok(),await reg.text());const a=await reg.json();if(a.verification?.url)await req.get(new URL(a.verification.url,base).href,{maxRedirects:0});
 const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
 const sentinel=createServer((_req,res)=>{providerCalls++;res.writeHead(503,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"This local sentinel must never be called"}));});stub=sentinel;await new Promise<void>(r=>sentinel.listen(0,"127.0.0.1",r));const localPort=(sentinel.address() as AddressInfo).port;
 const configured=await req.put(base+"/api/settings/ai",{data:{capability:"chat",provider:"openai",model:"sl01d-never-call",baseUrl:`http://127.0.0.1:${localPort}`,apiKey:"fictional-local-key-not-real"}});assert.ok(configured.ok(),await configured.text());
 await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click({timeout:60000});await page.getByLabel("Build authored silent deck").click();await page.getByLabel("Authored deck title").fill(topic);
 // Deliberately plain original with CTA before the useful information.
 await page.getByLabel("Slide 1 design").selectOption("photo");await page.getByLabel("Slide 1 headline").fill("Laptop");await page.getByLabel("Slide 1 duration seconds").selectOption("2");
 await page.getByLabel("Choose image for slide 1").click();await page.getByLabel("Slide 1 photo file").setInputFiles(photo);
 await page.getByLabel("Slide 1 photo rights",{exact:true}).selectOption("cc0");await page.getByLabel("Slide 1 photo creator").fill("Radek Grzybowski");await page.getByLabel("Slide 1 photo source").fill("https://commons.wikimedia.org/wiki/File:Laptop_on_a_desk.jpg");
 await page.getByLabel("Slide 1 photo rights attestation").check();
 const uploading=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");await page.getByLabel("Upload photo for slide 1").click();const uploaded=await uploading;assert.ok(uploaded.ok(),await uploaded.text());const {asset}=await uploaded.json();const actualAsset=await req.get(base+asset.previewUrl);assert.ok(actualAsset.ok());assert.equal(sha(await actualAsset.body()),asset.contentHash);assert.equal(asset.width,3165);assert.equal(asset.height,2334);receipt.asset=asset;
 await page.getByLabel("Slide 2 design").selectOption("statement");await page.getByLabel("Slide 2 headline").fill("Ask for price");await page.getByLabel("Slide 2 duration seconds").selectOption("2");
 await page.getByLabel("Slide 3 design").selectOption("steps");await page.getByLabel("Slide 3 headline").fill("Features");await page.getByLabel("Slide 3 duration seconds").selectOption("2");
 for(const [i,label] of ["Inspect","Choose","Review"].entries())await page.getByLabel(`Slide 3 step ${i+1}`).fill(label);
 const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored silent deck").click();const created=await creating;assert.ok(created.ok(),await created.text());const original:VideoDTO=(await created.json()).video;assert.ok(original.authoredSlideDeck);assert.equal(original.hasVideo,false);assert.equal(await db.job.count({where:{organizationId:org}}),0);receipt.originalVideoId=original.id;receipt.originalDeck=original.authoredSlideDeck;await save();
 worker=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env:{...process.env,IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_CLAIM:"1"},detached:true,stdio:["ignore","inherit","inherit"]});
 await page.getByLabel("Authored local Slides workspace").waitFor({timeout:60000});const originalPath=path.join(out,"SL01D-original-v1.mp4");receipt.originalMedia=await renderFinal(original.id,originalPath,180);
 const originalBefore=await db.video.findUniqueOrThrow({where:{id:original.id}});await page.screenshot({path:path.join(out,"original-ready.png")});await save();
 // Real editor save operation: existing approved asset, new content, longer
 // hero/feature, move CTA to end, add the actual photo to feature.
 await page.getByLabel("Edit current deck").click({timeout:60000});
 assert.equal(await page.getByLabel("Slide 1 headline").inputValue(),"Laptop");assert.equal(await page.getByLabel("Save new deck version").isDisabled(),true);
 await page.getByLabel("Slide 1 headline").fill("Find your everyday laptop");await page.getByLabel("Slide 1 duration seconds").selectOption("3");
 await page.getByLabel("Move slide 3 up").click();assert.equal(await page.getByLabel("Slide 2 headline").inputValue(),"Features");await page.getByLabel("Slide 2 headline").fill("Choose with confidence");await page.getByLabel("Slide 2 duration seconds").selectOption("3");
 for(const [i,label] of ["Inspect keyboard and display","Confirm RAM and storage","Check actual device condition"].entries())await page.getByLabel(`Slide 2 step ${i+1}`).fill(label);
 await page.getByLabel("Choose image for slide 2").click();await page.getByLabel(`Select image ${asset.assetId} for slide 2`).click();await page.getByLabel("Slide 2 image fit").selectOption("cover");
 await page.getByLabel("Slide 3 headline").fill("Ask for configuration and price");
 for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:844});await page.getByText("Edit a new version",{exact:true}).scrollIntoViewIfNeeded();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.screenshot({path:path.join(out,`creator-edit-${width}.png`)});}
 await page.setViewportSize({width:1440,height:960});const beforeSaveJobs=await db.job.count({where:{organizationId:org}});
 const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");await page.getByLabel("Save new deck version").click();const saved=await saving;assert.ok(saved.ok(),await saved.text());const revised:VideoDTO=(await saved.json()).video;assert.ok(revised.authoredSlideDeck);assert.notEqual(revised.id,original.id);assert.notEqual(revised.authoredSlideDeck.fingerprint,original.authoredSlideDeck.fingerprint);assert.deepEqual(revised.authoredSlideDeck.rows.map(r=>[r.spec.layout,r.spec.headline,r.durationMs]),[["photo","Find your everyday laptop",3000],["steps","Choose with confidence",3000],["statement","Ask for configuration and price",2000]]);
 assert.equal(revised.authoredSlideDeck.version,3);assert.equal(revised.authoredSlideDeck.rows[1].image?.assetId,asset.assetId);assert.equal(revised.authoredSlideDeck.rows[1].image?.fit,"cover");assert.equal(await db.job.count({where:{organizationId:org}}),beforeSaveJobs);assert.equal((await getState(revised.id)).job,null);receipt.revisedVideoId=revised.id;receipt.revisedDeck=revised.authoredSlideDeck;receipt.saveDidNotRender=true;
 await page.waitForFunction(id=>document.querySelector<HTMLSelectElement>('select[aria-label="Deck version"]')?.value===id,revised.id,{timeout:60000});await page.getByLabel("Select authored slide 2").click();const previewAck=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${revised.id}/authored-slides`)&&r.request().method()==="POST");await page.getByLabel("Preview selected authored slide").click();const pa=await previewAck;assert.ok(pa.ok(),await pa.text());await waitReady(revised.id,"preview");await page.getByLabel("Actual selected slide preview").waitFor({timeout:60000});
 const preview=await req.get(base+`/api/videos/${revised.id}/mp4?variant=scene-preview&n=2`);assert.ok(preview.ok());const previewPath=path.join(out,"SL01D-revised-feature-preview.mp4");await writeFile(previewPath,await preview.body());receipt.preview={...verifyVideo(previewPath,90),sha256:sha(await readFile(previewPath))};await page.screenshot({path:path.join(out,"revised-preview.png")});await save();
 // Explicit native approval/render, not automatic from saving or auditioning.
 const finalPath=path.join(out,"SL01D-revised-v2.mp4");receipt.revisedMedia=await renderFinal(revised.id,finalPath,240);
 receipt.parity=await samePreview(previewPath,finalPath,90,90);await save();assert.ok((receipt.parity as {passes:boolean}).passes);
 // Navigate to prior version through ordinary version control; old MP4 bytes
 // and persistently approved deck/receipt remain bit-for-bit unchanged.
 await page.getByLabel("Deck version").selectOption(original.id);await page.getByText("· Previous version",{exact:true}).waitFor({timeout:60000});await page.getByLabel("Completed authored deck video").waitFor({timeout:60000});assert.equal(await page.getByLabel("Edit current deck").count(),0);assert.equal(await page.getByLabel("Render authored silent deck").isDisabled(),true);
 const redownloadPath=path.join(out,"old-redownload.mp4");await downloadFinal(redownloadPath);assert.equal(sha(await readFile(redownloadPath)),sha(await readFile(originalPath)));
 const originalAfter=await db.video.findUniqueOrThrow({where:{id:original.id}});assert.equal(originalAfter.authoredSlideDeckJson,originalBefore.authoredSlideDeckJson);assert.equal(originalAfter.authoredSlideArtifactsJson,originalBefore.authoredSlideArtifactsJson);receipt.priorBytesPreserved=true;await page.screenshot({path:path.join(out,"old-version-reviewed.png")});
 await page.getByLabel("Deck version").selectOption(revised.id);await page.getByText("· Current version",{exact:true}).waitFor({timeout:60000});await page.getByLabel("Completed authored deck video").waitFor({timeout:60000});
 for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.screenshot({path:path.join(out,`revised-ready-${width}.png`)});}
 const list=await req.get(base+"/api/videos?status=all");assert.ok(list.ok());const {videos}=await list.json();assert.deepEqual(videos.map((v:VideoDTO)=>v.id),[revised.id]);receipt.singleLibraryProject=true;
 for(let i=0;i<60&&await db.job.count({where:{organizationId:org,status:{not:"done"}}});i++)await new Promise(r=>setTimeout(r,500));
 const jobs=await db.job.findMany({where:{organizationId:org},select:{kind:true,status:true,entityId:true,createdAt:true,startedAt:true,endedAt:true}});assert.equal(jobs.length,3);assert.ok(jobs.every(j=>j.kind==="render"&&j.status==="done"));assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);assert.equal(providerCalls,0);assert.equal(await db.mediaAsset.count({where:{organizationId:org}}),1);
 receipt.jobs=jobs.map(j=>({kind:j.kind,status:j.status,version:j.entityId===original.id?1:2,queueWaitMs:j.startedAt?j.startedAt.getTime()-j.createdAt.getTime():null,workerElapsedMs:j.startedAt&&j.endedAt?j.endedAt.getTime()-j.startedAt.getTime():null}));receipt.providerCalls=providerCalls;receipt.paidUsageRecords=0;receipt.responsiveWidths=[1440,768,390,320];receipt.passes=true;await save();console.log("SL01D native creator revision PASS");
}catch(err){receipt.passes=false;receipt.failure=String(err);await save();throw err;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}if(stub){const server=stub;await new Promise<void>(r=>server.close(()=>r()));}await browser.close();await db.$disconnect();}
