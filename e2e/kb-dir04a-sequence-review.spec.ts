import {expect,test} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {createHash,randomBytes} from "node:crypto";

// Synthetic receipt/catalog metadata only. No audio, images or stock
// bytes, renderer or provider are used by the actual editor/route proof.
test("Story sequence review is measured, private, advisory and revision-bound",async({page,request,baseURL})=>{
  test.setTimeout(180000);
  const email="kb-dir04a-"+Date.now()+"@fixture.test",password=randomBytes(24).toString("hex");
  const r=await request.post("/api/auth/register",{data:{name:"Fictional",email,password}});
  expect(r.status()).toBe(201);
  const cookie=r.headers()["set-cookie"].split(";")[0],headers={cookie};
  const body=await r.json();if(body.verification?.url)await request.get(body.verification.url,{maxRedirects:0});
  // Disposable test-server configuration, as in the existing KB-DIR02 fixture.
  const env=await readFile(".env","utf8").catch(()=>"");
  for(const line of env.split(/\r?\n/)){const m=line.match(/^([A-Z0-9_]+)=(.*)$/);if(m&&!process.env[m[1]])process.env[m[1]]=m[2].replace(/^"|"$/g,"");}
  const {db}=await import("../src/lib/db");
  const {buildAudioReceipt,serializeAudioReceipt}=await import("../src/lib/ibismuh/audio-receipt");
  const {localNarrationTextHash,localNarrationIdentity}=await import("../src/lib/ibismuh/providers/story-local-tts");
  const user=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=user.memberships[0].organizationId;
  const title="Fictional sequence "+Date.now(),voice="piper:en_US-joe-medium";
  const narration=["The kettle is boiling while a careful worker records a fictional temperature.","The kettle is boiling slowly."];
  const p=await request.post("/api/projects",{headers,data:{lane:"story",title,topic:"tea",voice,contentPolicy:"standard",scenes:narration.map(n=>({narration:n}))}});
  expect(p.status()).toBe(201);
  const projectId=(await p.json()).project.id;
  try{
    const identity=localNarrationIdentity(voice);if(!identity)throw Error("local fixture voice missing");
    const sourceHash=createHash("sha256").update("fictional sequence receipt only").digest("hex"),durationMs=5000;
    const a=await db.assetRecord.create({data:{projectId,organizationId:org,assetId:"narration-audio",kind:"audio",sourceKind:"generated",provider:identity.provider,storageKey:"fixture-only/no-audio.wav",contentHash:sourceHash,durationMs,license:"Fictional synthetic metadata only",bytes:100}});
    const receipt=buildAudioReceipt({sourceHash,narrationTextHash:localNarrationTextHash(narration.join("\n\n")),durationMs,sampleRate:identity.sampleRate,channels:1,
      sentenceSpans:[{id:"s1",startMs:0,endMs:1000},{id:"s2",startMs:1000,endMs:5000}],normalization:{applied:false},provider:identity.provider,model:identity.model});
    await db.audioReceiptRecord.create({data:{projectId,organizationId:org,sourceHash,durationMs,sampleRate:receipt.sampleRate,channels:1,receiptJson:serializeAudioReceipt(receipt),narrationAssetId:a.id}});
    const still=await db.mediaAsset.create({data:{organizationId:org,kind:"image",sourceKind:"stock",provider:"fictional-fixture",providerAssetId:email,
      sourcePageUrl:"https://example.test/fictional",storageKey:"fixture-only/no-media.png",contentHash:"b".repeat(64),bytes:100,width:1280,height:720,
      licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",rightsStatus:"approved",verificationStatus:"pass",
      requestJson:JSON.stringify({subject:["kettle"],action:["boiling"],faceStatus:"none",safetyFlags:[]})}});
    const plan=await request.post(`/api/projects/${projectId}/plan`,{headers});
    expect(plan.status(),await plan.text()).toBe(201);
    const rev=(await plan.json()).planRevision;
    const endpoint=`/api/projects/${projectId}/story-assets`;
    const get=async()=>{const q=await request.get(endpoint,{headers});expect(q.status(),await q.text()).toBe(200);return q.json();};
    for(const scene of rev.laneScenes){
      const picked=await request.post(endpoint,{headers,data:{action:"approve",sceneId:scene.id,assetId:still.id}});
      expect(picked.status(),await picked.text()).toBe(200);
    }
    const fresh=await get(),url=(stamp=fresh.reviewFingerprint)=>endpoint+"?"+new URLSearchParams({sequenceReview:"1",expectedPlanRevisionId:rev.id,expectedPlanFingerprint:rev.fingerprint,expectedReviewFingerprint:stamp});
    const before=await db.studioProject.findUniqueOrThrow({where:{id:projectId}}),events=await db.studioEvent.count({where:{projectId}});
    const response=await request.get(url(),{headers});
    expect(response.status(),await response.text()).toBe(200);
    const report=await response.json();
    expect(report.sequenceReview.captionScenesChecked).toBe(2);
    expect(report.sequenceReview.selectedScenesChecked).toBe(2);
    expect(report.sequenceReview.flags).toEqual(expect.arrayContaining([expect.objectContaining({kind:"dense-caption",sceneNumber:1}),expect.objectContaining({kind:"adjacent-source-reuse",sceneNumber:2,previousSceneNumber:1})]));
    expect(response.headers()["cache-control"]).toBe("private, no-store");
    expect(JSON.stringify(report)).not.toContain("fixture-only");
    expect(JSON.stringify(report)).not.toContain(still.contentHash);
    expect(await db.studioProject.findUniqueOrThrow({where:{id:projectId}})).toEqual(before);
    expect(await db.studioEvent.count({where:{projectId}})).toBe(events);
    expect(await db.renderJob.count({where:{projectId}})).toBe(0);
    expect(await db.job.count({where:{organizationId:org}})).toBe(0);
    expect((await request.get(url("0".repeat(64)),{headers})).status()).toBe(409);
    expect((await request.get(endpoint+"?sequenceReview=1",{headers})).status()).toBe(400);
    const foreign=await request.post("/api/auth/register",{data:{name:"Foreign",email:"other-"+email,password}});expect(foreign.status()).toBe(201);
    const foreignCookie=foreign.headers()["set-cookie"].split(";")[0];
    try{expect((await request.get(url(),{headers:{cookie:foreignCookie}})).status()).toBe(404);}
    finally{await request.post("/api/account/delete",{headers:{cookie:foreignCookie},data:{confirm:"DELETE"}});}
    await db.membership.updateMany({where:{userId:user.id,organizationId:org},data:{role:"viewer"}});
    try{expect((await request.get(url(),{headers})).status()).toBe(403);}
    finally{await db.membership.updateMany({where:{userId:user.id,organizationId:org},data:{role:user.memberships[0].role}});}

    let mediaRequests=0;
    await page.route("**/api/media-assets/**",route=>{mediaRequests++;return route.fulfill({status:404,body:"Fictional metadata only"});});
    await page.context().addCookies([{name:"ibismuh_session",value:cookie.slice("ibismuh_session=".length),url:baseURL??"http://localhost:3000"}]);
    await page.setViewportSize({width:1440,height:900});
    await page.goto("/studio");
    await page.getByLabel("Open project "+title).click();
    await page.getByRole("tab",{name:"Lane editor"}).click();
    await page.getByRole("listbox",{name:"Scenes"}).getByRole("option").first().click();
    const review=page.getByRole("button",{name:"Review story sequence"});await expect(review).toBeEnabled();
    await expect(page.getByAltText("candidate "+still.id)).toBeVisible();
    await expect.poll(()=>mediaRequests).toBeGreaterThan(0);
    const priorRequests=mediaRequests;
    await review.click();
    await expect(page.getByText("Scene 1, cue 1: Dense caption",{exact:false})).toBeVisible();
    await expect(page.getByText("Scenes 1 and 2: same current catalog checksum.",{exact:false})).toBeVisible();
    expect(mediaRequests).toBe(priorRequests);
    await page.screenshot({path:test.info().outputPath("desktop-sequence.png"),fullPage:true});
    await page.setViewportSize({width:390,height:844});
    await review.scrollIntoViewIfNeeded();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.screenshot({path:test.info().outputPath("mobile-sequence.png"),fullPage:true});
    await db.mediaAsset.update({where:{id:still.id},data:{rightsStatus:"rejected"}});
    await review.click();
    await expect(page.getByRole("alert").filter({hasText:"Visual review changed"})).toBeVisible();
    await expect(page.getByText("Scenes 1 and 2: same current catalog checksum.",{exact:false})).toBeHidden();
    await page.getByRole("button",{name:"Refresh library review"}).click();await expect(review).toBeEnabled();await review.click();
    await expect(page.getByText("Current catalog selection coverage: 0/2 scenes.",{exact:false})).toBeVisible();
    const recompiled=await request.post(`/api/projects/${projectId}/plan`,{headers});expect(recompiled.status()).toBe(201);
    expect((await request.get(url(),{headers})).status()).toBe(409);
  }finally{await request.post("/api/account/delete",{headers,data:{confirm:"DELETE"}});}
});
