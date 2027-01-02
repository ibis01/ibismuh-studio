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
import type {AuthoredSlideAssetDTO,AuthoredSlidesNarrationState,AuthoredSlidesState} from "../src/lib/ibismuh/authored-slides-contract";
import {composeReviewedPhotoSequence} from "../src/lib/ibismuh/authored-slide-editorial-sequence";
import {blankPersonalCreation,blankPersonalRow,type PersonalCreationReceipt} from "../src/lib/ibismuh/personal-creation-draft-contract";
import {draftSubmissionHeaders} from "../src/lib/ibismuh/personal-creation-draft-submission-proof";
import {matchesAuthoredSubmission} from "../src/lib/ibismuh/personal-creation-draft-submission-contract";
import {suggestProcessIllustration,suggestSourceTopologyIllustration} from "../src/lib/ibismuh/authored-process-illustration";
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
 {query:"Wind turbines1",pageId:14624935,sourceSha1:"0c19ca0cbefddaca80a1326874a6eaef62cdd26c",contentHash:"c15277d820e018b173cd8779ca793d21bbbc341624f7176d1d329f5d9b1becd8",subject:["wind turbines","wind farm","tower","three blades","field"],claimIndex:1,visualNote:"Wide wind farm with fully visible turbines, not internal machinery; no visible people."},
 {query:"Wind turbine in lush field Austria",pageId:46577226,sourceSha1:"ec4df2855eecdde98d61dd6a8fc56dc66ca8f094",contentHash:"0aef67f66668bf1b50e2f4ffd9e416f63068f1ccdfa46e563b76d9d5029dd09e",subject:["wind turbine","horizontal axis","tower","three blades","field"],claimIndex:3,visualNote:"Horizontal-axis turbine in open farmland, blades and tower visible; no people or internal machinery."}
] as const;
const sha=(b:Uint8Array|string)=>createHash("sha256").update(b).digest("hex");
const narrationText=candidateClaims.map(c=>c[2]).join(" ");
if(process.argv.includes("--static-contract")){
 assert.ok(evidenceWords(narrationText).length>=80&&evidenceWords(narrationText).length<=220);
 assert.equal(new Set(candidateClaims.map(c=>c[2])).size,candidateClaims.length);
 assert.ok(candidateClaims.every(c=>evidenceWords(c[2]).length>=5&&evidenceWords(c[2]).length<=40&&c[2].endsWith(".")));
 const {groupDirectionScript}=await import("../src/lib/ibismuh/authored-slide-direction");
 const groups=groupDirectionScript(narrationText);assert.equal(groups.map(g=>g.narration).join(" "),narrationText);
 console.log(JSON.stringify({proofInputOnly:true,sourceWords:evidenceWords(narrationText).length,ruleGroups:groups.length,plannedMs:groups.reduce((n,g)=>n+g.durationMs,0),noNetworkOrInference:true}));
 process.exit(0);
}
const out=process.env.STUDIO_SLIDES_REVIEWED_PROOF_DIR;
const dbUrl=process.env.DATABASE_URL;
assert.ok(out&&path.isAbsolute(out)&&dbUrl?.startsWith("file:/"));
assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1");
assert.match(process.env.STUDIO_PROOF_BASE_SHA??"",/^[a-f0-9]{40}$/);
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER,"local");
assert.equal(process.env.IBISMUH_STUDIO_ENQUEUE_ONLY,"0");
assert.ok(process.env.IBISMUH_LOCAL_TTS_PYTHON&&path.isAbsolute(process.env.IBISMUH_LOCAL_TTS_PYTHON));
assert.ok(process.env.IBISMUH_LOCAL_TTS_MODEL_DIR&&path.isAbsolute(process.env.IBISMUH_LOCAL_TTS_MODEL_DIR));
await fs.mkdir(out,{recursive:true,mode:0o700});
let cookie="";
const receipt:Record<string,unknown>={kind:"reviewed-topic-native-slides-proof",topic,voice,complete:false,qualityAccepted:false,productionBase:process.env.STUDIO_PROOF_BASE_SHA,appHead:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),automation:"Normal authenticated API, exact existing Director rows and UI Apply composition helper; human-reviewed claims and photos are inputs, not automatic discovery/semantic verification."};
const stamp=async(stage:string)=>{receipt.stage=stage;await fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2));};
class HttpRefusal extends Error{constructor(readonly status:number,method:string,p:string){super(method+" "+p.split("?")[0]+" refused HTTP "+status);}}
async function call(p:string,body?:unknown,method=body===undefined?"GET":"POST",expect=200,headers:Record<string,string>={}){
 assert.ok(p.startsWith("/api/")&&!p.startsWith("//"));
 const r=await fetch(base+p,{method,redirect:"manual",headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120_000)});
 if(!cookie){const sc=r.headers.get("set-cookie");if(sc)cookie=sc.split(";")[0];}
 if(r.status!==expect)throw new HttpRefusal(r.status,method,p);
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
 const reg=await api("/api/auth/register",{email:"slides-proof-"+randomBytes(6).toString("hex")+"@example.test",name:"Disposable proof owner",password:randomBytes(32).toString("base64url")},"POST",201);
 assert.ok(cookie&&reg.verification?.url?.startsWith("/api/auth/verify-email?"));
 const verified=await fetch(base+reg.verification.url,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(15000)});assert.equal(verified.status,307);assert.equal(verified.headers.get("location"),"/?verified=ok");
 const settings=await api("/api/settings/ai");
 for(const [k,v] of Object.entries(settings.capabilities) as [string,{hasKey:boolean;keys:Record<string,unknown>}][]){assert.equal(v.hasKey,false,k+" credential present");assert.equal(Object.keys(v.keys).length,0);}
 assert.equal(settings.zai.hasKey,false);assert.equal(settings.unreadableKeys,undefined);
 const {snapshot}=await api("/api/research/evidence",{action:"retrieve",topic,approved:true}) as {snapshot:TopicEvidenceSnapshot};
 assert.equal(snapshot.kind,"retrieved-encyclopedia-excerpt");assert.equal(snapshot.sources.length,2);
 for(const expected of exactSources){
   const actual=snapshot.sources.find(s=>s.id===expected.id);assert.ok(actual,"Source revision changed: stop for fresh review");
   for(const [k,v] of Object.entries(expected))assert.equal(actual[k as keyof typeof expected],v);
   assert.equal(sha(actual.excerpt),expected.excerptSha256);
 }
 const claims=candidateClaims.map(([i,n,text])=>{const source=snapshot.sources.find(s=>s.id===exactSources[i].id);assert.ok(source);const span=completedEvidenceSpans(source.excerpt)[n];assert.ok(span);return{sourceId:source.id,start:span.start,end:span.end,text};});
 const {review}=await api("/api/research/evidence",{action:"review",topic,snapshot,claims,reviewed:true}) as {review:ReviewedTopicEvidence};
 assert.equal(review.script,narrationText);assert.equal(review.claims.length,claims.length);
 receipt.source={responseSha256:snapshot.responseSha256,sources:exactSources,claims:review.claims,primaryCrosscheck:"https://www.energy.gov/cmei/systems/how-do-wind-turbines-work",citationStatus:"Reviewed claim IDs preserved here and in current private draft; not bound as final-export citations."};
 await stamp("reviewed-source");
 const photos=new Map<number,{asset:AuthoredSlideAssetDTO;claimIndex:number}>();
 const importLog:unknown[]=[];
 for(const photo of reviewedPhotos){
  const p="/api/videos/authored-slide-assets/commons";
  try{
  // Two previously inspected exact original photographs only. No new search
  // or alternative result if a reviewed candidate is unavailable.
  const found=await api(p,{action:"search",publicQuery:photo.query,confirmedPublicQuery:true});
  const candidate=(found.candidates as CommonsStillCandidate[]).find(c=>c.pageId===photo.pageId);
  if(!candidate){importLog.push({pageId:photo.pageId,status:"not-admitted",rejected:found.rejected?.length??null});continue;}
  assert.equal(candidate.sourceSha1,photo.sourceSha1);assert.equal(candidate.licenseLabel,"CC0-1.0");
  const preview=await api(p,{action:"preview",candidate});
  assert.equal(preview.contentHash,photo.contentHash,"Reviewed original photo changed");
  const {asset}=await api(p,{action:"import",reviewToken:preview.reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:photo.subject,observedAction:[],faceStatus:"none"},"POST",201) as {asset:AuthoredSlideAssetDTO};
  assert.equal(asset.contentHash,photo.contentHash);assert.equal(asset.licenseLabel,"CC0-1.0");
  photos.set(photo.pageId,{asset,claimIndex:photo.claimIndex});importLog.push({pageId:photo.pageId,status:"approved",visualNote:photo.visualNote,assetId:asset.assetId,sha256:asset.contentHash,source:asset.sourcePageUrl,license:asset.licenseUrl});
  }catch(e){if(!(e instanceof HttpRefusal)||![429,502,503].includes(e.status))throw e;importLog.push({pageId:photo.pageId,status:"source-unavailable",http:e.status});}
 }
 receipt.imports=importLog;await stamp("reviewed-catalog");
 const direct={action:"direct",topic,script:review.script,aspect:"16:9",audience:"New students",purpose:"Explain a concept",contentPolicy:"standard",review};
 const response=await api("/api/research/evidence",direct) as {draft:AuthoredSlideDirectionDraft;sceneClaims:ReturnType<typeof claimSceneMap>};
 const {draft,sceneClaims}=response;assert.deepEqual(sceneClaims,claimSceneMap(review,draft.rows));assert.equal(draft.rows.map(r=>r.narration).join(" "),review.script);
 assert.ok(draft.rows.length>=8&&draft.rows.length<=10);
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
 const applied=draft.rows.map((row,i)=>{const image=selections.get(row.sceneRef)??null;return {...blankPersonalRow(i+1,image?(row.layout==="steps"?"steps":"photo"):row.layout),durationMs:row.durationMs,headline:row.headline,narration:row.narration,steps:row.steps??["","",""],image,imageBusy:false,fit:"contain" as const};});
 const cinematic=composeReviewedPhotoSequence(applied,{aspect:"16:9",narrated:true,captions:true,music:false});
 const rows=cinematic?.rows??applied;
 // Count source-bound illustration availability but do not auto-attest a
 // never-reviewed drawing; this proof has no owner-approved diagram bytes.
 const diagramOffers=rows.flatMap(r=>r.image?[]:[suggestProcessIllustration(r.narration,r.durationMs)??suggestSourceTopologyIllustration(r.narration,r.durationMs)].flatMap(d=>d?[{scene:r.key,sha256:sha(d.svg),topology:d.topology??"illustrated-process"}]:[]));
 const total=rows.reduce((n,r)=>n+r.durationMs,0);
 receipt.storyboard={method:draft.method,fingerprint:draft.draftFingerprint,catalogFingerprint:draft.catalogFingerprint,rows:draft.rows,decisions,claimToScenes:sceneClaims,diagramOffersNotApplied:diagramOffers,creatorSelectedPhotos:selections.size,cinematicRoles:cinematic?.changed??0,distinctImages:used.size,visualVarietyTargetMet:used.size>=4,plannedMs:total,manualDeckEdits:0};
 await stamp("native-storyboard");
 const privateDraft=blankPersonalCreation();privateDraft.form={...privateDraft.form,expanded:true,topic,aspect:"16:9",voice,captions:true,...(cinematic?{captionProfile:"balanced-readable-v1",captionAppearance:cinematic.captionAppearance}:{}),rows:rows.map(({image,imageBusy,...r})=>{void imageBusy;return {...r,pendingImage:image?{assetId:image.assetId,contentHash:image.contentHash}:null};})};
 privateDraft.director={...privateDraft.director,script:review.script,reviewedEvidence:review,audience:"New students"};
 const ep="/api/videos/authored-slides/creation-draft",before=await api(ep) as PersonalCreationReceipt;
 const saved=await api(ep,{action:"save",expectedRevision:before.revision,scopeToken:before.scopeToken,draft:privateDraft},"PUT") as PersonalCreationReceipt;
 assert.ok(saved.revision&&!saved.warning);
 const read=await api(ep) as PersonalCreationReceipt;assert.equal(read.revision,saved.revision);assert.deepEqual(read.draft?.director.reviewedEvidence,review);assert.deepEqual(read.draft?.form,privateDraft.form);
 const body={topic,aspect:"16:9",voice,captions:true,music:null,...(cinematic?{captionProfile:"balanced-readable-v1",captionAppearance:cinematic.captionAppearance}:{}),rows:rows.map(r=>({layout:r.layout,durationMs:r.durationMs,headline:r.headline,narration:r.narration,...(r.presentation?{presentation:r.presentation}:{}),...(r.layout==="steps"?{steps:r.steps}:{}),...(r.image?{image:{assetId:r.image.assetId,fit:r.fit}}:{})}))};
 assert.ok(matchesAuthoredSubmission(body,privateDraft.form));
 const {video}=await api("/api/videos/authored-slides",body,"POST",201,draftSubmissionHeaders({revision:saved.revision,scopeToken:saved.scopeToken}));
 const id=String(video.id),root="/api/videos/"+encodeURIComponent(id),deck=video.authoredSlideDeck;
 assert.equal(deck.rows.map((r:{narration:string})=>r.narration).join(" "),review.script);assert.equal(deck.voice,voice);
 receipt.project={deckFingerprint:deck.fingerprint,rows:deck.rows.length,version:deck.version};await stamp("native-project");
 const nPath=root+"/authored-slides/narration";
 await api(nPath,{action:"generate",expectedFingerprint:deck.fingerprint},"POST",202);
 const waitJob=async(kind:string,timeout:number)=>{
   const deadline=Date.now()+timeout;
   while(Date.now()<deadline){
    const jobs=(await api("/api/jobs?limit=100")).jobs.filter((j:{entityId:string;kind:string})=>j.entityId===id&&j.kind===kind);
    assert.ok(jobs.length<=1,"Duplicate job refused");
    const j=jobs[0];
    assert.ok(dbUrl);
    const inspect=new DatabaseSync(dbUrl.slice(5),{readOnly:true});
    let actual:{status:string;attempts:number}|undefined;
    try{actual=inspect.prepare("SELECT status,attempts FROM Job WHERE entityId=? AND kind=?").get(id,kind) as typeof actual;}finally{inspect.close();}
    if(actual&&((actual.status==="pending"&&actual.attempts>0)||actual.attempts>1)){
      await api(root+"/cancel",{});throw Error(kind+" retry detected and cancelled through normal route");
    }
    if(j?.status==="done")return;
    if(["failed","cancelled","interrupted"].includes(j?.status))throw Error(kind+" terminal "+j.status);
    await sleep(3000);
   }
   throw Error(kind+" timeout; no harness retry");
 };
 await waitJob("voiceover",15*60_000);
 const n=await api(nPath) as AuthoredSlidesNarrationState;assert.ok(n.narration&&!n.narration.approved);assert.equal(n.narration.voice,voice);
 receipt.measuredAudio={fingerprint:n.narration.fingerprint,rows:n.narration.rows,receipt:n.narration.receipt,review:"Technical proof-only approval of exact measured audio; actual listening and artistic acceptance pending."};
 const audio=await saveBytes(n.narration.audioUrl,"measured-narration.wav",80*1024*1024);receipt.narrationArtifact=audio;await stamp("measured-audio-captured");
 assert.ok(n.narration.rows.every(r=>r.speechSamples>0&&r.speechSamples+r.paddedSamples===r.endSample-r.startSample));
 await api(nPath,{action:"approve",expectedFingerprint:deck.fingerprint,expectedNarrationFingerprint:n.narration.fingerprint});
 const approved=await api(nPath) as AuthoredSlidesNarrationState;assert.ok(approved.narration?.approved&&approved.captions);
 receipt.captionTimingSource=approved.captions.timingSource;const cues=approved.captions.cues;
 const srt=await saveBytes(approved.captions.srtUrl,"captions.srt",1024*1024);receipt.srt=srt;
 await api(root+"/render",{mode:"slides",expectedFingerprint:deck.fingerprint,music:false,subtitles:true},"POST",202);
 await waitJob("render",25*60_000);
 // Preserve native output, probe, and contact sheet BEFORE secondary checks.
 const artifact=await saveBytes(root+"/mp4","final.mp4",200*1024*1024);
 receipt.artifact=artifact;await stamp("native-video-captured");
 const videoFile=path.join(out,"final.mp4");
 const probe=JSON.parse(execFileSync("ffprobe",["-v","error","-show_format","-show_streams","-of","json",videoFile],{encoding:"utf8",timeout:30000}));
 await fs.writeFile(path.join(out,"ffprobe.json"),JSON.stringify({format:{duration:probe.format.duration,size:probe.format.size},streams:probe.streams.map(({codec_name,codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels}:Record<string,unknown>)=>({codec_name,codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels}))},null,2));
 let cursor=0;const frames:string[]=[];
 for(const [i,row] of rows.entries()){const pic=path.join(out,"scene-"+String(i+1).padStart(2,"0")+".jpg");execFileSync("ffmpeg",["-nostdin","-v","error","-ss",String((cursor+row.durationMs*.55)/1000),"-i",videoFile,"-frames:v","1","-vf","scale=480:270","-y",pic],{timeout:30000});cursor+=row.durationMs;frames.push(pic);}
 const {default:sharp}=await import("sharp");
 await sharp({create:{width:1440,height:Math.ceil(frames.length/3)*270,channels:3,background:"#101820"}}).composite(frames.map((input,i)=>({input,left:(i%3)*480,top:Math.floor(i/3)*270}))).jpeg({quality:85}).toFile(path.join(out,"contact-sheet.jpg"));
 await stamp("native-video-probe-contact-captured");
 const state=await api(root+"/authored-slides") as AuthoredSlidesState;assert.equal(state.finalReady,true);assert.equal(state.deck.fingerprint,deck.fingerprint);
 assert.ok(dbUrl);const audit=new DatabaseSync(dbUrl.slice(5),{readOnly:true});
 try{
  const stored=audit.prepare("SELECT authoredSlideArtifactsJson,musicEnabled FROM Video WHERE id=?").get(id) as {authoredSlideArtifactsJson:string;musicEnabled:number};
  const native=JSON.parse(stored.authoredSlideArtifactsJson).final;
  // Do not export storage key or job lease identifiers from the isolated DB.
  receipt.nativeQc={version:native.version,sha256:native.sha256,bytes:native.bytes,frames:native.frames,blackFrames:native.blackFrames,audioStreams:native.audioStreams,captionQc:native.captionQc,narrationQc:native.narrationQc,photoEditorialQc:native.photoEditorialQc??[],photoSignalQc:native.photoSignalQcs??[],guidedFlowQc:native.guidedFlowQc??[]};
  const jobs=audit.prepare("SELECT kind,status,attempts FROM Job ORDER BY kind").all();const usage=audit.prepare("SELECT provider,capability,ok,costMicroUsd,COUNT(*) AS n FROM UsageRecord GROUP BY provider,capability,ok,costMicroUsd").all();const reservations=audit.prepare("SELECT COUNT(*) AS n FROM SpendReservation").get();
  receipt.audit={jobs,usage,reservations,visualTargetMet:used.size>=4,pacingPaddingMs:n.narration.rows.map(r=>r.paddedSamples/48)};
  await stamp("secondary-audit-captured");
  assert.equal(stored.musicEnabled,0);assert.deepEqual(jobs.map(j=>[j.kind,j.status,j.attempts]),[["render","done",1],["voiceover","done",1]]);
  assert.equal(usage.length,0,"Native direct local Slides should not dispatch provider-metered requests");assert.equal(reservations?.n,0);
  assert.equal(native.sha256,artifact.sha256);assert.equal(native.frames,total*30/1000);assert.equal(native.blackFrames,0);assert.equal(native.audioStreams,1);
  assert.ok(native.captionQc.minGlyphRecall>=.98&&native.captionQc.minPanelRecall>=.95);
  assert.ok(native.narrationQc.integratedLUFS>=-18&&native.narrationQc.integratedLUFS<=-14&&native.narrationQc.truePeakDBTP<=-1);
  assert.equal(evidenceWords(cues.map(c=>c.text).join(" ")).join(" "),evidenceWords(review.script).join(" "));
  const pic=probe.streams.find((s:{codec_type:string})=>s.codec_type==="video");assert.equal(pic.width,1920);assert.equal(pic.height,1080);assert.equal(pic.r_frame_rate,"30/1");
  assert.equal(probe.streams.filter((s:{codec_type:string})=>s.codec_type==="audio").length,1);assert.ok(Math.abs(Number(probe.format.duration)-total/1000)<.1);
 }finally{audit.close();}
 receipt.complete=true;await stamp("native-export-complete");
}catch(e){receipt.failure=e instanceof HttpRefusal?e.message:e instanceof Error?e.name:"Unknown failure";await stamp("stopped");throw Error("Proof stopped; inspect sanitized receipt. No retry.");}
