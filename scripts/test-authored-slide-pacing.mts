import assert from "node:assert/strict";
import {test} from "node:test";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {proposeMeasuredPacing} from "../src/lib/ibismuh/authored-slide-pacing";
import {isAuthoredNarratedDeck,type AuthoredSlidesNarrationState} from "../src/lib/ibismuh/authored-slides-contract";
import {classicLocalSentences} from "../src/lib/ibismuh/native-classic-contract";
// #248 displayed sentence boundaries rounded to ms, not a regenerated take.
// 49.47s speech and 64s program; exact fixture row clock below.
const measuredMs=[5712,6432,7535,6595,4934,5759,5608,6896];
const texts=[
 "Ever felt the bottom of a laptop get warm? That warmth is a clue that it is working.",
 "The processor works very fast. Some of the electricity it uses becomes heat.",
 "First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.",
 "This cut-open heat pipe shows its metal wall and hollow interior. A sealed pipe carries heat.",
 "These thin metal fins give heat more surface area to move into the passing air.",
 "A small fan pushes air through the fins and out through the laptop vents, removing heat.",
 "First, use a firm flat surface. Next, keep the vents clear.",
 "Can you name the cooling path? Heat leaves the chip, travels through metal, and escapes with moving air."
];
const input={topic:"Pacing fixture",voice:"piper:en_US-joe-medium",aspect:"16:9",captions:true,
 rows:texts.map((narration,i)=>({layout:"statement",headline:"Scene "+(i+1),narration,durationMs:8000}))};
const deck=authorSlides(input).deck;assert.ok(isAuthoredNarratedDeck(deck));
const take:NonNullable<AuthoredSlidesNarrationState["narration"]>={fingerprint:"a".repeat(64),voice:deck.voice,approved:true,
 audioUrl:"/api/videos/fixture/authored-slides/narration/audio",
 receipt:{version:1,sourceHash:"b".repeat(64),durationMs:64000,sampleRate:48000,channels:2,normalization:{applied:false},silenceSpans:[],sentenceSpans:[]},
 rows:deck.rows.map((r,i)=>{const speechSamples=measuredMs[i]*48,count=classicLocalSentences(r.narration).length,n=Math.floor(speechSamples/count);
  return {sceneRef:r.sceneRef,startSample:i*384000,endSample:(i+1)*384000,speechSamples,paddedSamples:384000-speechSamples,
   sentenceSamples:Array.from({length:count},(_,j)=>{const sampleCount=j===count-1?speechSamples-n*(count-1):n;return{sourceSamples:Math.round(sampleCount*22050/48000),sampleCount};})};})
};
test("measured benchmark projection saves four seconds and balances holds; exact source stays unchanged",()=>{
 const preserved=JSON.stringify({deck,take}),p=proposeMeasuredPacing(deck,take,"fixture");assert.ok(p);
 assert.equal(p.originalMs,64000);assert.equal(p.proposedMs,60000);
 assert.equal(p.originalPaddingSamples-p.proposedPaddingSamples,192000);
 assert.equal(p.speechSamples,measuredMs.reduce((sum,ms)=>sum+ms*48,0));
 assert.ok(p.rows.every(r=>r.proposedMs<=r.originalMs&&r.proposedMs>=6000&&r.proposedMs*48>=r.speechSamples));
 assert.deepEqual(p.rows.map(r=>r.proposedMs),[7000,8000,8000,8000,7000,7000,7000,8000]);
 assert.equal(Math.max(...p.rows.map(r=>r.proposedMs-r.speechSamples/48)),2066);
 // A stricter 2065ms cap has only 59 seconds of whole-second slots available.
 assert.equal(measuredMs.reduce((sum,ms)=>sum+Math.min(8000,Math.floor((ms+2065)/1000)*1000),0),59000);
 const revised=authorSlides({...input,rows:input.rows.map((r,i)=>({...r,durationMs:p.rows[i].proposedMs}))}).deck;
 assert.notEqual(revised.fingerprint,deck.fingerprint);assert.ok(isAuthoredNarratedDeck(revised));
 assert.deepEqual(revised.rows.map(r=>r.narration),texts);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(revised)),revised);
 assert.equal(JSON.stringify({deck,take}),preserved);
});
test("reject stale source, invalid sample clocks and unsupported identity",()=>{
 assert.equal(proposeMeasuredPacing(deck,take,"other"),null);
 assert.equal(proposeMeasuredPacing(deck,{...take,receipt:{...take.receipt,durationMs:63000}},"fixture"),null);
 for(const patch of [{startSample:1},{speechSamples:385000},{paddedSamples:0},{sentenceSamples:[]},{sceneRef:"s2"}]){
  assert.equal(proposeMeasuredPacing(deck,{...take,rows:take.rows.map((r,i)=>i===0?{...r,...patch}:r)},"fixture"),null);
 }
});
test("no changes when already at supported minimum, no overrun",()=>{
 const p=proposeMeasuredPacing(deck,take,"fixture");assert.ok(p);
 const revised=authorSlides({...input,rows:input.rows.map((r,i)=>({...r,durationMs:p.rows[i].proposedMs}))}).deck;assert.ok(isAuthoredNarratedDeck(revised));
 let startSample=0;
 const nextRows=take.rows.map((r,i)=>{const endSample=startSample+revised.rows[i].durationMs*48;const v={...r,startSample,endSample,paddedSamples:endSample-startSample-r.speechSamples};startSample=endSample;return v;});
 assert.equal(proposeMeasuredPacing(revised,{...take,receipt:{...take.receipt,durationMs:60000},rows:nextRows},"fixture"),null);
});

test("short format is an explicit, immutable captioned landscape choice",()=>{
 const p=proposeMeasuredPacing(deck,take,"fixture",true);assert.ok(p);
 assert.equal(p.durationProfile,"short-narrated-v1");assert.equal(p.proposedMs,56000);
 assert.deepEqual(p.rows.map(r=>r.proposedMs),[7000,7000,8000,7000,6000,7000,6000,8000]);
 assert.equal(p.originalPaddingSamples-p.proposedPaddingSamples,384000);
 const shorter={...input,rows:input.rows.map((r,i)=>({...r,durationMs:p.rows[i].proposedMs}))};
 assert.throws(()=>authorSlides(shorter),/60–90/);
 const short=authorSlides({...shorter,durationProfile:p.durationProfile}).deck;
 assert.equal(short.version,5);assert.ok("durationProfile" in short);assert.equal(short.durationProfile,"short-narrated-v1");
 assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(short)),short);
 assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...short,durationProfile:undefined})));
 for(const change of [{aspect:"9:16"},{captions:false},{voice:undefined},{durationProfile:"unknown"}]){
  assert.throws(()=>authorSlides({...shorter,durationProfile:p.durationProfile,...change}));
 }
 assert.throws(()=>authorSlides({...shorter,durationProfile:p.durationProfile,rows:shorter.rows.map((r,i)=>i===0?{...r,durationMs:5000}:r)}),/6–12/);
 const longStandard=authorSlides(input).deck,longOptional=authorSlides({...input,durationProfile:p.durationProfile}).deck;
 assert.notEqual(longStandard.fingerprint,longOptional.fingerprint);
 // Version 10 source-guided steps preserve the profile and literal source.
 const guided=authorSlides({...shorter,durationProfile:p.durationProfile,rows:shorter.rows.map((r,i)=>i===2?{...r,layout:"steps",presentation:"guided-flow-v1",steps:["the chip gets hot","the plate carries heat","the fan moves air"]}:r)}).deck;
 assert.equal(guided.version,10);assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(guided)),guided);
});
