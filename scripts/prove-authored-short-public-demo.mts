// Opt-in public fictional educational benchmark through the actual V11 route and durable queue.
// Local pinned Piper narration, four pinned CC0 photographs, no music, no paid or live provider calls.
// An isolated fixture owner acts only for this public benchmark, not a user's saved deck or private approval.
// Prepare a fresh generated SQLite DB in a mode-0700 /tmp/studio-short-proof-* dir.
// STUDIO_SHORT_PUBLIC_DEMO_PROOF=1 STUDIO_SHORT_PROOF_DIR=<dir> DATABASE_URL=file:<dir>/fixture.db
// NODE_ENV=test node --import tsx scripts/prove-authored-short-public-demo.mts
import assert from "node:assert/strict";
import { randomBytes,createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawnSync } from "node:child_process";
import sharp from "sharp";
import { NextRequest } from "next/server";
import {suggestBookends,applyBookendChoice,type BookendRow,type BookendContext} from "../src/lib/ibismuh/authored-slide-bookends";
import type { AuthoredSlideAssetDTO } from "../src/lib/ibismuh/authored-slides-contract";

assert.equal(process.env.STUDIO_SHORT_PUBLIC_DEMO_PROOF,"1");
assert.equal(process.env.NODE_ENV,"test");
assert.equal(process.env.STUDIO_SHORT_PUBLIC_DEMO_APPROVED,"1","Explicit one-shot public fixture proof authorization required");
for(const key of ["VERCEL","VERCEL_ENV","FLY_MACHINE_ID","FLY_ALLOC_ID","FLY_APP_NAME"])assert.ok(!process.env[key],"Refuse deployed environment");
const root=process.env.STUDIO_SHORT_PROOF_DIR??"";
assert.match(root,/^\/tmp\/studio-short-proof-[A-Za-z0-9_-]{6,80}$/);
assert.equal(await fs.realpath(root),root);
assert.equal((await fs.stat(root)).mode&0o077,0);
assert.equal(process.env.DATABASE_URL,"file:"+root+"/fixture.db");
const dbStat=await fs.lstat(root+"/fixture.db");assert.ok(dbStat.isFile()&&dbStat.nlink===1);
assert.equal(await fs.realpath(root+"/fixture.db"),root+"/fixture.db");
assert.match(await fs.readFile(new URL("../node_modules/.prisma/client/schema.prisma",import.meta.url),"utf8"),/datasource\s+db\s*\{\s*provider\s*=\s*"sqlite"/);
const storage=path.join(root,"storage"),out=path.join(root,"evidence"),scratch=path.join(root,"diagnostic");
for(const dir of [storage,out,scratch])await fs.mkdir(dir,{mode:0o700});
const mark="shortproof"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=storage;
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
const python=process.env.IBISMUH_LOCAL_TTS_PYTHON??"",models=process.env.IBISMUH_LOCAL_TTS_MODEL_DIR??"";
assert.ok(path.isAbsolute(python)&&path.isAbsolute(models));assert.equal(await fs.realpath(models),models);assert.ok(models.startsWith(root+"/"));
assert.ok(python.startsWith(root+"/"),"Fixture-only provisioned Python executable required");await fs.access(python);
const {__installTestTransport,isHermeticNetGuardTransport}=await import("../src/lib/ibismuh/net-guard");
assert.equal(isHermeticNetGuardTransport(),false);
const originalFetch=globalThis.fetch;let deniedFetch=0,deniedTransport=0,reviewTransport=0;
globalThis.fetch=async()=>{deniedFetch++;throw Error("Network forbidden in V11 proof");};
__installTestTransport(async()=>{deniedTransport++;throw Error("Provider transport forbidden in V11 proof");});
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {signToken,createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {POST:sourceReview}=await import("../src/app/api/videos/authored-slide-assets/commons/route");
const {readCommonsStillCandidate,verifyCommonsStillBytes,commonsStillPageUrl}=await import("../src/lib/ibismuh/commons-verified-still");
const {suggestProcessIllustration,processIllustrationSignal}=await import("../src/lib/ibismuh/authored-process-illustration");
const {suggestExplicitGuidedSteps}=await import("../src/lib/ibismuh/authored-guided-flow-plan");
const {compileGuidedDeckPlans}=await import("../src/lib/ibismuh/authored-guided-flow-deck");
const {compilePhotoSignalDeckPlans}=await import("../src/lib/ibismuh/authored-photo-signal-deck");
const {photoSignalActive}=await import("../src/lib/ibismuh/authored-photo-signal");
const {canonicalStringify}=await import("../src/lib/ibismuh/canonical");
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {getApprovedAuthoredNarration}=await import("../src/lib/ibismuh/authored-slide-narration");
const {POST:upload}=await import("../src/app/api/videos/authored-slide-assets/route");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:action,GET:narrationState}=await import("../src/app/api/videos/[id]/authored-slides/narration/route");
const {GET:audio}=await import("../src/app/api/videos/[id]/authored-slides/narration/audio/route");
const {GET:srt}=await import("../src/app/api/videos/[id]/authored-slides/narration/captions/route");
const {POST:preview,GET:state}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {setClaiming,tickQueue}=await import("../src/lib/ibismuh/queue");
const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
const {verifyAuthoredSlideArtifact}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {verifyAuthoredSlideNarration}=await import("../src/lib/ibismuh/authored-slide-audio");
const {photoEditorialBitmapBounds}=await import("../src/lib/ibismuh/authored-slides-contract");
setClaiming(false);registerDefaultHandlers();
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function actor(suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}}),user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Public fictional classroom fixture",passwordHash:"fixture"}});
 await db.membership.create({data:{userId:user.id,organizationId:org.id,role:"owner"}});
 const api=await db.apiToken.create({data:{userId:user.id,organizationId:org.id,jti:mark+suffix,name:"fixture",expiresAt:new Date(Date.now()+7200000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+7200,jti:api.jti,uid:user.id},secret);
 const session=await db.session.create({data:{userId:user.id,organizationId:org.id,expiresAt:new Date(Date.now()+7200000)}});
 const browserToken=await createSignedToken("session",7200,secret,{uid:user.id,jti:session.id});
 return {ctx:{userId:user.id,organizationId:org.id,role:"owner"},token,browserToken};
}
function req(url:string,token:string,body?:unknown){return new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)})});}
const scope=(id:string)=>({params:Promise.resolve({id})});
function command(bin:string,args:string[]){const r=spawnSync(bin,args,{timeout:180000,maxBuffer:32*1024*1024});assert.equal(r.status,0,bin+" failed: "+r.stderr.toString());return r.stdout;}
let activeId:string|undefined,activeToken:string|undefined,accepted:Record<string,unknown>|undefined;
const photoSources=[
  {
    "file": "cpu.jpg",
    "creator": "Vitaly Zdanevich",
    "sourcePageUrl": "https://commons.wikimedia.org/w/index.php?oldid=1098289277&title=File%3ALaptop-intel-core2duo-t5500.jpg",
    "url": "https://upload.wikimedia.org/wikipedia/commons/3/36/Laptop-intel-core2duo-t5500.jpg",
    "bytes": 327090,
    "sha256": "7d4f572ea4ca1e28146244b015637db7b92339851cc19489b86181ad33d476fd",
    "sceneRef": "s2",
    "subject": "Detached Intel Core 2 Duo processor and socket, Sony VAIO VGN-C140G",
    "fileVersion": "2020-05-17T04:03Z"
  },
  {
    "file": "heat-pipe.jpg",
    "creator": "Epbernard; retouched by Jacek Halicki",
    "sourcePageUrl": "https://commons.wikimedia.org/w/index.php?oldid=1049403989&title=File%3ALaptop_CPU_Heat_Pipe_Cross_Section.jpg",
    "url": "https://upload.wikimedia.org/wikipedia/commons/c/ca/Laptop_CPU_Heat_Pipe_Cross_Section.jpg",
    "bytes": 742119,
    "sha256": "1fa0e8af2a13ea1c9528394257ff7574723fe95daf3b2cc59e494ca851d013e8",
    "sceneRef": "s4",
    "subject": "Cross-section of copper heat pipe from 2008 HP laptop; interior and millimeter ruler visible",
    "fileVersion": "2023-03-21T13:30Z"
  },
  {
    "file": "vent.jpg",
    "creator": "Pittigrilli",
    "sourcePageUrl": "https://commons.wikimedia.org/w/index.php?oldid=1086329721&title=File%3AOutlet_of_microprocessor_fan_and_VGA_connector_on_Lenovo_ThinkPad_T410_laptop.jpg",
    "url": "https://upload.wikimedia.org/wikipedia/commons/6/62/Outlet_of_microprocessor_fan_and_VGA_connector_on_Lenovo_ThinkPad_T410_laptop.jpg",
    "bytes": 4440285,
    "sha256": "6e737e086b7c0ef9f445bb19310d7d00726f3f0fdf28cc6cf16f9a70653cd005",
    "sceneRef": "s5",
    "subject": "ThinkPad T410 exhaust outlet and copper cooling fins visible beside VGA connector",
    "fileVersion": "2024-02-04T14:22Z"
  },
  {
    "file": "fan.jpg",
    "creator": "Flanoz",
    "sourcePageUrl": "https://commons.wikimedia.org/w/index.php?oldid=1199106534&title=File%3ALaptop_fan.jpg",
    "url": "https://upload.wikimedia.org/wikipedia/commons/1/1a/Laptop_fan.jpg",
    "bytes": 5738590,
    "sha256": "13705017815e3f0ae8dd9244eb3e7979505dfa5c48e75b1398f3c09d7da7afb6",
    "sceneRef": "s6",
    "subject": "ThinkPad x240 blower fan, copper pipe and housing held in hand",
    "fileVersion": "2021-09-15T15:01Z"
  }
] as const;
try{
 assert.ok(isHermeticNetGuardTransport());
 // Refuse any preexisting private project or shared DB. Never import its records.
 assert.deepEqual(await Promise.all([db.organization.count(),db.user.count(),db.video.count(),db.job.count(),db.mediaAsset.count(),db.providerCredential.count(),db.usageRecord.count()]),[0,0,0,0,0,0,0]);
 const owner=await actor("owner"),foreign=await actor("foreign"),request=(url:string,body?:unknown)=>req(url,owner.token,body);
 const assets:AuthoredSlideAssetDTO[]=[],sourceEvidence:Record<string,unknown>[]=[];
 const inputDir=path.join(root,"photo-input");assert.equal(await fs.realpath(inputDir),inputDir);
 const currentPages=JSON.parse(await fs.readFile(path.join(inputDir,"current-sources.json"),"utf8")).query.pages;
 assert.equal(currentPages.length,4);
 const reviewed=currentPages.map((page:unknown)=>({page,candidate:readCommonsStillCandidate(page)}));
 assert.equal(new Set(reviewed.map((v:{candidate:{pageId:number}})=>v.candidate.pageId)).size,4);
 for(const item of photoSources){
   const name=path.join(inputDir,item.file);const st=await fs.lstat(name);assert.ok(st.isFile()&&!st.isSymbolicLink());assert.equal(st.size,item.bytes);assert.equal(await fs.realpath(name),name);
   const raw=await fs.readFile(name);assert.equal(sha(raw),item.sha256);
   const match=reviewed.find((v:{candidate:{originalUrl:string}})=>v.candidate.originalUrl===item.url);
   assert.ok(match,"Current reviewed Commons page required");
   const {candidate,page}=match;
   assert.equal(candidate.sourceBytes,raw.length);assert.equal(createHash("sha1").update(raw).digest("hex"),candidate.sourceSha1);
   assert.ok(item.creator.startsWith(candidate.creator),"Creator changed");
   if(item.file==="heat-pipe.jpg"){
     const originalReceipt=await verifyCommonsStillBytes(candidate,raw);assert.equal(originalReceipt.contentHash,item.sha256);
     // Actual public metadata and pixels retrieved in the bounded setup step;
     // normal browser review route uses only that fresh response in an isolated
     // hermetic transport. This does not claim live application networking.
     const pinned=JSON.parse(await fs.readFile("docs/quality/shared-media/commons-cc0-public-probe.json","utf8"));
     assert.equal(canonicalStringify(candidate),canonicalStringify(pinned.sourceCandidate),"Previously reviewed source changed");
     __installTestTransport(async url=>{
       const u=new URL(String(url));reviewTransport++;
       if(u.href===commonsStillPageUrl(candidate.pageId).href)return Response.json({query:{pages:[page]}});
       if(u.href===candidate.originalUrl)return new Response(new Uint8Array(raw));
       deniedTransport++;throw Error("Unexpected verified-source fixture transport");
     });
     const sourceReq=(body:unknown)=>new NextRequest("http://localhost/api/videos/authored-slide-assets/commons",{method:"POST",headers:{cookie:SESSION_COOKIE+"="+owner.browserToken,"content-type":"application/json"},body:JSON.stringify(body)});
     try{
       const viewed=await sourceReview(sourceReq({action:"preview",candidate}));assert.equal(viewed.status,200,await viewed.clone().text());
       const view=await viewed.json();assert.equal(view.contentHash,item.sha256);
       const imported=await sourceReview(sourceReq({action:"import",reviewToken:view.reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["heat pipe"],observedAction:["cooling"],faceStatus:"unknown"}));
       assert.equal(imported.status,201,await imported.clone().text());
       const {asset}=await imported.json() as {asset:AuthoredSlideAssetDTO};
       assert.equal(asset.contentHash,item.sha256);assert.equal(asset.sourcePageUrl,candidate.sourcePageUrl);assets.push(asset);
       sourceEvidence.push({file:item.file,sourcePageUrl:candidate.sourcePageUrl,creator:item.creator,license:"CC0-1.0",sourceSha256:item.sha256,storedSha256:asset.contentHash,subject:item.subject,width:asset.width,height:asset.height,admission:"verified-source-review-route",currentSource:candidate});
     } finally {__installTestTransport(async()=>{deniedTransport++;throw Error("Provider transport forbidden in V11 proof");});}
     continue;
   }
   const metadata=await sharp(raw,{limitInputPixels:24_000_000,failOn:"error"}).metadata();assert.equal(metadata.format,"jpeg");assert.equal(metadata.pages??1,1);
   const rotated=[5,6,7,8].includes(metadata.orientation??1);assert.equal(rotated?metadata.height:metadata.width,candidate.width);assert.equal(rotated?metadata.width:metadata.height,candidate.height);
   const bytes=await sharp(raw,{limitInputPixels:24_000_000,failOn:"error"}).rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).webp({lossless:true}).toBuffer();
   const normalized=await sharp(bytes).metadata();assert.ok(!normalized.exif&&!normalized.iptc&&!normalized.xmp);
   const form=new FormData();form.append("file",new File([new Uint8Array(bytes)],item.file+".webp",{type:"image/webp"}));form.append("rights","cc0");form.append("attested","true");form.append("creator",item.creator);form.append("sourcePageUrl",item.sourcePageUrl);
   const response=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:form}));assert.equal(response.status,201,await response.clone().text());
   const {asset}=await response.json() as {asset:AuthoredSlideAssetDTO};assert.equal(asset.width,normalized.width);assert.equal(asset.height,normalized.height);assert.equal(asset.licenseLabel,"CC0-1.0 (uploader attested)");assert.equal(asset.sourcePageUrl,item.sourcePageUrl);assert.equal(asset.attributionText,item.creator);assets.push(asset);
   sourceEvidence.push({file:item.file,sourcePageUrl:item.sourcePageUrl,creator:item.creator,license:"CC0-1.0",sourceSha256:item.sha256,normalizedSha256:asset.contentHash,subject:item.subject,width:asset.width,height:asset.height,admission:"reviewed-source-upload",currentSource:candidate});
 }
 const photo=(i:number)=>{const a=assets[i],ratio=a.width/a.height;return{layout:"photo",image:{assetId:a.assetId,fit:"contain"},...(ratio>=.70&&ratio<=.80?{presentation:"portrait-detail-v1"}:ratio>=1.4&&ratio<=1.8?{presentation:"landscape-detail-v1"}:{})};};
 const guided=(headline:string,narration:string)=>{const steps=suggestExplicitGuidedSteps(narration,8000);assert.ok(steps,"Source-exact process required");return {layout:"steps",headline,narration,steps,presentation:"guided-flow-v1"};};
 // Controlled #252 comparison: only scene 3 changes from guided text to original illustration.
 const processText="First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.";
 const diagram=suggestProcessIllustration(processText,8000);assert.ok(diagram);
 assert.deepEqual(diagram.steps.map(step=>step.symbol),["chip","plate","fan"]);
 const diagramBytes=await sharp(Buffer.from(diagram.svg)).png().toBuffer();
 const diagramMeta=await sharp(diagramBytes).metadata();assert.deepEqual([diagramMeta.width,diagramMeta.height],[1600,1000]);
 await fs.writeFile(path.join(out,"original-process.png"),diagramBytes,{flag:"wx"});
 const diagramForm=new FormData();diagramForm.append("file",new File([new Uint8Array(diagramBytes)],"original-process.png",{type:"image/png"}));diagramForm.append("rights","owned");diagramForm.append("attested","true");diagramForm.append("creator","Studio original schematic");
 const diagramUpload=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+owner.token},body:diagramForm}));assert.equal(diagramUpload.status,201,await diagramUpload.clone().text());
 const {asset:diagramAsset}=await diagramUpload.json() as {asset:AuthoredSlideAssetDTO};assert.deepEqual([diagramAsset.width,diagramAsset.height],[1600,1000]);
 const diagramFocus=processIllustrationSignal(diagram,diagramAsset.contentHash,1);assert.ok(diagramFocus);
 assets.push(diagramAsset);
 sourceEvidence.push({file:"original-process.png",sceneRef:"s3",creator:"Studio original schematic",sourceSha256:sha(diagramBytes),storedSha256:diagramAsset.contentHash,width:1600,height:1000,admission:"original-creator-reviewed-upload"});
 // Same #252 script, voice, scene clocks, four real photos and bookends.
 const sceneSeconds=[7,7,8,7,6,7,6,8];
 const sceneFrames=sceneSeconds.map(s=>s*30),sceneStartFrames=sceneFrames.map((_,i)=>sceneFrames.slice(0,i).reduce((a,b)=>a+b,0));
 const programSeconds=sceneSeconds.reduce((a,b)=>a+b,0),programFrames=programSeconds*30,programSamples=programSeconds*48000;
 assert.equal(programSeconds,56);assert.equal(programFrames,1680);assert.equal(programSamples,2688000);
 const frameCount=(ref:string)=>sceneFrames[Number(ref.slice(1))-1];
 const baselineRows=[
   {layout:"statement",headline:"Why does your laptop get warm?",narration:"Ever felt the bottom of a laptop get warm? That warmth is a clue that it is working."},
   {...photo(0),headline:"The chip makes heat",narration:"The processor works very fast. Some of the electricity it uses becomes heat."},
   {...photo(4),photoSignal:diagramFocus,headline:"Heat follows a path",narration:processText},
   {...photo(1),photoSignal:{assetSha256:assets[1].contentHash,label:"hollow interior",sentenceIndex:0,region:{x:540,y:290,width:225,height:195}},headline:"Heat travels through a pipe",narration:"This cut-open heat pipe shows its metal wall and hollow interior. A sealed pipe carries heat."},
   {...photo(2),headline:"Cooling fins release heat",narration:"These thin metal fins give heat more surface area to move into the passing air."},
   {...photo(3),headline:"The fan moves warm air out",narration:"A small fan pushes air through the fins and out through the laptop vents, removing heat."},
   guided("Let air flow freely","First, use a firm flat surface. Next, keep the vents clear."),
   {layout:"statement",headline:"Chip → metal → air",narration:"Can you name the cooling path? Heat leaves the chip, travels through metal, and escapes with moving air."}
 ].map((row,i)=>({...row,durationMs:sceneSeconds[i]*1000}));
 // Reproduce the actual creator's explicit choices using the production adviser,
 // not hardcoded new layout or fabricated media. The public fixture owner
 // reviews the pinned photos; semantic relevance remains human-reviewed.
 const bookendCtx:BookendContext={aspect:"16:9",narrated:true,captions:true,music:false};
 const draftRows:BookendRow[]=baselineRows.map((row,i)=>{
   const input=row as typeof row & {image?:{assetId:string};presentation?:BookendRow["presentation"];photoSignal?:BookendRow["photoSignal"];steps?:string[]};
   const image=input.image?assets.find(a=>a.assetId===input.image?.assetId)??null:null;
   if(input.image)assert.ok(image);
   return {key:i+1,layout:row.layout as BookendRow["layout"],headline:row.headline,narration:row.narration,durationMs:row.durationMs,image,imageBusy:false,fit:"contain",steps:input.steps??["","",""],...(input.presentation?{presentation:input.presentation}:{}),...(input.photoSignal?{photoSignal:input.photoSignal}:{})};
 });
 const bookends=suggestBookends(draftRows,bookendCtx),opening=bookends.find(c=>c.kind==="photo"&&c.targetKey===1&&c.sourceKey===6),recap=bookends.find(c=>c.kind==="recap"&&c.targetKey===8);
 assert.ok(opening&&opening.kind==="photo"&&recap&&recap.kind==="recap");
 assert.equal(opening.asset.contentHash,assets[3].contentHash);assert.equal(opening.role,"portrait-detail-v1");assert.deepEqual(recap.steps,["Chip","metal","air"]);assert.equal(recap.headline,"Can you name the cooling path?");
 const photos=applyBookendChoice(draftRows,bookendCtx,opening.id);assert.ok(photos);
 const edited=applyBookendChoice(photos,bookendCtx,recap.id);assert.ok(edited);
 for(const [i,row] of edited.entries()){assert.equal(row.narration,baselineRows[i].narration);assert.equal(row.durationMs,baselineRows[i].durationMs);if(i!==0&&i!==7)assert.equal(row,draftRows[i]);}
 const rows=edited.map(row=>({layout:row.layout,headline:row.headline,narration:row.narration,durationMs:row.durationMs,...(row.image?{image:{assetId:row.image.assetId,fit:row.fit}}:{}),...(row.presentation?{presentation:row.presentation}:{}),...(row.photoSignal?{photoSignal:row.photoSignal}:{}),...(row.layout==="steps"?{steps:row.steps}:{})}));
 const source={topic:"Why does a laptop get warm?",aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,captionProfile:"balanced-readable-v1",durationProfile:"short-narrated-v1",rows};
 const created=await create(request("/api/videos/authored-slides",source));assert.equal(created.status,201,await created.clone().text());
 const id=String((await created.json()).video.id),base="/api/videos/"+id,nurl=base+"/authored-slides/narration",ctx=scope(id);activeId=id;activeToken=owner.token;
 const initial=await db.video.findUniqueOrThrow({where:{id}}),deck=readAuthoredSlidesDeck(initial.authoredSlideDeckJson??"");
 assert.ok(deck.version===11&&deck.audioMode==="narrated-captioned");const fp=deck.fingerprint;assert.equal(deck.captionProfile,"balanced-readable-v1");assert.equal(deck.durationProfile,"short-narrated-v1");assert.deepEqual(deck.rows.map(r=>r.durationMs),sceneSeconds.map(s=>s*1000));const guidedRefs=deck.rows.filter(r=>r.presentation==="guided-flow-v1").map(r=>r.sceneRef);assert.deepEqual(guidedRefs,["s7"]);assert.equal(deck.rows[2].image?.contentHash,diagramAsset.contentHash);assert.equal(deck.rows[2].photoSignal?.label,"plate");
 const portrait=deck.rows.findIndex(r=>r.presentation==="portrait-detail-v1")+1,landscape=deck.rows.findIndex(r=>r.presentation==="landscape-detail-v1")+1;
 assert.ok(portrait>0&&landscape>0,"Both real-photo editorial roles must be exercised");
 assert.equal((await render(request(base+"/render",{mode:"slides",expectedFingerprint:fp,music:false,subtitles:true}),ctx)).status,409);
 async function runOnce(kind:"voiceover"|"render",response:Response,sceneRef:string|null=null,expected?:{narrationFingerprint:string;captionFingerprint:string;guidedFlowFingerprint:string;photoSignalFingerprint:string}){
   assert.equal(response.status,202,await response.clone().text());
   const pending=await db.job.findFirstOrThrow({where:{entityId:id,kind,status:"pending"}});
   assert.equal(pending.attempts,0);
   if(kind==="voiceover")assert.deepEqual(JSON.parse(pending.payload??""),{authoredNarration:{version:1,deckFingerprint:fp}});
   else assert.deepEqual(JSON.parse(pending.payload??""),{authoredSlides:{fingerprint:fp,sceneRef,...expected}});
   setClaiming(true);try{await tickQueue();}finally{setClaiming(false);}
   const deadline=Date.now()+20*60*1000;
   for(;;){const job=await db.job.findUniqueOrThrow({where:{id:pending.id}});if(job.status==="done"){assert.equal(job.attempts,1);return {id:job.id,leaseToken:job.leaseToken,attempts:job.attempts};}if(job.status!=="running")throw Error("Fixture job not running (no retry): "+job.status+" "+(job.error??""));assert.ok(Date.now()<deadline,"Fixture timed out, normal cancel follows");await wait(500);}
 }
 const voiceJob=await runOnce("voiceover",await action(request(nurl,{action:"generate",expectedFingerprint:fp}),ctx));
 const unapproved=await narrationState(request(nurl),ctx);assert.equal(unapproved.status,200);const take=(await unapproved.json()).narration;
 assert.ok(take&&!take.approved);assert.equal(take.voice,source.voice);assert.equal(take.receipt.provider,"piper-local");assert.equal(take.receipt.durationMs,programSeconds*1000);assert.equal(take.receipt.sampleRate,48000);assert.equal(take.receipt.channels,2);
 const spokenSamples=take.rows.reduce((n:number,r:{speechSamples:number})=>n+r.speechSamples,0);assert.ok(spokenSamples<=programSamples&&2*(programSamples-spokenSamples)<=697425,"At least half of prior appended padding must be removed, without speech overflow");
 assert.equal(take.rows.length,8);for(const [i,r] of take.rows.entries()){assert.equal(r.startSample,sceneStartFrames[i]*1600);assert.equal(r.endSample-r.startSample,sceneFrames[i]*1600);assert.ok(r.paddedSamples>=0&&r.paddedSamples<=Math.round(1.8*48000),"Individual unused hold exceeds measured target");}
 const audition=await audio(request(nurl+"/audio"),ctx);assert.equal(audition.status,200);const wav=Buffer.from(await audition.arrayBuffer()),wavPath=path.join(out,"public-demo-narration.wav");assert.equal(wav.length,44+programSamples*4);assert.equal(sha(wav),take.receipt.sourceHash);await fs.writeFile(wavPath,wav,{flag:"wx",mode:0o600});
 // Isolated fictional test owner explicitly approves the actual measured take; not a customer's real approval.
 const approved=await action(request(nurl,{action:"approve",expectedFingerprint:fp,expectedNarrationFingerprint:take.fingerprint}),ctx);assert.equal(approved.status,200,await approved.clone().text());
 const ns=await narrationState(request(nurl),ctx);assert.equal(ns.status,200);const review=await ns.json();
 assert.equal(review.narration.approved,true);assert.equal(review.narration.fingerprint,take.fingerprint);assert.equal(review.narration.receipt.sourceHash,take.receipt.sourceHash);
 assert.equal(review.captions.timingSource,"sentence-timestamps/proportional-words");
 const norm=(text:string)=>text.replace(/\s+/g," ").trim();
 assert.equal(norm(review.captions.cues.map((cue:{text:string})=>cue.text).join(" ")),norm(rows.map(row=>row.narration).join(" ")));
 assert.equal(norm(rows.map(row=>row.narration).join(" ")).split(" ").length,122);
 assert.ok(review.captions.cues.every((cue:{startMs:number;endMs:number})=>cue.endMs-cue.startMs>=1500),"No flashing caption fragments");
 const captions=await srt(request(nurl+"/captions"),ctx);assert.equal(captions.status,200);await fs.writeFile(path.join(out,"public-demo.srt"),await captions.text(),{flag:"wx"});
 assert.equal((await state(req(base+"/authored-slides",foreign.token),ctx)).status,404);
 const approvedMeasured=await withCtx(owner.ctx,async()=>getApprovedAuthoredNarration(await db.video.findUniqueOrThrow({where:{id}})));
 assert.ok(approvedMeasured.captions);const plans=compileGuidedDeckPlans(deck,guidedRefs,{...approvedMeasured,deckFingerprint:fp,captions:approvedMeasured.captions});assert.ok(plans.ok,JSON.stringify(plans));
 assert.deepEqual(Object.keys(plans.plans),guidedRefs);
 const signals=compilePhotoSignalDeckPlans(deck,{...approvedMeasured,deckFingerprint:fp,captions:approvedMeasured.captions});assert.ok(signals.ok,JSON.stringify(signals));
 assert.deepEqual(Object.keys(signals.plans),["s3","s4"]);const diagramPlan=signals.plans.s3;assert.equal(diagramPlan.label,"plate");assert.equal(diagramPlan.sentenceIndex,1);assert.equal(diagramPlan.assetSha256,diagramAsset.contentHash);const diagramActiveCount=Array.from({length:frameCount("s3")},(_,f)=>photoSignalActive(diagramPlan,f*1000/30)).filter(Boolean).length;assert.ok(diagramActiveCount>=36&&diagramActiveCount<frameCount("s3"));const signal=signals.plans.s4;assert.equal(signal.label,"hollow interior");assert.equal(signal.assetSha256,assets[1].contentHash);
 const activeFrameCount=Array.from({length:frameCount("s4")},(_,f)=>photoSignalActive(signal,f*1000/30)).filter(Boolean).length;assert.ok(activeFrameCount>=36&&activeFrameCount<frameCount("s4"));
 const expected={narrationFingerprint:take.fingerprint,captionFingerprint:review.captions.fingerprint,guidedFlowFingerprint:plans.fingerprint,photoSignalFingerprint:signals.fingerprint};
 const indices=[1,3,4,8],previewJobs=[];assert.equal(portrait,1);assert.equal(landscape,3);assert.equal(deck.rows[3].presentation,"landscape-detail-v1");assert.equal(deck.rows[7].spec.layout,"steps");assert.deepEqual(deck.rows[7].spec.steps.map(s=>s.label),["Chip","metal","air"]);assert.equal(deck.rows[7].spec.headline,"Can you name the cooling path?");
 for(const index of indices)previewJobs.push(await runOnce("render",await preview(request(base+"/authored-slides",{action:"preview",sceneRef:"s"+index,expectedFingerprint:fp}),ctx),"s"+index,expected));
 const readiness=await state(request(base+"/authored-slides"),ctx);assert.equal(readiness.status,200);assert.deepEqual((await readiness.json()).previewReadyIndices,indices);
 const finalJob=await runOnce("render",await render(request(base+"/render",{mode:"slides",expectedFingerprint:fp,music:false,subtitles:true}),ctx),null,expected);
 const finalState=await state(request(base+"/authored-slides"),ctx);assert.equal(finalState.status,200);assert.equal((await finalState.json()).finalReady,true);
 const fresh=await db.video.findUniqueOrThrow({where:{id}}),receipts=JSON.parse(fresh.authoredSlideArtifactsJson??"");assert.equal(fresh.hasVideo,true);assert.equal(fresh.authoredSlideDeckJson,initial.authoredSlideDeckJson);
 async function download(query:string,name:string,frames:number,r:Record<string,unknown>,narrated=false){
   const response=await mp4(request(base+"/mp4"+query),ctx);assert.equal(response.status,200);assert.match(response.headers.get("content-type")??"",/^video\/mp4/);
   const bytes=Buffer.from(await response.arrayBuffer()),file=path.join(out,name);assert.equal(bytes.length,r.bytes);assert.equal(sha(bytes),r.sha256);await fs.writeFile(file,bytes,{flag:"wx"});await verifyAuthoredSlideArtifact(file,frames,"16:9",narrated);return{file,sha256:sha(bytes),bytes:bytes.length,frames};
 }
 const movie=await download("","public-demo-56s.mp4",programFrames,receipts.final,true),previews=[];
 for(const index of indices)previews.push(await download("?variant=scene-preview&n="+index,"preview-s"+index+".mp4",sceneFrames[index-1],receipts["s"+index]));
 const actualNarrationQc=await verifyAuthoredSlideNarration(movie.file,{path:wavPath,sha256:take.receipt.sourceHash,samples:programSamples});assert.deepEqual(actualNarrationQc,receipts.final.narrationQc);
 const roleRows=deck.rows.filter(r=>r.presentation==="portrait-detail-v1"||r.presentation==="landscape-detail-v1");
 assert.deepEqual(receipts.final.photoEditorialQc.map((r:{sceneRef:string})=>r.sceneRef),roleRows.map(r=>r.sceneRef));
 for(const [i,row] of roleRows.entries()){
   assert.ok(row.image&&row.presentation);const bounds=photoEditorialBitmapBounds(row.presentation,true,row.image),q=receipts.final.photoEditorialQc[i];
   assert.equal(q.role,row.presentation);assert.equal(q.checkedFrames,frameCount(row.sceneRef));assert.ok(q.minBitmapArea>=bounds.minArea*.99&&q.maxBitmapArea>=bounds.maxArea*.99&&q.maxBitmapArea<=bounds.maxArea*1.01&&q.maxBitmapArea>q.minBitmapArea&&q.minTitleGap>=12&&q.minContrast>=4.5&&q.maxContentBottom<=792&&q.settledOpacity===1);
   if(indices.includes(Number(row.sceneRef.slice(1))))assert.deepEqual(receipts[row.sceneRef].photoEditorialQc,[q]);
 }
 assert.deepEqual(receipts.final.guidedFlowQc.map((r:{sceneRef:string})=>r.sceneRef),guidedRefs);
 for(const [i,sceneRef] of guidedRefs.entries()){
   const q=receipts.final.guidedFlowQc[i];assert.equal(q.recipe,"guided-flow-v1");assert.equal(q.checkedFrames,frameCount(sceneRef));assert.equal(q.planHash,sha(canonicalStringify(plans.plans[sceneRef])));
   if(indices.includes(Number(sceneRef.slice(1))))assert.deepEqual(receipts[sceneRef].guidedFlowQc,[q]);
 }
 assert.equal(receipts.final.photoSignalQcs.length,2);const [diagramQc,signalQc]=receipts.final.photoSignalQcs;
 assert.deepEqual(diagramQc,{sceneRef:"s3",recipe:"photo-signal-v1",checkedFrames:frameCount("s3"),activeFrames:diagramActiveCount,planHash:sha(canonicalStringify(diagramPlan))});
 assert.deepEqual(receipts.s3.photoSignalQcs,[diagramQc]);
 assert.deepEqual(signalQc,{sceneRef:"s4",recipe:"photo-signal-v1",checkedFrames:frameCount("s4"),activeFrames:activeFrameCount,planHash:sha(canonicalStringify(signal))});
 assert.deepEqual(receipts.s4.photoSignalQcs,[signalQc]);
 for(const [slot,job,frames,streams] of [["final",finalJob,programFrames,1],...indices.map((index,i)=>["s"+index,previewJobs[i],sceneFrames[index-1],0] as const)] as const){
   const r=receipts[slot],q=r.captionQc,cues=slot==="final"?review.captions.cues.length:review.captions.cues.filter((c:{sceneRef:string})=>c.sceneRef===slot).length;
   assert.equal(r.version,11);assert.equal(r.fingerprint,fp);assert.equal(r.narrationFingerprint,take.fingerprint);assert.equal(r.captionFingerprint,review.captions.fingerprint);assert.equal(r.guidedFlowFingerprint,plans.fingerprint);assert.equal(r.photoSignalFingerprint,signals.fingerprint);assert.deepEqual(r.photoSignalQcs,slot==="final"?[diagramQc,signalQc]:slot==="s3"?[diagramQc]:slot==="s4"?[signalQc]:[]);assert.equal(r.jobId,job.id);assert.equal(r.leaseToken,job.leaseToken);assert.equal(r.frames,frames);assert.equal(r.audioStreams,streams);assert.equal(r.blackFrames,0);assert.equal(q.cues,cues);assert.equal(q.frameCount,frames);assert.ok(q.checkedCueFrames>=cues&&q.minGlyphRecall>=.98&&q.minPanelRecall>=.95);
 }
 const parity=[];
 for(const [i,index] of indices.entries()){
   const start=sceneStartFrames[index-1],frames=sceneFrames[index-1],prefix="[0:v]trim=start_frame="+start+":end_frame="+(start+frames)+",setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]";
   const minima:Record<string,number|string>={};
   for(const metric of ["psnr","ssim"]){
     const stats=path.join(out,metric+"-s"+index+".txt");command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-i",previews[i].file,"-filter_complex_threads","1","-lavfi",prefix+metric+"=stats_file="+stats,"-frames:v",String(frames),"-an","-f","null","-"]);
     const rows=(await fs.readFile(stats,"utf8")).trim().split(/\r?\n/);assert.equal(rows.length,frames);const values=rows.map(line=>{const m=line.match(metric==="psnr"?/psnr_avg:(inf|[\d.]+)/:/All:([\d.]+)/);assert.ok(m);return m[1]==="inf"?Infinity:Number(m[1]);});const min=Math.min(...values);assert.ok(min>=(metric==="psnr"?40:.995));minima[metric]=Number.isFinite(min)?min:"inf";
   }
   parity.push({sceneRef:"s"+index,framesCompared:frames,...minima});
 }
 assert.equal((await mp4(req(base+"/mp4",foreign.token),ctx)).status,404);
 await db.mediaAsset.update({where:{id:assets[0].assetId},data:{rightsStatus:"restricted"}});assert.equal((await mp4(request(base+"/mp4"),ctx)).status,409);
 await db.mediaAsset.update({where:{id:assets[0].assetId},data:{rightsStatus:"approved"}});const restored=await state(request(base+"/authored-slides"),ctx);assert.equal(restored.status,200);assert.equal((await restored.json()).finalReady,true);
 assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(deniedFetch,0);assert.equal(deniedTransport,0);assert.equal(reviewTransport,4);
 const jobs=await db.job.findMany({where:{entityId:id}});assert.equal(jobs.length,6);assert.equal(jobs.filter(j=>j.kind==="render"&&j.status==="done"&&j.attempts===1).length,5);assert.equal(jobs.filter(j=>j.kind==="voiceover"&&j.status==="done"&&j.attempts===1).length,1);
 // Independently decode actual final bytes, two within and two outside the measured sentence.
 // Natural copper can also contribute yellow pixels, so counts are observational; actual focus is reviewed visually.
 const activeFrames=Array.from({length:frameCount("s4")},(_,f)=>f).filter(f=>photoSignalActive(signal,f*1000/30)),clearFrames=Array.from({length:frameCount("s4")},(_,f)=>f).filter(f=>!photoSignalActive(signal,f*1000/30));
 assert.ok(clearFrames.length>=2);const sampled=[activeFrames[Math.floor(activeFrames.length*.4)],activeFrames[Math.floor(activeFrames.length*.75)],clearFrames[Math.floor(clearFrames.length*.4)],clearFrames[Math.floor(clearFrames.length*.75)]];
 const decodedMarkerPixels=[];for(const frame of sampled){const absolute=sceneStartFrames[3]+frame;const bytes=command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=eq(n\\,${absolute}),crop=1920:792:0:0,format=rgb24`,"-frames:v","1","-f","rawvideo","-"]);assert.equal(bytes.length,1920*792*3);let yellow=0;for(let i=0;i<bytes.length;i+=3)if(bytes[i]>200&&bytes[i+1]>165&&bytes[i+1]<250&&bytes[i+2]<130)yellow++;decodedMarkerPixels.push({frame,absolute,active:photoSignalActive(signal,frame*1000/30),yellow});}
 const signalContact=path.join(out,"signal-contact.png");command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=${sampled.map(f=>`eq(n\\,${sceneStartFrames[3]+f})`).join("+")},scale=960:540,tile=2x2`,"-frames:v","1","-y",signalContact]);
 const diagramActiveFrames=Array.from({length:frameCount("s3")},(_,f)=>f).filter(f=>photoSignalActive(diagramPlan,f*1000/30)),diagramInactiveFrames=Array.from({length:frameCount("s3")},(_,f)=>f).filter(f=>!photoSignalActive(diagramPlan,f*1000/30));
 assert.ok(diagramInactiveFrames.length>=2);
 const diagramSamples=[diagramInactiveFrames[0],diagramActiveFrames[Math.floor(diagramActiveFrames.length*.4)],diagramActiveFrames[Math.floor(diagramActiveFrames.length*.75)],diagramInactiveFrames.at(-1)!];
 const decodedDiagramMarkerPixels=[];for(const frame of diagramSamples){const absolute=sceneStartFrames[2]+frame;const bytes=command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=eq(n\\,${absolute}),crop=1920:792:0:0,format=rgb24`,"-frames:v","1","-f","rawvideo","-"]);assert.equal(bytes.length,1920*792*3);let yellow=0;for(let i=0;i<bytes.length;i+=3)if(bytes[i]>200&&bytes[i+1]>165&&bytes[i+1]<250&&bytes[i+2]<130)yellow++;decodedDiagramMarkerPixels.push({frame,absolute,active:photoSignalActive(diagramPlan,frame*1000/30),yellow});}
 const diagramContact=path.join(out,"diagram-contact.png");command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=${diagramSamples.map(f=>`eq(n\\,${sceneStartFrames[2]+f})`).join("+")},scale=960:540,tile=2x2`,"-frames:v","1","-y",diagramContact]);
 const bookendContact=path.join(out,"bookend-contact.png");const bookendFrames=[0,7].flatMap(i=>[.15,.50,.88].map(f=>sceneStartFrames[i]+Math.floor(sceneFrames[i]*f)));command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=${bookendFrames.map(f=>`eq(n\\,${f})`).join("+")},scale=960:540,tile=3x2`,"-frames:v","1","-y",bookendContact]);
 const contact=path.join(out,"contact-sheet.png");command("ffmpeg",["-nostdin","-v","error","-i",movie.file,"-vf",`select=${sceneStartFrames.map((f,i)=>`eq(n\\,${f+Math.floor(sceneFrames[i]/2)})`).join("+")},scale=480:270,tile=4x2`,"-frames:v","1","-y",contact]);
 accepted={ok:true,scope:"Public fictional laptop-cooling explainer, creator-curated script, original schematic and four CC0 examples from different laptops; genuine isolated stock Piper and native queue/render, not live customer or automatic Director proof",fixtureOwnerApproval:true,actualSpeech:true,voiceWorkerDispatched:true,music:false,deckFingerprint:fp,narrationFingerprint:take.fingerprint,sourceSha256:take.receipt.sourceHash,durationProfile:deck.durationProfile,sceneSeconds,programSeconds,priorPaddingSamples:697425,measuredRows:take.rows,spokenSamples,paddedSamples:programSamples-spokenSamples,sourceEvidence,captionFingerprint:review.captions.fingerprint,captionProfile:deck.captionProfile,captionCues:review.captions.cues,bookendSelection:{opening:{sourceKey:opening.sourceKey,assetSha256:opening.asset.contentHash,role:opening.role,terms:opening.terms},recap:{headline:recap.headline,steps:recap.steps},unchangedNarrationWithinBookendSelection:true,shortenedSlotsComparedToPrior:true},storyboard:rows.map(({layout,headline,narration,durationMs})=>({layout,headline,narration,durationMs})),guidedFlowFingerprint:plans.fingerprint,guidedPlans:plans.plans,guidedFlowQc:receipts.final.guidedFlowQc,photoSignalFingerprint:signals.fingerprint,photoSignalPlan:signal,illustration:{plan:diagramPlan,svgSha256:sha(diagram.svg),pngSha256:sha(diagramBytes),decodedMarkerPixels:decodedDiagramMarkerPixels,baseline:"435d0d5766e7a52efebea7b3de260bf201a0a237",onlyScene3VisualTreatmentChanged:true},photoSignalQcs:receipts.final.photoSignalQcs,decodedMarkerPixels,reviewTransport,stockVoice:{model:"piper:en_US-joe-medium",revision:"0ca208afc2a2ee102b1e961e72e0a7e4907be3d0",source:"https://huggingface.co/rhasspy/piper-voices/blob/0ca208afc2a2ee102b1e961e72e0a7e4907be3d0/en/en_US/joe/medium/MODEL_CARD",datasetLicense:"CC0",modelSha256:"abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2",configSha256:"9b91a652090ffa8a49e36569afa9acc8ead2b3a22a950e8e6ca11914f3e85d56"},voiceJob:{id:voiceJob.id,attempts:voiceJob.attempts},renderJobs:[...previewJobs,finalJob].map(({id,attempts})=>({id,attempts})),movie:{sha256:movie.sha256,frames:programFrames,bytes:movie.bytes},parity,narrationQc:actualNarrationQc,captionQc:receipts.final.captionQc,photoEditorialQc:receipts.final.photoEditorialQc,providerUsageRecords:0,deniedFetch,deniedTransport,chromiumNetworkIndependentlyMeasured:false,editorialReview:"pending human playback"};
}finally{
 setClaiming(false);
 // Detached worker: retain the refusal seams on uncertain stop, no retry.
 if(activeId&&activeToken){
   const id=activeId,token=activeToken,active=()=>db.job.count({where:{entityId:id,status:{in:["pending","running"]}}});
   if(await active()){assert.equal((await cancel(req("/api/videos/"+id+"/cancel",token,{}),scope(id))).status,200);const deadline=Date.now()+60000;while(await active()&&Date.now()<deadline)await wait(500);assert.equal(await active(),0,"Stop uncertain: retain scratch and never rerun until confirmed terminal");}
 }
 __installTestTransport(null);globalThis.fetch=originalFetch;await db.$disconnect();
}
assert.ok(accepted);await fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(accepted,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(accepted));

