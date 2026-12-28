// Native Story Smart Motion: one immutable, source-bound plan using the
// existing legacy planner/compiler/sampler. Pure and browser-safe.
import { focalPoint, type CameraRect, type FocalRegion } from "./kenburns-quality";
import { MOTION_MODE_IDS,MOTION_CURVE_IDS,MOTION_INTENSITY_MIN,MOTION_INTENSITY_MAX,planSceneMovements,motionRuns,sampleMotionPlan,sceneFilterGraph, type Aspect,type Focal,type MotionSettings,type MotionScenePlan,type MotionShot } from "./motion";
import type { Scene } from "./types";

export type StoryFocalRegion=FocalRegion;
export interface StoryMotionBinding {
  version:1;
  sceneRef:string;
  assetId:string;
  assetChecksum:string;
  receiptHash:string;
  sourceSize:{width:number;height:number};
  focalRegion:StoryFocalRegion;
  aspect:Aspect;
  fps:number;
  programFrameCount:number;
  /** Derived from immutable measured Story clock, including outgoing post-roll. */
  sourceFrameCount:number;
  settings:MotionSettings;
  sourceFocal:Focal;
  baseCrop:{x:number;y:number;width:number;height:number};
  plan:MotionScenePlan;
}
export interface StoryMotionSceneInput {
  sceneRef:string;
  assetId:string;
  assetChecksum:string;
  receiptHash:string;
  sourceSize:{width:number;height:number};
  focalRegion:StoryFocalRegion;
  title:string;
  visual:string;
  narration:string;
  camera:string;
  mood?:string;
  caption?:string;
  programFrameCount:number;
  sourceFrameCount:number;
}
const REGIONS=new Set<string>(["left","center","right","top","bottom","upper-left","upper-right","lower-left","lower-right"]);
const ASPECT_UNITS:Record<Aspect,[number,number]>={"16:9":[32,18],"9:16":[18,32],"1:1":[2,2]};
const MOVES=new Set<MotionShot["kind"]>(["zoom-in","zoom-out","pan-left","pan-right","tilt-up","tilt-down","diag-tl","diag-br","hold"]);
const KINDS=new Set(["emotional","establishing","detail","suspense","action","text","standard"]);
const finite=(n:number)=>typeof n==="number"&&Number.isFinite(n);
const unit=(n:number)=>finite(n)&&n>=0&&n<=1;
const identity=(s:unknown)=>typeof s==="string"&&s.length>0&&s.length<256;
const sha=(s:unknown)=>typeof s==="string"&&/^[0-9a-f]{64}$/.test(s);
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
const evenNearest=(n:number)=>2*Math.round(n/2);
const evenFloor=(n:number)=>2*Math.floor(n/2);
export function validateStoryMotionSettings(settings:MotionSettings):void {
  if(!settings||!MOTION_MODE_IDS.includes(settings.mode)||!MOTION_CURVE_IDS.includes(settings.curve)||!Number.isInteger(settings.intensity)||settings.intensity<MOTION_INTENSITY_MIN||settings.intensity>MOTION_INTENSITY_MAX||typeof settings.vary!=="boolean")throw new Error("Invalid Story Smart Motion settings");
}

/** Exact rational aspect, even source-pixel crop, centered on authoritative
 * focal as far as source edges permit. No distorted cover or guessed size. */
