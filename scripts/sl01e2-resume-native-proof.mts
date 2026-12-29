// Optional staged continuation of the disposable SL01E2 native proof.
// A private fictional browser session stays in /tmp, never in proof files.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {readFile,writeFile} from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
import {verifyDecodedAuthoredCaptionProgram} from "../src/lib/ibismuh/authored-slide-captions";
const {SL01E2_BASE_URL:base,SL01E2_EVIDENCE_DIR:out,SL01E2_CHROME:chrome,SL01E2_LOCAL_AUTH_STATE:auth,SL01E2_RETAINED_MP4:prior}=process.env;
assert.ok(base&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&out&&chrome&&auth?.startsWith("/tmp/")&&prior&&process.env.DATABASE_URL?.startsWith("file:/tmp/")&&process.env.NODE_ENV!=="production");
const recordPath=path.join(out,"receipt.json"),r=JSON.parse(await readFile(recordPath,"utf8"));assert.equal(r.prepareOnly,true);const id=r.videoId;assert.match(id,/^[a-zA-Z0-9_-]+$/);
const save=()=>writeFile(recordPath,JSON.stringify(r,null,2)+"\n");
const sha=(p:Uint8Array)=>createHash("sha256").update(p).digest("hex");
const run=(exe:string,args:string[])=>execFileSync(exe,args,{maxBuffer:128*1024*1024});
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});
const page=await browser.newPage({storageState:auth,viewport:{width:1440,height:960},acceptDownloads:true}),req=page.request;
const {db}=await import("../src/lib/db");
try{
 await page.goto(base+`/#/workspace/${id}`,{timeout:120000});await page.getByLabel("Authored local Slides workspace").waitFor({timeout:120000});
 const state=await req.get(base+`/api/videos/${id}/authored-slides`);assert.ok(state.ok(),await state.text());const review=await state.json();assert.equal(review.deck.version,5);assert.equal(review.deck.fingerprint,r.deck.fingerprint);
 const previewPath=path.join(out,"SL01E2-preview.mp4");
 if(process.argv.includes("--enqueue-final")){
  assert.ok(review.previewReadyIndices.includes(2));assert.equal(review.finalReady,false);
  await page.getByLabel("Select authored slide 2").click();await page.getByLabel("Actual selected slide preview").waitFor({timeout:60000});
  const preview=await req.get(base+`/api/videos/${id}/mp4?variant=scene-preview&n=2`);assert.ok(preview.ok());const bytes=await preview.body();await writeFile(previewPath,bytes);r.preview={sha256:sha(bytes),frames:240};
  await page.screenshot({path:path.join(out,"caption-preview.png")});
  const a=page.waitForResponse(x=>x.url().endsWith(`/api/videos/${id}/render`)&&x.request().method()==="POST");await page.getByLabel("Render authored narrated deck").click();const ack=await a;assert.ok(ack.ok(),await ack.text());r.finalEnqueued=true;await save();console.log("FINAL ENQUEUED",id);
 }else if(process.argv.includes("--download")){
  assert.equal(review.finalReady,true);assert.equal(r.finalEnqueued,true);await page.getByLabel("Completed authored deck video").waitFor({timeout:60000});
  const finalPath=path.join(out,"SL01E2-captioned-laptop-guide.mp4"),download=page.waitForEvent("download");await page.getByLabel("Download authored slide deck MP4").click();await (await download).saveAs(finalPath);
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);await page.screenshot({path:path.join(out,`ready-${width}.png`)});}
  const row=await db.video.findUniqueOrThrow({where:{id}}),art=JSON.parse(row.authoredSlideArtifactsJson??"{}");assert.ok(art.final);assert.equal(sha(await readFile(finalPath)),art.final.sha256);r.final=art.final;
  const probe=JSON.parse(run("ffprobe",["-v","error","-show_streams","-show_format","-of","json",finalPath]).toString()),v=probe.streams.find((s:{codec_type:string})=>s.codec_type==="video"),a=probe.streams.find((s:{codec_type:string})=>s.codec_type==="audio");assert.equal(probe.streams.length,2);assert.deepEqual([v.codec_name,v.width,v.height,v.avg_frame_rate,v.pix_fmt,a.codec_name,a.sample_rate,a.channels,Number(a.duration)],["h264",1920,1080,"30/1","yuv420p","aac","48000",2,60]);
  const times=JSON.parse(run("ffprobe",["-v","error","-select_streams","v","-show_entries","frame=best_effort_timestamp_time","-of","json",finalPath]).toString()).frames as {best_effort_timestamp_time:string}[];assert.deepEqual(times.map(f=>Math.round(Number(f.best_effort_timestamp_time)*30)),Array.from({length:1800},(_,i)=>i));
  const black=run("ffmpeg",["-v","error","-i",finalPath,"-vf","blackframe=amount=98:threshold=25,metadata=mode=print:file=-","-an","-f","null","-"]).toString();assert.ok(!black.includes("lavfi.blackframe.pblack"));
  const prefix="[1:v]trim=start_frame=240:end_frame=480,setpts=PTS-STARTPTS[b];[0:v]setpts=PTS-STARTPTS[a];[a][b]";
  for(const metric of ["psnr","ssim"])run("ffmpeg",["-v","error","-i",previewPath,"-i",finalPath,"-filter_complex_threads","1","-filter_complex",prefix+metric+"=stats_file="+path.join(out,metric+".txt"),"-frames:v","240","-f","null","-"]);
  const p=(await readFile(path.join(out,"psnr.txt"),"utf8")).trim().split("\n").map(x=>Number(x.match(/psnr_avg:([^ ]+)/)?.[1].replace("inf","Infinity"))),s=(await readFile(path.join(out,"ssim.txt"),"utf8")).trim().split("\n").map(x=>Number(x.match(/All:([^ ]+)/)?.[1]));assert.equal(p.length,240);assert.equal(s.length,240);assert.ok(Math.min(...p)>=40&&Math.min(...s)>=.995);r.parity={frames:240,minPSNRdB:Math.min(...p),minSSIM:Math.min(...s)};
  r.finalDecodedCaptions=await verifyDecodedAuthoredCaptionProgram(finalPath,path.join(out,"final-caption-mask-check"),r.caption.cues,{width:1920,height:1080},1800);
  const pcm=(file:string)=>run("ffmpeg",["-v","error","-i",file,"-map","0:a:0","-c:a","pcm_s16le","-f","s16le","-"]);const before=pcm(prior),after=pcm(finalPath);assert.equal(before.length,after.length);r.decodedAudio={priorSha:sha(before),newSha:sha(after),identical:before.equals(after),samplesPerChannel:after.length/4};assert.ok(before.equals(after),"Caption-only output decoded audio differs");
  const jobs=await db.job.findMany({where:{organizationId:row.organizationId},select:{kind:true,status:true,attempts:true,leaseToken:true,startedAt:true,endedAt:true}});assert.equal(jobs.length,2);assert.ok(jobs.every(j=>j.kind==="render"&&j.status==="done"));assert.equal(await db.usageRecord.count({where:{organizationId:row.organizationId}}),0);
  const original=await db.video.findUniqueOrThrow({where:{id:r.originalVideoId}});assert.deepEqual(JSON.parse(original.authoredSlideDeckJson??"{}"),r.originalDeck);assert.equal(original.hasVideo,false);
  r.jobs=jobs;r.paidUsageRecords=0;r.historicalFixturePreserved=true;r.actualRetainedE1Mp4Preserved=sha(await readFile(prior));r.providerSentinelNote="Prepared native UI sentinel counted calls before staged worker; fixture guards, no voice jobs or paid usage. Staged worker local-only; no claim of measured sentinel after its source process ended.";r.authenticatedNormalUI=true;r.passes=true;await save();console.log("SL01E2 STAGED NATIVE PROOF PASS");
 }else throw Error("Select --enqueue-final or --download");
}catch(e){r.passes=false;r.failure=String(e);await save();throw e;}finally{await browser.close();await db.$disconnect();}
