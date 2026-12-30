import assert from "node:assert/strict";
import {canonicalStringify,sha256Hex} from "../src/lib/ibismuh/canonical";
import {prepareStorySoundChange,assertStorySoundCAS,assertStorySoundReadback,readStorySoundAuthority,type TrustedStorySoundSnapshot,type StorySoundOnChange,type StorySoundOffChange} from "../src/lib/ibismuh/studio-sound-authority";
const d=(v:string)=>sha256Hex(v);
const source=(kind:"wind"|"rain")=>({kind,assetId:"asset-"+kind,organizationId:"org",hash:d(kind),bytes:11_520_044,sampleRate:48000,channels:2,sourceSamples:2_880_000,provider:"local-original-ambience",recipe:"story-original-ambience-v1",sourcePageUrl:"https://github.com/ibis01/ibismuh-studio/blob/ea1680043545550ac6b0f2b7f3666f6b38e142e9/src/lib/ibismuh/ambience.ts",licenseLabel:"Ibismuh Studio original procedural ambience — platform-owned",rightsStatus:"approved",verificationStatus:"pass",rightsFingerprint:d("rights-"+kind)});
const visual=(sceneRef:string)=>({sceneRef,assetId:"v-"+sceneRef,catalogId:"cat-"+sceneRef,organizationId:"org",projectId:"p",planRevisionId:"rev",planFingerprint:d("plan"),hash:d("image-"+sceneRef),rightsFingerprint:d("image-rights-"+sceneRef),contentPolicy:"standard",approval:"approved",rightsStatus:"approved",verificationStatus:"pass",licenseLabel:"Synthetic fixture",licenseUrl:"https://example.test/license",sourcePageUrl:"https://example.test/source",attributionRequired:false,attributionText:null});
const snapshot:TrustedStorySoundSnapshot={projectId:"p",organizationId:"org",actorId:"editor",role:"editor",lane:"story",policy:"standard",mutationToken:"v1",activeRenderJobs:0,activeEditorIds:["editor","editor2"],planRevisionId:"rev",planFingerprint:d("plan"),voiceId:"kokoro:am_michael",receiptHash:d("receipt"),narrationHash:d("narration"),narrationSource:"measured",sampleRate:48000,totalSamples:96000,regions:[{sceneRef:"a",startSample:0,endSample:48000,approved:true},{sceneRef:"b",startSample:48000,endSample:96000,approved:true}],sources:[source("rain"),source("wind")],visuals:[visual("b"),visual("a")],selectionJson:null};
const change:StorySoundOnChange={mode:"scenes",expectedProjectId:"p",expectedOrganizationId:"org",expectedMutationToken:"v1",expectedSelectionJson:null,expectedPlanRevisionId:"rev",expectedPlanFingerprint:d("plan"),cues:[{sceneRef:"b",kind:"rain",gain:0.12},{sceneRef:"a",kind:"wind",gain:0.1}]};
const copy=<T,>(x:T):T=>JSON.parse(JSON.stringify(x));
function freeze<T>(x:T):T{if(x!==null&&typeof x==="object"){Object.freeze(x);for(const v of Object.values(x))freeze(v);}return x;}
const equal=(a:unknown,b:unknown)=>assert.equal(canonicalStringify(a),canonicalStringify(b));
let refusals=0;
function reject(fn:()=>unknown){assert.throws(fn,/Story ambience authority refused/);refusals++;}
const s0=canonicalStringify(snapshot),c0=canonicalStringify(change);
freeze(snapshot);freeze(change);
assert.equal(readStorySoundAuthority(null),null);
assert.equal(readStorySoundAuthority(null,{selectionJson:null}),null);
reject(()=>readStorySoundAuthority(undefined));reject(()=>readStorySoundAuthority(null,{selectionJson:"corrupt"}));
const prepared=prepareStorySoundChange(change,snapshot);
assert.ok(prepared.nextSelectionJson);const selected=JSON.parse(prepared.nextSelectionJson);
assert.equal(selected.version,"SND01-authority-preview-v1");assert.deepEqual(selected.cues.map((c:{sceneRef:string})=>c.sceneRef),["a","b"]);
assert.deepEqual(selected.compiledCues.map((c:{startSample:number;endSample:number;sourceStartSample:number;fadeInSamples:number;fadeOutSamples:number})=>[c.startSample,c.endSample,c.sourceStartSample,c.fadeInSamples,c.fadeOutSamples]),[[0,48000,0,12000,12000],[48000,96000,0,12000,12000]]);
assert.equal(selected.sampleRate,48000);assert.equal(selected.totalSamples,96000);assert.equal(selected.voiceId,snapshot.voiceId);assert.equal(selected.approvedBy,snapshot.actorId);
assert.equal(prepared.nextSelectionJson,prepareStorySoundChange({...change,cues:[...change.cues].reverse()},snapshot).nextSelectionJson);
equal(assertStorySoundCAS(prepared,snapshot),prepared);
const after={...snapshot,mutationToken:"v2",selectionJson:prepared.nextSelectionJson};
equal(assertStorySoundReadback(prepared,after),selected);
equal(readStorySoundAuthority(prepared.nextSelectionJson,after),selected);
const off:StorySoundOffChange={mode:"off",expectedProjectId:"p",expectedOrganizationId:"org",cues:[],expectedMutationToken:"v2",expectedSelectionJson:after.selectionJson};
const offPrepared=prepareStorySoundChange(off,after);assert.equal(offPrepared.nextSelectionJson,null);
assert.equal(assertStorySoundReadback(offPrepared,{...after,mutationToken:"v3",selectionJson:null}),null);
const oldOff=prepareStorySoundChange({...off,expectedMutationToken:"v1",expectedSelectionJson:null},snapshot);assert.equal(oldOff.expectedSelectionJson,null);assert.equal(oldOff.nextSelectionJson,null);assert.equal(assertStorySoundReadback(oldOff,snapshot),null);
assert.equal(canonicalStringify(snapshot),s0);assert.equal(canonicalStringify(change),c0);
const short=copy(snapshot);short.regions[0].endSample=100;short.regions[1].startSample=100;
const shortJson=prepareStorySoundChange(change,short).nextSelectionJson;assert.ok(shortJson);
const shortApproval=JSON.parse(shortJson);
assert.equal(shortApproval.compiledCues[0].fadeInSamples,50);assert.equal(shortApproval.compiledCues[0].fadeOutSamples,50);
const badSnapshot=(f:(s:TrustedStorySoundSnapshot)=>void)=>{const x=copy(snapshot);f(x);reject(()=>prepareStorySoundChange(change,x));};
badSnapshot(x=>x.policy="islamic-history");badSnapshot(x=>x.policy="unknown");badSnapshot(x=>x.lane="slides");badSnapshot(x=>x.role="viewer");badSnapshot(x=>x.activeRenderJobs=1);
badSnapshot(x=>x.activeEditorIds=["editor2"]);badSnapshot(x=>x.narrationSource="estimate");badSnapshot(x=>x.receiptHash="bad");badSnapshot(x=>x.sampleRate=44100);badSnapshot(x=>x.totalSamples=96001);badSnapshot(x=>x.regions[1].startSample=47999);badSnapshot(x=>x.regions[1].startSample=48001);badSnapshot(x=>x.regions[1].sceneRef="a");badSnapshot(x=>x.regions[0].approved=false);badSnapshot(x=>x.regions[0].endSample=2_880_001);
badSnapshot(x=>x.sources[0].rightsStatus="revoked");badSnapshot(x=>x.sources[0].verificationStatus="failed");badSnapshot(x=>x.sources[0].organizationId="other");badSnapshot(x=>x.sources[0].recipe="other");badSnapshot(x=>x.sources[0].provider="cloud");badSnapshot(x=>x.sources[0].sourcePageUrl="https://example.test/unknown");badSnapshot(x=>x.sources[0].sourceSamples=0);badSnapshot(x=>x.sources[0].bytes=12*1024*1024+1);badSnapshot(x=>x.sources[0].bytes=1);badSnapshot(x=>x.sources.pop());
badSnapshot(x=>x.visuals[0].approval="declined");badSnapshot(x=>x.visuals[0].organizationId="other");badSnapshot(x=>x.visuals[0].planRevisionId="stale");badSnapshot(x=>x.visuals[0].rightsStatus="revoked");badSnapshot(x=>x.visuals[0].attributionRequired=true);badSnapshot(x=>x.visuals.pop());
const badChange=(f:(c:StorySoundOnChange)=>void)=>{const x=copy(change);f(x);reject(()=>prepareStorySoundChange(x,snapshot));};
badChange(x=>x.expectedProjectId="foreign");badChange(x=>x.expectedOrganizationId="foreign");badChange(x=>x.expectedMutationToken="old");badChange(x=>x.expectedSelectionJson="{}");badChange(x=>x.expectedPlanRevisionId="old");badChange(x=>x.expectedPlanFingerprint=d("other"));badChange(x=>x.cues[0].sceneRef="unknown");badChange(x=>x.cues[1].sceneRef="b");badChange(x=>x.cues[0].gain=0);badChange(x=>x.cues[0].gain=0.120001);badChange(x=>x.cues[0].gain=0.1111111);badChange(x=>x.cues[0].gain=NaN);badChange(x=>x.cues[0].gain=Infinity);reject(()=>prepareStorySoundChange({...change,mode:"off"},snapshot));badChange(x=>x.cues=[]);
reject(()=>prepareStorySoundChange({...change,extra:"ignored?"},snapshot));reject(()=>prepareStorySoundChange({...change,cues:[{...change.cues[0],startSample:0}]},snapshot));
reject(()=>assertStorySoundCAS(prepared,{...snapshot,mutationToken:"v2"}));reject(()=>assertStorySoundCAS(prepared,{...snapshot,voiceId:"piper:en_US-joe-medium"}));reject(()=>assertStorySoundCAS(prepared,{...snapshot,receiptHash:d("new receipt")}));
reject(()=>assertStorySoundCAS(prepared,{...snapshot,organizationId:"other"}));reject(()=>assertStorySoundCAS(prepared,{...snapshot,actorId:"different"}));
reject(()=>assertStorySoundReadback(prepared,{...after,selectionJson:null}));reject(()=>assertStorySoundReadback(prepared,{...after,mutationToken:"v1"}));reject(()=>assertStorySoundReadback(prepared,{...after,voiceId:"other"}));reject(()=>assertStorySoundReadback(prepared,{...after,actorId:"another"}));
reject(()=>assertStorySoundReadback({...prepared,nextSelectionJson:null},{...after,selectionJson:null}));
const tampered=copy(selected);tampered.compiledCues[0].endSample=1;const {fingerprint:_,...body}=tampered;void _;tampered.fingerprint=d(canonicalStringify(body));const raw=canonicalStringify(tampered);
reject(()=>readStorySoundAuthority(raw,{...after,selectionJson:raw}));
reject(()=>readStorySoundAuthority(prepared.nextSelectionJson+" ",{...after,selectionJson:prepared.nextSelectionJson+" "}));
reject(()=>readStorySoundAuthority('{"version":1}',{...after,selectionJson:'{"version":1}'}));
// Explicit Off remains reachable even when a different active editor sees stale or revoked evidence.
// The old approver is retained rather than silently replaced by the current editor.
const editorB={...after,actorId:"editor2"};const oldByB=readStorySoundAuthority(after.selectionJson,editorB);assert.equal(oldByB?.approvedBy,"editor");
const offByB=prepareStorySoundChange(off,editorB);assert.equal(offByB.nextSelectionJson,null);
assert.equal(assertStorySoundReadback(offByB,{...editorB,mutationToken:"v3",selectionJson:null}),null);
for(const stale of [
 {...editorB,activeEditorIds:["editor2"]},
 {...editorB,policy:"islamic-history"},
 {...editorB,narrationSource:"estimate",receiptHash:"unavailable"},
 {...editorB,voiceId:"changed",planRevisionId:"new",planFingerprint:d("new")},
 {...editorB,sources:editorB.sources.map(x=>({...x,rightsStatus:"revoked"}))},
 {...editorB,visuals:editorB.visuals.map(x=>({...x,approval:"declined",rightsStatus:"revoked"}))},
]){
 reject(()=>readStorySoundAuthority(after.selectionJson,stale));
 const p=prepareStorySoundChange(off,stale);assert.equal(p.nextSelectionJson,null);
 assert.equal(assertStorySoundReadback(p,{...stale,mutationToken:"v3",selectionJson:null}),null);
}
const minimal={projectId:"p",organizationId:"org",actorId:"editor2",role:"admin",lane:"story",activeRenderJobs:0,mutationToken:"v2",selectionJson:"bad"};
const corruptOff=prepareStorySoundChange({...off,expectedSelectionJson:"bad"},minimal);
assert.equal(corruptOff.nextSelectionJson,null);assert.equal(assertStorySoundReadback(corruptOff,{...minimal,selectionJson:null,mutationToken:"v3"}),null);
for(const denied of [{...minimal,projectId:"foreign"},{...minimal,organizationId:"foreign"},{...minimal,role:"viewer"},{...minimal,lane:"slides"},{...minimal,activeRenderJobs:1},{...minimal,mutationToken:"new"},{...minimal,selectionJson:"other"}])reject(()=>prepareStorySoundChange({...off,expectedSelectionJson:"bad"},denied));
reject(()=>assertStorySoundReadback(corruptOff,{...minimal,selectionJson:null}));
reject(()=>assertStorySoundReadback(corruptOff,{...minimal,selectionJson:null,mutationToken:"v3",actorId:"foreign"}));
console.log(JSON.stringify({ok:true,kind:"SND01-authority-preview-v1",refusals,mode:"inactive-pure",historicalNullStable:true,sourceCount:selected.sources.length,cueCount:selected.cues.length,providerCalls:0,storageWrites:0,renderActivation:false}));