export function storyMotionBaseCrop(size:{width:number;height:number},aspect:Aspect,focal:Focal):StoryMotionBinding["baseCrop"] {
  if(!size||!Object.hasOwn(ASPECT_UNITS,aspect)||!Number.isSafeInteger(size.width)||!Number.isSafeInteger(size.height)||size.width<2||size.height<2||size.width>32768||size.height>32768||!focal||!unit(focal.x)||!unit(focal.y))throw new Error("Invalid Story Smart Motion source geometry");
  const [uw,uh]=ASPECT_UNITS[aspect],k=Math.floor(Math.min(size.width/uw,size.height/uh));
  if(k<1)throw new Error("Story Smart Motion source too small for exact aspect crop");
  const width=uw*k,height=uh*k;
  const x=clamp(evenNearest(size.width*focal.x-width/2),0,evenFloor(size.width-width));
  const y=clamp(evenNearest(size.height*focal.y-height/2),0,evenFloor(size.height-height));
  const fx=size.width*focal.x,fy=size.height*focal.y;
  if(fx<x||fx>x+width||fy<y||fy>y+height)throw new Error("Story Smart Motion focal is outside exact source crop");
  return{x,y,width,height};
}
// Same six-decimal numeric precision as the persisted laneDoc canonical form.
// Keep this browser-safe (canonical.ts also imports node:crypto).
const canonicalMotionNumber=(n:number)=>Number(n.toFixed(6))||0;
function coverFocal(size:StoryMotionBinding["sourceSize"],crop:StoryMotionBinding["baseCrop"],focal:Focal):Focal {
  return{x:canonicalMotionNumber((focal.x*size.width-crop.x)/crop.width),y:canonicalMotionNumber((focal.y*size.height-crop.y)/crop.height)};
}
function sameFocal(a:Focal,b:Focal){return a.x===b.x&&a.y===b.y;}
function sameCrop(a:StoryMotionBinding["baseCrop"],b:StoryMotionBinding["baseCrop"]){return a.x===b.x&&a.y===b.y&&a.width===b.width&&a.height===b.height;}
function assertFrames(program:number,source:number,fps:number){
  if(!Number.isSafeInteger(fps)||fps<1||fps>60||!Number.isSafeInteger(program)||program<2||program>30*fps||!Number.isSafeInteger(source)||source<program||source-program>Math.ceil(1.5*fps))throw new Error("Invalid Story Smart Motion frame allocation");
}
export function validateStoryMotionBinding(binding:StoryMotionBinding):void {
  if(!binding||binding.version!==1||!identity(binding.sceneRef)||!identity(binding.assetId)||!sha(binding.assetChecksum)||!sha(binding.receiptHash)||!REGIONS.has(binding.focalRegion))throw new Error("Invalid Story Smart Motion approved source identity");
  validateStoryMotionSettings(binding.settings);assertFrames(binding.programFrameCount,binding.sourceFrameCount,binding.fps);
  const source=focalPoint(binding.focalRegion);
  const crop=storyMotionBaseCrop(binding.sourceSize,binding.aspect,source);
  if(!binding.sourceFocal||!binding.baseCrop||!sameFocal(source,binding.sourceFocal)||!sameCrop(crop,binding.baseCrop))throw new Error("Story Smart Motion source crop or focal binding differs");
  const focal=coverFocal(binding.sourceSize,crop,source),plan=binding.plan;
  if(!plan||!KINDS.has(plan.sceneType)||!identity(plan.move)||typeof plan.staticImage!=="boolean"||!Array.isArray(plan.shots)||plan.shots.length<1||plan.shots.length>12)throw new Error("Invalid Story Smart Motion plan");
  if(plan.staticImage!==(binding.settings.mode==="off"||binding.settings.intensity<1))throw new Error("Story Smart Motion static setting differs from plan");
  for(const shot of plan.shots){
    if(!shot||!MOVES.has(shot.kind)||!shot.focal||!sameFocal(shot.focal,focal)||!finite(shot.zStart)||!finite(shot.zEnd)||shot.zStart<1||shot.zEnd<1||shot.zStart>1.36+1e-9||shot.zEnd>1.36+1e-9||!unit(shot.travel)||!finite(shot.sec)||shot.sec<=0||shot.sec>99||shot.from!==undefined||shot.to!==undefined||shot.ease!==undefined)throw new Error("Invalid Story Smart Motion shot");
    if(plan.staticImage&&(shot.kind!=="hold"||shot.zStart!==1||shot.zEnd!==1||shot.travel!==0))throw new Error("Story Smart Motion static plan cannot move");
  }
  const runs=motionRuns(plan,binding.sourceFrameCount);
  let start=0;for(const run of runs){if(run.end-start<2)throw new Error("Story Smart Motion run has insufficient measured frames");start=run.end;}
  if(start!==binding.sourceFrameCount)throw new Error("Story Smart Motion run coverage differs");
}

/** Build all selected verified scenes together for the legacy variation
 * queue; caller persists only the explicitly authored scene binding. */
