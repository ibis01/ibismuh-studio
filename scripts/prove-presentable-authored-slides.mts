// Opt-in genuine native Slides visual acceptance. No CI registration, provider
// dispatch, in-proof remote fetch, music, synthetic narration or synthetic MP4 receipts.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {runInNewContext} from "node:vm";
import {NextRequest} from "next/server";
import sharp from "sharp";
import type {DiagramGeometryFrame,PhotoEditorialGeometryFrame} from "../src/lib/ibismuh/slides-kinetic";

function verifyPhotoEditorialBrowserPayload(expression:(input:{width:number;height:number;role:"portrait-detail-v1"|"landscape-detail-v1"})=>string){
  const box=(left:number,top:number,width:number,height:number)=>({left,top,width,height,right:left+width,bottom:top+height});
  for(const role of ["portrait-detail-v1","landscape-detail-v1"] as const){
   const portrait=role==="portrait-detail-v1",cardBox=portrait?box(100,78,710,924):box(280,170,1360,864),titleBox=portrait?box(874,430,900,160):box(240,30,1440,112);
   const card={getBoundingClientRect:()=>cardBox},image={naturalWidth:portrait?1200:1373,naturalHeight:portrait?1600:932,getBoundingClientRect:()=>cardBox};
   const title={getBoundingClientRect:()=>titleBox,scrollWidth:Math.round(titleBox.width),clientWidth:Math.round(titleBox.width),querySelectorAll:()=>[]};
   const stage={getBoundingClientRect:()=>box(0,0,1920,1080)},body={dataset:{photoEditorial:role as string,authoredImage:"v3",aspect:"16:9",layout:"photo"}};
   const document={body,querySelector:(selector:string)=>({".photo-card img":image,".photo-card":card,".headline":title,".stage":stage} as Record<string,unknown>)[selector]??null,createRange:()=>({selectNodeContents:()=>undefined,getClientRects:()=>[titleBox]})};
   const getComputedStyle=(el:unknown)=>el===card?{width:portrait?"710px":"1360px",height:portrait?"924px":"864px",transform:"none",padding:"0px",backgroundColor:"rgba(0, 0, 0, 0)",opacity:"1"}:el===body?{backgroundColor:"rgb(16, 31, 56)",backgroundImage:"none",transform:"none"}:el===title?{color:"rgb(241, 247, 255)",transform:"none"}:el===stage?{display:portrait?"grid":"flex"}:{objectFit:"contain",objectPosition:"50% 50%"};
   const browserRealm={document,getComputedStyle};const source=expression({width:1920,height:1080,role});assert.ok(!source.includes("__name"));
   const receipt=runInNewContext(source,browserRealm,{timeout:1000});assert.equal(receipt.contained,true);assert.ok(receipt.titleGap>=12&&receipt.contrast>=4.5&&receipt.bitmapArea>0);
   body.dataset.photoEditorial="invalid";assert.equal(runInNewContext(source,browserRealm,{timeout:1000}).contained,false);
  }
}

