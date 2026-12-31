// Opt-in genuine native Slides visual acceptance. No CI registration, provider
// dispatch, remote media, music, synthetic narration or synthetic MP4 receipts.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {NextRequest} from "next/server";
import sharp from "sharp";

assert.notEqual(process.env.NODE_ENV,"production","Refuse production");
for(const key of ["VERCEL","VERCEL_ENV","FLY_MACHINE_ID","FLY_ALLOC_ID","FLY_APP_NAME"])assert.ok(!process.env[key],"Refuse deployed environment");
const generatedSchema=await fs.readFile(new URL("../node_modules/.prisma/client/schema.prisma",import.meta.url),"utf8");
assert.match(generatedSchema,/datasource\s+db\s*\{\s*provider\s*=\s*"sqlite"/,"Use private generated SQLite client");
const root=process.env.STUDIO_SLIDES_VISUAL_PROOF_DIR??"";
assert.equal(process.env.STUDIO_SLIDES_VISUAL_PROOF,"1","Explicit opt-in required");
const visualProfile=process.env.STUDIO_SLIDES_VISUAL_PROFILE??"baseline-a";
assert.ok(visualProfile==="baseline-a"||visualProfile==="editorial-b","Unknown explicit visual proof profile");
const editorialB=visualProfile==="editorial-b";
// Exact original A artifact source PNG hashes. B refuses any artwork drift.
const baselineDiagramHashes=["e05e3e0ae0f781533d35a744ab9f7c00931ebb7ce989d285b99a6d3d430ff9c9","d74640ad5d655d52bd1e146ef75701fc3d9eac679efba82acb003efe8770d53d","00e54ae0286c9b1ef52c605bb1d7296ee87007948a7a054eef03b2b477f6814a","6aa16d5aa5f894d56d2a93c859da34e255d9516143f3ef89a9b2d7e8d4b1d60b","d92dde4149fd260bde70b2d648e7e153041760456699cb78ea70ea142df33452"];
assert.match(root,/^\/tmp\/studio-presentable-[A-Za-z0-9_-]{6,80}$/,"Private disposable fixture directory required");
assert.equal(await fs.realpath(root),root,"No symlink fixture directory");
assert.equal((await fs.stat(root)).mode&0o077,0,"Private fixture directory required");
await fs.mkdir(path.join(root,"storage"),{mode:0o700});
assert.equal(process.env.DATABASE_URL,"file:"+root+"/studio-presentable.db","Use only exact fresh local fixture DB");
assert.ok((await fs.lstat(root+"/studio-presentable.db")).isFile());
const out=path.join(root,"evidence");await fs.mkdir(out,{mode:0o700});
const mark="visualproof"+randomBytes(5).toString("hex"),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(root,"storage");
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
process.env.IBISMUH_STUDIO_ENQUEUE_ONLY="1";
process.env.NODE_ENV="test";
delete process.env.IBISMUH_LOCAL_TTS_PYTHON;delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
const {__installTestTransport,isHermeticNetGuardTransport}=await import("../src/lib/ibismuh/net-guard");
assert.equal(isHermeticNetGuardTransport(),false,"Refuse a shared transport seam");
let attemptedFetch=0,attemptedSafeFetch=0;
const priorFetch=globalThis.fetch;
globalThis.fetch=async()=>{attemptedFetch++;throw Error("External fetch forbidden by this local proof");};
__installTestTransport(async()=>{attemptedSafeFetch++;throw Error("safeFetch transport forbidden by this local proof");});
const cleanup:{pause?:()=>void;disconnect?:()=>Promise<void>;active?:()=>Promise<number>;cancel?:()=>Promise<Response>}={};
let acceptanceReceipt:Record<string,unknown>|null=null;
try{
assert.ok(isHermeticNetGuardTransport());
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
cleanup.disconnect=()=>db.$disconnect();
const {signToken}=await import("../src/lib/ibismuh/auth-token");
const {POST:direct}=await import("../src/app/api/videos/authored-slides/direction/route");
const {POST:upload,GET:list}=await import("../src/app/api/videos/authored-slide-assets/route");
const {POST:create}=await import("../src/app/api/videos/authored-slides/route");
const {POST:preview,GET:state}=await import("../src/app/api/videos/[id]/authored-slides/route");
const {POST:render}=await import("../src/app/api/videos/[id]/render/route");
const {POST:cancel}=await import("../src/app/api/videos/[id]/cancel/route");
const {GET:mp4}=await import("../src/app/api/videos/[id]/mp4/route");
const {registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers");
const {setClaiming,tickQueue}=await import("../src/lib/ibismuh/queue");
cleanup.pause=()=>setClaiming(false);
const {verifyAuthoredSlideArtifact}=await import("../src/lib/ibismuh/authored-slide-renderer");
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const source=[
 "Most fan-cooled laptops must move heat away from the processor.",
 "The processor turns part of its electrical energy into heat.",
 "A metal heat spreader conducts heat away from the chip.",
 "Some laptops use a sealed heat pipe to move heat toward the cooler.",
 "Cooling fins provide a larger surface for exchanging heat with air.",
 "A fan moves air past those fins and out through vents.",
 "Keeping the vents clear helps air move through this cooling path.",
 "During steady operation, the cooling system must remove heat as quickly as the laptop produces it."
].join(" ");
const topic="How a laptop sheds heat";
// Original stylized schematics, not a photograph, a stock asset or an exact
// hardware model. Each uses one focal concept, the same palette, and no logos.
const svg=(inner:string)=>'<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600"><rect width="960" height="600" rx="32" fill="#101f38"/><g stroke-linecap="round" stroke-linejoin="round">'+inner+'</g></svg>';
const label=(x:number,y:number,t:string,color="#f1f7ff")=>'<text x="'+x+'" y="'+y+'" font-family="sans-serif" font-size="34" font-weight="700" fill="'+color+'" text-anchor="middle">'+t+'</text>';
const box=(x:number,y:number,w:number,h:number,fill:string,stroke="#7990aa")=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="15" fill="'+fill+'" stroke="'+stroke+'" stroke-width="5"/>';
const arrow=(x:number,y:number,end:number,color:string)=>'<path d="M'+x+' '+y+' H'+end+' M'+(end-27)+' '+(y-23)+' L'+end+' '+y+' L'+(end-27)+' '+(y+23)+'" fill="none" stroke="'+color+'" stroke-width="12"/>';
const heat="#ffac63",air="#7ee4ef";
const fins=(x:number,y:number)=>Array.from({length:6},(_,i)=>box(x+i*34,y,17,170,"#6e96b0","#6e96b0")).join("");
const fan=(x:number,y:number)=>'<circle cx="'+x+'" cy="'+y+'" r="92" fill="#243e60" stroke="'+air+'" stroke-width="6"/>'+Array.from({length:5},(_,i)=>'<path d="M'+x+' '+(y-18)+' Q'+(x+84)+' '+(y-112)+' '+(x+73)+' '+(y-12)+' Q'+(x+58)+' '+(y+10)+' '+x+' '+(y+18)+'Z" fill="'+air+'" transform="rotate('+(72*i)+' '+x+' '+y+')"/>').join("")+'<circle cx="'+x+'" cy="'+y+'" r="19" fill="#101f38"/>';
const drawings=[
 svg(box(95,105,770,365,"#24334c")+box(150,160,230,204,"#394963")+box(206,219,122,86,"#a34e32",heat)+arrow(348,262,530,heat)+fins(535,187)+fan(745,270)+arrow(822,455,914,air)+label(265,416,"HEAT",heat)+label(714,120,"AIRFLOW",air)),
 svg(box(180,332,600,124,"#3c596e")+box(345,236,270,145,"#b45a35",heat)+[410,480,550].map(x=>'<path d="M'+x+' 212 V108 m-22 26 22 -26 22 26" stroke="'+heat+'" stroke-width="12" fill="none"/>').join("")+label(480,510,"PROCESSOR")+label(480,82,"HEAT",heat)),
 svg(box(95,335,188,98,"#a34e32",heat)+box(118,265,142,65,"#e0a16a",heat)+'<path d="M196 260 Q196 165 315 165 H615" stroke="#d88d55" stroke-width="37" fill="none"/>'+arrow(365,220,602,heat)+fins(625,150)+label(195,490,"CHIP")+label(465,120,"HEAT PIPE",heat)+label(725,385,"FINS")),
 svg(fins(230,195)+fins(516,195)+arrow(115,145,840,air)+arrow(115,415,840,air)+label(480,90,"AIR FLOW",air)+label(480,510,"COOLING FINS")),
 svg(fan(280,295)+fins(505,210)+arrow(385,125,835,air)+arrow(385,445,835,air)+label(280,510,"FAN")+label(775,165,"OUT",air))
];
const command=(args:string[])=>{
 const r=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error",...args],{timeout:120000,maxBuffer:32*1024*1024});
 assert.equal(r.status,0,r.stderr.toString().slice(-1000));return r.stdout;
};
 // Refuse any populated DB: this harness must never read or mutate user data.
 assert.equal(await db.user.count(),0);assert.equal(await db.organization.count(),0);assert.equal(await db.video.count(),0);
 assert.equal(await db.job.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);
 const organization=await db.organization.create({data:{name:mark,slug:mark}});
 const actor=await db.user.create({data:{email:mark+"@fixture.test",name:"Fictional creator",passwordHash:"fixture"}});
 await db.membership.create({data:{userId:actor.id,organizationId:organization.id,role:"owner"}});
 const tokenRow=await db.apiToken.create({data:{userId:actor.id,jti:mark,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
 const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:tokenRow.jti,uid:actor.id},secret);
 const req=(url:string,body?:unknown)=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const planResponse=await direct(req("/api/videos/authored-slides/direction",{action:"direct",topic,script:source,aspect:"16:9",audience:"Beginner computer owners",purpose:"Explain the cooling path of a typical fan-cooled laptop",contentPolicy:"standard"}));
 assert.equal(planResponse.status,200,await planResponse.clone().text());
 const {draft}=await planResponse.json();assert.equal(draft.method,"rule-based");
 assert.equal(draft.rows.map((r:{narration:string})=>r.narration).join(" "),source);
 assert.ok(draft.rows.length>=8&&draft.rows.length<=10);
 const assets:string[]=[];const sourceHashes:string[]=[];
 for(let i=0;i<drawings.length;i++){
  const bytes=await sharp(Buffer.from(drawings[i])).png().toBuffer();
  sourceHashes.push(sha(bytes));if(editorialB)assert.equal(sourceHashes[i],baselineDiagramHashes[i],"Original diagram bytes differ from the completed baseline");await fs.writeFile(path.join(out,"original-diagram-"+(i+1)+".png"),bytes,{flag:"wx"});
  const form=new FormData();form.append("file",new File([new Uint8Array(bytes)],"original-diagram-"+(i+1)+".png",{type:"image/png"}));form.append("rights","owned");form.append("attested","true");form.append("creator","Original fictional Studio visual proof schematics");
  const response=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+token},body:form}));
  assert.equal(response.status,201,await response.clone().text());
  const item=(await response.json()).asset;assert.equal(item.licenseLabel,"Creator-owned (uploader attested)");assets.push(item.assetId);
 }
 assert.equal(new Set(sourceHashes).size,5);assert.equal(new Set(assets).size,5);
 const listed=await list(req("/api/videos/authored-slide-assets"));assert.equal(listed.status,200);assert.equal((await listed.json()).assets.length,5);
 const owned=(i:number)=>({assetId:assets[i],fit:"contain" as const});
 // The rule-based plan is intentionally NOT auto-applied. These are explicit
 // creator-curated rows for the shorter silent 30-second subset, omitting
 // energy-conversion detail, spreader conduction and steady-state equality.
 // The 64-second narrated recipe reserves all eight source claims.
 const baselineRows=[
  {durationMs:5000,layout:"photo",headline:"Where laptop heat goes",image:owned(0)},
  {durationMs:5000,layout:"photo",headline:"The processor makes heat",image:owned(1)},
  {durationMs:5000,layout:"steps",headline:"Move heat to the cooler",steps:["Heat spreader","Heat pipe (some models)","Cooling fins"],image:owned(2)},
  {durationMs:5000,layout:"photo",headline:"Fins exchange heat with air",image:owned(3)},
  {durationMs:5000,layout:"photo",headline:"The fan carries heat away",image:owned(4)},
  {durationMs:5000,layout:"statement",headline:"Keep the vents clear"}
 ];
 // B uses the same source and original rights-attested artwork. Avoid a
 // repeated photo splits; the combined fan/fins diagram replaces two
 // separate component slides, while the short processor statement and
 // ordered airflow recap create purposeful changes of visual hierarchy.
 const editorialRows=[
  {durationMs:4000,layout:"photo",headline:"How does laptop heat escape?",image:owned(0)},
  {durationMs:3000,layout:"statement",headline:"The processor produces heat"},
  {durationMs:7000,layout:"steps",headline:"Heat moves toward the cooler",steps:["Heat spreader","Heat pipe (some models)","Cooling fins"],image:owned(2)},
  {durationMs:6000,layout:"photo",headline:"Fins pass heat to moving air",image:owned(4)},
  {durationMs:6000,layout:"steps",headline:"Air carries heat away",steps:["Air passes cooling fins","Fan moves air","Air exits through vents"]},
  {durationMs:4000,layout:"statement",headline:"Keep the vents clear so air can flow"}
 ];
 const rows=editorialB?editorialRows:baselineRows;
 const frameCounts=rows.map(r=>r.durationMs*30/1000),previewIndex=2,previewStartFrame=frameCounts.slice(0,previewIndex).reduce((n,f)=>n+f,0),previewFrames=frameCounts[previewIndex];
 assert.equal(frameCounts.reduce((n,f)=>n+f,0),900);assert.equal(frameCounts.length,6);
 const made=await create(req("/api/videos/authored-slides",{topic,aspect:"16:9",rows}));assert.equal(made.status,201,await made.clone().text());
 const {video}=await made.json(),id=String(video.id),deck=video.authoredSlideDeck,fp=deck.fingerprint;
 assert.equal(deck.version,3);assert.equal(deck.rows.length,6);assert.equal(deck.rows.reduce((n:number,r:{durationMs:number})=>n+r.durationMs,0),30000);
 const persistedComposition=deck.rows.map((r:{durationMs:number;spec:{layout:string;headline:string;steps:{label:string}[]};image?:{assetId:string}})=>({durationMs:r.durationMs,layout:r.spec.layout,headline:r.spec.headline,steps:r.spec.steps.map(s=>s.label),diagram:r.image?assets.indexOf(r.image.assetId)+1:null}));
 if(editorialB)assert.deepEqual(persistedComposition,rows.map(r=>({durationMs:r.durationMs,layout:r.layout,headline:r.headline,steps:r.steps??[],diagram:r.image?assets.indexOf(r.image.assetId)+1:null})));
 const scope={params:Promise.resolve({id})},base="/api/videos/"+id;
 cleanup.active=()=>db.job.count({where:{entityId:id,kind:"render",status:{in:["pending","running"]}}});cleanup.cancel=()=>cancel(req(base+"/cancel",{}),scope);
 registerDefaultHandlers();setClaiming(false);
 async function runAdmitted(response:Response,label:string){
  assert.equal(response.status,202,await response.clone().text());const pending=await db.job.findFirstOrThrow({where:{entityId:id,kind:"render",status:"pending"}});
  assert.equal(pending.attempts,0);
  // Run a single existing durable queue tick, not a direct compositor or
  // injected receipt. Pause future claims immediately; never retry a render.
  setClaiming(true);try{await tickQueue();}finally{setClaiming(false);}
  const until=Date.now()+20*60*1000;
  for(;;){
   const job=await db.job.findUniqueOrThrow({where:{id:pending.id}});
   if(job.status==="done"){assert.equal(job.attempts,1);return {id:job.id,leaseToken:job.leaseToken,attempts:job.attempts};}
   if(job.status!=="running")throw Error(label+" failed or was not claimed; no retry: "+job.status+" "+(job.error??""));
   if(Date.now()>=until)throw Error(label+" timed out; normal cancellation follows, no retry");
   await new Promise(r=>setTimeout(r,500));
  }
 }
 const previewJob=await runAdmitted(await preview(req(base+"/authored-slides",{action:"preview",sceneRef:"s3",expectedFingerprint:fp}),scope),"Scene three preview");
 const afterPreview=await state(req(base+"/authored-slides"),scope);assert.equal(afterPreview.status,200);const readiness=await afterPreview.json();assert.deepEqual(readiness.previewReadyIndices,[3]);assert.equal(readiness.finalReady,false);
 const finalJob=await runAdmitted(await render(req(base+"/render",{mode:"slides",expectedFingerprint:fp,music:false,subtitles:false}),scope),"Final export");
 const after=await state(req(base+"/authored-slides"),scope);assert.equal(after.status,200);assert.equal((await after.json()).finalReady,true);
 async function download(query:string,name:string,frames:number){
  const response=await mp4(req(base+"/mp4"+query),scope);assert.equal(response.status,200);assert.match(response.headers.get("content-type")??"",/^video\/mp4/);
  const bytes=Buffer.from(await response.arrayBuffer()),file=path.join(out,name);await fs.writeFile(file,bytes,{flag:"wx"});
  await verifyAuthoredSlideArtifact(file,frames,"16:9",false);return {file,sha256:sha(bytes),bytes:bytes.length,frames};
 }
 const pre=await download("?variant=scene-preview&n=3","preview-scene-3.mp4",previewFrames),movie=await download("","laptop-cooling-30s.mp4",900);
 const stats=path.join(out,"preview-parity-psnr.txt");
 command(["-i",movie.file,"-i",pre.file,"-lavfi","[0:v]trim=start_frame="+previewStartFrame+":end_frame="+(previewStartFrame+previewFrames)+",setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]psnr=stats_file="+stats,"-an","-f","null","-"]);
 const samples=(await fs.readFile(stats,"utf8")).trim().split(/\r?\n/);assert.equal(samples.length,previewFrames);
 const values=samples.map(line=>{const m=line.match(/psnr_avg:(inf|[\d.]+)/);assert.ok(m);return m[1]==="inf"?Infinity:Number(m[1]);});
 const minPsnr=Math.min(...values);assert.ok(minPsnr>=40,"Preview/export aligned frames diverged: "+minPsnr);
 const images:Buffer[]=[];
 let sceneStartFrame=0;
 for(let i=0;i<6;i++){
  const settledFrame=sceneStartFrame+Math.floor(frameCounts[i]*5/6);sceneStartFrame+=frameCounts[i];
  const card=command(["-i",movie.file,"-vf","select=eq(n\\,"+settledFrame+"),scale=640:360","-frames:v","1","-f","image2pipe","-vcodec","png","-"]);
  await fs.writeFile(path.join(out,"settled-slide-"+(i+1)+".png"),card,{flag:"wx"});images.push(card);
 }
 await sharp({create:{width:1920,height:720,channels:3,background:"#101f38"}}).composite(images.map((input,i)=>({input,left:(i%3)*640,top:Math.floor(i/3)*360}))).png().toFile(path.join(out,"contact-sheet.png"));
 assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(await db.job.count(),2);assert.equal(attemptedFetch,0);assert.equal(attemptedSafeFetch,0);
 const receipt={ok:true,method:"actual-authenticated-handlers-and-durable-queue",topic,draftFingerprint:draft.draftFingerprint,deckFingerprint:fp,sourceHashes,sourceScope:"silent creator-curated subset",omittedSourceDetails:["Electrical energy conversion","Heat spreader conduction","Steady-state heat removal equality"],approvedAssets:5,...(editorialB?{visualProfile,baselineSourceHashes:baselineDiagramHashes,selectedDiagramCount:persistedComposition.filter((r:{diagram:number|null})=>r.diagram!==null).length,composition:persistedComposition,previewStartFrame}:{}),slides:6,aspect:"16:9",durationMs:30000, fps:30,audioStreams:0,blackFrames:0,previewJob,finalJob,movie:{sha256:movie.sha256,bytes:movie.bytes,frames:movie.frames},preview:{sha256:pre.sha256,bytes:pre.bytes,frames:pre.frames},previewComparedFrames:samples.length,minPreviewPsnrDb:Number.isFinite(minPsnr)?minPsnr:"inf",providerUsageRecords:0,attemptedGlobalFetch:0,attemptedNetGuardTransport:0,chromiumNetworkIndependentlyMeasured:false,editorialReview:"pending-human-contact-sheet-inspection",actualSpeech:false};
 acceptanceReceipt=receipt;
}finally{
 cleanup.pause?.();
 // The queue launches detached execution. On any outer error after
 // admission, cancel only this fictional deck via its normal endpoint.
 // Keep refusal seams and DB alive until no pending/running job remains.
 try{
  if(cleanup.active&&cleanup.cancel){
   const active=cleanup.active;
   if(await active()){
    const stopped=await cleanup.cancel();assert.equal(stopped.status,200);
    const until=Date.now()+60000;
    while(await active()&&Date.now()<until)await new Promise(r=>setTimeout(r,500));
    assert.equal(await active(),0,"Visual proof stop uncertain; retain private scratch, do not retry");
   }
  }
 }catch{
  // Do not reopen transport or disconnect while detached work may continue.
  console.error("Visual proof stop uncertain; private scratch retained. Do not rerun before confirmed stop.");
  throw Error("Visual proof cleanup could not confirm terminal job state");
 }
 __installTestTransport(null);globalThis.fetch=priorFetch;await cleanup.disconnect?.();
}
assert.ok(acceptanceReceipt);
await fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(acceptanceReceipt,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(acceptanceReceipt));
