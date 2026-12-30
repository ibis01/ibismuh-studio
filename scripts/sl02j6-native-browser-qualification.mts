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
 const direct="/api/videos/authored-slides/direction",model=direct+"/model",review=direct+"/groq-qualification";let diagnosticGets=0;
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
   await page.getByLabel("Authored deck title").fill(source.topic+" revised");
   await page.getByLabel("Advanced owner qualification controls").waitFor({state:"detached"});
   releaseRead();releaseCancel();await Promise.all([readFinished,cancelFinished]);
   await page.waitForTimeout(250);
   assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);assert.equal(await page.getByLabel("Model direction request status").count(),0);
   await page.getByLabel("Authored deck title").fill(source.topic);
   // Wait for the original exact draft to be current again, not a remounted
   // replacement draft that would mask a leaked hidden native reference.
   assert.equal(await page.getByLabel("Authored deck title").inputValue(),source.topic);
   const advancedButton=page.getByLabel("Advanced owner qualification");
   await advancedButton.and(page.locator(":enabled")).waitFor({timeout:15000});await advancedButton.click();
   const reopened=page.getByLabel("Reviewed one-shot Groq authorization");
   await reopened.getByText("Operation consumed · Charge unverified",{exact:true}).waitFor({timeout:15000});
   assert.equal(reads,2,"Source invalidation must not reopen an old hidden native ID");
   assert.equal(await page.getByLabel("Native SDK qualification result").count(),0);
   assert.equal(await reopened.getByLabel("Operator-signed review").count(),0);
  }finally{releaseRead();releaseCancel();if(readStarted)await readFinished;if(cancelStarted)await cancelFinished;await page.unroute("**/*",held);}
  console.log(JSON.stringify({ok:true,nativeBrowser:true,ownerConsentSeparate:true,routeHarness:"actual-authenticated-handlers-in-test-process",actualDispatch:false,rows:8,immutableNarration:true,applyAvailable:false,viewportWidths:[1440,390,320]}));return jobId;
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
