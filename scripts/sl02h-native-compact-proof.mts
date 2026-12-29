// On-demand native browser + real durable job and hermetic loopback seam.
// Never run against a real user DB or model. No new provider invocation.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {chromium} from "playwright";
import type {CompactPlanningRequest} from "../src/lib/ibismuh/authored-slide-compact-planning";
import {sha256Hex} from "../src/lib/ibismuh/canonical";
const {SL02H_BASE_URL:base,SL02H_EVIDENCE_DIR:out,SL02H_CHROME:chrome}=process.env;
assert.ok(process.env.SL02H_HERMETIC_NATIVE==="1"&&process.env.NODE_ENV!=="production"&&base&&/^http:\/\/127\.0\.0\.1:\d+$/.test(base)&&out?.startsWith("/tmp/sl02h-native-")&&chrome&&process.env.DATABASE_URL?.startsWith("file:/tmp/sl02h-native-")&&process.env.IBISMUH_STUDIO_STORAGE_DRIVER==="local"&&process.env.IBISMUH_STUDIO_EMAIL_MODE==="console"&&process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_COMPACT_ENABLE==="1");
await mkdir(out,{recursive:true});
const {db}=await import("../src/lib/db"),{hashPassword}=await import("../src/lib/ibismuh/tenant"),{__installTestTransport}=await import("../src/lib/ibismuh/net-guard"),{registerDefaultHandlers}=await import("../src/lib/ibismuh/queue-handlers"),{initQueue,setClaiming,kickQueue}=await import("../src/lib/ibismuh/queue");
assert.equal(await db.user.count(),0);assert.equal(await db.organization.count(),0);assert.equal(await db.job.count(),0);assert.equal(await db.providerCredential.count(),0);
const email="sl02h-"+randomUUID()+"@fixture.test",password=randomUUID()+"Aa1!",org=await db.organization.create({data:{name:"SL02H Fictional",slug:"sl02h-"+randomUUID()}}),user=await db.user.create({data:{email,name:"Fictional Creator",passwordHash:await hashPassword(password)}});
await db.membership.create({data:{organizationId:org.id,userId:user.id,role:"owner"}});
const model=process.env.IBISMUH_STUDIO_SLIDE_DIRECTOR_LOCAL_MODEL;assert.equal(model,"sl02h-hermetic:fixture");
await db.userSetting.create({data:{userId:user.id,key:"ai.chat",value:JSON.stringify({provider:"ollama",model,baseUrl:"http://127.0.0.1:11434/v1"})}});
let calls=0,rawReply="",wire="";
__installTestTransport(async(raw,init)=>{
 calls++;assert.equal(calls,1);assert.equal(String(raw),"http://127.0.0.1:11434/api/chat");assert.equal(init?.redirect,"manual");
 wire=String(init?.body);const body=JSON.parse(wire);assert.equal(body.model,model);assert.equal(body.stream,false);assert.equal(body.options.num_predict,1024);assert.equal(body.options.num_ctx,8192);assert.equal(body.format.properties.rows.items.required.length,6);
 const request=JSON.parse(body.messages[1].content) as CompactPlanningRequest;assert.equal(request.profile,"compact-v2");assert.equal(request.scope,"full");
 rawReply=JSON.stringify({rows:request.input.rows.map(r=>({sceneRef:r.sceneRef,headline:r.narration.split(" ").slice(0,3).join(" "),arc:r.role==="opening"?"orientation":r.role==="closing"?"conclusion":"explanation",visualTreatment:r.steps?"ordered-steps":"text",editorialFocus:r.narration.split(" ").slice(0,4).join(" "),candidateAssetIds:[]}))});
 return Response.json({model,done:true,done_reason:"stop",message:{role:"assistant",content:rawReply},prompt_eval_count:900,eval_count:600});
});
registerDefaultHandlers();initQueue("worker");setClaiming(true);const timer=setInterval(()=>kickQueue(),200);
const browser=await chromium.launch({executablePath:chrome,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"]}),page=await browser.newPage({viewport:{width:1440,height:920}});
const url="/api/videos/authored-slides/direction/model";
const clickPost=async(label:string,endpoint:string)=>{const pending=page.waitForResponse(r=>r.url().endsWith(endpoint)&&r.request().method()==="POST");await page.getByLabel(label,{exact:true}).click({timeout:120000});const r=await pending;assert.ok(r.ok(),await r.text());return r.json();};
const script="Electricity needs a complete path to flow. A simple circuit links an energy source to a component using conducting wires. Think of a battery and small lamp connected in a loop. The battery provides a voltage, and the conducting path allows current to flow. First connect the battery; then close the switch; finally observe the lamp. Opening the switch breaks the path, so current stops flowing. A closed circuit lets the lamp convert electrical energy into light and heat. Remember that voltage can exist even when no current flows through an open path. Always use a low-voltage battery for a practice circuit, not a household socket.";
try{
 await page.route("**/api/music**",r=>r.fulfill({status:200,contentType:"application/json",body:JSON.stringify({tracks:[],settings:null,needsSeed:false})}));
 const login=await page.request.post(base+"/api/auth/login",{data:{email,password}});assert.ok(login.ok());await page.goto(base+"/#/create",{timeout:120000});
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Open Creative Director").click();
 await page.getByLabel("Authored deck title").fill("Complete circuits — compact fixture");await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 await page.getByLabel("Director audience").fill("Beginner electricity students");await page.getByLabel("Director source script").fill(script);
 const original=(await clickPost("Draft storyboard direction","/api/videos/authored-slides/direction")).draft;
 assert.equal(await db.job.count(),0);assert.equal(await db.video.count(),0);
 await page.getByLabel("Check configured Director model").click();const opt=page.getByRole("checkbox",{name:"Use compact-v2 Director profile"});await opt.waitFor();
 assert.equal(await opt.isChecked(),false,"V1 default unchecked");await opt.check();
 const queued=await clickPost("Request model storyboard",url);assert.equal(queued.model.profile,"compact-v2");assert.ok(queued.compactRequestFingerprint);
 let state=queued;
 for(let i=0;i<100&&state.status!=="done";i++){assert.ok(["pending","running"].includes(state.status),state.error);await new Promise(r=>setTimeout(r,300));const resp=await page.request.get(base+url+"?jobId="+queued.jobId);assert.ok(resp.ok(),await resp.text());state=await resp.json();}
 assert.equal(state.status,"done",state.error);assert.equal(calls,1);assert.equal(state.draft.provenance.execution,"hermetic-mock");assert.equal(state.draft.reviewStatus,"unreviewed");assert.equal(state.draft.musicSuggestion,"off");
 assert.deepEqual(state.draft.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]),original.rows.map((r:{narration:string;durationMs:number})=>[r.narration,r.durationMs]));
 assert.equal(state.receipt.compactEvidence.rawResponseFingerprint,sha256Hex(rawReply));assert.equal(state.receipt.wireRequestFingerprint,sha256Hex(wire));
 assert.equal(state.receipt.compactEvidence.expandedResponseFingerprint,state.draft.provenance.resultFingerprint);
 await page.getByLabel("Model storyboard review").waitFor({timeout:120000});
 assert.ok(await page.getByText("Hermetic mock fixture · NOT actual model inference",{exact:false}).count());
 assert.ok(await page.getByText("Compact-v2 · literal editorial focus proposed",{exact:false}).count());
 assert.ok(await page.getByLabel("Regenerate model scene 1").isDisabled());assert.ok(await page.getByLabel("Regenerate model scene 2").isDisabled());
 for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:920});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
   await page.getByLabel("Model storyboard review").getByText("Review model proposals",{exact:true}).evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
   await page.screenshot({path:join(out,`model-review-${width}.png`)});
 }
 const row=await db.job.findUniqueOrThrow({where:{id:queued.jobId}});assert.equal(row.attempts,1);assert.equal(row.maxAttempts,1);assert.equal(await db.job.count(),1);
 assert.equal(await db.video.count(),0);assert.equal(await db.usageRecord.count(),0);assert.equal(await db.spendReservation.count(),0);
 await page.setViewportSize({width:1440,height:920});await page.getByLabel("Apply model storyboard").click();
 await page.waitForFunction(value=>document.querySelector<HTMLInputElement>('input[aria-label="Slide 1 headline"]')?.value===value,state.draft.rows[0].headline);
 assert.equal(await db.video.count(),0);assert.equal(await db.job.count(),1);assert.equal(calls,1);
 await writeFile(join(out,"receipt.json"),JSON.stringify({scope:"Actual native browser + durable job + hermetic mock only. No actual model, media, spend or saved deck.",defaultV1:true,compactOptIn:true,scenes:state.draft.rows.length,attempts:row.attempts,mockCalls:calls,sourceCoverageExact:true,alternateDisabled:true,privateReceiptVerified:true,explicitApplyEditableOnly:true,paidRecords:0,wireRequestFingerprint:state.receipt.wireRequestFingerprint,rawResponseFingerprint:state.receipt.compactEvidence.rawResponseFingerprint,expandedResponseFingerprint:state.receipt.compactEvidence.expandedResponseFingerprint},null,2));
 console.log("SL02H actual native browser + durable compact-v2 HERMETIC mock PASS; one attempt, old V1 default, explicit editable-only application");
}finally{clearInterval(timer);setClaiming(false);__installTestTransport(null);await browser.close();await db.$disconnect();}
