import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import sharp from "sharp";

// Browser contract uses a fictional transport response; the authenticated
// actual route, hash, media storage, and tenant refusals have separate tests.
test("public source search and exact reviewed photo selection are explicit",async({page})=>{
 test.setTimeout(120_000);
 const registration=await page.request.post("/api/auth/register",{data:{name:"Commons browser fixture",email:`commons-${randomUUID()}@ibismuh.test`,password:randomUUID()+"Aa1!"}});
 expect(registration.status()).toBe(201);const user=await registration.json();if(user.verification?.url)await page.request.get(user.verification.url);
 const bytes=await sharp({create:{width:320,height:180,channels:3,background:"#28546a"}}).jpeg().toBuffer(),thumbnail="data:image/jpeg;base64,"+bytes.toString("base64");
 const fixture={pageId:42,title:"File:Fictional heat pipe.jpg",creator:"Fixture",licenseLabel:"CC0-1.0",sourcePageUrl:"https://commons.wikimedia.org/wiki/File:Fictional_heat_pipe.jpg",width:320,height:180,description:"Fictional photo"};
 const asset={assetId:"fixture-commons",contentHash:"a".repeat(64),width:320,height:180,licenseLabel:"CC0-1.0",attributionText:"Fixture",previewUrl:thumbnail};
 const calls:unknown[]=[];
 await page.route("**/api/music**",route=>route.fulfill({json:{tracks:[]}}));
 await page.route("**/api/videos/authored-slide-assets/commons",async route=>{
  const body=route.request().postDataJSON();calls.push(body);
  if(body.action==="search")return route.fulfill({json:{candidates:[fixture],rejected:[{title:"Refused source"}]}});
  if(body.action==="preview")return route.fulfill({json:{candidate:fixture,thumbnail,reviewToken:"fictional-browser-token",contentHash:asset.contentHash}});
  if(body.action==="import")return route.fulfill({status:201,json:{asset}});
  return route.abort();
 });
 await page.goto("/#/create");
 await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
 await page.getByLabel("Build authored silent deck").click();
 await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
 await page.getByLabel("Slide 1 design").selectOption("photo");
 await page.getByLabel("Slide 1 headline",{exact:true}).fill("The heat pipe carries heat");
 await page.getByLabel("Choose image for slide 1").click();
 const panel=page.getByRole("group",{name:"Find real source photos"});
 const search=panel.getByRole("button",{name:"Search Commons"});
 await panel.getByLabel("Public subject",{exact:true}).fill("laptop heat pipe");
 await expect(search).toBeDisabled();expect(calls).toHaveLength(0);
 await panel.getByLabel("I confirm this subject is public").check();await search.click();
 await expect(panel.getByText("1 candidates · 1 unverified or unsupported results excluded")).toBeVisible();
 await panel.getByRole("button",{name:"Verify and view photo"}).click();
 await expect(panel.getByAltText("Verified source photo for review")).toBeVisible();
 const add=panel.getByRole("button",{name:"Add verified photo and select"});
 await expect(add).toBeDisabled();
 await panel.getByLabel("What does this actually show?").fill("heat pipe");
 await panel.getByLabel("I reviewed the photo and its source rights").check();
 await expect(add).toBeDisabled();
 await panel.getByLabel("I reviewed for privacy and other restricted content.").check();await add.click();
 await expect(page.getByAltText("Selected image for slide 1")).toBeVisible();
 const recommended=page.getByRole("button",{name:"Use recommended photo layout for slide 1"});
 await expect(recommended).toBeVisible();
 await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("standard");
 await recommended.click();
 await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("landscape-detail-v1");
 await expect(page.getByLabel("Slide 1 headline",{exact:true})).toHaveValue("The heat pipe carries heat");
 await expect(page.getByAltText("Selected image for slide 1")).toBeVisible();
 expect(calls).toEqual([{action:"search",publicQuery:"laptop heat pipe",confirmedPublicQuery:true},{action:"preview",candidate:fixture},{action:"import",reviewToken:"fictional-browser-token",confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["heat pipe"],observedAction:[],faceStatus:"unknown"}]);
});
