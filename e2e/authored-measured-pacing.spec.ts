import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";

for(const short of [false,true])test(`measured pacing proposal edits only slide duration, then saves a ${short?"short-format":"normal"} new version`,async({page})=>{
 test.setTimeout(120_000);
 const registration=await page.request.post("/api/auth/register",{data:{name:"Pacing fixture",email:`pacing-${randomUUID()}@ibismuh.test`,password:randomUUID()+"Aa1!"}});
 expect(registration.status()).toBe(201);const user=await registration.json();if(user.verification?.url)await page.request.get(user.verification.url);
 // Explicit browser-only simulated measurement; no voice job, no approval.
 // The actual authenticated version-save and readback are real.
 let initialId:string|undefined;
 await page.route("**/authored-slides/narration",async route=>{
   if(route.request().method()!=="GET")return route.continue();
   const id=new URL(route.request().url()).pathname.split("/")[3];
   if(initialId&&initialId!==id)return route.continue();
   initialId=id;
   const ms=[5712,6432,7535,6595,4934,5759,5608,6896];
   await route.fulfill({json:{job:null,captions:null,narration:{
     fingerprint:"a".repeat(64),approved:false,voice:"piper:en_US-joe-medium",audioUrl:`/api/videos/${id}/authored-slides/narration/audio`,
     receipt:{version:1,sourceHash:"b".repeat(64),durationMs:64000,sampleRate:48000,channels:2,normalization:{applied:false},silenceSpans:[],sentenceSpans:[]},
     rows:ms.map((n,i)=>({sceneRef:`s${i+1}`,startSample:i*384000,endSample:(i+1)*384000,speechSamples:n*48,paddedSamples:384000-n*48,sentenceSamples:[{sourceSamples:Math.round(n*22.05),sampleCount:n*48}]}))
   }}});
 });
 await page.goto("/#/create");
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
 await page.getByLabel("Build authored silent deck").click();
 await page.getByLabel("Authored deck title").fill("Measured pacing fixture");
 await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 await page.getByLabel("Burn measured captions").check();
 for(let i=1;i<=8;i++){
   await page.getByLabel(`Slide ${i} design`).selectOption("statement");
   await page.getByLabel(`Slide ${i} headline`).fill(`Fictional slide ${i}`);
   await page.getByLabel(`Slide ${i} narration`).fill(`Fictional narration for slide ${i}.`);
 }
 const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
 await page.getByLabel("Create authored narrated deck").click();const made=await creating;expect(made.status()).toBe(201);
 const {video:original}=await made.json();
 const choice=page.getByLabel(short?"Review shorter measured format":"Review tighter measured pacing");
 await expect(choice).toBeVisible();expect(initialId).toBe(original.id);
 await choice.click();
 const proposed=short?[7,7,8,7,6,7,6,8]:[7,8,8,8,7,7,7,8];
 if(short){
   await expect(page.getByLabel("Short narrated timing")).toBeChecked();
   await page.getByLabel("Short narrated timing").uncheck();
   await expect(page.getByLabel("Save new deck version")).toBeDisabled();
   await page.getByLabel("Short narrated timing").check();
 }
 for(const [i,seconds] of proposed.entries()){
   await expect(page.getByLabel(`Slide ${i+1} duration seconds`)).toHaveValue(String(seconds));
   await expect(page.getByLabel(`Slide ${i+1} narration`)).toHaveValue(`Fictional narration for slide ${i+1}.`);
 }
 await page.getByRole("button",{name:"Discard draft"}).click();
 await page.getByLabel("Edit current deck").click();
 await expect(page.getByLabel("Slide 1 duration seconds")).toHaveValue("8");
 await page.getByRole("button",{name:"Discard draft"}).click();
 await choice.click();
 const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");
 await page.getByLabel("Save new deck version").click();const saved=await saving;expect(saved.status()).toBe(201);
 const {video:revised}=await saved.json();
 expect(revised.id).not.toBe(original.id);
 expect(revised.authoredSlideDeck.durationProfile).toBe(short?"short-narrated-v1":undefined);
 expect(revised.authoredSlideDeck.rows.map((r:{durationMs:number})=>r.durationMs)).toEqual(proposed.map(n=>n*1000));
 expect(revised.authoredSlideDeck.rows.map((r:{narration:string})=>r.narration)).toEqual(original.authoredSlideDeck.rows.map((r:{narration:string})=>r.narration));
 expect(revised.hasVoiceover).toBe(false);expect(revised.hasVideo).toBe(false);
 await expect(page.getByLabel("Generate local narration")).toBeEnabled();
 await page.getByLabel("Deck version").selectOption(original.id);
 await expect(page.getByLabel("Review tighter measured pacing")).toHaveCount(0);
 await expect(page.getByLabel("Review shorter measured format")).toHaveCount(0);
});
