// Regression for Next.js issue #49587. Explicit negative control against the
// unmodified 16.5.3 runtime loses the original listener after finalize().
import assert from "node:assert/strict";
import {Readable} from "node:stream";
import {createRequire} from "node:module";
import {ensureNextBodyReplayFix} from "./lib/next-body-replay-fix.mjs";

ensureNextBodyReplayFix({checkOnly:true});
const require=createRequire(import.meta.url);
const {getCloneableBody}=require("next/dist/server/body-streams.js");
async function read(stream) {
  const chunks=[];
  for await(const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}
const payload=Buffer.from('{"a":"é","b":[1,2,3]}');
const request=Readable.from([payload.subarray(0,5),payload.subarray(5)]);
const seen=[];
const observe=error=>seen.push(error);
request.on("error",observe);
const body=getCloneableBody(request);
assert.deepEqual(await read(body.cloneBodyStream()),payload);
await body.finalize();
assert.equal(request.rawListeners("error").filter(listener=>listener===observe).length,1);
// Preserve actual observation of arbitrarily different errors, not just resets.
const unrelated=new Error("distinct fixture error");
request.emit("error",unrelated);
assert.equal(seen.at(-1),unrelated);
assert.deepEqual(await read(request),payload);
const partial=new Readable({read(){
  this.push(Buffer.from("partial"));
  this.destroy(Object.assign(new Error("incomplete fixture"),{code:"ECONNRESET"}));
}});
partial.on("error",()=>{});
const incomplete=getCloneableBody(partial);
incomplete.cloneBodyStream().resume();
await assert.rejects(()=>incomplete.finalize(),/incomplete fixture/);
// The framework's configured clone limit remains unchanged.
const bounded=getCloneableBody(Readable.from([Buffer.alloc(8,1)]),4);
assert.equal((await read(bounded.cloneBodyStream())).length,0);
await bounded.finalize();
console.log("[next-body-replay] PASS: exact bytes, original error observer, incomplete-body rejection, clone limit");
