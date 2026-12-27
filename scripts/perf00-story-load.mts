// PERF-00: isolated local HTTP workload, not a production capacity claim.
// No supplied URL, cloud credentials, paid calls, provider generation or
// real heavy renders. Positive queue execution is covered by separate tests.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";

const root=process.cwd();
const args=process.argv.slice(2);
if(args.some(v=>!["--smoke","--baseline","--large","--short","--lean-status"].includes(v))||args.includes("--smoke")&&args.includes("--baseline")||args.includes("--large")&&args.includes("--smoke"))throw Error("Accepted flags only: --smoke or --baseline, optionally --large, --short or --lean-status; no external URL");
for(const key of ["BASE_URL","K6_BASE_URL","PERF_BASE_URL","PERF00_BASE_URL"])if(process.env[key])throw Error("External/override target refused; harness starts its own literal-loopback server");
if(process.env.NODE_ENV==="production"||["VERCEL","VERCEL_ENV","FLY_MACHINE_ID","FLY_ALLOC_ID","FLY_APP_NAME"].some(k=>Boolean(process.env[k])))throw Error("PERF00 refuses deployment environment");
if(process.env.DATABASE_URL&&!process.env.DATABASE_URL.startsWith("file:"))throw Error("Refusing nonlocal ambient database configuration");
if(process.env.IBISMUH_STUDIO_STORAGE_DRIVER&&process.env.IBISMUH_STUDIO_STORAGE_DRIVER!=="local")throw Error("Refusing nonlocal ambient storage configuration");
const mode=args.includes("--baseline")?"baseline":"smoke";
const pollMode=args.includes("--lean-status")?"lean-render-status":"full-project-state";
const leanStatus=pollMode==="lean-render-status";
const levels=mode==="baseline"?[1,5,10,20]:[1,2];
const seconds=mode==="smoke"?6:args.includes("--short")?15:60;
const maxUsers=Math.max(...levels);
const projectsPerOrg=args.includes("--large")?500:50;
const assetsPerOrg=args.includes("--large")?1000:100;
const run=Date.now().toString(36)+"-"+randomBytes(4).toString("hex");
const work=await mkdtemp(path.join(os.tmpdir(),"ibismuh-perf00-"));
const uploadRoot=path.join(work,"uploads");
const output=path.join(root,"validation","perf00",run);
await mkdir(uploadRoot,{recursive:true});await mkdir(output,{recursive:true});
const receiptPath=path.join(output,"receipt.json");
const localEnvKeys=new Set(["DATABASE_URL","IBISMUH_STUDIO_AUTH_SECRET","IBISMUH_STUDIO_ENCRYPTION_KEY","IBISMUH_STUDIO_EMAIL_MODE","IBISMUH_STUDIO_STORAGE_DRIVER","IBISMUH_STUDIO_TTS_PROVIDER","IBISMUH_STUDIO_LOG_QUERIES","IBISMUH_STUDIO_UPLOAD_ROOT"]);
const receipt:Record<string,unknown>={schema:1,run,mode,pollMode,secondsPerLevel:seconds,concurrency:levels,database:"fresh temporary SQLite, not shared production PostgreSQL",fixtures:{users:maxUsers,organizations:maxUsers,projectsPerOrg,mediaRowsPerOrg:assetsPerOrg,actualCompiledProjectsPerOrg:1,otherProjects:"draft-only synthetic list cardinality",media:"locally generated PNG and silent test-pattern MP4, no external retrieval"},providerCalls:0,paidProviderCalls:0,heavyRenderAdmission:"only 409 missing-plan refusals in actual Story endpoint; no accepted render launched",hardware:{platform:os.platform(),arch:os.arch(),node:process.version,logicalCpuCount:os.cpus().length,cpuModel:os.cpus()[0]?.model,totalMemoryBytes:os.totalmem(),freeMemoryAtStartBytes:os.freemem()},methodology:"dev server and real HTTP; first supporting-route sample may include cold compilation; subsequent levels warm. Per-IP limiter retained.",thresholds:{unexpectedErrors:0,tenantLeaks:0,paidCalls:0,heavyJobs:0,existingReference:"p95 <500ms and <2% unexpected failures; reference not a production capacity guarantee"}};
let server:ReturnType<typeof spawn>|null=null;
let db:typeof import("../src/lib/db").db|null=null;
let queryCount=0,outboundRefusals=0,blockedFrameworkMetadata=0,logCarry="",serverExited=false;
let rssPeak=0,cpuPeak=0;
let sampleTimer:ReturnType<typeof setInterval>|null=null;
function stopOwnedServer(signal:NodeJS.Signals="SIGTERM"){if(server?.pid&&!serverExited)try{if(process.platform!=="win32")process.kill(-server.pid,signal);else server.kill(signal)}catch{}}
async function emergencyStop(code:number,reason:string){stopOwnedServer("SIGKILL");receipt.passes=false;receipt.error=reason;await writeReceipt().catch(()=>{});await db?.$disconnect().catch(()=>{});await rm(work,{recursive:true,force:true}).catch(()=>{});process.exit(code)}
const wallLimit=setTimeout(()=>{void emergencyStop(124,"PERF00 hard wall deadline reached")},15*60_000);
for(const signal of ["SIGINT","SIGTERM"] as const)process.once(signal,()=>{void emergencyStop(signal==="SIGINT"?130:143,"PERF00 interrupted")});

