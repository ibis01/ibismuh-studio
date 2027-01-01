// Source selection, measured-clock binding and actual native selected
// preview. Synthetic image and samples only; no live voice/provider or
// production deck, and no user/tenant data.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {spawnSync} from "node:child_process";
import sharp from "sharp";
import {buildAudioReceipt} from "../src/lib/ibismuh/audio-receipt";
import {assertPhotoSignalPlan,compileApprovedPhotoSignal,photoSignalActive,validPhotoSignalSelection} from "../src/lib/ibismuh/authored-photo-signal";
import type {AuthoredSlideCaptionCue} from "../src/lib/ibismuh/authored-slides-contract";
const sha=(v:Buffer|string)=>createHash("sha256").update(v).digest("hex");
const bytes=await sharp({create:{width:720,height:480,channels:3,background:"#315682"}}).composite([{input:Buffer.from('<svg width="720" height="480"><rect x="195" y="160" width="290" height="120" rx="12" fill="#b2bdc9"/></svg>')}]).png().toBuffer();
const selection={assetSha256:sha(bytes),label:"metal opening",sentenceIndex:1,region:{x:250,y:310,width:450,height:310}};
const narration="Look closely at this part. The metal opening is visible.";
const row={sceneRef:"s3",startSample:768000,speechSamples:240000,paddedSamples:144000,endSample:1152000,sentenceSamples:[{sourceSamples:44100,sampleCount:96000},{sourceSamples:66150,sampleCount:144000}]};
const receipt=buildAudioReceipt({sourceHash:"a".repeat(64),narrationTextHash:"b".repeat(64),durationMs:64000,sampleRate:48000,channels:2,sentenceSpans:[{id:"sent-1",startMs:0,endMs:5000},{id:"sent-2",startMs:8000,endMs:13000},{id:"sent-3",startMs:16000,endMs:18000},{id:"sent-4",startMs:18000,endMs:21000}],silenceSpans:[{startMs:21000,endMs:24000}],normalization:{applied:false},provider:"fixture",model:"synthetic-clock"});
const input={selection,actualAssetSha256:selection.assetSha256,sceneRef:"s3",narration,durationMs:8000,sceneStartMs:16000,sentenceOffset:2,row,receipt};
const result=compileApprovedPhotoSignal(input);assert.ok(result.ok,JSON.stringify(result));const plan=result.plan;
assert.deepEqual([plan.startMs,plan.endMs],[2000,5000]);
assertPhotoSignalPlan(plan,selection.assetSha256,8000);
assert.equal(photoSignalActive(plan,1999),false);assert.equal(photoSignalActive(plan,2000),true);assert.equal(photoSignalActive(plan,4999),true);assert.equal(photoSignalActive(plan,5000),false);
assert.equal(Array.from({length:240},(_,i)=>photoSignalActive(plan,i*1000/30)).filter(Boolean).length,90);
for(const region of [{x:0,y:0,width:1000,height:1000},{x:900,y:200,width:200,height:200},{x:250,y:300,width:50,height:300},{x:250.1,y:300,width:400,height:300}])assert.equal(validPhotoSignalSelection({...selection,region}),false);
for(const invalid of [
 {...input,actualAssetSha256:"f".repeat(64)},
 {...input,selection:{...selection,label:"invented part"}},
 {...input,selection:{...selection,sentenceIndex:0}},
 {...input,narration:"The metal opening is here. The metal opening is visible."},
 {...input,row:{...row,sceneRef:"s4"}},
 {...input,row:{...row,sentenceSamples:[{sourceSamples:44100,sampleCount:95999},row.sentenceSamples[1]]}},
 {...input,sentenceOffset:1},
 {...input,receipt:{...receipt,sentenceSpans:receipt.sentenceSpans.map((s,i)=>i===3?{...s,endMs:20900}:s)}}
])assert.equal(compileApprovedPhotoSignal(invalid).ok,false);
assert.throws(()=>assertPhotoSignalPlan({...plan,startMs:4800},selection.assetSha256,8000));
assert.throws(()=>assertPhotoSignalPlan({...plan,assetSha256:"f".repeat(64)},selection.assetSha256,8000));
assert.throws(()=>assertPhotoSignalPlan({...plan,extra:true} as typeof plan,selection.assetSha256,8000));
console.log("Photo signal exact bitmap/source label and synthetic measured clock: PASS");
if(!process.argv.includes("--pure-only")){
 const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"photo-signal-fixture-"));
 process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
 const Sqlite=createRequire(import.meta.url)("better-sqlite3"),sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
 const {slideHtml,sanitizeSlideSpec}=await import("../src/lib/ibismuh/slides");
 const {kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
 const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
 const {db}=await import("../src/lib/db");
 try {
  const file=path.join(scratch,"fixture.png");fs.writeFileSync(file,bytes,{flag:"wx"});
  const picture={path:file,sha256:selection.assetSha256,width:720,height:480,fit:"contain" as const},spec=sanitizeSlideSpec({layout:"photo",useImage:true,headline:"Look inside the metal opening"});
  const dataUri=`data:image/png;base64,${bytes.toString("base64")}`;
  const html=slideHtml(spec,dataUri,null,true,"16:9",picture,true,undefined,"landscape-detail-v1");assert.ok(!html.includes("data-photo-signal"));
  const rows=Array.from({length:8},(_,i)=>({sceneRef:`s${i+1}`,frames:240,spec:i===2?spec:sanitizeSlideSpec({layout:"statement",headline:"Fictional slide "+(i+1)}),...(i===2?{image:picture}:{})}));
  const cues:AuthoredSlideCaptionCue[]=rows.flatMap((r,i)=>i===2?[{sceneRef:r.sceneRef,text:"Look closely at this part.",startMs:16000,endMs:18000,contract:"authored-slide-captions-v5" as const,timingSource:"sentence-timestamps/proportional-words" as const},{sceneRef:r.sceneRef,text:"The metal opening is visible.",startMs:18000,endMs:21000,contract:"authored-slide-captions-v5" as const,timingSource:"sentence-timestamps/proportional-words" as const}]:[{sceneRef:r.sceneRef,text:"Fictional measured sentence.",startMs:i*8000,endMs:i*8000+5000,contract:"authored-slide-captions-v5" as const,timingSource:"sentence-timestamps/proportional-words" as const}]);
  const base={videoId:"fictional-photo-signal",slides:rows,brand:null,outputDir:scratch,aspect:"16:9" as const,narrationContract:"authored-slide-narration-v4" as const,captionContract:"authored-slide-captions-v5" as const,imageContract:"authored-slide-image-v3" as const,captions:cues,selectedSceneRef:"s3",photoEditorialScenes:{s3:"landscape-detail-v1" as const}};
  const item={scene:{index:3},spec,durationMs:8000,imageUrl:file,authoredImage:picture,photoEditorial:"landscape-detail-v1" as const},opt={outDir:scratch,motion:null,fps:30,strictAuthored:true,aspect:"16:9" as const,authoredCaptions:true,force:true};
  const legacy=kineticClipHash(item,opt);assert.notEqual(kineticClipHash({...item,photoSignal:plan},opt),legacy);assert.notEqual(kineticClipHash({...item,photoSignal:{...plan,region:{...plan.region,x:260}}},opt),kineticClipHash({...item,photoSignal:plan},opt));
  assert.throws(()=>kineticClipHash({...item,photoSignal:plan},{...opt,force:false}),/private source photo signal/);
  await assert.rejects(renderAuthoredSlides({...base,photoSignalProof:{sceneRef:"s3",plan:{...plan,assetSha256:"f".repeat(64)}}}),/source-bound photo/);
  await assert.rejects(renderAuthoredSlides({...base,selectedSceneRef:"s4",photoSignalProof:{sceneRef:"s3",plan}}),/selected captioned editorial/);
  if(process.argv.includes("--admission-only"))console.log("Photo signal private renderer admission, cache identity and refusal: PASS (no native browser)");
  else {
  const render=await renderAuthoredSlides({...base,photoSignalProof:{sceneRef:"s3",plan}});
  assert.deepEqual([render.width,render.height,render.frames,render.audioStreams,render.blackFrames],[1920,1080,240,0,0]);
  const qc=render.photoSignalQc;assert.ok(qc);assert.deepEqual([qc.sceneRef,qc.checkedFrames,qc.activeFrames],["s3",240,90]);assert.equal(render.captionQc?.cues,2);assert.ok((render.captionQc?.minGlyphRecall??0)>=.98);assert.equal(render.photoEditorialQc?.[0]?.checkedFrames,240);
  // Decoded-pixel check: a prominent yellow outline must exist only during
  // the selected measured sentence. Crop excludes the bottom caption band.
  const counts=[];
  for(const frame of [30,75,120,180,239]){
    const buf=spawnSync("ffmpeg",["-nostdin","-v","error","-i",render.outputPath,"-vf",`select=eq(n\\,${frame}),crop=1920:792:0:0,format=rgb24`,"-frames:v","1","-f","rawvideo","-"],{maxBuffer:8*1024*1024,timeout:60000});
    assert.equal(buf.status,0,buf.stderr.toString());assert.equal(buf.stdout.length,1920*792*3);
    let yellow=0;for(let i=0;i<buf.stdout.length;i+=3)if(buf.stdout[i]>200&&buf.stdout[i+1]>165&&buf.stdout[i+1]<250&&buf.stdout[i+2]<130)yellow++;
    assert.ok(photoSignalActive(plan,frame*1000/30)?yellow>2000:yellow<100,`Unexpected cue pixels at frame ${frame}: ${yellow}`);counts.push({frame,yellow});
  }
  console.log(JSON.stringify({ok:true,nativeSelectedPreview:true,syntheticRaster:true,syntheticTiming:true,actualSpeech:false,photoSignalQc:qc,captionQc:render.captionQc,decodedMarkerPixels:counts}));
  }
 } finally {await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
}
