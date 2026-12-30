import assert from "node:assert/strict";
import {__installTestTransport} from "../src/lib/ibismuh/net-guard";
import {pcmToWav} from "../src/lib/ibismuh/wav";
import {auditionBoundHttpStockPreview,auditionRecheckedHttpStockPreview,bindHttpStockPreview,captureHttpPreviewAuthority,KOKORO_HTTP_STOCK_IDS,HttpStockPreviewError,requirePreviewPcmWav} from "../src/lib/ibismuh/providers/http-stock-voice-preview";
// Fixed historical HTTP stock catalog; do not silently infer additional
// mounted model names from direct installation files.
const ids=["af_heart","af_bella","af_nicole","af_sky","af_sarah","am_adam","am_michael","am_echo","am_eric","bf_emma","bf_isabella","bm_george","bm_lewis"];
assert.deepEqual(KOKORO_HTTP_STOCK_IDS,ids);
const config={provider:"kokoro",model:"kokoro",baseUrl:"http://127.0.0.1:8880/v1",apiKey:""};
const saved={provider:config.provider,model:config.model,baseUrl:config.baseUrl};
const input={provider:"kokoro",voiceId:ids[0],text:"Fictional local audition fixture",speed:1};
const policy={enabled:true,destinations:["127.0.0.1"]};
const bound=()=>bindHttpStockPreview(config,saved,input,policy);
let calls=0,redirected=0,mode="ok";
const observed:{url:string;body:unknown}[]=[];
const wav=pcmToWav(Buffer.from([0,0,16,0,32,0,0,0]),24000,1,16);
__installTestTransport(async(raw,init)=>{
 calls++;const url=String(raw);if(!url.endsWith("/v1/audio/speech"))redirected++;
 assert.equal(init?.method,"POST");assert.equal(init?.redirect,"manual");assert.ok(init?.signal);
 assert.equal(new Headers(init?.headers as HeadersInit).has("authorization"),false);
 observed.push({url,body:JSON.parse(String(init?.body))});
 if(mode==="307"||mode==="308")return new Response(null,{status:Number(mode),headers:{location:"https://example.test/not-permitted"}});
 if(mode==="429")return new Response(null,{status:429});
 if(mode==="invalid")return new Response("not a WAV",{status:200,headers:{"content-type":"audio/wav"}});
 return new Response(new Uint8Array(wav),{status:200,headers:{"content-type":"audio/wav"}});
});
try{
 for(const voiceId of ids){const b=bindHttpStockPreview(config,saved,{...input,voiceId},policy);assert.deepEqual(await auditionBoundHttpStockPreview(b),wav);}
 assert.deepEqual(observed.map(x=>(x.body as {voice:string}).voice),ids);
 for(const x of observed)assert.deepEqual(Object.keys(x.body as Record<string,unknown>),["model","voice","input","speed","response_format"]);
 const rejects=[()=>bindHttpStockPreview(config,saved,{...input,voiceId:"alloy"},policy),()=>bindHttpStockPreview(config,saved,{...input,voiceId:"kokoro:af_heart"},policy),()=>bindHttpStockPreview(config,saved,{...input,voiceId:" AF_HEART "},policy),()=>bindHttpStockPreview(config,saved,{...input,provider:"piper",voiceId:"en_US-joe-medium"},policy),()=>bindHttpStockPreview({provider:"piper",model:"piper",baseUrl:config.baseUrl},{provider:"piper",model:"piper",baseUrl:config.baseUrl},{...input,provider:"piper",voiceId:"en_US-joe-medium"},policy),()=>bindHttpStockPreview(config,null,input,policy),()=>bindHttpStockPreview(config,{...saved,model:"other"},input,policy),()=>bindHttpStockPreview({...config,apiKey:"fictional"},saved,input,policy),()=>bindHttpStockPreview(config,saved,input,{...policy,enabled:false}),()=>bindHttpStockPreview(config,saved,input,{...policy,destinations:[]}),()=>bindHttpStockPreview(config,saved,{...input,text:""},policy),()=>bindHttpStockPreview(config,saved,{...input,speed:3},policy)];
 for(const baseUrl of ["http://localhost:8880/v1","https://example.test/v1","http://127.0.0.1:8880","http://127.0.0.1:8880/v1?key=x","http://user@127.0.0.1:8880/v1","http://127.1:8880/v1","http://127.0.0.1/v1","http://127.0.0.1:8880/v2"])rejects.push(()=>bindHttpStockPreview({...config,baseUrl},{...saved,baseUrl},input,policy));
 for(const reject of rejects)assert.throws(reject,HttpStockPreviewError);
 assert.equal(calls,13);
 // No cache even for identical config and exact voice. A changed explicit
 // endpoint gets its own distinct wire. Bound object cannot dispatch twice.
 const same=bound();await auditionBoundHttpStockPreview(same);await assert.rejects(auditionBoundHttpStockPreview(same),HttpStockPreviewError);
 await auditionBoundHttpStockPreview(bound());
 const baseUrl="http://127.0.0.1:8881/v1";await auditionBoundHttpStockPreview(bindHttpStockPreview({...config,baseUrl},{...saved,baseUrl},input,policy));
 assert.equal(calls,16);assert.equal(observed.at(-1)?.url,"http://127.0.0.1:8881/v1/audio/speech");
 for(const fail of ["307","308","429","invalid"]){mode=fail;const before=calls;await assert.rejects(auditionBoundHttpStockPreview(bound()),HttpStockPreviewError);assert.equal(calls,before+1);}
 assert.equal(redirected,0);
 // Simulate the exact async budget-wait authority recheck. Each change
 // consumes the previously bound operation without a wire call; stable
 // config dispatches exactly once after recheck.
 mode="ok";const raw=JSON.stringify(saved),authority=captureHttpPreviewAuthority(config,raw,policy);
 const rotated=[
  captureHttpPreviewAuthority({...config,provider:"openai"},raw,policy),
  captureHttpPreviewAuthority({...config,model:"other"},raw,policy),
  captureHttpPreviewAuthority({...config,baseUrl:"http://127.0.0.1:8881/v1"},raw,policy),
  captureHttpPreviewAuthority({...config,apiKey:"fictional"},raw,policy),
  captureHttpPreviewAuthority(config,raw+" ",policy),
  captureHttpPreviewAuthority(config,raw,{enabled:false,destinations:policy.destinations}),
  captureHttpPreviewAuthority(config,raw,{...policy,destinations:[]})
 ];
 for(const current of rotated){const pending=bound(),before=calls;await assert.rejects(auditionRecheckedHttpStockPreview(pending,authority,async()=>current),HttpStockPreviewError);await assert.rejects(auditionBoundHttpStockPreview(pending),HttpStockPreviewError);assert.equal(calls,before);}
 const before=calls;await assert.rejects(auditionRecheckedHttpStockPreview(bound(),authority,async()=>{throw Error("fictional storage refusal");}),HttpStockPreviewError);assert.equal(calls,before);
 await auditionRecheckedHttpStockPreview(bound(),authority,async()=>authority);assert.equal(calls,before+1);
 for(const fail of [wav.subarray(0,wav.length-1),pcmToWav(Buffer.alloc(0),24000,1,16),pcmToWav(Buffer.alloc(8),24000,1,8),Buffer.concat([wav,Buffer.from([0])])])assert.throws(()=>requirePreviewPcmWav(fail),HttpStockPreviewError);
 const floating=Buffer.from(wav);floating.writeUInt16LE(3,20);assert.throws(()=>requirePreviewPcmWav(floating),HttpStockPreviewError);
 console.log("V-HTTP1 actual hermetic safeFetch: exact 13 wire voices; 20 invalid requests zero sends; 307/308 no follow, 429/invalid WAV one attempt; no cache, exact config, single-bound send; eight queued-authority refusals and exact stable recheck. No inference or network.");
}finally{__installTestTransport(null);}
