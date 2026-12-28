// Explicit local-only native Classic foundation proof. Prior authorized
// public-domain source photos are preloaded into a fictional catalog; the
// ordinary browser handles project creation, planning, local narration,
// review, binding, durable render and private download. One explicit rights-verified original V3 bed, no external music or paid API.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync, spawn, spawnSync, type ChildProcess } from "node:child_process";
import { mkdir,readFile,writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
const base=process.env.CAP01_BASE_URL, out=process.env.CAP01_EVIDENCE_DIR, chrome=process.env.CAP01_CHROME, input=process.env.CAP01_SOURCE_DIR, manifest=process.env.CAP01_MOTION_MANIFEST, archiveManifest=process.env.CAP01_ARCHIVE_MANIFEST;
if(!base||!/^http:\/\/127\.0\.0\.1:\d+$/.test(base)||!out||!chrome||!input||!manifest||!archiveManifest||process.env.NODE_ENV==="production")throw Error("Explicit local fictional server and authorized source paths required");
for(const line of (await readFile(".env","utf8")).split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
if(!process.env.DATABASE_URL?.startsWith("file:")||process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="s3"||!process.env.IBISMUH_LOCAL_TTS_PYTHON||!process.env.IBISMUH_LOCAL_TTS_MODEL_DIR)throw Error("Disposable SQLite, local file storage and provisioned offline voice required");
await mkdir(out,{recursive:true});
const {validateClassicMeasuredCaptionCues,classicCaptionFrameInterval,classicCaptionProgramFrames}=await import("../src/lib/ibismuh/classic-measured-captions"),{storyCaptionLayout}=await import("../src/lib/ibismuh/story-caption-style"),{renderStoryCaptionPng}=await import("../src/lib/ibismuh/story-caption-overlay");
const {db}=await import("../src/lib/db"),storage=await import("../src/lib/ibismuh/storage"),{localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts"),{safeAssetPath}=await import("../src/lib/ibismuh/dto-mappers");
assert.equal(await db.providerCredential.count(),0);
const token=randomUUID().slice(0,10),title="Classic: How bridge inspection supports maintenance "+token,email="cap01-"+token+"@ibismuh.test",password=randomUUID()+"Aa1!";
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]});
const page=await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true}),req=page.request;
const evidence:Record<string,unknown>={scope:"Actual opted-in Classic production on prior approved public-domain still images, fresh native measured Piper Joe narration and explicitly approved original V3 single background bed. No external music, no paid provider, Complete measured-sentence, proportional-word captions, with actual decoded cue verification.",chromium:browser.version()};
const save=()=>writeFile(path.join(out,"receipt.json"),JSON.stringify(evidence,null,2)+"\n");
const sha=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const run=(tool:string,args:string[])=>execFileSync(tool,args,{maxBuffer:128*1024*1024});
const probe=(file:string)=>JSON.parse(run("ffprobe",["-v","error","-show_streams","-show_format","-of","json",file]).toString());
async function json(method:string,url:string,data?:unknown){const r=await req.fetch(base+url,{method,data,timeout:180000});if(!r.ok())throw Error(method+" "+url+": "+r.status()+" "+(await r.text()).slice(0,300));return r.json();}
let worker:ChildProcess|null=null;
try {
 const account=await json("POST","/api/auth/register",{name:"CAP01 fictional fixture",email,password});
 if(account.verification?.url)await req.get(new URL(account.verification.url,base).href,{maxRedirects:0});
 const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
 const prior=JSON.parse(await readFile(manifest,"utf8")),archive=JSON.parse(await readFile(archiveManifest,"utf8"));
 type Source={scene:number;file:string;kind:string;sourcePageUrl:string;sourceUrl:string;license:string;licenseUrl:string;creator:string;checksum:string;width:number;height:number};
 const sources:Source[]=[...prior.sourceIdentity.filter((a:Source)=>[16,17].includes(a.scene)),archive.find((a:Source)=>a.scene===19)];
 assert.deepEqual(sources.map(a=>a.checksum),["06f1c4b845a219b5690f2e977a89ab6af37177863f7f58edfd97a70a17d7b0c6","78a4aa42471682a0527e6be746f4dcf9942b262810c18a6092c058b78600edfe","f7d78dfe060b8b636de3a36301d123ae0bf35be3783296effefca2ac4936d6f3"]);
 const ids:string[]=[];
 const narration=[
  "Once a bridge enters service, engineers regularly inspect its visible components and record signs of corrosion, damage, deformation or other changes, because observations gathered in the field help them understand the condition of the structure.",
  "Their inspection reports preserve the location and nature of each observation so subsequent visits can compare conditions over time and distinguish a longstanding imperfection from a change that needs further investigation.",
  "The historic photograph of maintenance on the Sydney Harbour Bridge in 1945 reminds us that completed bridges still require care, and that inspection, accurate records and planned maintenance remain essential parts of their long service life."
 ];
 const subjects=[["bridge","engineers","inspection","components","condition","structure","damage","corrosion","observations"],["bridge","engineers","inspection","reports","location","observations","conditions","investigation"],["Sydney","Harbour","Bridge","maintenance","historic","photograph","1945","structure","records"]];
 const actions=[["inspect","record","observation","visible"],["record","compare","inspect","investigation"],["maintenance","work","care","inspect"]];
 for(const [i,a] of sources.entries()){
  assert.equal(a.kind,"image");const bytes=await readFile(path.join(input,a.file));assert.equal(sha(bytes),a.checksum);
  const v=probe(path.join(input,a.file)).streams[0];assert.equal(v.width,a.width);assert.equal(v.height,a.height);
  const key=`mus04b/${token}/source-${a.scene}.jpg`,thumb=`mus04b/${token}/thumb-${a.scene}.jpg`,thumbPath=path.join(out,`thumb-${a.scene}.jpg`);
  run("ffmpeg",["-y","-v","error","-i",path.join(input,a.file),"-vf","scale=480:-2","-frames:v","1","-threads","1",thumbPath]);
  await storage.put(key,bytes,{system:true});await storage.put(thumb,await readFile(thumbPath),{system:true});
  const row=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"fixture-authorized-source",providerAssetId:`${token}-${a.scene}`,sourcePageUrl:a.sourcePageUrl,storageKey:key,contentHash:a.checksum,bytes:bytes.length,width:a.width,height:a.height,licenseLabel:a.license,licenseUrl:a.licenseUrl,attributionRequired:false,attributionText:a.creator,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum:a.checksum,thumbnailKey:thumb,sourceIdentity:a.sourceUrl,verifiedDimensions:[a.width,a.height]}),requestJson:JSON.stringify({subject:subjects[i],action:actions[i],focalRegion:i===0?"lower-right":i===1?"lower-left":"center",thumbnailKey:thumb,faceStatus:"unknown"})}});
  ids.push(row.id);
 }
 evidence.sourceCredits=sources.map(({scene,file,sourcePageUrl,sourceUrl,license,licenseUrl,creator,checksum,width,height})=>({scene,file,sourcePageUrl,sourceUrl,license,licenseUrl,creator,checksum,width,height}));
 const script=narration.join("\n\n");
 await page.goto(base+"/studio",{timeout:120000});await page.getByRole("button",{name:"New project"}).click();const dialog=page.getByRole("dialog",{name:"New project"});
 await dialog.getByLabel("Title",{exact:true}).fill(title);await dialog.getByLabel("Topic — required").fill("Bridge inspection records and maintenance");await dialog.getByLabel("Script — optional").fill(script);
 await dialog.getByLabel("Voice",{exact:true}).click();await page.getByRole("option",{name:/Piper Joe/}).click();
 const creation=page.waitForResponse(r=>r.url().endsWith("/api/projects")&&r.request().method()==="POST");await dialog.getByRole("button",{name:"Create project"}).click();const createdResponse=await creation;assert.ok(createdResponse.ok(),await createdResponse.text());
 const created=await createdResponse.json();assert.equal(created.project.lane,"classic");assert.equal(created.project.voice,"piper:en_US-joe-medium");const route="/api/projects/"+created.project.id;
 await page.getByLabel(`Open project ${title}`).click({timeout:60000});
 await page.getByRole("tab",{name:"Brief"}).click();
 const compileButton=page.getByLabel("Compile local narration plan",{exact:true});await compileButton.waitFor({timeout:60000});
 await page.waitForFunction(()=>{const b=document.querySelector<HTMLButtonElement>('button[aria-label="Compile local narration plan"]');return !!b&&!b.disabled;},{},{timeout:60000});
 const [compiledResponse]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(route+"/plan")&&r.request().method()==="POST",{timeout:180000}),compileButton.click()]);assert.ok(compiledResponse.ok(),await compiledResponse.text());
 const compiled=(await compiledResponse.json()).planRevision;assert.equal(compiled.plannerMeta.llmPass,"skipped");assert.deepEqual(compiled.laneScenes.map((b:{narration:string})=>b.narration),narration);
 await page.getByRole("tab",{name:"Pipeline"}).click();
 const measuring=page.waitForResponse(r=>r.url().endsWith(route+"/narration")&&r.request().method()==="POST",{timeout:180000});await page.getByLabel("Generate local narration audio").click();const measuredReply=await measuring;assert.ok(measuredReply.ok(),await measuredReply.text());
 const measured=await json("GET",route);const receipt=measured.audioReceipt;assert.equal(receipt.provider,"piper-local");assert.equal(receipt.narrationTextHash,localNarrationTextHash(script));assert.equal(receipt.sampleRate,22050);assert.ok(receipt.durationMs>=30000&&receipt.durationMs<=60000,JSON.stringify(receipt));assert.equal(receipt.sentenceSpans.length,3);assert.equal(measured.planRevision.laneScenes.length,3);assert.deepEqual(measured.planRevision.plan.beats.map((b:{narrationWindow:{startMs:number;endMs:number}})=>b.narrationWindow),receipt.sentenceSpans.map((x:{startMs:number;endMs:number})=>({startMs:x.startMs,endMs:x.endMs})));
 const narrationAsset=await db.assetRecord.findUniqueOrThrow({where:{id:measured.narrationAssetId}});assert.equal(narrationAsset.contentHash,receipt.sourceHash);const sourceWav=safeAssetPath(narrationAsset.storageKey);assert.equal(sha(await readFile(sourceWav)),receipt.sourceHash);
 const wavProbe=probe(sourceWav);assert.equal(wavProbe.streams[0].sample_rate,"22050");assert.ok(Math.abs(Number(wavProbe.format.duration)*1000-receipt.durationMs)<2);
 evidence.narration={provider:receipt.provider,model:receipt.model,sourceHash:receipt.sourceHash,narrationTextHash:receipt.narrationTextHash,durationMs:receipt.durationMs,sentenceSpans:receipt.sentenceSpans,sampleRate:receipt.sampleRate};
 await writeFile(path.join(out,"measured-piper-narration.wav"),await readFile(sourceWav));await save();
 async function approveAll(){
  await page.getByRole("tab",{name:"Lane editor"}).click();
  const reviews=(await json("GET",route+"/story-assets")).scenes;assert.equal(reviews.length,3);
  for(const [i,scene] of reviews.entries()){
   assert.ok(scene.match.candidates.some((c:{asset:{id:string}})=>c.asset.id===ids[i]),"approved source not offered for beat "+i);
   await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(i).click();
   const candidate=page.getByRole("img",{name:"candidate "+ids[i],exact:true});
   await candidate.waitFor({timeout:60000});
   const decision=page.waitForResponse(r=>r.url().endsWith(route+"/story-assets")&&r.request().method()==="POST");await candidate.locator("xpath=../..").getByRole("button",{name:"Approve",exact:true}).click();const response=await decision;assert.ok(response.ok(),await response.text());
   await page.getByText(new RegExp("Asset review: approved.*"+ids[i])).waitFor({timeout:60000});
  }
 }
 await approveAll();await page.getByRole("tab",{name:"Pipeline"}).click();
 const binding=page.waitForResponse(r=>r.url().endsWith(route+"/assets")&&r.request().method()==="POST");await page.getByLabel("Bind approved still images").click();const bound=await binding;assert.ok(bound.ok(),await bound.text());
 await approveAll();const prepared=await json("GET",route);
 assert.deepEqual(prepared.assets.filter((a:{kind:string})=>a.kind==="image").map((a:{contentHash:string})=>a.contentHash).sort(),sources.map(a=>a.checksum).sort());assert.equal(prepared.audioReceipt.sourceHash,receipt.sourceHash);
 const captionPlan=prepared.planRevision.plan;
 const cues=validateClassicMeasuredCaptionCues(captionPlan.timeline.ops,prepared.planRevision.laneScenes,captionPlan.beats,receipt,captionPlan.fps);
 const normalize=(text:string)=>text.trim().split(/\s+/).filter(Boolean).join(" ");
 assert.equal(normalize(cues.map(c=>c.text).join(" ")),normalize(script));
 assert.ok(cues.length>3&&cues.every(c=>c.text.split("\n").length<=2&&c.timingSource==="sentence-timestamps/proportional-words"));
 const captionFrames=classicCaptionProgramFrames(captionPlan.beats,captionPlan.fps);
 await page.getByRole("tab",{name:"Lane editor"}).click();
 const cueList=page.getByLabel("Complete measured Classic caption cues");await cueList.waitFor({timeout:60000});
 assert.equal(await cueList.getByRole("button").count(),cues.length);
 const geometry=await cueList.evaluate(el=>{const rows=Array.from(el.querySelectorAll("button"));return rows.map((row,i)=>{const box=row.getBoundingClientRect(),last=row.lastElementChild?.getBoundingClientRect(),next=rows[i+1]?.getBoundingClientRect();return {fits:!!last&&last.bottom<=box.bottom+.5&&last.left>=box.left-.5&&last.right<=box.right+.5,nonoverlap:!next||box.bottom<=next.top+.5};});});
 assert.ok(geometry.every(row=>row.fits&&row.nonoverlap),"Every caption review row must contain its entire wrapped text without overlap");
 await cueList.getByRole("button").nth(Math.floor(cues.length/2)).click();
 await page.getByLabel("Video preview canvas").waitFor({timeout:60000});
 await page.screenshot({path:path.join(out,"complete-caption-editor.png")});
 evidence.captionPlan={cueCount:cues.length,wordCount:normalize(script).split(" ").length,timingSource:"sentence-timestamps/proportional-words",captionFrames,cues};
 evidence.plan={fingerprint:prepared.planRevision.fingerprint,beats:prepared.planRevision.plan.beats.map((b:{id:string;narrationWindow:unknown})=>({id:b.id,narrationWindow:b.narrationWindow})),captionMode:"Complete two-line measured sentence/proportional word captions"};
 await save();const env={...process.env,IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_CLAIM:"1",NODE_ENV:"development"};
 worker=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env,detached:true,stdio:["ignore","inherit","inherit"]});
 await page.getByRole("tab",{name:"Pipeline"}).click();await expectNoMusic();
 // Reuse the same previously owner-reviewed deterministic V3 recipe as the
 // actual Story production: exact 60-second score bytes are pinned. This
 // fictional tenant creates its own native immutable request and approval.
 await page.goto(base+"/#/music",{timeout:120000});
 const generate=page.getByLabel("Generate original music",{exact:true});await generate.waitFor({timeout:60000});await page.waitForFunction(()=>{const b=document.querySelector<HTMLButtonElement>("button[aria-label='Generate original music']");return !!b&&!b.disabled;},{},{timeout:60000});
 await page.getByLabel("Original music composer").selectOption("studio-original-v3");
 await page.getByLabel("Original music mood").selectOption("documentary");await page.getByLabel("Original music energy").selectOption("medium");await page.getByLabel("Original music duration").selectOption("60");await page.getByLabel("Original music seed").fill("20261228");
 const [createdMusic]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/music/original")&&r.request().method()==="POST",{timeout:120000}),generate.click()]);assert.ok(createdMusic.ok(),await createdMusic.text());const initial=(await createdMusic.json()).request;
 assert.equal(initial.controls.version,"studio-original-v3");const card=page.locator('[data-recipe-fingerprint="'+initial.recipeFingerprint+'"]');
 await card.getByRole("button",{name:"Approve original music to library"}).waitFor({timeout:180000});
 const ready=(await json("GET","/api/music/original")).requests.find((x:{jobId:string})=>x.jobId===initial.jobId);
 assert.equal(ready.status,"ready");assert.equal(ready.durationSec,60);
 const bedResponse=await req.get(new URL(ready.auditionUrl,base).href);assert.ok(bedResponse.ok());const bedBytes=await bedResponse.body();assert.equal(sha(bedBytes),ready.storageFingerprint);
 assert.equal(ready.storageFingerprint,"8a81fb8cd4ca6f201e31dc53ffd8d2de8597dcc27953a6c8dcb191dbd57d969c","Prior reviewed V3 recipe must reproduce its exact stored score; stop before render if not.");
 await writeFile(path.join(out,"approved-v3-bed.flac"),bedBytes);
 const [approvedTrackReply]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/api/music/original")&&r.request().method()==="POST",{timeout:120000}),card.getByRole("button",{name:"Approve original music to library"}).click()]);assert.ok(approvedTrackReply.ok(),await approvedTrackReply.text());const approvedTrack=(await approvedTrackReply.json()).request;assert.equal(approvedTrack.status,"approved");assert.equal(approvedTrack.storageFingerprint,ready.storageFingerprint);
 const track=await db.musicTrack.findUniqueOrThrow({where:{id:ready.trackId}});assert.equal(track.organizationId,org);assert.equal(track.sourceProvider,"studio-original-composer-v3");assert.equal(track.storageFingerprint,ready.storageFingerprint);
 evidence.originalTrack={version:"studio-original-v3",mood:"documentary",energy:"medium",seed:20261228,durationSec:60,storageFingerprint:ready.storageFingerprint,recipeFingerprint:ready.recipeFingerprint,exactPreviouslyReviewedScore:true};
 await save();
 await page.goto(base+"/studio",{timeout:120000});await page.getByLabel(`Open project ${title}`).click({timeout:60000});await page.getByRole("tab",{name:"Pipeline"}).click();
 await page.getByLabel("Select music track "+track.name).check();await page.getByLabel("Music volume").fill("0.35");await page.getByLabel("Music ducking under narration").selectOption("standard");await page.getByLabel("Music fade in seconds").fill("1.5");await page.getByLabel("Music fade out seconds").fill("2.5");
 const [approval]=await Promise.all([page.waitForResponse(r=>r.url().endsWith(route+"/music")&&r.request().method()==="PUT",{timeout:120000}),page.getByLabel("Save music approval").click()]);assert.ok(approval.ok(),await approval.text());const music=await json("GET",route+"/music");assert.equal(music.selection.mode,"track");assert.equal(music.selection.trackId,track.id);assert.equal(music.selection.volume,.35);assert.equal(music.selection.duckIntensity,"standard");assert.equal(music.selection.fadeInSec,1.5);assert.equal(music.selection.fadeOutSec,2.5);assert.equal(music.stale,false);assert.deepEqual(music.regions,[]);const fingerprint=music.selection.fingerprint;assert.ok(fingerprint);
 await page.reload();await page.getByLabel(`Open project ${title}`).click({timeout:60000});await page.getByRole("tab",{name:"Pipeline"}).click();assert.ok(await page.getByLabel("Select music track "+track.name).isChecked());await page.getByLabel("Audition approved narration and background music").click();await page.getByLabel("Approved music and narration audition").waitFor({timeout:120000});
 const preview=await req.get(base+route+"/music/preview",{timeout:120000});assert.ok(preview.ok());assert.equal(preview.headers()["x-music-mix-fingerprint"],fingerprint);const auditionPath=path.join(out,"approved-classic-audition.wav");await writeFile(auditionPath,await preview.body());evidence.approvalFingerprint=fingerprint;
 const burn=page.getByLabel("Burn complete measured captions into Classic MP4");await burn.waitFor({timeout:60000});assert.ok(await burn.isEnabled());assert.equal(await burn.isChecked(),false);await burn.check();assert.ok(await burn.isChecked());
 await page.screenshot({path:path.join(out,"classic-v3-music-panel.png")});await save();
 const submitting=page.waitForResponse(r=>r.url().endsWith(route+"/render")&&r.request().method()==="POST");await page.getByLabel("Start render").click();const submitted=await submitting;assert.ok(submitted.ok(),await submitted.text());const jobId=(await submitted.json()).job.id;
 evidence.renderAttempted=true;await save();let result;
 for(let i=0;i<2400;i++){const row=await db.renderJob.findUniqueOrThrow({where:{id:jobId}});if(row.state==="ready"){result=row;break;}if(["failed","cancelled","retryable-failure","needs-repair","quality-failure"].includes(row.state))throw Error(row.failureDetail??row.state);await new Promise(r=>setTimeout(r,500));}
 assert.ok(result,"render did not settle");assert.equal(result.musicMixFingerprint,fingerprint);assert.equal(result.captionMode,"burned");
 let queue;for(let i=0;i<120;i++){queue=await db.job.findFirst({where:{organizationId:org,kind:"studio-render",entityId:jobId}});if(queue?.status==="done")break;await new Promise(r=>setTimeout(r,500));}assert.equal(queue?.status,"done","must complete the actual durable queue job");
 const downloadButton=page.getByLabel("Download the validated render artifact");await downloadButton.waitFor({timeout:60000});const downloading=page.waitForEvent("download");await downloadButton.click();const file=path.join(out,"CAP01-classic-v3-captions.mp4");await (await downloading).saveAs(file);assert.equal(sha(await readFile(file)),result.outputSha256);
 const p=probe(file),v=p.streams.find((s:{codec_type:string})=>s.codec_type==="video"),a=p.streams.find((s:{codec_type:string})=>s.codec_type==="audio");assert.equal(v.width,1280);assert.equal(v.height,720);assert.equal(v.codec_name,"h264");assert.equal(a.codec_name,"aac");assert.ok(Math.abs(Number(p.format.duration)*1000-receipt.durationMs)<100);
 const frameTimes=JSON.parse(run("ffprobe",["-v","error","-select_streams","v","-show_entries","frame=best_effort_timestamp_time","-of","json",file]).toString()).frames as {best_effort_timestamp_time:string}[];assert.deepEqual(frameTimes.map(f=>Math.round(Number(f.best_effort_timestamp_time)*30)),Array.from({length:frameTimes.length},(_,i)=>i));assert.equal(frameTimes.length,captionFrames);
 const black=spawnSync("ffmpeg",["-hide_banner","-i",file,"-vf","blackdetect=d=0.03:pix_th=0.10:pic_th=0.98","-an","-f","null","-"],{encoding:"utf8",maxBuffer:2*1024*1024});assert.equal(black.status,0);assert.ok(!black.stderr.includes("black_start:"));
 const {measureLoudness}=await import("../src/lib/ibismuh/audiomix");const loudness=await measureLoudness(file);assert.ok(loudness&&Math.abs(loudness.integratedLUFS+16)<=2&&loudness.truePeakDBTP<=-1);
 const after=await json("GET",route);assert.equal(after.audioReceipt.sourceHash,receipt.sourceHash);assert.equal(after.planRevision.fingerprint,prepared.planRevision.fingerprint);assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
 const exported=await json("GET",route+"/export");assert.equal(exported.manifest.deliveredMusic.mixFingerprint,fingerprint);assert.equal(exported.manifest.deliveredMusic.trackHash,track.storageFingerprint);evidence.deliveredMusic=exported.manifest.deliveredMusic;
 const pcm=(f:string)=>run("ffmpeg",["-v","error","-i",f,"-t","20","-map","0:a:0","-ar","48000","-ac","2","-f","s16le","-"]);
 const auditionPcm=pcm(auditionPath),finalPcm=pcm(file);assert.equal(auditionPcm.length,finalPcm.length);let ab=0,aa=0,bb=0;for(let i=0;i<auditionPcm.length;i+=2){const x=finalPcm.readInt16LE(i),y=auditionPcm.readInt16LE(i);ab+=x*y;aa+=x*x;bb+=y*y;}const corr=ab/Math.sqrt(aa*bb);assert.ok(corr>.99);evidence.auditionCorrelation=corr;
 // Exact actual downloaded SRT: compare each block to the plan's lossless
 // marked cue. It is a real sidecar, not text inferred from visual samples.
 await page.getByRole("tab",{name:"QC & Delivery"}).click();
 const srtButton=page.getByLabel("Download captions SRT");await srtButton.waitFor({timeout:60000});
 const srtDownload=page.waitForEvent("download");await srtButton.click();const srtFile=path.join(out,"CAP01-complete-measured.srt");await (await srtDownload).saveAs(srtFile);
 const sidecar=(await readFile(srtFile,"utf8")).replace(/\r\n/g,"\n");assert.equal(sidecar,exported.srt);assert.ok(!sidecar.includes("\\N"));
 const stamp=(ms:number)=>`${String(Math.floor(ms/3600000)).padStart(2,"0")}:${String(Math.floor(ms/60000)%60).padStart(2,"0")}:${String(Math.floor(ms/1000)%60).padStart(2,"0")},${String(ms%1000).padStart(3,"0")}`;
 const blocks=sidecar.trim().split("\n\n");assert.equal(blocks.length,cues.length);
 for(const [i,c] of cues.entries())assert.equal(blocks[i],`${i+1}\n${stamp(c.startMs)} --> ${stamp(c.endMs)}\n${c.text}`);
 // Sample first/middle/last visible frame of every exact cue, including
 // segment seams. Compare actual decoded glyph pixels against the existing
 // approved compositor's text mask; no OCR guess or appearance-only claim.
 const layout=storyCaptionLayout(v.width,v.height),cropX=layout.boxX&~1,cropY=layout.boxY&~1,cropW=Math.ceil(layout.boxW/2)*2,cropH=Math.ceil(layout.boxH/2)*2;
 const intervals=cues.map(c=>classicCaptionFrameInterval(c,captionPlan.fps,captionFrames));
 const samples=Array.from(new Set(intervals.flatMap(({startFrame,endFrame})=>[startFrame,Math.floor((startFrame+endFrame-1)/2),endFrame-1]))).sort((a,b)=>a-b);
 const select=samples.map(n=>`eq(round(t*${captionPlan.fps})\\,${n})`).join("+");
 const decoded=run("ffmpeg",["-v","error","-i",file,"-map","0:v:0","-vf",`select=${select},crop=${cropW}:${cropH}:${cropX}:${cropY},format=rgb24`,"-fps_mode","passthrough","-f","rawvideo","-"]);
 const stride=cropW*cropH*3;assert.equal(decoded.length,stride*samples.length);
 const masks=await Promise.all(cues.map(async c=>{const {data,info}=await sharp(await renderStoryCaptionPng(c.text,v.width,v.height)).ensureAlpha().raw().toBuffer({resolveWithObject:true});assert.equal(info.channels,4);const mask=new Set<number>();for(let y=0;y<layout.boxH;y++)for(let x=0;x<layout.boxW;x++){const p=((y+layout.boxY)*v.width+x+layout.boxX)*4;if(data[p]>210&&data[p+1]>210&&data[p+2]>210&&data[p+3]>128)mask.add((y+layout.boxY-cropY)*cropW+x+layout.boxX-cropX);}return mask;}));
 const glyphChecks=samples.map((frame,index)=>{const cueIndex=intervals.findIndex(c=>frame>=c.startFrame&&frame<c.endFrame);assert.ok(cueIndex>=0);const expected=masks[cueIndex],actual=new Set<number>();for(let p=0;p<cropW*cropH;p++){const at=index*stride+p*3;if(decoded[at]>205&&decoded[at+1]>205&&decoded[at+2]>205)actual.add(p);}let shared=0;for(const p of expected)if(actual.has(p))shared++;const iou=shared/(actual.size+expected.size-shared);assert.ok(iou>.6,`Caption glyph mask frame ${frame}, cue ${cueIndex}: ${iou}`);return {frame,cueIndex,iou};});
 evidence.decodedCaptionCoverage={cueCount:cues.length,visibleFramesSampled:samples.length,minGlyphIou:Math.min(...glyphChecks.map(x=>x.iou)),glyphChecks,sidecarSha256:sha(Buffer.from(sidecar)),allWordsExactlyOnce:true,realNewlines:true};
 // Separate independent clean render is intentionally not claimed here;
 // offline compositor regression compares actual clean and burned PCM and
 // frame counts for exact same input, while this proof verifies actual score.
 evidence.final={sha256:result.outputSha256,file:path.basename(file),durationSec:Number(p.format.duration),width:v.width,height:v.height,frames:frameTimes.length,loudness,blackIntervals:0,musicOff:false,captionMode:"burned"};evidence.durableQueue={kind:queue?.kind,terminal:queue?.status};evidence.paidUsageRecords=0;evidence.passes=true;await page.screenshot({path:path.join(out,"native-classic-render.png")});await save();console.log("CAP01 real native scored Classic PASS");
 async function expectNoMusic(){const state=await json("GET",route+"/music");assert.equal(state.selection.mode,"off");assert.equal(state.selection.fingerprint,null);assert.deepEqual(state.regions,[]);}
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