export function buildStoryMotionBindings(input:{scenes:StoryMotionSceneInput[];fps:number;aspect:Aspect;settings:MotionSettings}):StoryMotionBinding[] {
  validateStoryMotionSettings(input.settings);
  if(!input.scenes.length||input.scenes.length>60||new Set(input.scenes.map(s=>s.sceneRef)).size!==input.scenes.length)throw new Error("Invalid Story Smart Motion scene set");
  const legacyScenes:Scene[]=input.scenes.map((s,i)=>({index:i+1,id:s.sceneRef,title:s.title,narration:s.narration,visual:s.visual,camera:s.camera,mood:s.mood??"",caption:s.caption??"",hostInScene:false,rehook:false,sfx:"none"}));
  const plans=planSceneMovements(legacyScenes,input.settings,{aspect:input.aspect,durationsSec:input.scenes.map(s=>s.programFrameCount/input.fps)});
  return input.scenes.map((scene,i)=>{
    if(!REGIONS.has(scene.focalRegion))throw new Error("Invalid Story Smart Motion focal region");
    const sourceFocal=focalPoint(scene.focalRegion);
    const baseCrop=storyMotionBaseCrop(scene.sourceSize,input.aspect,sourceFocal);
    const focal=coverFocal(scene.sourceSize,baseCrop,sourceFocal);
    const binding:StoryMotionBinding={version:1,sceneRef:scene.sceneRef,assetId:scene.assetId,assetChecksum:scene.assetChecksum,receiptHash:scene.receiptHash,sourceSize:{...scene.sourceSize},focalRegion:scene.focalRegion,aspect:input.aspect,fps:input.fps,programFrameCount:scene.programFrameCount,sourceFrameCount:scene.sourceFrameCount,settings:{...input.settings},sourceFocal,baseCrop,plan:{...plans[i],shots:plans[i].shots.map(shot=>({...shot,zStart:canonicalMotionNumber(shot.zStart),zEnd:canonicalMotionNumber(shot.zEnd),travel:canonicalMotionNumber(shot.travel),sec:canonicalMotionNumber(shot.sec),focal:{...focal}}))}};
    validateStoryMotionBinding(binding);
    return binding;
  });
}

/** Immutable rebinding on an explicit boundary edit: source frames change
 * with the post-roll clock but authored scene/shot/geometry never replan. */
export function rebindStoryMotionFrames(binding:StoryMotionBinding,sourceFrameCount:number):StoryMotionBinding {
  validateStoryMotionBinding(binding);
  const next={...binding,sourceFrameCount};
  validateStoryMotionBinding(next);return next;
}
/** Sample exact native frame through the actual legacy browser-side sampler,
 * then map cover-plane coordinates back to original source fractions. */
export function sampleStoryMotionRect(binding:StoryMotionBinding,localFrame:number):CameraRect {
  validateStoryMotionBinding(binding);
  if(!Number.isSafeInteger(localFrame)||localFrame<0||localFrame>=binding.sourceFrameCount)throw new Error("Invalid Story Smart Motion frame sample");
  const sample=sampleMotionPlan(binding.plan,binding.settings,localFrame/binding.fps,binding.sourceFrameCount/binding.fps,binding.fps,binding.aspect,{totalFrames:binding.sourceFrameCount,frameIndex:localFrame});
  const {baseCrop:c,sourceSize:s}=binding;
  const w=1/sample.scale,h=w;
  return{x:(c.x+(sample.cx-w/2)*c.width)/s.width,y:(c.y+(sample.cy-h/2)*c.height)/s.height,w:w*c.width/s.width,h:h*c.height/s.height};
}
/** Compile same native immutable plan through the existing legacy graph. */
export function storyMotionGraph(binding:StoryMotionBinding,target:{width:number;height:number}):string {
  validateStoryMotionBinding(binding);
  const [uw,uh]=ASPECT_UNITS[binding.aspect];
  if(!target||!Number.isSafeInteger(target.width)||!Number.isSafeInteger(target.height)||target.width<2||target.height<2||target.width%2||target.height%2||target.width*uh!==target.height*uw)throw new Error("Story Smart Motion target aspect differs from binding");
  return sceneFilterGraph({dur:binding.sourceFrameCount/binding.fps,plan:binding.plan,settings:binding.settings,fps:binding.fps,aspect:binding.aspect,story:{sourceCrop:binding.baseCrop,outputSize:[target.width,target.height],totalFrames:binding.sourceFrameCount}});
}
