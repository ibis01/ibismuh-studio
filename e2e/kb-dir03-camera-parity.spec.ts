// Scene-only engineering fixture. Uses the actual browser painter and native
// FFmpeg scene renderer, no Studio project, render job, speech, soundtrack,
// provider, network media or final movie.
import { expect,test } from "@playwright/test";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { cameraForResolvedStoryAsset, focalPoint } from "../src/lib/ibismuh/kenburns-quality";
import { compileTimeline, type TimelineOpInput } from "../src/lib/ibismuh/timeline-ops";
import { compilePlanEnvelope } from "../src/lib/ibismuh/plan-envelope";
import { buildAudioReceipt } from "../src/lib/ibismuh/audio-receipt";
import { storyBoundaryClock,storyFrameMs } from "../src/lib/ibismuh/story-boundary";
import type { ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { runProcess } from "../src/lib/ibismuh/proc";
import type { LaneScene } from "../src/lib/ibismuh/planner-types";
import type { AssetDTO } from "../src/lib/ibismuh/api-dto";
import type { FrameRenderCtx } from "../src/components/studio/lane-renderer";

test("resolved Story panorama and portrait crops stay in actual preview/export parity",async({page})=>{
  test.setTimeout(120000);
  const scratch=await fs.mkdtemp(path.join(os.tmpdir(),"kb-dir03-parity-"));
  const fps=30,frames=30,positions=[0,7,15,22,29];
  // The compositor's module graph loads the usual Studio DB factory even
  // though scene rendering here performs no DB operation. Mirror existing
  // E2E harness bootstrap, never point it at a non-fixture database.
  if(!process.env.DATABASE_URL){
    const env=await fs.readFile(".env","utf8").catch(()=>"");
    const match=env.match(/^DATABASE_URL=(.*)$/m);
    if(match)process.env.DATABASE_URL=match[1].trim().replace(/^"|"$/g,"");
  }
  if(!process.env.DATABASE_URL?.startsWith("file:"))throw Error("KB-DIR03 requires the isolated SQLite E2E fixture");
  const {renderStudioScenes}=await import("../src/lib/ibismuh/studio-compositor");
  // The bundled renderer is the real Studio painter, not a drawing mock.
  const bundle=await build({entryPoints:["src/components/studio/lane-renderer.ts"],bundle:true,format:"iife",globalName:"KBDir03Renderer",platform:"browser",write:false,logLevel:"silent"});
  await page.route("**/*",route=>route.abort());
  await page.setContent("<canvas id='camera'></canvas>");
  await page.addScriptTag({content:bundle.outputFiles[0].text});
  try{
    for(const [caseIndex,sourceSize,dims,aspect] of [
      [0,{width:960,height:240},{width:180,height:320},"9:16"],
      [1,{width:240,height:960},{width:320,height:180},"16:9"],
    ] as const){
      const directory=path.join(scratch,String(caseIndex));await fs.mkdir(directory);
      const {width:sw,height:sh}=sourceSize,{width:w,height:h}=dims;
      const imagePath=path.join(directory,"synthetic.png");
      const rgb=Buffer.alloc(sw*sh*3);
      for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
        const p=(y*sw+x)*3;rgb[p]=48+Math.round(x*160/sw);rgb[p+1]=48+Math.round(y*160/sh);
        rgb[p+2]=75+((Math.floor(x/47)+Math.floor(y/53))%2)*90;
      }
      const bytes=await sharp(rgb,{raw:{width:sw,height:sh,channels:3}}).png().toBuffer();
      await fs.writeFile(imagePath,bytes);
      const hash=createHash("sha256").update(bytes).digest("hex");
      const dataUrl=`data:image/png;base64,${bytes.toString("base64")}`;
      const scenes:LaneScene[]=["left","right"].map((focalRegion,index)=>{
        const camera=cameraForResolvedStoryAsset({sceneIndex:index,shotBrief:"Pan across the synthetic grid",focalRegion,sourceWidth:sw,sourceHeight:sh,outputAspect:w/h});
        if(!camera)throw Error("resolved camera must exist");
        const f=focalPoint(focalRegion);expect(camera.end.x<=f.x&&f.x<=camera.end.x+camera.end.w).toBeTruthy();
        return {id:`s${index+1}`,index,narration:"Fictional measured-clock fixture.",visualIntent:"Pan across the synthetic grid",estimatedDurationMs:1000,camera,
          ...(index===1?{storyBoundary:{version:2 as const,style:"cut" as const,requestedMs:0,fromSceneRef:"s1",toSceneRef:"s2"}}:{})};
      });
      const beats=scenes.map((s,i)=>({id:s.id,sceneRef:s.id,visualIntent:s.visualIntent,narrationWindow:{startMs:i*1000,endMs:(i+1)*1000}}));
      const clock=storyBoundaryClock(scenes,beats,2000,fps);if(!clock)throw Error("explicit Story clock missing");
      const ops:TimelineOpInput[]=scenes.flatMap((s,i)=>{
        const b=beats[i],f=clock.clock.scenes[i],cam=s.camera;
        if(!cam)throw Error("camera missing");
        const own:TimelineOpInput[]=[
          {id:`show-${s.id}`,op:"showAsset",startMs:b.narrationWindow.startMs,endMs:b.narrationWindow.endMs,sceneRef:s.id,assetRef:s.id,beatId:s.id,role:"board",params:{sceneRef:s.id}},
          {id:`camera-${s.id}`,op:"cameraMove",startMs:b.narrationWindow.startMs,endMs:b.narrationWindow.endMs,sceneRef:s.id,beatId:s.id,role:"camera",params:{start:JSON.stringify(cam.start),end:JSON.stringify(cam.end),easing:cam.easing}},
        ];
        if(i===1)own.push({id:"boundary-s2",op:"transition",sceneRef:s.id,beatId:s.id,role:"transition",startMs:storyFrameMs(f.startFrame,fps),endMs:storyFrameMs(f.startFrame,fps),params:{contract:"story-boundary-v2",style:"cut",requestedMs:0,fromSceneRef:"s1",toSceneRef:"s2",effectiveFrames:0,outgoingPostRollFrames:0,outgoingSourceFrames:frames,incomingSourceFrames:frames,startFrame:f.startFrame,durationMs:0}});
        return own;
      });
      // Synthetic clock metadata only. No narration file exists or is needed.
      const receipt=buildAudioReceipt({sourceHash:hash,durationMs:2000,sampleRate:48000,channels:1,sentenceSpans:[{id:"s1",startMs:0,endMs:1000},{id:"s2",startMs:1000,endMs:2000}],normalization:{applied:false}});
      const plan=compilePlanEnvelope({planId:`synthetic-${caseIndex}`,revision:1,videoType:"story",briefHash:hash,aspect,width:w,height:h,fps,narration:{source:"sentence-timestamps",text:scenes.map(s=>s.narration).join("\n\n"),voiceId:"synthetic-fixture-only"},audioReceipt:receipt,beats,assets:[],timeline:compileTimeline(undefined,ops),fallback:{mode:"kenburns",reason:"Synthetic scene-only parity",declared:true},rendererVersion:"fixture"});
      const assets:AssetDTO[]=scenes.map(s=>({id:s.id,assetId:s.id,kind:"image",sourceKind:"builtin",provider:null,url:dataUrl,contentHash:hash,width:sw,height:sh,durationMs:null,license:"Original synthetic geometry fixture",sceneRef:s.id,bytes:bytes.length,createdAt:"2000-01-01T00:00:00.000Z"}));
      const ctx:ComposeContext={jobId:"synthetic-camera-parity",...dims,fps,scenes:scenes.map((s,i)=>({sceneRef:s.id,durationMs:1000,imagePath,storySourceSize:sourceSize,camera:s.camera??null,...(i===1?{transition:{kind:"cut" as const,durationMs:0}}:{})})),storyTransitions:true,narrationPath:null,checkCancelled:async()=>{},onSceneDone:async()=>{}};
      await renderStudioScenes(ctx,directory,dims,fps);
      // Every sampled canvas frame is the actual same explicit Story clock.
      const sampled=await page.evaluate(async({plan,scenes,assets,positions,w,h,fps,frames})=>{
        const renderer=(window as unknown as {KBDir03Renderer:{drawFrame:(ctx:CanvasRenderingContext2D,w:number,h:number,t:number,rc:FrameRenderCtx)=>void}}).KBDir03Renderer;
        const image=new Image();image.src=assets[0].url;await image.decode();
        const canvas=document.querySelector<HTMLCanvasElement>("#camera");if(!canvas)throw Error("canvas missing");canvas.width=w;canvas.height=h;
        const context=canvas.getContext("2d");if(!context)throw Error("canvas unavailable");
        const rc:FrameRenderCtx={plan,lane:"story",scenes,assets,images:new Map([[assets[0].url,image]]),accentHex:"#06b6d4"};
        return scenes.flatMap((_,i)=>positions.map(local=>{
          renderer.drawFrame(context,w,h,(i*frames+local+.01)*1000/fps,rc);
          return {frame:canvas.dataset.storyPreviewFrame,status:canvas.dataset.storyPreviewStatus,png:canvas.toDataURL("image/png").split(",")[1]};
        }));
      },{plan,scenes,assets,positions,w,h,fps,frames});
      const errors:number[]=[];
      for(const [i] of scenes.entries()){
        const segment=path.join(directory,`seg-${String(i).padStart(4,"0")}.mp4`);
        const decoded=(await runProcess("ffmpeg",["-v","error","-threads","2","-i",segment,"-vf",`select='${positions.map(n=>`eq(n,${n})`).join("+")}'`,"-fps_mode","passthrough","-f","rawvideo","-pix_fmt","rgb24","-threads","1","-"],{timeoutMs:30000})).stdoutBuf;
        const size=w*h*3;expect(decoded.length).toBe(size*positions.length);
        for(const [j,local] of positions.entries()){
          const sample=sampled[i*positions.length+j];
          expect(sample.status).toBe("ready");expect(sample.frame).toBe(String(i*frames+local));
          const expected=await sharp(Buffer.from(sample.png,"base64")).removeAlpha().raw().toBuffer();
          const actual=decoded.subarray(j*size,(j+1)*size);expect(expected.length).toBe(size);
          // Exclude only the top 28px preview watermark band, never the
          // center or lower frame; compare real pixels across the remainder.
          let difference=0;const offset=w*28*3;
          for(let p=offset;p<size;p++)difference+=Math.abs(actual[p]-expected[p]);
          errors.push(difference/(size-offset));
        }
      }
      expect(errors.every(x=>x<12),JSON.stringify({aspect,errors})).toBeTruthy();
      console.log(JSON.stringify({scope:"actual Story canvas vs decoded scene-only FFmpeg",aspect,sampledFrames:errors.length,mae:errors}));
    }
  }finally{await fs.rm(scratch,{recursive:true,force:true});}
});
