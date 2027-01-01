import assert from "node:assert/strict";
import {test} from "node:test";
import {suggestBookends,applyBookendChoice,type BookendContext,type BookendRow} from "../src/lib/ibismuh/authored-slide-bookends";
import {composeReviewedPhotoSequence} from "../src/lib/ibismuh/authored-slide-editorial-sequence";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import type {AuthoredSlideImageBinding,AuthoredSlideAssetDTO} from "../src/lib/ibismuh/authored-slides-contract";

const cfg:BookendContext={aspect:"16:9",narrated:true,captions:true,music:false};
const img=(id:string,hash:string,width=1373,height=932):AuthoredSlideAssetDTO=>({assetId:id,contentHash:hash.repeat(64),width,height,bytes:123,licenseLabel:"Creator owned",licenseUrl:null,sourcePageUrl:null,attributionText:"Fixture",previewUrl:"/api/media-assets/"+id+"?authored=1"});
const make=(key:number,headline:string,narration:string,patch:Partial<BookendRow>={}):BookendRow=>({key,layout:"statement",headline,narration,durationMs:8000,image:null,imageBusy:false,fit:"contain",steps:["","",""],...patch});
const photo=(key:number,headline:string,narration:string,image:AuthoredSlideAssetDTO)=>make(key,headline,narration,{layout:"photo",image,presentation:image.width<image.height?"portrait-detail-v1":"landscape-detail-v1"});
const base=()=>[
 make(1,"Why does your laptop get warm?","Ever felt the bottom of a laptop get warm? That warmth is a clue that it is working."),
 photo(2,"The chip makes heat","The processor works very fast. Some of the electricity it uses becomes heat.",img("cpu","a",1200,1600)),
 make(3,"Heat follows a path","First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air."),
 photo(4,"Heat travels through a pipe","This cut-open heat pipe shows its metal wall and hollow interior. A sealed pipe carries heat.",img("pipe","b")),
 photo(5,"Cooling fins release heat","These thin metal fins give heat more surface area to move into the passing air.",img("vent","c",1600,954)),
 photo(6,"The fan moves warm air out","A small fan pushes air through the fins and out through the laptop vents, removing heat.",img("fan","d",1200,1600)),
 make(7,"Let air flow freely","First, use a firm flat surface. Next, keep the vents clear."),
 make(8,"Chip → metal → air","Can you name the cooling path? Heat leaves the chip, travels through metal, and escapes with moving air.")
];
test("V11 benchmark: candidate opener and concise source-only recap, no mutation or new narration",()=>{
 const rows=base(),before=JSON.stringify(rows),choices=suggestBookends(rows,cfg);
 const opening=choices.find(x=>x.kind==="photo"&&x.targetKey===1);assert.ok(opening&&opening.kind==="photo");assert.equal(opening.sourceKey,6);assert.deepEqual(opening.terms,["warm","laptop"]);assert.equal(opening.role,"portrait-detail-v1");
 const recap=choices.find(x=>x.kind==="recap");assert.ok(recap&&recap.kind==="recap");assert.deepEqual(recap.steps,["Chip","metal","air"]);assert.equal(recap.headline,"Can you name the cooling path?");
 const withOpening=applyBookendChoice(rows,cfg,opening.id);assert.ok(withOpening);assert.equal(withOpening[0].layout,"photo");assert.deepEqual(withOpening[0].image,rows[5].image);assert.equal(withOpening[0].photoSignal,undefined);
 const withRecap=applyBookendChoice(withOpening,cfg,recap.id);assert.ok(withRecap);assert.equal(withRecap[7].layout,"steps");assert.deepEqual(withRecap[7].steps,recap.steps);
 for(const [i,r] of rows.entries()){assert.equal(withRecap[i].narration,r.narration);assert.equal(withRecap[i].durationMs,r.durationMs);if(i!==0&&i!==7)assert.equal(withRecap[i],r);}
 assert.equal(JSON.stringify(rows),before);assert.equal(suggestBookends(withRecap,cfg).length,0);
});
test("current exact source only, no stale target, reordered, replaced photo, wrong role, off-format or busy suggestions",()=>{
 const rows=base(),opening=suggestBookends(rows,cfg).find(x=>x.kind==="photo"&&x.targetKey===1);assert.ok(opening);
 for(const changed of [
   rows.map(r=>r.key===1?{...r,narration:r.narration+" Changed."}:r),
   rows.map(r=>r.key===6?{...r,image:img("fan","e",1200,1600)}:r),
   rows.map(r=>r.key===6?{...r,image:img("fan","d",1201,1600)}:r),
   rows.map(r=>r.key===6?{...r,pendingImage:{assetId:"fan",contentHash:"d".repeat(64)}}:r),
   rows.map(r=>r.key===6?{...r,imageBusy:true}:r),
   [rows[1],rows[0],...rows.slice(2)],
   rows.map(r=>r.key===6?{...r,fit:"cover" as const}:r),
   rows.map(r=>r.key===2?{...r,image:rows[5].image}:r)
 ]) assert.equal(applyBookendChoice(changed,cfg,opening.id),null);
 for(const c of [{...cfg,aspect:"9:16" as const},{...cfg,captions:false},{...cfg,music:true},{...cfg,narrated:false}])assert.deepEqual(suggestBookends(rows,c),[]);
 assert.deepEqual(suggestBookends(rows.map(r=>r.key===3?{...r,presentation:"diagram-focus-v1" as const}:r),cfg),[]);
});
test("recap only literal unique ordered answer; refuse negation, duplicate, absent or reversed labels",()=>{
 const rows=base();
 for(const [headline,narration] of [
   ["Chip → metal → air","Can you name the cooling path? Heat leaves the metal, travels through chip, and escapes with air."],
   ["Chip → metal → air","Can you name the cooling path? Heat does not leave the chip, travels through metal and air."],
   ["Chip → metal → air","Can you name the cooling path? Heat leaves the chip, travels through metal, returns to the chip, then air."],
   ["Chip → metal → invented","Can you name the cooling path? Heat leaves the chip and travels through metal."],
   ["Chip → metal → air","Heat leaves the chip, travels through metal and escapes with air."],
   ["Chip → metal → air","Can you name the cooling path? Does heat leave the chip, then metal and air?"]
 ]){
   const choices=suggestBookends(rows.map(r=>r.key===8?{...r,headline,narration}:r),cfg);assert.equal(choices.some(x=>x.kind==="recap"),false);
 }
});
test("photo suggestions omit non-matching, cropped, unsupported, or adjacent duplicate evidence",()=>{
 const rows=base().map(r=>r.key===6?{...r,headline:"Unrelated subject",narration:"A different subject is described."}:r);
 assert.equal(suggestBookends(rows,cfg).some(x=>x.kind==="photo"&&x.targetKey===1),false);
 const unsafe=base().map(r=>r.key===6&&r.image?{...r,image:{...r.image,previewUrl:"https://example.test/file.png"}}:r);
 assert.equal(suggestBookends(unsafe,cfg).some(x=>x.kind==="photo"&&x.targetKey===1),false);
});

