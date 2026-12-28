// Explicit native authored landscape proof. No external provider, audio, or
// production publication. The pre-change portrait hashes pin 11376edd.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01b-renderer-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const require=createRequire(import.meta.url);
const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture (id INTEGER PRIMARY KEY)");sqlite.close();
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,APPLY_SLIDE_FRAME_FN,slideKineticEncodeArgs,kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
const {renderAuthoredSlides,verifyAuthoredSlideArtifact}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {chromium}=await import("playwright");
const {db}=await import("../src/lib/db");
const rows=[
  {sceneRef:"s1",frames:60,spec:sanitizeSlideSpec({layout:"statement",headline:"How a bridge distributes load",badge:"ENGINEERING",accent:"blue",footer:"Fictional educational example"})},
  {sceneRef:"s2",frames:61,spec:sanitizeSlideSpec({layout:"steps",headline:"Follow the load to the foundation",accent:"blue",steps:[{n:"01",label:"The deck carries the first load"},{n:"02",label:"Supports distribute the load"},{n:"03",label:"The piers transfer pressure"},{n:"04",label:"The foundation meets the soil"}]})},
  {sceneRef:"s3",frames:62,spec:sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",accent:"blue",number:"6",subLabel:"Maximum entered value",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"})},
];
const longRows=[
  {sceneRef:"long-steps",frames:60,spec:sanitizeSlideSpec({layout:"steps",headline:"Understand how the load travels through the whole structure and into its base",steps:[{n:"01",label:"Inspect the foundations carefully"},{n:"02",label:"Check all supporting connections"},{n:"03",label:"Observe the beam and deck loads"},{n:"04",label:"Record any measurable movement"}]})},
  {sceneRef:"long-bars",frames:60,spec:sanitizeSlideSpec({layout:"bars",headline:"Compare the actual measured totals for the different structure components",number:"12345678901234",subLabel:"Maximum entered value",bars:[{label:"First structural component",valueText:"12345678901234",weight:1},{label:"Second structural component",valueText:"6172839450617",weight:.5},{label:"Third structural component",valueText:"12345678901234",weight:1},{label:"Fourth structural component",valueText:"6172839450617",weight:.5}],source:"Illustrative educational values for this independently authored training example"})},
];
const base={videoId:"fictional-sl01b",slides:rows,brand:null,outputDir:scratch,aspect:"16:9" as const};
const hash=(text:string)=>createHash("sha256").update(text).digest("hex");
const wallpaper=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
const encodeBase={framesDir:"/fixture",fps:30,durSec:2,sceneFile:"/fixture/out.mp4"};
const item={scene:{index:1},spec:wallpaper,durationMs:2000,imageUrl:null};const opts={outDir:"/fixture",motion:null,fps:30,strictAuthored:true};
function run(args:string[]):{stdout:Buffer;stderr:string} {
 const result=spawnSync("ffmpeg",["-nostdin","-hide_banner",...args],{maxBuffer:32*1024*1024,timeout:120_000});assert.equal(result.status,0,result.stderr.toString());return{stdout:result.stdout,stderr:result.stderr.toString()};
}
function hashes(file:string):string[] {return run(["-loglevel","error","-i",file,"-map","0:v:0","-f","framemd5","-"]).stdout.toString().split(/\r?\n/).filter(s=>/^\s*0,/.test(s)).map(s=>s.split(",").at(-1)?.trim()??"");}
function gray(file:string,frame:number,width=192,height=108):Buffer {return run(["-loglevel","error","-i",file,"-vf",`select=eq(n\\,${frame}),scale=${width}:${height},format=gray`,"-frames:v","1","-f","rawvideo","-"]).stdout;}
function difference(a:Buffer,b:Buffer):number {assert.equal(a.length,b.length);let sum=0;for(let i=0;i<a.length;i++)sum+=Math.abs(a[i]-b[i]);return sum/a.length;}
try {
  assert.equal(hash(slideHtml(wallpaper)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");
  assert.equal(hash(slideHtml(wallpaper,null,null,true)),"6e5b8a1868c9de0c7c99860e8447f3257ea68fe70fb490622f0557c30d606f13");
  assert.equal(slideHtml(wallpaper,null,null,true,"9:16"),slideHtml(wallpaper,null,null,true));
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs(encodeBase))),"4af1597e128a6ae92dc1218389d4f204b6c2216b042ac979160ceab04334288c");
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs({...encodeBase,strictAuthored:true}))),"25a358737ebbf2c052b364c897f7c64c65913904bb5694ec522c4373b56ca6bf");
  assert.deepEqual(slideKineticEncodeArgs({...encodeBase,strictAuthored:true,aspect:"9:16"}),slideKineticEncodeArgs({...encodeBase,strictAuthored:true}));
  assert.equal(kineticClipHash(item,opts),"4c3854597398a4d97d49035da058e09200565543bd12ab672c05386514f318b1");
  assert.equal(kineticClipHash(item,{...opts,aspect:"9:16"}),kineticClipHash(item,opts));
  assert.notEqual(kineticClipHash(item,{...opts,aspect:"16:9"}),kineticClipHash(item,opts));
  assert.ok(slideKineticEncodeArgs({...encodeBase,strictAuthored:true,aspect:"16:9"}).some(s=>s.includes("scale=1920:1080")));
  assert.throws(()=>slideKineticEncodeArgs({...encodeBase,aspect:"16:9"}),/requires authored/);
  await assert.rejects(renderAuthoredSlides({...base,aspect:"1:1" as never}),/Unsupported authored slide aspect/);
  const camera={kind:"hold" as const,amp:0};
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  let tracks:{x:number;y:number;width:number;ratio:number}[]=[];const layouts:unknown[]=[];
  try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1.5});
    await page.route("**/*",route=>route.abort());
    for(const row of [...rows,...longRows]){
      await page.setContent(slideHtml(row.spec,null,null,true,"16:9"));await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(slideFrameAt(row.spec,2000,row.frames*1000/30,camera,true))})`);
      const layout=await page.evaluate(()=>{
        const boxes=Object.fromEntries([["headline",".headline"],["intro",".landscape-intro"],["content",".steps-card,.bars"],["source",".source"],["number",".num"]].map(([key,s])=>{const el=document.querySelector(s);if(!el)return[key,null];const r=el.getBoundingClientRect();return[key,{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}];})) as Record<"headline"|"intro"|"content"|"source"|"number",{x:number;y:number;w:number;h:number;right:number;bottom:number}|null>;
        return {viewport:[document.body.offsetWidth,document.body.offsetHeight],...boxes,nested:Array.from(document.querySelectorAll(".headline [data-w],.step-row .label,.step-row .n,.bar-label,.bar-value,[data-k=counter-value]")).map(el=>{const r=el.getBoundingClientRect();return{left:r.left,top:r.top,right:r.right,bottom:r.bottom};})};
      });
      assert.deepEqual(layout.viewport,[1920,1080]);assert.ok(layout.headline);
      assert.ok(layout.nested.every(r=>r.left>=0&&r.top>=0&&r.right<=1920&&r.bottom<=1080));
      if(row.spec.layout==="statement")assert.ok(Math.abs(layout.headline.x+layout.headline.w/2-960)<2);
      else {assert.ok(layout.intro&&layout.content);assert.ok(layout.intro.right<layout.content.x);}
      if(row.spec.layout==="bars"){
        assert.ok(layout.source&&layout.content&&layout.number);assert.ok(layout.source.y>layout.content.bottom);assert.ok(layout.number.right<layout.content.x);
        const barTracks=await page.locator(".bar-fill").evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect(),t=el.parentElement?.getBoundingClientRect();if(!t)throw new Error("Missing bar track");return{x:t.x,y:t.y+t.height/2,width:t.width,ratio:r.width/t.width};}));
        if(row.sceneRef==="s3"){tracks=barTracks;assert.ok(tracks.every((t,i)=>Math.abs(t.ratio-[.5,1][i])<.0001));}
        else assert.ok(barTracks.every((t,i)=>Math.abs(t.ratio-[1,.5,1,.5][i])<.0001));
      }
      layouts.push({scene:row.sceneRef,headline:layout.headline,intro:layout.intro,content:layout.content,source:layout.source});
    }
  } finally {await browser.close();}
  if(process.argv.includes("--dom-only")){console.log(JSON.stringify({ok:true,portraitGolden:true,layouts,domBars:tracks.map(t=>t.ratio)}));}
  else {
    const preview=await renderAuthoredSlides({...base,selectedSceneRef:"s2"});const movie=await renderAuthoredSlides(base);
    assert.deepEqual([movie.width,movie.height,movie.fps,movie.frames,movie.audioStreams,movie.blackFrames],[1920,1080,30,183,0,0]);
    assert.deepEqual(preview.sceneRefs,["s2"]);assert.equal(preview.frames,61);await assert.rejects(verifyAuthoredSlideArtifact(movie.outputPath,183),/invalid media shape/);
    const pHash=hashes(preview.outputPath),mHash=hashes(movie.outputPath);assert.equal(pHash.length,61);assert.equal(mHash.length,183);
    const exact=pHash.filter((h,i)=>h===mHash[60+i]).length;
    // The old portrait strict equality fixture remains unmodified. New
    // independently encoded landscape clips must match exact frames or meet
    // the existing codec tolerance law with per-frame luma/RGB PSNR.
    let minPsnr=Infinity,minSsim=1;
    if(exact!==61){const stats=path.join(scratch,"psnr.log");run(["-loglevel","info","-i",movie.outputPath,"-i",preview.outputPath,"-filter_complex",`[0:v]trim=start_frame=60:end_frame=121,setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]psnr=stats_file=${stats}`,"-an","-f","null","-"]);const values=Array.from(fs.readFileSync(stats,"utf8").matchAll(/psnr_avg:([\d.]+|inf)/g)).map(m=>m[1]==="inf"?Infinity:Number(m[1]));assert.equal(values.length,61);minPsnr=Math.min(...values);assert.ok(minPsnr>=40,`Landscape preview final frame PSNR ${minPsnr}`);const ssim=path.join(scratch,"ssim.log");run(["-loglevel","info","-i",movie.outputPath,"-i",preview.outputPath,"-filter_complex",`[0:v]trim=start_frame=60:end_frame=121,setpts=PTS-STARTPTS[a];[1:v]setpts=PTS-STARTPTS[b];[a][b]ssim=stats_file=${ssim}`,"-an","-f","null","-"]);const similarities=Array.from(fs.readFileSync(ssim,"utf8").matchAll(/All:([\d.]+)/g)).map(m=>Number(m[1]));assert.equal(similarities.length,61);minSsim=Math.min(...similarities);assert.ok(minSsim>=.995,`Landscape preview final frame SSIM ${minSsim}`);}
    const actual=gray(movie.outputPath,182,1920,1080);assert.equal(actual.length,1920*1080);
    const decodedBars=tracks.map(t=>{const x0=Math.ceil(t.x),x1=Math.floor(t.x+t.width),y=Math.round(t.y);let n=0;for(let x=x0;x<x1;x++)if(actual[y*1920+x]<90)n++;return n/(x1-x0);});assert.ok(Math.abs(decodedBars[0]-.5)<.025&&Math.abs(decodedBars[1]-1)<.025);
    const kinetic=[[0,59],[60,120],[121,182]].map(([a,b])=>difference(gray(movie.outputPath,a),gray(movie.outputPath,b)));assert.ok(kinetic.every(d=>d>2));
    console.log(JSON.stringify({ok:true,portraitGolden:true,layouts,frames:movie.frames,previewFrames:preview.frames,exactPreviewFrames:exact,minPreviewPsnr:Number.isFinite(minPsnr)?minPsnr:"inf",minPreviewSsim:minSsim,decodedBars,kinetic,sha256:movie.sha256,width:movie.width,height:movie.height,fps:30,audioStreams:0,blackFrames:0}));
  }
} finally {await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
