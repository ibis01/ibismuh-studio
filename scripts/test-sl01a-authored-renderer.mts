// Actual Chromium+FFmpeg renderer proof only; deliberately no Studio job API,
// provider, narration, music, or production publication. Run on a local host
// with installed Playwright Chromium and FFmpeg.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01a-renderer-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"isolated.db")}`;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const require=createRequire(import.meta.url);
const Sqlite=require("better-sqlite3");
const fixtureDb=new Sqlite(path.join(scratch,"isolated.db"));
fixtureDb.exec("CREATE TABLE renderer_fixture (id INTEGER PRIMARY KEY)");
fixtureDb.close();

const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,APPLY_SLIDE_FRAME_FN,authoredBarWeights}=await import("../src/lib/ibismuh/slides-kinetic");
const {chromium}=await import("playwright");
const {db}=await import("../src/lib/db");
const rows=[
  {sceneRef:"s1",frames:60,spec:sanitizeSlideSpec({layout:"statement",headline:"Check a laptop battery",badge:"WORKSHOP",accent:"blue",accentWord:"battery",footer:"Fictional training example"})},
  {sceneRef:"s2",frames:61,spec:sanitizeSlideSpec({layout:"steps",headline:"Three simple checks",accent:"green",steps:[{n:"01",label:"Read battery health"},{n:"02",label:"Inspect charging port"},{n:"03",label:"Check power adapter"}]})},
  {sceneRef:"s3",frames:62,spec:sanitizeSlideSpec({layout:"bars",headline:"Example bridge comparison",accent:"blue",number:"6",bars:[{label:"Supports",valueText:"3",weight:0.5},{label:"Members",valueText:"6",weight:1,highlight:false}],source:"Illustrative values only"})},
];
const base={videoId:"fictional-sl01a",slides:rows,brand:null,outputDir:scratch};
function ffmpeg(args:string[]):Buffer {
  const result=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error",...args],{maxBuffer:32*1024*1024,timeout:120_000});
  assert.equal(result.status,0,result.stderr?.toString());
  return result.stdout;
}
function hashes(file:string):string[] {
  return ffmpeg(["-i",file,"-map","0:v:0","-f","framemd5","-"]).toString().split(/\r?\n/).filter(s=>/^\s*0,/.test(s)).map(s=>s.split(",").at(-1)?.trim()??"");
}
function gray(file:string,frame:number):Buffer {
  return ffmpeg(["-i",file,"-vf",`select=eq(n\\,${frame}),scale=108:192,format=gray`,"-frames:v","1","-f","rawvideo","-"]);
}
function difference(a:Buffer,b:Buffer):number {
  assert.equal(a.length,108*192);assert.equal(b.length,a.length);
  let total=0;for(let i=0;i<a.length;i++)total+=Math.abs(a[i]-b[i]);return total/a.length;
}
async function actualBarGeometry() {
  const spec=rows[2].spec, camera={kind:"hold",amp:0} as const;
  assert.deepEqual(authoredBarWeights(spec),[0.5,1]);
  assert.deepEqual(slideFrameAt(spec,2000,2000,camera).barProgress,[1,1],"legacy semantics unchanged");
  assert.deepEqual(slideFrameAt(spec,0,2000,camera,true).barProgress,[0,0]);
  assert.deepEqual(slideFrameAt(spec,2000,2000,camera,true).barProgress,[0.5,1]);
  const equal=sanitizeSlideSpec({...spec,number:"6",bars:[{label:"A",valueText:"6",weight:1},{label:"B",valueText:"6",weight:1}]});
  assert.deepEqual(authoredBarWeights(equal),[1,1]);
  for(const bad of ["0","-1","NaN","1e9","Infinity"]){assert.throws(()=>authoredBarWeights({...spec,bars:[{...spec.bars[0],valueText:bad},spec.bars[1]]}),/Invalid authored bar value/);}
  for(const bad of [0,NaN,Infinity,1,1.5])assert.throws(()=>authoredBarWeights({...spec,bars:[{...spec.bars[0],weight:bad},spec.bars[1]]}),/Invalid authored bar width/);
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    const page=await browser.newPage({viewport:{width:1080,height:1920},deviceScaleFactor:1.5});
    await page.setContent(slideHtml(spec,null,null,true));await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
    let tracks:{x:number;y:number;width:number;ratio:number}[]=[];
    for(const t of [0,500,1000,2000]) {
      const state=slideFrameAt(spec,t,rows[2].frames*1000/30,camera,true);
      await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(state)})`);
      tracks=await page.locator(".bar-fill").evaluateAll(els=>els.map(el=>{const box=el.getBoundingClientRect(),track=el.parentElement?.getBoundingClientRect();if(!track)throw new Error("Missing track");return{x:track.x,y:track.y+track.height/2,width:track.width,ratio:box.width/track.width};}));
      for(const [i,track] of tracks.entries()) {assert.ok(track.ratio>=0&&track.ratio<=[.5,1][i]+.001);assert.ok(Math.abs(track.ratio-state.barProgress[i])<.001);}
    }
    assert.deepEqual(tracks.map(t=>t.ratio),[.5,1]);
    return tracks;
  } finally { await browser.close(); }
}
function decodedBarRatios(file:string,frame:number,tracks:{x:number;y:number;width:number}[]) {
  const bytes=ffmpeg(["-i",file,"-vf",`select=eq(n\\,${frame}),format=gray`,"-frames:v","1","-f","rawvideo","-"]);
  assert.equal(bytes.length,1080*1920);
  const ratios=tracks.map(track=>{let dark=0;const from=Math.ceil(track.x),to=Math.floor(track.x+track.width),y=Math.round(track.y);for(let x=from;x<to;x++)if(bytes[y*1080+x]<90)dark++;return dark/(to-from);});
  assert.ok(Math.abs(ratios[0]-.5)<.025&&Math.abs(ratios[1]-1)<.025,`decoded comparison width mismatch ${ratios}`);
  return ratios;
}
try {
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"missing"}),/absent/);
  await assert.rejects(renderAuthoredSlides({...base,slides:[...rows.map(row=>({...row,frames:240})),{...rows[0],sceneRef:"s4",frames:240}]}),/exceeds 30 seconds/);
  await assert.rejects(renderAuthoredSlides({...base,slides:rows.map((row,i)=>i===2?{...row,spec:{...row.spec,number:null}}:row)}),/focal content/);
  await assert.rejects(renderAuthoredSlides({...base,brand:{accentHex:null,logoUrl:"https://example.invalid/logo.png"}}),/brand snapshot/);
  await assert.rejects(renderAuthoredSlides({...base,checkCancelled:async()=>{throw new Error("cancelled fixture")}}),/cancelled fixture/);
  const invalidRows=rows.map((row,i)=>i===2?{...row,spec:{...row.spec,bars:[{...row.spec.bars[0],valueText:"0"},row.spec.bars[1]]}}:row);
  await assert.rejects(renderAuthoredSlides({...base,slides:invalidRows}),/Invalid authored bar value/);
  const tracks=await actualBarGeometry();
  if(process.argv.includes("--bars-only")){
    const movie=await renderAuthoredSlides({...base,selectedSceneRef:"s3"});
    const ratios=decodedBarRatios(movie.outputPath,61,tracks);
    console.log(JSON.stringify({ok:true,previewFrames:movie.frames,decodedBarRatios:ratios,domBarRatios:tracks.map(t=>t.ratio),sha256:movie.sha256,audioStreams:0,blackFrames:0}));
  } else {
  const preview=await renderAuthoredSlides({...base,selectedSceneRef:"s2"});
  const movie=await renderAuthoredSlides(base);
  assert.deepEqual(preview.sceneRefs,["s2"]);assert.equal(preview.frames,61);
  assert.deepEqual(movie.sceneRefs,["s1","s2","s3"]);assert.equal(movie.frames,183);
  assert.equal(movie.audioStreams,0);assert.equal(movie.blackFrames,0);
  const pHash=hashes(preview.outputPath);const mHash=hashes(movie.outputPath);
  assert.equal(pHash.length,61);assert.equal(mHash.length,183);
  assert.deepEqual(mHash.slice(60,121),pHash,"preview must render exact selected scene and frame clock");
  const changes=[difference(gray(movie.outputPath,0),gray(movie.outputPath,59)),difference(gray(movie.outputPath,60),gray(movie.outputPath,120)),difference(gray(movie.outputPath,121),gray(movie.outputPath,182))];
  assert.ok(changes.every(v=>v>2),`real kinetic changes: ${changes.join(",")}`);
  const cuts=[difference(gray(movie.outputPath,59),gray(movie.outputPath,120)),difference(gray(movie.outputPath,120),gray(movie.outputPath,182))];
  assert.ok(cuts.every(v=>v>2),`distinct authored content at all cuts: ${cuts.join(",")}`);
  const ratios=decodedBarRatios(movie.outputPath,182,tracks);
  console.log(JSON.stringify({ok:true,decodedBarRatios:ratios,previewFrames:preview.frames,programFrames:movie.frames,width:movie.width,height:movie.height,fps:movie.fps,sha256:movie.sha256,previewExactDecodedFrames:pHash.length,kineticMeanDelta:changes,sceneMeanDelta:cuts,audioStreams:0,blackFrames:0}));
  }
} finally {
  await db.$disconnect();
  fs.rmSync(scratch,{recursive:true,force:true});
}
