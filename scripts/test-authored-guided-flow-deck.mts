// Actual existing authored deck and FFmpeg-converted synthetic PCM sample
// receipts. No model, speech, rendered video, production data or approval.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {isAuthoredCaptionedDeck} from "../src/lib/ibismuh/authored-slides-contract";
import {assembleAuthoredNarration} from "../src/lib/ibismuh/authored-slide-narration";
import {compileAuthoredSlideCaptions} from "../src/lib/ibismuh/authored-slide-caption-contract";
import {compileGuidedDeckPlans,inspectGuidedDeckSelection} from "../src/lib/ibismuh/authored-guided-flow-deck";
import {pcmToWav} from "../src/lib/ibismuh/wav";
import {sha256HexBytes} from "../src/lib/ibismuh/canonical";
const root=await fs.mkdtemp(path.join(os.tmpdir(),"guided-deck-test-"));
const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"],narration="The chip gets hot. A metal plate carries heat. The cooling system releases heat.";
const rows=Array.from({length:8},(_,i)=>i===1||i===4?{layout:"steps",headline:"Heat travels through the laptop",durationMs:8000,narration,steps:labels}:{layout:"statement",headline:"Fictional example",durationMs:8000,narration:"A fictional statement."});
const body={topic:"Fictional guided process",voice:"piper:en_US-joe-medium",aspect:"16:9",captions:true,rows};
const deck=authorSlides(body).deck;assert.ok(isAuthoredCaptionedDeck(deck));assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(deck)),deck);
const snapshot=JSON.stringify(deck);
assert.deepEqual(inspectGuidedDeckSelection(deck,["s5","s2"]),{ok:true,sceneRefs:["s2","s5"]});
assert.equal(inspectGuidedDeckSelection(deck,["s1"]).ok,false);assert.equal(inspectGuidedDeckSelection(deck,["s2","s2"]).ok,false);
assert.equal(inspectGuidedDeckSelection(deck,["s9"]).ok,false);
const ambiguous=authorSlides({...body,rows:rows.map((r,i)=>i===1?{...r,narration:"The chip gets hot and a metal plate carries heat; the cooling system releases heat."}:r)}).deck;
assert.equal(inspectGuidedDeckSelection(ambiguous,["s2"]).ok,false);
const badOrder=authorSlides({...body,rows:rows.map((r,i)=>i===1?{...r,steps:[labels[1],labels[0],labels[2]]}:r)}).deck;
assert.equal(inspectGuidedDeckSelection(badOrder,["s2"]).ok,false);
assert.equal(inspectGuidedDeckSelection(authorSlides({...body,aspect:"9:16"}).deck,["s2"]).ok,false);
const pcm=(ms:number)=>{const rate=22050,samples=Math.round(rate*ms/1000),out=Buffer.alloc(samples*2);for(let n=0;n<samples;n++)out.writeInt16LE(n%2?500:-500,n*2);return {wav:pcmToWav(out,rate,1,16),sampleRate:rate,channels:1,durationMs:ms};};
try{
 const parts=rows.flatMap((_,i)=>i===1||i===4?[pcm(2000),pcm(2200),pcm(2300)]:[pcm(4500)]);
 const made=await assembleAuthoredNarration(deck,parts,root,async()=>{});
 const captions=compileAuthoredSlideCaptions(deck,made.rows,made.receipt);
 assert.equal(made.receipt.sourceHash,sha256HexBytes(made.wav));
 const approved={deckFingerprint:deck.fingerprint,fingerprint:"a".repeat(64),receipt:made.receipt,rows:made.rows,source:{sha256:made.receipt.sourceHash,samples:64000*48},captions};
 const plans=compileGuidedDeckPlans(deck,["s5","s2"],approved);assert.ok(plans.ok);
 assert.equal(Object.keys(plans.plans).join(","),"s2,s5");
 assert.deepEqual(plans.plans.s2,plans.plans.s5);
 assert.deepEqual(plans.plans.s2.beats.map(x=>[x.startMs,x.endMs]),[[0,2000],[2000,4200],[4200,6500]]);
 assert.deepEqual(compileGuidedDeckPlans(deck,["s2","s5"],approved),plans);
 assert.equal(compileGuidedDeckPlans(deck,["s2"],{...approved,deckFingerprint:"b".repeat(64)}).ok,false);
 assert.equal(compileGuidedDeckPlans(deck,["s2"],{...approved,captions:{fingerprint:"b".repeat(64)}}).ok,false);
 assert.equal(compileGuidedDeckPlans(deck,["s2"],{...approved,receipt:{...made.receipt,narrationTextHash:"b".repeat(64)}}).ok,false);
 assert.equal(compileGuidedDeckPlans(deck,["s2"],{...approved,source:{...approved.source,sha256:"b".repeat(64)}}).ok,false);
 assert.equal(compileGuidedDeckPlans(deck,["s2"],{...approved,rows:made.rows.map((r,i)=>i===0?{...r,startSample:48}:r)}).ok,false);
 assert.equal(JSON.stringify(deck),snapshot);
 console.log(JSON.stringify({passed:true,normalAuthoredDeck:deck.version,convertedPcmFixture:true,actualSpeech:false,explicitScenes:Object.keys(plans.plans),measuredLocalBeats:plans.plans.s2.beats.map(x=>[x.startMs,x.endMs]),staleBindingRefused:true,legacyDeckUnchanged:true,planFingerprint:plans.fingerprint}));
} finally {await fs.rm(root,{recursive:true,force:true});}
