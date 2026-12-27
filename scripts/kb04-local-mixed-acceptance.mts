// Local isolated tenant benchmark: only fixture seeding writes the DB directly.
// All planning, narration, approved asset binding, rendering and delivery go through
// normal authenticated project endpoints (and the Chromium UI when available).
import { chromium, request, type APIRequestContext, type Page } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import sharp from "sharp";
const out = process.env.KB04_EVIDENCE_DIR;
const mediaDir=process.env.KB04_MEDIA_DIR;
const stockDir=process.env.KB04_STOCK_DIR;
const voice=process.env.KB04_VOICE;
const pilot=process.env.KB04_MODE==="pilot";
if(!out||!mediaDir||!stockDir||!process.env.KB04_CHROME||!["kokoro:am_michael","piper:en_US-joe-medium"].includes(voice??"")) throw new Error("Local evidence/media/stock directories, Chromium and explicit local voice required");
const env = await readFile(".env", "utf8");
for (const line of env.split(/\r?\n/)) { const m = line.match(/^([A-Z0-9_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^"|"$/g, ""); }
if (!process.env.DATABASE_URL?.startsWith("file:")) throw new Error("refuse non-local database");
const {db} = await import("../src/lib/db");
const storage = await import("../src/lib/ibismuh/storage");
type StoryRow = [number,string,string];
type Source = {index:number;title:string;license:string;artist:string;source:string;description:string;download:string;file:string};
const story = JSON.parse(await readFile(path.join(out,"story.json"),"utf8")) as StoryRow[];
const sources = JSON.parse(await readFile(path.join(mediaDir,"assets/sources.json"),"utf8")) as Source[];
const base = process.env.KB04_BASE_URL ?? "http://127.0.0.1:3104";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base)) throw new Error("refuse deployed endpoint");
const user = `kb04-${Date.now()}@ibismuh.test`;
const password = randomBytes(20).toString("hex");
const name = `KB04 How bridges carry our journeys ${Date.now()}`;
let page: Page | null = null; let req: APIRequestContext;
const browser = process.env.KB04_CHROME ? await chromium.launch({ executablePath:process.env.KB04_CHROME, headless:true, args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-software-rasterizer","--no-zygote"] }) : null;
if (browser) { page = await browser.newPage({viewport:{width:1440,height:960},acceptDownloads:true}); req = page.request; } else req = await request.newContext();
const receipt: Record<string,unknown> = {runStartedAt:new Date().toISOString(),transport:page?"Chromium + authenticated project routes":"APIRequestContext only",providerSpend:0,scriptWords:story.reduce((sum,s)=>sum+s[2].split(/\s+/).length,0)};
const save = () => writeFile(path.join(out,"acceptance.json"),JSON.stringify(receipt,null,2));
const json = async (method:string,url:string,data?:unknown) => { const response=await req.fetch(base+url,{method,data,timeout:1_800_000}); const body=await response.json().catch(()=>({})); if (!response.ok()) throw Error(`${method} ${url} ${response.status()} ${JSON.stringify(body).slice(0,300)}`); return body; };
try {
 const register=await json("POST","/api/auth/register",{name:"KB04 local fixture",email:user,password}); if(register.verification?.url) await req.get(new URL(register.verification.url,base).href,{maxRedirects:0});
 const who=await db.user.findUnique({where:{email:user},include:{memberships:true}}); const org=who?.memberships[0]?.organizationId; if(!org) throw Error("missing fixture tenant");
 const assetIds=new Map<number,string>(); const metadata=[];
 for (const row of sources.filter(row=>story.some(s=>s[0]===row.index))) {
  if(!row.artist||!row.source) throw Error(`incomplete rights evidence ${row.title}`);
  const license=row.license==="Public domain"?"PDM-1.0":row.license==="CC0"?"CC0-1.0":row.license==="CC BY 3.0"?"CC-BY-3.0":row.license==="CC BY 4.0"?"CC-BY-4.0":null;
  if(!license) throw Error(`unsupported license ${row.license}`);
  const bytes=await sharp(await readFile(path.isAbsolute(row.file)?row.file:path.join(mediaDir,row.file))).rotate().jpeg({quality:92}).toBuffer(); const dimensions=await sharp(bytes).metadata();
  const thumb=await sharp(bytes).resize({width:480,withoutEnlargement:true}).jpeg({quality:85}).toBuffer(); const checksum=createHash("sha256").update(bytes).digest("hex");
  const key=`story-library/kb04/${row.index}-${checksum.slice(0,12)}.jpg`; const thumbnailKey=key.replace(".jpg",".thumb.jpg"); await storage.put(key,bytes,{system:true});await storage.put(thumbnailKey,thumb,{system:true});
  const sourcePageUrl=`https://commons.wikimedia.org/wiki/${encodeURIComponent(row.title.replace(/ /g,"_"))}`; const licenseUrl=license==="PDM-1.0"?"https://creativecommons.org/publicdomain/mark/1.0/":license==="CC0-1.0"?"https://creativecommons.org/publicdomain/zero/1.0/":`https://creativecommons.org/licenses/by/${license.endsWith("3.0")?"3.0":"4.0"}/`;
  const tag=story.filter(s=>s[0]===row.index).map(s=>s[1]);
  const asset=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"wikimedia",providerAssetId:row.title,sourcePageUrl,storageKey:key,contentHash:checksum,bytes:bytes.length,width:dimensions.width,height:dimensions.height,licenseLabel:license,licenseUrl,attributionRequired:license.startsWith("CC-BY"),attributionText:`${row.artist}; ${row.title}; ${sourcePageUrl}; ${licenseUrl}; resized/recompressed/cropped for documentary`,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({sourcePage:sourcePageUrl,creator:row.artist,currentSource:row.source,thumbnailKey,checksum}),requestJson:JSON.stringify({subject:[row.title,...tag],action:[...tag],focalRegion:row.index===13?"top":"center",thumbnailKey,faceStatus:"unknown",creator:row.artist,currentSource:row.source,metadataLicense:row.license})}});
  assetIds.set(row.index,asset.id);metadata.push({index:row.index,assetId:asset.id,sourcePageUrl,license,licenseUrl,creator:row.artist,source:row.source,checksum,width:dimensions.width,height:dimensions.height});
 }
 const stock=JSON.parse(await readFile(path.join(mediaDir,"stock-manifest.json"),"utf8"));
 for (const row of stock.items) {
   const index=100+row.sceneIndex;
   if(!story.some(s=>s[0]===index))continue;
   const bytes=await readFile(path.join(stockDir,row.local.path));
   const checksum=createHash("sha256").update(bytes).digest("hex");
   if(checksum!==row.local.sha256||bytes.length!==row.local.bytes||row.local.audioPresent)throw Error("stock fixture drift");
   const key=`story-library/kb04/${index}-${checksum.slice(0,12)}.mp4`;
   await storage.put(key,bytes,{system:true});
   const tag=story.filter(s=>s[0]===index).map(s=>s[1]);
   const license=row.license==="US government public domain"?"PDM-1.0":row.license;
   const asset=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"video",sourceKind:"stock",provider:row.sourcePage.includes("wikimedia")?"wikimedia":"dvids",providerAssetId:row.sourceTitle,sourcePageUrl:row.sourcePage,storageKey:key,contentHash:checksum,bytes:bytes.length,width:row.local.width,height:row.local.height,durationMs:Math.round(row.local.durationSeconds*1000),licenseLabel:license,licenseUrl:row.licenseUrl,attributionRequired:false,attributionText:`${row.creator}; ${row.sourceTitle}; ${row.sourcePage}; ${row.licenseUrl}; trimmed and muted`,rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({sourcePage:row.sourcePage,creator:row.creator,currentSource:row.source,checksum,audioStreams:0}),requestJson:JSON.stringify({storyMutedVideo:true,subject:[row.sourceTitle,...tag],action:[...tag],faceStatus:"unknown",creator:row.creator,currentSource:row.source,metadataLicense:row.license})}});
   assetIds.set(index,asset.id);metadata.push({index,assetId:asset.id,sourcePageUrl:row.sourcePage,license,licenseUrl:row.licenseUrl,creator:row.creator,source:row.source,checksum,width:row.local.width,height:row.local.height});
 }
 receipt.assets=metadata; console.log(`Seeded ${assetIds.size} real approved reusable assets`);
 const created=await json("POST","/api/projects",{lane:"story",title:name,topic:"How bridges carry our journeys",contentPolicy:"standard",voice,script:story.map(s=>s[2]).join("\n\n"), scenes:story.map(s=>({narration:s[2],visualIntent:s[1]}))}); const id=created.project.id; receipt.projectId=id; console.log(`project ${id}`);
 const route=`/api/projects/${id}`;
 if(page){ await page.goto(base+"/studio",{timeout:120_000});await page.getByLabel(`Open project ${name}`).click({timeout:60_000});await page.getByRole("tab",{name:"Brief"}).click();await page.getByLabel("Compile plan with the AI planner").click();await page.locator("[data-sonner-toast]").getByText("Plan compiled",{exact:true}).waitFor({timeout:120_000});}
 else await json("POST",route+"/plan",{});
 const compiled=await json("GET",route); if(compiled.planRevision.laneScenes.length!==story.length)throw Error("scene count mismatch");
 if(page){await page.getByRole("tab",{name:"Pipeline"}).click();await page.getByLabel("Generate narration audio with the voice provider").click();await page.locator("[data-sonner-toast]").getByText("Narration generated",{exact:true}).waitFor({timeout:1_800_000});}
 else await json("POST",route+"/narration",{});
 const measured=await json("GET",route); const measuredMs=measured.audioReceipt.durationMs; receipt.measuredMs=measuredMs; console.log(`Measured narration ${measuredMs}ms`); if(measuredMs<(pilot?60000:270000)||measuredMs>(pilot?90000:330000))throw Error("narration outside benchmark window"); if(measured.audioReceipt.provider!==(voice==="kokoro:am_michael"?"kokoro-local":"piper-local"))throw Error("incorrect local provider receipt"); await save();
 const selections=[]; const scenes=measured.planRevision.laneScenes;
 for(let i=0;i<scenes.length;i++){
  const assetId=assetIds.get(story[i][0]); if(!assetId)throw Error(`asset missing ${i}`);
  const reviews=await json("GET",route+"/story-assets"); const review=reviews.scenes.find((s:{sceneId:string})=>s.sceneId===scenes[i].id);
  const candidate=review.match.candidates.find((c:{asset:{id:string}})=>c.asset.id===assetId); const candidateFound=Boolean(candidate);
  if(!candidateFound||!page)throw Error(`missing editor candidate ${i+1}`); if(page && candidateFound){ await page.getByRole("tab",{name:"Lane editor"}).click();await page.getByRole("option").nth(i).click();const image=page.locator(story[i][0]>100?`video[aria-label="candidate ${assetId}"]`:`img[alt="candidate ${assetId}"]`);await image.waitFor({timeout:30000});if(story[i][0]>100){await image.evaluate(async (node:HTMLVideoElement)=>{if(!node.muted)throw Error("stock preview not muted");if(node.readyState===0) await new Promise<void>((resolve,reject)=>{node.addEventListener("loadedmetadata",()=>resolve(),{once:true});node.addEventListener("error",()=>reject(Error("stock preview metadata unavailable")),{once:true});setTimeout(()=>reject(Error("stock preview timeout")),20_000)});});await page.screenshot({path:path.join(out,`video-candidate-${i+1}.png`),fullPage:true});}const card=image.locator("xpath=../..");const decision=page.waitForResponse(r=>r.url().endsWith("/story-assets")&&r.request().method()==="POST");await card.getByRole("button",{name:"Approve"}).click();if(!(await decision).ok())throw Error("editor approval failed"); } else {await json("POST",route+"/story-assets",{sceneId:scenes[i].id,action:"select",assetId});await json("POST",route+"/story-assets",{sceneId:scenes[i].id,action:"approve",assetId});}
  selections.push({sceneId:scenes[i].id,assetId,candidateFound,via:page&&candidateFound?"editor":"authenticated route"});console.log(`scene ${i+1}/${scenes.length} approved (candidate ${candidateFound})`);
 }
 receipt.selections=selections; const reviewed=await json("GET",route+"/story-assets");if(reviewed.scenes.some((s:{selection:{status:string}})=>s.selection.status!=="approved"))throw Error("approval absent");
 if(page){await page.getByRole("tab",{name:"Pipeline"}).click();await page.getByLabel("Generate scene art with the image provider").click();await page.locator("[data-sonner-toast]").getByText("Assets generated",{exact:true}).waitFor({timeout:1_800_000});}else await json("POST",route+"/assets",{});
 const bound=await json("GET",route);const images=bound.assets.filter((a:{kind:string;sourceKind:string})=>["image","video"].includes(a.kind));if(images.length!==story.length||images.some((a:{sourceKind:string})=>a.sourceKind!=="reused"))throw Error("not every scene bound to reused media"); if(images.filter((a:{kind:string})=>a.kind==="video").length!==2)throw Error("stock media not bound");
 receipt.sceneCount=images.length; receipt.artifactPlan={width:bound.planRevision.plan.width,height:bound.planRevision.plan.height,fps:bound.planRevision.plan.fps,revision:bound.planRevision.revision,fingerprint:bound.planRevision.fingerprint};
 await writeFile(path.join(out,"bound-state.json"),JSON.stringify({planRevision:bound.planRevision, assets:bound.assets,audioReceipt:bound.audioReceipt},null,2)); await save();
 if(page){await page.getByRole("tab",{name:"Lane editor"}).click();await page.screenshot({path:path.join(out,"editor-preview.png"),fullPage:true});await page.getByRole("tab",{name:"Pipeline"}).click();await page.getByLabel("Burn visible captions into MP4").check();await page.getByLabel("Start render").click();}else await json("POST",route+"/render",{action:"start"});
 let ready=false; for(let i=0;i<480;i++){ const state=await json("GET",route); console.log(`render ${state.job?.state} ${state.job?.label??""} ${state.job?.progress??""}`); if(state.job?.state==="ready"&&state.job.artifact){if(state.job.captionMode!=="burned")throw Error("render caption mode mismatch");receipt.job=state.job; ready=true;break;} if(["failed","quality-failure","retryable-failure","needs-repair","cancelled"].includes(state.job?.state)){receipt.job=state.job;throw Error(`render failed ${state.job.failureDetail}`);}await new Promise(r=>setTimeout(r,5000)); }
 if(!ready)throw Error("render not ready by timeout");
 if(page){const link=page.getByLabel("Download the validated render artifact");await link.waitFor({timeout:60000});const wait=page.waitForEvent("download");await link.click();const download=await wait;await download.saveAs(path.join(out,"bridges-documentary.mp4"));receipt.editorMP4Download=true;await page.screenshot({path:path.join(out,"editor-delivery.png"),fullPage:true});}else{const video=await req.get(base+route+"/artifact?download=1",{timeout:120000});if(!video.ok())throw Error("artifact download");await writeFile(path.join(out,"bridges-documentary.mp4"),await video.body());receipt.editorMP4Download=false;}
 const srt=await req.get(base+route+"/export?part=srt");if(!srt.ok())throw Error("SRT export");await writeFile(path.join(out,"bridges-documentary.srt"),await srt.body());
 const manifest=await req.get(base+route+"/export");if(!manifest.ok())throw Error("manifest export");await writeFile(path.join(out,"studio-manifest.json"),await manifest.body());
 receipt.mp4Sha256=createHash("sha256").update(await readFile(path.join(out,"bridges-documentary.mp4"))).digest("hex"); receipt.finishedAt=new Date().toISOString();await save();
} catch(error){receipt.error=String(error);await save();throw error;} finally { await browser?.close();await db.$disconnect(); }
