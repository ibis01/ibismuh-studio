// Synthetic geometry fixture only: native HTML/Chromium/FFmpeg, no actual
// product photo, provider, remote fetch, audio, or publication.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import sharp from "sharp";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"sl01c-geometry-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=path.join(scratch,"uploads");process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {sanitizeSlideSpec,slideHtml}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,APPLY_SLIDE_FRAME_FN,slideKineticEncodeArgs,kineticClipHash}=await import("../src/lib/ibismuh/slides-kinetic");
const {renderAuthoredSlides,materializeAuthoredSlideImage}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {chromium}=await import("playwright");const {db}=await import("../src/lib/db");
const hash=(x:string|Buffer)=>crypto.createHash("sha256").update(x).digest("hex");
// Original, synthetic color-edge patterns. Not documentary or stock assets.
const palette={left:[225,35,40],right:[35,195,55],top:[35,80,220],bottom:[245,210,30],center:[175,45,190],matte:[233,237,241]};
async function pattern(name:string,width:number,height:number,fit:"contain"|"cover"){
 const data=Buffer.alloc(width*height*3);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const c=y<height*.15?palette.top:y>=height*.85?palette.bottom:x<width*.15?palette.left:x>=width*.85?palette.right:palette.center;
   const o=(y*width+x)*3;data[o]=c[0];data[o+1]=c[1];data[o+2]=c[2];
 }
 const file=path.join(scratch,name+".png");const png=await sharp(data,{raw:{width,height,channels:3}}).png().toBuffer();fs.writeFileSync(file,png);
 return {path:file,sha256:hash(png),width,height,fit};
}
function sample(raw:Buffer,width:number,height:number,x:number,y:number,expected:number[],label:string){
 assert.ok(x>=4&&y>=4&&x<width-4&&y<height-4,label+" inside frame");const values=[0,0,0];let n=0;
 for(let yy=Math.round(y)-3;yy<=Math.round(y)+3;yy++)for(let xx=Math.round(x)-3;xx<=Math.round(x)+3;xx++){const p=(yy*width+xx)*3;for(let i=0;i<3;i++)values[i]+=raw[p+i];n++;}
 const mean=values.map(v=>v/n);assert.ok(mean.every((v,i)=>Math.abs(v-expected[i])<46),`${label}: ${mean.join(",")} expected ${expected.join(",")}`);return mean.map(Math.round);
}
const golden=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
const enc={framesDir:"/fixture",fps:30,durSec:2,sceneFile:"/fixture/out.mp4",strictAuthored:true};
const kitem={scene:{index:1},spec:golden,durationMs:2000,imageUrl:null};const kopt={outDir:"/fixture",motion:null,fps:30,strictAuthored:true};
try {
  assert.equal(hash(slideHtml(golden)),"274759712c542c2cbfe6e3830e8c926f09dc9e683952d951c24dc62d4f14cd63");
  assert.equal(hash(slideHtml(golden,null,null,true)),"6e5b8a1868c9de0c7c99860e8447f3257ea68fe70fb490622f0557c30d606f13");
  assert.equal(hash(slideHtml(golden,null,null,false,"16:9")),"38e01fc907fb1d5f345c431b3acd1cfbd8b90b40fbf6b1bb09064b7adf09b600");
  assert.equal(hash(slideHtml(golden,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs(enc))),"25a358737ebbf2c052b364c897f7c64c65913904bb5694ec522c4373b56ca6bf");
  assert.equal(hash(JSON.stringify(slideKineticEncodeArgs({...enc,aspect:"16:9"}))),"6c8ad7cef7a80432dc905b82bb1baa44cc5a0d28bb342a4b9206d6358963a8da");
  assert.equal(kineticClipHash(kitem,kopt),"4c3854597398a4d97d49035da058e09200565543bd12ab672c05386514f318b1");
  assert.equal(kineticClipHash(kitem,{...kopt,aspect:"16:9"}),"c220f23f0cb4cd3e7fe9bbf0de559834232a82522bec8e6ac8600135fac6446e");
  const wide=await pattern("wide",720,360,"contain"),tall=await pattern("tall",360,720,"cover");
  const sourceDir=path.join(scratch,"verified");fs.mkdirSync(sourceDir);
  const copy=await materializeAuthoredSlideImage(wide,sourceDir,1);assert.equal(hash(fs.readFileSync(copy)),wide.sha256);
  await assert.rejects(materializeAuthoredSlideImage({...wide,sha256:"0".repeat(64)},sourceDir,2),/bytes changed/);
  await assert.rejects(materializeAuthoredSlideImage({...wide,width:719},sourceDir,2),/dimensions changed/);
  await assert.rejects(materializeAuthoredSlideImage({...wide,fit:"stretch" as never},sourceDir,2),/binding/);
  const symlink=path.join(scratch,"link.png");fs.symlinkSync(wide.path,symlink);await assert.rejects(materializeAuthoredSlideImage({...wide,path:symlink},sourceDir,2));
  const unsafeSvg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1"/></svg>');const svgFile=path.join(scratch,"bad.svg");fs.writeFileSync(svgFile,unsafeSvg);
  await assert.rejects(materializeAuthoredSlideImage({path:svgFile,sha256:hash(unsafeSvg),width:1,height:1,fit:"contain"},sourceDir,2),/format/);
  const rows=[
    {sceneRef:"s1",frames:60,spec:sanitizeSlideSpec({layout:"photo",headline:"Verified product image",accent:"blue",useImage:true,source:"Fictional geometry fixture"}),image:wide},
    {sceneRef:"s2",frames:60,spec:sanitizeSlideSpec({layout:"steps",headline:"Three useful inspection steps",accent:"blue",useImage:true,steps:[{n:"01",label:"Inspect the visible corners"},{n:"02",label:"Check the center and edges"},{n:"03",label:"Confirm the physical size"}]}),image:tall},
    {sceneRef:"s3",frames:60,spec:sanitizeSlideSpec({layout:"statement",headline:"Record the inspection result"})},
  ];
  const base={videoId:"fictional-sl01c",slides:rows,brand:null,outputDir:scratch,imageContract:"authored-slide-image-v3" as const};
  await assert.rejects(renderAuthoredSlides({...base,imageContract:undefined}),/Unsupported|binding/);
  await assert.rejects(renderAuthoredSlides({...base,slides:[{...rows[0],image:undefined},rows[1],rows[2]]}),/image is missing/);
  const imageItem={scene:{index:1},spec:rows[0].spec,durationMs:2000,imageUrl:copy,authoredImage:{...wide}};
  assert.notEqual(kineticClipHash(imageItem,kopt),kineticClipHash({...imageItem,authoredImage:{...wide,fit:"cover"}},kopt));
  const camera={kind:"hold" as const,amp:0};
  assert.equal(slideFrameAt(rows[0].spec,0,2000,camera,true).focalOpacity,0);
  assert.equal(slideFrameAt(rows[0].spec,2000,2000,camera,true).focalOpacity,1);
  const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
  const geometry:{aspect:"9:16"|"16:9";sceneRef:string;rect:{x:number;y:number;w:number;h:number};fit:string;width:number;height:number}[]=[];
  try{
    for(const aspect of ["9:16","16:9"] as const){
      const width=aspect==="9:16"?1080:1920,height=aspect==="9:16"?1920:1080;
      const page=await browser.newPage({viewport:{width,height}});await page.route("**/*",route=>route.abort());
      for(const row of [rows[0],rows[1]]){
        if(!row.image)throw new Error("Missing fixture image");const image=row.image;
        await page.setContent(slideHtml(row.spec,`data:image/png;base64,${fs.readFileSync(image.path).toString("base64")}`,null,true,aspect,image));
        await page.evaluate(async()=>{await document.fonts.ready;await document.querySelector<HTMLImageElement>(".photo-card img")?.decode();});
        await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(slideFrameAt(row.spec,2000,2000,camera,true))})`);
        const info=await page.evaluate(()=>{const img=document.querySelector<HTMLImageElement>(".photo-card img"),photo=document.querySelector(".photo-card"),text=document.querySelector(".image-intro,.image-steps-text,.headline");if(!img||!photo||!text)throw new Error("Missing image composition");const r=img.getBoundingClientRect(),p=photo.getBoundingClientRect(),t=text.getBoundingClientRect(),style=getComputedStyle(img);return{rect:{x:r.x,y:r.y,w:r.width,h:r.height},fit:style.objectFit,position:style.objectPosition,natural:[img.naturalWidth,img.naturalHeight],separated:p.right<t.left||t.right<p.left||p.bottom<t.top||t.bottom<p.top,nested:Array.from(document.querySelectorAll(".headline [data-w],.step-row .label,.step-row .n,.source")).map(el=>{const b=el.getBoundingClientRect();return[b.left,b.top,b.right,b.bottom];})};});
        assert.equal(info.fit,image.fit);assert.equal(info.position,"50% 50%");assert.deepEqual(info.natural,[image.width,image.height]);assert.ok(info.separated);
        assert.ok(info.rect.x>=0&&info.rect.y>=0&&info.rect.x+info.rect.w<=width&&info.rect.y+info.rect.h<=height);
        assert.ok(info.nested.every(([l,t,r,b])=>l>=0&&t>=0&&r<=width&&b<=height));
        geometry.push({aspect,sceneRef:row.sceneRef,rect:info.rect,fit:info.fit,width,height});
      }
      await page.close();
    }
  }finally{await browser.close();}
  if(process.argv.includes("--dom-only")){console.log(JSON.stringify({ok:true,portraitLandscapeGoldens:true,sourceIdentity:true,geometry}));}
  else {
    const proof=[];
    // Wide source contained in portrait hero: all four color edges remain.
    // Tall source covered in landscape steps: center vertical crop is explicit.
    for(const [aspect,sceneRef,image] of [["9:16","s1",wide],["16:9","s2",tall]] as const){
      const g=geometry.find(v=>v.aspect===aspect&&v.sceneRef===sceneRef);if(!g)throw new Error("Missing measured geometry");
      const result=await renderAuthoredSlides({...base,aspect,selectedSceneRef:sceneRef});assert.deepEqual(result.sceneRefs,[sceneRef]);assert.deepEqual([result.width,result.height,result.frames,result.fps,result.audioStreams,result.blackFrames],[g.width,g.height,60,30,0,0]);
      const decode=spawnSync("ffmpeg",["-nostdin","-hide_banner","-loglevel","error","-i",result.outputPath,"-vf","select=eq(n\\,59),format=rgb24","-frames:v","1","-f","rawvideo","-"],{maxBuffer:16*1024*1024,timeout:120_000});assert.equal(decode.status,0,decode.stderr.toString());const raw=decode.stdout;assert.equal(raw.length,g.width*g.height*3);
      const r=g.rect;const cx=r.x+r.w/2,cy=r.y+r.h/2;const scale=image.fit==="contain"?Math.min(r.w/image.width,r.h/image.height):Math.max(r.w/image.width,r.h/image.height);const contentW=image.width*scale,contentH=image.height*scale;
      const samples:Record<string,number[]>={center:sample(raw,g.width,g.height,cx,cy,palette.center,"center"),left:sample(raw,g.width,g.height,cx-contentW*.44,cy,palette.left,"left"),right:sample(raw,g.width,g.height,cx+contentW*.44,cy,palette.right,"right")};
      if(image.fit==="contain"){
        samples.top=sample(raw,g.width,g.height,cx,cy-contentH*.44,palette.top,"top retained");samples.bottom=sample(raw,g.width,g.height,cx,cy+contentH*.44,palette.bottom,"bottom retained");samples.matte=sample(raw,g.width,g.height,cx,r.y+24,palette.matte,"neutral matte");
      }else{
        samples.cropTop=sample(raw,g.width,g.height,cx,r.y+r.h*.1,palette.center,"explicit top crop");samples.cropBottom=sample(raw,g.width,g.height,cx,r.y+r.h*.9,palette.center,"explicit bottom crop");
      }
      proof.push({aspect,sceneRef,fit:image.fit,frames:result.frames,sha256:result.sha256,samples,width:result.width,height:result.height,audioStreams:0,blackFrames:0});
    }
    console.log(JSON.stringify({ok:true,portraitLandscapeGoldens:true,sourceIdentity:true,geometry,proof}));
  }
}finally{await db.$disconnect();fs.rmSync(scratch,{recursive:true,force:true});}
