// LOCAL-ONLY owner-selected legacy moving-overlap proof. Real prior KB04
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
const base = process.env.TR01_BASE_URL, out = process.env.TR01_EVIDENCE_DIR, chrome = process.env.TR01_CHROME;
const inputRoot = process.env.TR01R_SOURCE_DIR, reference = process.env.TR01R_APPROVED_REFERENCE;
if (!inputRoot || !reference) throw Error("TR01R requires authorized local source archive and approved A reference");
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !out || !chrome || process.env.NODE_ENV === "production") throw Error("TR01 requires explicit local server, evidence folder and Chromium binary");
for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
if (!process.env.DATABASE_URL?.startsWith("file:") || process.env.IBISMUH_STUDIO_STORAGE_DRIVER === "s3" || process.env.IBISMUH_STUDIO_TTS_PROVIDER !== "flite") throw Error("Only local SQLite, file storage and local Flite fixture narration");
await mkdir(out, { recursive: true });
const { db } = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
const { storyBoundaryClock } = await import("../src/lib/ibismuh/story-boundary");
const { buildAudioReceipt, serializeAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const { localNarrationTextHash } = await import("../src/lib/ibismuh/providers/story-local-tts");
const { safeAssetPath } = await import("../src/lib/ibismuh/dto-mappers");
assert.equal(await db.providerCredential.count(), 0);
const token = randomUUID().slice(0, 10), email = `tr01-${token}@ibismuh.test`, title = `TR01 visual transition fixture ${token}`, password = randomUUID() + "Aa1!";
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
const req = page.request;
let worker: ChildProcess | null = null;
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const evidence: Record<string, unknown> = { scope: "Real prior KB04 public-domain source stills and footage; existing owner-authorized Kokoro narration extracted from approved documentary seeded in fictional tenant with historical measured scene windows. Normal Story editor + durable worker export. No native audio-import API claimed.", token, chromium: browser.version() };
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
  const width=1920,height=1080,size=width*height*3; assert.equal(data.length,ordered.length*size,`decoded frame sample count for ${path.basename(file)}`);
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
// Compare speech, without requiring the normal Story mastering encode to be
// byte-identical to the reference's prior encode. The production limiter has
// a measured small delay; transition variants themselves must match exactly.
function speechAlignment(native: Buffer, approved: Buffer) {
  const samplesNative=Math.floor(native.length/4), samplesReference=Math.floor(approved.length/4);
  function correlation(lag:number,stride:number) {
    const a0=Math.max(0,lag), b0=Math.max(0,-lag), n=Math.min(samplesNative-a0,samplesReference-b0);
    let sumA=0,sumB=0,sumAA=0,sumBB=0,sumAB=0,count=0;
    for(let i=0;i<n;i+=stride) {
      const a=native.readInt16LE((a0+i)*4), b=approved.readInt16LE((b0+i)*4);
      sumA+=a;sumB+=b;sumAA+=a*a;sumBB+=b*b;sumAB+=a*b;count++;
    }
    return (count*sumAB-sumA*sumB)/Math.sqrt((count*sumAA-sumA*sumA)*(count*sumBB-sumB*sumB));
  }
  let best={lagSamples:0,correlation:-1};
  for(let lag=-1600;lag<=1600;lag+=8){const c=correlation(lag,32);if(c>best.correlation)best={lagSamples:lag,correlation:c};}
  const coarse=best.lagSamples;best={lagSamples:coarse,correlation:-1};
  for(let lag=coarse-8;lag<=coarse+8;lag++){const c=correlation(lag,4);if(c>best.correlation)best={lagSamples:lag,correlation:c};}
  return {...best,correlation:correlation(best.lagSamples,1),lagMs:best.lagSamples/48,samplesNative,samplesReference};
}
const diff = (a: Buffer, b: Buffer) => { assert.equal(a.length,b.length); assert.ok(a.length); return a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length; };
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
  const account=await json("POST","/api/auth/register",{name:"TR01 fixture",email,password});
  if (account.verification?.url) await req.get(new URL(account.verification.url,base).href,{maxRedirects:0});
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}), org=user.memberships[0].organizationId;
  const source = JSON.parse(await readFile(path.join(inputRoot,"assets/comparison-inputs-three.json"),"utf8")) as Array<{scene:number;file:string;kind:"image"|"video";sourcePageUrl:string;sourceUrl:string;license:string;licenseUrl:string;creator:string;checksum:string;width:number;height:number;durationMs?:number}>;
  assert.deepEqual(source.map(a=>a.scene),[17,18,19]);
  assert.deepEqual(source.map(a=>a.checksum),[
    "78a4aa42471682a0527e6be746f4dcf9942b262810c18a6092c058b78600edfe",
    "d1b7caa4c245c31df7efb660dbdb6cb766e9b908abc8170c15bfc94c24eb9957",
    "f7d78dfe060b8b636de3a36301d123ae0bf35be3783296effefca2ac4936d6f3",
  ]);
  assert.equal(hash(await readFile(reference)),"e389bd5df3399b55de21b780aaf4bb717e4d6c9a79a58575cbfc7e4c7347e881");
  const audioPath=path.join(inputRoot,"existing-narration-excerpt.wav"), audio=await readFile(audioPath);
  assert.equal(hash(audio),"70bf74e4a499638c2291ae1ffdebb16a4a5f346e62b84cdd9db5accbc3f1d05d");
  const audioProbe=probe(audioPath);
  assert.equal(audioProbe.streams[0].sample_rate,"48000");assert.equal(audioProbe.streams[0].channels,2);
  assert.equal(Math.round(Number(audioProbe.format.duration)*1000),26569);
  const scenes=[
    {narration:"a long standing imperfection from a developing problem that may require closer investigation.",visualIntent:"Engineers inspect bridge component, detail of inspection"},
    {narration:"Some parts are difficult to reach and understand from a distance, which is why inspection needs suitable access equipment, trained personnel, accurate records, and judgments that acknowledge the limitations of what can actually be seen.",visualIntent:"Chesapeake City Bridge inspection engineer in a powered access platform beneath bridge deck"},
    {narration:"Maintenance can involve protecting steel from corrosion, managing water drainage,",visualIntent:"Sydney Harbour Bridge maintenance 1945, worker painting steel to protect it from corrosion"},
  ];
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
    const row=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:a.kind,sourceKind:"stock",provider:"fixture-authorized-source",providerAssetId:`${token}-${a.scene}`,sourcePageUrl:a.sourcePageUrl,storageKey:key,contentHash:checksum,bytes:bytes.length,width:a.width,height:a.height,durationMs:a.durationMs??null,licenseLabel:a.license,licenseUrl:a.licenseUrl,attributionRequired:false,attributionText:a.creator,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum,thumbnailKey:thumb,audioStreams:0,sourceIdentity:a.sourceUrl,verifiedDimensions:[a.width,a.height]}),requestJson:JSON.stringify({subject,action,focalRegion:i===0?"left":"center",thumbnailKey:thumb,faceStatus:"unknown",storyMutedVideo:isVideo})}});
    mediaIds.push(row.id);
  }
  const narration=scenes.map(s=>s.narration).join("\n\n");
  const created=await json("POST","/api/projects",{lane:"story",title,topic:"Bridge inspection and maintenance",voice:"kokoro:am_michael",script:narration,scenes});
  const route=`/api/projects/${created.project.id}`;
  await json("POST",route+"/plan",{});
  // Explicit test fixture seed, from actual previous authorized movie audio
  // and original measured sentence windows (not invented word timestamps).
  const audioHash=hash(audio), storageKey=`${created.project.id}/narration.wav`, localPath=safeAssetPath(storageKey);
  await mkdir(path.dirname(localPath),{recursive:true});await writeFile(localPath,audio);
  const narrationAsset=await db.assetRecord.create({data:{projectId:created.project.id, organizationId:org, assetId:"narration-audio",kind:"audio",sourceKind:"uploaded",provider:"kokoro-local",storageKey,contentHash:audioHash,durationMs:26569,license:"Owner-authorized prior Kokoro documentary narration excerpt",bytes:audio.length}});
  const spans=[{id:"sent-1",startMs:0,endMs:6244},{id:"sent-2",startMs:6244,endMs:21369},{id:"sent-3",startMs:21369,endMs:26569}];
  const receipt=buildAudioReceipt({sourceHash:audioHash,narrationTextHash:localNarrationTextHash(narration),durationMs:26569,sampleRate:48000,channels:2,sentenceSpans:spans,normalization:{applied:true,target:"Previously mastered narrator excerpt; original source receipt retained"},provider:"kokoro-local",model:"Kokoro-82M-v1.0/am_michael"});
  await db.audioReceiptRecord.create({data:{projectId:created.project.id,organizationId:org,sourceHash:audioHash,durationMs:26569,sampleRate:48000,channels:2,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:narrationAsset.id}});
  await json("POST",route+"/plan",{});
  const before=await json("GET",route);
  assert.equal(before.audioReceipt.provider,"kokoro-local");
  assert.equal(before.audioReceipt.sourceHash,audioHash);assert.equal(before.audioReceipt.durationMs,26569);
  assert.equal(before.planRevision.laneScenes.length,3);
  evidence.sourceIdentity=source.map(a=>({scene:a.scene,checksum:a.checksum,sourcePageUrl:a.sourcePageUrl,creator:a.creator,license:a.license}));
  evidence.narrationImport={kind:"explicit local fixture seed",audioHash,historicalNarrationSource:"Kokoro Michael",durationMs:26569,sentenceSpans:spans,syntheticSpeech:false};
  const approve=async()=>{
    const reviews=await json("GET",route+"/story-assets");
    assert.equal(reviews.scenes.length,3);
    for(const [i,scene] of reviews.scenes.entries()){
      assert.ok(scene.match.candidates.some((c:{asset:{id:string}})=>c.asset.id===mediaIds[i]),`selected asset missing from candidate set ${i}`);
      await json("POST",route+"/story-assets",{action:"approve",sceneId:scene.sceneId,assetId:mediaIds[i]});
    }
  };
  await approve(); await json("POST",route+"/assets",{}); await approve();
  const prepared=await json("GET",route);
  const media=(state:typeof prepared)=>state.assets.filter((a:{kind:string})=>a.kind!=="audio").map((a:{contentHash:string;sceneRef:string;kind:string})=>[a.sceneRef,a.kind,a.contentHash]).sort();
  assert.equal(media(prepared).length,3); assert.equal(media(prepared)[1][1],"video");
  const srtBefore=Buffer.from(await (await req.get(base+route+"/export?part=srt")).body());
  const referenceSrt=await readFile(path.join(inputRoot,"TR01R-comparison.srt"),"utf8");
  assert.equal(srtBefore.toString().trim(),referenceSrt.trim(),"Native plan must reproduce prior exact seven caption cues");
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
  await page.getByRole("tab",{name:"Lane editor"}).click();
  await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(1).click();
  const cutRepair=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Save transition"}).click();
  assert.ok((await cutRepair).ok(), "explicit cut revision must save");
  await approve();
  await page.reload();
  const cut=await render("native-cut");
  evidence.cut=cut;evidence.narrationMs=before.audioReceipt.durationMs;evidence.media=media(prepared);await save();
  for(const index of [1,2]) {
    await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(index).click();
    const select=page.getByLabel("Transition style");
    await page.waitForFunction(()=>{const c=document.querySelector<HTMLSelectElement>("select[aria-label='Transition style']");return Boolean(c&&!c.disabled&&!c.options[1]?.disabled);});
    await select.selectOption("fade");await page.getByLabel("Transition duration (ms)").fill("800");
    const repair=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Save transition"}).click();const saved=await repair;assert.ok(saved.ok(),await saved.text());
    await approve();
    await page.reload();await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(index).click();
    assert.equal(await page.getByLabel("Transition style").inputValue(),"fade");
  }
  const changed=await json("GET",route);
  assert.notEqual(changed.planRevision.id,prepared.planRevision.id);
  assert.equal(changed.audioReceipt.sourceHash,prepared.audioReceipt.sourceHash);
  assert.deepEqual(media(changed),media(prepared));
  assert.deepEqual(changed.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow),prepared.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow));
  const compiled=storyBoundaryClock(changed.planRevision.laneScenes,changed.planRevision.plan.beats,changed.audioReceipt.durationMs,changed.planRevision.plan.fps);
  assert.ok(compiled);const clock=compiled.clock;
  assert.equal(clock.totalFrames,797);
  assert.deepEqual(clock.scenes.map(s=>s.sourceFrameCount),[211,478,156]);
  const samples=clock.scenes.slice(1).flatMap((window,i)=>[["first",window.startFrame],["middle",window.startFrame+Math.floor(window.fadeFrames/2)],["last",window.startFrame+window.fadeFrames-1],["next",window.startFrame+window.fadeFrames]].map(([n,f])=>[`boundary-${i+1}-${n}`,Number(f)] as const));
  const previewSamples:Record<string,number[]>={};
  const seek=page.getByLabel("Seek preview time");
  assert.equal(await seek.getAttribute("step"),"1");
  assert.equal(await page.getByLabel("Operations row").locator('[title^="transition ·"]').count(),2);
  // seek via the actual range control; read real composed Canvas pixels.
  for(const [name,f] of samples){
    await seek.fill(String(Math.ceil(f*1000/clock.fps)));
    await page.getByText("loading frames…",{exact:true}).waitFor({state:"hidden",timeout:30000});
    await page.waitForFunction(f=>{const c=document.querySelector<HTMLCanvasElement>("canvas[aria-label=\"Video preview canvas\"]");return c?.dataset.storyPreviewStatus==="ready"&&c.dataset.storyPreviewFrame===String(f);},f,{timeout:30000});
    const canvas=page.getByLabel("Video preview canvas");
    previewSamples[name]=await canvas.evaluate((c:HTMLCanvasElement)=>{
      const ctx=c.getContext("2d");if(!ctx)throw Error("preview sample context unavailable");
      const width=c.width,height=c.height,src=ctx.getImageData(0,0,width,height).data, result:number[]=[];
      for(let by=0;by<18;by++)for(let bx=0;bx<32;bx++){
        const left=Math.floor(bx*width/32),right=Math.floor((bx+1)*width/32),top=Math.floor(by*height/18),bottom=Math.floor((by+1)*height/18);
        let r=0,g=0,b=0,count=0;
        for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){const i=(y*width+x)*4;r+=src[i];g+=src[i+1];b+=src[i+2];count++;}
        result.push(Math.round(r/count),Math.round(g/count),Math.round(b/count),255);
      }
      return result;
    });
    await page.screenshot({path:path.join(out,`preview-${name}.png`)});
  }
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    const panel=page.getByRole("region",{name:"Scene transition"});
    await panel.scrollIntoViewIfNeeded();
    const geometry=await panel.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,width:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(geometry.scroll<=geometry.client+1&&geometry.width<=geometry.viewport+1,`overflow at ${width}: ${JSON.stringify(geometry)}`);
    await page.screenshot({path:path.join(out,`editor-${width}.png`)});
  }
  evidence.previewSamples=previewSamples; evidence.clock=clock;await save();
  const fade=await render("native-fade");
  evidence.fade=fade;await save();
  const srtAfter=Buffer.from(await(await req.get(base+route+"/export?part=srt")).body());
  assert.deepEqual(srtAfter,srtBefore);
  const fadePcm=pcm(fade.file);assert.deepEqual(pcm(cut.file),fadePcm);
  const alignment=speechAlignment(fadePcm,pcm(reference));
  assert.ok(alignment.correlation>.99 && Math.abs(alignment.lagMs)<=1000/30,`Narration differs from approved A: ${JSON.stringify(alignment)}`);
  evidence.approvedASpeechAlignment=alignment;
  const video=(p:typeof cut.probe)=>p.streams.find((s:{codec_type:string})=>s.codec_type==="video");
  assert.equal(Number(video(cut.probe).nb_frames),Number(video(fade.probe).nb_frames));
  assert.equal(Number(video(fade.probe).nb_frames),clock.totalFrames);
  assertClock(cut.file,clock.totalFrames,clock.fps);assertClock(fade.file,clock.totalFrames,clock.fps);
  const frames=samples.map(([,f])=>f), cutPixels=pixelsAt(cut.file,frames), fadePixels=pixelsAt(fade.file,frames), approvedPixels=pixelsAt(reference,frames);
  const boundaryPixels = Object.fromEntries(samples.map(([name,f])=>[name,diff(getPixel(cutPixels,f),getPixel(fadePixels,f)) ]));
  assert.ok(boundaryPixels["boundary-1-middle"]>1 && boundaryPixels["boundary-2-middle"]>1);
  const referenceParity=Object.fromEntries(samples.map(([name,f])=>[name,diff(getPixel(approvedPixels,f),getPixel(fadePixels,f))]));
  // The owner-selected A reference uses the full visual-only legacy graph.
  // Real production has a separate encoding pass; allow bounded codec
  // tolerance, never accept the rejected held-frame approximation.
  for(const [name,mean] of Object.entries(referenceParity)) assert.ok(mean<5,`Owner-selected legacy A frame mismatch at ${name}: ${mean}`);
  const parity = Object.fromEntries(samples.map(([name,f])=>{
    const rgb=getPixel(fadePixels,f), preview=previewSamples[name];
    assert.equal(preview.length,32*18*4);assert.equal(rgb.length,32*18*3);
    const compare:number[]=[];
    for(let y=2;y<12;y++)for(let x=0;x<32;x++)for(let c=0;c<3;c++){
      const ix=y*32+x;compare.push(Math.abs(preview[ix*4+c]-rgb[ix*3+c]));
    }
    const mean=compare.reduce((a,b)=>a+b,0)/compare.length;
    assert.ok(mean<22,`Preview/export mismatch at ${name}: ${mean}`);return [name,mean];
  }));
  evidence.previewExportMeanRgbDelta=parity;evidence.approvedAFrameMeanRgbDelta=referenceParity;
  const final=await json("GET",route);
  assert.deepEqual(media(final),media(prepared));assert.equal(final.audioReceipt.sourceHash,prepared.audioReceipt.sourceHash);
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  evidence.cut=cut;evidence.fade=fade;evidence.clock=clock;evidence.narrationMs=before.audioReceipt.durationMs;evidence.srtSha256=hash(srtAfter);evidence.pcmSha256=hash(fadePcm);evidence.boundaryPixels=boundaryPixels;evidence.previewSamples=previewSamples;evidence.media=media(final);evidence.passes=true;await save();
  console.log("TR01R actual native moving overlap export proof PASS",JSON.stringify(boundaryPixels));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
