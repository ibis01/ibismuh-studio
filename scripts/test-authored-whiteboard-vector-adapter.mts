/** Local native sample, typed hermetic art proposal only; no live inference,
 * no production storage/render, no claim of creator-approved quality. */
import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {makeTopicSnapshot,compileTopicEvidence} from "../src/lib/ibismuh/topic-evidence";
import {completedEvidenceSpans} from "../src/lib/ibismuh/topic-evidence-contract";
import {aiCallJson} from "../src/lib/ibismuh/ai";
import {compileAuthoredWhiteboardPart,assertEndpointConnection} from "../src/lib/ibismuh/whiteboard/authoring-vector-adapter";
import {loadLibrary,handAssetIdFor,poseHandAssetIdFor,handTrembleScaleFor} from "../src/lib/ibismuh/whiteboard/assets";
import {validateWhiteboardProject,type WhiteboardProject,type WhiteboardScene} from "../src/lib/ibismuh/whiteboard/storyboard";
import {buildGeometry,frameAt,resolveCarriedInk,estimateSceneInkWindowMs,estimateNarrationMs,frameCount} from "../src/lib/ibismuh/whiteboard/timing";
import {beatSceneEvents} from "../src/lib/ibismuh/whiteboard/beat-plan";
import {effectiveCameraKeys,carryRectFor} from "../src/lib/ibismuh/whiteboard/camera-director";
import {resolveQualityLaws} from "../src/lib/ibismuh/whiteboard/quality-profile";
import {composeScene,framePayload,APPLY_FRAME_FN} from "../src/lib/ibismuh/whiteboard/wb-page";
import {setupScenePage} from "../src/lib/ibismuh/whiteboard/render";
import {WB_CHROMIUM_LAUNCH_ARGS} from "../src/lib/ibismuh/render-kernel/chromium";
import {fixtures} from "./fixtures/authored-whiteboard-vector-fixtures.mts";
// Hermetic signed evidence replay, not live retrieval. Facts were separately
// researched against primary sources; fixture is not an owner review.
const scope={organizationId:"art-fixture-org",userId:"art-fixture-editor"};
const secret="local-hermetic-vector-ONLY-"+ "x".repeat(32);
const browser=await chromium.launch({executablePath:process.env.WB_TEST_CHROMIUM_EXECUTABLE,headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
const out=[];
try{for(const [k,f]of fixtures.entries()){
 const snap=makeTopicSnapshot(f.topic,Buffer.from(JSON.stringify({query:{pages:[{ns:0,pageid:k+1,title:f.topic,revisions:[{revid:1234+k,timestamp:"2027-01-02T00:00:00Z"}],extract:f.excerpt}]}})),scope,secret,new Date("2027-01-02T00:00:00Z"));
 const evidence=completedEvidenceSpans(snap.sources[0].excerpt);
 const review=compileTopicEvidence({topic:f.topic,snapshot:snap,reviewed:true,claims:f.claims.map((text,i)=>({sourceId:snap.sources[0].id,start:evidence[i].start,end:evidence[i].end,text}))},scope,secret);
 const support=(i:number,text:string)=>{const c=review.claims[i],start=c.text.indexOf(text);assert.ok(start>=0,text);return {claimId:c.id,start,end:start+text.length,text};};
 const raw={parts:f.parts.map((p,i)=>({partId:"part-"+(i+1),subject:p.subject,action:p.action,support:support(i,p.phrase),definition:p.definition})),labels:f.parts.map((p,i)=>p.labels.map(([text,x,y],j)=>({id:"label-"+j,support:support(i,text),x,y,size:38})))};
 let calls=0;
 const compiled=await aiCallJson("llm","hermetic original typed vector proposals",async()=>{calls++;return JSON.stringify(raw);},{validate:parsed=>{
  const d=parsed as unknown as typeof raw;assert.equal(d.parts.length,2);assert.equal(d.labels.length,2);
  return d.parts.map((p,i)=>compileAuthoredWhiteboardPart(p,review,d.labels[i]));
 },retry:{attempts:1},call:async(_service,_label,fn)=>fn()});
 assert.equal(calls,1);
 const repeat=raw.parts.map((p,i)=>compileAuthoredWhiteboardPart(p,review,raw.labels[i]));
 assert.deepEqual(repeat.map(x=>x.drawable.fingerprint),compiled.map(x=>x.drawable.fingerprint));
 const bad=structuredClone(raw.parts[0]);bad.support.text="invented";assert.throws(()=>compileAuthoredWhiteboardPart(bad,review),/source phrase/);
 const badSvg=structuredClone(raw.parts[0]);Object.assign(badSvg.definition.root,{html:"<script>bad</script>"});assert.throws(()=>compileAuthoredWhiteboardPart(badSvg,review),/invalid vector group/);
 const conn=compiled[1].drawable.paths.find(x=>x.id===compiled[1].pathIdentity.find(x=>x.nodeId===(k===2?"connection":"magnify"))?.pathId);
 assert.ok(conn);assertEndpointConnection(conn,compiled[0].anchors[0].position,compiled[1].anchors[0].position);
 assert.throws(()=>assertEndpointConnection(conn,compiled[0].anchors[0].position,[compiled[1].anchors[0].position[0]+25,compiled[1].anchors[0].position[1]]),/disconnected/);
 const lib=loadLibrary(compiled.map(x=>x.asset)),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
 const scenes:WhiteboardScene[]=compiled.map((p,i)=>{
  const sc:WhiteboardScene={id:"scene-"+(i+1),narration:review.claims[i].text,background:"#ffffff",placements:[{assetId:p.asset.id,placementId:p.partId,placement:{x:160,y:130,scale:1,rotateDeg:0},order:0}],animations:[],holdMs:1200,camera:[{cx:960,cy:540,scale:1,startMs:0,durationMs:0}],...(i?{board:{mode:"continuous" as const,exit:"keep" as const,carryPlacements:[compiled[0].partId]}}:{})};
  sc.durationMs=Math.round(Math.max(estimateNarrationMs(sc.narration)+1200,estimateSceneInkWindowMs(sc,geometry))+300);
  return sc;
 });
 const candidate:WhiteboardProject={title:f.topic,width:1920,height:1080,fps:24,qualityProfile:"whiteboard-wb03b-directed-v1",hand:{style:"photo",scale:1.8},scenes};
 const checked=validateWhiteboardProject(candidate,lib.libraryIndex);assert.ok(checked.project,checked.errors.join(";"));const project=checked.project;
 const laws=resolveQualityLaws(project.qualityProfile),tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags]));
 const timings=[];
 for(const [i,scene]of project.scenes.entries()){
  const duration=scene.durationMs;assert.ok(duration);
  const prev=i?project.scenes[i-1]:null,carry=prev&&scene.board?resolveCarriedInk(prev,prev.durationMs??0,scene.board):null;
  const ev=beatSceneEvents(scene,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps});
  const camera=effectiveCameraKeys(scene,project.width,project.height,duration,geometry,ev,{assetTags:tags,carryRect:carryRectFor(scene,prev,geometry),laws});
  if(i){assert.ok(carry?.placements.size===1);assert.ok(ev.every(e=>e.assetId!==compiled[0].asset.id));}
  const held=frameAt(project,scene,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,carry,undefined,camera);
  const inkComplete=[...held.draws.values()].every(p=>p===1)&&[...held.texts.values()].every(p=>p===1);
  const visibleHand=held.hand.visible;
  const lastEvent=Math.max(...ev.map(e=>e.startMs+e.durationMs));
  assert.ok(inkComplete,"every native event must complete by final delivered frame");
  assert.equal(visibleHand,false,"marker must exit by final delivered frame");
  assert.ok(lastEvent<=duration-600,"reading hold too short");
  assert.ok(duration<=1.5*estimateNarrationMs(scene.narration)+1800,"estimated pacing budget exceeded");
  const drawing=ev.find(e=>e.type==="draw_path");assert.ok(drawing);
  const active=frameAt(project,scene,ev,geometry,drawing.startMs+drawing.durationMs/2,carry,undefined,camera);
  assert.ok(active.hand.visible,"actual pen-down draw must show marker");
  const ctx=await browser.newContext({viewport:{width:project.width,height:project.height},deviceScaleFactor:1});
  try{
   await ctx.route("**/*",r=>r.abort());const page=await ctx.newPage();const composed=composeScene(scene,project,lib.assets,carry);await page.setContent(composed.html);
   const toolHand=lib.assets.get(handAssetIdFor("photo")),pointHand=lib.assets.get(poseHandAssetIdFor("point","photo")),restHand=lib.assets.get(poseHandAssetIdFor("rest","photo")),eraserHand=lib.assets.get(poseHandAssetIdFor("erase","photo"));assert.ok(toolHand&&pointHand&&restHand&&eraserHand);
   await setupScenePage(page,{composed,fadeKeys:new Set(),geometry,toolHand,pointHand,restHand,eraserHand,handScale:project.hand.scale,handTrembleScale:handTrembleScaleFor("photo")});
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(held,project.width,project.height))})`);
   if(process.env.WB_TEST_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.WB_TEST_SCREENSHOT_DIR}/wb-art-topic${k+1}-beat${i+1}.png`});
   const checkLabels=await page.evaluate(()=>Array.from(document.querySelectorAll("text[data-managed='1']")).map(n=>{
     const r=n.getBoundingClientRect(),node=n as SVGTextElement,clip=node.getAttribute("clip-path")??"",rect=clip?document.querySelector(clip.slice(4,-1)+" rect"):null;
     return {text:n.textContent,x:r.x,y:r.y,right:r.right,bottom:r.bottom,opacity:getComputedStyle(n).opacity,w:node.getBBox().width,clipW:Number(rect?.getAttribute("width"))};
   }));
   assert.ok(checkLabels.every(t=>t.opacity==="1"&&t.clipW>=t.w),"complete native label wipe/glyph");
   for(let a=0;a<checkLabels.length;a++)for(let b=a+1;b<checkLabels.length;b++){
     const x=checkLabels[a],y=checkLabels[b];
     assert.ok(x.right<=y.x||y.right<=x.x||x.bottom<=y.y||y.bottom<=x.y,"native labels overlap");
   }
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(active,project.width,project.height))})`);
   if(process.env.WB_TEST_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.WB_TEST_SCREENSHOT_DIR}/wb-art-drawing-topic${k+1}-beat${i+1}.png`});
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(held,project.width,project.height))})`);
   const margins=await page.evaluate(()=>Array.from(document.querySelectorAll("text[data-managed='1']")).map(n=>{const r=n.getBoundingClientRect();return Math.min(r.left,r.top,1920-r.right,1080-r.bottom);}));
   assert.ok(margins.every(m=>m>=48),"native labels must remain within safe viewport");
   timings.push({claimId:review.claims[i].id,durationMs:duration,estimatedSpeechMs:estimateNarrationMs(scene.narration),lastEvent,inkComplete,visibleHand,minLabelMargin:Math.min(...margins),withinPacingBudget:duration<=1.5*estimateNarrationMs(scene.narration)+1800&&lastEvent<=duration,paths:compiled[i].drawable.paths.length});
  }finally{await ctx.close();}
 }
 out.push({topic:f.topic,source:f.source,compilerReceipt:compiled.map(p=>({partId:p.partId,contentHash:p.contentHash,drawableHash:p.drawable.fingerprint,strokeHash:p.compiled.fingerprint,paths:p.drawable.paths.length})),timings,notes:"Native rendered two-beat sample of a three-claim hermetic review; manual typed fixture; no automatic art model or owner approval, no measured speech."});
}}finally{await browser.close();}
if(process.env.WB_TEST_SCREENSHOT_DIR)fs.writeFileSync(process.env.WB_TEST_SCREENSHOT_DIR+"/wb-authored-art-prototype-result.json",JSON.stringify(out,null,2));console.log(JSON.stringify(out));
