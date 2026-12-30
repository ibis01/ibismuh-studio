// Actual Chromium UI with the authenticated handler bridge in the same
// fictional durable worker process, never a production test route.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {SESSION_COOKIE} from "../src/lib/ibismuh/auth-token";
import type {GroqOperatorReview} from "../src/lib/ibismuh/providers/groq-director-operator-authority";
import type {ModelPlanningRequest} from "../src/lib/ibismuh/authored-slide-model-contract";
export async function runJ6NativeBrowser({base,chrome,sessionToken,request,signedReview,handle,onConsent}:{base:string;chrome:string;sessionToken:string;request:ModelPlanningRequest;signedReview:{body:GroqOperatorReview;signature:string};handle:(url:string,method:string,body:string|null)=>Promise<Response>;onConsent:()=>Promise<void>}){
 assert.ok(base&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&chrome&&sessionToken);
 const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}),page=await browser.newPage({viewport:{width:1440,height:920}});
 const direct="/api/videos/authored-slides/direction",model=direct+"/model",review=direct+"/groq-qualification";
 try{
  // Session cookie is minted from the actual fixture Session row. Never put
  // API authorization on every browser request: private drafts reject it.
  await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
  const draftScope=await page.request.get(base+"/api/videos/creation-draft?scope=1");
  assert.ok(draftScope.ok(),"Actual browser session must hydrate the private creation scope");
  assert.match((await draftScope.json()).scopeToken,/^[a-f0-9]{64}$/);
  await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();if([direct,model,review].includes(u.pathname)){const r=await handle(u.pathname+u.search,route.request().method(),route.request().postData());return route.fulfill({status:r.status,contentType:"application/json",body:await r.text()});}return route.continue();});
  const {rows,...source}=request.input,script=rows.map(r=>r.narration).join(" ");
  await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
  await page.getByLabel("Authored deck title").fill(source.topic);await page.getByLabel("Authored deck aspect ratio").selectOption(source.aspect);await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
  await page.getByLabel("Director audience").fill(source.audience);await page.getByLabel("Director purpose").selectOption("Other");await page.getByLabel("Director custom purpose").fill(source.purpose);await page.getByLabel("Director source script").fill(script);
  const drafted=page.waitForResponse(r=>r.url().endsWith(direct)&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();const response=await drafted;assert.ok(response.ok());const {draft}=await response.json();assert.equal(draft.script,script);assert.equal(draft.rows.length,8);
  await page.getByLabel("Check configured Director model").click();
  const panel=page.getByLabel("Reviewed one-shot Groq authorization");await panel.waitFor({timeout:20000});assert.equal(await page.getByLabel("Select Groq Director").isDisabled(),true);
  await panel.getByLabel("Operator-signed review").fill(JSON.stringify(signedReview));
  const inspect=page.waitForResponse(r=>r.url().endsWith(review)&&r.request().method()==="POST");await panel.getByRole("button",{name:"Inspect signed operator review"}).click();assert.equal((await inspect).status(),200);
  await panel.getByLabel("Verified one-operation review").waitFor();const authorize=panel.getByRole("button",{name:"Authorize one reviewed operation"});assert.equal(await authorize.isDisabled(),true);
  await panel.getByLabel("One live request confirmation").fill("ONE_FREE_REQUEST_QUOTA_UNKNOWN");assert.equal(await authorize.isDisabled(),true);
  await panel.getByLabel("One live request confirmation").fill("AUTHORIZE_ONE_LIVE_GROQ_REQUEST");
  const issued=page.waitForResponse(r=>r.url().endsWith(review)&&r.request().method()==="POST");await authorize.click();assert.equal((await issued).status(),201);await onConsent();
  const button=page.getByLabel("Request native Groq SDK qualification");await button.waitFor({timeout:15000});
  const admitted=page.waitForResponse(r=>r.url().endsWith(model)&&r.request().method()==="POST");await button.click();const sent=await admitted;assert.equal(sent.status(),202);const {jobId}=await sent.json();
  const until=Date.now()+85000;let state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();
  while(["pending","running"].includes(state.status)&&Date.now()<until){await new Promise(r=>setTimeout(r,250));state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();}
  assert.equal(state.status,"done",state.error);assert.equal(state.nativeQualification.result.identity.execution,"official-sdk-hermetic-transport");assert.equal(state.nativeQualification.result.identity.actualDispatch,false);assert.equal(state.draft,null);
  assert.deepEqual(state.nativeQualification.result.rows.map((r:{narration:string})=>r.narration),draft.rows.map((r:{narration:string})=>r.narration));
  await page.getByLabel("Native SDK qualification result").waitFor({timeout:15000});assert.equal(await page.getByLabel("Apply model storyboard").count(),0);
  await panel.getByRole("button",{name:"Refresh operation status"}).click();await panel.getByText("Operation consumed · Charge unverified",{exact:true}).waitFor({timeout:10000});
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:920});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width+1);}
  console.log(JSON.stringify({ok:true,nativeBrowser:true,ownerConsentSeparate:true,routeHarness:"actual-authenticated-handlers-in-test-process",actualDispatch:false,rows:8,immutableNarration:true,applyAvailable:false,viewportWidths:[1440,390,320]}));return jobId;
 }finally{await browser.close();}
}