test("one real authored source compiler accepts both explicit bookends and keeps the normal immutable format",()=>{
 const rows=base(),choices=suggestBookends(rows,cfg),opening=choices.find(c=>c.kind==="photo"&&c.targetKey===1),recap=choices.find(c=>c.kind==="recap");
 assert.ok(opening&&recap);const photoRows=applyBookendChoice(rows,cfg,opening.id);assert.ok(photoRows);const selected=applyBookendChoice(photoRows,cfg,recap.id);assert.ok(selected);
 const bindings=new Map<string,AuthoredSlideImageBinding>();
 const payload=selected.map((r,i)=>{
   if(r.image){const {previewUrl,...asset}=r.image;void previewUrl;bindings.set("s"+(i+1),{...asset,fit:r.fit,rightsFingerprint:"f".repeat(64)});}
   return {layout:r.layout,headline:r.headline,narration:r.narration,durationMs:r.durationMs,...(r.image?{image:{assetId:r.image.assetId,fit:r.fit}}:{}),...(r.presentation?{presentation:r.presentation}:{}),...(r.layout==="steps"?{steps:r.steps}:{})};
 });
 const result=authorSlides({topic:"Laptop cooling",aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,rows:payload},bindings);
 const deck=readAuthoredSlidesDeck(JSON.stringify(result.deck));assert.ok(deck.version===9&&deck.audioMode==="narrated-captioned");
 assert.equal(deck.rows[0].image?.assetId,"fan");assert.equal(deck.rows[0].presentation,"portrait-detail-v1");
 assert.equal(deck.rows[7].spec.layout,"steps");assert.deepEqual(deck.rows[7].spec.steps.map(s=>s.label),["Chip","metal","air"]);
 assert.deepEqual(deck.rows.map(r=>r.narration),rows.map(r=>r.narration));assert.equal(deck.rows.reduce((n,r)=>n+r.durationMs,0),64000);
 // The browser suggestion never supplies authority: no actual bindings means refusal.
 assert.throws(()=>authorSlides({topic:"Laptop cooling",aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,rows:payload},new Map()));
});


