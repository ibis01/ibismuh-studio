// LOCAL-ONLY native Story proof for MOT01. Real approved historical source photos and original contiguous narrator excerpt must be supplied explicitly. The local audio receipt is an authorized test fixture seed (not a production import API); the real editor, motion choices, movement, transitions, preview and final worker/export are unchanged entry points. No new providers, voice/music, or publication.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = process.env.MOT01_BASE_URL, out = process.env.MOT01_EVIDENCE_DIR, chrome = process.env.MOT01_CHROME;
const inputRoot = process.env.MOT01_SOURCE_DIR, narrationFile=process.env.MOT01_APPROVED_NARRATION, inputManifest=process.env.MOT01_INPUT_MANIFEST;
if (!inputRoot || !narrationFile || !inputManifest) throw Error("MOT01 requires authorized prior sources, exact original narration WAV and manifest");
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !out || !chrome || process.env.NODE_ENV === "production") throw Error("MOT01 requires explicit local server, evidence folder and Chromium binary");
for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
if (!process.env.DATABASE_URL?.startsWith("file:") || process.env.IBISMUH_STUDIO_STORAGE_DRIVER === "s3" || process.env.IBISMUH_STUDIO_TTS_PROVIDER !== "flite") throw Error("Only local SQLite, file storage and local Flite fixture narration");
await mkdir(out, { recursive: true });
const { db } = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
const { TRANSITIONS } = await import("../src/lib/ibismuh/transitions");
const { motionRuns } = await import("../src/lib/ibismuh/motion");
const { storyBoundaryClock } = await import("../src/lib/ibismuh/story-boundary");
const { buildAudioReceipt, serializeAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const { localNarrationTextHash } = await import("../src/lib/ibismuh/providers/story-local-tts");
const { safeAssetPath } = await import("../src/lib/ibismuh/dto-mappers");
assert.equal(await db.providerCredential.count(), 0);
const token = randomUUID().slice(0, 10), email = `mot01-${token}@ibismuh.test`, title = `MOT01 bridge motion proof ${token}`, password = randomUUID() + "Aa1!";
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
const req = page.request;
let worker: ChildProcess | null = null;
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const evidence:Record<string,unknown>={scope:"Explicit legacy Smart Motion native Story proof on two long approved still images plus unchanged verified stock; contiguous previously owner-authorized KB04 audio and source photographs, not new documentary or generated speech/music.",token,chromium:browser.version()};
const save = () => writeFile(path.join(out, "receipt.json"), JSON.stringify(evidence, null, 2) + "\n");
const json = async (method: string, url: string, data?: unknown) => {
  const r = await req.fetch(base + url, { method, data, timeout: 180000 });
  if (!r.ok()) throw Error(`${method} ${url}: ${r.status()} ${(await r.text()).slice(0,400)}`);
  return r.json();
};
const run = (tool: string, args: string[]) => execFileSync(tool, args, { maxBuffer: 256 * 1024 * 1024 });
const probe = (file: string) => JSON.parse(run("ffprobe", ["-v","error","-show_streams","-show_format","-of","json",file]).toString());
// Concatenated cut groups may change harmless decoder color metadata. Preserve
// the diagnostic filter's frame counter across these changes; the exact
// decoded timeline is independently checked below, not inferred from nb_frames.
const pixelsAt = (file: string, frames: number[]) => {
  const ordered = [...new Set(frames)].sort((a,b)=>a-b);
  const data=run("ffmpeg", ["-v","error","-reinit_filter","0","-i",file,"-vf",`select=${ordered.map(f=>`eq(n\\,${f})`).join("+")}`,"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-"]);
  const v=probe(file).streams.find((s:{codec_type:string})=>s.codec_type==="video");
  const width=Number(v.width),height=Number(v.height),size=width*height*3; assert.equal(data.length,ordered.length*size,`decoded frame sample count for ${path.basename(file)}`);
  const samples=new Map<number,Buffer>();
  for(const [i,f] of ordered.entries()) {
    const rgb=Buffer.alloc(32*18*3);
    for(let by=0;by<18;by++)for(let bx=0;bx<32;bx++){
      const left=Math.floor(bx*width/32),right=Math.floor((bx+1)*width/32),top=Math.floor(by*height/18),bottom=Math.floor((by+1)*height/18);
      let r=0,g=0,b=0,count=0;
      for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const p=i*size+(y*width+x)*3;r+=data[p];g+=data[p+1];b+=data[p+2];count++;}
      const p=(by*32+bx)*3;rgb[p]=Math.round(r/count);rgb[p+1]=Math.round(g/count);rgb[p+2]=Math.round(b/count);
    }
    samples.set(f,rgb);
  }
  return samples;
};
const getPixel = (samples: Map<number,Buffer>, frame: number): Buffer => { const pixel=samples.get(frame);assert.ok(pixel,`missing decoded frame ${frame}`);return pixel; };
const assertClock = (file: string, total: number, fps: number) => {
  const frames=JSON.parse(run("ffprobe",["-v","error","-select_streams","v","-show_entries","frame=best_effort_timestamp_time","-of","json",file]).toString()).frames as Array<{best_effort_timestamp_time:string}>;
  assert.deepEqual(frames.map(frame=>Math.round(Number(frame.best_effort_timestamp_time)*fps)),Array.from({length:total},(_,i)=>i));
};
const pcm = (file: string) => run("ffmpeg", ["-v","error","-i",file,"-map","0:a:0","-ar","48000","-ac","2","-f","s16le","-"]);
const waitReady = async (id: string) => {
  for (let i=0;i<2400;i++) {
    const row=await db.renderJob.findUniqueOrThrow({where:{id}});
    if (row.state==="ready") return row;
    if (["failed","cancelled","retryable-failure","needs-repair"].includes(row.state)) throw Error(row.failureDetail ?? row.state);
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error("render did not settle");
};
try {
  const account=await json("POST","/api/auth/register",{name:"MOT01 fictional fixture",email,password});
  if (account.verification?.url) await req.get(new URL(account.verification.url,base).href,{maxRedirects:0});
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}), org=user.memberships[0].organizationId;
  const manifest=JSON.parse(await readFile(inputManifest,"utf8"));
  assert.equal(manifest.originalVideoSha256,"0bf80176b4b871b21d3c0fee7366b7b58798b1ce2fdda7bd190e1f661489344b");
  const source=manifest.sourceIdentity as Array<{scene:number;file:string;kind:"image"|"video";sourcePageUrl:string;sourceUrl:string;license:string;licenseUrl:string;creator:string;checksum:string;width:number;height:number;durationMs?:number;visualIntent:string;narration:string;startMs:number;endMs:number}>;
  assert.deepEqual(source.map(a=>a.scene),[16,17,18]);
  assert.deepEqual(source.map(a=>a.checksum),["06f1c4b845a219b5690f2e977a89ab6af37177863f7f58edfd97a70a17d7b0c6","78a4aa42471682a0527e6be746f4dcf9942b262810c18a6092c058b78600edfe","d1b7caa4c245c31df7efb660dbdb6cb766e9b908abc8170c15bfc94c24eb9957"]);
  const audio=await readFile(narrationFile),durationMs=46533;
  assert.equal(hash(audio),"d124f31247976e25b027c50ec50f1d61ab1b2c5b05490bad62530785693ea3e3");
  const pAudio=probe(narrationFile);assert.equal(pAudio.streams[0].sample_rate,"48000");assert.equal(pAudio.streams[0].channels,2);assert.equal(Number(pAudio.streams[0].duration_ts),2233584);
  const sceneCount=source.length,sourceIndexes=[0,1,2],scenes=source.map(a=>({narration:a.narration,visualIntent:a.visualIntent}));
  const spans=source.map((a,i)=>({id:`sent-${i+1}`,startMs:a.startMs,endMs:a.endMs}));
  const mediaIds:string[]=[];
  for(const [i,a] of source.entries()){
    const file=path.join(inputRoot,a.file), bytes=await readFile(file), checksum=hash(bytes);
    assert.equal(checksum,a.checksum); const p=probe(file), v=p.streams.find((s:{codec_type:string})=>s.codec_type==="video");
    assert.equal(v.width,a.width);assert.equal(v.height,a.height);
    const isVideo=a.kind==="video";
    if(isVideo){assert.ok(!p.streams.some((s:{codec_type:string})=>s.codec_type==="audio"));assert.equal(Math.round(Number(p.format.duration)*1000),a.durationMs);}
    const key=`mot01/${token}/scene-${a.scene}.${isVideo?"mp4":"jpg"}`;
    const thumb=`mot01/${token}/scene-${a.scene}-thumb.jpg`;
    const thumbPath=path.join(out,`source-${a.scene}-thumb.jpg`);
    run("ffmpeg",["-y","-v","error","-i",file,"-vf","scale=480:-2","-frames:v","1","-threads","1",thumbPath]);
    await storage.put(key,bytes,{system:true}); await storage.put(thumb,await readFile(thumbPath),{system:true});
    const subject=[["engineers","bridge","inspection","work","damage","corrosion","structure"],["engineers","bridge","inspection","component","location","observations"],["Chesapeake","City","bridge","engineer","platform","deck","access","equipment","personnel"]][i];
    const action=[["inspect","inspection","visible","damage"],["inspection","compare","recorded","investigation"],["inspection","access","reach","equipment"]][i];
    const row=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:a.kind,sourceKind:"stock",provider:"fixture-authorized-source",providerAssetId:`${token}-${a.scene}`,sourcePageUrl:a.sourcePageUrl,storageKey:key,contentHash:checksum,bytes:bytes.length,width:a.width,height:a.height,durationMs:a.durationMs??null,licenseLabel:a.license,licenseUrl:a.licenseUrl,attributionRequired:false,attributionText:a.creator,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum,thumbnailKey:thumb,audioStreams:0,sourceIdentity:a.sourceUrl,verifiedDimensions:[a.width,a.height]}),requestJson:JSON.stringify({subject:[...subject,"river","banks","bridge","distance","structure"],action:[...action,"crossing","look","span"],focalRegion:i===0?"lower-right":i===1?"lower-left":"center",thumbnailKey:thumb,faceStatus:"unknown",storyMutedVideo:isVideo})}});
    mediaIds.push(row.id);
  }
  const narration=scenes.map(s=>s.narration).join("\n\n");
  const created=await json("POST","/api/projects",{lane:"story",title,topic:"Bridge inspection motion — prior documentary engineering proof",voice:"kokoro:am_michael",script:narration,scenes});
  const route=`/api/projects/${created.project.id}`;
  await json("POST",route+"/plan",{});
  // Explicit test fixture seed, from actual previous authorized movie audio
  // and original measured sentence windows (not invented word timestamps).
  const audioHash=hash(audio), storageKey=`${created.project.id}/narration.wav`, localPath=safeAssetPath(storageKey);
  await mkdir(path.dirname(localPath),{recursive:true});await writeFile(localPath,audio);
  const narrationAsset=await db.assetRecord.create({data:{projectId:created.project.id, organizationId:org, assetId:"narration-audio",kind:"audio",sourceKind:"uploaded",provider:"kokoro-local",storageKey,contentHash:audioHash,durationMs,license:"Owner-authorized contiguous prior Kokoro narration excerpt",bytes:audio.length}});
  const receipt=buildAudioReceipt({sourceHash:audioHash,narrationTextHash:localNarrationTextHash(narration),durationMs,sampleRate:48000,channels:2,sentenceSpans:spans,normalization:{applied:true,target:"Previously mastered exact authorized contiguous 46.533s excerpt"},provider:"kokoro-local",model:"Kokoro-82M-v1.0/am_michael"});
  await db.audioReceiptRecord.create({data:{projectId:created.project.id,organizationId:org,sourceHash:audioHash,durationMs,sampleRate:48000,channels:2,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:narrationAsset.id}});
  await json("POST",route+"/plan",{});
  const before=await json("GET",route);
  assert.equal(before.audioReceipt.sourceHash,audioHash);assert.equal(before.audioReceipt.durationMs,durationMs);
  assert.equal(before.planRevision.laneScenes.length,sceneCount);
  assert.deepEqual(before.planRevision.plan.beats.map((b:{narrationWindow:{startMs:number;endMs:number}})=>b.narrationWindow),spans.map(({startMs,endMs})=>({startMs,endMs})));
  evidence.sourceIdentity=source.map(a=>({scene:a.scene,checksum:a.checksum,sourcePageUrl:a.sourcePageUrl,creator:a.creator,license:a.license}));
  evidence.narrationImport={kind:"explicit local prior narration fixture seed",audioHash,originalVideoSha256:manifest.originalVideoSha256,originalStartMs:manifest.originalStartMs,originalEndMs:manifest.originalEndMs,historicalNarrationSource:"Kokoro Michael",durationMs,sentenceSpans:spans,syntheticSpeech:false};
  const approve=async()=>{
    const reviews=await json("GET",route+"/story-assets");
    assert.equal(reviews.scenes.length,sceneCount);
    for(const [i,scene] of reviews.scenes.entries()){
      assert.ok(scene.match.candidates.some((c:{asset:{id:string}})=>c.asset.id===mediaIds[sourceIndexes[i]]),`selected asset missing from candidate set ${i}`);
      await json("POST",route+"/story-assets",{action:"approve",sceneId:scene.sceneId,assetId:mediaIds[sourceIndexes[i]]});
    }
  };
  await approve(); await json("POST",route+"/assets",{}); await approve();
  const prepared=await json("GET",route);
  const media=(state:typeof prepared)=>state.assets.filter((a:{kind:string})=>a.kind!=="audio").map((a:{contentHash:string;sceneRef:string;kind:string})=>[a.sceneRef,a.kind,a.contentHash]).sort();
  assert.equal(media(prepared).length,sceneCount);
  const srtBefore=Buffer.from(await (await req.get(base+route+"/export?part=srt")).body());
  const captionCues=prepared.planRevision.plan.timeline.ops.filter((o:{op:string})=>o.op==="caption");
  assert.ok(captionCues.length>=sceneCount); evidence.captions=captionCues.map((c:{startMs:number;endMs:number;params:{text:string}})=>({startMs:c.startMs,endMs:c.endMs,text:c.params.text}));
  const env={...process.env,IBISMUH_STUDIO_ENQUEUE_ONLY:"0",IBISMUH_STUDIO_NO_CLAIM:"0",IBISMUH_STUDIO_CLAIM:"1",NODE_ENV:"development"};
  worker=spawn(process.execPath,["--import","tsx","scripts/worker.mts"],{env,detached:true,stdio:["ignore","inherit","inherit"]});
  await page.goto(base+"/studio",{timeout:120000});
  await page.getByLabel(`Open project ${title}`).click({timeout:60000});
  const render=async(label:string)=>{
    await page.getByRole("tab",{name:"Pipeline"}).click();
    await page.getByLabel("Burn visible captions into MP4").check();
    const pending=page.waitForResponse(r=>r.url().endsWith(route+"/render")&&r.request().method()==="POST");
    await page.getByLabel("Start render").click();
    const accepted=await pending;
    assert.ok(accepted.ok(),await accepted.text());
    const result=await waitReady((await accepted.json()).job.id);
    const button=page.getByLabel("Download the validated render artifact");await button.waitFor({timeout:60000});
    const download=page.waitForEvent("download");await button.click();
    const file=path.join(out,label+".mp4");await(await download).saveAs(file);
    assert.equal(hash(await readFile(file)),result.outputSha256);
    return {file,sha256:result.outputSha256,probe:probe(file)};
  };
  // Explicit existing legacy Crossfade and Wipe Left; more complex transition
  // preview must stay private, actual and source-bound after motion reapproval.
  const transitions=[{style:"fade",duration:800},{style:"wipeleft",duration:600}];
  for(const [i,t] of transitions.entries()){
    await page.getByRole("tab",{name:"Lane editor"}).click();
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(i+1).click();
    const select=page.getByLabel("Transition style");
    assert.equal(await page.getByRole("region",{name:"Scene transition",exact:true}).count(),1);
    assert.equal(await page.getByRole("region",{name:"Scene Smart Motion",exact:true}).count(),1);
    await page.waitForFunction(()=>{const c=document.querySelector<HTMLSelectElement>("select[aria-label='Transition style']");return Boolean(c&&!c.disabled&&c.options.length===18&&!c.options[1]?.disabled);});
    assert.deepEqual(await select.locator("option").evaluateAll(e=>e.map(o=>[(o as HTMLOptionElement).value,o.textContent])),TRANSITIONS.map(t=>[t.id,t.label]));
    await select.selectOption(t.style);await page.getByLabel("Transition duration (ms)").fill(String(t.duration));
    const response=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Save transition"}).click();const saved=await response;assert.ok(saved.ok(),await saved.text());
    await approve();await page.reload();
  }
  const baseline=await json("GET",route),baseRev=baseline.planRevision.id;
  const originalCameras=baseline.planRevision.laneScenes.map((s:{camera:unknown})=>s.camera);
  const baselineBoundaries=baseline.planRevision.laneScenes.map((s:{storyBoundary:unknown})=>s.storyBoundary);
  const baselineClock=storyBoundaryClock(baseline.planRevision.laneScenes,baseline.planRevision.plan.beats,durationMs,baseline.planRevision.plan.fps);
  assert.ok(baselineClock); const clock=baselineClock.clock;assert.equal(clock.totalFrames,1396);
  evidence.baselineRevision=baseRev;evidence.boundaries=baselineBoundaries;evidence.clock=clock;await save();
  const old=await render("native-existing-camera");evidence.baseline=old;await save();
  // Real actual UI applies legacy Smart Motion on both stills. Retain previous
  // two-key camera, exact approved image/narration and authored transitions.
  const applied:Array<{sceneRef:string;mode:string;runs:ReturnType<typeof motionRuns>;sourceFrameCount:number;programFrameCount:number;assetChecksum:string}>=[];
  for(const i of [0,1]){
    await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(i).click();
    const panel=page.getByRole("region",{name:"Scene Smart Motion"});
    await panel.getByLabel("Smart Motion mode").selectOption("smart");
    if(i===1)await panel.getByLabel("Smart Motion curve").selectOption("linear");
    const response=page.waitForResponse(r=>r.url().endsWith(route+"/story-motion")&&r.request().method()==="POST");
    await panel.getByRole("button",{name:"Apply Smart Motion"}).click();const saved=await response;assert.ok(saved.ok(),await saved.text());
    // No auto-approval rebinding. Current review must explicitly approve.
    const current=await json("GET",route),motion=current.planRevision.laneScenes[i].storyMotion;
    assert.ok(motion);assert.equal(motion.assetChecksum,source[i].checksum);assert.equal(motion.settings.mode,"smart");
    assert.deepEqual(current.planRevision.laneScenes[i].camera,originalCameras[i]);
    assert.equal(motion.sourceFrameCount,clock.scenes[i].sourceFrameCount);assert.equal(motion.programFrameCount,clock.scenes[i].frameCount);
    const runs=motionRuns(motion.plan,motion.sourceFrameCount);assert.ok(runs.length>=2,"measured long scene must have actual multi-shot plan");
    applied.push({sceneRef:motion.sceneRef,mode:motion.settings.mode,runs,sourceFrameCount:motion.sourceFrameCount,programFrameCount:motion.programFrameCount,assetChecksum:motion.assetChecksum});evidence.applied=applied;await save();
    await approve();await page.reload();
  }
  const changed=await json("GET",route);assert.notEqual(changed.planRevision.id,baseRev);
  assert.deepEqual(changed.planRevision.laneScenes.map((s:{camera:unknown})=>s.camera),originalCameras);
  assert.deepEqual(changed.planRevision.laneScenes.map((s:{storyBoundary:unknown})=>s.storyBoundary),baselineBoundaries);
  assert.deepEqual(changed.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow),baseline.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow));
  assert.deepEqual(media(changed),media(prepared));assert.equal(changed.audioReceipt.sourceHash,audioHash);assert.equal(changed.planRevision.laneScenes[2].storyMotion,undefined);
  // Request the actual bounded visual-only complex transition after reapproval.
  await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(2).click();
  assert.ok(await page.getByLabel("Smart Motion mode").isDisabled());
  const btn=page.getByRole("button",{name:"Render transition preview"});await btn.waitFor({timeout:60000});await btn.click();await page.getByRole("button",{name:"Preview ready"}).waitFor({timeout:180000});
  const sceneRef=changed.planRevision.laneScenes[2].id;
  const preview=(await json("GET",route+`/transition-preview?sceneRef=${encodeURIComponent(sceneRef)}`)).preview;
  assert.equal(preview.status,"ready");assert.equal(preview.style,"wipeleft");assert.equal(preview.planRevisionId,changed.planRevision.id);assert.equal(preview.planFingerprint,changed.planRevision.fingerprint);
  const bytes=await(await req.get(base+preview.artifactUrl)).body();const previewFile=path.join(out,"native-wipe-preview.mp4");await writeFile(previewFile,bytes);
  const pp=probe(previewFile);assert.ok(!pp.streams.some((s:{codec_type:string})=>s.codec_type==="audio"));assertClock(previewFile,preview.frameCount,clock.fps);
  evidence.transitionPreview={file:previewFile,sha256:hash(bytes),startFrame:preview.startFrame,frameCount:preview.frameCount};await save();
  // Exact monitor frame samples around every internal camera reframe, both
  // legacy transition boundaries and actual post-roll. No metadata-only proof.
  const sampleFrames=new Set<number>();
  for(let i=0;i<2;i++){
    const w=clock.scenes[i];sampleFrames.add(w.startFrame+Math.max(w.fadeFrames,1));sampleFrames.add(w.startFrame+w.frameCount-1);
    for(const [r,run] of applied[i].runs.entries()){
      const start=r?applied[i].runs[r-1].end:0;const end=Math.min(run.end,w.frameCount);if(start<end)sampleFrames.add(w.startFrame+Math.max(w.fadeFrames,Math.floor((start+end-1)/2)));
      if(run.end<w.frameCount){sampleFrames.add(w.startFrame+run.end-1);sampleFrames.add(w.startFrame+run.end);}
    }
  }
  for(const w of clock.scenes.slice(1)){sampleFrames.add(w.startFrame);sampleFrames.add(w.startFrame+Math.floor(w.fadeFrames/2));sampleFrames.add(w.startFrame+w.fadeFrames-1);}
  const samples:Array<{frame:number;sample:number[]}>=[];
  const seek=page.getByLabel("Seek preview time");
  for(const frame of [...sampleFrames].sort((a,b)=>a-b)){
    await seek.fill(String(Math.ceil(frame*1000/clock.fps)));
    await page.waitForFunction(f=>{const c=document.querySelector<HTMLCanvasElement>("canvas[aria-label='Video preview canvas']");return c?.dataset.storyPreviewStatus==="ready"&&c.dataset.storyPreviewFrame===String(f);},frame,{timeout:30000});
    const sample=await page.getByLabel("Video preview canvas").evaluate((c:HTMLCanvasElement)=>{
      const ctx=c.getContext("2d");if(!ctx)throw Error("preview sample context unavailable");const width=c.width,height=c.height,src=ctx.getImageData(0,0,width,height).data,result:number[]=[];
      for(let by=0;by<18;by++)for(let bx=0;bx<32;bx++){const left=Math.floor(bx*width/32),right=Math.floor((bx+1)*width/32),top=Math.floor(by*height/18),bottom=Math.floor((by+1)*height/18);let r=0,g=0,b=0,count=0;for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const p=(y*width+x)*4;r+=src[p];g+=src[p+1];b+=src[p+2];count++;}result.push(Math.round(r/count),Math.round(g/count),Math.round(b/count),255);}
      return result;
    });samples.push({frame,sample});
  }
  await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(0).click();
  await page.getByRole("region",{name:"Applied motion plan"}).waitFor({timeout:30000});
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});const panel=page.getByRole("region",{name:"Scene Smart Motion"});await panel.scrollIntoViewIfNeeded();
    const geometry=await panel.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,width:document.documentElement.scrollWidth,viewport:innerWidth}));assert.ok(geometry.scroll<=geometry.client+1&&geometry.width<=geometry.viewport+1,`overflow ${width}: ${JSON.stringify(geometry)}`);await page.screenshot({path:path.join(out,`motion-editor-${width}.png`)});
  }
  evidence.monitorSamples=samples;await save();
  const final=await render("native-smart-motion");evidence.final=final;await save();
  const srtAfter=Buffer.from(await(await req.get(base+route+"/export?part=srt")).body());assert.deepEqual(srtAfter,srtBefore);const finalPcm=pcm(final.file);assert.deepEqual(pcm(old.file),finalPcm);
  assertClock(old.file,clock.totalFrames,clock.fps);assertClock(final.file,clock.totalFrames,clock.fps);
  // Decode in small batches to avoid private large rawframe files.
  const finalPixels=new Map<number,Buffer>();for(let i=0;i<samples.length;i+=8)for(const [f,p] of pixelsAt(final.file,samples.slice(i,i+8).map(s=>s.frame)))finalPixels.set(f,p);
  const oldPixels=new Map<number,Buffer>();for(let i=0;i<samples.length;i+=8)for(const [f,p] of pixelsAt(old.file,samples.slice(i,i+8).map(s=>s.frame)))oldPixels.set(f,p);
  const upperMean=(a:Buffer|number[],b:Buffer,rgba:boolean)=>{const diffs:number[]=[];for(let y=2;y<12;y++)for(let x=0;x<32;x++)for(let c=0;c<3;c++){const j=y*32+x;diffs.push(Math.abs(a[j*(rgba?4:3)+c]-b[j*3+c]));}return diffs.reduce((s,v)=>s+v,0)/diffs.length;};
  const parity=samples.map(s=>{const f=getPixel(finalPixels,s.frame),mae=upperMean(s.sample,f,true);assert.ok(mae<22,`monitor/export mismatch ${s.frame}: ${mae}`);return{frame:s.frame,browserMae:mae,changedFromPriorCameraMae:upperMean(getPixel(oldPixels,s.frame),f,false)};});
  assert.ok(parity.some(p=>p.changedFromPriorCameraMae>10),"Motion must materially change actual prior camera output");
  const w=clock.scenes[2],previewFrames=[w.startFrame,w.startFrame+Math.floor(w.fadeFrames/2),w.startFrame+w.fadeFrames-1];
  const actual=pixelsAt(previewFile,previewFrames.map(f=>f-preview.startFrame));const previewParity=previewFrames.map(f=>{const mae=upperMean(getPixel(actual,f-preview.startFrame),getPixel(finalPixels,f),false);assert.ok(mae<8,`private preview parity ${f}: ${mae}`);return{frame:f,mae};});
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  await writeFile(path.join(out,"native-smart-motion.srt"),srtAfter);
  // Restore the old camera explicitly through the real editor, after saving
  // evidence for the authored render. No second render or source mutation.
  await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(0).click();
  const restored=page.waitForResponse(r=>r.url().endsWith(route+"/story-motion")&&r.request().method()==="POST");await page.getByRole("button",{name:"Restore previous camera"}).click();assert.ok((await restored).ok());
  const reset=await json("GET",route);assert.equal(reset.planRevision.laneScenes[0].storyMotion,undefined);assert.deepEqual(reset.planRevision.laneScenes[0].camera,originalCameras[0]);assert.deepEqual(reset.planRevision.laneScenes[1].storyMotion,changed.planRevision.laneScenes[1].storyMotion);
  evidence.restore={newRevision:true,priorCameraPreserved:true,otherMotionPreserved:true};evidence.srtSha256=hash(srtAfter);evidence.pcmSha256=hash(finalPcm);evidence.parity=parity;evidence.previewParity=previewParity;evidence.passes=true;delete evidence.monitorSamples;await save();console.log("MOT01 actual native Smart Motion / transition parity PASS",JSON.stringify({parity,previewParity}));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
