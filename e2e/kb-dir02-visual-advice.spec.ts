import { expect,test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";

// Synthetic catalog + measured-receipt metadata only. The normal compiler,
// editor, authenticated advice route and decisions are real. No PCM or
// stock clip is synthesized, downloaded, loaded, or asserted to be verified.
test("Scene Story source evidence is optional, revision-bound and creator-controlled",async({page,request,baseURL})=>{
  test.setTimeout(180000);
  const email="kb-dir02-"+Date.now()+"@fixture.test",password=randomBytes(24).toString("hex");
  const r=await request.post("/api/auth/register",{data:{name:"Fictional",email,password}});
  expect(r.status()).toBe(201);
  const cookie=r.headers()["set-cookie"].split(";")[0];
  const body=await r.json();if(body.verification?.url)await request.get(body.verification.url);
  const headers={cookie};
  const env=await readFile(".env","utf8").catch(()=>"");
  for(const line of env.split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
  const {db}=await import("../src/lib/db");
  const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
  const {localNarrationTextHash,localNarrationIdentity}=await import("../src/lib/ibismuh/providers/story-local-tts");
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
  const title="Fictional visual advice "+Date.now(),voice="piper:en_US-joe-medium";
  const narration=["The kettle is boiling.","A volunteer records inventory labels beside a shelf."];
  const p=await request.post("/api/projects",{headers,data:{lane:"story",title,topic:"tea",voice,contentPolicy:"standard",scenes:narration.map(n=>({narration:n}))}});
  expect(p.status()).toBe(201);
  const projectId=(await p.json()).project.id;
  const identity=localNarrationIdentity(voice);if(!identity)throw Error("local fixture voice missing");
  const sourceHash=createHash("sha256").update("synthetic measured metadata fixture only").digest("hex"),durationMs=8000;
  const a=await db.assetRecord.create({data:{projectId,organizationId:org,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:identity.provider,storageKey:"fixture-only/no-audio.wav",contentHash:sourceHash,durationMs,license:"Fictional test metadata only",bytes:100}});
  const receipt=buildAudioReceipt({sourceHash,narrationTextHash:localNarrationTextHash(narration.join("\n\n")),durationMs,sampleRate:identity.sampleRate,channels:1,sentenceSpans:[{id:"s1",startMs:0,endMs:4000},{id:"s2",startMs:4000,endMs:8000}],normalization:{applied:false},provider:identity.provider,model:identity.model});
  await db.audioReceiptRecord.create({data:{projectId,organizationId:org,sourceHash,durationMs,sampleRate:receipt.sampleRate,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:a.id}});
  const clip=await db.mediaAsset.create({data:{organizationId:org,kind:"video",sourceKind:"stock",provider:"fictional-fixture",providerAssetId:email,sourcePageUrl:"https://example.test/fixture",storageKey:"fixture-only/no-media.mp4",contentHash:"a".repeat(64),bytes:100,width:1280,height:720,durationMs:5000,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",rightsStatus:"approved",verificationStatus:"pass",verificationJson:JSON.stringify({audioStreams:0}),requestJson:JSON.stringify({storyMutedVideo:true,subject:["kettle"],action:["boiling"],faceStatus:"none",safetyFlags:[]})}});
  try{
    const plan=await request.post(`/api/projects/${projectId}/plan`,{headers});
    expect(plan.status(),await plan.text()).toBe(201);
    const revision=(await plan.json()).planRevision;
    expect(revision.plan.narration.source).toBe("sentence-timestamps");
    const endpoint=`/api/projects/${projectId}/story-assets`;
    const get=async()=>{const result=await request.get(endpoint,{headers});expect(result.status(),await result.text()).toBe(200);return result.json();};
    const old=await get();expect(old.reviewFingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(old.scenes[0].match.candidates[0].asset.id).toBe(clip.id);
    const url=(ref:string,stamp=old.reviewFingerprint)=>endpoint+"?"+new URLSearchParams({advice:"1",sceneRef:ref,expectedPlanRevisionId:revision.id,expectedPlanFingerprint:revision.fingerprint,expectedReviewFingerprint:stamp});
    const before=await db.studioProject.findUniqueOrThrow({where:{id:projectId}});
    const eventCount=await db.studioEvent.count({where:{projectId}});
    const response=await request.get(url(revision.laneScenes[0].id),{headers});
    expect(response.status(),await response.text()).toBe(200);
    const advice=await response.json();
    expect(advice.advice.candidates[0]).toMatchObject({assetId:clip.id,evidence:"stock-motion-observation",subjectPhrases:["kettle"],actionPhrases:["boiling"],requiredDurationMs:4000});
    expect(await db.studioProject.findUniqueOrThrow({where:{id:projectId}})).toEqual(before);
    expect(await db.studioEvent.count({where:{projectId}})).toBe(eventCount);
    expect(await db.renderJob.count({where:{projectId}})).toBe(0);
    expect(await db.job.count({where:{organizationId:org}})).toBe(0);
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(JSON.stringify(advice)).not.toContain("fixture-only");
    const bad=await request.get(url(revision.laneScenes[0].id,"0".repeat(64)),{headers});expect(bad.status()).toBe(409);
    expect((await request.get(endpoint+"?advice=1",{headers})).status()).toBe(400);
    expect((await request.get(url("missing-scene"),{headers})).status()).toBe(404);
    expect((await request.get(url(revision.laneScenes[0].id).replace(revision.fingerprint,"0".repeat(64)),{headers})).status()).toBe(409);
    const foreign=await request.post("/api/auth/register",{data:{name:"Foreign fixture",email:"other-"+email,password}});expect(foreign.status()).toBe(201);
    const foreignCookie=foreign.headers()["set-cookie"].split(";")[0];
    try{expect((await request.get(url(revision.laneScenes[0].id),{headers:{cookie:foreignCookie}})).status()).toBe(404);}
    finally{await request.post("/api/account/delete",{headers:{cookie:foreignCookie},data:{confirm:"DELETE"}});}
    // Existing preview card might request its ordinary thumbnail metadata;
    // intercept that synthetic URL, then assert advice makes no such request.
    let mediaRequests=0;
    await page.route("**/api/media-assets/**",route=>{mediaRequests++;return route.fulfill({status:404,body:"Fictional metadata-only fixture"});});
    await page.context().addCookies([{name:"ibismuh_session",value:cookie.slice("ibismuh_session=".length),url:baseURL??"http://localhost:3000"}]);
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/studio");
    await page.getByLabel("Open project "+title).click();
    await page.getByRole("tab",{name:"Lane editor"}).click();
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").first().click();
    const review=page.getByRole("button",{name:"Review visual evidence"});
    await expect(review).toBeEnabled();
    await expect(page.getByLabel("candidate "+clip.id)).toBeVisible();
    const requestsBefore=mediaRequests;
    await review.click();
    await expect(page.getByText("Optional stock motion review · "+clip.id,{exact:true})).toBeVisible();
    expect(mediaRequests).toBe(requestsBefore);
    await page.screenshot({path:test.info().outputPath("desktop-advice.png"),fullPage:true});
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").nth(1).click();
    await expect(page.getByText("Optional stock motion review · "+clip.id)).toBeHidden();
    await review.click();
    await expect(page.getByText("Manual review only · "+clip.id,{exact:true})).toBeVisible();
    await page.setViewportSize({width:390,height:844});
    await review.scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({path:test.info().outputPath("mobile-advice.png"),fullPage:true});
    await db.mediaAsset.update({where:{id:clip.id},data:{rightsStatus:"rejected"}});
    await review.click();await expect(page.getByRole("alert").filter({hasText:"Visual review changed"})).toBeVisible();
    await page.getByRole("button",{name:"Refresh library review"}).click();
    await expect(review).toBeEnabled();await review.click();
    await expect(page.getByText("No existing catalog match.",{exact:false})).toBeVisible();
    expect((await request.get(url(revision.laneScenes[0].id),{headers})).status()).toBe(409);
    await db.mediaAsset.update({where:{id:clip.id},data:{rightsStatus:"approved"}});
    await page.getByRole("button",{name:"Refresh library review"}).click();
    await expect(page.getByRole("button",{name:"Approve",exact:true})).toBeEnabled();
    await page.getByRole("button",{name:"Approve",exact:true}).click();
    await expect(review).toBeEnabled();await review.click();
    await expect(page.getByText("Existing creator choice or render lock preserved.",{exact:false})).toBeVisible();
    const approved=await get();expect(approved.scenes[1].selection.status).toBe("approved");
    // Even when a prior approval is preserved, a new exact revision or
    // deleted source requires a new review snapshot.
    const second=await request.post(`/api/projects/${projectId}/plan`,{headers});
    expect(second.status(),await second.text()).toBe(201);
    expect((await request.get(url(revision.laneScenes[1].id,approved.reviewFingerprint),{headers})).status()).toBe(409);
  }finally{await request.post("/api/account/delete",{headers,data:{confirm:"DELETE"}});}
});
