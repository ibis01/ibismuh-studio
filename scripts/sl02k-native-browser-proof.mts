// Actual native UI with authenticated route bridge in fictional worker only.
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {SESSION_COOKIE} from "../src/lib/ibismuh/auth-token";
export async function runLmStudioBrowser({base,chrome,sessionToken,input,handle}:{base:string;chrome:string;sessionToken:string;input:{topic:string;script:string;aspect:string;audience:string;purpose:string};handle:(url:string,method:string,body:string|null)=>Promise<Response>}){
 assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(base));
 const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}),page=await browser.newPage({viewport:{width:1440,height:920}});
 const direct="/api/videos/authored-slides/direction",model=direct+"/model";
 try{
  await page.context().addCookies([{name:SESSION_COOKIE,value:sessionToken,url:base,httpOnly:true,sameSite:"Lax"}]);
  const scope=await page.request.get(base+"/api/videos/creation-draft?scope=1");assert.ok(scope.ok(),"Actual revocable browser session must hydrate private creation scope");assert.match((await scope.json()).scopeToken,/^[a-f0-9]{64}$/);
  await page.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin!==new URL(base).origin)return route.abort();if([direct,model].includes(u.pathname)){const r=await handle(u.pathname+u.search,route.request().method(),route.request().postData());return route.fulfill({status:r.status,contentType:"application/json",body:await r.text()});}return route.continue();});
  await page.goto(base+"/#/create",{timeout:120000});await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
  await page.getByLabel("Authored deck title").fill(input.topic);await page.getByLabel("Authored deck aspect ratio").selectOption(input.aspect);await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
  await page.getByLabel("Director audience").fill(input.audience);await page.getByLabel("Director purpose").selectOption(input.purpose);await page.getByLabel("Director source script").fill(input.script);
  const drafted=page.waitForResponse(r=>r.url().endsWith(direct)&&r.request().method()==="POST");await page.getByLabel("Draft storyboard direction").click();const res=await drafted;assert.ok(res.ok());const {draft}=await res.json();assert.equal(draft.script,input.script);
  await page.getByLabel("Check configured Director model").click();await page.getByText("LM Studio · hermetic qualification",{exact:false}).waitFor();assert.equal(await page.getByRole("checkbox",{name:"Use compact-v2 Director profile"}).count(),0);
  assert.equal(await page.getByLabel("Select Groq Director").isDisabled(),true);
  const sent=page.waitForResponse(r=>r.url().endsWith(model)&&r.request().method()==="POST");await page.getByLabel("Request model storyboard").click();const queued=await sent;assert.equal(queued.status(),202);const {jobId}=await queued.json();
  const until=Date.now()+85000;let state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();
  while(["pending","running"].includes(state.status)&&Date.now()<until){await new Promise(r=>setTimeout(r,250));state=await(await handle(model+"?jobId="+jobId,"GET",null)).json();}
  assert.equal(state.status,"done",state.error);assert.equal(state.draft.provenance.provider,"lmstudio");assert.equal(state.draft.provenance.execution,"hermetic-mock");assert.deepEqual(state.draft.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]),draft.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]));
  await page.getByLabel("Model storyboard review").waitFor({timeout:20000});assert.ok(await page.getByText("Hermetic mock fixture · NOT actual model inference",{exact:false}).count());assert.equal(await page.getByLabel("Regenerate model scene 1").isDisabled(),true);
  for(const width of [1440,390,320]){await page.setViewportSize({width,height:920});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth)<=width+1);}
  console.log(JSON.stringify({ok:true,nativeBrowser:true,model:"lmstudio",execution:"hermetic-mock",sourceClockExact:true,viewportWidths:[1440,390,320],actualDispatch:false}));return jobId;
 }finally{await browser.close();}
}
