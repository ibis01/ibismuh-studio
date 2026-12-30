// Actual Chromium UI with the authenticated handler bridge in the same
// fictional durable worker process, never a production test route.
import assert from "node:assert/strict";
import {chromium,type Page} from "playwright";
import {SESSION_COOKIE} from "../src/lib/ibismuh/auth-token";
import type {GroqOperatorReview} from "../src/lib/ibismuh/providers/groq-director-operator-authority";
import type {ModelPlanningRequest} from "../src/lib/ibismuh/authored-slide-model-contract";
export async function runJ6NativeBrowser({base,chrome,sessionToken,request,signedReview,handle,onConsent}:{base:string;chrome:string;sessionToken:string;request:ModelPlanningRequest;signedReview:{body:GroqOperatorReview;signature:string};handle:(url:string,method:string,body:string|null)=>Promise<Response>;onConsent:()=>Promise<void>}){
 assert.ok(base&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&chrome&&sessionToken);
 const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}),page=await browser.newPage({viewport:{width:1440,height:920}});
 const direct="/api/videos/authored-slides/direction",model=direct+"/model",review=direct+"/groq-qualification",draftEndpoint="/api/videos/authored-slides/creation-draft";let diagnosticGets=0;
 // Bounded, status-only diagnostic; never log a URL query, body, token,
 // header, user-entered source, grant, or arbitrary provider text.
 const routeStatuses:{path:string;method:string;status:number}[]=[];
 page.on("response",response=>{const u=new URL(response.url());const method=response.request().method();if(u.origin===new URL(base).origin&&[direct,model,review,draftEndpoint].includes(u.pathname)&&["GET","POST","PUT"].includes(method)){routeStatuses.push({path:u.pathname,method,status:response.status()});if(routeStatuses.length>64)routeStatuses.shift();}});
 try{
  // Session cookie is minted from the actual fixture Session row. Never put
  // API authorization on every browser request: private drafts reject it.
  await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
  const draftScope=await page.request.get(base+"/api/videos/creation-draft?scope=1");
  assert.ok(draftScope.ok(),"Actual browser session must hydrate the private creation scope");
  assert.match((await draftScope.json()).scopeToken,/^[a-f0-9]{64}$/);
  await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();if(u.pathname===review&&route.request().method()==="GET")diagnosticGets++;if([direct,model,review].includes(u.pathname)){const r=await handle(u.pathname+u.search,route.request().method(),route.request().postData());return route.fulfill({status:r.status,contentType:"application/json",body:await r.text()});}return route.continue();});
  const {rows,...source}=request.input,script=rows.map(r=>r.narration).join(" ");
  await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
  await page.getByLabel("Authored deck title").fill(source.topic);await page.getByLabel("Authored deck aspect ratio").selectOption(source.aspect);await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
  await page.getByLabel("Director audience").fill(source.audience);await page.getByLabel("Director purpose").selectOption("Other");await page.getByLabel("Director custom purpose").fill(source.purpose);await page.getByLabel("Director source script").fill(script);
  const drafted=page.waitForResponse(r=>r.url().endsWith(direct)&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();const response=await drafted;assert.ok(response.ok());const {draft}=await response.json();assert.equal(draft.script,script);assert.equal(draft.rows.length,8);
  const normalResponse=page.waitForResponse(r=>r.url().endsWith(model)&&r.request().method()==="GET");await page.getByLabel("Check configured Director model").click();const normal=await(await normalResponse).json();assert.equal(normal.groq.available,false);assert.equal(normal.groq.operatorQualificationAvailable,true);assert.equal(normal.groq.nativeQualification,undefined);
  await page.getByLabel("Advanced owner qualification").waitFor();assert.equal(await page.getByLabel("Reviewed one-shot Groq authorization").count(),0);assert.equal(await page.getByLabel("Operator-signed review").count(),0);assert.equal(await page.getByLabel("Request native Groq SDK qualification").count(),0);assert.equal(diagnosticGets,0);
  await page.getByLabel("Advanced owner qualification").click();
  const panel=page.getByLabel("Reviewed one-shot Groq authorization");await panel.waitFor({timeout:20000});assert.equal(await page.getByLabel("Select Groq Director").isDisabled(),true);
  await panel.getByLabel("Operator-signed review").fill("fictional unsubmitted review");
  await page.getByLabel("Close advanced owner qualification").click();assert.equal(await page.getByLabel("Reviewed one-shot Groq authorization").count(),0);const priorGets=diagnosticGets;
  await page.waitForTimeout(350);assert.equal(diagnosticGets,priorGets);
  await page.getByLabel("Advanced owner qualification").click();await panel.waitFor({timeout:20000});assert.equal(await panel.getByLabel("Operator-signed review").inputValue(),"");
  await panel.getByLabel("Operator-signed review").fill(JSON.stringify(signedReview));
  const inspect=page.waitForResponse(r=>r.url().endsWith(review)&&r.request().method()==="POST");await panel.getByRole("button",{name:"Inspect signed operator review"}).click();assert.equal((await inspect).status(),200);
  await panel.getByLabel("Verified one-operation review").waitFor();const authorize=panel.getByRole("button",{name:"Authorize one reviewed operation"});assert.equal(await authorize.isDisabled(),true);
  await panel.getByLabel("One live request confirmation").fill("ONE_FREE_REQUEST_QUOTA_UNKNOWN");assert.equal(await authorize.isDisabled(),true);
  await panel.getByLabel("One live request confirmation").fill("AUTHORIZE_ONE_LIVE_GROQ_REQUEST");
  const issued=page.waitForResponse(r=>r.url().endsWith(review)&&r.request().method()==="POST");await authorize.click();assert.equal((await issued).status(),201);await onConsent();
  const button=page.getByLabel("Request native Groq SDK qualification");await button.waitFor({timeout:15000});
  const admitted=page.waitForResponse(r=>r.url().endsWith(model)&&r.request().method()==="POST");await button.click();const sent=await admitted;assert.equal(sent.status(),202);const admittedState=await sent.json(),{jobId}=admittedState;assert.ok(["pending","running"].includes(admittedState.status));
  const until=Date.now()+85000;let state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();
  while(["pending","running"].includes(state.status)&&Date.now()<until){await new Promise(r=>setTimeout(r,250));state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();}
  assert.equal(state.status,"done",state.error);assert.equal(state.nativeQualification.result.identity.execution,"official-sdk-hermetic-transport");assert.equal(state.nativeQualification.result.identity.actualDispatch,false);assert.equal(state.draft,null);
  assert.deepEqual(state.nativeQualification.result.rows.map((r:{narration:string})=>r.narration),draft.rows.map((r:{narration:string})=>r.narration));
  await page.getByLabel("Native SDK qualification result").waitFor({timeout:15000});assert.equal(await page.getByLabel("Apply model storyboard").count(),0);
  await panel.getByRole("button",{name:"Refresh operation status"}).click();await panel.getByText("Operation consumed · Charge unverified",{exact:true}).waitFor({timeout:10000});
  const ordinaryRecent=await(await handle(model+"?recent=1","GET",null)).json();assert.ok(!ordinaryRecent.requests.some((r:{jobId:string})=>r.jobId===jobId));
  const advancedRecent=await(await handle(model+"?recent=1&qualification=1","GET",null)).json();assert.ok(advancedRecent.requests.some((r:{jobId:string})=>r.jobId===jobId));
  await page.getByLabel("Close advanced owner qualification").click();
  assert.equal(await page.getByLabel("Reviewed one-shot Groq authorization").count(),0);assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);assert.equal(await page.getByLabel("Native SDK qualification fixture").count(),0);assert.equal(await page.getByLabel(`Resume model direction ${jobId}`).count(),0);
  const closedGets=diagnosticGets;await page.waitForTimeout(350);assert.equal(diagnosticGets,closedGets);
  await page.getByLabel("Advanced owner qualification").click();await page.getByLabel("Native SDK qualification result").waitFor({timeout:15000});
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:920});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width+1);}
  // Exercise delayed UI transport without a second dispatch or changing the
  // persisted terminal Job. Replay its genuine earlier admission once; hold
  // the actual terminal read and actual terminal cancel response until source changes.
  await page.getByLabel("Close advanced owner qualification").click();
  // The private draft controller's 400ms debounce can otherwise race the
  // temporary revision below. First establish the exact saved source.
  const draftStatus=page.getByLabel("Private authored creation draft");
  await draftStatus.getByText("Saved to your account",{exact:true}).waitFor({timeout:15000});
  const savedDraft=await page.request.get(base+draftEndpoint);
  assert.equal(savedDraft.status(),200);
  const savedReceipt=await savedDraft.json();
  assert.equal(savedReceipt.draft?.director?.ruleDraft?.draftFingerprint,draft.draftFingerprint);
  const originalModelNode=await page.getByLabel("Model-assisted Director").elementHandle();
  assert.ok(originalModelNode,"Original exact model component must be mounted");
  const exactJobUrl=(url:string)=>{const u=new URL(url);return u.pathname===model&&u.searchParams.get("jobId")===jobId;};
  let replay=true,readStarted=false,cancelStarted=false,reads=0;
  let releaseRead!:()=>void,releaseCancel!:()=>void,readDone!:()=>void,cancelDone!:()=>void;
  const readGate=new Promise<void>(r=>{releaseRead=r;}),cancelGate=new Promise<void>(r=>{releaseCancel=r;});
  const readFinished=new Promise<void>(r=>{readDone=r;}),cancelFinished=new Promise<void>(r=>{cancelDone=r;});
  const held=async (r:import("playwright").Route)=>{
   const req=r.request(),u=new URL(req.url());
   if(exactJobUrl(req.url())&&req.method()==="GET"){
    reads++;
    if(replay){replay=false;return r.fulfill({status:200,contentType:"application/json",body:JSON.stringify(admittedState)});}
    const actual=await handle(u.pathname+u.search,"GET",null),body=await actual.text();readStarted=true;
    try{await readGate;await r.fulfill({status:actual.status,contentType:"application/json",body});}finally{readDone();}return;
   }
   if(u.pathname===model&&req.method()==="POST"&&JSON.parse(req.postData()??"{}").action==="cancel"){
    const actual=await handle(model,"POST",req.postData()),body=await actual.text();assert.equal(actual.status,200);assert.equal(JSON.parse(body).status,"done");cancelStarted=true;
    try{await cancelGate;await r.fulfill({status:actual.status,contentType:"application/json",body});}finally{cancelDone();}return;
   }
   await r.fallback();
  };
  await page.route("**/*",held);
  try{
   await page.getByLabel("Advanced owner qualification").click();await page.getByLabel("Cancel model direction").waitFor();
   const waitUntil=async(test:()=>boolean)=>{const end=Date.now()+10000;while(!test()&&Date.now()<end)await new Promise(r=>setTimeout(r,25));assert.ok(test());};
   await waitUntil(()=>readStarted);await page.getByLabel("Cancel model direction").click();await waitUntil(()=>cancelStarted);
   const revisedTopic=source.topic+" revised";
   const revisedSaved=page.waitForResponse(r=>{const q=r.request();if(new URL(r.url()).pathname!==draftEndpoint||q.method()!=="PUT")return false;try{return q.postDataJSON()?.draft?.form?.topic===revisedTopic;}catch{return false;}},{timeout:15000});
   await page.getByLabel("Authored deck title").fill(revisedTopic);
   await page.getByLabel("Advanced owner qualification controls").waitFor({state:"detached"});
   // Real server-side sanitation is intentional: a saved changed title
   // must invalidate the old signed rule. Make that branch deterministic.
   const revisedResponse=await revisedSaved;assert.equal(revisedResponse.status(),200);
   const revisedReceipt=await revisedResponse.json();assert.equal(revisedReceipt.draft?.form?.topic,revisedTopic);
   assert.equal(revisedReceipt.draft?.director?.ruleDraft,null);
   assert.equal(revisedReceipt.warning,"Saved source text remains available. The storyboard suggestion is stale; direct a fresh draft before applying.");
   await draftStatus.getByText(revisedReceipt.warning,{exact:true}).waitFor({timeout:15000});
   releaseRead();releaseCancel();await Promise.all([readFinished,cancelFinished]);
   await page.waitForTimeout(250);
   assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);assert.equal(await page.getByLabel("Model direction request status").count(),0);
   await page.getByLabel("Authored deck title").fill(source.topic);
   // Returning text alone is not sufficient after an actual saved stale
   // receipt. The old exact rule must stay blocked until the creator
   // deliberately directs the restored source again.
   assert.equal(await page.getByLabel("Authored deck title").inputValue(),source.topic);
   const advancedButton=page.getByLabel("Advanced owner qualification");
   assert.equal(await advancedButton.isDisabled(),true);
   assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);
   const redirected=page.waitForResponse(r=>r.url().endsWith(direct)&&r.request().method()==="POST",{timeout:15000});
   await page.getByLabel("Draft storyboard direction").click();
   const freshResponse=await redirected;assert.equal(freshResponse.status(),200);
   const freshDraft=(await freshResponse.json()).draft;
   assert.equal(freshDraft.draftFingerprint,draft.draftFingerprint,"Restore the original exact signed fingerprint");
   await advancedButton.and(page.locator(":enabled")).waitFor({timeout:15000});
   assert.ok(await originalModelNode.evaluate(node=>node.isConnected&&node===document.querySelector('[aria-label="Model-assisted Director"]')),"Do not remount the model component and mask a leaked hidden native ID");
   await advancedButton.click();
   const reopened=page.getByLabel("Reviewed one-shot Groq authorization");
   await reopened.getByText("Operation consumed · Charge unverified",{exact:true}).waitFor({timeout:15000});
   assert.equal(reads,2,"Source invalidation must not reopen an old hidden native ID");
   assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);
   assert.equal(await reopened.getByLabel("Operator-signed review").count(),0);
  }finally{releaseRead();releaseCancel();if(readStarted)await readFinished;if(cancelStarted)await cancelFinished;await page.unroute("**/*",held);}
  console.log(JSON.stringify({ok:true,nativeBrowser:true,ownerConsentSeparate:true,routeHarness:"actual-authenticated-handlers-in-test-process",actualDispatch:false,rows:8,immutableNarration:true,applyAvailable:false,viewportWidths:[1440,390,320]}));return jobId;
 }catch(error){
  try{
   const snapshot=await page.evaluate(()=>{
    const labels=(name:string)=>Array.from(document.querySelectorAll<HTMLElement>('[aria-label="'+name+'"]'));
    const button=labels("Advanced owner qualification")[0] as HTMLButtonElement|undefined;
    const director=labels("Slides Creative Director")[0],draft=labels("Private authored creation draft")[0];
    const draftPhase=draft?.querySelector("p")?.textContent?.trim();
    const knownPhases=["Loading your private draft…","Ready","Saved to your account","Unsaved changes","Saving…","Unsaved draft — retry","Draft conflict — reload saved version"];
    return {buttonCount:labels("Advanced owner qualification").length,buttonDisabled:button?.disabled??null,advancedControls:labels("Advanced owner qualification controls").length,modelSection:labels("Model-assisted Director").length,storyboard:labels("Director storyboard review").length,staleSource:!!director?.textContent?.includes("The brief, script or format has changed. Draft again to review the current input."),staleCatalog:!!director?.textContent?.includes("The current image catalog changed."),draftPhase:knownPhases.includes(draftPhase??"")?draftPhase:"unknown",draftWarning:!!draft?.querySelector('[role="status"]'),draftAlert:!!draft?.querySelector('[role="alert"]'),nativeResult:labels("Native SDK qualification result").length,modelStatus:labels("Model direction request status").length};
   });
   console.error(JSON.stringify({event:"sl02j6-owner-browser-failure-state",snapshot,routeStatuses}));
  }catch{console.error(JSON.stringify({event:"sl02j6-owner-browser-failure-state",snapshot:"unavailable",routeStatuses}));}
  throw error;
 }finally{await browser.close();}
}

