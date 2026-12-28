// SL01E0 focused internal benchmark: real normal authored adapter, no provider,
// no audio, no deployment or publication. CI can run --pure-only; the optional
// local SL01E0_IMAGE_PATH uses only the exact previously approved CC0 asset.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
import sharp from "sharp";
import type { AuthoredRasterReceipt } from "../src/lib/ibismuh/slides-kinetic";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01e0-proof-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,authoredRasterSourceIsStatic,slideKineticEncodeArgs,kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {db}=await import("../src/lib/db");
const hash=(text:string|Buffer)=>crypto.createHash("sha256").update(text).digest("hex");
const camera={kind:"hold" as const,amp:0};const FRAME_COUNT=240;const FPS=30;const DURATION_MS=8000;
const golden=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
const enc={framesDir:"/fixture",fps:30,durSec:2,sceneFile:"/fixture/out.mp4",strictAuthored:true};
const kitem={scene:{index:1},spec:golden,durationMs:2000,imageUrl:null};const kopt={outDir:"/fixture",motion:null,fps:30,strictAuthored:true};
const photo=sanitizeSlideSpec({layout:"photo",headline:"Find your everyday laptop",accent:"blue",useImage:true});
const layouts=[sanitizeSlideSpec({layout:"statement",headline:"Understand the components"}),sanitizeSlideSpec({layout:"steps",headline:"Follow the checks",steps:[{n:"01",label:"Inspect the casing"},{n:"02",label:"Check the visible ports"}]}),golden,photo,sanitizeSlideSpec({layout:"steps",useImage:true,headline:"Inspect the laptop",steps:[{n:"01",label:"Check the case"},{n:"02",label:"Inspect the ports"}]})];
function ffmpeg(args:string[]):{stdout:Buffer;stderr:string} {const result=spawnSync("ffmpeg",["-nostdin","-hide_banner",...args],{maxBuffer:32*1024*1024,timeout:120_000});assert.equal(result.status,0,result.stderr.toString());return{stdout:result.stdout,stderr:result.stderr.toString()};}
function frameHashes(file:string):string[]{return ffmpeg(["-loglevel","error","-i",file,"-map","0:v:0","-f","framemd5","-"]).stdout.toString().split(/\r?\n/).filter(s=>/^\s*0,/.test(s)).map(s=>s.split(",").at(-1)?.trim()??"");}
function pixelMetrics(baseline:string,optimized:string,frameCount:number){
  const stats=path.join(scratch,"psnr.log"),ssim=path.join(scratch,"ssim.log");
  ffmpeg(["-loglevel","info","-i",baseline,"-i",optimized,"-filter_complex",`[0:v][1:v]psnr=stats_file=${stats}`,"-an","-f","null","-"]);
  ffmpeg(["-loglevel","info","-i",baseline,"-i",optimized,"-filter_complex",`[0:v][1:v]ssim=stats_file=${ssim}`,"-an","-f","null","-"]);
  const p=Array.from(fs.readFileSync(stats,"utf8").matchAll(/psnr_avg:([\d.]+|inf)/g)).map(m=>m[1]==="inf"?Infinity:Number(m[1]));
  const s=Array.from(fs.readFileSync(ssim,"utf8").matchAll(/All:([\d.]+)/g)).map(m=>Number(m[1]));assert.equal(p.length,frameCount);assert.equal(s.length,frameCount);
  const minPsnr=Math.min(...p),minSsim=Math.min(...s);assert.ok(minPsnr>=40&&minSsim>=.995,`Independent capture parity ${minPsnr}/${minSsim}`);return{minPsnr:Number.isFinite(minPsnr)?minPsnr:"inf",minSsim};
}
let evidenceDir:string|null=null;
try {
  assert.equal(hash(slideHtml(golden)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");assert.equal(hash(slideHtml(golden,null,null,true)),"6e5b8a1868c9de0c7c99860e8447f3257ea68fe70fb490622f0557c30d606f13");
  assert.equal(hash(slideHtml(golden,null,null,false,"16:9")),"38e01fc907fb1d5f345c431b3acd1cfbd8b90b40fbf6b1bb09064b7adf09b600");assert.equal(hash(slideHtml(golden,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs(enc))),"25a358737ebbf2c052b364c897f7c64c65913904bb5694ec522c4373b56ca6bf");assert.equal(hash(JSON.stringify(slideKineticEncodeArgs({...enc,aspect:"16:9"}))),"6c8ad7cef7a80432dc905b82bb1baa44cc5a0d28bb342a4b9206d6358963a8da");
  assert.equal(kineticClipHash(kitem,kopt),"4c3854597398a4d97d49035da058e09200565543bd12ab672c05386514f318b1");assert.equal(kineticClipHash(kitem,{...kopt,aspect:"16:9"}),"c220f23f0cb4cd3e7fe9bbf0de559834232a82522bec8e6ac8600135fac6446e");
  assert.equal(authoredRasterSourceIsStatic(null,false,false),true);assert.equal(authoredRasterSourceIsStatic(null,true,false),false);assert.equal(authoredRasterSourceIsStatic(null,false,true),false);
  const pngSig=Buffer.from([137,80,78,71,13,10,26,10]);assert.equal(authoredRasterSourceIsStatic(`data:image/png;base64,${Buffer.concat([pngSig,Buffer.from("acTL")]).toString("base64")}`,true,false),false);
  assert.equal(authoredRasterSourceIsStatic(`data:image/webp;base64,${Buffer.from("RIFF0000WEBPANIM").toString("base64")}`,true,false),false);
  assert.equal(authoredRasterSourceIsStatic(`data:image/gif;base64,${Buffer.from("GIF89a").toString("base64")}`,true,false),false);
  const stateCounts=layouts.map(spec=>{const payloads=Array.from({length:FRAME_COUNT},(_,f)=>JSON.stringify(slideFrameAt(spec,f/FPS*1000,DURATION_MS,camera,true)));const changed=payloads.filter((value,i)=>i===0||value!==payloads[i-1]).length;assert.ok(changed>1&&changed<FRAME_COUNT/2);return{layout:spec.layout,useImage:spec.useImage,changed,reusable:FRAME_COUNT-changed};});
  if(process.argv.includes("--pure-only")){console.log(JSON.stringify({ok:true,pureOnly:true,legacyGoldenPins:8,stateCounts,animatedSourceRefusals:true}));}
  else{
    let sourcePath=process.env.SL01E0_IMAGE_PATH;const realSource=!!sourcePath,frameCount=realSource?FRAME_COUNT:90;let sourceName:string;let width:number,height:number;let bytes:Buffer;
    if(sourcePath){
      sourcePath=path.resolve(sourcePath);bytes=fs.readFileSync(sourcePath);assert.equal(hash(bytes),"0ea082e426c36efaab6906e31f5216c15bb7e3262eaef182c8e2877058632175","Exact previously approved CC0 photo only");width=3165;height=2334;sourceName="Wikimedia Commons: Laptop on a desk, Radek Grzybowski, CC0";
    }else{
      sourcePath=path.join(scratch,"synthetic-fixture.png");width=720;height=480;const rgb=Buffer.alloc(width*height*3);for(let y=0;y<height;y++)for(let x=0;x<width;x++){const o=(y*width+x)*3;rgb[o]=x<width/3?230:45;rgb[o+1]=x>=width/3&&x<width*2/3?180:50;rgb[o+2]=y<height/2?180:50;}bytes=await sharp(rgb,{raw:{width,height,channels:3}}).png().toBuffer();fs.writeFileSync(sourcePath,bytes);sourceName="Synthetic geometry test fixture only";
    }
    const verifiedSource={path:sourcePath,sha256:hash(bytes),width,height,fit:"contain" as const};
    assert.ok(authoredRasterSourceIsStatic(`data:image/${sourceName.startsWith("Wikimedia")?"jpeg":"png"};base64,${bytes.toString("base64")}`,true,false));
    const slides=[{sceneRef:"s1",spec:photo,frames:frameCount,image:verifiedSource},{sceneRef:"s2",spec:layouts[1],frames:60},{sceneRef:"s3",spec:layouts[0],frames:60}];
    const base={videoId:"fictional-sl01e0",slides,brand:null,outputDir:scratch,aspect:"16:9" as const,imageContract:"authored-slide-image-v3" as const,selectedSceneRef:"s1"};
    const run=async(disableExactReuse?:boolean)=>{
      const receipts:AuthoredRasterReceipt[]=[];let qcMs=-1,cancelChecks=0;const start=performance.now();
      const result=await renderAuthoredSlides({...base,checkCancelled:async()=>{cancelChecks++;},rasterDiagnostics:{...(disableExactReuse?{disableExactReuse:true}:{}),onReceipt:r=>receipts.push(r),onQc:ms=>qcMs=ms}});
      const totalMs=performance.now()-start;assert.equal(receipts.length,1);assert.ok(qcMs>0);assert.deepEqual([result.frames,result.width,result.height,result.fps,result.blackFrames,result.audioStreams],[frameCount,1920,1080,30,0,0]);
      return{result,receipt:receipts[0],qcMs,totalMs,cancelChecks};
    };
    // Optional manual evidence retention for the pinned prior CC0 image only.
    // Runs with no flag are ordinary disposable CI fixtures.
    if(process.env.SL01E0_EVIDENCE_DIR){
      assert.ok(realSource,"Retained benchmark evidence requires the verified real photo");
      evidenceDir=path.resolve(process.env.SL01E0_EVIDENCE_DIR);
      fs.mkdirSync(evidenceDir,{recursive:true});
      assert.equal(fs.readdirSync(evidenceDir).length,0,"Use a new empty evidence directory, not an earlier proof");
    }
    const baseline=await run(true);
    if(evidenceDir){
      fs.copyFileSync(baseline.result.outputPath,path.join(evidenceDir,"SL01E0-baseline-8s.mp4"),fs.constants.COPYFILE_EXCL);
      fs.writeFileSync(path.join(evidenceDir,"baseline-frames.json"),JSON.stringify(baseline.receipt,null,2)+"\n",{flag:"wx"});
    }
    const optimized=await run();
    if(evidenceDir){
      fs.copyFileSync(optimized.result.outputPath,path.join(evidenceDir,"SL01E0-optimized-8s.mp4"),fs.constants.COPYFILE_EXCL);
      fs.writeFileSync(path.join(evidenceDir,"optimized-frames.json"),JSON.stringify(optimized.receipt,null,2)+"\n",{flag:"wx"});
    }
    const b=baseline.receipt,o=optimized.receipt;
    assert.equal(b.screenshots,frameCount);assert.equal(b.reusedFrames,0);assert.equal(b.frameSha256.length,frameCount);assert.equal(o.frameSha256.length,frameCount);
    assert.deepEqual(o.stateSha256,b.stateSha256);assert.equal(o.screenshots+o.reusedFrames,frameCount);
    const sameStateIndices=b.stateSha256.flatMap((v,i)=>i>0&&v===b.stateSha256[i-1]?[i]:[]);assert.ok(sameStateIndices.length>frameCount/2);
    assert.equal(o.reusedFrames,sameStateIndices.length,"Only exact consecutive states reused");
    const baselineRepeatedExact=sameStateIndices.filter(i=>b.frameSha256[i]===b.frameSha256[i-1]).length;
    const optimizedRepeatedExact=sameStateIndices.filter(i=>o.frameSha256[i]===o.frameSha256[i-1]).length;
    assert.equal(baselineRepeatedExact,sameStateIndices.length,"Unchanged state baseline must have exactly identical captured JPEG bytes");
    assert.equal(optimizedRepeatedExact,sameStateIndices.length,"Every reused filename retains exact previous JPEG bytes");
    const rawExact=b.frameSha256.filter((v,i)=>v===o.frameSha256[i]).length;
    assert.equal(baseline.cancelChecks,optimized.cancelChecks);assert.ok(optimized.cancelChecks>=frameCount/12);
    const bFrames=frameHashes(baseline.result.outputPath),oFrames=frameHashes(optimized.result.outputPath);assert.equal(bFrames.length,frameCount);assert.equal(oFrames.length,frameCount);
    const decodedExact=bFrames.filter((h,i)=>h===oFrames[i]).length;const parity=decodedExact===frameCount?{minPsnr:"inf",minSsim:1}:pixelMetrics(baseline.result.outputPath,optimized.result.outputPath,frameCount);
    if(realSource)assert.ok(o.rasterMs<b.rasterMs,"Measured real-photo raster acceleration");
    const report={ok:true,sourceName,sourceSha256:verifiedSource.sha256,legacyGoldenPins:8,stateCounts,frames:frameCount,fps:30,width:1920,height:1080,audioStreams:0,blackFrames:0,baseline:{screenshots:b.screenshots,reused:b.reusedFrames,rasterMs:b.rasterMs,encodeMs:b.encodeMs,qcMs:baseline.qcMs,totalMs:baseline.totalMs,cancelChecks:baseline.cancelChecks,sha256:baseline.result.sha256},optimized:{screenshots:o.screenshots,reused:o.reusedFrames,rasterMs:o.rasterMs,encodeMs:o.encodeMs,qcMs:optimized.qcMs,totalMs:optimized.totalMs,cancelChecks:optimized.cancelChecks,sha256:optimized.result.sha256},baselineRepeatedExact,optimizedRepeatedExact,rawExactAcrossRuns:rawExact,decodedExactAcrossRuns:decodedExact,...parity,rasterSpeedup:b.rasterMs/o.rasterMs,totalSpeedup:baseline.totalMs/optimized.totalMs,sourceBase:process.env.SL01E0_BASE_SHA??null,sourceTree:process.env.SL01E0_TREE??null,nodeVersion:process.version};
    if(evidenceDir)fs.writeFileSync(path.join(evidenceDir,"SL01E0-benchmark.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
    console.log(JSON.stringify(report));
  }
}catch(err){if(evidenceDir)fs.writeFileSync(path.join(evidenceDir,"failure.json"),JSON.stringify({ok:false,failure:String(err)})+"\n");throw err;}finally{await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
