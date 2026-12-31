// V5 authored captions: pure clock/admission and actual native selected
// preview renderer proof. No generated voice/music or full production render.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import sharp from "sharp";
import type {DiagramGeometryFrame,PhotoEditorialGeometryFrame} from "../src/lib/ibismuh/slides-kinetic";
import type { AuthoredSlideCaptionCue } from "../src/lib/ibismuh/authored-slides-contract";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01e2-renderer-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {slideHtml,sanitizeSlideSpec,assertPhotoEditorialProof}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,APPLY_SLIDE_FRAME_FN,slideKineticEncodeArgs,kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
const {storyCaptionLayout}=await import("../src/lib/ibismuh/story-caption-style");
const {classicCaptionRunCues}=await import("../src/lib/ibismuh/classic-measured-captions");
const {validateAuthoredSlideCaptions}=await import("../src/lib/ibismuh/authored-slide-captions");
const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {db}=await import("../src/lib/db");const {chromium}=await import("playwright");
const hash=(x:string|Buffer)=>crypto.createHash("sha256").update(x).digest("hex");
const mark="authored-slide-captions-v5" as const,timing="sentence-timestamps/proportional-words" as const;
const title=sanitizeSlideSpec({layout:"statement",headline:"How a bridge distributes a load"});
const bars=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
const steps=sanitizeSlideSpec({layout:"steps",headline:"Follow the load into the foundation",steps:[{n:"01",label:"Inspect the foundation carefully"},{n:"02",label:"Check the supporting connection"},{n:"03",label:"Observe the deck and beam load"},{n:"04",label:"Record any measurable movement"}]});
const photo=sanitizeSlideSpec({layout:"photo",useImage:true,headline:"A verified bridge image",source:"Fictional geometry fixture only"});
const photoSteps=sanitizeSlideSpec({...steps,useImage:true});
const longBars=sanitizeSlideSpec({layout:"bars",headline:"Compare the actual measured totals for the different structure components",number:"12345678901234",subLabel:"Maximum entered value",bars:[{label:"First structural component",valueText:"12345678901234",weight:1},{label:"Second structural component",valueText:"6172839450617",weight:.5},{label:"Third structural component",valueText:"12345678901234",weight:1},{label:"Fourth structural component",valueText:"6172839450617",weight:.5}],source:"Illustrative educational values for this independently authored training example"});
const rows=Array.from({length:8},(_,i)=>({sceneRef:`s${i+1}`,spec:i===0?title:i===1?bars:steps,frames:i<4?240:210})); // exact 60s
const cues:AuthoredSlideCaptionCue[]=[];let prefix=0;
for(const r of rows){const start=prefix;const slot=r.frames*1000/30;cues.push({sceneRef:r.sceneRef,text:"This measured sentence\nuses the local cue clock.",startMs:start+500,endMs:start+2500,contract:mark,timingSource:timing},{sceneRef:r.sceneRef,text:"The source stays above it.",startMs:start+3000,endMs:start+slot-700,contract:mark,timingSource:timing});prefix+=slot;}
const base={videoId:"fictional-sl01e2",slides:rows,brand:null,outputDir:scratch,aspect:"16:9" as const,narrationContract:"authored-slide-narration-v4" as const,captionContract:mark,captions:cues,selectedSceneRef:"s2"};
try{
  const editorialSpec=sanitizeSlideSpec({layout:"photo",useImage:true,headline:"Fictional editorial detail"});
  const portrait={width:480,height:640,fit:"contain" as const},landscape={width:720,height:480,fit:"contain" as const};
  assertPhotoEditorialProof("portrait-detail-v1",editorialSpec,"16:9",portrait,true);
  assertPhotoEditorialProof("landscape-detail-v1",editorialSpec,"16:9",landscape,true);
  assert.throws(()=>assertPhotoEditorialProof("portrait-detail-v1",editorialSpec,"16:9",landscape,true),/aspect/);
  assert.throws(()=>assertPhotoEditorialProof("landscape-detail-v1",editorialSpec,"16:9",{...landscape,fit:"cover"},true),/contain/);
  assert.throws(()=>assertPhotoEditorialProof("portrait-detail-v1",editorialSpec,"9:16",portrait,true),/landscape/);
  assert.throws(()=>assertPhotoEditorialProof("portrait-detail-v1",{...editorialSpec,source:"extra on-frame source"},"16:9",portrait,true),/concise/);
  const enc={framesDir:"/fixture",fps:30,durSec:2,sceneFile:"/fixture/out.mp4",strictAuthored:true};const item={scene:{index:1},spec:bars,durationMs:2000,imageUrl:null},opt={outDir:"/fixture",motion:null,fps:30,strictAuthored:true};
  assert.equal(hash(slideHtml(bars)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");assert.equal(hash(slideHtml(bars,null,null,true)),"6e5b8a1868c9de0c7c99860e8447f3257ea68fe70fb490622f0557c30d606f13");
  assert.equal(hash(slideHtml(bars,null,null,false,"16:9")),"38e01fc907fb1d5f345c431b3acd1cfbd8b90b40fbf6b1bb09064b7adf09b600");assert.equal(hash(slideHtml(bars,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs(enc))),"25a358737ebbf2c052b364c897f7c64c65913904bb5694ec522c4373b56ca6bf");assert.equal(hash(JSON.stringify(slideKineticEncodeArgs({...enc,aspect:"16:9"}))),"6c8ad7cef7a80432dc905b82bb1baa44cc5a0d28bb342a4b9206d6358963a8da");
  assert.equal(kineticClipHash(item,opt),"4c3854597398a4d97d49035da058e09200565543bd12ab672c05386514f318b1");assert.equal(kineticClipHash(item,{...opt,aspect:"16:9"}),"c220f23f0cb4cd3e7fe9bbf0de559834232a82522bec8e6ac8600135fac6446e");assert.notEqual(kineticClipHash(item,{...opt,authoredCaptions:true}),kineticClipHash(item,opt));
  validateAuthoredSlideCaptions(cues,rows);
  assert.throws(()=>validateAuthoredSlideCaptions(cues.filter(c=>c.sceneRef!=="s2"),rows),/Every narrated/);
  assert.throws(()=>validateAuthoredSlideCaptions([{...cues[0],endMs:8001},...cues.slice(1)],rows),/caption window/);
  assert.throws(()=>validateAuthoredSlideCaptions([{...cues[0],endMs:cues[0].startMs+1},...cues.slice(1)],rows),/visible nonoverlapping/);
  assert.throws(()=>validateAuthoredSlideCaptions([{...cues[0],text:"one\n\nthree"},...cues.slice(1)],rows),/text/);
  const local=classicCaptionRunCues(cues,240,240,30,1800);assert.deepEqual(local.map(c=>[c.startMs,c.endMs]),[[500,2500],[3000,7300]]);
  await assert.rejects(renderAuthoredSlides({...base,captions:undefined}),/caption contract/);
  await assert.rejects(renderAuthoredSlides({...base,captionContract:undefined}),/caption contract/);
  await assert.rejects(renderAuthoredSlides({...base,narrationContract:undefined,slides:rows.slice(0,3).map(r=>({...r,frames:60}))}),/caption contract/);
  await assert.rejects(renderAuthoredSlides({...base,checkCancelled:async()=>{throw new Error("fixture stop");}}),/fixture stop/);
  if(process.argv.includes("--pure-only")){console.log(JSON.stringify({ok:true,pureOnly:true,legacyPins:8,globalCues:cues.length,selectedLocalWindows:local.map(c=>[c.startMs,c.endMs])}));}
  else {
    const png=await sharp({create:{width:720,height:480,channels:3,background:{r:35,g:100,b:170}}}).png().toBuffer();const uri=`data:image/png;base64,${png.toString("base64")}`;
    const camera={kind:"hold" as const,amp:0};const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});const geometry:unknown[]=[];
    try{
      for(const aspect of ["9:16","16:9"] as const){const width=aspect==="9:16"?1080:1920,height=aspect==="9:16"?1920:1080,panel=storyCaptionLayout(width,height);const page=await browser.newPage({viewport:{width,height}});await page.route("**/*",route=>route.abort());
        for(const spec of [title,bars,steps,longBars,photo,photoSteps]){
          await page.setContent(slideHtml(spec,spec.useImage?uri:null,null,true,aspect,spec.useImage?{width:720,height:480,fit:"contain"}:undefined,true));await page.evaluate(async()=>{await document.fonts.ready;await document.querySelector<HTMLImageElement>(".photo-card img")?.decode();});
          let maxBottom=0;
          for(const t of [0,250,500,1000,1800,7000]){
            await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(slideFrameAt(spec,t,8000,camera,true))})`);
            const bounds=await page.evaluate(()=>Array.from(document.querySelectorAll<HTMLElement>(".headline,.badge,[data-k=focal],[data-k=row],.source,.footer,.image-intro,.image-steps-text,.photo-card,.photo-card img,.landscape-intro,.step-row .label,.step-row .n,.bar-label,.bar-value,[data-w],[data-k=counter-value]")).map(el=>{const b=el.getBoundingClientRect();const range=document.createRange();range.selectNodeContents(el);return{tag:el.className,left:b.left,top:b.top,right:b.right,bottom:b.bottom,scrollFits:el.clientWidth<=0||el.scrollWidth<=el.clientWidth+1,textRects:Array.from(range.getClientRects()).map(r=>({left:r.left,top:r.top,right:r.right,bottom:r.bottom,w:r.width,h:r.height}))};}));
            for(const b of bounds){assert.ok(b.left>=0&&b.top>=0&&b.right<=width&&b.bottom<=panel.boxY-12&&b.scrollFits&&b.textRects.every(q=>q.w===0||q.h===0||q.left>=0&&q.top>=0&&q.right<=width&&q.bottom<=panel.boxY-12),`${aspect}/${spec.layout}/${t} ${JSON.stringify(b)} exceeds band ${panel.boxY}`);maxBottom=Math.max(maxBottom,b.bottom);}
          }
          geometry.push({aspect,layout:spec.layout,useImage:spec.useImage,captionBandTop:panel.boxY,maxBottom});
        }
        await page.close();
      }
    }finally{await browser.close();}
    if(process.argv.includes("--dom-only")){console.log(JSON.stringify({ok:true,legacyPins:8,geometry}));}
    else{
      // One real selected scene (8s) on the normal authored adapter. Global
      // s2 starts at frame240: preview must use precisely the shifted cues.
      const result=await renderAuthoredSlides(base);assert.deepEqual([result.width,result.height,result.frames,result.audioStreams,result.blackFrames],[1920,1080,240,0,0]);assert.deepEqual(result.sceneRefs,["s2"]);const qc=result.captionQc;assert.ok(qc);assert.equal(qc.cues,2);assert.equal(qc.frameCount,240);assert.equal(qc.checkedCueFrames,6);assert.ok(qc.checkedClearFrames>=4);assert.ok(qc.minGlyphRecall>=.98&&qc.minPanelRecall>=.95);
      // Fictional raster/cue fixture only: same virtual 60s clock, two selected
      // 8s silent previews, no TTS, approved narration receipt or full export.
      const roles={s2:"portrait-detail-v1",s3:"landscape-detail-v1"} as const;
      const pictures=await Promise.all([portrait,landscape].map(async (dims,i)=>{
        const bytes=await sharp({create:{width:dims.width,height:dims.height,channels:3,background:{r:35+i*25,g:100,b:170}}}).png().toBuffer();
        const file=path.join(scratch,"fictional-editorial-"+i+".png");fs.writeFileSync(file,bytes,{flag:"wx"});
        return {path:file,sha256:hash(bytes),...dims};
      }));
      const editorialRows=rows.map((r,i)=>i===1||i===2?{...r,spec:editorialSpec,image:pictures[i-1]}:r);
      const imageBase={...base,slides:editorialRows,imageContract:"authored-slide-image-v3" as const};
      const editorial=[];
      for(const [sceneRef,role] of Object.entries(roles)){
        const baselineGeometry:DiagramGeometryFrame[]=[],proofGeometry:PhotoEditorialGeometryFrame[]=[];
        const standard=await renderAuthoredSlides({...imageBase,selectedSceneRef:sceneRef,rasterDiagnostics:{onDiagramGeometry:r=>baselineGeometry.push(r)}});
        const selected=await renderAuthoredSlides({...imageBase,selectedSceneRef:sceneRef,photoEditorialScenes:roles,rasterDiagnostics:{onPhotoEditorialGeometry:r=>proofGeometry.push(r)}});
        for(const item of [standard,selected]){
          assert.deepEqual([item.width,item.height,item.frames,item.audioStreams,item.blackFrames],[1920,1080,240,0,0]);assert.deepEqual(item.sceneRefs,[sceneRef]);
          const q=item.captionQc;assert.ok(q);assert.equal(q.cues,2);assert.equal(q.frameCount,240);assert.equal(q.checkedCueFrames,6);assert.ok(q.checkedClearFrames>=4&&q.minGlyphRecall>=.98&&q.minPanelRecall>=.95);
        }
        assert.equal(baselineGeometry.length,240);assert.equal(proofGeometry.length,240);
        assert.equal(selected.photoEditorialQc?.length,1);assert.equal(selected.photoEditorialQc?.[0].sceneRef,sceneRef);assert.equal(selected.photoEditorialQc?.[0].role,role);assert.equal(selected.photoEditorialQc?.[0].checkedFrames,240);assert.equal(standard.photoEditorialQc,undefined);
        const settled=baselineGeometry[239],first=proofGeometry[0],last=proofGeometry[239];
        assert.ok(settled.contained&&settled.opacity===1);
        assert.ok(proofGeometry.every((g,i)=>g.frame===i&&g.role===role&&g.contained&&g.captionBandTop===804&&g.maxContentBottom!==undefined&&g.maxContentBottom<=792&&g.titleGap>=12&&g.contrast>=4.5&&g.opacity===1&&g.bitmapArea/settled.bitmapArea>=1.5&&JSON.stringify(g.titleRect)===JSON.stringify(first.titleRect)&&(i===0||g.scale+0.000001>=proofGeometry[i-1].scale)));
        assert.ok(first.scale<.95&&last.scale===1&&last.bitmapArea>first.bitmapArea);assert.notEqual(selected.sha256,standard.sha256);
        editorial.push({sceneRef,role,frames:240,minAreaRatio:Math.min(...proofGeometry.map(g=>g.bitmapArea/settled.bitmapArea)),maxContentBottom:Math.max(...proofGeometry.map(g=>{const bottom=g.maxContentBottom;if(typeof bottom!=="number"||!Number.isFinite(bottom))throw Error("Missing or non-finite editorial content bound");return bottom;})),captionQc:selected.captionQc});
      }
      // Reuse the real failed #239 sentence's measured 5.190s span (shifted
      // to s3 on this fixture clock). Prove decoded caption glyph/panel QC
      // for the newly balanced text, not just source partition arithmetic.
      const {balancedMeasuredCaptionWindows}=await import("../src/lib/ibismuh/balanced-approved-caption-windows");
      const partition=balancedMeasuredCaptionWindows("Many laptops use a sealed heat pipe to carry heat from the chip toward cooling fins.",16000,21190);
      assert.ok(partition.ok);assert.equal(partition.cues.length,2);assert.ok(partition.cues.every(c=>c.endMs-c.startMs>=1334));
      const balancedCues:AuthoredSlideCaptionCue[]=[...cues.filter(c=>c.sceneRef!=="s3"),...partition.cues.map(c=>({...c,sceneRef:"s3",contract:mark,timingSource:timing}))].sort((a,b)=>a.startMs-b.startMs);
      const balancedRender=await renderAuthoredSlides({...imageBase,selectedSceneRef:"s3",photoEditorialScenes:roles,captions:balancedCues});
      assert.deepEqual([balancedRender.width,balancedRender.height,balancedRender.frames,balancedRender.audioStreams,balancedRender.blackFrames],[1920,1080,240,0,0]);
      const balancedQc=balancedRender.captionQc;assert.ok(balancedQc);assert.equal(balancedQc.cues,2);assert.equal(balancedQc.frameCount,240);assert.ok(balancedQc.minGlyphRecall>=.98&&balancedQc.minPanelRecall>=.95);
      console.log(JSON.stringify({balancedCaptionFixture:true,actualSpeech:false,frames:240,captionQc:balancedQc}));
      console.log(JSON.stringify({ok:true,legacyPins:8,geometry,preview:{frames:result.frames,sha256:result.sha256,audioStreams:0,blackFrames:0,captionQc:qc},photoEditorialFixture:{fictionalCues:true,syntheticRasterOnly:true,actualSpeech:false,fullExport:false,editorial}}));
    }
  }
}finally{await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
