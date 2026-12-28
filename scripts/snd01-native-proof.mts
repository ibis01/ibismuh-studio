// LOCAL-ONLY SND01 native Story ambience proof using already authorized sources and narration. Real prior KB04
// public-domain source files and prior owner-authorized narration excerpt are
// supplied separately; not downloaded, fabricated or committed here. Audio
// import is a fixture seed (not an existing production import API). Normal
// editor approval, original wind selection, queue, worker and download remain real.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = process.env.SND01_BASE_URL, out = process.env.SND01_EVIDENCE_DIR, chrome = process.env.SND01_CHROME;
const inputRoot = process.env.SND01_SOURCE_DIR, reference = process.env.SND01_APPROVED_REFERENCE;
if (!inputRoot || !reference) throw Error("SND01 requires authorized local source archive and approved A reference");
if (!base || !/^http:\/\/127\.0\.0\.1:\d+$/.test(base) || !out || !chrome || process.env.NODE_ENV === "production") throw Error("SND01 requires explicit local server, evidence folder and Chromium binary");
for (const line of (await readFile(".env", "utf8")).split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, "");
}
if (!process.env.DATABASE_URL?.startsWith("file:") || process.env.IBISMUH_STUDIO_STORAGE_DRIVER === "s3" || process.env.IBISMUH_STUDIO_TTS_PROVIDER !== "flite") throw Error("Only local SQLite, file storage and local Flite fixture narration");
await mkdir(out, { recursive: true });
const { db } = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
const { buildAudioReceipt, serializeAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const { localNarrationTextHash } = await import("../src/lib/ibismuh/providers/story-local-tts");
const { safeAssetPath } = await import("../src/lib/ibismuh/dto-mappers");
assert.equal(await db.providerCredential.count(), 0);
const token = randomUUID().slice(0, 10), email = `snd01-${token}@ibismuh.test`, title = `SND01 scene ambience fixture ${token}`, password = randomUUID() + "Aa1!";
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
  const account=await json("POST","/api/auth/register",{name:"SND01 fixture",email,password});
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
    const key=`snd01/${token}/scene-${a.scene}.${isVideo?"mp4":"jpg"}`;
    const thumb=`snd01/${token}/scene-${a.scene}-thumb.jpg`;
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
  // Preserve previously selected real A moving crossfades; no new media or speech.
  for(const index of [1,2]) {
    await page.getByRole("tab",{name:"Lane editor"}).click();
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(index).click();
    const select=page.getByLabel("Transition style");
    await page.waitForFunction(()=>{const c=document.querySelector<HTMLSelectElement>("select[aria-label='Transition style']");return Boolean(c&&!c.disabled&&!c.options[1]?.disabled);});
    await select.selectOption("fade");
    await page.getByLabel("Transition duration (ms)").fill("800");
    const pending=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
    await page.getByRole("button",{name:"Save transition"}).click();assert.ok((await pending).ok());
    await approve();await page.reload();
  }
  const baseline=await json("GET",route);
  const offState=await json("GET",route+"/story-sound");
  assert.equal(offState.selection.mode,"off"); assert.equal(offState.selection.fingerprint,null);
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  const off=await render("native-ambience-off");evidence.off=off;await save();
  await page.getByRole("tab",{name:"Pipeline"}).click();
  const choose=page.getByLabel("Scene 2 ambience",{exact:true});
  await choose.waitFor({timeout:60000});assert.ok(!await choose.isDisabled());
  await choose.selectOption("wind");
  await page.getByLabel("Scene 2 ambience gain").fill("0.12");
  const approvalResponse=page.waitForResponse(r=>r.url().endsWith(route+"/story-sound")&&r.request().method()==="POST");
  await page.getByLabel("Save scene ambience approval").click();
  const approved=await approvalResponse;assert.ok(approved.ok(),await approved.text());
  const approvedState=await approved.json();
  assert.equal(approvedState.selection.mode,"scenes");assert.equal(approvedState.selection.cues.length,1);
  assert.equal(approvedState.selection.cues[0].kind,"wind");assert.equal(approvedState.selection.cues[0].gain,.12);
  await page.reload();await page.getByRole("tab",{name:"Pipeline"}).click();
  assert.equal(await page.getByLabel("Scene 2 ambience",{exact:true}).inputValue(),"wind");
  const persisted=await json("GET",route+"/story-sound");
  assert.equal(persisted.selection.fingerprint,approvedState.selection.fingerprint);assert.equal(persisted.stale,false);
  const region=persisted.regions.find((r:{sceneRef:string})=>r.sceneRef===persisted.selection.cues[0].sceneRef);assert.ok(region.approved);
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    await page.getByLabel("Scene 2 ambience",{exact:true}).scrollIntoViewIfNeeded();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);assert.equal(overflow,false);
    await page.screenshot({path:path.join(out,"ambience-editor-"+width+".png")});
  }
  const auditionResponse=page.waitForResponse(r=>r.url().includes(route+"/story-sound/preview?"),{timeout:120000});
  await page.getByLabel("Audition approved scene ambience").click();const audition=await auditionResponse;
  assert.ok(audition.ok(),await audition.text());assert.equal(audition.headers()["x-sound-mix-fingerprint"],persisted.selection.fingerprint);
  const auditionBytes=await audition.body(),auditionFile=path.join(out,"ambience-audition.wav");await writeFile(auditionFile,auditionBytes);
  await page.getByLabel("Approved scene ambience and narration audition").waitFor({timeout:60000});
  evidence.audition={file:auditionFile,sha256:hash(auditionBytes),startSample:region.startSample,fingerprint:persisted.selection.fingerprint};await save();
  const on=await render("native-ambience-wind");evidence.on=on;await save();
  const final=await json("GET",route);
  assert.equal(final.planRevision.id,baseline.planRevision.id);assert.equal(final.planRevision.fingerprint,baseline.planRevision.fingerprint);
  assert.equal(final.audioReceipt.sourceHash,audioHash);assert.deepEqual(media(final),media(prepared));
  const srtAfter=Buffer.from(await(await req.get(base+route+"/export?part=srt")).body());assert.deepEqual(srtAfter,srtBefore);
  const frameHashes=(file:string)=>run("ffmpeg",["-v","error","-i",file,"-map","0:v:0","-an","-f","framemd5","-"]).toString();
  assertClock(off.file,797,30);assertClock(on.file,797,30);assert.equal(frameHashes(off.file),frameHashes(on.file));
  const voiceOff=pcm(off.file),voiceOn=pcm(on.file);assert.equal(voiceOff.length,voiceOn.length);assert.notEqual(hash(voiceOff),hash(voiceOn));
  const alignment=speechAlignment(voiceOn,voiceOff);assert.ok(alignment.correlation>.98&&Math.abs(alignment.lagMs)<=1000/30,JSON.stringify(alignment));
  const previewPcm=pcm(auditionFile);const selected=voiceOn.subarray(region.startSample*4,region.startSample*4+previewPcm.length);assert.equal(previewPcm.length, selected.length);
  // Separate deterministic graph invocations can differ by AAC encoder rounding.
  // Compare the same exact decoded sample indices; no seek or time tolerance.
  let ab=0,aa=0,bb=0,squared=0,n=0;
  for(let i=0;i<selected.length;i+=2){const a=selected.readInt16LE(i)/32768,b=previewPcm.readInt16LE(i)/32768;ab+=a*b;aa+=a*a;bb+=b*b;squared+=(a-b)**2;n++;}
  const previewParity={correlation:ab/Math.sqrt(aa*bb),rmse:Math.sqrt(squared/n),frames:previewPcm.length/4};assert.ok(previewParity.correlation>.9999&&previewParity.rmse<.002,JSON.stringify(previewParity));evidence.previewParity=previewParity;
  const {measureLoudness}=await import("../src/lib/ibismuh/audiomix");const loudness=await measureLoudness(on.file);assert.ok(loudness&&Math.abs(loudness.integratedLUFS+16)<=2&&loudness.truePeakDBTP<=-1);evidence.loudness=loudness;
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  evidence.approvedSound=persisted.selection;evidence.region=region;evidence.srtSha256=hash(srtAfter);evidence.videoFrameMd5Sha256=hash(Buffer.from(frameHashes(on.file)));evidence.speechAlignment=alignment;evidence.previewPcmSha256=hash(previewPcm);evidence.narrationMs=before.audioReceipt.durationMs;evidence.passes=true;await save();
  console.log("SND01 actual native ambience export proof PASS",JSON.stringify(alignment));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
