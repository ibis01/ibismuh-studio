// Actual #239 measured sentence windows (public fictional benchmark), with
// a synthetic receipt in this pure regression. No audio is generated here.
import assert from "node:assert/strict";
import {balancedMeasuredCaptionWindows,CAPTION_MIN_VISIBLE_FRAMES,CAPTION_LINE_CHARS} from "../src/lib/ibismuh/balanced-approved-caption-windows";
import {storyCaptionWindows} from "../src/lib/ibismuh/kenburns-quality";
import {authorSlides,readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {compileAuthoredSlideCaptions,formatAuthoredSlideSrt} from "../src/lib/ibismuh/authored-slide-caption-contract";
import type {AuthoredNarrationRow,AuthoredSlideImageBinding,AuthoredCaptionedDeckV9} from "../src/lib/ibismuh/authored-slides-contract";
import type {AudioReceipt} from "../src/lib/ibismuh/audio-receipt";
import {blankPersonalCreation,parsePersonalCreationInput} from "../src/lib/ibismuh/personal-creation-draft-contract";
import {matchesAuthoredSubmission} from "../src/lib/ibismuh/personal-creation-draft-submission-contract";
const byScene=[
 [["Ever felt the bottom of a laptop get warm?",0,3111],["That warmth is a clue that it is working.",3111,5828]],
 [["The processor works very fast.",8000,10972],["Some of the electricity it uses becomes heat.",10972,14455]],
 [["A metal plate touches the chip and carries heat away, helping the processor stay cool.",16000,21561]],
 [["Many laptops use a sealed heat pipe to carry heat from the chip toward cooling fins.",24000,29190]],
 [["These thin metal fins give heat more surface area to move into the passing air.",32000,36865]],
 [["A small fan pushes air through the fins and out through the laptop vents, removing heat.",40000,45793]],
 [["A soft bed or blocked vent can trap warm air.",48000,51564],["Use a firm, flat surface instead.",51564,54780]],
 [["Remember the cooling path: heat leaves the chip, moves through metal, then escapes with the air.",56000,62235]]
] as const;
const words=(x:string)=>x.trim().split(/\s+/),norm=(x:string)=>words(x).join(" ");
const source={topic:"Public fictional laptop cooling",aspect:"16:9",voice:"piper:en_US-joe-medium",captions:true,rows:byScene.map((s,i)=>({layout:i===1?"photo":"statement",headline:"Scene "+(i+1),durationMs:8000,narration:s.map(x=>x[0]).join(" "),...(i===1?{image:{assetId:"fixture-card",fit:"contain"},presentation:"portrait-detail-v1"}:{})}))};
const binding:AuthoredSlideImageBinding={assetId:"fixture-card",fit:"contain",contentHash:"a".repeat(64),rightsFingerprint:"b".repeat(64),width:1200,height:1600,bytes:100,licenseLabel:"Fictional fixture",attributionText:"Fictional",licenseUrl:null,sourcePageUrl:null};
const bindings=new Map([["s2",binding]]);
const old=authorSlides(source,bindings).deck as AuthoredCaptionedDeckV9,newDeck=authorSlides({...source,captionProfile:"balanced-readable-v1"},bindings).deck as AuthoredCaptionedDeckV9;
assert.equal(old.version,9);assert.equal(old.captionProfile,undefined);
assert.equal(newDeck.version,9);assert.equal(newDeck.captionProfile,"balanced-readable-v1");assert.notEqual(old.fingerprint,newDeck.fingerprint);
assert.deepEqual(old,readAuthoredSlidesDeck(JSON.stringify(old)));assert.deepEqual(newDeck,readAuthoredSlidesDeck(JSON.stringify(newDeck)));
assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...old,captionProfile:"balanced-readable-v1"})),/fingerprint|normalized/);
assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...newDeck,captionProfile:"other"})),/Unknown/);
assert.throws(()=>authorSlides({...source,captionProfile:"balanced-readable-v1",captions:false},bindings),/captioned|captions/);
assert.throws(()=>authorSlides({...source,captionProfile:"balanced-readable-v1",rows:source.rows.map(({image:_image,presentation:_presentation,...r})=>({...r,layout:"statement"}))}),/Balanced captions/);
const sentenceSpans=byScene.flat().map((s,i)=>({id:"sent-"+(i+1),startMs:s[1],endMs:s[2]}));
const rows:AuthoredNarrationRow[]=byScene.map((s,i)=>{const start=i*8000*48,end=(i+1)*8000*48,speech=(s[s.length-1][2]-i*8000)*48;return{sceneRef:"s"+(i+1),startSample:start,endSample:end,speechSamples:speech,paddedSamples:end-start-speech,sentenceSamples:s.map(x=>({sourceSamples:x[2]-x[1],sampleCount:(x[2]-x[1])*48}))};});
const receipt:AudioReceipt={version:1,sourceHash:"c".repeat(64),durationMs:64000,sampleRate:48000,channels:2,silenceSpans:[],sentenceSpans,normalization:{applied:false}};
const oldCaptions=compileAuthoredSlideCaptions(old,rows,receipt),balanced=compileAuthoredSlideCaptions(newDeck,rows,receipt);
const cinema=authorSlides({...source,captionProfile:"balanced-readable-v1",captionAppearance:"cinema-dark-v1"},bindings).deck as AuthoredCaptionedDeckV9;
assert.equal(cinema.captionAppearance,"cinema-dark-v1");assert.notEqual(cinema.fingerprint,newDeck.fingerprint);
assert.deepEqual(readAuthoredSlidesDeck(JSON.stringify(cinema)),cinema);
assert.deepEqual(compileAuthoredSlideCaptions(cinema,rows,receipt).cues,balanced.cues);
assert.deepEqual(authorSlides({...source,captionProfile:"balanced-readable-v1",captionAppearance:null},bindings).deck,newDeck);
assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...newDeck,captionAppearance:"cinema-dark-v1"})),/fingerprint|normalized/);
assert.throws(()=>readAuthoredSlidesDeck(JSON.stringify({...cinema,captionAppearance:"unknown"})),/normalized|fingerprint|Unknown/);
assert.throws(()=>authorSlides({...source,captionAppearance:"unknown"},bindings),/Unknown authored caption appearance/);
assert.throws(()=>authorSlides({...source,captionAppearance:"cinema-dark-v1",captions:false},bindings),/captioned|captions/);
assert.throws(()=>authorSlides({...source,captionAppearance:"cinema-dark-v1",rows:source.rows.map(({image:_image,presentation:_presentation,...r})=>({...r,layout:"statement"}))}),/Cinematic captions/);
const legacy=byScene.flat().flatMap(([s,a,b])=>storyCaptionWindows(s,a,b));
assert.deepEqual(oldCaptions.cues.map(({text,startMs,endMs})=>({text,startMs,endMs})),legacy);
assert.deepEqual(legacy.filter(c=>c.endMs-c.startMs<400&&words(c.text).length===1).map(c=>c.text),["cool.","fins.","heat."]);
assert.notEqual(oldCaptions.fingerprint,balanced.fingerprint);
assert.equal(norm(balanced.cues.map(c=>c.text).join(" ")),norm(oldCaptions.cues.map(c=>c.text).join(" ")));
assert.equal(words(balanced.cues.map(c=>c.text).join(" ")).length,125);
assert.equal(balanced.cues.length,15);
assert.equal(Math.min(...balanced.cues.map(c=>c.endMs-c.startMs)),2224);
for(const cue of balanced.cues){
 assert.ok(cue.text.split("\n").length<=2&&cue.text.split("\n").every(l=>l.length<=CAPTION_LINE_CHARS));
 assert.ok(Math.round(cue.endMs*30/1000)-Math.round(cue.startMs*30/1000)>=CAPTION_MIN_VISIBLE_FRAMES);
 assert.ok(words(cue.text).length>=2);
}
assert.deepEqual(compileAuthoredSlideCaptions(newDeck,rows,receipt),balanced);
assert.deepEqual(compileAuthoredSlideCaptions(old,rows,receipt),oldCaptions);
assert.notEqual(formatAuthoredSlideSrt(balanced.cues),formatAuthoredSlideSrt(oldCaptions.cues));
// Private draft profile is optional, persisted and tied to exact submission.
const draft=blankPersonalCreation();
assert.deepEqual(parsePersonalCreationInput(draft),draft);
const selected={...draft,form:{...draft.form,topic:source.topic,voice:"piper:en_US-joe-medium" as const,aspect:"16:9" as const,captions:true,captionProfile:"balanced-readable-v1" as const,rows:draft.form.rows.map((r,i)=>i===1?{...r,layout:"photo" as const,presentation:"portrait-detail-v1" as const,pendingImage:{assetId:binding.assetId,contentHash:binding.contentHash}}:r)}};
assert.deepEqual(parsePersonalCreationInput(selected),selected);
const form=selected.form;const payload={topic:form.topic.trim(),voice:form.voice,captions:true,music:null,captionProfile:form.captionProfile,aspect:"16:9",rows:form.rows.map(r=>({layout:r.layout,durationMs:r.durationMs,headline:r.headline.trim(),...(r.presentation?{presentation:r.presentation}:{}),narration:r.narration.trim(),...(r.layout==="steps"?{steps:r.steps.map(t=>t.trim())}:{}),...((r.layout==="photo"||r.layout==="steps")&&r.pendingImage?{image:{assetId:r.pendingImage.assetId,fit:r.fit}}:{}),...(r.layout==="bars"?{bars:r.bars.map(b=>({label:b.label.trim(),value:Number(b.value)})),...(r.source.trim()?{source:r.source.trim()}:{})}:{})}))};
assert.ok(matchesAuthoredSubmission(payload,form));assert.equal(matchesAuthoredSubmission({...payload,captionProfile:null},form),false);
const styled={...selected,form:{...form,captionAppearance:"cinema-dark-v1" as const}};
assert.deepEqual(parsePersonalCreationInput(styled),styled);
assert.ok(matchesAuthoredSubmission({...payload,captionAppearance:"cinema-dark-v1"},styled.form));
assert.equal(matchesAuthoredSubmission(payload,styled.form),false);
assert.equal(matchesAuthoredSubmission({...payload,captionAppearance:"cinema-dark-v1"},form),false);
assert.throws(()=>parsePersonalCreationInput({...styled,form:{...styled.form,captionAppearance:"unknown"}}));
for(const [s,a,b] of [["One.",0,200],["a".repeat(43),0,2000],["The quick brown fox jumps over the lazy dog and keeps on running into a bright new morning.",0,500]] as const)assert.equal(balancedMeasuredCaptionWindows(s,a,b).ok,false);
assert.ok(balancedMeasuredCaptionWindows("Hello!",0,1500).ok);
assert.throws(()=>balancedMeasuredCaptionWindows("",0,1000));
assert.throws(()=>balancedMeasuredCaptionWindows("Valid.",1000,1000));
console.log("PASS actual #239 caption timings: 125 exact words; old 0.324s orphan -> new shortest 2.224s, distinct explicit profile fingerprint, draft binding, impossible-duration refusal, old V9 unchanged");
