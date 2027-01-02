/** Render the actual authenticated workflow preview response through the
 * same native frame plan/page applier as the editor canvas. No export/queue.
 * Run after test-reviewed-illustration-workflow-route.mts. */
import fs from "node:fs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {loadLibrary,handAssetIdFor,poseHandAssetIdFor,handTrembleScaleFor,type WhiteboardAsset} from "../src/lib/ibismuh/whiteboard/assets";
import type {WhiteboardProject} from "../src/lib/ibismuh/whiteboard/storyboard";
import {buildGeometry,frameAt,frameCount,resolveCarriedInk} from "../src/lib/ibismuh/whiteboard/timing";
import {beatSceneEvents} from "../src/lib/ibismuh/whiteboard/beat-plan";
import {effectiveCameraKeys,carryRectFor} from "../src/lib/ibismuh/whiteboard/camera-director";
import {resolveQualityLaws} from "../src/lib/ibismuh/whiteboard/quality-profile";
import {composeScene,framePayload,APPLY_FRAME_FN} from "../src/lib/ibismuh/whiteboard/wb-page";
import {setupScenePage} from "../src/lib/ibismuh/whiteboard/render";
import {WB_CHROMIUM_LAUNCH_ARGS} from "../src/lib/ibismuh/render-kernel/chromium";
assert.ok(process.env.WB_REVIEWED_PREVIEW_OUTPUT,"Route output path required");
const preview=JSON.parse(fs.readFileSync(process.env.WB_REVIEWED_PREVIEW_OUTPUT,"utf8")) as {project:WhiteboardProject;assets:WhiteboardAsset[];pacingBlocked:boolean;renderAuthority:boolean;previewFingerprint:string;approvalState:string};
assert.ok(preview.pacingBlocked);assert.equal(preview.renderAuthority,false);assert.equal(preview.approvalState,"unapproved-native-preview");
const project=preview.project,lib=loadLibrary(preview.assets),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
const laws=resolveQualityLaws(project.qualityProfile),tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags]));
const browser=await chromium.launch({executablePath:process.env.WB_TEST_CHROMIUM_EXECUTABLE,headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
const results=[];
try{
 for(const [i,scene]of project.scenes.entries()){
  assert.equal(scene.id,"scene-"+(i+1));
  const duration=scene.durationMs??0,prev=i?project.scenes[i-1]:null,carry=prev&&scene.board?resolveCarriedInk(prev,prev.durationMs??0,scene.board):null;
  const ev=beatSceneEvents(scene,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps}),camera=effectiveCameraKeys(scene,project.width,project.height,duration,geometry,ev,{assetTags:tags,carryRect:carryRectFor(scene,prev,geometry),laws});
  if(i)assert.ok(carry?.placements.size===1);
  const held=frameAt(project,scene,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,carry,undefined,camera);
  assert.ok([...held.draws.values()].every(p=>p===1)&&[...held.texts.values()].every(p=>p===1));assert.equal(held.hand.visible,false);
  const ctx=await browser.newContext({viewport:{width:project.width,height:project.height},deviceScaleFactor:1});
  try{
   await ctx.route("**/*",r=>r.abort());const page=await ctx.newPage();const composed=composeScene(scene,project,lib.assets,carry);await page.setContent(composed.html);
   const toolHand=lib.assets.get(handAssetIdFor("photo")),pointHand=lib.assets.get(poseHandAssetIdFor("point","photo")),restHand=lib.assets.get(poseHandAssetIdFor("rest","photo")),eraserHand=lib.assets.get(poseHandAssetIdFor("erase","photo"));assert.ok(toolHand&&pointHand&&restHand&&eraserHand);
   await setupScenePage(page,{composed,fadeKeys:new Set(),geometry,toolHand,pointHand,restHand,eraserHand,handScale:project.hand.scale,handTrembleScale:handTrembleScaleFor("photo")});
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(held,project.width,project.height))})`);
   if(process.env.WB_TEST_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.WB_TEST_SCREENSHOT_DIR}/wb-guided-route-preview-beat${i+1}.png`});
   const margins=await page.evaluate(()=>Array.from(document.querySelectorAll("text[data-managed='1']")).map(n=>{const r=n.getBoundingClientRect();return Math.min(r.left,r.top,1920-r.right,1080-r.bottom);}));
   assert.ok(margins.every(m=>m>=48));
   results.push({sceneId:scene.id,rendered:true,minLabelMargin:Math.min(...margins),complete:true,handHidden:true});
  }finally{await ctx.close();}
 }
}finally{await browser.close();}
console.log(JSON.stringify({previewFingerprint:preview.previewFingerprint,renderAuthority:false,actualNativeFrames:results}));
