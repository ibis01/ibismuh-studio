import {expect,test} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {createHash,randomBytes} from "node:crypto";

// Actual editor, authenticated routes, synthetic approved metadata only.
// No asset bytes, provider, render, media generation or external requests.
test("Story asset review prefers an unused comparable match without overriding manual repeats",async({page,request,baseURL})=>{
 test.setTimeout(180000);
 const u=new URL(baseURL??"http://localhost:3000");
 expect(["localhost","127.0.0.1"]).toContain(u.hostname);
 // Match the approved KB-DIR04A synthetic harness. Only load its DB URL
 // when absent; never copy provider credentials or other dotenv values.
 if(!process.env.DATABASE_URL){
  const env=await readFile(".env","utf8").catch(()=>"");
  const match=env.match(/^DATABASE_URL=(.*)$/m);if(match)process.env.DATABASE_URL=match[1].replace(/^"|"$/g,"");
 }
 expect(process.env.DATABASE_URL).toMatch(/^file:/);
 const marker="kb-rotation-"+randomBytes(8).toString("hex"),email=marker+"@fixture.test",password=randomBytes(24).toString("hex");
 const r=await request.post("/api/auth/register",{data:{name:"Fictional",email,password}});expect(r.status()).toBe(201);
 const cookie=r.headers()["set-cookie"].split(";")[0],headers={cookie},body=await r.json();
 if(body.verification?.url){const v=new URL(body.verification.url,u);expect(v.origin).toBe(u.origin);await request.get(v.href,{maxRedirects:0});}
 const {db}=await import("../src/lib/db"),{buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt"),{localNarrationIdentity,localNarrationTextHash}=await import("../src/lib/ibismuh/providers/story-local-tts");
 try{
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
  const title="Fictional comparable rotation "+marker,voice="piper:en_US-joe-medium",narration=["The kettle is boiling while a careful worker records a fictional temperature.","The kettle is boiling slowly."];
  const p=await request.post("/api/projects",{headers,data:{lane:"story",title,topic:"tea",voice,contentPolicy:"standard",scenes:narration.map(n=>({narration:n}))}});
  expect(p.status()).toBe(201);const projectId=(await p.json()).project.id;
  const identity=localNarrationIdentity(voice);if(!identity)throw Error("Fixture voice missing");
  const sourceHash=createHash("sha256").update("fictional receipt only").digest("hex"),durationMs=5000;
  const a=await db.assetRecord.create({data:{projectId,organizationId:org,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:identity.provider,storageKey:"fixture-only/no-audio.wav",contentHash:sourceHash,durationMs,license:"Fictional synthetic metadata only",bytes:100}});
  const receipt=buildAudioReceipt({sourceHash,narrationTextHash:localNarrationTextHash(narration.join("\n\n")),durationMs,sampleRate:identity.sampleRate,channels:1,sentenceSpans:[{id:"s1",startMs:0,endMs:1000},{id:"s2",startMs:1000,endMs:5000}],normalization:{applied:false},provider:identity.provider,model:identity.model});
  await db.audioReceiptRecord.create({data:{projectId,organizationId:org,sourceHash,durationMs,sampleRate:receipt.sampleRate,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:a.id}});
  const still=async(suffix:string,hash:string)=>db.mediaAsset.create({data:{id:marker+"-"+suffix,organizationId:org,kind:"image",sourceKind:"stock",provider:"fictional-fixture",providerAssetId:marker+"-"+suffix,sourcePageUrl:"https://example.test/"+suffix,storageKey:"fixture-only/no-"+suffix+".png",contentHash:hash.repeat(64),bytes:100,width:1280,height:720,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",rightsStatus:"approved",verificationStatus:"pass",requestJson:JSON.stringify({subject:["kettle"],action:["boiling"],faceStatus:"none",safetyFlags:[]})}});
  const repeat=await still("a-repeat","b"),fresh=await still("b-fresh","c");
  const planned=await request.post(`/api/projects/${projectId}/plan`,{headers});expect(planned.status(),await planned.text()).toBe(201);
  const rev=(await planned.json()).planRevision,endpoint=`/api/projects/${projectId}/story-assets`;
  const [sceneA,sceneB]=rev.laneScenes;expect(sceneA&&sceneB).toBeTruthy();
  const selected=await request.post(endpoint,{headers,data:{action:"approve",sceneId:sceneA.id,assetId:repeat.id}});expect(selected.status(),await selected.text()).toBe(200);
  const before=await db.studioProject.findUniqueOrThrow({where:{id:projectId}}),events=await db.studioEvent.count({where:{projectId}});
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());if(url.origin!==u.origin)return route.abort();
   if(url.pathname.startsWith("/api/media-assets/"))return route.fulfill({status:404,body:"Fictional metadata only"});
   return route.continue();
  });
  await page.context().addCookies([{name:"ibismuh_session",value:cookie.slice("ibismuh_session=".length),url:u.origin}]);await page.goto("/studio");
  await page.getByLabel("Open project "+title).click();await page.getByRole("tab",{name:"Lane editor"}).click();
  const scenes=page.getByRole("listbox",{name:"Scenes"}).getByRole("option");await scenes.nth(1).click();
  const candidates=page.locator('img[alt^="candidate "]');
  await expect(candidates.first()).toHaveAttribute("alt","candidate "+fresh.id);
  await expect(page.getByText("already chosen for another scene — may be an intentional repeat",{exact:false})).toBeVisible();
  expect(await db.studioProject.findUniqueOrThrow({where:{id:projectId}})).toEqual(before);
  expect(await db.studioEvent.count({where:{projectId}})).toBe(events);
  // Explicitly choose the reused source in the actual editor; ranking is not approval.
  const repeatedCard=page.getByAltText("candidate "+repeat.id).locator("xpath=../..");
  const approval=page.waitForResponse(q=>q.url().endsWith(endpoint)&&q.request().method()==="POST");
  await repeatedCard.getByRole("button",{name:"Approve",exact:true}).click();expect((await approval).status()).toBe(200);
  const get=await request.get(endpoint,{headers});expect(get.status()).toBe(200);
  const review=(await get.json()).scenes.find((x:{sceneId:string})=>x.sceneId===sceneB.id);
  expect(review.selection).toEqual(expect.objectContaining({assetId:repeat.id,status:"approved"}));
  await page.setViewportSize({width:390,height:844});await expect(page.getByAltText("candidate "+repeat.id)).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await db.job.count({where:{organizationId:org}})).toBe(0);
  expect(await db.renderJob.count({where:{projectId}})).toBe(0);
  expect(await db.usageRecord.count({where:{organizationId:org}})).toBe(0);
  expect(await db.spendReservation.count({where:{organizationId:org}})).toBe(0);
 }finally{await request.post("/api/account/delete",{headers,data:{confirm:"DELETE"}});}
});
