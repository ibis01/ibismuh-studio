// Actual React Visuals panel + WbCanvas, using exact sanitized authenticated
// route receipt from preceding test. Browser API fulfillment hermetic;
// actual origin auth/transport validated by the route battery.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import {chromium} from "playwright";
import {WB_CHROMIUM_LAUNCH_ARGS} from "../src/lib/ibismuh/render-kernel/chromium";
assert.ok(process.env.WB_REVIEWED_PREVIEW_OUTPUT);
const api=JSON.parse(readFileSync(process.env.WB_REVIEWED_PREVIEW_OUTPUT+".api","utf8"));
const legacyPreview=JSON.parse(readFileSync(process.env.WB_REVIEWED_PREVIEW_OUTPUT,"utf8"));
assert.match(api.semanticPreview.previewContext,/^[a-f0-9]{64}$/);
assert.match(legacyPreview.previewContext,/^[a-f0-9]{64}$/);
assert.notEqual(legacyPreview.previewContext,api.semanticPreview.previewContext);
const source=`import React from "react";
import {createRoot} from "react-dom/client";
import Panel from "./src/components/ibismuh/whiteboard/workflow-panel";
const root=createRoot(document.getElementById("root"));
function show(script){root.render(<Panel videoId="fixture" initialTopic="Photosynthesis" initialScript={script}/>);}
window.fixtureChangeSource=()=>show("Changed source");
window.fixtureChangeAgain=()=>show("Another source");
show("Initial reviewed source");`;
const bundle=await build({stdin:{contents:source,loader:"tsx",resolveDir:process.cwd()},bundle:true,write:false,platform:"browser",plugins:[{name:"server-only-canonical-guard",setup(build){build.onResolve({filter:/^node:crypto$/},()=>({path:"node:crypto",namespace:"server-only"}));build.onLoad({filter:/.*/,namespace:"server-only"},()=>({contents:"export function createHash(){throw Error('Server-only crypto unexpectedly called by browser preview')}",loader:"js"}));}}],jsx:"automatic",define:{"process.env.NODE_ENV":'"test"'}});
const browser=await chromium.launch({executablePath:process.env.WB_TEST_CHROMIUM_EXECUTABLE,headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
try{
 const page=await browser.newPage();let calls=0,checks=0,refuse=false,sessionValid=true,delay=false,blockedPreview=false;let release:()=>void=()=>{};let servedPreviewContext:string|null=null;const errors:string[]=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.route("**/*",async r=>{
  if(r.request().url()==="http://fixture.test/"){await r.fulfill({contentType:"text/html",body:'<!doctype html><div id="root"></div>'});return;}
  if(r.request().url().endsWith("/whiteboard/workflow")){
   if(r.request().method()==="GET"){await r.fulfill({json:{workflow:api.workflow}});return;}
   const request=r.request().postDataJSON();
   if(request.action==="validate-illustration-preview"){
    checks++;assert.ok(servedPreviewContext,"validation requires a successfully served preview");
    assert.deepEqual(request,{action:"validate-illustration-preview",scope:{kind:"preview",startIndex:1,count:2},previewContext:servedPreviewContext});
    await r.fulfill({status:sessionValid?200:409,json:{valid:sessionValid}});return;
   }
   calls++;assert.deepEqual(request,{action:"generate-illustration-preview",scope:{kind:"preview",startIndex:1,count:2}});
   if(delay)await new Promise<void>(resolve=>{release=resolve;});
   if(refuse){servedPreviewContext=null;await r.fulfill({status:422,json:{error:"No suitable illustration returned."}});}
   else {
    const response=blockedPreview?{...api,semanticPreview:legacyPreview}:api;
    servedPreviewContext=response.semanticPreview.previewContext;
    await r.fulfill({json:response});
   }return;
  }
  await r.abort();
 });
 await page.goto("http://fixture.test/");await page.addScriptTag({content:bundle.outputFiles[0].text});
 await page.getByRole("button",{name:"Visuals",exact:false}).first().click();
 const generate=page.getByRole("button",{name:"Generate illustration preview"});await generate.click();
 const dialog=page.getByRole("dialog",{name:"Proposed illustration preview"});await dialog.waitFor();
 assert.equal(await dialog.getByText("Pacing blocked:",{exact:false}).count(),Number(api.semanticPreview.pacingBlocked));assert.equal(api.semanticPreview.receipt.wireEncoding,"compact-illustration/v2");
 assert.equal(await dialog.getByRole("button",{name:/approve|save|export|render/i}).count(),0);
 assert.equal(await page.locator("dialog").evaluate(el=>(el as HTMLDialogElement).open),true);
 assert.equal(await dialog.locator("iframe").count(),1);
 await page.evaluate("window.fixtureChangeSource()");
 await dialog.waitFor({state:"hidden"});
 assert.equal(calls,1);refuse=true;await generate.click();await page.getByText("No suitable illustration returned.").waitFor();
 assert.equal(await dialog.count(),0);assert.equal(calls,2);
 refuse=false;delay=true;await generate.click();
 for(let i=0;i<100&&calls<3;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(calls,3);await page.evaluate("window.fixtureChangeAgain()");release();delay=false;
 await generate.waitFor();await page.waitForFunction(()=>!(Array.from(document.querySelectorAll("button")).find(b=>b.textContent==="Generate illustration preview") as HTMLButtonElement)?.disabled);
 assert.equal(await dialog.count(),0);
 blockedPreview=true;await generate.click();await dialog.waitFor();assert.equal(calls,4);assert.equal(await dialog.getByText("Pacing blocked:",{exact:false}).count(),1);
 assert.equal(servedPreviewContext,legacyPreview.previewContext);
 const beforeSessionCheck=checks;sessionValid=false;await page.evaluate("window.dispatchEvent(new Event('focus'))");await dialog.waitFor({state:"hidden"});
 assert.ok(checks>beforeSessionCheck,"session invalidation must validate the displayed legacy receipt");
 assert.ok(checks>=3);assert.deepEqual(errors,[]);
 console.log("PASS browser Visuals panel: user scope-only generation, exact route receipt, native modal canvas, payment/approval/render absent, changed source closes, pending stale response hidden, changed session closes, invalid response visible.");
}finally{await browser.close();}
