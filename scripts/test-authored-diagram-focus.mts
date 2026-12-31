import assert from "node:assert/strict";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {diagramFocusEligible,type AuthoredSlideImageBinding,type AuthoredSlideInput} from "../src/lib/ibismuh/authored-slides-contract";
import {blankPersonalCreation,parsePersonalCreationInput} from "../src/lib/ibismuh/personal-creation-draft-contract";
import {matchesAuthoredSubmission} from "../src/lib/ibismuh/personal-creation-draft-submission-contract";
import {duplicateSequenceRow,type AuthoredSequenceRow} from "../src/lib/ibismuh/authored-slide-sequence";

const img:AuthoredSlideImageBinding={assetId:"photo1",fit:"contain",contentHash:"a".repeat(64),width:960,height:600,bytes:6400,licenseLabel:"Creator-owned",licenseUrl:null,sourcePageUrl:null,attributionText:"Fictional test",rightsFingerprint:"b".repeat(64)};
const img2={...img,assetId:"photo2",contentHash:"c".repeat(64)};
const bindings=new Map([["s1",img],["s3",img2]]);
const raw:{topic:string;aspect:"16:9";rows:AuthoredSlideInput[]}={topic:"Fictional diagram",aspect:"16:9",rows:[{layout:"photo",headline:"First diagram",durationMs:5000,image:{assetId:"photo1",fit:"contain"}},{layout:"steps",headline:"Check the process",durationMs:5000,steps:["Observe","Record"]},{layout:"photo",headline:"Second diagram",durationMs:5000,image:{assetId:"photo2",fit:"contain"}}]};
const oldDeck=authorSlides(raw,bindings).deck;assert.equal(oldDeck.version,3);
// Actual prior exact author/read closure on b3dba06 produced this frozen V3 hash.
assert.equal(oldDeck.fingerprint,"84269d7e6c23af288b7d8a29a97378004d9b153786eea40348c7547c02130d6d");assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(oldDeck)),oldDeck);
const chosen=structuredClone(raw);chosen.rows[0].presentation="diagram-focus-v1";chosen.rows[2].presentation="diagram-focus-v1";
const deck=authorSlides(chosen,bindings).deck;assert.equal(deck.version,8);assert.deepEqual(deck.rows.map(r=>r.presentation??null),["diagram-focus-v1",null,"diagram-focus-v1"]);assert.notEqual(deck.fingerprint,oldDeck.fingerprint);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(deck)),deck);assert.deepEqual(authorSlides(raw,bindings).deck,oldDeck);
let refusals=0;const bad=(fn:()=>unknown)=>{assert.throws(fn);refusals++;};
bad(()=>readAuthoredSlidesDeck(JSON.stringify({...deck,version:3})));
bad(()=>{const d=structuredClone(deck);delete d.rows[0].presentation;readAuthoredSlidesDeck(JSON.stringify(d));});
bad(()=>authorSlides({...chosen,aspect:"9:16"},bindings));
bad(()=>{const d=structuredClone(chosen);Object.assign(d.rows[0],{presentation:"unknown"});authorSlides(d,bindings)});
bad(()=>{const d=structuredClone(chosen);d.rows[1].presentation="diagram-focus-v1";authorSlides(d,bindings)});
bad(()=>{const d=structuredClone(chosen);d.rows[0].headline="x".repeat(45);authorSlides(d,bindings)});
bad(()=>{const d=structuredClone(chosen);d.rows[0].image={assetId:"photo1",fit:"cover"};authorSlides(d,new Map([["s1",{...img,fit:"cover"}],["s3",img2]]))});
bad(()=>authorSlides(chosen,new Map([["s1",{...img,width:320,height:600}],["s3",img2]])));
bad(()=>authorSlides({...chosen,voice:"piper:en_US-joe-medium"},bindings));
assert.equal(diagramFocusEligible({aspect:"16:9",narrated:true,layout:"photo",headline:"Short",fit:"contain",image:img}),false);
// Historical private drafts omit presentation entirely; only the exact explicit recipe is optional.
const legacyDraft=blankPersonalCreation(),legacyJson=JSON.stringify(legacyDraft);
assert.deepEqual(parsePersonalCreationInput(JSON.parse(legacyJson)),legacyDraft);
assert(legacyDraft.form.rows.every(r=>!("presentation" in r)));
for(const invalidPresentation of [null,"unknown","standard",undefined]){
 const invalidDraft=structuredClone(legacyDraft);Object.assign(invalidDraft.form.rows[0],{presentation:invalidPresentation});
 bad(()=>parsePersonalCreationInput(invalidDraft));
}
const unknownRow=structuredClone(legacyDraft);Object.assign(unknownRow.form.rows[0],{unexpected:true});bad(()=>parsePersonalCreationInput(unknownRow));
const missingRequired=structuredClone(legacyDraft);const malformed=missingRequired.form.rows[0] as Partial<typeof missingRequired.form.rows[number]>;delete malformed.headline;Object.assign(malformed,{presentation:"diagram-focus-v1"});bad(()=>parsePersonalCreationInput(missingRequired));
const draft=blankPersonalCreation();draft.form.topic=raw.topic;draft.form.aspect="16:9";
draft.form.rows=draft.form.rows.map((r,i)=>({...r,layout:chosen.rows[i].layout,headline:chosen.rows[i].headline,durationMs:5000,steps:chosen.rows[i].steps??r.steps,...(chosen.rows[i].presentation?{presentation:chosen.rows[i].presentation}:{}),pendingImage:i===0?{assetId:img.assetId,contentHash:img.contentHash}:i===2?{assetId:img2.assetId,contentHash:img2.contentHash}:null}));
const restored=parsePersonalCreationInput(JSON.parse(JSON.stringify(draft)));assert.equal(restored.form.rows[0].presentation,"diagram-focus-v1");assert(!("presentation" in restored.form.rows[1]));assert.equal(restored.form.rows[2].presentation,"diagram-focus-v1");assert.deepEqual(restored,draft);assert(matchesAuthoredSubmission(chosen,restored.form));assert(!matchesAuthoredSubmission(raw,restored.form));
const seq:AuthoredSequenceRow[]=restored.form.rows.map((r,i)=>({...r,imageBusy:false,image:i===0?{...img,previewUrl:"/fixture"}:i===2?{...img2,previewUrl:"/fixture"}:null}));
const copied=duplicateSequenceRow(seq,seq[0].key,99,false);assert.ok(copied);assert.equal(copied[1].presentation,"diagram-focus-v1");assert.equal(copied[1].image?.assetId,img.assetId);

