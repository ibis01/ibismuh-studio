// Source acceptance fixture prepared for exact current Studio dependencies.
// No provider, media generation, DB, user data, or model dispatch.
import assert from "node:assert/strict";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {adviseCollection} from "../src/lib/ibismuh/authored-slide-collection-advice";
import {authorReviewedCollectionV7,readReviewedCollectionV7,serializeReviewedCollectionV7,adviceFingerprint} from "../src/lib/ibismuh/authored-slide-collection-v7";
import type {AuthoredSlideImageBinding,AuthoredSlideMusicTrackBinding} from "../src/lib/ibismuh/authored-slides-contract";
const qualifier="The source diagram labels the battery, the switch and the lamp using arrows that point to each component.";
const cases=[qualifier,"The collection contains a paper card, a wooden block, a metal spoon and a plastic lid.","The supplied concept has a rounded body, one clearly marked switch and a small carrying loop.","The inventory sheet in the reconstruction has separate spaces for the box label, the description and the date of recording."];
const review={contentPolicy:"standard" as const,variant:0 as const,manualEdited:false,locked:false,reviewAuthorityFingerprint:"a".repeat(64)}; // fixture-only synthetic stamp, not actual server approval
const rows=(n:string)=>Array.from({length:8},(_,i)=>({layout:"statement",headline:"Existing short headline",durationMs:8000,narration:i===1?n:"This is a fictional preserved scene."}));
let positives=0,refused=0;
for(const aspect of ["9:16","16:9"] as const)for(const captions of [false,true])for(const narration of cases){
 const parent=authorSlides({topic:"Fictional collection source",aspect,voice:"piper:en_US-joe-medium",captions,rows:rows(narration)}).deck;
 assert.equal(parent.version,captions?5:4);
 const rawParent=JSON.stringify(parent);assert.deepEqual(readAuthoredSlidesDeck(rawParent),parent);
 const advice=adviseCollection({...review,narration,sourceIndex:1,totalRows:8,actualLayout:"statement"});
 assert.ok(advice);
 const approval={selection:"reviewed-collection-card-v7" as const,expectedBaseFingerprint:parent.fingerprint,sceneRef:"s2",expectedAdviceFingerprint:adviceFingerprint(advice,narration),expectedReviewAuthorityFingerprint:review.reviewAuthorityFingerprint};
 const v7=authorReviewedCollectionV7(rawParent,approval,review),raw=serializeReviewedCollectionV7(rawParent,approval,review);
 assert.equal(v7.version,7);assert.equal(v7.sourceDeckFingerprint,parent.fingerprint);assert.notEqual(v7.fingerprint,parent.fingerprint);
 assert.equal(v7.rows[1].spec.headline,advice.heading.text);assert.equal(v7.rows[1].spec.footer,advice.qualifier?.text??null);
 assert.deepEqual(v7.rows[1].spec.cardLines,advice.items.map(x=>({big:x.text,small:null})));assert.equal(v7.rows[1].spec.layout,"card");
 assert.equal(v7.aspect,aspect);assert.equal(v7.captionMode,captions?"burned":"clean");
 assert.deepEqual(v7.rows.map(r=>r.narration),parent.rows.map(r=>"narration" in r?r.narration:null));
 assert.deepEqual(v7.rows.map(r=>r.durationMs),parent.rows.map(r=>r.durationMs));assert.deepEqual(v7.rows.filter(r=>r.sceneRef!=="s2"),parent.rows.filter(r=>r.sceneRef!=="s2"));
 assert.equal(raw,JSON.stringify(v7));assert.deepEqual(readReviewedCollectionV7(raw,rawParent,approval,review),v7);
 assert.throws(()=>readAuthoredSlidesDeck(raw)); // old reader not silently widened
 assert.equal(JSON.stringify(readAuthoredSlidesDeck(rawParent)),rawParent);
 for(const bad of [
  JSON.stringify({...v7,unknown:true}),raw+"\n",
  JSON.stringify({...v7,fingerprint:"b".repeat(64)}),
  JSON.stringify({...v7,rows:v7.rows.map((r,i)=>i===1?{...r,spec:{...r.spec,headline:"Unrelated headline"}}:r)}),
  JSON.stringify({...v7,rows:v7.rows.map((r,i)=>i===1?{...r,spec:{...r.spec,footer:"truncated"}}:r)}),
  JSON.stringify({...v7,rows:v7.rows.map((r,i)=>i===1?{...r,narration:r.narration+" changed"}:r)}),
  JSON.stringify({...v7,rows:v7.rows.map((r,i)=>i===0?{...r,durationMs:9000}:r)})
 ]){assert.throws(()=>readReviewedCollectionV7(bad,rawParent,approval,review));refused++;}
 assert.throws(()=>authorReviewedCollectionV7(rawParent,{...approval,expectedBaseFingerprint:"b".repeat(64)},review));refused++;
 assert.throws(()=>authorReviewedCollectionV7(rawParent,{...approval,expectedAdviceFingerprint:"b".repeat(64)},review));refused++;
 assert.throws(()=>authorReviewedCollectionV7(rawParent,{...approval,sceneRef:"s1"},review));refused++;
 assert.throws(()=>authorReviewedCollectionV7(rawParent,approval,{...review,reviewAuthorityFingerprint:"b".repeat(64)}));refused++;
 assert.throws(()=>authorReviewedCollectionV7(rawParent,approval,{...review,locked:true}));refused++;
 positives++;
}
// Historical shapes actually produced/read by the existing authoring code,
// including fictional image/music metadata only (no bytes or providers).
const silent=Array.from({length:3},()=>({layout:"statement",headline:"Fictional",durationMs:3000}));
const image:AuthoredSlideImageBinding={assetId:"fictional",fit:"contain",contentHash:"1".repeat(64),width:100,height:100,bytes:100,licenseLabel:"CC0",licenseUrl:null,sourcePageUrl:null,attributionText:"Fictional fixture",rightsFingerprint:"2".repeat(64)};
const imageRows=[{...silent[0],layout:"photo",image:{assetId:image.assetId,fit:"contain"}},...silent.slice(1)];
const music:AuthoredSlideMusicTrackBinding={trackId:"om-"+"3".repeat(64),trackHash:"4".repeat(64),rightsFingerprint:"5".repeat(64),name:"Fictional metadata only",licenseType:"Ibismuh Studio Original",licenseUrl:null,attributionText:null,sourceSamples:64*48000};
const historical=[
 authorSlides({topic:"Old V1",rows:silent}).deck,
 authorSlides({topic:"Old V2",aspect:"16:9",rows:silent}).deck,
 authorSlides({topic:"Old V3",rows:imageRows},new Map([["s1",image]])).deck,
 authorSlides({topic:"Old V4",voice:"piper:en_US-joe-medium",rows:rows(qualifier)}).deck,
 authorSlides({topic:"Old V5",voice:"piper:en_US-joe-medium",captions:true,rows:rows(qualifier)}).deck,
 authorSlides({topic:"Old V6",voice:"piper:en_US-joe-medium",rows:rows(qualifier),music:{trackId:music.trackId,gain:.1,fadeInSec:1,fadeOutSec:1,duckIntensity:"standard"}},new Map(),music).deck,
];
assert.deepEqual(historical.map(d=>d.version),[1,2,3,4,5,6]);
for(const old of historical){
 const raw=JSON.stringify(old);assert.equal(JSON.stringify(readAuthoredSlidesDeck(raw)),raw);
 if(old.version!==4&&old.version!==5){assert.throws(()=>authorReviewedCollectionV7(raw,{selection:"reviewed-collection-card-v7",expectedBaseFingerprint:old.fingerprint,sceneRef:"s2",expectedAdviceFingerprint:"0".repeat(64),expectedReviewAuthorityFingerprint:review.reviewAuthorityFingerprint},review));refused++;}
 assert.equal(JSON.stringify(old),raw);
}
console.log(JSON.stringify({actualSourceFixture:true,positives,refused,historicalVersions:historical.map(d=>d.version),providerCalls:0,mediaGenerated:0}));
