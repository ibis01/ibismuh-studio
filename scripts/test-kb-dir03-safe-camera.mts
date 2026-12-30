// KB-DIR03 source-focal regression, no media or provider calls.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cameraForResolvedStoryAsset, focalPoint, purposefulCameraPose, type CameraRect } from "../src/lib/ibismuh/kenburns-quality";

const dimensions=[[1920,1080],[1080,1920],[3840,1080],[3840,720],[720,3840],[2560,1080],[1024,1024]] as const;
const aspects=[16/9,9/16,1] as const;
const regions=["left","center","right","top","bottom","upper-left","upper-right","lower-left","lower-right"] as const;
const keys=["x","y","w","h"] as const;
const epsilon=1e-8;
const samples=[0,.25,.5,.75,1];
let cases=0,losses=0,invalid=0,excessive=0;
for(const [sourceWidth,sourceHeight] of dimensions)for(const outputAspect of aspects)for(const focalRegion of regions)for(const index of [0,1]){
  const pose=purposefulCameraPose({shotBrief:"Pan across the flowing river",sourceWidth,sourceHeight,outputAspect,focalRegion,index});
  const focal=focalPoint(focalRegion);
  cases++;
  if(samples.some(p=>{
    const rect=Object.fromEntries(keys.map(k=>[k,pose.start[k]+p*(pose.end[k]-pose.start[k])])) as unknown as CameraRect;
    return focal.x<rect.x-epsilon||focal.x>rect.x+rect.w+epsilon||focal.y<rect.y-epsilon||focal.y>rect.y+rect.h+epsilon;
  }))losses++;
  if(samples.some(p=>{
    const r=Object.fromEntries(keys.map(k=>[k,pose.start[k]+p*(pose.end[k]-pose.start[k])])) as unknown as CameraRect;
    return !keys.every(k=>Number.isFinite(r[k]))||r.x< -epsilon||r.y< -epsilon||r.w<=0||r.h<=0||r.x+r.w>1+epsilon||r.y+r.h>1+epsilon||
      Math.abs(r.w*sourceWidth/(r.h*sourceHeight)-outputAspect)>epsilon;
  }))invalid++;
  if(Math.abs(pose.end.x-pose.start.x)>.18+epsilon)excessive++;
}
// A camera with planner's start but any authored end or easing is not default.
const start={x:.1,y:.1,w:.8,h:.8},defaultEnd={x:0,y:0,w:1,h:1};
const args={sceneIndex:0,shotBrief:"Pan across the river",focalRegion:"left",sourceWidth:3840,sourceHeight:1080,outputAspect:9/16};
const overrides=[
  {start,end:{x:.2,y:.1,w:.6,h:.8},easing:"linear" as const},
  {start,end:{...defaultEnd,x:.001},easing:"smooth" as const},
  {start,end:defaultEnd,easing:"linear" as const},
];
let overwritten=0;
for(const existingCamera of overrides){
  if(cameraForResolvedStoryAsset({...args,existingCamera})!==existingCamera)overwritten++;
}
console.log(JSON.stringify({cases,focalLosses:losses,invalidGeometry:invalid,excessivePan:excessive,authoredOverrides:overrides.length,overwritten}));
assert.equal(cases,378);
assert.equal(losses,0,"declared focal point must stay in every pan crop");
assert.equal(invalid,0,"all source rectangles and output aspect remain valid");
assert.equal(excessive,0,"movement remains restrained");
assert.equal(overwritten,0,"manual camera with shared default start must be untouched");
const defaultCamera={start,end:defaultEnd,easing:"smooth" as const};
const resolved=cameraForResolvedStoryAsset({...args,existingCamera:defaultCamera});
assert(resolved&&resolved!==defaultCamera);
assert.notDeepEqual(resolved,defaultCamera,"the entire exact planner default is eligible for resolution");
const oddDefault={start:defaultEnd,end:start,easing:"smooth" as const};
assert.notEqual(cameraForResolvedStoryAsset({...args,sceneIndex:1,existingCamera:oddDefault}),oddDefault);
assert.equal(cameraForResolvedStoryAsset({...args,existingCamera:defaultCamera,focalRegion:null}),defaultCamera);
assert.deepEqual(start,{x:.1,y:.1,w:.8,h:.8});assert.deepEqual(defaultEnd,{x:0,y:0,w:1,h:1});
console.log("KB-DIR03 camera matrix and authored override identity PASS");

// Shared unresolved poses are intentionally pinned to their exact old bytes:
const unresolved=[16/9,9/16,1].flatMap(outputAspect=>["Opening reveal","quiet closing hold","pan action","close detail"].flatMap(shotBrief=>[0,1].map(index=>purposefulCameraPose({shotBrief,index,outputAspect}))));
assert.equal(createHash("sha256").update(JSON.stringify(unresolved)).digest("hex"),"9f396ee330f434dbba8acdbbec82cb588c33ea6aba91b68e06dea5d39311fc24");
let additional=0;
for(const [sourceWidth,sourceHeight] of [[1,10000],[10000,1],[10000,100],[100,10000],[32,32]]){
 for(const outputAspect of aspects)for(const focalRegion of regions)for(const index of [0,1]){
   for(const shotBrief of ["pan action","opening reveal","quiet closing hold","close detail"]){
    const p=purposefulCameraPose({shotBrief,sourceWidth,sourceHeight,outputAspect,focalRegion,index}),f=focalPoint(focalRegion);
    for(const phase of samples){
      const r=Object.fromEntries(keys.map(k=>[k,p.start[k]+phase*(p.end[k]-p.start[k])])) as unknown as CameraRect;
      assert(keys.every(k=>Number.isFinite(r[k]))&&r.x>=-epsilon&&r.y>=-epsilon&&r.w>0&&r.h>0&&r.x+r.w<=1+epsilon&&r.y+r.h<=1+epsilon);
      assert(Math.abs(r.w*sourceWidth/(r.h*sourceHeight)-outputAspect)<epsilon);
      assert(f.x>=r.x-epsilon&&f.x<=r.x+r.w+epsilon&&f.y>=r.y-epsilon&&f.y<=r.y+r.h+epsilon);
    }
    additional++;
   }
 }
}
console.log(`KB-DIR03 ${additional} additional extreme geometry/action cases and 24 unresolved pose bytes pinned PASS`);
