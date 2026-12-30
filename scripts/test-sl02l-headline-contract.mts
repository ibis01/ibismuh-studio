import assert from "node:assert/strict";
import {HeadlineReviewRefusal,isHeadlineReviewAction,parseHeadlineReview,reviewVerifiedHeadlineDraft} from "../src/lib/ibismuh/authored-slide-headline-contract";
const fp="a".repeat(64);
const rows=Array.from({length:8},(_,i)=>Object.freeze({
 sceneRef:"s"+(i+1),headline:"A classroom model shows a battery connected to a",
 narration:i===1?"A small lamp does not emit light.":"A classroom model shows a battery connected to a small lamp through a simple circuit."
}));
const draft=Object.freeze({draftFingerprint:fp,contentPolicy:"standard" as const,rows:Object.freeze(rows)});
const before=JSON.stringify(draft);
const inspect={action:"headline-inspect",draft,expectedFingerprint:fp,sceneRef:"s1"};
const reviewed=reviewVerifiedHeadlineDraft(parseHeadlineReview(inspect),draft);
assert.equal(reviewed.action,"headline-inspect");
if(reviewed.action!=="headline-inspect"||reviewed.review.status!=="advisory")throw Error("Expected one review");
assert.deepEqual(reviewed.review.cues.map(c=>c.text),["classroom model","small lamp","simple circuit"]);
const c=reviewed.review.cues[0],chosen={sceneRef:"s1",start:c.start,end:c.end,text:c.text};
const confirm={action:"headline-confirm",draft,expectedFingerprint:fp,choices:[chosen,{...chosen,sceneRef:"s3"}]};
const allowed=reviewVerifiedHeadlineDraft(parseHeadlineReview(confirm),draft);
assert.deepEqual(allowed,{version:1,method:"source-literal",draftFingerprint:fp,action:"headline-confirm",choices:confirm.choices});
assert.equal(JSON.stringify(draft),before);
assert.deepEqual(reviewVerifiedHeadlineDraft(parseHeadlineReview(confirm),draft),allowed);
const status=(code:number)=>(error:unknown)=>error instanceof HeadlineReviewRefusal&&error.status===code;
for(const bad of [{...confirm,choices:[]},{...confirm,choices:[chosen,chosen]},{...confirm,choices:[{...chosen,unknown:true}]},{...confirm,choices:[{...chosen,end:-1}]},{...confirm,choices:[{...chosen,start:0.5}]},{...inspect,sceneRef:"s0"},{...inspect,provider:"zai"},{...confirm,choices:Array(11).fill(chosen)}]){
 assert.throws(()=>parseHeadlineReview(bad),status(400));
}
assert.throws(()=>parseHeadlineReview({...inspect,expectedFingerprint:"bad"}),status(409));
for(const bad of [{...chosen,text:"x".repeat(chosen.text.length)},{...chosen,start:chosen.start+1,end:chosen.end+1},{...chosen,sceneRef:"s2"},{...chosen,sceneRef:"s10"}]){
 assert.throws(()=>reviewVerifiedHeadlineDraft(parseHeadlineReview({...confirm,choices:[chosen,bad].slice(-1)}),draft),status(409));
}
// One impossible selection must refuse the whole batch, not echo a valid prefix.
assert.throws(()=>reviewVerifiedHeadlineDraft(parseHeadlineReview({...confirm,choices:[chosen,{...chosen,sceneRef:"s2"}]}),draft),status(409));
assert.throws(()=>reviewVerifiedHeadlineDraft(parseHeadlineReview(confirm),{...draft,draftFingerprint:"b".repeat(64)}),status(409));
assert.throws(()=>reviewVerifiedHeadlineDraft(parseHeadlineReview(confirm),{...draft,contentPolicy:"sensitive"}),status(409));
assert.throws(()=>reviewVerifiedHeadlineDraft(parseHeadlineReview(confirm),{...draft,rows:[...rows.slice(0,-1),rows[0]]}),status(409));
assert.equal(JSON.stringify(draft),before);
assert.equal(isHeadlineReviewAction(inspect),true);
assert.equal(isHeadlineReviewAction(confirm),true);
for(const value of [null,[],{action:"inspect"},{action:"compare"},{action:"other"}])assert.equal(isHeadlineReviewAction(value),false);
console.log("SL02L pure contract PASS: exact fresh source choices, whole-batch refusal, stale/duplicate/unknown/qualified/sensitive and unchanged original draft. No authority claim or dispatch.");
