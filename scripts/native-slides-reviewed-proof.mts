// Disabled proposal: normal authenticated HTTP only, private disposable workspace.
// Human-reviewed source claims and original CC0 photo decisions are explicit.
// No manually authored deck, provider mock, source injection, or DB write.
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {setTimeout as sleep} from "node:timers/promises";
import {DatabaseSync} from "node:sqlite";
import {completedEvidenceSpans,claimSceneMap,evidenceWords,type TopicEvidenceSnapshot,type ReviewedTopicEvidence} from "../src/lib/ibismuh/topic-evidence-contract";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import type {AuthoredSlideAssetDTO,AuthoredSlidesNarrationState,AuthoredSlidesState,AuthoredSlidesDeckV5} from "../src/lib/ibismuh/authored-slides-contract";
import {composeReviewedPhotoSequence} from "../src/lib/ibismuh/authored-slide-editorial-sequence";
import {blankPersonalCreation,blankPersonalRow,type PersonalCreationReceipt} from "../src/lib/ibismuh/personal-creation-draft-contract";
import {draftSubmissionHeaders} from "../src/lib/ibismuh/personal-creation-draft-submission-proof";
import {matchesAuthoredSubmission} from "../src/lib/ibismuh/personal-creation-draft-submission-contract";
import {suggestProcessIllustration,suggestSourceTopologyIllustration} from "../src/lib/ibismuh/authored-process-illustration";
import {readAuthoredSlidesDeck} from "../src/lib/ibismuh/authored-slides-source";
import {recoverMeasuredParts,retimedDeck,measuredTakeKey,type MeasuredTake} from "../src/lib/ibismuh/authored-slide-measured-retime";
import {assembleAuthoredNarration} from "../src/lib/ibismuh/authored-slide-narration";
import {classicLocalSentences} from "../src/lib/ibismuh/native-classic-contract";
import {redactText} from "../src/lib/ibismuh/redact";
import type {TtsResult} from "../src/lib/ibismuh/providers/zai-tts";
import type {CommonsStillCandidate} from "../src/lib/ibismuh/commons-verified-still";