assert.notEqual(process.env.NODE_ENV,"production","Refuse production");
for(const key of ["VERCEL","VERCEL_ENV","FLY_MACHINE_ID","FLY_ALLOC_ID","FLY_APP_NAME"])assert.ok(!process.env[key],"Refuse deployed environment");
const generatedSchema=await fs.readFile(new URL("../node_modules/.prisma/client/schema.prisma",import.meta.url),"utf8");
assert.match(generatedSchema,/datasource\s+db\s*\{\s*provider\s*=\s*"sqlite"/,"Use private generated SQLite client");
const root=process.env.STUDIO_SLIDES_VISUAL_PROOF_DIR??"";
assert.equal(process.env.STUDIO_SLIDES_VISUAL_PROOF,"1","Explicit opt-in required");
assert.ok(process.env.STUDIO_SLIDES_DIAGRAM_FOCUS_PROOF===undefined||process.env.STUDIO_SLIDES_DIAGRAM_FOCUS_PROOF==="0"||process.env.STUDIO_SLIDES_DIAGRAM_FOCUS_PROOF==="1");
const diagramProof=process.env.STUDIO_SLIDES_DIAGRAM_FOCUS_PROOF==="1";
assert.ok(process.env.STUDIO_SLIDES_DIAGRAM_PRODUCTION_PROOF===undefined||process.env.STUDIO_SLIDES_DIAGRAM_PRODUCTION_PROOF==="0"||process.env.STUDIO_SLIDES_DIAGRAM_PRODUCTION_PROOF==="1");
const productionFocus=process.env.STUDIO_SLIDES_DIAGRAM_PRODUCTION_PROOF==="1";assert.ok(!productionFocus||!diagramProof);
assert.ok(process.env.STUDIO_SLIDES_REAL_PHOTO_PROOF===undefined||process.env.STUDIO_SLIDES_REAL_PHOTO_PROOF==="0"||process.env.STUDIO_SLIDES_REAL_PHOTO_PROOF==="1");
assert.ok(process.env.STUDIO_SLIDES_PHOTO_EDITORIAL_PROOF===undefined||process.env.STUDIO_SLIDES_PHOTO_EDITORIAL_PROOF==="0"||process.env.STUDIO_SLIDES_PHOTO_EDITORIAL_PROOF==="1");
const photoEditorial=process.env.STUDIO_SLIDES_PHOTO_EDITORIAL_PROOF==="1";
const realPhotos=process.env.STUDIO_SLIDES_REAL_PHOTO_PROOF==="1"||photoEditorial;assert.ok(!realPhotos||!diagramProof&&!productionFocus);
assert.ok(!photoEditorial||process.env.STUDIO_SLIDES_REAL_PHOTO_PROOF!=="1","Separate explicit proof profiles");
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
    "sceneRef": "s3",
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
    "sceneRef": "s4",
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
    "sceneRef": "s5",
    "subject": "ThinkPad x240 blower fan, copper pipe and housing held in hand",
    "fileVersion": "2021-09-15T15:01Z"
  }
] as const;
const originalHashes=["e05e3e0ae0f781533d35a744ab9f7c00931ebb7ce989d285b99a6d3d430ff9c9","d74640ad5d655d52bd1e146ef75701fc3d9eac679efba82acb003efe8770d53d","00e54ae0286c9b1ef52c605bb1d7296ee87007948a7a054eef03b2b477f6814a","6aa16d5aa5f894d56d2a93c859da34e255d9516143f3ef89a9b2d7e8d4b1d60b","d92dde4149fd260bde70b2d648e7e153041760456699cb78ea70ea142df33452"];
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
 const photoEvidence:{sceneRef:string;sourceSha256:string;preparedSha256:string;normalizedSha256:string;normalizedBytes:number;width:number;height:number;sourcePageUrl:string;downloadUrl:string;creator:string;subject:string;fileVersion:string;license:string}[]=[];
 for(let i=0;i<(realPhotos?1:drawings.length);i++){
  const bytes=await sharp(Buffer.from(drawings[i])).png().toBuffer();
  sourceHashes.push(sha(bytes));if(diagramProof||productionFocus||realPhotos)assert.equal(sourceHashes[i],originalHashes[i],"Original diagram hash differs from accepted baseline");await fs.writeFile(path.join(out,"original-diagram-"+(i+1)+".png"),bytes,{flag:"wx"});
  const form=new FormData();form.append("file",new File([new Uint8Array(bytes)],"original-diagram-"+(i+1)+".png",{type:"image/png"}));form.append("rights","owned");form.append("attested","true");form.append("creator","Original fictional Studio visual proof schematics");
  const response=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+token},body:form}));
  assert.equal(response.status,201,await response.clone().text());
  const item=(await response.json()).asset;assert.equal(item.licenseLabel,"Creator-owned (uploader attested)");assets.push(item.assetId);
 }
 if(realPhotos){
  const inputDir=path.join(root,"photo-input");assert.equal(await fs.realpath(inputDir),inputDir);
  for(const item of photoSources){
   const name=path.join(inputDir,item.file);const st=await fs.lstat(name);assert.ok(st.isFile()&&!st.isSymbolicLink());assert.equal(st.size,item.bytes);assert.equal(await fs.realpath(name),name);
   const raw=await fs.readFile(name);assert.equal(sha(raw),item.sha256);sourceHashes.push(item.sha256);
   const inputMetadata=await sharp(raw,{limitInputPixels:24_000_000,failOn:"error"}).metadata();assert.equal(inputMetadata.format,"jpeg");assert.equal(inputMetadata.pages??1,1);
   // Strip all metadata before upload; no crop, synthetic edits or upscale.
   const prepared=await sharp(raw,{limitInputPixels:24_000_000,failOn:"error"}).rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).webp({lossless:true}).toBuffer();
   assert.ok(prepared.length>0&&prepared.length<=10*1024*1024);const meta=await sharp(prepared).metadata();assert.equal(meta.format,"webp");assert.ok(!meta.exif&&!meta.iptc&&!meta.xmp);
   const form=new FormData();form.append("file",new File([new Uint8Array(prepared)],item.file+".webp",{type:"image/webp"}));form.append("rights","cc0");form.append("attested","true");form.append("creator",item.creator);form.append("sourcePageUrl",item.sourcePageUrl);
   const response=await upload(new NextRequest("http://localhost/api/videos/authored-slide-assets",{method:"POST",headers:{authorization:"Bearer "+token},body:form}));assert.equal(response.status,201,await response.clone().text());
   const asset=(await response.json()).asset;assert.equal(asset.licenseLabel,"CC0-1.0 (uploader attested)");assert.equal(asset.sourcePageUrl,item.sourcePageUrl);assert.equal(asset.attributionText,item.creator);assert.equal(asset.width,meta.width);assert.equal(asset.height,meta.height);assert.ok(asset.bytes>0&&asset.bytes<=24*1024*1024);
   assets.push(asset.assetId);photoEvidence.push({sceneRef:item.sceneRef,sourceSha256:item.sha256,preparedSha256:sha(prepared),normalizedSha256:asset.contentHash,normalizedBytes:asset.bytes,width:asset.width,height:asset.height,sourcePageUrl:item.sourcePageUrl,downloadUrl:item.url,creator:item.creator,subject:item.subject,fileVersion:item.fileVersion,license:"CC0-1.0"});
  }
 }
 assert.equal(new Set(sourceHashes).size,5);assert.equal(new Set(assets).size,5);
 const listed=await list(req("/api/videos/authored-slide-assets"));assert.equal(listed.status,200);assert.equal((await listed.json()).assets.length,5);
 const owned=(i:number)=>({assetId:assets[i],fit:"contain" as const});
 // The rule-based plan is intentionally NOT auto-applied. These are explicit
 // creator-curated rows for the shorter silent 30-second subset, omitting
 // energy-conversion detail, spreader conduction and steady-state equality.
 // The 64-second narrated recipe reserves all eight source claims.
 const originalRows=[
  {durationMs:5000,layout:"photo",headline:"Where laptop heat goes",image:owned(0)},
  {durationMs:5000,layout:"photo",headline:"The processor makes heat",image:owned(1)},
  {durationMs:5000,layout:"steps",headline:"Move heat to the cooler",steps:["Heat spreader","Heat pipe (some models)","Cooling fins"],image:owned(2)},
  {durationMs:5000,layout:"photo",headline:"Fins exchange heat with air",image:owned(3)},
  {durationMs:5000,layout:"photo",headline:"The fan carries heat away",image:owned(4)},
  {durationMs:5000,layout:"statement",headline:"Keep the vents clear"}
 ];
 const photoRows=[
  {durationMs:5000,layout:"photo",headline:"Where laptop heat goes",image:owned(0)},
  {durationMs:5000,layout:"photo",headline:"Processor: Sony VAIO example",image:owned(1)},
  {durationMs:5000,layout:"photo",headline:"Inside an HP laptop heat pipe",image:owned(2)},
  {durationMs:5000,layout:"photo",headline:"ThinkPad T410 exhaust fins",image:owned(3)},
  {durationMs:5000,layout:"photo",headline:"ThinkPad x240 blower fan",image:owned(4)},
  {durationMs:5000,layout:"steps",headline:"Keep air moving",steps:["Use a firm surface","Leave vents clear","Keep dust out"]}
 ];
 const rows=realPhotos?photoRows:productionFocus?originalRows.map((row,i)=>({...row,...(i===0||i===3?{presentation:"diagram-focus-v1"}:{})})):originalRows;
 if(productionFocus){
  const valid={topic,aspect:"16:9",rows};
  const invalid=[{...valid,aspect:"9:16"},{...valid,rows:rows.map((r,i)=>i===0?{...r,image:{...r.image,fit:"cover"}}:r)},{...valid,rows:rows.map((r,i)=>i===0?{...r,headline:"x".repeat(45)}:r)},{...valid,rows:rows.map((r,i)=>i===0?{...r,presentation:"unknown"}:r)}];
  for(const candidate of invalid){const rejected=await create(req("/api/videos/authored-slides",candidate));assert.ok(rejected.status===400||rejected.status===409,"Invalid focus creation must refuse");}
  assert.equal(await db.video.count(),0);assert.equal(await db.job.count(),0);
 }
 const made=await create(req("/api/videos/authored-slides",{topic,aspect:"16:9",rows}));assert.equal(made.status,201,await made.clone().text());
 const {video}=await made.json(),id=String(video.id),deck=video.authoredSlideDeck,fp=deck.fingerprint;
 assert.equal(deck.version,productionFocus?8:3);assert.equal(deck.rows.length,6);
 if(productionFocus)assert.deepEqual(deck.rows.filter((r:{presentation?:string})=>r.presentation==="diagram-focus-v1").map((r:{sceneRef:string})=>r.sceneRef),["s1","s4"]);assert.equal(deck.rows.reduce((n:number,r:{durationMs:number})=>n+r.durationMs,0),30000);
 if(realPhotos){
  const {requireUser}=await import("../src/lib/ibismuh/tenant");const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");const {verifyAuthoredDeckImages}=await import("../src/lib/ibismuh/authored-slide-assets");
  const auth=await requireUser(req("/api/videos/"+id+"/authored-slides"));assert.ok(auth.ok);assert.equal(auth.ctx.organizationId,organization.id);assert.equal(auth.ctx.userId,actor.id);auth.enter();
  const persisted=await db.video.findUniqueOrThrow({where:{id,organizationId:organization.id}});assert.ok(persisted.authoredSlideDeckJson);
  const exact=readAuthoredSlidesDeck(persisted.authoredSlideDeckJson);assert.equal(exact.version,3);assert.equal(exact.fingerprint,fp);
  const scratch=path.join(root,"verified-photo-input");await fs.mkdir(scratch,{mode:0o700});
  const verified=await verifyAuthoredDeckImages(exact,true,undefined,scratch);assert.equal(verified.size,5);
  for(const evidence of photoEvidence){
   const row=exact.rows.find(r=>r.sceneRef===evidence.sceneRef);assert.ok(row?.image);assert.equal(row.image.sourcePageUrl,evidence.sourcePageUrl);assert.equal(row.image.attributionText,evidence.creator);assert.equal(row.image.licenseLabel,"CC0-1.0 (uploader attested)");assert.equal(row.image.contentHash,evidence.normalizedSha256);const item=verified.get(evidence.sceneRef);assert.ok(item);assert.equal(item.sha256,evidence.normalizedSha256);const bytes=await fs.readFile(item.path);assert.equal(sha(bytes),evidence.normalizedSha256);assert.equal(bytes.length,evidence.normalizedBytes);
   const meta=await sharp(bytes).metadata();assert.equal(meta.format,"webp");assert.ok(!meta.exif&&!meta.iptc&&!meta.xmp);assert.equal(meta.width,evidence.width);assert.equal(meta.height,evidence.height);
  }
  assert.equal(new Set(photoEvidence.map(p=>p.normalizedSha256)).size,4);
 }
 if(photoEditorial){
  // This is an authenticated source/rights proof and direct native renderer
  // comparison, NOT a new persisted deck layout or editor export.
  const {requireUser}=await import("../src/lib/ibismuh/tenant");const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");const {verifyAuthoredDeckImages}=await import("../src/lib/ibismuh/authored-slide-assets");const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
  const {slideHtml,assertPhotoEditorialProof}=await import("../src/lib/ibismuh/slides");const {kineticClipHash,photoEditorialGeometryExpression}=await import("../src/lib/ibismuh/slides-kinetic");
  verifyPhotoEditorialBrowserPayload(photoEditorialGeometryExpression);
  const auth=await requireUser(req("/api/videos/"+id+"/authored-slides"));assert.ok(auth.ok);assert.equal(auth.ctx.organizationId,organization.id);assert.equal(auth.ctx.userId,actor.id);auth.enter();
  const persisted=await db.video.findUniqueOrThrow({where:{id,organizationId:organization.id}});assert.ok(persisted.authoredSlideDeckJson);const exact=readAuthoredSlidesDeck(persisted.authoredSlideDeckJson);assert.equal(exact.version,3);assert.equal(exact.fingerprint,fp);
  const scratch=path.join(root,"photo-editorial-native");await fs.mkdir(scratch,{mode:0o700});
  const images=await verifyAuthoredDeckImages(exact,true,undefined,scratch);assert.equal(images.size,5);
  const slides=exact.rows.map(row=>({sceneRef:row.sceneRef,spec:row.spec,frames:row.durationMs*30/1000,...(images.has(row.sceneRef)?{image:images.get(row.sceneRef)}:{})}));
  const common={videoId:id,slides,brand:null,outputDir:scratch,aspect:"16:9" as const,imageContract:"authored-slide-image-v3" as const};
  const roles={s2:"portrait-detail-v1",s3:"landscape-detail-v1",s4:"landscape-detail-v1",s5:"portrait-detail-v1"} as const;
  const baselineSettled:Record<string,DiagramGeometryFrame>={};const baselineFrames:DiagramGeometryFrame[]=[];
  const proofFrames:PhotoEditorialGeometryFrame[]=[];
  const opts={outDir:scratch,brand:null,motion:null,fps:30,strictAuthored:true,aspect:"16:9" as const};
  for(const [ref,role] of Object.entries(roles)){
   const row=slides.find(r=>r.sceneRef===ref);assert.ok(row?.image);const image=row.image;assertPhotoEditorialProof(role,row.spec,"16:9",image);
   assert.throws(()=>assertPhotoEditorialProof(role,row.spec,"9:16",image));
   assert.throws(()=>assertPhotoEditorialProof(role,row.spec,"16:9",{...image,fit:"cover"}));
   assert.throws(()=>assertPhotoEditorialProof(role,row.spec,"16:9",image,true));
   const uri="data:image/webp;base64,"+(await fs.readFile(row.image.path)).toString("base64");
   assert.equal(slideHtml(row.spec,uri,null,true,"16:9",row.image),slideHtml(row.spec,uri,null,true,"16:9",row.image,false,undefined,undefined));
   const html=slideHtml(row.spec,uri,null,true,"16:9",row.image,false,undefined,role);assert.ok(html.includes('data-photo-editorial="'+role+'"'));
   const item={scene:{index:Number(ref.slice(1)),rehook:false},spec:row.spec,durationMs:5000,imageUrl:row.image.path,authoredImage:row.image};
   assert.notEqual(kineticClipHash(item,opts),kineticClipHash({...item,photoEditorial:role},opts));
   const baseline=await renderAuthoredSlides({...common,selectedSceneRef:ref,rasterDiagnostics:{onDiagramGeometry:r=>baselineFrames.push(r)}});
   assert.equal(baseline.frames,150);const frames=baselineFrames.filter(r=>r.sceneIndex===Number(ref.slice(1)));assert.equal(frames.length,150);const settled=frames[149];assert.ok(settled.contained&&settled.opacity===1);baselineSettled[ref]=settled;
  }
  const full=await renderAuthoredSlides({...common,photoEditorialProof:roles,rasterDiagnostics:{onPhotoEditorialGeometry:r=>proofFrames.push(r)}});assert.equal(full.frames,900);
  const fullPath=path.join(out,"photo-editorial-30s.mp4");await fs.copyFile(full.outputPath,fullPath,fs.constants.COPYFILE_EXCL);
  const measurements=[];
  for(const [ref,role] of Object.entries(roles)){
   const frames=proofFrames.filter(r=>r.sceneIndex===Number(ref.slice(1)));assert.equal(frames.length,150);
   const base=baselineSettled[ref],first=frames[0],last=frames[149];
   assert.ok(frames.every((r,i)=>r.frame===i&&r.role===role&&r.contained&&r.titleGap>=12&&r.contrast>=4.5&&r.opacity===1&&r.bitmapArea/base.bitmapArea>=1.5&&JSON.stringify(r.titleRect)===JSON.stringify(first.titleRect)&&(i===0||r.scale+0.000001>=frames[i-1].scale)));
   assert.ok(first.scale<0.95&&last.scale===1&&last.bitmapArea>first.bitmapArea);
   measurements.push({sceneRef:ref,role,baselineArea:base.bitmapArea,minAreaRatio:Math.min(...frames.map(r=>r.bitmapArea/base.bitmapArea)),settledRatio:last.bitmapArea/base.bitmapArea,minTitleGap:Math.min(...frames.map(r=>r.titleGap)),contrast:first.contrast,frames:150,first,last});
  }
  const parity=[];for(const index of [2,3]){
   const previewGeometry:PhotoEditorialGeometryFrame[]=[];
   const previewResult=await renderAuthoredSlides({...common,photoEditorialProof:roles,selectedSceneRef:"s"+index,rasterDiagnostics:{onPhotoEditorialGeometry:r=>previewGeometry.push(r)}});assert.equal(previewResult.frames,150);assert.deepEqual(previewGeometry,proofFrames.filter(r=>r.sceneIndex===index));
   const file=path.join(out,"photo-editorial-preview-"+index+".mp4");await fs.copyFile(previewResult.outputPath,file,fs.constants.COPYFILE_EXCL);
   const start=(index-1)*150,stats=path.join(out,"photo-editorial-parity-"+index+".txt");
   command(["-i",fullPath,"-i",file,"-lavfi","[0:v]trim=start_frame="+start+":end_frame="+(start+150)+",setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]psnr=stats_file="+stats,"-an","-f","null","-"]);
   const lines=(await fs.readFile(stats,"utf8")).trim().split(/\r?\n/);assert.equal(lines.length,150);
   const values=lines.map(line=>{const m=line.match(/psnr_avg:(inf|[\d.]+)/);assert.ok(m);return m[1]==="inf"?Infinity:Number(m[1]);});const minimum=Math.min(...values);assert.ok(minimum>=40);parity.push({sceneRef:"s"+index,frames:150,minPsnrDb:Number.isFinite(minimum)?minimum:"inf",sha256:previewResult.sha256});
  }
  const cards=[];for(let i=0;i<6;i++)cards.push(command(["-i",fullPath,"-vf","select=eq(n\\,"+(i*150+125)+"),scale=640:360","-frames:v","1","-f","image2pipe","-vcodec","png","-"]));
  await sharp({create:{width:1920,height:720,channels:3,background:"#101f38"}}).composite(cards.map((input,i)=>({input,left:(i%3)*640,top:Math.floor(i/3)*360}))).png().toFile(path.join(out,"photo-editorial-contact.png"));
  await verifyAuthoredDeckImages(exact,true);
  assert.equal(await db.job.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(attemptedFetch,0);assert.equal(attemptedSafeFetch,0);
  await fs.writeFile(path.join(out,"photo-editorial-geometry.json"),JSON.stringify({baselineFrames,proofFrames},null,2)+"\n",{flag:"wx"});
  acceptanceReceipt={ok:true,method:"authenticated-native-source-and-private-renderer-proof-not-editor-export",version:3,deckFingerprint:fp,sourceHashes,photoEvidence,roles,measurements,parity,full:{sha256:full.sha256,frames:full.frames},audioStreams:0,blackFrames:0,providerUsageRecords:0,attemptedGlobalFetch:0,attemptedNetGuardTransport:0,actualSpeech:false,editorialReview:"pending-human-review"};
 }else if(diagramProof){
  // This special proof creates/approves source via normal authenticated routes,
  // then invokes the private existing native renderer. No durable render job,
  // public artifact pointer, or product authoring layout is created by it.
  const {requireUser}=await import("../src/lib/ibismuh/tenant");
  const {readAuthoredSlidesDeck}=await import("../src/lib/ibismuh/authored-slides-source");
  const {verifyAuthoredDeckImages}=await import("../src/lib/ibismuh/authored-slide-assets");
  const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
  const {DIAGRAM_FOCUS_PROOF,slideHtml,assertDiagramFocusProof}=await import("../src/lib/ibismuh/slides");
  const {kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
  const auth=await requireUser(req("/api/videos/"+id+"/authored-slides"));assert.ok(auth.ok);assert.equal(auth.ctx.organizationId,organization.id);assert.equal(auth.ctx.userId,actor.id);assert.equal(auth.ctx.role,"owner");auth.enter();
  const persisted=await db.video.findUniqueOrThrow({where:{id,organizationId:organization.id}});assert.ok(persisted.authoredSlideDeckJson);
  const exact=readAuthoredSlidesDeck(persisted.authoredSlideDeckJson);assert.equal(exact.version,3);assert.equal(exact.fingerprint,fp);assert.equal(exact.aspect,"16:9");
  const scratch=path.join(root,"diagram-native");await fs.mkdir(scratch,{mode:0o700});
  const images=await verifyAuthoredDeckImages(exact,true,undefined,scratch);assert.equal(images.size,5);
  for(const row of exact.rows){if(!row.image)continue;const verified=images.get(row.sceneRef);assert.ok(verified);assert.equal(verified.sha256,row.image.contentHash);assert.equal(verified.fit,row.image.fit);assert.equal(await fs.realpath(verified.path),verified.path);assert.ok(verified.path.startsWith(scratch+path.sep));assert.equal(sha(await fs.readFile(verified.path)),verified.sha256);}
  const slides=exact.rows.map(row=>({sceneRef:row.sceneRef,spec:row.spec,frames:row.durationMs*30/1000,...(images.has(row.sceneRef)?{image:images.get(row.sceneRef)}:{})}));
  const common={videoId:id,slides,brand:null,outputDir:scratch,aspect:"16:9" as const,imageContract:"authored-slide-image-v3" as const};
  const baselineGeometry:DiagramGeometryFrame[]=[],previewGeometry:DiagramGeometryFrame[]=[],fullGeometry:DiagramGeometryFrame[]=[];
  const focus={sceneRef:"s1",recipe:DIAGRAM_FOCUS_PROOF};
  const first=slides[0];assert.ok(first.image);const image=first.image;
  const uri="data:image/png;base64,"+(await fs.readFile(image.path)).toString("base64");
  const oldHtml=slideHtml(first.spec,uri,null,true,"16:9",image,false);
  assert.equal(oldHtml,slideHtml(first.spec,uri,null,true,"16:9",image,false,undefined));assert.ok(!oldHtml.includes('data-diagram-focus="diagram-focus-v1"'));
  const focusHtml=slideHtml(first.spec,uri,null,true,"16:9",image,false,DIAGRAM_FOCUS_PROOF);
  const scopeSelector='body[data-authored-image][data-aspect="16:9"][data-layout="photo"][data-diagram-focus="diagram-focus-v1"]';
  for(const selector of [".stage",".image-intro",".headline",".photo-card"])assert.ok(focusHtml.includes(scopeSelector+" "+selector+" {"),"Focus selectors must outrank the existing authored landscape scope");
  const item={scene:{index:1,rehook:false},spec:first.spec,durationMs:5000,imageUrl:image.path,authoredImage:image};
  const opts={outDir:scratch,motion:null,fps:30,strictAuthored:true,aspect:"16:9" as const};
  assert.equal(kineticClipHash(item,opts),kineticClipHash({...item,diagramFocus:undefined},opts));
  assert.notEqual(kineticClipHash(item,opts),kineticClipHash({...item,diagramFocus:DIAGRAM_FOCUS_PROOF},opts));
  assert.throws(()=>assertDiagramFocusProof(DIAGRAM_FOCUS_PROOF,first.spec,"9:16",image));
  assert.throws(()=>assertDiagramFocusProof(DIAGRAM_FOCUS_PROOF,first.spec,"16:9",{...image,fit:"cover"}));
  assert.throws(()=>assertDiagramFocusProof(DIAGRAM_FOCUS_PROOF,first.spec,"16:9",image,true));
  assert.throws(()=>assertDiagramFocusProof(DIAGRAM_FOCUS_PROOF,{...first.spec,headline:"x".repeat(45)},"16:9",image));
  const baseline=await renderAuthoredSlides({...common,selectedSceneRef:"s1",rasterDiagnostics:{onDiagramGeometry:r=>baselineGeometry.push(r)}});
  const focused=await renderAuthoredSlides({...common,selectedSceneRef:"s1",diagramFocusProof:focus,rasterDiagnostics:{onDiagramGeometry:r=>previewGeometry.push(r)}});
  const final=await renderAuthoredSlides({...common,diagramFocusProof:focus,rasterDiagnostics:{onDiagramGeometry:r=>{if(r.sceneIndex===1)fullGeometry.push(r);}}});
  assert.equal(baseline.frames,150);assert.equal(focused.frames,150);assert.equal(final.frames,900);
  const nativePaths=[baseline.outputPath,focused.outputPath,final.outputPath];assert.equal(new Set(nativePaths).size,3);for(const artifactPath of nativePaths){assert.equal(await fs.realpath(artifactPath),artifactPath);assert.ok(artifactPath.startsWith(scratch+path.sep));}assert.equal(baselineGeometry.length,150);assert.equal(previewGeometry.length,150);assert.deepEqual(fullGeometry,previewGeometry);
  assert.ok(baselineGeometry.every(g=>!g.focusRecipeApplied));
  assert.ok(previewGeometry.every(g=>g.focusRecipeApplied&&g.contained&&g.titleGap>=12&&g.bitmapWidth<=1344.1&&g.bitmapHeight<=840.1));
  const settledA=baselineGeometry[125],settledB=previewGeometry[125];assert.equal(settledA.opacity,1);assert.equal(settledB.opacity,1);assert.ok(settledA.contained);assert.ok(settledB.bitmapArea>=1.5*settledA.bitmapArea,"Actual visible diagram area must grow at least 50%");
  const baseFile=path.join(out,"diagram-baseline-scene-1.mp4"),focusFile=path.join(out,"diagram-focus-scene-1.mp4"),finalFile=path.join(out,"diagram-focus-30s.mp4");
  for(const [artifact,file] of [[baseline,baseFile],[focused,focusFile],[final,finalFile]] as const){await verifyAuthoredSlideArtifact(artifact.outputPath,artifact.frames,"16:9",false);const bytes=await fs.readFile(artifact.outputPath);assert.equal(sha(bytes),artifact.sha256);await fs.writeFile(file,bytes,{flag:"wx"});}
  await verifyAuthoredDeckImages(exact,true);
  const stats=path.join(out,"diagram-preview-parity.txt");command(["-i",finalFile,"-i",focusFile,"-lavfi","[0:v]trim=start_frame=0:end_frame=150,setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]psnr=stats_file="+stats,"-an","-f","null","-"]);
  const samples=(await fs.readFile(stats,"utf8")).trim().split(/\r?\n/);assert.equal(samples.length,150);
  const psnr=samples.map(line=>{const match=line.match(/psnr_avg:(inf|[\d.]+)/);assert.ok(match);return match[1]==="inf"?Infinity:Number(match[1]);});const minimum=Math.min(...psnr);assert.ok(minimum>=40);
  const a=command(["-i",baseFile,"-vf","select=eq(n\\,125),scale=960:540","-frames:v","1","-f","image2pipe","-vcodec","png","-"]),b=command(["-i",focusFile,"-vf","select=eq(n\\,125),scale=960:540","-frames:v","1","-f","image2pipe","-vcodec","png","-"]);
  await sharp({create:{width:1920,height:540,channels:3,background:"#101f38"}}).composite([{input:a,left:0,top:0},{input:b,left:960,top:0}]).png().toFile(path.join(out,"diagram-comparison.png"));
  await fs.writeFile(path.join(out,"diagram-geometry.json"),JSON.stringify({baselineGeometry,previewGeometry,fullGeometry},null,2)+"\n",{flag:"wx"});
  assert.equal(await db.job.count(),0);assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(attemptedFetch,0);assert.equal(attemptedSafeFetch,0);
  acceptanceReceipt={ok:true,method:"authenticated-native-source-and-private-renderer-proof-not-editor-export",recipe:DIAGRAM_FOCUS_PROOF,deckFingerprint:fp,sourceHashes,baseline:{sha256:baseline.sha256,frames:baseline.frames,settled:settledA},focused:{sha256:focused.sha256,frames:focused.frames,settled:settledB},full:{sha256:final.sha256,frames:final.frames},areaRatio:settledB.bitmapArea/settledA.bitmapArea,geometryFrames:previewGeometry.length,previewComparedFrames:samples.length,minPreviewPsnrDb:Number.isFinite(minimum)?minimum:"inf",audioStreams:0,blackFrames:0,providerUsageRecords:0,attemptedGlobalFetch:0,attemptedNetGuardTransport:0,editorialReview:"pending-human-review",actualSpeech:false};
 }else{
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
 const previewIndices=productionFocus?[1,4]:[3];
 const previewJobs=[];for(const index of previewIndices)previewJobs.push(await runAdmitted(await preview(req(base+"/authored-slides",{action:"preview",sceneRef:"s"+index,expectedFingerprint:fp}),scope),"Selected preview "+index));
 const previewJob=previewJobs[0];
 const afterPreview=await state(req(base+"/authored-slides"),scope);assert.equal(afterPreview.status,200);const readiness=await afterPreview.json();assert.deepEqual(readiness.previewReadyIndices,previewIndices);assert.equal(readiness.finalReady,false);
 const finalJob=await runAdmitted(await render(req(base+"/render",{mode:"slides",expectedFingerprint:fp,music:false,subtitles:false}),scope),"Final export");
 const after=await state(req(base+"/authored-slides"),scope);assert.equal(after.status,200);assert.equal((await after.json()).finalReady,true);
 async function download(query:string,name:string,frames:number){
  const response=await mp4(req(base+"/mp4"+query),scope);assert.equal(response.status,200);assert.match(response.headers.get("content-type")??"",/^video\/mp4/);
  const bytes=Buffer.from(await response.arrayBuffer()),file=path.join(out,name);await fs.writeFile(file,bytes,{flag:"wx"});
  await verifyAuthoredSlideArtifact(file,frames,"16:9",false);return {file,sha256:sha(bytes),bytes:bytes.length,frames};
 }
 const movie=await download("",realPhotos?"laptop-cooling-real-photos-30s.mp4":"laptop-cooling-30s.mp4",900);
 const previews=[];for(const index of previewIndices)previews.push(await download("?variant=scene-preview&n="+index,"preview-scene-"+index+".mp4",150));
 const pre=previews[0];
 const allSamples:string[]=[];let minPsnr=Infinity;
 for(const [i,index] of previewIndices.entries()){
  const start=(index-1)*150,stats=path.join(out,productionFocus?"preview-parity-scene-"+index+".txt":"preview-parity-psnr.txt");
  command(["-i",movie.file,"-i",previews[i].file,"-lavfi","[0:v]trim=start_frame="+start+":end_frame="+(start+150)+",setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]psnr=stats_file="+stats,"-an","-f","null","-"]);
  const samples=(await fs.readFile(stats,"utf8")).trim().split(/\r?\n/);assert.equal(samples.length,150);allSamples.push(...samples);
  const values=samples.map(line=>{const m=line.match(/psnr_avg:(inf|[\d.]+)/);assert.ok(m);return m[1]==="inf"?Infinity:Number(m[1]);});minPsnr=Math.min(minPsnr,...values);
 }
 const samples=allSamples;assert.ok(minPsnr>=40,"Preview/export aligned frames diverged: "+minPsnr);
 let focusQc:unknown;
 if(productionFocus){const fresh=await db.video.findUniqueOrThrow({where:{id,organizationId:organization.id}});assert.ok(fresh.authoredSlideArtifactsJson);const receipts=JSON.parse(fresh.authoredSlideArtifactsJson);assert.equal(receipts.final.version,8);const qc=receipts.final.diagramFocusQc;assert.deepEqual(qc.map((r:{sceneRef:string})=>r.sceneRef),["s1","s4"]);for(const r of qc){assert.equal(r.checkedFrames,150);assert.ok(r.minBitmapArea>=1920*1080*.45&&r.minTitleGap>=12);assert.deepEqual(receipts[r.sceneRef].diagramFocusQc,[r]);}focusQc=qc;}
 const images:Buffer[]=[];
 for(let i=0;i<6;i++){
  const card=command(["-i",movie.file,"-vf","select=eq(n\\,"+(i*150+125)+"),scale=640:360","-frames:v","1","-f","image2pipe","-vcodec","png","-"]);
  await fs.writeFile(path.join(out,"settled-slide-"+(i+1)+".png"),card,{flag:"wx"});images.push(card);
 }
 await sharp({create:{width:1920,height:720,channels:3,background:"#101f38"}}).composite(images.map((input,i)=>({input,left:(i%3)*640,top:Math.floor(i/3)*360}))).png().toFile(path.join(out,"contact-sheet.png"));
 assert.equal(await db.providerCredential.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(await db.job.count(),productionFocus?3:2);assert.equal(attemptedFetch,0);assert.equal(attemptedSafeFetch,0);
 const receipt={ok:true,method:"actual-authenticated-handlers-and-durable-queue",topic,draftFingerprint:draft.draftFingerprint,deckFingerprint:fp,sourceHashes,sourceScope:"silent creator-curated subset",omittedSourceDetails:["Electrical energy conversion","Heat spreader conduction","Steady-state heat removal equality"],approvedAssets:5,...(realPhotos?{version:3,realPhotographs:4,photoEvidence,hardwareScope:"Different example laptops; no claim they depict the same device",composition:"Original schematic plus actual CC0 photographs, creator-curated; no auto Director or diagram-focus recipe"}:{}),...(productionFocus?{version:8,focusQc,previewJobs,focusScenes:["s1","s4"]}:{}),slides:6,aspect:"16:9",durationMs:30000, fps:30,audioStreams:0,blackFrames:0,previewJob,finalJob,movie:{sha256:movie.sha256,bytes:movie.bytes,frames:movie.frames},preview:{sha256:pre.sha256,bytes:pre.bytes,frames:pre.frames},previewComparedFrames:samples.length,minPreviewPsnrDb:Number.isFinite(minPsnr)?minPsnr:"inf",providerUsageRecords:0,attemptedGlobalFetch:0,attemptedNetGuardTransport:0,chromiumNetworkIndependentlyMeasured:false,editorialReview:"pending-human-contact-sheet-inspection",actualSpeech:false};
 acceptanceReceipt=receipt;
 }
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
