// Proof-only normal authenticated HTTP workflow. No fake provider response,
// no direct DB writes, no generated fixture, no voice/video/export calls.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {DatabaseSync} from "node:sqlite";
import {setTimeout as sleep} from "node:timers/promises";
import {chromium} from "playwright";
import {topic,source,primary,claims,sha,creatorReviewInput} from "./camera-obscura-claims.mjs";
import {completedEvidenceSpans} from "../src/lib/ibismuh/topic-evidence-contract";
import {loadLibrary,handAssetIdFor,poseHandAssetIdFor,handTrembleScaleFor,type WhiteboardAsset} from "../src/lib/ibismuh/whiteboard/assets";
import type {WhiteboardProject} from "../src/lib/ibismuh/whiteboard/storyboard";
import {buildGeometry,frameAt,frameCount} from "../src/lib/ibismuh/whiteboard/timing";
import {beatSceneEvents} from "../src/lib/ibismuh/whiteboard/beat-plan";
import {effectiveCameraKeys} from "../src/lib/ibismuh/whiteboard/camera-director";
import {resolveQualityLaws} from "../src/lib/ibismuh/whiteboard/quality-profile";
import {composeScene,framePayload,APPLY_FRAME_FN} from "../src/lib/ibismuh/whiteboard/wb-page";
import {setupScenePage} from "../src/lib/ibismuh/whiteboard/render";
import {WB_CHROMIUM_LAUNCH_ARGS} from "../src/lib/ibismuh/render-kernel/chromium";
const model="qwen2.5:7b-instruct-q4_K_M",modelDigest="845dbda0ea48ed749caafd9e6037047aa19acfcfd82e704d7ca97d631a0b697e";
const base="http://127.0.0.1:3107",local="http://127.0.0.1:11434/v1";
const out=process.env.STUDIO_PREVIEW_EVIDENCE_DIR,dbUrl=process.env.DATABASE_URL;
assert.ok(out&&path.isAbsolute(out));
assert.ok(typeof dbUrl==="string"&&dbUrl.startsWith("file:/"));
const dbFile=dbUrl.slice(5);
assert.match(process.env.STUDIO_PROOF_BASE_SHA??"",/^[a-f0-9]{40}$/);
assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1");
assert.equal(process.env.STUDIO_PROOF_LOCAL_RUNTIME_ADMITTED,"1");
assert.equal(process.env.IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST,"127.0.0.1");
assert.equal(process.env.IBISMUH_STUDIO_STORAGE_DRIVER,"local");
const receipt:Record<string,unknown>={kind:"one-local-director-preview-qualification",complete:false,stage:"start",productionBase:process.env.STUDIO_PROOF_BASE_SHA,appHead:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),topic,source,primary,model,modelDigest,previewOnly:true,qualityAccepted:false,creatorReviewRequired:true,explicitGenerateRequests:0};
const stamp=async(stage:string)=>{receipt.stage=stage;await fs.writeFile(path.join(out,"receipt.json"),JSON.stringify(receipt,null,2));};
let cookie="";
async function api(p:string,body?:unknown,method=body===undefined?"GET":"POST",expect=200){
 assert.ok(p.startsWith("/api/")&&!p.startsWith("//"));
 const r=await fetch(base+p,{method,redirect:"manual",headers:{Origin:base,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120_000)});
 if(!cookie){const sc=r.headers.getSetCookie().find(v=>v.startsWith("ibismuh_session="));if(sc)cookie=sc.split(";")[0];}
 assert.equal(r.status,expect,method+" "+p.split("?")[0]+" refused HTTP "+r.status);
 return r.json();
}
await stamp("normal-http-preflight");
let generated=false,success=false,videoId="",workflowVersion:unknown;
try{
 const registered=await api("/api/auth/register",{email:"local-proof-"+randomBytes(6).toString("hex")+"@example.test",name:"Disposable local preview owner",password:randomBytes(32).toString("base64url")},"POST",201);
 const link=registered.verification?.url;
 const relativeLink=typeof link==="string"&&link.startsWith("/api/auth/verify-email?");
 const sessionCookiePresent=cookie.startsWith("ibismuh_session=")&&cookie.length>"ibismuh_session=".length;
 receipt.authShape={registrationStatus:201,sessionCookiePresent,verificationRequired:registered.verification?.required===true,verificationUrlPresent:typeof link==="string",verificationUrlRelative:relativeLink,deliveryConsole:registered.verification?.delivery==="console"};
 await stamp("registration-shape-captured");
 assert.ok(sessionCookiePresent,"Registration session cookie missing");
 assert.ok(registered.verification?.required===true,"Unexpected verification requirement");
 assert.ok(registered.verification?.delivery==="console","Expected disposable console delivery");
 assert.ok(relativeLink,"Expected relative console verification link from isolated E-1 harness");
 // Never send verification tokens to a foreign origin; never include tokens
 // or cookie values in a receipt or assertion diagnostic.
 const verificationUrl=new URL(link,base);
 assert.ok(verificationUrl.origin===base&&verificationUrl.pathname==="/api/auth/verify-email"&&verificationUrl.searchParams.has("token")&&[...verificationUrl.searchParams.keys()].every(k=>k==="token")&&verificationUrl.hash==="","Invalid relative verification endpoint");
 const verify=await fetch(verificationUrl,{headers:{Cookie:cookie},redirect:"manual",signal:AbortSignal.timeout(15_000)});
 const location=verify.headers.get("location"),outcome=location==="/?verified=ok"?"ok":location==="/?verified=expired"?"expired":location==="/?verified=missing"?"missing":"other";
 receipt.verification={status:verify.status,relativeLanding:outcome};
 await stamp("verification-shape-captured");
 assert.equal(verify.status,307,"Unexpected verification HTTP status");assert.equal(outcome,"ok","Email verification did not succeed");
 await api("/api/settings/ai",{capability:"chat",provider:"ollama",model,baseUrl:local},"PUT");
 const settings=await api("/api/settings/ai");
 assert.equal(settings.capabilities.chat.provider,"ollama");assert.equal(settings.capabilities.chat.model,model);assert.equal(settings.capabilities.chat.baseUrl,local);
 for(const [k,c] of Object.entries(settings.capabilities) as [string,{hasKey:boolean;keys:Record<string,unknown>;provider:string}][]){assert.equal(c.hasKey,false,k+" unexpectedly has credentials");assert.equal(Object.keys(c.keys).length,0);if(k!=="chat")assert.equal(c.provider,"");}
 assert.equal(settings.zai.hasKey,false);assert.equal(settings.unreadableKeys,undefined);
 receipt.providerPreflight={provider:"ollama",model,baseUrl:local,keys:"none",serverAttestation:"verified pinned local model; no cloud/egress; no preheat"};
 await stamp("provider-admitted");
 const {snapshot}=await api("/api/research/evidence",{action:"retrieve",topic,approved:true});
 receipt.retrieved={responseSha256:snapshot.responseSha256,sources:snapshot.sources.map(({id,pageId,revisionId,excerptSha256,permalink}:Record<string,unknown>)=>({id,pageId,revisionId,excerptSha256,permalink}))};
 await stamp("source-retrieved");
 const {review}=await api("/api/research/evidence",creatorReviewInput(snapshot,completedEvidenceSpans));
 assert.equal(review.kind,"creator-reviewed-claims-not-fact-verified");assert.equal(review.script,claims.map(c=>c[1]).join(" "));
 receipt.review={kind:review.kind,claims:review.claims};
 await stamp("source-reviewed");
 const draft=await api("/api/videos",{topic,niche:"Education",tone:"Explainer",format:"story",renderMode:"whiteboard",lane:"whiteboard",musicEnabled:false,reviewedEvidence:review});
 assert.equal(draft.reviewedDraft,true);videoId=draft.video.id;
 assert.deepEqual(draft.video.scenes.map((s:{narration:string})=>s.narration),claims.map(c=>c[1]));
 const root="/api/videos/"+encodeURIComponent(videoId)+"/whiteboard",wf=root+"/workflow";
 await api(wf,{action:"set-mode",mode:"guided"});
 for(const stage of ["brief","script","storyboard"])await api(wf,{action:"approve",stage});
 const before=(await api(wf)).workflow;
 assert.equal(before.mode,"guided");
 assert.equal(before.state.stages.visuals.status,"NOT_STARTED");
 const beforeBoard=await api(root);assert.equal(beforeBoard.project,null);
 const dbBefore=new DatabaseSync(dbFile,{readOnly:true});
 try{
  workflowVersion=dbBefore.prepare("SELECT stateVersion FROM WhiteboardWorkflow WHERE videoId=?").get(videoId)?.stateVersion;
  assert.equal(dbBefore.prepare("SELECT COUNT(*) AS n FROM Job").get()?.n,0);
  assert.equal(dbBefore.prepare("SELECT COUNT(*) AS n FROM UsageRecord").get()?.n,0);
 }finally{dbBefore.close();}
 // The same explicit Generate illustration preview button action, exactly
 // one source-bound scene, no raw proposal or fallback. Review already signed.
 const scope={kind:"preview",startIndex:1,count:1};
 await stamp("one-explicit-generate-preview");
 generated=true;receipt.explicitGenerateRequests=1;
 const started=Date.now();
 const response=await fetch(base+wf,{method:"POST",redirect:"manual",headers:{Origin:base,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({action:"generate-illustration-preview",scope}),signal:AbortSignal.timeout(120_000)});
 const result=await response.json().catch(()=>({error:"Non-JSON response"}));
 receipt.response={status:response.status,elapsedMs:Date.now()-started,refusalCode:typeof result.code==="string"?result.code:null,refusal:response.ok?null:String(result.error??"Preview unavailable").slice(0,240)};
 // Save refusal immediately; preserve complete rendered candidate before
 // final provider audit. Strip session-bound context, no raw usage keys.
 await stamp(response.ok?"model-response-returned":"model-preview-refused");
 if(!response.ok)throw Error("Model preview HTTP "+response.status+" (one attempt only)");
 const p=result.semanticPreview as {project:WhiteboardProject;assets:WhiteboardAsset[];receipt:unknown;previewFingerprint:string;previewContext:string;estimates:unknown[];approvalState:string;renderAuthority:boolean;pacingBlocked:boolean};
 assert.equal(p.approvalState,"unapproved-native-preview");assert.equal(p.renderAuthority,false);
 assert.equal(p.project.scenes.length,1);assert.equal(p.assets.length,1);assert.equal(p.project.scenes[0].id,"scene-1");assert.equal(p.project.scenes[0].narration,claims[0][1]);assert.equal(p.project.width,1920);assert.equal(p.project.height,1080);
 const sanitized={project:p.project,assets:p.assets,receipt:p.receipt,previewFingerprint:p.previewFingerprint,estimates:p.estimates,approvalState:p.approvalState,renderAuthority:p.renderAuthority,pacingBlocked:p.pacingBlocked};
 await fs.writeFile(path.join(out,"actual-native-preview.json"),JSON.stringify(sanitized,null,2));
 await fs.writeFile(path.join(out,"actual-native-preview.svg"),p.assets[0].svg);
 receipt.preview={fingerprint:p.previewFingerprint,estimates:p.estimates,pacingBlocked:p.pacingBlocked,assetSha256:sha(p.assets[0].svg),authority:"none—ephemeral only"};
 await stamp("native-candidate-captured");
 const checked=await api(wf,{action:"validate-illustration-preview",scope,previewContext:p.previewContext});assert.equal(checked.valid,true);
 const project=p.project,scene=project.scenes[0],lib=loadLibrary(p.assets),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
 const tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags])),laws=resolveQualityLaws(project.qualityProfile),duration=scene.durationMs??0;
 const ev=beatSceneEvents(scene,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps}),camera=effectiveCameraKeys(scene,project.width,project.height,duration,geometry,ev,{assetTags:tags,laws});
 const held=frameAt(project,scene,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,null,undefined,camera);
 assert.ok([...held.draws.values()].every(v=>v===1)&&[...held.texts.values()].every(v=>v===1));assert.equal(held.hand.visible,false);
 const draw=ev.find(e=>e.type==="draw_path"); // actual native events, not a fake stroke
 const drawing=draw?frameAt(project,scene,ev,geometry,draw.startMs+draw.durationMs*.5,null,undefined,camera):null;
 const browser=await chromium.launch({headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
 try{
  const ctx=await browser.newContext({viewport:{width:project.width,height:project.height},deviceScaleFactor:1});
  try{
   await ctx.route("**/*",r=>r.abort());
   const page=await ctx.newPage(),composed=composeScene(scene,project,lib.assets,null);await page.setContent(composed.html);
   const toolHand=lib.assets.get(handAssetIdFor("photo")),pointHand=lib.assets.get(poseHandAssetIdFor("point","photo")),restHand=lib.assets.get(poseHandAssetIdFor("rest","photo")),eraserHand=lib.assets.get(poseHandAssetIdFor("erase","photo"));assert.ok(toolHand&&pointHand&&restHand&&eraserHand);
   await setupScenePage(page,{composed,fadeKeys:new Set(),geometry,toolHand,pointHand,restHand,eraserHand,handScale:project.hand.scale,handTrembleScale:handTrembleScaleFor("photo")});
   if(drawing){await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(drawing,project.width,project.height))})`);await page.screenshot({path:path.join(out,"actual-drawing-frame.png")});}
   await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(held,project.width,project.height))})`);
   await page.screenshot({path:path.join(out,"actual-final-frame.png")});
   const margins=await page.evaluate(()=>Array.from(document.querySelectorAll("text[data-managed='1']")).map(n=>{const r=n.getBoundingClientRect();return Math.min(r.left,r.top,1920-r.right,1080-r.bottom);}));
   receipt.nativePixels={complete:true,handHidden:true,drawFramePresent:Boolean(drawing),minimumTextMargin:margins.length?Math.min(...margins):null,allLabelsInside:margins.every(m=>m>=48),paths:lib.extracted.get(p.assets[0].id)?.paths.length??0,finalFrameSha256:sha(await fs.readFile(path.join(out,"actual-final-frame.png")))};
   await stamp("actual-native-frame-captured");
   assert.ok(margins.every(m=>m>=48),"Decoded native label clip");
  }finally{await ctx.close();}
 }finally{await browser.close();}
 const after=(await api(wf)).workflow;assert.deepEqual(after.state,before.state);assert.equal((await api(root)).project,null);
 success=true;
}catch(e){
 receipt.failure=String(e instanceof Error?e.message:e).slice(0,240);
 await stamp("failed-or-refused");
}finally{
 // Preserve sanitized evidence BEFORE strict final audit; no job creation,
 // no provider key or spend row. Non-held usage row is asynchronous.
 if(generated){try{
  const db=new DatabaseSync(dbFile,{readOnly:true});
  try{
   for(let i=0;i<30;i++){if(Number(db.prepare("SELECT COUNT(*) AS n FROM UsageRecord").get()?.n??0)>=1)break;await sleep(1000);}
   const usage=db.prepare("SELECT provider,capability,model,ok,costMicroUsd,inputTokens,outputTokens,latencyMs FROM UsageRecord").all();
   const count=(table:string)=>Number(db.prepare("SELECT COUNT(*) AS n FROM "+table).get()?.n??0);
   const currentVersion=db.prepare("SELECT stateVersion FROM WhiteboardWorkflow WHERE videoId=?").get(videoId)?.stateVersion;
   const audit={usage,credentialRows:count("ProviderCredential"),jobs:count("Job"),assetUploads:count("WhiteboardAssetUpload"),spendReservations:count("SpendReservation"),paidMicroUsd:usage.reduce((n,u)=>n+Number(u.costMicroUsd),0),workflowUnchanged:currentVersion===workflowVersion,boardPersisted:db.prepare("SELECT whiteboardProject FROM Video WHERE id=?").get(videoId)?.whiteboardProject!==null,passed:false};
   receipt.audit=audit;await stamp("captured-before-audit");
   assert.equal(usage.length,1);assert.ok(usage.every(u=>u.provider==="ollama"&&u.capability==="chat"&&u.model===model&&Number(u.costMicroUsd)===0));
   assert.equal(audit.jobs,0);assert.equal(audit.assetUploads,0);assert.equal(audit.credentialRows,0);assert.equal(audit.spendReservations,0);assert.equal(audit.paidMicroUsd,0);assert.equal(audit.workflowUnchanged,true);assert.equal(audit.boardPersisted,false);
   if(success)assert.equal(Number(usage[0].ok),1);
   audit.passed=true;
  }finally{db.close();}
 }catch(e){receipt.auditFailure=String(e instanceof Error?e.message:e).slice(0,240);success=false;}}
 receipt.complete=success;receipt.qualityAccepted=false;receipt.manualReview="Required: recognizable obscura; exterior object, actual aperture, crossed light rays and inverted same object on opposite screen; no generic diagram or false optics. No video.";
 await stamp(success?"native-preview-ready-for-manual-review":"qualification-failed-or-refused");
}
if(!success)process.exitCode=1;