test("reference composition applies a varied cinematic rhythm to reviewed source photos across unrelated subjects",()=>{
 for(const topic of ["Water cycle","Repair workshop","Bread making"]){
  const rows=Array.from({length:8},(_,i)=>make(i+1,`${topic} scene ${i+1}`,`This is the supplied source passage for ${topic}, scene ${i+1}.`,i===2||i===5?{}:{layout:"photo",image:img(`asset-${i}`,String(i+1),i===4?1200:1500,i===4?1600:1000)}));
  const before=JSON.stringify(rows),proposal=composeReviewedPhotoSequence(rows,cfg);assert.ok(proposal);assert.equal(proposal.changed,6);assert.equal(proposal.captionAppearance,"cinema-dark-v1");
  assert.deepEqual(proposal.rows.map(r=>r.presentation),["landscape-feature-v2","landscape-detail-v1",undefined,"landscape-feature-v2","portrait-detail-v1",undefined,"landscape-feature-v2","landscape-feature-v2"]);
  assert.equal(JSON.stringify(rows),before);assert.equal(composeReviewedPhotoSequence(proposal.rows,cfg),null);
  const bindings=new Map<string,AuthoredSlideImageBinding>();
  const payload=proposal.rows.map((r,i)=>{if(r.image){const {previewUrl,...a}=r.image;void previewUrl;bindings.set(`s${i+1}`,{...a,fit:r.fit,rightsFingerprint:"f".repeat(64)});}return {layout:r.layout,headline:r.headline,narration:r.narration,durationMs:r.durationMs,...(r.image?{image:{assetId:r.image.assetId,fit:r.fit}}:{}),...(r.presentation?{presentation:r.presentation}:{})};});
  const result=authorSlides({topic,aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,captionAppearance:proposal.captionAppearance,captionProfile:"balanced-readable-v1",rows:payload},bindings);
  const deck=readAuthoredSlidesDeck(JSON.stringify(result.deck));assert.ok(deck.version===9&&deck.audioMode==="narrated-captioned");assert.equal(deck.captionAppearance,"cinema-dark-v1");assert.equal(deck.captionProfile,"balanced-readable-v1");
  assert.deepEqual(deck.rows.map(r=>r.narration),rows.map(r=>r.narration));assert.deepEqual(deck.rows.map(r=>r.durationMs),rows.map(r=>r.durationMs));
  assert.deepEqual(deck.rows.map(r=>r.image?.assetId),rows.map(r=>r.image?.assetId));
  assert.throws(()=>authorSlides({topic,aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,captionAppearance:proposal.captionAppearance,rows:payload},new Map()));
 }
});
test("composition refuses unsupported context and leaves crop, existing editorial choices and source unchanged",()=>{
 const rows:BookendRow[]=base().map(r=>({...r,presentation:undefined}));
 const source=rows[1];assert.ok(source.image);rows[1]={...source,presentation:"portrait-detail-v1"};
 rows[3]={...rows[3],fit:"cover"};rows[4]={...rows[4],headline:"A very long title that should be edited by the person and never silently rewritten"};
 const proposal=composeReviewedPhotoSequence(rows,cfg);assert.ok(proposal);assert.equal(proposal.changed,1);for(const i of [0,1,2,3,4,6,7])assert.equal(proposal.rows[i],rows[i]);
 assert.equal(proposal.rows[5].image,rows[5].image);assert.equal(proposal.rows[5].narration,rows[5].narration);
 for(const c of [{...cfg,aspect:"9:16" as const},{...cfg,captions:false},{...cfg,narrated:false},{...cfg,music:true}])assert.equal(composeReviewedPhotoSequence(rows,c),null);
 assert.equal(composeReviewedPhotoSequence(rows.map((r,i)=>i===0?{...r,imageBusy:true}:r),cfg),null);
 assert.equal(composeReviewedPhotoSequence(rows.map((r,i)=>i===0?{...r,pendingImage:{assetId:"stale",contentHash:"a".repeat(64)}}:r),cfg),null);
});
