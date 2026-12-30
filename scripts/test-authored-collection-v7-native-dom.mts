// Prepared native DOM-only acceptance fixture. Not registered/run until exact
// Studio deps and pinned Chromium are available. No screenshots/audio/video
// or provider calls; synthetic source/authority only.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {adviseCollection} from "../src/lib/ibismuh/authored-slide-collection-advice";
import {serializeReviewedCollectionV7,adviceFingerprint} from "../src/lib/ibismuh/authored-slide-collection-v7";
import {renderReviewedCollectionV7SceneHtml} from "../src/lib/ibismuh/authored-slide-collection-v7-render";
import {slideHtml} from "../src/lib/ibismuh/slides";
import {slideFrameAt,APPLY_SLIDE_FRAME_FN} from "../src/lib/ibismuh/slides-kinetic";
import {assertCollectionDom,assertLegacyLandscapeRefusal} from "./test-authored-collection-v7-dom.mts";
const review={contentPolicy:"standard" as const,variant:0 as const,manualEdited:false,locked:false,reviewAuthorityFingerprint:"a".repeat(64)}; // synthetic stamp only
const maxHeading="The "+"h".repeat(69)+" labels";
const maxQualifier="using arrows that "+"q".repeat(30);
assert.equal(maxHeading.length,80);assert.equal(maxQualifier.length,48);
const qualifierStress=maxHeading+" a pen, a pencil and a marker "+maxQualifier+".";
const source=[
 "The source diagram labels the battery, the switch and the lamp using arrows that point to each component.",
 "The collection contains a paper card, a wooden block, a metal spoon and a plastic lid.",
 "The supplied concept has a rounded body, one clearly marked switch and a small carrying loop.",
 "The inventory sheet in the reconstruction has separate spaces for the box label, the description and the date of recording.",
 // Maximum-field stress, still literal exact authored bounds. No actual factual claim.
 "The fictional inventory sheet of the classroom model has a "+ "x".repeat(42)+", a "+ "y".repeat(42)+", a "+ "z".repeat(42)+" and a "+ "q".repeat(42)+".",
 qualifierStress,
];
const browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
let samples=0,adversarialDomControls=0;
try{
 const page=await browser.newPage();await page.route("**/*",route=>route.abort());
 for(const aspect of ["9:16","16:9"] as const)for(const captions of [false,true])for(const narration of source){
  const parent=authorSlides({topic:"Fictional card source",aspect,voice:"piper:en_US-joe-medium",captions,rows:Array.from({length:8},(_,i)=>({layout:"statement",headline:"Existing short headline",durationMs:8000,narration:i===1?narration:"Fictional unchanged scene."}))}).deck;
  const rawParent=JSON.stringify(parent);assert.deepEqual(readAuthoredSlidesDeck(rawParent),parent);
  const advice=adviseCollection({...review,narration,sourceIndex:1,totalRows:8,actualLayout:"statement"});
  assert.ok(advice);
  if(narration===qualifierStress){assert.equal(advice.heading.text,maxHeading);assert.equal(advice.heading.end-advice.heading.start,80);assert.equal(advice.qualifier?.text,maxQualifier);assert.ok(advice.qualifier);assert.equal(advice.qualifier.end-advice.qualifier.start,48);}
  const approval={selection:"reviewed-collection-card-v7" as const,expectedBaseFingerprint:parent.fingerprint,sceneRef:"s2",expectedAdviceFingerprint:adviceFingerprint(advice,narration),expectedReviewAuthorityFingerprint:review.reviewAuthorityFingerprint};
  const raw=serializeReviewedCollectionV7(rawParent,approval,review);
  // Same exact serialized candidate reopened by two consumers; this proves
  // adapter HTML identity only, NOT decoded preview/export video parity.
  const preview=renderReviewedCollectionV7SceneHtml(raw,rawParent,approval,review,"s2"),offline=renderReviewedCollectionV7SceneHtml(String(raw),rawParent,approval,review,"s2");
  assert.equal(preview.html,offline.html);assert.equal(preview.renderFingerprint,offline.renderFingerprint);
  assert.equal(preview.durationMs,8000);assert.equal(preview.camera.kind,"hold");assert.equal(preview.captions,captions);
  const legacyBefore=slideHtml(preview.spec,null,null,true,"9:16",undefined,false);
  assertLegacyLandscapeRefusal(preview.spec);
  await assertCollectionDom(page,preview.html,preview.spec,aspect,captions);
  for(const t of [0,900,1800,4000,7999]){
   const frame=slideFrameAt(preview.spec,t,preview.durationMs,preview.camera,true);assert.equal(frame.rowStates.length,preview.spec.cardLines.length);
   await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(frame)})`);
   await assertCollectionDom(page,preview.html,preview.spec,aspect,captions,false,t===7999,t);samples++;
   if(t===7999)assert.ok(frame.rowStates.every(r=>r.opacity===1));
  }
  // Deliberate red controls against computed DOM, not theoretical state:
  // clipping an ancestor, moving a card across main content, hiding a final
  // row, and deleting the version marker must each be detected.
  if(adversarialDomControls===0){
   for(const css of [".stage{overflow:hidden!important;height:1px!important}",".spec-card{position:absolute!important;left:0!important;top:0!important;width:100%!important;height:100%!important}",".spec-card .spec-line:first-child{opacity:0!important}"]){
    await page.setContent(preview.html);await page.addStyleTag({content:css});
    await assert.rejects(assertCollectionDom(page,preview.html,preview.spec,aspect,captions,false,true));adversarialDomControls++;
   }
   await page.setContent(preview.html);await page.evaluate(()=>document.body.removeAttribute("data-authored-collection"));
   await assert.rejects(assertCollectionDom(page,preview.html,preview.spec,aspect,captions,false,true));adversarialDomControls++;
  }
  assert.equal(slideHtml(preview.spec,null,null,true,"9:16",undefined,false),legacyBefore);
 }
}finally{await browser.close();}
console.log(JSON.stringify({nativeDomOnly:true,samples,adversarialDomControls,actualVideoExport:false,providerCalls:0,mediaGenerated:0}));
