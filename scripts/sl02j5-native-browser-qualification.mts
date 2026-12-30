// Real Chromium UI proof with explicit local test-only routing to the actual
// authenticated NextRequest handlers in the durable fixture worker process.
// No fabricated responses, no production test route or provider access.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {chromium} from "playwright";
import {SESSION_COOKIE} from "../src/lib/ibismuh/auth-token";
export async function runNativeBrowserQualification({base,chrome,sessionToken,handle}:{base:string;chrome:string;sessionToken:string;handle:(path:string,method:string,body:string|null)=>Promise<Response>}) {
assert.ok(base&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&chrome&&sessionToken);
const {nativeGroqFixtureDatasourceAllowed}=await import("../src/lib/ibismuh/authored-slide-groq-native-fixture");assert.ok(nativeGroqFixtureDatasourceAllowed());
const {buildGroqOfflineFixture}=await import("../src/lib/ibismuh/authored-slide-groq-offline");
const fixture=buildGroqOfflineFixture(readFileSync("validation/sl02c/edu-03-fixture.json","utf8"));
const {rows,...source}=fixture.request.input,script=rows.map(r=>r.narration).join(" ");
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]});
const page=await browser.newPage({viewport:{width:1440,height:920}});
const path="/api/videos/authored-slides/direction/model";
try{
  // Session cookie is minted from the actual fixture Session row. Never put
  // API authorization on every browser request: private drafts reject it.
  await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
  const draftScope=await page.request.get(base+"/api/videos/creation-draft?scope=1");
  assert.ok(draftScope.ok(),"Actual browser session must hydrate the private creation scope");
  assert.match((await draftScope.json()).scopeToken,/^[a-f0-9]{64}$/);
 await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();if(u.pathname==="/api/videos/authored-slides/direction"||u.pathname===path){const r=await handle(u.pathname+u.search,route.request().method(),route.request().postData());return route.fulfill({status:r.status,contentType:"application/json",body:await r.text()});}return route.continue();});
 const capability=await handle(path,"GET",null);assert.ok(capability.ok);const c=await capability.json();assert.equal(c.groq.available,false);assert.equal(c.groq.operatorQualificationAvailable,true);assert.equal(c.groq.nativeQualification,undefined);
 await page.goto(base+"/#/create",{timeout:120000});
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
 await page.getByLabel("Authored deck title").fill(source.topic);await page.getByLabel("Authored deck aspect ratio").selectOption(source.aspect);
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 await page.getByLabel("Director audience").fill(source.audience);
 assert.equal(await page.getByLabel("Director purpose").inputValue(),"Explain a concept");assert.equal(await page.getByLabel("Director custom purpose").count(),0);
 await page.getByLabel("Director purpose").selectOption("Educate an audience");assert.equal(await page.getByLabel("Director custom purpose").count(),0);
 await page.getByLabel("Director source script").fill(script);
 const presetPost=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides/direction")&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();const presetResponse=await presetPost;assert.ok(presetResponse.ok());assert.equal((await presetResponse.json()).draft.purpose,"Educate an audience");
 await page.getByLabel("Director purpose").selectOption("Other");const custom=page.getByLabel("Director custom purpose");assert.equal(await custom.getAttribute("maxlength"),"120");await custom.fill(source.purpose);
 await page.getByLabel("Director source script").fill(script);
 const direct=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides/direction")&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();const drafted=await direct;assert.ok(drafted.ok());
 const {draft}=await drafted.json();assert.equal(draft.script,script);assert.equal(draft.purpose,source.purpose);assert.equal(draft.rows.length,8);
 await page.getByLabel("Check configured Director model").click();await page.getByLabel("Advanced owner qualification").waitFor();assert.equal(await page.getByLabel("Native SDK qualification fixture").count(),0);await page.getByLabel("Advanced owner qualification").click();
 const post=page.waitForResponse(r=>r.url().endsWith(path)&&r.request().method()==="POST");await page.getByLabel("Request native Groq SDK qualification").click();const queued=await post;assert.equal(queued.status(),202);
 const {jobId}=await queued.json(),until=Date.now()+85000;let state=await(await handle(path+"?jobId="+jobId,"GET",null)).json();
 while(["pending","running"].includes(state.status)&&Date.now()<until){await new Promise(r=>setTimeout(r,250));state=await(await handle(path+"?jobId="+jobId,"GET",null)).json();}
 assert.equal(state.status,"done",state.error);assert.equal(state.draft,null);assert.equal(state.nativeQualification.result.identity.execution,"official-sdk-hermetic-transport");assert.equal(state.nativeQualification.result.identity.actualDispatch,false);assert.equal(state.nativeQualification.result.rows.length,8);
 assert.deepEqual(state.nativeQualification.result.rows.map((r:{narration:string})=>r.narration),draft.rows.map((r:{narration:string})=>r.narration));
 const display=page.getByLabel("Native SDK qualification result");await display.waitFor({timeout:10000});assert.ok(await display.getByText("Official SDK hermetic transport validated · no actual dispatch").count());assert.equal(await page.getByLabel("Apply model storyboard").count(),0);
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:920});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width+1);}
 console.log(JSON.stringify({ok:true,nativeBrowser:true,routeHarness:"actual-authenticated-handlers-in-test-process",actualDispatch:false,rows:8,immutableNarration:true,applyAvailable:false,viewportWidths:[1440,390,320]}));return jobId;
}finally{await browser.close();}

}
