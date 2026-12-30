// Synthetic local compatibility fixtures only; zero actual network or models.
import assert from "node:assert/strict";
import { __installTestTransport,safeFetch } from "../src/lib/ibismuh/net-guard";
import { LMSTUDIO_ATTESTATION,readLmStudioPin,verifyLmStudioLoadedModel,parseLmStudioCompactReply,invokeLmStudioCompact } from "../src/lib/ibismuh/authored-slide-lmstudio-transport";
import type { CompactPlanningRequest } from "../src/lib/ibismuh/authored-slide-compact-planning";
// Use an intentionally non-network protocol: a broken test cannot create
// actual loopback/DNS traffic, and the real path rejects it before network IO.
const inertUrl="fixture://never-network",wireBody=new Blob(["exact detached body"]);
let retained=0,replacement=0;
__installTestTransport(async(url,init)=>{retained++;assert.equal(String(url),inertUrl);assert.equal(new TextDecoder().decode(init?.body as Uint8Array),"exact detached body");return Response.json({captured:true});});
const pending=safeFetch(inertUrl,{method:"POST",body:wireBody,requireHermeticTransport:true});
// toWireBody awaits Blob.arrayBuffer; teardown happens before continuation.
__installTestTransport(null);
assert.deepEqual(await(await pending).json(),{captured:true});
assert.equal(retained,1);
let shaped=0;const absentBody=new Blob(["not shaped"]);absentBody.arrayBuffer=async()=>{shaped++;return new ArrayBuffer(0);};
await assert.rejects(()=>safeFetch(inertUrl,{method:"POST",body:absentBody,requireHermeticTransport:true}),/Hermetic transport required/);assert.equal(shaped,0);
// Replacement while shaping must not redirect the already acquired mock.
__installTestTransport(async()=>{retained++;return Response.json({captured:true});});
const replaced=safeFetch(inertUrl,{method:"POST",body:"exact bytes",requireHermeticTransport:true});
__installTestTransport(async()=>{replacement++;return Response.json({wrong:true});});
assert.deepEqual(await(await replaced).json(),{captured:true});
assert.equal(retained,2);assert.equal(replacement,0);__installTestTransport(null);
const model="fixture-instance",pin=readLmStudioPin(model,"fixture/model",LMSTUDIO_ATTESTATION);
assert.ok(pin);assert.equal(readLmStudioPin(model,"fixture/model","LM Link enabled"),null);assert.equal(readLmStudioPin(model,undefined,LMSTUDIO_ATTESTATION),null);
const metadata=()=>({models:[{key:pin.modelKey,type:"llm",format:"gguf",loaded_instances:[{id:model,config:{context_length:8192}}]}]});
const reply=()=>({model,choices:[{index:0,finish_reason:"stop",message:{role:"assistant",content:'{"rows":[]}'}}],usage:{prompt_tokens:100,completion_tokens:50,total_tokens:150}});
assert.match(verifyLmStudioLoadedModel(metadata(),model,pin),/^[a-f0-9]{64}$/);
for(const change of [(m:ReturnType<typeof metadata>)=>m.models[0].loaded_instances[0].config.context_length=4096,(m:ReturnType<typeof metadata>)=>m.models[0].loaded_instances[0].id="wrong",(m:ReturnType<typeof metadata>)=>m.models[0].loaded_instances=[],(m:ReturnType<typeof metadata>)=>Object.assign(m.models[0],{remote:true}),(m:ReturnType<typeof metadata>)=>Object.assign(m.models[0].loaded_instances[0],{lm_link:true})]){const m=metadata();change(m);assert.throws(()=>verifyLmStudioLoadedModel(m,model,pin));}
assert.equal(parseLmStudioCompactReply(reply(),model).resultTokens,50);
for(const change of [(r:ReturnType<typeof reply>)=>r.model="other",(r:ReturnType<typeof reply>)=>r.choices[0].finish_reason="length",(r:ReturnType<typeof reply>)=>r.usage.total_tokens=999,(r:ReturnType<typeof reply>)=>r.usage.completion_tokens=2048,(r:ReturnType<typeof reply>)=>Object.assign(r.choices[0].message,{tool_calls:[{}]})]){const r=reply();change(r);assert.throws(()=>parseLmStudioCompactReply(r,model));}
const origin="http://127.0.0.1:1234",request={version:2,scope:"full",profile:"compact-v2"} as CompactPlanningRequest;
const signal=new AbortController().signal;let hits=0,mode="ok";
await assert.rejects(()=>invokeLmStudioCompact(origin,model,pin,request,100,signal),/stale-input/);
__installTestTransport(async(url,init)=>{hits++;assert.equal(init?.redirect,"manual");assert.ok(init?.signal);if(String(url)===origin+"/api/v1/models"){assert.equal(init?.method,"GET");return Response.json(mode==="remote"?{models:[{...metadata().models[0],remote:true}]}:metadata());}assert.equal(String(url),origin+"/v1/chat/completions");assert.equal(init?.method,"POST");const body=JSON.parse(String(init?.body));assert.equal(body.model,model);assert.equal(body.response_format.type,"json_schema");assert.equal(body.response_format.json_schema.strict,true);assert.equal(body.max_tokens,1024);assert.equal(body.stream,false);assert.equal(body.tools,undefined);assert.equal(body.integrations,undefined);if(mode==="redirect")return new Response("",{status:302,headers:{location:"https://example.test/"}});if(mode==="deadline")return new Promise(resolve=>setTimeout(()=>resolve(Response.json(reply())),100));return Response.json(reply());});
try{
 const ok=await invokeLmStudioCompact(origin,model,pin,request,1000,signal);assert.equal(ok.promptTokens,100);assert.equal(hits,2);
 mode="remote";await assert.rejects(()=>invokeLmStudioCompact(origin,model,pin,request,1000,signal),/invalid-response/);assert.equal(hits,3,"remote metadata stops before POST");
 mode="redirect";await assert.rejects(()=>invokeLmStudioCompact(origin,model,pin,request,1000,signal),/transport/);assert.equal(hits,5,"no second post or redirected request");
 mode="deadline";await assert.rejects(()=>invokeLmStudioCompact(origin,model,pin,request,20,signal),/deadline/);assert.equal(hits,7);
 const cancel=new AbortController();cancel.abort(new Error("cancelled"));await assert.rejects(()=>invokeLmStudioCompact(origin,model,pin,request,1000,cancel.signal),/cancelled/);assert.equal(hits,7);
 await assert.rejects(()=>invokeLmStudioCompact("http://localhost:1234",model,pin,request,1000,signal));assert.equal(hits,7);
 console.log("SL02K LM Studio hermetic structured transport PASS: exact context/instance, remote/invalid/refusal/deadline/cancel, zero real dispatch");
}finally{__installTestTransport(null);}
