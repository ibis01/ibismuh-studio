// One explicitly approved actual Chromium geometry diagnostic. No video render,
// provider call, narration, private data, database mutation or runtime change.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import {chromium} from "playwright";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"guided-flow-diagnostic-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=scratch;
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const require=createRequire(import.meta.url),Sqlite=require("better-sqlite3"),sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {slideHtml,sanitizeSlideSpec}=await import("../src/lib/ibismuh/slides");
const {slideFrameAt,APPLY_SLIDE_FRAME_FN,guidedFlowGeometryExpression}=await import("../src/lib/ibismuh/slides-kinetic");
const {guidedFlowFrameAt,planGuidedFlow}=await import("../src/lib/ibismuh/authored-guided-flow-plan");
const {storyCaptionLayout}=await import("../src/lib/ibismuh/story-caption-style");
const {WB_CHROMIUM_LAUNCH_ARGS}=await import("../src/lib/ibismuh/render-kernel/chromium");
const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"];
const sentences=["The chip gets hot.","A metal plate carries heat.","The cooling system releases heat."];
const plan=planGuidedFlow({labels,sentences,spans:[{startMs:0,endMs:2000},{startMs:2000,endMs:4200},{startMs:4200,endMs:6500}],narration:sentences.join(" "),durationMs:8000});assert.ok(plan.ok);
const spec=sanitizeSlideSpec({layout:"steps",headline:"Heat travels through the laptop",steps:labels.map((label,i)=>({label,n:String(i+1)}))});
const out=process.env.STUDIO_GUIDED_FLOW_DIAGNOSTIC_DIR;assert.ok(out&&path.isAbsolute(out));fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:[...WB_CHROMIUM_LAUNCH_ARGS]});
try{
 const context=await browser.newContext({viewport:{width:1920,height:1080},deviceScaleFactor:1.5});
 await context.route("**/*",r=>r.abort());
 const page=await context.newPage();
 await page.setContent(slideHtml(spec,null,null,true,"16:9",undefined,true,undefined,undefined,true),{waitUntil:"load"});
 await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
 const bandTop=storyCaptionLayout(1920,1080).boxY;
 const snapshots=[];
 for(const [i,tMs] of [0,2000,4200,6500].entries()){
   const frame=slideFrameAt(spec,tMs,8000,{kind:"hold",amp:0},true);frame.cameraScale=1;for(const word of frame.words){word.opacity=1;word.dy=0;word.scale=1;}frame.guidedFlow=guidedFlowFrameAt(plan.plan,tMs);
   await page.evaluate(`(${APPLY_SLIDE_FRAME_FN})(${JSON.stringify(frame)})`);
   const safe=await page.evaluate(guidedFlowGeometryExpression({bandTop,states:frame.guidedFlow.states}));
   const geometry=await page.evaluate(`Array.from(document.querySelectorAll(".stage,.headline,.headline [data-w],.guided-flow,.guided-flow-arrow,[data-flow-node],.guided-flow-label,.guided-flow-number,.guided-flow-status")).map(e=>({name:e.className,state:e.dataset.state,text:e.textContent,rect:e.getBoundingClientRect().toJSON(),clientWidth:e.clientWidth,scrollWidth:e.scrollWidth,clientHeight:e.clientHeight,scrollHeight:e.scrollHeight,font:getComputedStyle(e).fontSize,background:getComputedStyle(e).backgroundColor,ink:getComputedStyle(e).color,display:getComputedStyle(e).display}))`);
   const receipt={tMs,bandTop,safe,expectedStates:frame.guidedFlow.states,geometry};
   snapshots.push(receipt);console.log(JSON.stringify(receipt));
   await page.screenshot({path:path.join(out,`diagnostic-${i+1}.png`),clip:{x:0,y:0,width:1920,height:1080}});
 }
 fs.writeFileSync(path.join(out,"geometry.json"),JSON.stringify({scope:"diagnostic only; no video, no synthetic proof promotion",snapshots},null,2));
 await context.close();
} finally {await browser.close();fs.rmSync(scratch,{recursive:true,force:true});}