export async function runJ6NonOwnerBrowser({base,chrome,sessionToken,request,handle}:{base:string;chrome:string;sessionToken:string;request:ModelPlanningRequest;handle:(url:string,method:string,body:string|null)=>Promise<Response>}){
 const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}),page:Page=await browser.newPage({viewport:{width:1440,height:920}});
 const direct="/api/videos/authored-slides/direction",model=direct+"/model",review=direct+"/groq-qualification";let diagnostic=0;
 try{
  await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
  assert.ok((await page.request.get(base+"/api/videos/creation-draft?scope=1")).ok());
  await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();if(u.pathname===review||u.searchParams.has("qualification"))diagnostic++;if([direct,model,review].includes(u.pathname)){const response=await handle(u.pathname+u.search,route.request().method(),route.request().postData());return route.fulfill({status:response.status,contentType:"application/json",body:await response.text()});}return route.continue();});
  const {rows,...source}=request.input;
  await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
  await page.getByLabel("Authored deck title").fill(source.topic);await page.getByLabel("Authored deck aspect ratio").selectOption(source.aspect);await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
  await page.getByLabel("Director audience").fill(source.audience);await page.getByLabel("Director purpose").selectOption("Other");await page.getByLabel("Director custom purpose").fill(source.purpose);await page.getByLabel("Director source script").fill(rows.map(r=>r.narration).join(" "));
  const draft=page.waitForResponse(r=>r.url().endsWith(direct)&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();assert.ok((await draft).ok());
  const cap=page.waitForResponse(r=>r.url().endsWith(model)&&r.request().method()==="GET");await page.getByLabel("Check configured Director model").click();const ordinary=await(await cap).json();assert.equal(ordinary.groq.available,false);assert.equal(ordinary.groq.operatorQualificationAvailable,false);assert.equal(ordinary.groq.nativeQualification,undefined);
  await page.getByLabel("Groq Director capability").waitFor();await page.getByText("Groq is unavailable for normal video creation.").waitFor();
  assert.equal(await page.getByLabel("Advanced owner qualification").count(),0);assert.equal(await page.getByLabel("Reviewed one-shot Groq authorization").count(),0);assert.equal(await page.getByLabel("Operator-signed review").count(),0);assert.equal(await page.getByLabel("Request native Groq SDK qualification").count(),0);assert.equal(diagnostic,0);
 }finally{await browser.close();}
}
