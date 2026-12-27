// LOCAL-ONLY normal Studio editor proof. New fictional SQLite tenant,
// repository-owned stills and a synthetic silent movement fixture (not real
// footage). No provider credentials, generated music or live services.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const base = process.env.TR01_BASE_URL, out = process.env.TR01_EVIDENCE_DIR, chrome = process.env.TR01_CHROME;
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
assert.equal(await db.providerCredential.count(), 0);
const token = randomUUID().slice(0, 10), email = `tr01-${token}@ibismuh.test`, title = `TR01 visual transition fixture ${token}`, password = randomUUID() + "Aa1!";
const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, acceptDownloads: true });
const req = page.request;
let worker: ChildProcess | null = null;
const hash = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const evidence: Record<string, unknown> = { scope: "Native Story API and real Chromium editor, synthetic repository-owned visual fixtures; not a cinematic stock collection", token, chromium: browser.version() };
const save = () => writeFile(path.join(out, "receipt.json"), JSON.stringify(evidence, null, 2) + "\n");
const json = async (method: string, url: string, data?: unknown) => {
  const r = await req.fetch(base + url, { method, data, timeout: 180000 });
  if (!r.ok()) throw Error(`${method} ${url}: ${r.status()} ${(await r.text()).slice(0,400)}`);
  return r.json();
};
const run = (tool: string, args: string[]) => execFileSync(tool, args, { maxBuffer: 256 * 1024 * 1024 });
const probe = (file: string) => JSON.parse(run("ffprobe", ["-v","error","-show_streams","-show_format","-of","json",file]).toString());
const pixels = (file: string, frame: number) => run("ffmpeg", ["-v","error","-i",file,"-vf",`select=eq(n\\,${frame}),scale=32:18`,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"]);
const pcm = (file: string) => run("ffmpeg", ["-v","error","-i",file,"-map","0:a:0","-ar","48000","-ac","2","-f","s16le","-"]);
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
  const scenes=[
    {narration:"A pot of tea begins with fresh water. Fill a clean kettle, and set it on a safe heat source. Watch for the first tiny bubbles. Prepare a clean cup and arrange the tools on a stable table. This gives us time to pay attention to every step of the preparation. Keep the kettle handle away from the edge, and make sure the working surface stays dry before you continue.",visualIntent:"Tea kettle boiling water"},
    {narration:"Measure the tea leaves into a pot. Pour hot water carefully and let the leaves steep. Wait for the colour and aroma to develop. A simple infusion depends on the amount of tea, the temperature of the water, and the length of time we allow the leaves to rest. Notice how the clear water gradually changes colour, as the flavour from the leaves spreads through the whole pot.",visualIntent:"Tea leaves brewing pot"},
    {narration:"When the infusion is ready, pour the tea into the cup. Observe the stream and leave enough space at the top. Serve it where everyone can reach it safely. This final action brings our small preparation story to a close. Take your time and enjoy the result. The arrangement of the cup, the pot and the serving area also makes the final moment easy to follow.",visualIntent:"Tea pouring serving cup"},
  ];
  const clip=path.join(out,"synthetic-silent-motion.mp4");
  run("ffmpeg",["-y","-v","error","-f","lavfi","-i","testsrc2=size=640x360:rate=30","-t","40","-an","-c:v","libx264","-preset","ultrafast","-crf","28","-pix_fmt","yuv420p",clip]);
  const mediaIds:string[]=[];
  for(let i=0;i<3;i++){
    const isVideo=i===2;
    const bytes=await readFile(isVideo?clip:`scripts/golden/story/thumbs/story-0${i+1}.png`), checksum=hash(bytes);
    const key=`tr01/${token}/scene-${i+1}.${isVideo?"mp4":"png"}`;
    const thumb=`tr01/${token}/scene-${i+1}-thumb.png`;
    await storage.put(key,bytes,{system:true});
    await storage.put(thumb,await readFile(`scripts/golden/story/thumbs/story-0${i+1}.png`),{system:true});
    const row=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:isVideo?"video":"image",sourceKind:"stock",provider:"fixture",providerAssetId:`${token}-${i}`,sourcePageUrl:"https://github.com/ibis01/ibismuh-studio",storageKey:key,contentHash:checksum,bytes:bytes.length,width:isVideo?640:1920,height:isVideo?360:1080,durationMs:isVideo?40000:null,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionRequired:false,attributionText:"Repository fixture; synthetic movement, no source audio",rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum,thumbnailKey:thumb,audioStreams:0}),requestJson:JSON.stringify({subject:["tea","kettle","water","leaves","pot","cup"],action:["heat","boiling","brewing","steep","pour","pouring","serving"],focalRegion:"center",thumbnailKey:thumb,faceStatus:"none",storyMutedVideo:isVideo})}});
    mediaIds.push(row.id);
  }
  const created=await json("POST","/api/projects",{lane:"story",title,topic:"Preparing tea water kettle leaves cup",voice:"tongtong",script:scenes.map(s=>s.narration).join("\n\n"),scenes});
  const route=`/api/projects/${created.project.id}`;
  await json("POST",route+"/plan",{});
  await json("POST",route+"/narration",{});
  const before=await json("GET",route);
  assert.equal(before.audioReceipt.provider,"flite");
  assert.equal(before.planRevision.laneScenes.length,3);
  assert.ok(before.audioReceipt.durationMs>=60000&&before.audioReceipt.durationMs<=90000,`fixture narration ${before.audioReceipt.durationMs}ms outside benchmark`);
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
  assert.equal(media(prepared).length,3); assert.equal(media(prepared)[2][1],"video");
  const srtBefore=Buffer.from(await (await req.get(base+route+"/export?part=srt")).body());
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
  await page.getByRole("tab",{name:"Lane editor"}).click();
  await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(1).click();
  const select=page.getByLabel("Transition style");
  await page.waitForFunction(()=>{const control=document.querySelector<HTMLSelectElement>("select[aria-label='Transition style']");return Boolean(control&&!control.disabled&&!control.options[1]?.disabled);});
  await select.selectOption("fade");
  await page.getByLabel("Transition duration (ms)").fill("500");
  const repair=page.waitForResponse(r=>r.url().endsWith(route+"/repair")&&r.request().method()==="POST");
  await page.getByRole("button",{name:"Save transition"}).click();const saved=await repair;assert.ok(saved.ok(),await saved.text());
  await page.reload();await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(1).click();
  assert.equal(await select.inputValue(),"fade");
  const changed=await json("GET",route);
  assert.notEqual(changed.planRevision.id,prepared.planRevision.id);
  assert.equal(changed.audioReceipt.sourceHash,prepared.audioReceipt.sourceHash);
  assert.deepEqual(media(changed),media(prepared));
  assert.deepEqual(changed.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow),prepared.planRevision.plan.beats.map((b:{narrationWindow:unknown})=>b.narrationWindow));
  // Rights/media approvals are explicitly refreshed, not silently inherited.
  await approve();
  await page.reload();await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(1).click();
  const compiled=storyBoundaryClock(changed.planRevision.laneScenes,changed.planRevision.plan.beats,changed.audioReceipt.durationMs,changed.planRevision.plan.fps);
  assert.ok(compiled);const clock=compiled.clock;
  const frame=clock.scenes[1].startFrame, middle=frame+Math.floor(clock.scenes[1].fadeFrames/2),end=frame+clock.scenes[1].fadeFrames-1;
  const previewSamples:Record<string,number[]>={};
  const seek=page.getByLabel("Seek preview time");
  // seek via the actual range control; read real composed Canvas pixels.
  for(const [name,f] of [["first",frame],["middle",middle],["last",end]] as const){
    await seek.fill(String(Math.ceil(f*1000/clock.fps)));
    await page.waitForTimeout(250);
    const canvas=page.getByLabel("Video preview canvas");
    previewSamples[name]=await canvas.evaluate((c:HTMLCanvasElement)=>{const sample=document.createElement("canvas");sample.width=32;sample.height=18;const ctx=sample.getContext("2d");if(!ctx)throw Error("preview sample context unavailable");ctx.drawImage(c,0,0,32,18);return Array.from(ctx.getImageData(0,0,32,18).data);});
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
  const fade=await render("native-fade");
  evidence.fade=fade;await save();
  const srtAfter=Buffer.from(await(await req.get(base+route+"/export?part=srt")).body());
  assert.deepEqual(srtAfter,srtBefore);
  assert.deepEqual(pcm(cut.file),pcm(fade.file));
  const video=(p:typeof cut.probe)=>p.streams.find((s:{codec_type:string})=>s.codec_type==="video");
  assert.equal(Number(video(cut.probe).nb_frames),Number(video(fade.probe).nb_frames));
  assert.equal(Number(video(fade.probe).nb_frames),clock.totalFrames);
  const boundaryPixels={first:diff(pixels(cut.file,frame-1),pixels(fade.file,frame)),middle:diff(pixels(cut.file,middle),pixels(fade.file,middle)),last:diff(pixels(cut.file,end),pixels(fade.file,end)),later:diff(pixels(cut.file,end+5),pixels(fade.file,end+5))};
  // Captions are drawn after the fade, so transition samples may differ at
  // the lower caption band; a visible blend must nonetheless change pixels.
  assert.ok(boundaryPixels.middle>1);assert.ok(boundaryPixels.last<12);assert.ok(boundaryPixels.later<12);
  const parity = Object.fromEntries((["first","middle","last"] as const).map(name=>{
    const f = name==="first"?frame:name==="middle"?middle:end;
    const rgb=pixels(fade.file,f), preview=previewSamples[name];
    assert.equal(preview.length,32*18*4);assert.equal(rgb.length,32*18*3);
    const compare:number[]=[];
    for(let y=2;y<12;y++)for(let x=0;x<32;x++)for(let c=0;c<3;c++){
      const ix=y*32+x;compare.push(Math.abs(preview[ix*4+c]-rgb[ix*3+c]));
    }
    const mean=compare.reduce((a,b)=>a+b,0)/compare.length;
    assert.ok(mean<22,`Preview/export mismatch at ${name}: ${mean}`);return [name,mean];
  }));
  evidence.previewExportMeanRgbDelta=parity;
  const stockFrame=clock.scenes[2].startFrame+8;
  assert.ok(diff(pixels(cut.file,stockFrame),pixels(fade.file,stockFrame))<12);
  const final=await json("GET",route);
  assert.deepEqual(media(final),media(prepared));assert.equal(final.audioReceipt.sourceHash,prepared.audioReceipt.sourceHash);
  assert.equal(await db.usageRecord.count({where:{organizationId:org}}),0);
  evidence.cut=cut;evidence.fade=fade;evidence.clock=clock;evidence.narrationMs=before.audioReceipt.durationMs;evidence.srtSha256=hash(srtAfter);evidence.pcmSha256=hash(pcm(fade.file));evidence.boundaryPixels=boundaryPixels;evidence.previewSamples=previewSamples;evidence.media=media(final);evidence.passes=true;await save();
  console.log("TR01 actual native cut/fade export proof PASS",JSON.stringify(boundaryPixels));
}catch(e){evidence.passes=false;evidence.failure=String(e);await save();throw e;}
finally{if(worker?.pid){try{process.kill(-worker.pid,"SIGTERM");}catch{/* exited */}}await browser.close();await db.$disconnect();}
