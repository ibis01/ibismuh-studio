import {expect,test,type Request} from "@playwright/test";
import {randomUUID} from "node:crypto";
test("review original schematic and save a source-timed focus in the normal creator",async({page})=>{
 test.setTimeout(120_000);
 const registration=await page.request.post("/api/auth/register",{data:{name:"Illustrated process fixture",email:`illustrated-${randomUUID()}@ibismuh.test`,password:randomUUID()+"Aa1!"}});
 expect(registration.status()).toBe(201);const user=await registration.json();if(user.verification?.url)await page.request.get(user.verification.url);
 await page.route("**/api/music**",route=>route.fulfill({json:{tracks:[]}}));
 await page.goto("/#/create");await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Build authored silent deck").click();
 await page.getByLabel("Authored deck title").fill("Illustrated process fixture");await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");await page.getByLabel("Burn measured captions").check();
 const text="First, the chip gets hot. Next, the plate carries heat. Finally, the fan moves air.";
 for(let i=1;i<=8;i++){await page.getByLabel(`Slide ${i} design`).selectOption("statement");await page.getByLabel(`Slide ${i} headline`).fill(i===3?"Heat follows a path":`Example ${i}`);await page.getByLabel(`Slide ${i} narration`).fill(i===3?text:"A fictional sentence.");}
 const use=page.getByLabel("Use illustrated process for slide 3");await expect(use).toBeDisabled();
 await page.getByLabel("Slide 3 narration").fill(text.replace("Next,","Also,"));await expect(use).toHaveCount(0);
 await page.getByLabel("Slide 3 narration").fill(text);await page.getByLabel("Slide 3 illustration focus").selectOption("1");await page.getByLabel("Slide 3 illustration credit").fill("Fictional creator");
 await expect(use).toBeDisabled();await page.getByLabel("Slide 3 illustration approval").check();await expect(use).toBeEnabled();
 const upload=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");
 await use.click();const up=await upload;expect(up.status()).toBe(201);const {asset}=await up.json();
 expect([asset.width,asset.height]).toEqual([1600,1000]);await expect(page.getByLabel("Slide 3 design")).toHaveValue("photo");await expect(page.getByLabel("Slide 3 photo presentation")).toHaveValue("landscape-detail-v1");await expect(page.getByLabel("Slide 3 narration")).toHaveValue(text);
 // The opt-in wider feature choice keeps the original image and source cue.
 await page.getByLabel("Slide 3 photo presentation").selectOption("landscape-feature-v2");
 await expect(page.getByLabel("Slide 3 narration")).toHaveValue(text);
 // A completely different topic is handled by the generic source topology.
 const cycle="First, ocean water evaporates. Next, vapor condenses into clouds. Then, rain falls on land. Finally, runoff reaches the ocean. The cycle repeats.";
 await page.getByLabel("Slide 4 headline").fill("Water keeps moving");
 await page.getByLabel("Slide 4 duration seconds").selectOption("12");
 await page.getByLabel("Slide 4 narration").fill(cycle);
 await expect(page.getByText("Director suggestion: source-stated cycle")).toBeVisible();
 await page.getByLabel("Slide 4 illustration focus").selectOption("1");
 await page.getByLabel("Slide 4 illustration credit").fill("Fictional creator");
 const cycleUse=page.getByLabel("Use illustrated process for slide 4");
 await expect(cycleUse).toBeDisabled();await page.getByLabel("Slide 4 illustration approval").check();
 const cycleUpload=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");
 await cycleUse.click();const cycleResponse=await cycleUpload;expect(cycleResponse.status()).toBe(201);const {asset:cycleAsset}=await cycleResponse.json();
 await expect(page.getByLabel("Slide 4 photo presentation")).toHaveValue("landscape-feature-v2");
 await expect(page.getByLabel("Slide 4 narration")).toHaveValue(cycle);
 await page.getByLabel("Cinematic dark captions").check();
 // The POST response alone does not mean the browser has consumed it and
 // completed the new workspace transition. Track real video API requests
 // through teardown instead of closing the page mid-read or draft commit.
 const inFlight=new Set<Request>(),failedWrites:string[]=[];
 page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/videos/"))inFlight.add(r);});
 page.on("requestfinished",r=>inFlight.delete(r));page.on("requestfailed",r=>{if(inFlight.delete(r)&&!["GET","HEAD"].includes(r.method()))failedWrites.push(r.method()+" "+new URL(r.url()).pathname);});
 const pending=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
 await page.getByLabel("Create authored narrated deck").click();const response=await pending;expect(response.status()).toBe(201);
 const {video}=await response.json(),deck=video.authoredSlideDeck;expect(deck.version).toBe(11);expect(deck.captionAppearance).toBe("cinema-dark-v1");expect(deck.rows[2].image.assetId).toBe(asset.assetId);expect(deck.rows[2].presentation).toBe("landscape-feature-v2");expect(deck.rows[2].photoSignal).toMatchObject({assetSha256:asset.contentHash,label:"plate",sentenceIndex:1});expect(deck.rows[2].narration).toBe(text);expect(deck.rows[3].presentation).toBe("landscape-feature-v2");expect(deck.rows[3].image.assetId).toBe(cycleAsset.assetId);expect(deck.rows[3].photoSignal).toMatchObject({assetSha256:cycleAsset.contentHash,label:"condenses into clouds",sentenceIndex:1});expect(deck.rows[3].narration).toBe(cycle);
 expect(deck.rows.reduce((n:number,r:{durationMs:number})=>n+r.durationMs,0)).toBe(68000);expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
 await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible();
 await expect(page.getByLabel("Select authored slide 3")).toContainText("Heat follows a path");
 await expect(page.getByLabel("Deck version")).toBeVisible({timeout:15_000});
 await expect(page.getByLabel("Generate local narration")).toBeEnabled({timeout:15_000});
 await expect.poll(()=>inFlight.size,{message:"Wait for the actual authored workspace API requests to settle",timeout:15_000}).toBe(0);
 expect(failedWrites).toEqual([]);
});
