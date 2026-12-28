// LOCAL-ONLY all-18 legacy transition matrix, controlled engineering fixture. Real prior KB04
// public-domain source files and prior owner-authorized narration excerpt are
// supplied separately; not downloaded, fabricated or committed here. Audio
// import is a fixture seed (not an existing production import API). Normal
// editor approval, transition choice, queue, worker and download remain real.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = process.env.TR02_BASE_URL, out = process.env.TR02_EVIDENCE_DIR, chrome = process.env.TR02_CHROME;
const inputRoot = process.env.TR02_SOURCE_DIR, sentenceFile=process.env.TR02_APPROVED_SENTENCE;
if (!inputRoot || !sentenceFile) throw Error("TR02 requires authorized prior source archive and exact original sentence WAV");
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !out || !chrome || process.env.NODE_ENV === "production") throw Error("TR02 requires explicit local server, evidence folder and Chromium binary");
for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
if (!process.env.DATABASE_URL?.startsWith("file:") || process.env.IBISMUH_STUDIO_STORAGE_DRIVER === "s3" || process.env.IBISMUH_STUDIO_TTS_PROVIDER !== "flite") throw Error("Only local SQLite, file storage and local Flite fixture narration");
await mkdir(out, { recursive: true });
const { db } = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
const { TRANSITIONS,presetDurationSec } = await import("../src/lib/ibismuh/transitions");
const { storyBoundaryClock } = await import("../src/lib/ibismuh/story-boundary");
const { buildAudioReceipt, serializeAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const { localNarrationTextHash } = await import("../src/lib/ibismuh/providers/story-local-tts");
const { safeAssetPath } = await import("../src/lib/ibismuh/dto-mappers");
assert.equal(await db.providerCredential.count(), 0);
const token = randomUUID().slice(0, 10), email = `tr02-${token}@ibismuh.test`, title = `TR02 controlled 18-style fixture ${token}`, password = randomUUID() + "Aa1!";
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
const req = page.request;
let worker: ChildProcess | null = null;
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const evidence: Record<string, unknown> = { scope:"All 18 existing catalog styles. Real prior KB04 public-domain stills and muted stock repeatedly used as controlled engineering matrix, not a new documentary. Exact owner-authorized prior Kokoro spoken sentence repeated 19 times for measured scene timing; explicit local fixture seed. Actual editor selections, private preview jobs and normal durable final exports. No new narration, music, providers or publication.", token, chromium: browser.version() };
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
  for (let i=0;i<1200;i++) {
    const row=await db.renderJob.findUniqueOrThrow({where:{id}});
    if (row.state==="ready") return row;
    if (["failed","cancelled","retryable-failure","needs-repair"].includes(row.state)) throw Error(row.failureDetail ?? row.state);
    await new Promise(r=>setTimeout(r,500));
  }
  throw Error("render did not settle");
};
try {
  const account=await json("POST","/api/auth/register",{name:"TR02 fictional fixture",email,password});
  if (account.verification?.url) await req.get(new URL(account.verification.url,base).href,{maxRedirects:0});
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}), org=user.memberships[0].organizationId;
  const source = JSON.parse(await readFile(path.join(inputRoot,"assets/comparison-inputs-three.json"),"utf8")) as Array<{scene:number;file:string;kind:"image"|"video";sourcePageUrl:string;sourceUrl:string;license:string;licenseUrl:string;creator:string;checksum:string;width:number;height:number;durationMs?:number}>;
  assert.deepEqual(source.map(a=>a.scene),[17,18,19]);
  assert.deepEqual(source.map(a=>a.checksum),[
    "78a4aa42471682a0527e6be746f4dcf9942b262810c18a6092c058b78600edfe",
    "d1b7caa4c245c31df7efb660dbdb6cb766e9b908abc8170c15bfc94c24eb9957",
    "f7d78dfe060b8b636de3a36301d123ae0bf35be3783296effefca2ac4936d6f3",
  ]);
  const sentenceBytes=await readFile(sentenceFile);
  assert.equal(hash(sentenceBytes),"199186dd79aa9126c83c02f256bb2511d3dbc1a7a6e7a2bdde82b84d3c42732b");
  const audioProbe=probe(sentenceFile);assert.equal(audioProbe.streams[0].sample_rate,"48000");assert.equal(audioProbe.streams[0].channels,2);
  assert.equal(Math.round(Number(audioProbe.format.duration)*1000),4139);
  const sentence=run("ffmpeg",["-v","error","-i",sentenceFile,"-map","0:a:0","-f","s16le","-"]);
  assert.equal(sentence.length,198672*4);
  const sceneCount=TRANSITIONS.length+1;
  assert.equal(TRANSITIONS.length,18);
  // Exact repeated approved source waveform, not speech synthesis or a new
  // creative documentary. Sample positions are from measured original span.
  const repeated=Buffer.concat(Array.from({length:sceneCount},()=>sentence)), header=Buffer.alloc(44);
  header.write("RIFF",0);header.writeUInt32LE(36+repeated.length,4);header.write("WAVEfmt ",8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(2,22);header.writeUInt32LE(48000,24);header.writeUInt32LE(192000,28);header.writeUInt16LE(4,32);header.writeUInt16LE(16,34);header.write("data",36);header.writeUInt32LE(repeated.length,40);
  const audio=Buffer.concat([header,repeated]),durationMs=4139*sceneCount;
  assert.equal(durationMs,78641);
  const scriptSentence="Look across a river and think about the distance between its banks.";
  const sourceIndexes=Array.from({length:sceneCount},(_,i)=>[0,1,2,1][i%4]);
  const intents=["Engineers inspect bridge component, detail of inspection","Chesapeake City Bridge inspection engineer in powered access platform beneath bridge deck","Sydney Harbour Bridge maintenance worker painting steel from corrosion"];
  const scenes=sourceIndexes.map(i=>({narration:scriptSentence,visualIntent:intents[i]}));
  const mediaIds:string[]=[];
  for(const [i,a] of source.entries()){
    const file=path.join(inputRoot,"assets",a.file), bytes=await readFile(file), checksum=hash(bytes);
    assert.equal(checksum,a.checksum); const p=probe(file), v=p.streams.find((s:{codec_type:string})=>s.codec_type==="video");
    assert.equal(v.width,a.width);assert.equal(v.height,a.height);
    const isVideo=a.kind==="video";
    if(isVideo){assert.ok(!p.streams.some((s:{codec_type:string})=>s.codec_type==="audio"));assert.equal(Math.round(Number(p.format.duration)*1000),a.durationMs);}
    const key=`tr01r/${token}/scene-${a.scene}.${isVideo?"mp4":"jpg"}`;
    const thumb=`tr01r/${token}/scene-${a.scene}-thumb.jpg`;
    const thumbPath=path.join(out,`source-${a.scene}-thumb.jpg`);
    run("ffmpeg",["-y","-v","error","-i",file,"-vf","scale=480:-2","-frames:v","1","-threads","1",thumbPath]);
    await storage.put(key,bytes,{system:true}); await storage.put(thumb,await readFile(thumbPath),{system:true});
    const subject=[["engineers","bridge","inspection","component"],["Chesapeake","City","bridge","engineer","platform","deck","access"],["Sydney","Harbour","bridge","steel","maintenance","worker"]][i];
    const action=[["inspect","inspection","investigation"],["inspection","access","reach"],["maintenance","painting","protecting","corrosion"]][i];
    const row=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:a.kind,sourceKind:"stock",provider:"fixture-authorized-source",providerAssetId:`${token}-${a.scene}`,sourcePageUrl:a.sourcePageUrl,storageKey:key,contentHash:checksum,bytes:bytes.length,width:a.width,height:a.height,durationMs:a.durationMs??null,licenseLabel:a.license,licenseUrl:a.licenseUrl,attributionRequired:false,attributionText:a.creator,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum,thumbnailKey:thumb,audioStreams:0,sourceIdentity:a.sourceUrl,verifiedDimensions:[a.width,a.height]}),requestJson:JSON.stringify({subject:[...subject,"river","banks","bridge","distance","structure"],action:[...action,"crossing","look","span"],focalRegion:i===0?"left":"center",thumbnailKey:thumb,faceStatus:"unknown",storyMutedVideo:isVideo})}});
    mediaIds.push(row.id);
  }
  const narration=scenes.map(s=>s.narration).join("\n\n");
  const created=await json("POST","/api/projects",{lane:"story",title,topic:"Controlled bridge transition style matrix (not a documentary)",voice:"kokoro:am_michael",script:narration,scenes});
  const route=`/api/projects/${created.project.id}`;
  await json("POST",route+"/plan",{});
  // Explicit test fixture seed, from actual previous authorized movie audio
  // and original measured sentence windows (not invented word timestamps).
  const audioHash=hash(audio), storageKey=`${created.project.id}/narration.wav`, localPath=safeAssetPath(storageKey);
  await mkdir(path.dirname(localPath),{recursive:true});await writeFile(localPath,audio);
  const narrationAsset=await db.assetRecord.create({data:{projectId:created.project.id, organizationId:org, assetId:"narration-audio",kind:"audio",sourceKind:"uploaded",provider:"kokoro-local",storageKey,contentHash:audioHash,durationMs,license:"Owner-authorized prior Kokoro sentence, repeat only for deterministic fixture",bytes:audio.length}});
  const spans=Array.from({length:sceneCount},(_,i)=>({id:`sent-${i+1}`,startMs:i*4139,endMs:(i+1)*4139}));
  const receipt=buildAudioReceipt({sourceHash:audioHash,narrationTextHash:localNarrationTextHash(narration),durationMs,sampleRate:48000,channels:2,sentenceSpans:spans,normalization:{applied:true,target:"Previously mastered exact authorized 4.139s narrator excerpt, repeated fixture"},provider:"kokoro-local",model:"Kokoro-82M-v1.0/am_michael"});
  await db.audioReceiptRecord.create({data:{projectId:created.project.id,organizationId:org,sourceHash:audioHash,durationMs,sampleRate:48000,channels:2,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:narrationAsset.id}});
  await json("POST",route+"/plan",{});
  const before=await json("GET",route);
  assert.equal(before.audioReceipt.sourceHash,audioHash);assert.equal(before.audioReceipt.durationMs,durationMs);
  assert.equal(before.planRevision.laneScenes.length,sceneCount);
  assert.deepEqual(before.planRevision.plan.beats.map((b:{narrationWindow:{startMs:number;endMs:number}})=>b.narrationWindow),spans.map(({startMs,endMs})=>({startMs,endMs})));
  evidence.sourceIdentity=source.map(a=>({scene:a.scene,checksum:a.checksum,sourcePageUrl:a.sourcePageUrl,creator:a.creator,license:a.license}));
  evidence.narrationImport={kind:"explicit local repeat fixture seed",audioHash,originalSentenceHash:hash(sentenceBytes),historicalNarrationSource:"Kokoro Michael",durationMs,sentenceSpans:spans,syntheticSpeech:false,repetitions:sceneCount};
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
  assert.equal(captionCues.length,sceneCount);assert.deepEqual(captionCues.map((c:{startMs:number;endMs:number})=>({startMs:c.startMs,endMs:c.endMs})),spans.map(({startMs,endMs})=>({startMs,endMs})));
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
  const choices:Array<{id:string;label:string;durationMs:number;sceneRef:string}>=[];
  const selectBoundary=async(i:number)=>{
    await page.getByRole("tab",{name:"Lane editor"}).click();
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(i+1).click();
    const select=page.getByLabel("Transition style");
    await page.waitForFunction(()=>{const c=document.querySelector<HTMLSelectElement>("select[aria-label='Transition style']");return Boolean(c&&!c.disabled&&c.options.length===18&&!c.options[1]?.disabled);});
    const options=await select.locator("option").evaluateAll(elements=>elements.map(e=>[(e as HTMLOptionElement).value,e.textContent]));
    assert.deepEqual(options,TRANSITIONS.map(t=>[t.id,t.label]));
    const style=TRANSITIONS[i], durationMs=style.id==="cut"?0:Math.round(presetDurationSec(style.id)*1000);
    await select.selectOption(style.id);
    if(style.id!=="cut")assert.equal(Number(await page.getByLabel("Transition duration (ms)").inputValue()),durationMs,`preset ${style.id}`);
    const response=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Save transition"}).click();const saved=await response;assert.ok(saved.ok(),await saved.text());
    await approve();
    await page.reload();
    const fresh=await json("GET",route),scene=fresh.planRevision.laneScenes[i+1];
    assert.equal(scene.storyBoundary.style,style.id);assert.equal(scene.storyBoundary.requestedMs,durationMs);
    choices.push({id:style.id,label:style.label,durationMs,sceneRef:scene.id});
    evidence.choices=choices;await save();
  };
  // First explicit Cut turns on exact cumulative program clock for baseline;
  // remaining un-authored choices are hard cuts, not historical advisory ops.
  await selectBoundary(0);
  const cut=await render("native-all-cut");
  evidence.cut=cut;await save();
  for(let i=1;i<TRANSITIONS.length;i++)await selectBoundary(i);
  assert.deepEqual(choices.map(c=>c.id),TRANSITIONS.map(t=>t.id));
  const changed=await json("GET",route);
  assert.equal(changed.audioReceipt.sourceHash,audioHash);
  assert.deepEqual(media(changed),media(prepared));
  assert.deepEqual(changed.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow),prepared.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow));
  const compiled=storyBoundaryClock(changed.planRevision.laneScenes,changed.planRevision.plan.beats,durationMs,changed.planRevision.plan.fps);
  assert.ok(compiled);const clock=compiled.clock;assert.equal(clock.totalFrames,Math.round(durationMs*clock.fps/1000));
  assert.equal(clock.scenes.length,sceneCount);assert.deepEqual(clock.scenes.slice(1).map(s=>s.style),TRANSITIONS.map(t=>t.id));
  const previewRecords:Array<{id:string;style:string;file:string;sha256:string;startFrame:number;frameCount:number;globalFrame:number;sample:number[]}>=[];
  for(let i=0;i<choices.length;i++){
    const choice=choices[i],window=clock.scenes[i+1];
    await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(i+1).click();
    assert.equal(await page.getByLabel("Transition style").inputValue(),choice.id);
    const frame=window.startFrame+Math.floor(window.fadeFrames/2);
    let file="",sha256="",startFrame=window.startFrame,frameCount=0,previewId="";
    if(choice.id!=="cut"){
      const button=page.getByRole("button",{name:"Render transition preview"});await button.waitFor({timeout:60000});
      await button.click();await page.getByRole("button",{name:"Preview ready"}).waitFor({timeout:180000});
      const status=await json("GET",route+`/transition-preview?sceneRef=${encodeURIComponent(choice.sceneRef)}`),p=status.preview;
      assert.equal(p.status,"ready");assert.equal(p.style,choice.id);assert.equal(p.planRevisionId,changed.planRevision.id);assert.equal(p.planFingerprint,changed.planRevision.fingerprint);
      assert.ok(p.artifactUrl.startsWith(route+"/transition-preview/"));previewId=p.id;startFrame=p.startFrame;frameCount=p.frameCount;
      assert.ok(startFrame<=window.startFrame&&startFrame+frameCount>=window.startFrame+window.fadeFrames);
      const mediaRange=await req.get(base+p.artifactUrl,{headers:{Range:"bytes=0-63"}});assert.equal(mediaRange.status(),206);assert.equal((await mediaRange.body()).length,64);
      const artifact=await req.get(base+p.artifactUrl);assert.ok(artifact.ok());const bytes=await artifact.body();file=path.join(out,`preview-${String(i).padStart(2,"0")}-${choice.id}.mp4`);await writeFile(file,bytes);sha256=hash(bytes);
      const pProbe=probe(file);assert.ok(!pProbe.streams.some((s:{codec_type:string})=>s.codec_type==="audio"));assertClock(file,frameCount,clock.fps);
      assert.equal(Number(pProbe.streams.find((s:{codec_type:string})=>s.codec_type==="video").nb_frames),frameCount);
    }
    const seek=page.getByLabel("Seek preview time");assert.equal(await seek.getAttribute("step"),"1");
    // Seek the actual integer frame, not a rounded 50ms UI label or loading state.
    await seek.fill(String(Math.ceil(frame*1000/clock.fps)));
    await page.getByText("loading frames…",{exact:true}).waitFor({state:"hidden",timeout:30000});
    await page.waitForFunction(f=>{const c=document.querySelector<HTMLCanvasElement>("canvas[aria-label='Video preview canvas']");return c?.dataset.storyPreviewStatus==="ready"&&c.dataset.storyPreviewFrame===String(f);},frame,{timeout:30000});
    const sample=await page.getByLabel("Video preview canvas").evaluate((c:HTMLCanvasElement)=>{
      const ctx=c.getContext("2d");if(!ctx)throw Error("preview sample context unavailable");
      const width=c.width,height=c.height,src=ctx.getImageData(0,0,width,height).data,result:number[]=[];
      for(let by=0;by<18;by++)for(let bx=0;bx<32;bx++){
        const left=Math.floor(bx*width/32),right=Math.floor((bx+1)*width/32),top=Math.floor(by*height/18),bottom=Math.floor((by+1)*height/18);
        let r=0,g=0,b=0,count=0;
        for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const p=(y*width+x)*4;r+=src[p];g+=src[p+1];b+=src[p+2];count++;}
        result.push(Math.round(r/count),Math.round(g/count),Math.round(b/count),255);
      }
      return result;
    });
    await page.screenshot({path:path.join(out,`editor-${String(i).padStart(2,"0")}-${choice.id}.png`)});
    previewRecords.push({id:previewId,style:choice.id,file,sha256,startFrame,frameCount,globalFrame:frame,sample});
    evidence.previews=previewRecords;await save();
    console.log("TR02 actual preview ready",choice.id,frame,sha256||"native cut monitor");
  }
  // Verify all actual options on a narrow inspector too; no overflow.
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    const panel=page.getByRole("region",{name:"Scene transition"});await panel.scrollIntoViewIfNeeded();
    const geometry=await panel.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,width:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(geometry.scroll<=geometry.client+1&&geometry.width<=geometry.viewport+1,`overflow at ${width}: ${JSON.stringify(geometry)}`);
    await page.screenshot({path:path.join(out,`catalog-editor-${width}.png`)});
  }
  const finalRender=await render("native-all-18");
  evidence.final=finalRender;await save();
  const srtAfter=Buffer.from(await(await req.get(base+route+"/export?part=srt")).body());assert.deepEqual(srtAfter,srtBefore);
  const finalPcm=pcm(finalRender.file);assert.deepEqual(pcm(cut.file),finalPcm);
  assertClock(cut.file,clock.totalFrames,clock.fps);assertClock(finalRender.file,clock.totalFrames,clock.fps);
  const samples=previewRecords.map(p=>p.globalFrame);
  const finalPixels=pixelsAt(finalRender.file,samples);
  const upperMean=(a:Buffer|number[],b:Buffer,rgba:boolean)=>{
    const diffs:number[]=[];for(let y=2;y<12;y++)for(let x=0;x<32;x++)for(let c=0;c<3;c++){const j=y*32+x;diffs.push(Math.abs(a[j*(rgba?4:3)+c]-b[j*3+c]));}
    return diffs.reduce((s,v)=>s+v,0)/diffs.length;
  };
  const proof=previewRecords.map(p=>{
    const frame=getPixel(finalPixels,p.globalFrame),browserMae=upperMean(p.sample,frame,true);
    assert.ok(browserMae<22,`program monitor/export mismatch ${p.style}: ${browserMae}`);
    let previewMae:number|null=null;
    if(p.file){
      const actual=getPixel(pixelsAt(p.file,[p.globalFrame-p.startFrame]),p.globalFrame-p.startFrame);
      previewMae=upperMean(actual,frame,false);
      assert.ok(previewMae<8,`actual native preview/export mismatch ${p.style}: ${previewMae}`);
    }
    return{style:p.style,globalFrame:p.globalFrame,browserMae,previewMae};
  });
  const final=await json("GET",route);assert.deepEqual(media(final),media(prepared));assert.equal(final.audioReceipt.sourceHash,audioHash);
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  evidence.srtSha256=hash(srtAfter);evidence.pcmSha256=hash(finalPcm);evidence.clock=clock;evidence.parity=proof;evidence.passes=true;
  await writeFile(path.join(out,"native-all-18.srt"),srtAfter);await save();
  console.log("TR02 all 18 actual native transitions, real bounded previews, PCM and caption invariants PASS",JSON.stringify(proof));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