const topic="Wind turbine",voice="kokoro:am_michael" as const,base="http://127.0.0.1:3108";
const exactSources=[
 {id:"wiki-8309537-1389731027",pageId:8309537,revisionId:1389731027,excerptSha256:"47a185756a6192e76b5fcf0872d63a4552fca3cf5ab0742ea855e6de4a4605a9"},
 {id:"wiki-20541773-1394302852",pageId:20541773,revisionId:1394302852,excerptSha256:"36f77520671867e8a95e499a475e4816c7b4a83e4bc274029404e19b37c47311"}
] as const;
// Original paraphrases reviewed against pinned Wikipedia spans and DOE's
// primer. No generator mechanics/gearbox details that the retrieved lead lacks.
const candidateClaims=[
 [1,0,"A wind turbine uses the energy in moving air to produce electricity rather than treating wind as a fuel."],
 [1,1,"Many large wind turbines operate together in groups called wind farms, which generate electricity on a large scale."],
 [1,4,"Turbines come in different sizes and designs, including machines whose rotation takes place around horizontal or vertical axes."],
 [1,5,"A typical commercial horizontal-axis wind turbine has three blades on the upwind side of its tower."],
 [0,1,"The installation includes equipment that captures energy from the wind and helps keep the turbine pointed toward it."],
 [0,1,"The wind's captured energy drives mechanical rotation, and the installation converts that turning motion into electrical power."],
 [0,1,"Other components of the installation are responsible for controlling when the turbine starts and stops."],
 [0,4,"A complete design also considers the hub, generator, control equipment, supporting structure and foundation beneath the machine."],
 [0,5,"Finally, a wind power system must work with the electrical grid so the generated electricity can enter that wider network."]
] as const;
const reviewedPhotos=[
 {pageId:14624935,sourceTimestamp:"2011-03-16T22:55:08Z",sourceBytes:3267254,sourceSha1:"0c19ca0cbefddaca80a1326874a6eaef62cdd26c",contentHash:"c15277d820e018b173cd8779ca793d21bbbc341624f7176d1d329f5d9b1becd8",subject:["wind turbines","wind farm","tower","three blades","field"],claimIndex:1,visualNote:"Wide wind farm with fully visible turbines, not internal machinery; no visible people."},
 {pageId:46577226,sourceTimestamp:"2016-01-24T15:37:24Z",sourceBytes:3681280,sourceSha1:"ec4df2855eecdde98d61dd6a8fc56dc66ca8f094",contentHash:"0aef67f66668bf1b50e2f4ffd9e416f63068f1ccdfa46e563b76d9d5029dd09e",subject:["wind turbine","horizontal axis","tower","three blades","field"],claimIndex:3,visualNote:"Horizontal-axis turbine in open farmland, blades and tower visible; no people or internal machinery."}
] as const;
const sha=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const narrationText=candidateClaims.map(c=>c[2]).join(" ");
if(process.argv.includes("--static-contract")){
 assert.ok(evidenceWords(narrationText).length>=80&&evidenceWords(narrationText).length<=220);
 assert.equal(new Set(candidateClaims.map(c=>c[2])).size,candidateClaims.length);
 assert.ok(candidateClaims.every(c=>evidenceWords(c[2]).length>=5&&evidenceWords(c[2]).length<=40&&c[2].endsWith(".")));
 const {groupDirectionScript}=await import("../src/lib/ibismuh/authored-slide-direction");
 const groups=groupDirectionScript(narrationText);assert.equal(groups.map(g=>g.narration).join(" "),narrationText);assert.equal(groups.length,9);assert.equal(groups.reduce((n,g)=>n+g.durationMs,0),74000);
 const sentences=groups.flatMap(g=>classicLocalSentences(g.narration));assert.equal(sentences.length,9);
 const expected={voice,sentenceHashes:sentences.map(t=>sha(t))};
 assert.deepEqual(expected.sentenceHashes,[
  "c276f7c48b9b743ac8869b3029ebc0bb1262da3f534d0ddaedeb530ba33d708e",
  "77ff4fbfe04a7e04bc4049c5290f2e056389ec8157f8f5318fdfb5dc63e0b0b8",
  "910080bcb33156fbf16576180d470aa95363120841d8f6c98f766e42fa199597",
  "ebf688290a578b7d7ea897a2c5b876094c0ecd8e940def8c461b73c27b637a2f",
  "ebf2e9d6d4eb7a195af2667665d3fd2900afcb42fb24b7558d6c413f1fb86319",
  "53f6369478156971d3b234d0af89f880181a2d33bbe9691f898d1879598517d1",
  "f8acbf6784a12ec6be866f28b9925d9d3a1586fb50cde91435ba8d921ce2c690",
  "054673cde7d90cfa2316580abfcd958e95776e70ec8069791bbcb0c781ebe876",
  "9ae3539183437151c8062c13f11609eb4917b08cc60a47239afdf1bbc9d1f50b"
],"Exact approved sentence segmentation or byte drift");
 if(process.env.STUDIO_PROOF_EXPECTED_BATCH_FILE){assert.ok(path.isAbsolute(process.env.STUDIO_PROOF_EXPECTED_BATCH_FILE));await fs.writeFile(process.env.STUDIO_PROOF_EXPECTED_BATCH_FILE,JSON.stringify(expected),{flag:"wx",mode:0o600});}
 console.log(JSON.stringify({proofInputOnly:true,sourceWords:evidenceWords(narrationText).length,ruleGroups:groups.length,plannedMs:groups.reduce((n,g)=>n+g.durationMs,0),sentenceHashes:expected.sentenceHashes,noNetworkOrInference:true}));
 process.exit(0);
}
const out=process.env.STUDIO_SLIDES_REVIEWED_PROOF_DIR;
const dbUrl=process.env.DATABASE_URL;
assert.ok(out&&path.isAbsolute(out)&&dbUrl?.startsWith("file:/"));assert.ok(dbUrl);const dbFile=dbUrl.slice(5);
assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1");
assert.equal(process.env.STUDIO_PROOF_MEASURED_RETIME_APPROVED,"1");
const uploadRoot=process.env.IBISMUH_STUDIO_UPLOAD_ROOT;assert.ok(uploadRoot&&path.isAbsolute(uploadRoot));
assert.match(process.env.STUDIO_PROOF_BASE_SHA??"",/^[a-f0-9]{40}$/);
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER,"local");
assert.equal(process.env.IBISMUH_STUDIO_ENQUEUE_ONLY,"0");
assert.ok(process.env.IBISMUH_LOCAL_TTS_PYTHON&&path.isAbsolute(process.env.IBISMUH_LOCAL_TTS_PYTHON));
assert.ok(process.env.IBISMUH_LOCAL_TTS_MODEL_DIR&&path.isAbsolute(process.env.IBISMUH_LOCAL_TTS_MODEL_DIR));
await fs.mkdir(out,{recursive:true,mode:0o700});
let cookie="";
const receipt:Record<string,unknown>={kind:"reviewed-topic-native-slides-proof-r5",topic,voice,complete:false,qualityAccepted:false,productionBase:process.env.STUDIO_PROOF_BASE_SHA,appHead:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),automation:"Normal authenticated API, exact existing Director rows and UI Apply composition helper; human-reviewed claims and photos are inputs, not automatic discovery/semantic verification."};
let operation="runtime-preflight",lastCompleted="none";
const persistReceipt=()=>fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2));
const begin=async(label:string)=>{operation=label;receipt.operation=label;await persistReceipt();};
const stamp=async(stage:string)=>{receipt.stage=stage;lastCompleted=stage;receipt.lastCompleted=stage;await persistReceipt();};
type PublicSourceCategory="busy"|"timeout"|"http"|"invalid"|"transport";
class HttpRefusal extends Error{constructor(readonly status:number,method:string,p:string,readonly sourceCategory?:PublicSourceCategory){super(method+" "+p.split("?")[0]+" refused HTTP "+status);}}
async function readPublicSourceRefusal(r:Response):Promise<PublicSourceCategory|undefined>{
 // Inspect only a small local error JSON and retain only the explicit enum.
 // Never record the raw response, user session, token or provider details.
 if(!r.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return;
 const reader=r.body?.getReader();if(!reader)return;
 const chunks:Uint8Array[]=[];let bytes=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;if(value){bytes+=value.length;if(bytes>4096){await reader.cancel();return;}chunks.push(value);}}
  const value=JSON.parse(Buffer.concat(chunks).toString("utf8"))?.sourceCategory;
  if(value==="busy"||value==="timeout"||value==="http"||value==="invalid"||value==="transport")return value;
 }catch{/* Refusal category is optional; the HTTP status remains authoritative. */}
 finally{reader.releaseLock();}
}
async function call(p:string,body?:unknown,method=body===undefined?"GET":"POST",expect=200,headers:Record<string,string>={}){
 assert.ok(p.startsWith("/api/")&&!p.startsWith("//"));
 const r=await fetch(base+p,{method,redirect:"manual",headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120_000)});
 if(!cookie){const sc=r.headers.get("set-cookie");if(sc)cookie=sc.split(";")[0];}
 if(r.status!==expect){const sourceCategory=(p==="/api/videos/authored-slide-assets/commons"||p==="/api/research/evidence")?await readPublicSourceRefusal(r):undefined;throw new HttpRefusal(r.status,method,p,sourceCategory);}
 return r;
}
const api=async(p:string,body?:unknown,method=body===undefined?"GET":"POST",expect=200,headers:Record<string,string>={})=>(await call(p,body,method,expect,headers)).json();
async function saveBytes(p:string,name:string,max:number){
 const r=await call(p),reader=r.body?.getReader();assert.ok(reader);
 const chunks:Uint8Array[]=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;if(value){size+=value.length;if(size>max){await reader.cancel();throw Error("Artifact exceeds bounded capture");}chunks.push(value);}}
 const b=Buffer.concat(chunks);assert.ok(out);await fs.writeFile(path.join(out,name),b);return {sha256:sha(b),bytes:b.length};
}
await stamp("preflight");
try{
 await begin("registration-http");
 const reg=await api("/api/auth/register",{email:"slides-proof-"+randomBytes(6).toString("hex")+"@example.test",name:"Disposable proof owner",password:randomBytes(32).toString("base64url")},"POST",201);
 receipt.authShape={sessionCookiePresent:!!cookie,verificationUrlRelative:typeof reg.verification?.url==="string"&&reg.verification.url.startsWith("/api/auth/verify-email?")};
 await begin("registration-session-and-verification-shape");
 assert.ok(cookie&&reg.verification?.url?.startsWith("/api/auth/verify-email?"));await stamp("registered");
 await begin("verification-http");
 const verified=await fetch(base+reg.verification.url,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(15000)});
 receipt.verification={status:verified.status,expectedRelativeLocation:verified.headers.get("location")==="/?verified=ok"};
 await begin("verification-status-and-location");
 assert.equal(verified.status,307);await begin("verification-relative-location");assert.equal(verified.headers.get("location"),"/?verified=ok");await stamp("email-verified");
 await begin("settings-http");
 const settings=await api("/api/settings/ai");
 const safeCaps=["chat","tts","asr","image","video"];
 receipt.providerPreflight={capabilities:safeCaps.map(k=>{const v=settings.capabilities?.[k];return {name:k,present:!!v,keyAbsent:v?.hasKey===false,keysCount:v?.keys&&typeof v.keys==="object"?Object.keys(v.keys).length:null};}),zaiKeyAbsent:settings.zai?.hasKey===false,unreadableKeysAbsent:settings.unreadableKeys===undefined};
 await begin("settings-capability-key-absence");
 for(const [k,v] of Object.entries(settings.capabilities) as [string,{hasKey:boolean;keys:Record<string,unknown>}][]){const label=safeCaps.includes(k)?k:"other";await begin("settings-key-absent-"+label);assert.equal(v.hasKey,false,k+" credential present");await begin("settings-key-list-empty-"+label);assert.equal(Object.keys(v.keys).length,0);}
 await begin("settings-legacy-key-absence");
 assert.equal(settings.zai.hasKey,false);await begin("settings-unreadable-keys-absent");assert.equal(settings.unreadableKeys,undefined);await stamp("provider-credentials-absent");
 await begin("source-exact-pages-http");
 receipt.requestedEvidencePages=exactSources.map(s=>s.pageId);await persistReceipt();
 const {snapshot}=await api("/api/research/evidence",{action:"retrieve-pages",topic,pageIds:exactSources.map(s=>s.pageId),approved:true}) as {snapshot:TopicEvidenceSnapshot};
 // Capture safe public metadata BEFORE the pin checks, including mismatch.
 // Never upload article text, signed receipt, session, tokens or response body.
 receipt.observedSource={kindIsExpected:snapshot?.kind==="retrieved-encyclopedia-excerpt",count:Array.isArray(snapshot?.sources)?snapshot.sources.length:null,responseSha256:/^[a-f0-9]{64}$/.test(snapshot?.responseSha256??"")?snapshot.responseSha256:null,sources:Array.isArray(snapshot?.sources)?snapshot.sources.slice(0,4).map(s=>({pageId:Number.isSafeInteger(s?.pageId)?s.pageId:null,revisionId:Number.isSafeInteger(s?.revisionId)?s.revisionId:null,excerptSha256:/^[a-f0-9]{64}$/.test(s?.excerptSha256??"")?s.excerptSha256:null,actualExcerptSha256:typeof s?.excerpt==="string"?sha(s.excerpt):null})):[]};
 await begin("source-kind-and-count");
 assert.equal(snapshot.kind,"retrieved-encyclopedia-excerpt");await begin("source-count-exact");assert.equal(snapshot.sources.length,2);
 await begin("source-envelope-topic-and-signature");
 assert.equal(snapshot.version,1);assert.equal(snapshot.topic,topic);assert.match(snapshot.signature,/^[a-f0-9]{64}$/);assert.match(snapshot.responseSha256,/^[a-f0-9]{64}$/);
 await begin("source-complete-requested-page-set");
 assert.deepEqual(snapshot.sources.map(s=>s.pageId).sort((a,b)=>a-b),exactSources.map(s=>s.pageId).sort((a,b)=>a-b));
 for(const expected of exactSources){
   await begin("source-pin-id-"+expected.pageId);
   const actual=snapshot.sources.find(s=>s.id===expected.id);assert.ok(actual,"Source revision changed: stop for fresh review");
   for(const [k,v] of Object.entries(expected)){await begin("source-pin-"+expected.pageId+"-"+k);assert.equal(actual[k as keyof typeof expected],v);}
   await begin("source-pin-bytes-"+expected.pageId);assert.equal(sha(actual.excerpt),expected.excerptSha256);
 }
 await stamp("source-pins-verified");await begin("claim-source-span-lookup");
 const claims=candidateClaims.map(([i,n,text])=>{const source=snapshot.sources.find(s=>s.id===exactSources[i].id);assert.ok(source);const span=completedEvidenceSpans(source.excerpt)[n];assert.ok(span);return{sourceId:source.id,start:span.start,end:span.end,text};});
 await begin("claim-review-http");
 const {review}=await api("/api/research/evidence",{action:"review",topic,snapshot,claims,reviewed:true}) as {review:ReviewedTopicEvidence};
 receipt.claimReviewShape={claimCount:Array.isArray(review?.claims)?review.claims.length:null,scriptSha256:typeof review?.script==="string"?sha(review.script):null,expectedScriptSha256:sha(narrationText)};
 await begin("claim-review-script-and-count");
 assert.equal(review.script,narrationText);await begin("claim-review-count-exact");assert.equal(review.claims.length,claims.length);
 await begin("claim-review-signed-source-and-exact-claims");
 assert.equal(review.kind,"creator-reviewed-claims-not-fact-verified");assert.equal(review.version,1);assert.match(review.signature,/^[a-f0-9]{64}$/);assert.deepEqual(review.snapshot,snapshot);
 assert.deepEqual(review.claims.map(({sourceId,start,end,text})=>({sourceId,start,end,text})),claims);
 receipt.source={responseSha256:snapshot.responseSha256,sources:exactSources,claims:review.claims,primaryCrosscheck:"https://www.energy.gov/cmei/systems/how-do-wind-turbines-work",citationStatus:"Reviewed claim IDs preserved here and in current private draft; not bound as final-export citations."};
 await stamp("reviewed-source");
 const photos=new Map<number,{asset:AuthoredSlideAssetDTO;claimIndex:number}>();
 const importLog:unknown[]=[];receipt.imports=importLog;
 for(const photo of reviewedPhotos){
  const p="/api/videos/authored-slide-assets/commons";
  try{
  // Two previously inspected exact original photographs only, using the
  // explicit creator-selected public file ID route; no keyword discovery.
  await begin("commons-exact-preview-"+photo.pageId);
  const preview=await api(p,{action:"preview-source",pageId:photo.pageId,confirmedPublicSource:true}) as {candidate:CommonsStillCandidate;contentHash:string;reviewToken:string};
  const candidate=preview?.candidate;
  receipt.observedPhoto={requestedPageId:photo.pageId,pageId:Number.isSafeInteger(candidate?.pageId)?candidate.pageId:null,sourceSha1:/^[a-f0-9]{40}$/.test(candidate?.sourceSha1??"")?candidate.sourceSha1:null,sourceTimestamp:/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(candidate?.sourceTimestamp??"")?candidate.sourceTimestamp:null,sourceBytes:Number.isSafeInteger(candidate?.sourceBytes)?candidate.sourceBytes:null,cc0:candidate?.licenseLabel==="CC0-1.0",expectedHash:photo.contentHash,previewHash:/^[a-f0-9]{64}$/.test(preview?.contentHash??"")?preview.contentHash:null,metadataHash:candidate?sha(JSON.stringify(candidate)):null};
  await begin("commons-exact-preview-pin-"+photo.pageId);
  assert.equal(candidate?.pageId,photo.pageId);assert.equal(candidate.source,"wikimedia-commons");assert.equal(candidate.sourceSha1,photo.sourceSha1);
  assert.equal(candidate.sourceTimestamp,photo.sourceTimestamp);assert.equal(candidate.sourceBytes,photo.sourceBytes);assert.equal(candidate.mime,"image/jpeg");
  assert.equal(candidate.licenseLabel,"CC0-1.0");assert.equal(candidate.licenseUrl,"https://creativecommons.org/publicdomain/zero/1.0/");
  assert.equal(candidate.reviewRequired,true);assert.equal(candidate.faceStatus,"unknown");
  assert.equal(preview.contentHash,photo.contentHash,"Reviewed original photo changed");
  await begin("commons-import-"+photo.pageId);
  const {asset}=await api(p,{action:"import",reviewToken:preview.reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:photo.subject,observedAction:[],faceStatus:"none"},"POST",201) as {asset:AuthoredSlideAssetDTO};
  receipt.observedImportedPhoto={pageId:photo.pageId,hash:/^[a-f0-9]{64}$/.test(asset?.contentHash??"")?asset.contentHash:null,bytes:Number.isSafeInteger(asset?.bytes)?asset.bytes:null,cc0:asset?.licenseLabel==="CC0-1.0"};
  await begin("commons-imported-binding-"+photo.pageId);
  assert.equal(asset.contentHash,photo.contentHash);assert.equal(asset.licenseLabel,candidate.licenseLabel);assert.equal(asset.licenseUrl,candidate.licenseUrl);
  assert.equal(asset.sourcePageUrl,candidate.sourcePageUrl);assert.equal(asset.attributionText,candidate.creator);assert.equal(asset.bytes,candidate.sourceBytes);assert.equal(asset.width,candidate.width);assert.equal(asset.height,candidate.height);
  photos.set(photo.pageId,{asset,claimIndex:photo.claimIndex});importLog.push({pageId:photo.pageId,status:"approved",visualNote:photo.visualNote,assetId:asset.assetId,sha256:asset.contentHash,source:asset.sourcePageUrl,license:asset.licenseUrl,metadataHash:sha(JSON.stringify(candidate))});
  }catch(e){importLog.push({pageId:photo.pageId,status:e instanceof HttpRefusal?"source-unavailable":"verification-refused",operation,...(e instanceof HttpRefusal?{http:e.status,...(e.sourceCategory?{sourceCategory:e.sourceCategory}:{})}:{})});await persistReceipt();throw e;}
 }
 assert.equal(photos.size,2,"Both reviewed original photographs must remain verified");receipt.imports=importLog;await stamp("reviewed-catalog");
 const direct={action:"direct",topic,script:review.script,aspect:"16:9",audience:"New students",purpose:"Explain a concept",contentPolicy:"standard",review};
 await begin("source-direction-http");
 const response=await api("/api/research/evidence",direct) as {draft:AuthoredSlideDirectionDraft;sceneClaims:ReturnType<typeof claimSceneMap>};
 await begin("direction-source-and-claim-bindings");
 const {draft,sceneClaims}=response;assert.deepEqual(sceneClaims,claimSceneMap(review,draft.rows));assert.equal(draft.rows.map(r=>r.narration).join(" "),review.script);
 assert.equal(draft.rows.length,9,"Exact nine-scene direction drift");
 await begin("reviewed-visual-selection");
 const selections=new Map<string,AuthoredSlideAssetDTO>(),used=new Set<string>();
 const decisions:unknown[]=[];
 for(const row of draft.rows){
   const bound=sceneClaims.find(s=>s.sceneRef===row.sceneRef);assert.ok(bound);
   // Both photos are broad exterior depictions. Only their specifically
   // reviewed claims (wind farm / turbine's external blades and tower), not
   // generators or control interiors, can justify their placement.
   const permitted=[...photos.values()].find(p=>bound.claimIds.includes(review.claims[p.claimIndex].id)&&!used.has(p.asset.assetId)&&row.candidates.some(c=>c.asset.assetId===p.asset.assetId));
   if(permitted){selections.set(row.sceneRef,permitted.asset);used.add(permitted.asset.assetId);}
   decisions.push({sceneRef:row.sceneRef,candidates:row.candidates.map(c=>({assetId:c.asset.assetId,reason:c.matchReason})),selected:permitted?.asset.assetId??null,claimIds:bound.claimIds});
 }
 // Exact normal UI Apply projection, not authoring content or layout by
 // hand. composeReviewedPhotoSequence is the production cinematic helper.
 await begin("native-cinematic-apply-projection");
 const applied=draft.rows.map((row,i)=>{const image=selections.get(row.sceneRef)??null;return {...blankPersonalRow(i+1,image?(row.layout==="steps"?"steps":"photo"):row.layout),durationMs:row.durationMs,headline:row.headline,narration:row.narration,steps:row.steps??["","",""],image,imageBusy:false,fit:"contain" as const};});
 const cinematic=composeReviewedPhotoSequence(applied,{aspect:"16:9",narrated:true,captions:true,music:false});
 const rows=cinematic?.rows??applied;
 // Count source-bound illustration availability but do not auto-attest a
 // never-reviewed drawing; this proof has no owner-approved diagram bytes.
 const diagramOffers=rows.flatMap(r=>r.image?[]:[suggestProcessIllustration(r.narration,r.durationMs)??suggestSourceTopologyIllustration(r.narration,r.durationMs)].flatMap(d=>d?[{scene:r.key,sha256:sha(d.svg),topology:d.topology??"illustrated-process"}]:[]));
 const initialTotal=rows.reduce((n,r)=>n+r.durationMs,0);assert.equal(initialTotal,74000,"Exact original reviewed clock drift");
 receipt.storyboard={method:draft.method,fingerprint:draft.draftFingerprint,catalogFingerprint:draft.catalogFingerprint,rows:draft.rows,decisions,claimToScenes:sceneClaims,diagramOffersNotApplied:diagramOffers,creatorSelectedPhotos:selections.size,cinematicRoles:cinematic?.changed??0,distinctImages:used.size,visualVarietyTargetMet:used.size>=4,plannedMs:initialTotal,manualDeckEdits:0};
 await stamp("native-storyboard");
 await begin("private-draft-project-projection");
 const privateDraft=blankPersonalCreation();privateDraft.form={...privateDraft.form,expanded:true,topic,aspect:"16:9",voice,captions:true,...(cinematic?{captionProfile:"balanced-readable-v1",captionAppearance:cinematic.captionAppearance}:{}),rows:rows.map(({image,imageBusy,...r})=>{void imageBusy;return {...r,pendingImage:image?{assetId:image.assetId,contentHash:image.contentHash}:null};})};
 privateDraft.director={...privateDraft.director,script:review.script,reviewedEvidence:review,audience:"New students"};
 const ep="/api/videos/authored-slides/creation-draft",before=await api(ep) as PersonalCreationReceipt;
 await begin("private-draft-save-http");
 const saved=await api(ep,{action:"save",expectedRevision:before.revision,scopeToken:before.scopeToken,draft:privateDraft},"PUT") as PersonalCreationReceipt;
 assert.ok(saved.revision&&!saved.warning);
 await begin("private-draft-readback");
 const read=await api(ep) as PersonalCreationReceipt;assert.equal(read.revision,saved.revision);assert.deepEqual(read.draft?.director.reviewedEvidence,review);assert.deepEqual(read.draft?.form,privateDraft.form);
 const body={topic,aspect:"16:9",voice,captions:true,music:null,...(cinematic?{captionProfile:"balanced-readable-v1",captionAppearance:cinematic.captionAppearance}:{}),rows:rows.map(r=>({layout:r.layout,durationMs:r.durationMs,headline:r.headline,narration:r.narration,...(r.presentation?{presentation:r.presentation}:{}),...(r.layout==="steps"?{steps:r.steps}:{}),...(r.image?{image:{assetId:r.image.assetId,fit:r.fit}}:{})}))};
 assert.ok(matchesAuthoredSubmission(body,privateDraft.form));
 await begin("native-project-create-http");
 const {video}=await api("/api/videos/authored-slides",body,"POST",201,draftSubmissionHeaders({revision:saved.revision,scopeToken:saved.scopeToken}));
 const initialId=String(video.id),rootFor=(id:string)=>"/api/videos/"+encodeURIComponent(id),initialRoot=rootFor(initialId);
 const initialDeck=readAuthoredSlidesDeck(JSON.stringify(video.authoredSlideDeck));assert.equal(initialDeck.version,5,"Only established V5 measured recovery");
 if(initialDeck.version!==5)throw Error("Expected V5");assert.equal(initialDeck.durationProfile,undefined);
 assert.equal(initialDeck.rows.length,9);assert.equal(initialDeck.rows.reduce((n,r)=>n+r.durationMs,0),74000);
 assert.equal(initialDeck.rows.map(r=>r.narration).join(" "),review.script);assert.equal(initialDeck.voice,voice);
 assert.equal(initialDeck.rows.flatMap(r=>classicLocalSentences(r.narration)).length,9,"Exact nine sentence batch required");
 let activeId=initialId,deck:AuthoredSlidesDeckV5=initialDeck,root=initialRoot,nPath=root+"/authored-slides/narration";
 const initialJson=(()=>{const a=new DatabaseSync(dbFile,{readOnly:true});try{return (a.prepare("SELECT authoredSlideDeckJson FROM Video WHERE id=?").get(initialId) as {authoredSlideDeckJson:string}).authoredSlideDeckJson;}finally{a.close();}})();
 receipt.project={deckFingerprint:initialDeck.fingerprint,rows:initialDeck.rows.length,version:initialDeck.version};await stamp("native-project");
 await begin("narration-enqueue-http");
 await api(nPath,{action:"generate",expectedFingerprint:initialDeck.fingerprint},"POST",202); // ONLY synthesis enqueue
 type JobRow={id:string;status:string;attempts:number;error:string|null;label:string|null;payload:string|null;resultJson:string|null;leaseToken:number;cancelRequested:number};
 const safeDetail=(v:unknown)=>typeof v==="string"?redactText(v).replace(/\/(?:workspace|opt|run|builds)\/[^\s"'<>]+/g,"<path>").replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"<email>").slice(0,500):null;
 const waitJob=async(entityId:string,kind:string,timeout:number)=>{
   const deadline=Date.now()+timeout;
   while(Date.now()<deadline){
    const jobs=(await api("/api/jobs?limit=100")).jobs.filter((j:{entityId:string;kind:string})=>j.entityId===entityId&&j.kind===kind);
    assert.ok(jobs.length<=1,"Duplicate job refused");
    assert.ok(dbUrl);
    const inspect=new DatabaseSync(dbFile,{readOnly:true});
    let actual:JobRow|undefined;
    try{const observed=inspect.prepare("SELECT id,status,attempts,error,label,payload,resultJson,leaseToken,cancelRequested FROM Job WHERE entityId=? AND kind=?").all(entityId,kind) as unknown as JobRow[];assert.ok(observed.length<=1,"Duplicate persisted job refused");actual=observed[0];}finally{inspect.close();}
    if(actual&&((actual.status==="pending"&&actual.attempts>0)||actual.attempts>1)){
      receipt.jobFailure={kind,stage:operation,status:actual.status,attempts:actual.attempts,error:safeDetail(actual.error),label:safeDetail(actual.label),retryDetected:true};await persistReceipt();
      await api(rootFor(entityId)+"/cancel",{});throw Error(kind+" retry detected and cancelled through normal route");
    }
    if(actual?.status==="done"&&jobs[0]?.status==="done"){assert.equal(actual.attempts,1);return actual;}
    if(actual&&["failed","cancelled","interrupted"].includes(actual.status)){receipt.jobFailure={kind,stage:operation,status:actual.status,attempts:actual.attempts,error:safeDetail(actual.error),label:safeDetail(actual.label)};await persistReceipt();throw Error(kind+" terminal "+actual.status);}
    await sleep(1000);
   }
   receipt.jobFailure={kind,stage:operation,status:"timeout"};await persistReceipt();
   await api(rootFor(entityId)+"/cancel",{});
   throw Error(kind+" timeout; no harness retry");
 };
 await begin("initial-narration-v1-job-wait");
 const sourceJob=await waitJob(initialId,"voiceover",15*60_000);
 assert.deepEqual(JSON.parse(sourceJob.payload??"null"),{authoredNarration:{version:1,deckFingerprint:initialDeck.fingerprint}});
 await begin("initial-narration-state-readback");
 let n=await api(nPath) as AuthoredSlidesNarrationState;
 let measuredTake:MeasuredTake|undefined,recoveredParts:readonly TtsResult[]|undefined;
 if(n.retimeRequired){
   // #276: an overrun persists a lease-fenced exact raw take, NOT an
   // approved narration. No new synthesis; explicit extend-only recovery.
   receipt.retimeRequired={fingerprint:n.retimeRequired.fingerprint,rows:n.retimeRequired.rows};await stamp("measured-retime-required");
   assert.equal(n.narration,null);assert.equal(n.retimeRequired.rows.length,9);
   assert.ok(sourceJob.resultJson);measuredTake=JSON.parse(sourceJob.resultJson) as MeasuredTake;
   assert.equal(measuredTake.fingerprint,n.retimeRequired.fingerprint);assert.equal(measuredTake.sourceVideoId,initialId);assert.equal(measuredTake.jobId,sourceJob.id);assert.equal(measuredTake.deckFingerprint,initialDeck.fingerprint);assert.equal(measuredTake.voice,voice);assert.equal(measuredTake.sampleRate,24000);assert.equal(measuredTake.leaseToken,sourceJob.leaseToken);
   assert.equal(measuredTake.key,measuredTakeKey(initialId,initialDeck.fingerprint,sourceJob.id,measuredTake.leaseToken));
   const rawFile=path.resolve(uploadRoot,measuredTake.key);assert.ok(rawFile.startsWith(path.resolve(uploadRoot)+path.sep));const rawReal=await fs.realpath(rawFile);assert.ok(rawReal.startsWith(await fs.realpath(uploadRoot)+path.sep));assert.ok((await fs.stat(rawReal)).size<=5_000_000);
   const raw=await fs.readFile(rawReal);assert.equal(raw.length,measuredTake.bytes);assert.equal(sha(raw),measuredTake.sha256);
   await fs.writeFile(path.join(out,"measured-provisional.wav"),raw);receipt.provisionalRaw={sha256:sha(raw),bytes:raw.length,sampleRate:measuredTake.sampleRate,rows:measuredTake.rows};
   await stamp("provisional-audio-captured");
   recoveredParts=recoverMeasuredParts(initialDeck,measuredTake,raw);assert.equal(recoveredParts.length,9);
   assert.equal(measuredTake.rows.length,9);assert.ok(measuredTake.rows.every((r,i)=>r.sceneRef===initialDeck.rows[i].sceneRef&&r.oldMs===initialDeck.rows[i].durationMs&&r.nextMs>=r.oldMs&&r.parts.length===1));assert.ok(measuredTake.rows.some(r=>r.nextMs>r.oldMs));
   const predicted=retimedDeck(initialDeck,measuredTake.rows);
   const rawRate=measuredTake.sampleRate;assert.deepEqual(n.retimeRequired.rows,measuredTake.rows.map(r=>({sceneRef:r.sceneRef,oldMs:r.oldMs,nextMs:r.nextMs,measuredMs:Math.ceil(r.sourceSamples*1000/rawRate)})));
   // Explicit creator scope: extend only, exact take fingerprint, no filler,
   // no edits to reviewed narration/image/composition, no repeat generate.
   await begin("approved-measured-retime-http");
   const successor=await api(nPath,{action:"retime",expectedFingerprint:initialDeck.fingerprint,expectedTakeFingerprint:measuredTake.fingerprint},"POST",201);
   activeId=String(successor.video.id);assert.notEqual(activeId,initialId);root=rootFor(activeId);nPath=root+"/authored-slides/narration";
   const next=readAuthoredSlidesDeck(JSON.stringify(successor.video.authoredSlideDeck));assert.equal(next.version,5);if(next.version!==5)throw Error("Retimed deck not V5");
   assert.equal(next.fingerprint,predicted.fingerprint);assert.deepEqual(next.rows,predicted.rows);assert.equal(next.rows.map(r=>r.narration).join(" "),review.script);assert.equal(next.voice,initialDeck.voice);
   assert.equal(successor.video.authoredSlideLineage.parentId,initialId);assert.equal(successor.video.authoredSlideLineage.rootId,video.authoredSlideLineage.rootId);assert.equal(successor.video.authoredSlideLineage.revision,video.authoredSlideLineage.revision+1);assert.equal(successor.video.authoredSlideLineage.current,true);
   deck=next;
   receipt.retimedSuccessor={sourceDeckFingerprint:initialDeck.fingerprint,takeFingerprint:measuredTake.fingerprint,deckFingerprint:deck.fingerprint,oldTotalMs:initialTotal,newTotalMs:deck.rows.reduce((n,r)=>n+r.durationMs,0),revision:successor.video.authoredSlideLineage.revision,sourceNarrationPreserved:true};
   await stamp("measured-successor-created");
   await begin("successor-v2-reuse-job-wait");
   const reuse=await waitJob(activeId,"voiceover",5*60_000); // auto-enqueued by retime, never generate again
   assert.deepEqual(JSON.parse(reuse.payload??"null"),{authoredNarration:{version:2,deckFingerprint:deck.fingerprint,sourceVideoId:initialId,sourceJobId:sourceJob.id,sourceTakeFingerprint:measuredTake.fingerprint}});
   await begin("successor-narration-readback");n=await api(nPath) as AuthoredSlidesNarrationState;
   assert.ok(!n.retimeRequired);assert.ok(n.narration&&!n.narration.approved);assert.equal(n.narration.rows.length,9);
   assert.deepEqual(n.narration.rows.map(r=>r.sentenceSamples.map(p=>p.sourceSamples)),measuredTake.rows.map(r=>r.parts.map(p=>p.samples)));
 }else{
   assert.equal(sourceJob.resultJson,null);receipt.retimedSuccessor=null;
 }
 assert.ok(n.narration&&!n.narration.approved);assert.equal(n.narration.voice,voice);assert.equal(n.narration.rows.length,9);
 const total=deck.rows.reduce((sum,r)=>sum+r.durationMs,0);
 assert.equal(deck.rows.map(r=>r.narration).join(" "),review.script);
 receipt.measuredAudio={fingerprint:n.narration.fingerprint,rows:n.narration.rows,receipt:n.narration.receipt,review:"Technical proof-only approval of exact measured audio; actual listening and artistic acceptance pending."};
 await begin("narration-audio-capture");
 const audio=await saveBytes(n.narration.audioUrl,"measured-narration.wav",80*1024*1024);receipt.narrationArtifact=audio;await stamp("measured-audio-captured");
 assert.ok(n.narration.rows.every(r=>r.speechSamples>0&&r.speechSamples+r.paddedSamples===r.endSample-r.startSample));
 if(measuredTake&&recoveredParts){
   // Independently reconvert the already measured raw bytes using the
   // production assembly function. No TTS call. Exact final WAV byte
   // equality proves the successor used the same nine measured sentences.
   const diagnostic=await fs.mkdtemp(path.join(path.dirname(out),"verify-reuse-"));
   try{
     const checked=await assembleAuthoredNarration(deck,recoveredParts,diagnostic,async()=>{});
     assert.equal(sha(checked.wav),audio.sha256);assert.deepEqual(checked.rows,n.narration.rows);
     assert.equal(checked.sourceSampleRate,measuredTake.sampleRate);
     receipt.exactReuse={rawTakeSha256:measuredTake.sha256,finalWavSha256:audio.sha256,sentenceCount:recoveredParts.length,sourceSentenceHashes:measuredTake.rows.flatMap(r=>r.parts.map(p=>p.sha256)),reconstructionMatches:true,workerPayloadVersion:2,noSecondGenerateAction:true};
     await stamp("exact-measured-audio-reuse-verified");
   }finally{await fs.rm(diagnostic,{recursive:true,force:true});}
 }
 const beforeApproval=new DatabaseSync(dbFile,{readOnly:true});try{
  const original=beforeApproval.prepare("SELECT authoredSlideDeckJson,authoredSlideNarrationJson,hasVoiceover FROM Video WHERE id=?").get(initialId) as {authoredSlideDeckJson:string;authoredSlideNarrationJson:string|null;hasVoiceover:number};
  assert.equal(original.authoredSlideDeckJson,initialJson);
  if(measuredTake){assert.equal(original.authoredSlideNarrationJson,null);assert.equal(original.hasVoiceover,0);}
 }finally{beforeApproval.close();}

 await begin("narration-approve-http");
 await api(nPath,{action:"approve",expectedFingerprint:deck.fingerprint,expectedNarrationFingerprint:n.narration.fingerprint});
 await begin("captions-readback");
 const approved=await api(nPath) as AuthoredSlidesNarrationState;assert.ok(approved.narration?.approved&&approved.captions);
 receipt.captionTimingSource=approved.captions.timingSource;const cues=approved.captions.cues;
 const srt=await saveBytes(approved.captions.srtUrl,"captions.srt",1024*1024);receipt.srt=srt;
 await begin("render-enqueue-http");
 await api(root+"/render",{mode:"slides",expectedFingerprint:deck.fingerprint,music:false,subtitles:true},"POST",202);
 await begin("render-job-wait");
 await waitJob(activeId,"render",25*60_000);
 // Preserve native output, probe, and contact sheet BEFORE secondary checks.
 await begin("native-mp4-capture");
 const artifact=await saveBytes(root+"/mp4","final.mp4",200*1024*1024);
 receipt.artifact=artifact;await stamp("native-video-captured");
 const videoFile=path.join(out,"final.mp4");
 await begin("native-ffprobe-capture");
 const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_format","-show_streams","-of","json",videoFile],{encoding:"utf8",timeout:30000}));
 await fs.writeFile(path.join(out,"ffprobe.json"),JSON.stringify({format:{duration:probe.format.duration,size:probe.format.size},streams:probe.streams.map(({codec_name,codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels}:Record<string,unknown>)=>({codec_name,codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels}))},null,2));
 await begin("native-contact-sheet-capture");
 let cursor=0;const frames:string[]=[];
 for(const [i,row] of deck.rows.entries()){const pic=path.join(out,"scene-"+String(i+1).padStart(2,"0")+".jpg");execFileSync("ffmpeg",["-nostdin","-v","error","-ss",String((cursor+row.durationMs*.55)/1000),"-i",videoFile,"-frames:v","1","-vf","scale=480:270","-y",pic],{timeout:30000});cursor+=row.durationMs;frames.push(pic);}
 const {default:sharp}=await import("sharp");
 await sharp({create:{width:1440,height:Math.ceil(frames.length/3)*270,channels:3,background:"#101820"}}).composite(frames.map((input,i)=>({input,left:(i%3)*480,top:Math.floor(i/3)*270}))).jpeg({quality:85}).toFile(path.join(out,"contact-sheet.jpg"));
 await stamp("native-video-probe-contact-captured");
 await begin("final-native-receipt-readback");
 const state=await api(root+"/authored-slides") as AuthoredSlidesState;assert.equal(state.finalReady,true);assert.equal(state.deck.fingerprint,deck.fingerprint);
 assert.ok(dbUrl);const audit=new DatabaseSync(dbFile,{readOnly:true});
 try{
  const stored=audit.prepare("SELECT authoredSlideArtifactsJson,musicEnabled FROM Video WHERE id=?").get(activeId) as {authoredSlideArtifactsJson:string;musicEnabled:number};
  const native=JSON.parse(stored.authoredSlideArtifactsJson).final;
  // Do not export storage key or job lease identifiers from the isolated DB.
  receipt.nativeQc={version:native.version,sha256:native.sha256,bytes:native.bytes,frames:native.frames,blackFrames:native.blackFrames,audioStreams:native.audioStreams,captionQc:native.captionQc,narrationQc:native.narrationQc,photoEditorialQc:native.photoEditorialQc??[],photoSignalQc:native.photoSignalQcs??[],guidedFlowQc:native.guidedFlowQc??[]};
  const jobs=audit.prepare("SELECT entityId,kind,status,attempts FROM Job ORDER BY kind,entityId").all();const usage=audit.prepare("SELECT provider,capability,ok,costMicroUsd,COUNT(*) AS n FROM UsageRecord GROUP BY provider,capability,ok,costMicroUsd").all();const reservations=audit.prepare("SELECT COUNT(*) AS n FROM SpendReservation").get();
  const gateLines=(await fs.readFile(path.join(path.dirname(out),"one-shot-launch.log"),"utf8").catch(()=>"missing-gate-receipt")).trim().split("\n");
  receipt.audit={localWorkerLaunches:gateLines,jobs:jobs.map(j=>({kind:j.kind,status:j.status,attempts:j.attempts,identity:j.entityId===initialId?"initial":j.entityId===activeId?"active-successor":"unexpected"})),usage,reservations,visualTargetMet:used.size>=4,pacingPaddingMs:n.narration.rows.map(r=>r.paddedSamples/48)};
  await stamp("secondary-audit-captured");
  assert.deepEqual(gateLines,["attempt","exec-official-worker"],"Exactly one official local inference launch");
  assert.equal(stored.musicEnabled,0);
  assert.equal(jobs.length,measuredTake?3:2);assert.ok(jobs.every(j=>j.status==="done"&&j.attempts===1));
  assert.equal(jobs.filter(j=>j.entityId===activeId&&j.kind==="render").length,1);
  assert.equal(jobs.filter(j=>j.entityId===initialId&&j.kind==="voiceover").length,1);
  if(measuredTake)assert.equal(jobs.filter(j=>j.entityId===activeId&&j.kind==="voiceover").length,1);
  const original=audit.prepare("SELECT authoredSlideDeckJson,authoredSlideNarrationJson,hasVoiceover FROM Video WHERE id=?").get(initialId) as {authoredSlideDeckJson:string;authoredSlideNarrationJson:string|null;hasVoiceover:number};
  assert.equal(original.authoredSlideDeckJson,initialJson);if(measuredTake){assert.equal(original.authoredSlideNarrationJson,null);assert.equal(original.hasVoiceover,0);}
  assert.equal(usage.length,0,"Native direct local Slides should not dispatch provider-metered requests");assert.equal(reservations?.n,0);
  assert.equal(native.sha256,artifact.sha256);assert.equal(native.frames,total*30/1000);assert.equal(native.blackFrames,0);assert.equal(native.audioStreams,1);
  assert.ok(native.captionQc.minGlyphRecall>=.98&&native.captionQc.minPanelRecall>=.95);
  assert.ok(native.narrationQc.integratedLUFS>=-18&&native.narrationQc.integratedLUFS<=-14&&native.narrationQc.truePeakDBTP<=-1);
  assert.equal(evidenceWords(cues.map(c=>c.text).join(" ")).join(" "),evidenceWords(review.script).join(" "));
  const pic=probe.streams.find((s:{codec_type:string})=>s.codec_type==="video");assert.equal(pic.width,1920);assert.equal(pic.height,1080);assert.equal(pic.r_frame_rate,"30/1");
  assert.equal(probe.streams.filter((s:{codec_type:string})=>s.codec_type==="audio").length,1);assert.ok(Math.abs(Number(probe.format.duration)-total/1000)<.1);
 }finally{audit.close();}
 receipt.complete=true;await stamp("native-export-complete");
}catch(e){
 const line=e instanceof Error?e.stack?.match(/native-slides-reviewed-proof\.mts:(\d+):(\d+)/u):null;
 receipt.failure={operation,lastCompleted,type:e instanceof HttpRefusal?"HttpRefusal":e instanceof Error?e.name:"Unknown",...(e instanceof HttpRefusal?{httpStatus:e.status,...(e.sourceCategory?{sourceCategory:e.sourceCategory}:{})}:{}),...(line?{harnessLine:Number(line[1]),harnessColumn:Number(line[2])}:{})};
 receipt.stage="stopped";await persistReceipt();throw Error("Proof stopped at "+operation+"; inspect sanitized receipt. No retry.");
}
