import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import {buildGroqOfflineFixture,checkGroqOfflineMock,GROQ_OFFLINE_POLICY,projectGroqOfflineSchema} from "../src/lib/ibismuh/authored-slide-groq-offline";
import {MODEL_DIRECTION_RESPONSE_SCHEMA} from "../src/lib/ibismuh/authored-slide-model-planning";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
const raw=readFileSync(new URL("../validation/sl02c/edu-03-fixture.json",import.meta.url),"utf8");
const frozen=canonicalStringify(MODEL_DIRECTION_RESPONSE_SCHEMA),seen=buildGroqOfflineFixture(raw);
assert.equal(Buffer.byteLength(seen.canonical),6127);assert.equal(sha256Hex(seen.canonical),GROQ_OFFLINE_POLICY.canonicalSha256);
assert.equal(canonicalStringify(MODEL_DIRECTION_RESPONSE_SCHEMA),frozen);
const p=JSON.parse(seen.canonical),schema=projectGroqOfflineSchema();
assert.equal(p.response_format.json_schema.strict,true);assert.equal(p.max_completion_tokens,2048);assert.equal(p.model,"openai/gpt-oss-120b");
assert.equal(schema.properties.rows.items.properties.candidateAssetIds.uniqueItems,undefined);
schema.properties.rows.items.properties.candidateAssetIds.uniqueItems=true;assert.equal(canonicalStringify(schema),frozen);
assert.equal(GROQ_OFFLINE_POLICY.externalDispatchEnabled,false);assert.equal(GROQ_OFFLINE_POLICY.productionSelectionEnabled,false);assert.equal(GROQ_OFFLINE_POLICY.verifiedSpendPermission,false);
assert.throws(()=>buildGroqOfflineFixture(raw.replace("sorting activity","changed private script")),/not exact/);
const {rows,...input}=seen.request.input;
const base:AuthoredSlideDirectionDraft={...input,script:rows.map(r=>r.narration).join(" "),version:1,method:"rule-based",draftFingerprint:seen.request.baseDraftFingerprint,catalogFingerprint:"a".repeat(64),musicSuggestion:"off",warnings:[],rows:rows.map(({candidateOptions:_,...r})=>({...r,layout:r.steps?"steps":"statement",objective:"Explain the source.",visualBrief:"Review source.",candidates:[],timing:"estimated",motionSuggestion:"Restrained reveal.",variant:0}))};
const reply={rows:rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),evidenceQuote:r.narration,arc:r.role==="opening"?"hook":r.role==="closing"?"reflection":"explanation",objective:"Present the supplied idea",visualBrief:"Use a simple factual composition",motionSuggestion:"Restrained motion",visualTreatment:r.steps?"ordered-steps":"text",pacingRationale:"Leave time for the supplied narration",musicRationale:"Keep music off until review",candidateAssetIds:[]}))};
const envelope={model:GROQ_OFFLINE_POLICY.model,choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(reply)}}],usage:{prompt_tokens:1000,completion_tokens:900,total_tokens:1900}};
const saved=globalThis.fetch;let network=0;globalThis.fetch=async()=>{network++;throw new Error("Network prohibited");};
try{
  const accepted=checkGroqOfflineMock(raw,base,envelope);assert.equal(accepted.sceneCount,8);assert.equal(accepted.execution,"hermetic-mock");assert.equal(accepted.reviewStatus,"unreviewed");
  for(const [i,field,value,pattern] of [[1,"headline",rows[1].narration,/headline invalid/],[4,"arc","conclusion",/arc inconsistent/],[0,"candidateAssetIds",["invented"],/unauthorized/],[0,"candidateAssetIds",["duplicate","duplicate"],/duplicate/],[0,"headline","new unsupported fact",/literal/]] as const){
    const bad=structuredClone(reply);Object.assign(bad.rows[i],{[field]:value});assert.throws(()=>checkGroqOfflineMock(raw,base,{...envelope,choices:[{...envelope.choices[0],message:{role:"assistant",content:JSON.stringify(bad)}}]}),pattern);
  }
  assert.throws(()=>checkGroqOfflineMock(raw,base,{...envelope,model:"wrong"}),/wrong model/);
  assert.throws(()=>checkGroqOfflineMock(raw,base,{...envelope,choices:[{...envelope.choices[0],finish_reason:"length"}]}),/incomplete/);
  assert.throws(()=>checkGroqOfflineMock(raw,base,{...envelope,choices:[{...envelope.choices[0],message:{...envelope.choices[0].message,tool_calls:[]}}]}),/tool action/);
  assert.throws(()=>checkGroqOfflineMock(raw,base,{...envelope,usage:{prompt_tokens:1,completion_tokens:2049,total_tokens:2050}}),/token receipt/);
  assert.throws(()=>checkGroqOfflineMock(raw,{...base,topic:"Private changed topic"},envelope),/frozen synthetic/);
  assert.equal(network,0);
}finally{globalThis.fetch=saved;}
console.log("SL02C offline Groq capability contract PASS — exact fixture/schema/prompt/wire; shared local semantic validator, mock-only identity, zero external dispatch.");
