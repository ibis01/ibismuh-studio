import assert from "node:assert/strict";
import {planGuidedFlow,guidedFlowFrameAt,suggestExplicitGuidedSteps} from "../src/lib/ibismuh/authored-guided-flow-plan.ts";
const old=planGuidedFlow({labels:["Processor","Metal heat spreader","Cooling system"],narration:"A metal plate touches the chip and carries heat away, helping the processor stay cool.",sentences:["A metal plate touches the chip and carries heat away, helping the processor stay cool."],spans:[{startMs:0,endMs:5561}],durationMs:8000});
assert.equal(old.ok,false); // actual #239 one-sentence scene cannot be guessed into three word-level states.
const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"],sentences=["The chip gets hot.","A metal plate carries heat.","The cooling system releases heat."],spans=[{startMs:0,endMs:2000},{startMs:2000,endMs:4200},{startMs:4200,endMs:6500}];
const input={labels,sentences,spans,narration:sentences.join(" "),durationMs:8000};
const result=planGuidedFlow(input);assert.ok(result.ok);
assert.deepEqual(guidedFlowFrameAt(result.plan,0),{activeIndex:0,states:["active","upcoming","upcoming"]});
assert.deepEqual(guidedFlowFrameAt(result.plan,2000),{activeIndex:1,states:["complete","active","upcoming"]});
assert.deepEqual(guidedFlowFrameAt(result.plan,4200),{activeIndex:2,states:["complete","complete","active"]});
assert.deepEqual(guidedFlowFrameAt(result.plan,6500),{activeIndex:null,states:["complete","complete","complete"]});
const states=new Set<string>();for(let frame=0;frame<240;frame++){const a=guidedFlowFrameAt(result.plan,frame*1000/30);assert.ok(a.states.filter(x=>x==="active").length<=1);states.add(JSON.stringify(a.states));}
assert.equal(states.size,4);
assert.equal(planGuidedFlow({...input,labels:[labels[1],labels[0],labels[2]]}).ok,false);
assert.equal(planGuidedFlow({...input,spans:[{startMs:0,endMs:500},{startMs:500,endMs:4200},spans[2]]}).ok,false);
assert.equal(planGuidedFlow({...input,spans:[spans[0],{startMs:2001,endMs:4200},spans[2]]}).ok,false);
assert.equal(planGuidedFlow({...input,narration:"Unrelated "+input.narration}).ok,false);
assert.equal(planGuidedFlow({...input,narration:input.narration.replace("hot.","hot?")}).ok,false);
console.log(JSON.stringify({ok:true,sourceBound:true,simulatedMeasuredSpanFixture:true,actualSpeech:false,frames:240,distinctTimedStates:states.size,rejectedOriginalAmbiguousMapping:true,labels,spans},null,2));

// Synthetic receipt test checks exact global->local sample binding, not speech.
const {compileApprovedGuidedFlow}=await import("../src/lib/ibismuh/authored-guided-flow-clock");
const {buildAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
const row={sceneRef:"s2",startSample:384000,speechSamples:312000,paddedSamples:72000,endSample:768000,sentenceSamples:[{sourceSamples:96000,sampleCount:96000},{sourceSamples:105600,sampleCount:105600},{sourceSamples:110400,sampleCount:110400}]};
const receipt=buildAudioReceipt({sourceHash:"a".repeat(64),narrationTextHash:"b".repeat(64),durationMs:16000,sampleRate:48000,channels:2,sentenceSpans:[{id:"sent-1",startMs:0,endMs:6500},...spans.map((s,i)=>({id:`sent-${i+2}`,startMs:s.startMs+8000,endMs:s.endMs+8000}))],silenceSpans:[{startMs:6500,endMs:8000},{startMs:14500,endMs:16000}],normalization:{applied:false},provider:"piper",model:"synthetic-fixture"});
const approval={sceneRef:"s2",labels,narration:input.narration,durationMs:8000,sceneStartMs:8000,sentenceOffset:1,row,receipt};
assert.deepEqual(compileApprovedGuidedFlow(approval),result);
assert.equal(compileApprovedGuidedFlow({...approval,row:{...row,sceneRef:"s3"}}).ok,false);
assert.equal(compileApprovedGuidedFlow({...approval,sentenceOffset:0}).ok,false);
assert.equal(compileApprovedGuidedFlow({...approval,row:{...row,sentenceSamples:row.sentenceSamples.map((s,i)=>i===0?{...s,sampleCount:s.sampleCount+480}:s)}}).ok,false);
assert.equal(compileApprovedGuidedFlow({...approval,narration:input.narration+" Extra."}).ok,false);
console.log("Exact approved sample/receipt clock binding fixture passed.");

assert.deepEqual(suggestExplicitGuidedSteps("First, inspect the connector. Next, clean the pins. Finally, reconnect the cable.",8000),["inspect the connector","clean the pins","reconnect the cable"]);
assert.equal(suggestExplicitGuidedSteps("Inspect the connector. Clean the pins. Reconnect the cable.",8000),null);
assert.equal(suggestExplicitGuidedSteps("First, inspect the connector. Finally, clean the pins. Next, reconnect the cable.",8000),null);
assert.equal(suggestExplicitGuidedSteps("First, inspect the connector. Then, inspect the connector.",8000),null);
console.log("Literal ordered source suggestion passed, ambiguous or unordered sources refused.");
