import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
test("creator selects source-matched guided steps and saves V10 without provider calls",async({page})=>{
 test.setTimeout(120_000);
 const registration=await page.request.post("/api/auth/register",{data:{name:"Guided flow fixture",email:`guided-${randomUUID()}@ibismuh.test`,password:randomUUID()+"Aa1!"}});
 expect(registration.status()).toBe(201);const user=await registration.json();if(user.verification?.url)await page.request.get(user.verification.url);
 await page.route("**/api/music**",route=>route.fulfill({json:{tracks:[]}}));
 await page.goto("/#/create");
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
 await page.getByLabel("Build authored silent deck").click();
 await page.getByLabel("Authored deck title").fill("Guided process fixture");
 await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
 await page.getByLabel("Burn measured captions").check();
 for(let i=1;i<=8;i++){
  await page.getByLabel(`Slide ${i} design`).selectOption(i===2?"steps":"statement");
  await page.getByLabel(`Slide ${i} headline`).fill(i===2?"Heat travels through the laptop":`Fictional statement ${i}`);
  await page.getByLabel(`Slide ${i} narration`).fill("A fictional statement.");
 }
 const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"];
 for(const [i,label] of labels.entries())await page.getByLabel(`Slide 2 step ${i+1}`).fill(label);
 const guided=page.getByLabel("Slide 2 guided process");
 await expect(guided).toBeDisabled();
 await page.getByLabel("Slide 2 narration").fill("The chip gets hot. A metal plate carries heat. The cooling system releases heat.");
 await expect(guided).toBeEnabled();await guided.check();
 await expect(page.getByText("Source matches; measured timing is checked after narration is generated, before approval.")).toBeVisible();
 await page.getByLabel("Slide 3 narration").fill("First, inspect the connector. Next, clean the pins. Finally, reconnect the cable.");
 await page.getByLabel("Use guided process suggestion for slide 3").click();
 await expect(page.getByLabel("Slide 3 guided process")).toBeChecked();
 await expect(page.getByLabel("Slide 3 narration")).toHaveValue("First, inspect the connector. Next, clean the pins. Finally, reconnect the cable.");
 const pending=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
 await page.getByLabel("Create authored narrated deck").click();
 const saved=await pending;expect(saved.status()).toBe(201);
 const {video}=await saved.json();expect(video.authoredSlideDeck.version).toBe(10);expect(video.authoredSlideDeck.rows[1].presentation).toBe("guided-flow-v1");expect(video.authoredSlideDeck.rows[2].presentation).toBe("guided-flow-v1");expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
});
