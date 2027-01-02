/** Compact wire fixture → existing source/native V1 admission → actual native
 * Chromium frames. Hermetic review/geometry only, no external provider,
 * no live source, no approved illustration or timed video authority. */
import assert from "node:assert/strict";
import fs from "node:fs";
import {chromium} from "playwright";
import {makeTopicSnapshot,compileTopicEvidence} from "../src/lib/ibismuh/topic-evidence";
import {completedEvidenceSpans} from "../src/lib/ibismuh/topic-evidence-contract";
import {reviewedWhiteboardBinding} from "../src/lib/ibismuh/whiteboard/reviewed-topic-plan";
import {compileCompactReviewedIllustration,compileReviewedIllustrationProposal,type ReviewedIllustrationInputs} from "../src/lib/ibismuh/whiteboard/reviewed-illustration-director";
import {expandCompactIllustration,COMPACT_TOKENS_PER_BEAT} from "../src/lib/ibismuh/whiteboard/compact-illustration";
import {estimateInputTokens} from "../src/lib/ibismuh/spend";
import type {Scene} from "../src/lib/ibismuh/types";
import {loadLibrary,handAssetIdFor,poseHandAssetIdFor,handTrembleScaleFor} from "../src/lib/ibismuh/whiteboard/assets";
import {buildGeometry,frameAt,frameCount,resolveCarriedInk} from "../src/lib/ibismuh/whiteboard/timing";
import {beatSceneEvents} from "../src/lib/ibismuh/whiteboard/beat-plan";
import {effectiveCameraKeys,carryRectFor} from "../src/lib/ibismuh/whiteboard/camera-director";
import {resolveQualityLaws} from "../src/lib/ibismuh/whiteboard/quality-profile";
import {composeScene,framePayload,APPLY_FRAME_FN} from "../src/lib/ibismuh/whiteboard/wb-page";
import {setupScenePage} from "../src/lib/ibismuh/whiteboard/render";
import {WB_CHROMIUM_LAUNCH_ARGS} from "../src/lib/ibismuh/render-kernel/chromium";
import {compactFixture,compactEvidence} from "./fixtures/compact-whiteboard-fixtures.mts";
const actor={organizationId:"compact-vector-fixture-org",userId:"compact-vector-fixture-actor"},secret="compact-hermetic-only-"+"x".repeat(32);
let negatives=0;
type Admitted=ReturnType<typeof compileCompactReviewedIllustration>;
type PlannedFrame={sceneId:string;authoredPaths:number;effectiveStrokePaths:number;activePen:boolean;heldHandHidden:boolean;inkAndTextComplete:boolean;heldMs:number;withinPacingBudget:boolean};
type NativeReceipt=Admitted["estimates"][number]&{authoredPaths:number;effectiveStrokePaths:number;inkComplete:boolean;penVisible:boolean;heldHandHidden:boolean;minLabelMargin:number};
type Candidate={k:number;f:(typeof compactEvidence)[number];admitted:Admitted;serialized:string;legacyJSON:string;perBeat:number[];plannedFrames:PlannedFrame[]};
const receipts:{topic:string;source:string;compactBytes:number;expandedV1Bytes:number;perBeatAsciiEstimator:number[];pacingBlocked:boolean;timelines:NativeReceipt[];fixtureOnly:boolean;actualModel:boolean}[]=[],candidates:Candidate[]=[];
for(const [k,f] of compactEvidence.entries()){
 const snap=makeTopicSnapshot(f.topic,Buffer.from(JSON.stringify({query:{pages:[{ns:0,pageid:14000+k,title:f.topic,revisions:[{revid:18000+k,timestamp:"2027-01-02T00:00:00Z"}],extract:f.excerpt}]}})),actor,secret,new Date("2027-01-02T00:00:00Z"));
 const spans=completedEvidenceSpans(snap.sources[0].excerpt);
 const mapping=k===0?[0,1,1,1,2,0,2,2]:k===1?[0,1,0,0,1,1,2,2]:[0,1,0,0,1,1,1,2];
 const review=compileTopicEvidence({topic:f.topic,snapshot:snap,reviewed:true,claims:f.claims.map((text,i)=>({sourceId:snap.sources[0].id,start:spans[mapping[i]].start,end:spans[mapping[i]].end,text}))},actor,secret);
 const scenes:Scene[]=review.claims.map((claim,i)=>({id:"compact-fixture-"+(i+1),index:i+1,title:"Reviewed claim "+(i+1),narration:claim.text,visual:claim.text,camera:"zoom-in",mood:"clear",caption:"",hostInScene:false,rehook:false,sfx:"none"}));
 const heads=scenes.map(s=>({sceneId:s.id??"",version:1})),binding=reviewedWhiteboardBinding(review,scenes,heads);
 const inputs:ReviewedIllustrationInputs={review,scenes,heads,storedBindingHash:binding.reviewedBindingHash,storedSceneClaims:binding.reviewedSceneClaims,scope:{kind:"preview",startIndex:1,count:2}};
 const wire=compactFixture(k),expanded=expandCompactIllustration(wire,inputs),admitted=compileCompactReviewedIllustration(wire,inputs);
 const same=compileReviewedIllustrationProposal(expanded,inputs);
 assert.deepEqual(admitted.project,same.project);assert.deepEqual(admitted.assets,same.assets);assert.deepEqual(admitted.estimates,same.estimates);
 assert.equal(admitted.receipt.proposalHash,same.receipt.proposalHash);
 assert.equal(admitted.previewFingerprint,compileCompactReviewedIllustration(wire,inputs).previewFingerprint);
 assert.equal(admitted.renderAuthority,false);assert.equal(admitted.approvalState,"unapproved-native-preview");
 assert.deepEqual(admitted.project.scenes.map(s=>s.narration),f.claims.slice(0,2));
 assert.ok(admitted.receipt.assets.every((a,i)=>a.sourceSpan.claimId===review.claims[i].id));
 const serialized=JSON.stringify(wire),legacyJSON=JSON.stringify(expanded);
 const perBeat=wire.groups.flat().map(b=>estimateInputTokens(JSON.stringify({v:2,groups:[[b]]})));
 assert.ok(perBeat.every(n=>n<=COMPACT_TOKENS_PER_BEAT),"static output serialization estimate must fit scoped cap");
 assert.ok(Buffer.byteLength(serialized)<=Buffer.byteLength(legacyJSON)*0.5,"wire length should be at least halved for identical expanded geometry");
 const reject=(mutate:(w:typeof wire)=>void)=>{const bad=structuredClone(wire);mutate(bad);assert.throws(()=>compileCompactReviewedIllustration(bad,inputs));negatives++};
 reject(w=>w.groups[0].reverse());reject(w=>{w.groups[0].pop()});
 reject(w=>{w.groups[0][0].i=99});reject(w=>{Object.assign(w,{sourceBindingHash:"0".repeat(64)})});
 reject(w=>{Object.assign(w.groups[0][0],{claimId:review.claims[1].id})});
 reject(w=>{w.groups[0][0].s=[0,999]});reject(w=>{w.groups[0][0].s=[1,3]});
 reject(w=>{w.groups[0][0].p.push(...w.groups[0][0].p)});reject(w=>{w.groups[0][0].p[0]=["D",0,[["M",20,20],["M",40,40]]]});
 reject(w=>{w.groups[0][0].p[0]=["O",0,3,3,40]});
 reject(w=>{w.groups[0][1].p[0]=["L",0,700,500,900,550]});
 reject(w=>{w.groups[0][1].r=[0,11,0,"connection",0,5]});
 reject(w=>{w.groups[0][1].r=undefined});reject(w=>{w.groups[0][1].a[0]=[50,50]});
 reject(w=>{Object.assign(w.groups[0][0],{svg:"<svg></svg>"})});
 assert.throws(()=>compileCompactReviewedIllustration(wire,{...inputs,scope:{kind:"full"}}));negatives++;
 assert.throws(()=>compileCompactReviewedIllustration(wire,{...inputs,heads:heads.map((h,i)=>i===0?{...h,version:2}:h)}));negatives++;
 assert.throws(()=>compileCompactReviewedIllustration(wire,{...inputs,storedBindingHash:"0".repeat(64)}));negatives++;
 // Pure real native event plans run before mandatory Chromium. This is
 // frame-state evidence, not decoded pixels or a browser success claim.
 const project=admitted.project,lib=loadLibrary(admitted.assets),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
 const laws=resolveQualityLaws(project.qualityProfile),tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags]));
 const plannedFrames=project.scenes.map((scene,i)=>{
  const duration=scene.durationMs??0,prev=i?project.scenes[i-1]:null,carry=prev&&scene.board?resolveCarriedInk(prev,prev.durationMs??0,scene.board):null;
  const ev=beatSceneEvents(scene,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps}),camera=effectiveCameraKeys(scene,project.width,project.height,duration,geometry,ev,{assetTags:tags,carryRect:carryRectFor(scene,prev,geometry),laws});
  const held=frameAt(project,scene,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,carry,undefined,camera);
  const draw=ev.find(e=>e.type==="draw_path");assert.ok(draw);
  const active=frameAt(project,scene,ev,geometry,draw.startMs+draw.durationMs/2,carry,undefined,camera);
  const lastEvent=Math.max(...ev.map(e=>e.startMs+e.durationMs));
  const asset=admitted.assets[i],authored=asset.drawOrder??[],effective=lib.extracted.get(asset.id)?.paths??[];
  // Native sketch retrace is the existing renderer law; count authored subject
  // paths separately from effective retraced strokes, never disguise fan-out.
  assert.ok(authored.length>=8&&authored.length<=12&&authored.every(id=>effective.some(p=>p.id===id)));
  assert.equal(active.hand.visible,true);assert.equal(held.hand.visible,false);
  assert.ok([...held.draws.values()].every(v=>v===1)&&[...held.texts.values()].every(v=>v===1));
  assert.ok(lastEvent<=duration-600);if(i)assert.equal(carry?.placements.size,1);
  return {sceneId:scene.id,authoredPaths:authored.length,effectiveStrokePaths:effective.length,activePen:true,heldHandHidden:true,inkAndTextComplete:true,heldMs:duration-lastEvent,withinPacingBudget:admitted.estimates[i].withinPacingBudget};
 });
 candidates.push({k,f,admitted,serialized,legacyJSON,perBeat,plannedFrames});
}
console.log(JSON.stringify({compilerCases:candidates.map(c=>({topic:c.f.topic,compactBytes:Buffer.byteLength(c.serialized),expandedV1Bytes:Buffer.byteLength(c.legacyJSON),perBeatAsciiEstimator:c.perBeat,estimates:c.admitted.estimates,plannedFrames:c.plannedFrames,fixtureOnly:true})),negativeRefusals:negatives,nativeBrowserPending:true}));
const browser=await chromium.launch({executablePath:process.env.WB_TEST_CHROMIUM_EXECUTABLE,headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
try{for(const {k,f,admitted,serialized,legacyJSON,perBeat} of candidates){
 const project=admitted.project,lib=loadLibrary(admitted.assets),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
 const laws=resolveQualityLaws(project.qualityProfile),tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags]));
 const timelines:NativeReceipt[]=[];
 for(const [i,scene] of project.scenes.entries()){
  const duration=scene.durationMs??0,prev=i?project.scenes[i-1]:null,carry=prev&&scene.board?resolveCarriedInk(prev,prev.durationMs??0,scene.board):null;
  const ev=beatSceneEvents(scene,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps}),camera=effectiveCameraKeys(scene,project.width,project.height,duration,geometry,ev,{assetTags:tags,carryRect:carryRectFor(scene,prev,geometry),laws});
  if(i)assert.equal(carry?.placements.size,1);
  const held=frameAt(project,scene,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,carry,undefined,camera);
  assert.ok([...held.draws.values()].every(v=>v===1)&&[...held.texts.values()].every(v=>v===1));assert.equal(held.hand.visible,false);
  const draw=ev.find(e=>e.type==="draw_path");assert.ok(draw);
  const active=frameAt(project,scene,ev,geometry,draw.startMs+draw.durationMs/2,carry,undefined,camera);assert.equal(active.hand.visible,true);
  const ctx=await browser.newContext({viewport:{width:project.width,height:project.height},deviceScaleFactor:1});
  try{
   await ctx.route("**/*",r=>r.abort());const page=await ctx.newPage(),composed=composeScene(scene,project,lib.assets,carry);await page.setContent(composed.html);
   const toolHand=lib.assets.get(handAssetIdFor("photo")),pointHand=lib.assets.get(poseHandAssetIdFor("point","photo")),restHand=lib.assets.get(poseHandAssetIdFor("rest","photo")),eraserHand=lib.assets.get(poseHandAssetIdFor("erase","photo"));assert.ok(toolHand&&pointHand&&restHand&&eraserHand);
   await setupScenePage(page,{composed,fadeKeys:new Set(),geometry,toolHand,pointHand,restHand,eraserHand,handScale:project.hand.scale,handTrembleScale:handTrembleScaleFor("photo")});
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(active,project.width,project.height))})`);
   if(process.env.WB_TEST_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.WB_TEST_SCREENSHOT_DIR}/compact-${k+1}-beat${i+1}-pen.png`});
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(held,project.width,project.height))})`);
   if(process.env.WB_TEST_SCREENSHOT_DIR)await page.screenshot({path:`${process.env.WB_TEST_SCREENSHOT_DIR}/compact-${k+1}-beat${i+1}-held.png`});
   const labels=await page.evaluate(()=>Array.from(document.querySelectorAll("text[data-managed='1']")).map(n=>{
    const r=n.getBoundingClientRect(),node=n as SVGTextElement,clip=node.getAttribute("clip-path")??"",rect=clip?document.querySelector(clip.slice(4,-1)+" rect"):null;
    return {text:n.textContent,x:r.x,y:r.y,right:r.right,bottom:r.bottom,opacity:getComputedStyle(n).opacity,w:node.getBBox().width,clipW:Number(rect?.getAttribute("width"))};
   }));
   assert.ok(labels.every(t=>t.opacity==="1"&&t.clipW>=t.w));
   for(let a=0;a<labels.length;a++)for(let b=a+1;b<labels.length;b++){const x=labels[a],y=labels[b];assert.ok(x.right<=y.x||y.right<=x.x||x.bottom<=y.y||y.bottom<=x.y,"labels overlap");}
   const margin=Math.min(...labels.map(v=>Math.min(v.x,v.y,1920-v.right,1080-v.bottom)));assert.ok(margin>=48,"label viewport margin");
   const asset=admitted.assets[i],authored=asset.drawOrder??[],effective=lib.extracted.get(asset.id)?.paths??[];
   assert.ok(authored.length>=8&&authored.length<=12&&authored.every(id=>effective.some(p=>p.id===id)));
   timelines.push({...admitted.estimates[i],authoredPaths:authored.length,effectiveStrokePaths:effective.length,inkComplete:true,penVisible:true,heldHandHidden:true,minLabelMargin:margin});
  }finally{await ctx.close();}
 }
 receipts.push({topic:f.topic,source:f.source,compactBytes:Buffer.byteLength(serialized),expandedV1Bytes:Buffer.byteLength(legacyJSON),perBeatAsciiEstimator:perBeat,pacingBlocked:admitted.pacingBlocked,timelines,fixtureOnly:true,actualModel:false});
}}finally{await browser.close();}
const receipt={cases:receipts,negativeRefusals:negatives,actualModel:false,qualityAccepted:false};
if(process.env.WB_TEST_SCREENSHOT_DIR)fs.writeFileSync(process.env.WB_TEST_SCREENSHOT_DIR+"/compact-receipt.json",JSON.stringify(receipt,null,2));
console.log(JSON.stringify(receipt));