const v9Input=structuredClone(raw);v9Input.rows[0].presentation="landscape-detail-v1";v9Input.rows[2].presentation="landscape-detail-v1";
const v9=authorSlides(v9Input,bindings).deck;assert.equal(v9.version,9);assert.equal(v9.audioMode,"silent");assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(v9)),v9);assert.notEqual(v9.fingerprint,deck.fingerprint);assert.deepEqual(authorSlides(raw,bindings).deck,oldDeck);
bad(()=>authorSlides({...v9Input,aspect:"9:16"},bindings));
bad(()=>{const d=structuredClone(v9Input);d.rows[2].presentation="diagram-focus-v1";authorSlides(d,bindings)});
bad(()=>{const d=structuredClone(v9Input);d.rows[0].presentation="portrait-detail-v1";authorSlides(d,bindings)});
bad(()=>readAuthoredSlidesDeck(JSON.stringify({...v9,version:8})));
bad(()=>readAuthoredSlidesDeck(JSON.stringify({...v9,version:7})));
bad(()=>readAuthoredSlidesDeck(JSON.stringify({...v9,audioMode:"narrated-captioned"})));
bad(()=>{const d=structuredClone(v9);delete d.rows[0].presentation;readAuthoredSlidesDeck(JSON.stringify(d));});
const portrait={...img,width:600,height:800};const mixedBindings=new Map([["s1",portrait],["s3",img2]]);
const narratedRows=Array.from({length:8},(_,i)=>i<3?{...v9Input.rows[i],durationMs:8000,narration:"Fictional source "+i+".",...(i===0?{presentation:"portrait-detail-v1" as const}:{})}:{layout:"statement" as const,headline:"Fictional scene "+i,durationMs:8000,narration:"Fictional source "+i+"."});
const narratedInput={topic:raw.topic,aspect:"16:9" as const,voice:"piper:en_US-joe-medium",captions:true,rows:narratedRows};
const v9Narrated=authorSlides(narratedInput,mixedBindings).deck;assert.equal(v9Narrated.version,9);assert.equal(v9Narrated.audioMode,"narrated-captioned");assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(v9Narrated)),v9Narrated);
bad(()=>authorSlides({...narratedInput,captions:false},mixedBindings));
bad(()=>authorSlides({...narratedInput,rows:narratedRows.slice(0,7)},mixedBindings));
const v9Draft=structuredClone(draft);v9Draft.form.rows[0].presentation="landscape-detail-v1";v9Draft.form.rows[2].presentation="landscape-detail-v1";
const restoredV9=parsePersonalCreationInput(JSON.parse(JSON.stringify(v9Draft)));assert.deepEqual(restoredV9,v9Draft);assert(matchesAuthoredSubmission(v9Input,restoredV9.form));assert(!matchesAuthoredSubmission(chosen,restoredV9.form));
console.log(JSON.stringify({version:deck.version,oldFingerprint:oldDeck.fingerprint,focusFingerprint:deck.fingerprint,refusals,scope:"source/contract only; actual native proof separate"}));