function writeReceipt(){return writeFile(receiptPath,JSON.stringify(receipt,null,2)+"\n")}
function logChunk(chunk:Buffer){logCarry+=chunk.toString();const lines=logCarry.split("\n");logCarry=lines.pop()??"";for(const line of lines){if(line.includes("prisma:query"))queryCount++;if(line.includes("PERF00 framework metadata blocked")){blockedFrameworkMetadata++;console.error(line)}if(line.includes("PERF00 outbound refused")){outboundRefusals++;console.error(line)}}}
function scrubbedEnvironment():NodeJS.ProcessEnv {
 return {NODE_ENV:"development",PATH:process.env.PATH,HOME:work,TMPDIR:work,LANG:"C.UTF-8",DATABASE_URL:"file:"+path.join(work,"fixture.db"),IBISMUH_STUDIO_AUTH_SECRET:randomBytes(32).toString("hex"),IBISMUH_STUDIO_ENCRYPTION_KEY:randomBytes(32).toString("hex"),IBISMUH_STUDIO_STORAGE_DRIVER:"local",IBISMUH_STUDIO_UPLOAD_ROOT:uploadRoot,IBISMUH_STUDIO_EMAIL_MODE:"console",IBISMUH_STUDIO_TTS_PROVIDER:"flite",IBISMUH_STUDIO_LOG_QUERIES:"1",NEXT_TELEMETRY_DISABLED:"1",npm_config_registry:"http://127.0.0.1:1/"};
}
async function refuseProviderEnvFiles(){
 for(const filename of [".env",".env.local",".env.development",".env.development.local"]){
  const full=path.join(root,filename);if(!existsSync(full))continue;
  for(const line of (await readFile(full,"utf8")).split(/\r?\n/)){
   if(!line.trim()||line.trim().startsWith("#"))continue;
   const match=line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/);
   if(!match||!localEnvKeys.has(match[1]))throw Error("Refusing ambient env configuration: use a clean local fixture checkout; only local bootstrap variable names allowed");
   if(match[1]==="DATABASE_URL"&&!/^\s*(?:export\s+)?DATABASE_URL\s*=\s*['"]?file:/.test(line))throw Error("Refusing nonlocal ambient database configuration");
   if(match[1]==="IBISMUH_STUDIO_STORAGE_DRIVER"&&!/^\s*(?:export\s+)?IBISMUH_STUDIO_STORAGE_DRIVER\s*=\s*['"]?local['"]?\s*$/.test(line))throw Error("Refusing nonlocal ambient storage configuration");
  }
 }
}
async function freePort(){const listener=createServer();await new Promise<void>((resolve,reject)=>{listener.once("error",reject);listener.listen(0,"127.0.0.1",resolve)});const a=listener.address();assert.ok(a&&typeof a!=="string");const port=a.port;await new Promise<void>((resolve,reject)=>listener.close(err=>err?reject(err):resolve()));return port}
function sampleResources(){
 if(!server?.pid)return;
 const ps=spawnSync("ps",["-eo","pid=,ppid=,rss=,pcpu="],{encoding:"utf8",timeout:2000});
 if(ps.status!==0)return;
 const rows=ps.stdout.trim().split("\n").map(l=>l.trim().split(/\s+/).map(Number));const family=new Set([server.pid]);
 for(let again=true;again;){again=false;for(const [pid,ppid] of rows)if(family.has(ppid)&&!family.has(pid)){family.add(pid);again=true}}
 const use=rows.filter(r=>family.has(r[0]));rssPeak=Math.max(rssPeak,use.reduce((n,r)=>n+r[2]*1024,0));cpuPeak=Math.max(cpuPeak,use.reduce((n,r)=>n+r[3],0));
}
type Actor={org:string;cookie:string;project:string;draft:string;media:string;image:string;allowedAssets:Set<string>};
type Observation={route:string;status:number;ms:number;bytes:number;expected:boolean;error?:string};
const outcomes:Observation[]=[];
// The only workload difference in --lean-status mode is primary polling.
// Exact wire shape and own project/state are validated on every read.
function validateLeanStatus(raw:Buffer,headers:Headers,actor:Actor){
 assert.ok(raw.length<2048,"lean status payload must remain bounded");
 assert.match(headers.get("cache-control")??"",/private/);assert.match(headers.get("cache-control")??"",/no-store/);
 const j=JSON.parse(raw.toString());
 assert.deepEqual(Object.keys(j).sort(),["job","projectId","projectUpdatedAt","revisionId"]);
 assert.equal(j.projectId,actor.project);assert.ok(typeof j.revisionId==="string"&&typeof j.projectUpdatedAt==="string");
 assert.deepEqual(Object.keys(j.job).sort(),["cancelRequested","createdAt","endedAt","failureClass","failureDetail","id","label","progress","retryCount","stage","startedAt","state","updatedAt"].sort());
 assert.equal(j.job.id.length>0,true);assert.equal(j.job.state,"running");assert.equal(j.job.stage,"scene-render");assert.equal(j.job.progress,0.4);assert.equal(j.job.label,"PERF00 synthetic status only");
}

function percentile(xs:number[],p:number){if(!xs.length)return null;const ordered=[...xs].sort((a,b)=>a-b);return Number(ordered[Math.min(ordered.length-1,Math.max(0,Math.ceil(p*ordered.length)-1))].toFixed(2))}
function summarize(rows:Observation[]){return Object.fromEntries([...new Set(rows.map(r=>r.route))].sort().map(route=>{const all=rows.filter(r=>r.route===route);const usable=all.filter(r=>r.expected&&r.status!==429);const status:Record<string,number>={};for(const r of all)status[r.status]=(status[r.status]??0)+1;return [route,{requests:all.length,successfulOrExpectedRefusals:usable.length,expected429:all.filter(r=>r.status===429&&r.expected).length,unexpected:all.filter(r=>!r.expected).length,status,p50Ms:percentile(usable.map(r=>r.ms),.5),p95Ms:percentile(usable.map(r=>r.ms),.95),p99Ms:percentile(usable.map(r=>r.ms),.99),p95SampleCount:usable.length,meanBytes:Number((all.reduce((n,r)=>n+r.bytes,0)/Math.max(1,all.length)).toFixed(1)),totalBytes:all.reduce((n,r)=>n+r.bytes,0)}]}))}
function pause(ms:number){return new Promise<void>(r=>setTimeout(r,Math.max(0,ms)))}
const sha=(data:Buffer)=>createHash("sha256").update(data).digest("hex");
const seedScenes=Array.from({length:7},(_,i)=>({narration:`Test scene ${i+1}: bridge inspection teams document the visible structure, check the deck and observe the supports before writing clear notes for the fictional local benchmark.`,visualIntent:"bridge inspection steel deck supports"}));
let base="";
async function call(route:string,url:string,opts:{method?:string;cookie?:string;body?:unknown;range?:string;expect:number[];validate?:(b:Buffer,h:Headers)=>void;measure?:boolean;allow429?:boolean}){
 // Caller supplies only a relative API path; endpoint origin is constructed
 // exclusively from a private ephemeral loopback listener. No redirects.
 if(!/^\/api\/[A-Za-z0-9/_?=&.-]+$/.test(url)||!/^http:\/\/127\.0\.0\.1:\d+$/.test(base))throw Error("Non-loopback or invalid API path refused");
 const target=new URL(url,base);if(target.origin!==base)throw Error("target origin mismatch");
 const start=performance.now();let status=0,bytes=0,expected=false,error:string|undefined,retryMs=0;
 try{
   const headers:Record<string,string>={origin:base};if(opts.cookie)headers.cookie=opts.cookie;if(opts.body!==undefined)headers["content-type"]="application/json";if(opts.range)headers.range=opts.range;
   const response=await fetch(target,{method:opts.method??"GET",headers,redirect:"manual",body:opts.body===undefined?undefined:JSON.stringify(opts.body),signal:AbortSignal.timeout(30_000)});
   status=response.status;const raw=Buffer.from(await response.arrayBuffer());bytes=raw.length;
   if(status===429&&opts.allow429){const ra=Number(response.headers.get("retry-after"));expected=Number.isFinite(ra)&&ra>0&&ra<=120;retryMs=expected?ra*1000:0;}
   else if(opts.expect.includes(status)){opts.validate?.(raw,response.headers);expected=true}
   else error="unexpected status";
   if(opts.measure)outcomes.push({route,status,ms:performance.now()-start,bytes,expected,...(error?{error}:{})});
   if(!expected&&!opts.measure)throw Error(route+" returned "+status);
   return {response,raw,retryMs,expected};
 }catch(err){
   if(opts.measure){outcomes.push({route,status,ms:performance.now()-start,bytes,expected:false,error:err instanceof Error?err.name:"request failure"});return {response:null,raw:Buffer.alloc(0),retryMs:0,expected:false}}
   throw err;
 }
}
try{
 await refuseProviderEnvFiles();
 const env=scrubbedEnvironment();
 // A second independent wall: the spawned Next process cannot open nonlocal
 // TCP or fetch targets even if a future code change tries to call a vendor.
 // The preload is outside the checkout and inherited by Next child workers.
 const guard=path.join(work,"loopback-only.cjs");
 await writeFile(guard,`
const net=require("node:net");
const allowed=new Set(["127.0.0.1","::1","localhost","::ffff:127.0.0.1"]);
function refusal(host){console.error("PERF00 outbound refused",host);throw new Error("PERF00 attempted a nonlocal network connection")}
const connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 let a=args[0],host;
 if(Array.isArray(a))a=a[0];
 if(typeof a==="object"&&a!==null){if(a.path&&typeof a.path==="string"&&a.path.startsWith("/"))return connect.apply(this,args);host=a.host??"localhost"}
 else if(typeof a==="number")host=typeof args[1]==="string"?args[1]:"localhost";
 else if(typeof a==="string"&&a.startsWith("/"))return connect.apply(this,args);
 else host="localhost";
 if(!allowed.has(host))refusal(host);
 return connect.apply(this,args);
};
if(typeof globalThis.fetch==="function"){
 const underlying=globalThis.fetch;
 globalThis.fetch=function(input,opts){
 const target=new URL(typeof input==="string"||input instanceof URL?input:input.url);
 if(!allowed.has(target.hostname)){
   // Next's default dev-only security/version notification is not a provider
   // call. Do not send the lookup: treat it as offline distinctly, and only
   // for the exact pinned framework helper URL and call stack. No app route
   // is exempted; dependency/security CI itself remains unmodified.
   const stack=new Error().stack||"";
   if(target.origin==="https://registry.npmjs.org"&&target.pathname==="/-/npm/v1/security/advisories/bulk"&&stack.includes("next/dist/lib/upgrade/prepare-upgrade.js")){
     console.error("PERF00 framework metadata blocked (Next advisory notification)");
     return Promise.reject(new Error("PERF00 offline framework metadata"));
   }
   refusal(target.hostname);
 }
 return underlying.call(this,input,{...opts,redirect:"manual"});
 };
}
`);
 const prisma=spawnSync(path.join(root,"node_modules/.bin/prisma"),["db","push","--schema","prisma/schema.sqlite.prisma"],{cwd:root,env,encoding:"utf8",timeout:180000});
 if(prisma.status!==0)throw Error("fresh local SQLite prisma db push failed; generate the SQLite client before running");
 for(const [k,v] of Object.entries(env))if(v!==undefined)process.env[k]=v;
 const dbModule=await import("../src/lib/db");db=dbModule.db;
 const {hashPassword}=await import("../src/lib/ibismuh/tenant");
 const sharp=(await import("sharp")).default;
 const videoFile=path.join(uploadRoot,"fixture.mp4");
 const ff=spawnSync("ffmpeg",["-v","error","-y","-f","lavfi","-i","testsrc2=size=320x180:rate=15:duration=24","-c:v","libx264","-preset","ultrafast","-threads","1","-pix_fmt","yuv420p","-an",videoFile],{env,encoding:"utf8",timeout:60000});if(ff.status!==0)throw Error("silent local test-pattern fixture failed");
 const video=await readFile(videoFile);const videoHash=sha(video);
 const ffprobe=spawnSync("ffprobe",["-v","error","-show_streams","-show_format","-of","json",videoFile],{env,encoding:"utf8",timeout:20000});
 assert.equal(ffprobe.status,0);const probe=JSON.parse(ffprobe.stdout);assert.equal(probe.streams.length,1);assert.equal(probe.streams[0].codec_type,"video");assert.equal(probe.streams[0].width,320);assert.equal(probe.streams[0].height,180);const videoMs=Math.round(Number(probe.format.duration)*1000);assert.equal(videoMs,24000);
 receipt.mediaFixture={videoBytes:video.length,videoHash,videoMs,width:320,height:180,audioStreams:0,source:"generated test pattern; synthetic metadata only, not rights clearance for real external stock"};
 const password="perf00-fixture-"+randomBytes(16).toString("hex");
 const hash=await hashPassword(password);
 const identities:Array<{email:string;org:string;assets:Set<string>;media:string;image:string}>=[];
 // Seed one fictional account per VU with real separately scoped session sign-in.
 for(let i=0;i<maxUsers;i++){
   const user=await db.user.create({data:{email:"perf00-"+run+"-"+i+"@ibismuh.test",passwordHash:hash,name:"PERF00 synthetic account",emailVerifiedAt:new Date()}});
   const organization=await db.organization.create({data:{name:"PERF00 synthetic organization",slug:"perf00-"+run+"-"+i}});
   await db.membership.create({data:{userId:user.id,organizationId:organization.id,role:"owner"}});
   const prefix="fixture/"+organization.id;await mkdir(path.join(uploadRoot,prefix),{recursive:true});
   // Actual bytes are generated locally once per distinct row; all metadata
   // hashes and dimensions truthfully refer to those fixture bytes.
   const rows=[];const assetSet=new Set<string>();let imageId="";
   for(let j=0;j<assetsPerOrg-1;j++){
     const id="perf00-"+run+"-"+i+"-img-"+j;const key=prefix+"/image-"+j+".png";
     const raw=await sharp({create:{width:320,height:180,channels:3,background:{r:(j*3+13)%256,g:(j*7+29)%256,b:(j*11+41)%256}}}).png().toBuffer();
     await writeFile(path.join(uploadRoot,key),raw);
     const row={id,organizationId:organization.id,videoId:null,kind:"image",sourceKind:"stock",provider:"perf00-fixture",providerAssetId:id,sourcePageUrl:"https://fixture.invalid/perf00/image",storageKey:key,contentHash:sha(raw),bytes:raw.length,width:320,height:180,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionRequired:false,attributionText:"Local synthetic fixture generated by PERF00, not external stock.",rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum:sha(raw)}),requestJson:JSON.stringify({subject:["bridge","inspection","deck"],action:["document","inspect"],faceStatus:"none",fixture:true})};rows.push(row);assetSet.add(id);if(j===0)imageId=id;
   }
   const media="perf00-"+run+"-"+i+"-video";const mediaKey=prefix+"/clip.mp4";await writeFile(path.join(uploadRoot,mediaKey),video);
   await db.mediaAsset.createMany({data:rows});
   await db.mediaAsset.create({data:{id:media,organizationId:organization.id,videoId:null,kind:"video",sourceKind:"stock",provider:"perf00-fixture",providerAssetId:media,sourcePageUrl:"https://fixture.invalid/perf00/video",storageKey:mediaKey,contentHash:videoHash,bytes:video.length,width:320,height:180,durationMs:videoMs,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionRequired:false,attributionText:"Local synthetic test-pattern fixture, not external stock.",rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({fixture:true,checksum:videoHash,audioStreams:0}),requestJson:JSON.stringify({storyMutedVideo:true,subject:["bridge","inspection","deck"],action:["inspect"],faceStatus:"none",fixture:true})}});
   assetSet.add(media);identities.push({email:user.email,org:organization.id,assets:assetSet,media,image:imageId});
 }
 assert.equal(await db.providerCredential.count(),0,"no provider credentials");
 const port=await freePort();base="http://127.0.0.1:"+port;
 server=spawn(path.join(root,"node_modules/.bin/next"),["dev","-H","127.0.0.1","-p",String(port)],{cwd:root,env:{...env,NODE_OPTIONS:"--require="+guard},stdio:["ignore","pipe","pipe"],detached:process.platform!=="win32"});
 server.stdout?.on("data",logChunk);server.stderr?.on("data",logChunk);server.on("exit",()=>{serverExited=true});
 sampleTimer=setInterval(sampleResources,1000);
 const deadline=Date.now()+300000;let ready=false;
 while(Date.now()<deadline&&!serverExited){try{const r=await fetch(base+"/api/auth/status",{redirect:"manual",signal:AbortSignal.timeout(5000)});if(r.ok){ready=true;break}}catch{}await pause(1000)}
 if(!ready)throw Error("local fixture server did not become ready; no load was issued");
 const actors:Actor[]=[];
 const setupStarted=performance.now();
 for(const identity of identities){
   const login=await call("setup-login","/api/auth/login",{method:"POST",body:{email:identity.email,password},expect:[200]});
   if(!login.response)throw Error("fixture login unavailable");const cookie=login.response.headers.get("set-cookie")?.split(";")[0]??"";assert.ok(cookie.startsWith("ibismuh_session="));
   const project=await call("setup-project","/api/projects",{method:"POST",cookie,body:{lane:"story",title:"PERF00 compiled fixture",topic:"Bridge inspection",contentPolicy:"standard",voice:"kokoro:am_michael",script:seedScenes.map(s=>s.narration).join("\n\n"),scenes:seedScenes},expect:[201]});
   const p=JSON.parse(project.raw.toString()).project.id;
   // Uncompiled draft is deliberately the only target for render-start.
   const draft=await call("setup-draft","/api/projects",{method:"POST",cookie,body:{lane:"story",title:"PERF00 refusal fixture",topic:"Uncompiled local fixture",voice:"kokoro:am_michael"},expect:[201]});
   const d=JSON.parse(draft.raw.toString()).project.id;
   // List cardinality: actual active compiled plan plus synthetic draft rows.
   const template=await db.studioProject.findUnique({where:{id:d}});assert.ok(template&&template.organizationId===identity.org);
   const drafts=Array.from({length:projectsPerOrg-2},(_,j)=>({organizationId:identity.org,title:"PERF00 synthetic draft "+j,lane:template.lane,format:template.format,renderMode:template.renderMode,status:"draft",briefJson:template.briefJson,briefHash:template.briefHash,aspect:template.aspect,fps:template.fps,voice:template.voice,tone:template.tone}));
   if(drafts.length)await db.studioProject.createMany({data:drafts});
   await call("setup-plan","/api/projects/"+p+"/plan",{method:"POST",cookie,body:{},expect:[201]});
   // A synthetic running metadata row makes status polling represent an
   // active editor without launching the production render function.
   const row=await db.studioProject.findUnique({where:{id:p}});assert.ok(row?.currentPlanRevisionId);
   await db.renderJob.create({data:{projectId:p,organizationId:identity.org,kind:"story-render",state:"running",label:"PERF00 synthetic status only",progress:0.4,stage:"scene-render"}});
   await db.studioEvent.createMany({data:Array.from({length:40},(_,j)=>({projectId:p,organizationId:identity.org,stage:"perf00-fixture",message:"synthetic event "+j}))});
   actors.push({org:identity.org,cookie,project:p,draft:d,media:identity.media,image:identity.image,allowedAssets:identity.assets});
 }
 receipt.setupMs=Math.round(performance.now()-setupStarted);
 // Guard startup consumed write limits. Wait next real shared window. No
 // bucket reset/rate weakening: preserve middleware and DB limiter behavior.
 async function newWindow(){await pause(61_000-Date.now()%60_000)}
 // Prove tenant wall and bytes before any timing sweep.
 const a=actors[0],b=actors[1];assert.ok(a&&b);
 await call("preflight-auth-test","/api/projects/"+a.project,{cookie:a.cookie,expect:[200],validate(raw){const j=JSON.parse(raw.toString());assert.equal(j.project.id,a.project);assert.equal(j.planRevision.laneScenes.length,7)}});
 await call("preflight-cross-project","/api/projects/"+a.project,{cookie:b.cookie,expect:[404]});
 if(leanStatus){
   await call("preflight-lean-status","/api/projects/"+a.project+"/render-status",{cookie:a.cookie,expect:[200],validate(raw,headers){validateLeanStatus(raw,headers,a)}});
   await call("preflight-cross-lean-status","/api/projects/"+a.project+"/render-status",{cookie:b.cookie,expect:[404]});
   await call("preflight-anonymous-lean-status","/api/projects/"+a.project+"/render-status",{expect:[401]});
 }

 await call("preflight-cross-asset","/api/media-assets/"+a.media,{cookie:b.cookie,expect:[404]});
 await call("preflight-range","/api/media-assets/"+a.media,{cookie:a.cookie,range:"bytes=4096-8191",expect:[206],validate(raw,headers){assert.equal(headers.get("content-range"),`bytes 4096-8191/${video.length}`);assert.deepEqual(raw,video.subarray(4096,8192))}});
 await call("preflight-admission","/api/projects/"+a.draft+"/render",{method:"POST",cookie:a.cookie,body:{action:"start",captionMode:"burned"},expect:[409],validate(raw){assert.match(JSON.parse(raw.toString()).error,/compile a plan first/)}});
 const stageReceipts=[];
 for(const users of levels){
   // For smoke, levels share a window and remain under quota. Baseline levels
   // need fresh windows so expected limiter effects aren't inherited.
   if(mode==="baseline")await newWindow();
   const before=outcomes.length,queriesBefore=queryCount;rssPeak=0;cpuPeak=0;const started=performance.now(),until=started+seconds*1000;
   await Promise.all(actors.slice(0,users).map(async(actor,i)=>{
     let tick=0;
     while(performance.now()<until){
       const turn=performance.now();
       const primary=leanStatus
         ? await call("project-render-status/poll","/api/projects/"+actor.project+"/render-status",{cookie:actor.cookie,expect:[200],allow429:true,measure:true,validate(raw,headers){validateLeanStatus(raw,headers,actor)}})
         : await call("project-full-state/poll","/api/projects/"+actor.project,{cookie:actor.cookie,expect:[200],allow429:true,measure:true,validate(raw){const j=JSON.parse(raw.toString());assert.equal(j.project.id,actor.project);assert.equal(j.job.label,"PERF00 synthetic status only")}});
       if(primary.retryMs){await pause(Math.min(primary.retryMs,until-performance.now()));continue}
       // Every third poll launches one of the editor's supporting reads.
       if(tick++%3===0){
         const type=(Math.floor(tick/3)+i)%4;
         const result=type===0?await call("catalog","/api/projects/"+actor.project+"/story-assets",{cookie:actor.cookie,expect:[200],allow429:true,measure:true,validate(raw){const j=JSON.parse(raw.toString());for(const s of j.scenes)for(const c of s.match.candidates)assert.ok(actor.allowedAssets.has(c.asset.id))}}):
         type===1?await call("project-list","/api/projects",{cookie:actor.cookie,expect:[200],allow429:true,measure:true,validate(raw){const j=JSON.parse(raw.toString());assert.equal(j.length,projectsPerOrg);assert.ok(j.some((p:{id:string})=>p.id===actor.project))}}):
         type===2?await call("native-video-range","/api/media-assets/"+actor.media,{cookie:actor.cookie,range:"bytes=4096-8191",expect:[206],allow429:true,measure:true,validate(raw,headers){assert.equal(headers.get("content-range"),`bytes 4096-8191/${video.length}`);assert.deepEqual(raw,video.subarray(4096,8192))}}):
         await call("auth-status","/api/auth/status",{cookie:actor.cookie,expect:[200],allow429:true,measure:true,validate(raw){assert.ok(JSON.parse(raw.toString()))}});
         if(result.retryMs)await pause(Math.min(result.retryMs,until-performance.now()))
       }
       await pause(Math.min(Math.max(0,until-performance.now()),Math.max(0,1200-(performance.now()-turn))));
     }
   }));
   // One bounded concurrent wave through actual render *refusal*, never a
   // positive heavy Story render. Durable queue execution has a separate test.
   await Promise.all(actors.slice(0,users).map(actor=>call("render-admission-refusal","/api/projects/"+actor.draft+"/render",{method:"POST",cookie:actor.cookie,body:{action:"start"},expect:[409],allow429:true,measure:true,validate(raw){assert.match(JSON.parse(raw.toString()).error,/compile a plan first/)}})));
   await pause(250);sampleResources();
   const rows=outcomes.slice(before);
   stageReceipts.push({users,configuredReadStageSeconds:seconds,actualMs:Math.round(performance.now()-started),queriesApproximateServerWide:queryCount-queriesBefore,queryCounterScope:"Prisma query log count, includes periodic background queue queries; not per-route attribution",peakWorkerTreeRssBytes:rssPeak,peakSampledProcessTreeCpuPct:cpuPeak,cpuMetricScope:"sum of sampled ps process lifetime CPU %, approximate, not utilization sampling",unexpectedErrors:rows.filter(r=>!r.expected).length,expected429:rows.filter(r=>r.status===429&&r.expected).length,routes:summarize(rows)});
   receipt.stages=stageReceipts;await writeReceipt();
   console.log("PERF00 stage",pollMode,users,"VU",rows.length,"requests;",rows.filter(r=>r.status===429).length,"429;",rows.filter(r=>!r.expected).length,"unexpected");
 }
 const syntheticCount=await db.renderJob.count();
 const actualJobCount=await db.job.count();
 const usageRecords=await db.usageRecord.count();
 // Metadata-only stubs have no output artifact and may not be mistaken for a
 // positive execution proof. A real render would allocate an additional row.
 receipt.integrity={isolatedFixtureDb:true,tenantLeakProbesPassed:true,leanStatusTenantProbePassed:leanStatus,stockRangeExact:true,syntheticRenderStatusRows:syntheticCount,actualDurableJobRows:actualJobCount,usageRecords,providerCredentials:await db.providerCredential.count(),actualRenderAttemptsExpected:0,stageObservations:outcomes.length,outboundRefusals,blockedFrameworkMetadata};
 assert.equal(outboundRefusals,0,"no attempted outbound provider calls");assert.equal(syntheticCount,actors.length);assert.equal(actualJobCount,0);assert.equal(usageRecords,0);assert.equal(await db.providerCredential.count(),0);
 receipt.passes=outcomes.every(o=>o.expected);
 receipt.completedAt=new Date().toISOString();await writeReceipt();
 console.log("PERF00 receipt",path.relative(root,receiptPath));
 console.log("PERF00 machine-readable summary",JSON.stringify({pollMode,stages:receipt.stages,integrity:receipt.integrity,passes:receipt.passes}));
 if(!receipt.passes)process.exitCode=1;
}catch(error){receipt.error=error instanceof Error?error.message:"fixture failed";receipt.passes=false;await writeReceipt();console.error("PERF00 blocked/fail:",receipt.error);process.exitCode=1}
finally{
 clearTimeout(wallLimit);
 if(sampleTimer)clearInterval(sampleTimer);
 if(server?.pid&&!serverExited){try{if(process.platform!=="win32")process.kill(-server.pid,"SIGTERM");else server.kill("SIGTERM")}catch{}await pause(1000);try{if(!serverExited&&process.platform!=="win32")process.kill(-server.pid,"SIGKILL")}catch{}}
 await db?.$disconnect().catch(()=>{});
 await rm(work,{recursive:true,force:true});
}
