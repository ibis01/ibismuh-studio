// Actual canonical creator review in Chromium. The only image is an
// explicitly scoped synthetic stock fixture; no provider or render.
import {expect,test} from "@playwright/test";
import {randomUUID,createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import sharp from "sharp";
import type {AuthoredSlideDirectionDraft} from "../src/lib/ibismuh/authored-slide-direction-contract";
import type {PersonalCreationInput,PersonalCreationReceipt} from "../src/lib/ibismuh/personal-creation-draft-contract";

const direction="/api/videos/authored-slides/direction",advice=direction+"/advice";
const script=[
  "The fictional bridge has steel supports beneath a walking path, and the creator describes it in this lesson.",
  "The steel supports connect the bridge path to its base in this supplied example.",
  "First check the bridge; next mark the supports; finally review the path.",
  "A workshop contains a wooden scale model arranged on a small bench alongside a supplied plan.",
  "The bridge has no steel supports in the alternate fictional example, which is described only for comparison.",
  "A diagram shows a different shape with a green square drawn at its left edge.",
  "An imaginary ruler is placed next to the diagram while the creator discusses checking the outline.",
  "The lesson asks beginners to examine the supplied descriptions closely and discuss their differences in class.",
  "Finally the creator reminds viewers to review this source passage before drawing any factual conclusions."
].join(" ");

test("Director visual treatment is explicit metadata advice, never a selected or saved composition",async({page},info)=>{
  test.setTimeout(180000);
  const id=randomUUID(),email="sl02f-"+id+"@ibismuh.test",password=id+"Aa1!";
  const registered=await page.request.post("/api/auth/register",{data:{name:"Visual review fixture",email,password}});
  expect(registered.status()).toBe(201);
  const registration=await registered.json();if(registration.verification?.url)await page.request.get(registration.verification.url);
  // Resolve same private fixture database as the actual harness, as KB02
  // does. Never expose environment contents or raw storage keys to page.
  const env=await readFile(".env","utf8").catch(()=>"");
  for(const line of env.split(/\r?\n/)){const match=line.match(/^([A-Z0-9_]+)=(.*)$/);if(match&&!process.env[match[1]])process.env[match[1]]=match[2].replace(/^"|"$/g,"");}
  const {db}=await import("../src/lib/db"),storage=await import("../src/lib/ibismuh/storage");
  const actor=await db.user.findUniqueOrThrow({where:{email},include:{memberships:true}}),org=actor.memberships[0].organizationId;
  const key="e2e/sl02f/"+id+".png";
  const png=await sharp({create:{width:97,height:60,channels:3,background:"#168b9c"}}).png().toBuffer();
  const hash=createHash("sha256").update(png).digest("hex");
  let adviceRequests=0,assetRequests=0,modelRequests=0,externalRequests=0;
  page.on("request",request=>{const path=new URL(request.url()).pathname;if(path===advice)adviceRequests++;if(path.startsWith("/api/media-assets/"))assetRequests++;if(path===direction+"/model")modelRequests++;});
  // Block non-loopback browser requests. No external asset or model call.
  await page.route("**/*",route=>{const u=new URL(route.request().url());if(!["localhost","127.0.0.1","::1"].includes(u.hostname)&&["http:","https:"].includes(u.protocol)){externalRequests++;return route.abort();}return route.continue();});
  await page.route("**/api/music**",route=>route.fulfill({json:{tracks:[]}}));
  try{
    await storage.put(key,png,{system:true});
    const asset=await db.mediaAsset.create({data:{organizationId:org,videoId:null,kind:"image",sourceKind:"stock",provider:"sl02f-fictional-fixture",providerAssetId:id,sourcePageUrl:"https://example.test/sl02f",storageKey:key,contentHash:hash,bytes:png.length,width:97,height:60,licenseLabel:"CC0-1.0",licenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",attributionText:"Synthetic original test raster",rightsStatus:"approved",verificationStatus:"pass",verificationJson:"{}",requestJson:JSON.stringify({subject:["bridge","steel","supports"],faceStatus:"none",safetyFlags:[]})}});
    const counts=async()=>Promise.all([db.video.count({where:{organizationId:org}}),db.job.count({where:{organizationId:org}}),db.usageRecord.count({where:{organizationId:org}}),db.spendReservation.count({where:{organizationId:org}})]);
    const before=await counts();
    await page.goto("/#/create");
    await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
    await page.getByLabel("Open Creative Director").click();
    await page.getByLabel("Authored deck title").fill("Fictional bridge review");
    await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
    await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
    await page.getByLabel("Director audience").fill("Beginner students");
    await page.getByLabel("Director source script").fill(script);
    const draftResponse=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
    await page.getByLabel("Draft storyboard direction").click();
    const response=await draftResponse;expect(response.ok()).toBe(true);
    const draft=(await response.json()).draft as AuthoredSlideDirectionDraft;
    await expect(page.getByLabel("Director storyboard review")).toBeVisible();
    expect(draft.rows.map(r=>r.narration).join(" ")).toBe(script);
    expect(adviceRequests).toBe(0);expect(assetRequests).toBe(0);
    const firstIndex=draft.rows.findIndex(r=>r.candidates.some(c=>c.asset.assetId===asset.id)&&r.narration.includes("steel")&&!/\bno\b/i.test(r.narration));
    expect(firstIndex).toBeGreaterThanOrEqual(0);
    const select=page.getByLabel(`Select director image ${asset.id} for scene ${firstIndex+1}`);
    await expect(select).toHaveAttribute("aria-pressed","false");
    await page.clock.install();
    const adviceResponse=page.waitForResponse(r=>r.url().endsWith(advice)&&r.request().method()==="POST");
    await page.getByLabel("Review visual treatment").click();
    const reviewed=await adviceResponse;expect(reviewed.ok()).toBe(true);
    const overlay=(await reviewed.json()).advice;
    expect(overlay.draftFingerprint).toBe(draft.draftFingerprint);
    expect(adviceRequests).toBe(1);
    await expect(page.getByLabel(`Visual advice for scene ${firstIndex+1}`)).toContainText("Review a possible photo");
    await expect(page.getByText("Suggested treatment: Keep the ordered steps")).toBeVisible();
    await expect(select).toHaveAttribute("aria-pressed","false");
    expect(assetRequests).toBe(0);expect(modelRequests).toBe(0);expect(await counts()).toEqual(before);
    const repeatedIndex=draft.rows.findIndex((r,i)=>i>0&&r.candidates.length===1&&draft.rows[i-1].candidates.length===1&&r.candidates[0].asset.assetId===draft.rows[i-1].candidates[0].asset.assetId&&overlay.rows[i].recommendation==="review-photo"&&overlay.rows[i-1].recommendation==="review-photo");
    expect(repeatedIndex).toBeGreaterThan(0);
    const sequenceCard=page.getByLabel(`Visual advice for scene ${repeatedIndex+1}`),sequenceNote=sequenceCard.getByText("Sequence review:",{exact:true});
    await expect(sequenceNote).toBeVisible();
    const sequenceLock=page.getByLabel(`Lock director scene ${repeatedIndex+1}`);await sequenceLock.click();await expect(sequenceNote).toHaveCount(0);await sequenceLock.click();await expect(sequenceNote).toBeVisible();
    const repeatedSelect=page.getByLabel(`Select director image ${asset.id} for scene ${repeatedIndex+1}`);await expect(repeatedSelect).toHaveAttribute("aria-pressed","false");await repeatedSelect.click();await expect(sequenceNote).toHaveCount(0);await repeatedSelect.click();await expect(sequenceNote).toBeVisible();expect(assetRequests).toBe(0);expect(await counts()).toEqual(before);
    await page.getByLabel(`Inspect director photos for scene ${firstIndex+1}`).click();
    const image=select.getByAltText("Eligible library candidate");
    await expect.poll(()=>image.evaluate((el:HTMLImageElement)=>el.complete&&el.naturalWidth)).toBe(97);
    expect(assetRequests).toBeGreaterThan(0);
    await expect(select).toHaveAttribute("aria-pressed","false");
    await select.click();await expect(select).toHaveAttribute("aria-pressed","true");
    await select.click();await expect(select).toHaveAttribute("aria-pressed","false");
    await page.setViewportSize({width:390,height:844});
    const card=page.getByLabel(`Visual advice for scene ${firstIndex+1}`);await card.scrollIntoViewIfNeeded();
    expect(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    await page.screenshot({path:info.outputPath("sl02f-visual-advice-mobile.png")});
    await page.setViewportSize({width:1440,height:900});await card.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath("sl02f-visual-advice-desktop.png")});
    await page.getByLabel("Director audience").fill("Different audience");await expect(page.getByLabel("Review visual treatment")).toBeDisabled();await expect(card).toHaveCount(0);
    await page.getByLabel("Director audience").fill("Beginner students");
    await page.clock.fastForward(61000);
    await expect(page.getByText("Visual advice expired. Refresh to recheck current catalog metadata.")).toBeVisible();
    await expect(card).toHaveCount(0);expect(adviceRequests).toBe(1);
    const refresh=page.waitForResponse(r=>r.url().endsWith(advice)&&r.request().method()==="POST");await page.getByLabel("Review visual treatment").click();expect((await refresh).ok()).toBe(true);
    const editorialRoute=direction+"/editorial-review";
    const inspected=page.waitForResponse(r=>r.url().endsWith(editorialRoute)&&r.request().method()==="POST");await page.getByRole("button",{name:"Inspect editorial plan"}).click();expect((await inspected).ok()).toBe(true);
    await expect(page.getByLabel("Editorial observations")).toContainText("source words preserved");
    const scene=page.getByLabel(`Director scene ${firstIndex+1}`),altLabel=`Alternate preview for scene ${firstIndex+1}`,preview=page.getByLabel(altLabel);
    const regenerateButton=page.getByLabel(`Regenerate director scene ${firstIndex+1}`),lock=page.getByLabel(`Lock director scene ${firstIndex+1}`);
    await lock.click();await expect(lock).toHaveAttribute("aria-pressed","true");await expect(regenerateButton).toBeDisabled();await lock.click();
    await select.click();await expect(select).toHaveAttribute("aria-pressed","true");
    async function alternateFor(index:number){const regeneration=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");const comparison=page.waitForResponse(r=>r.url().endsWith(editorialRoute)&&r.request().method()==="POST");await page.getByLabel(`Regenerate director scene ${index+1}`).click();const response=await regeneration;expect(response.ok()).toBe(true);expect((await comparison).ok()).toBe(true);return (await response.json()).draft as AuthoredSlideDirectionDraft;}
    const peerBefore=await Promise.all(draft.rows.map((_,i)=>page.getByLabel(`Director scene ${i+1}`).locator("h5").first().textContent()));
    const next=await alternateFor(firstIndex);expect(next.rows.filter((_,i)=>i!==firstIndex)).toEqual(draft.rows.filter((_,i)=>i!==firstIndex));expect(next.rows.map(r=>r.narration)).toEqual(draft.rows.map(r=>r.narration));expect(next.rows.map(r=>r.durationMs)).toEqual(draft.rows.map(r=>r.durationMs));
    await expect(preview).toBeVisible();await expect(scene.locator("h5").first()).toHaveText(draft.rows[firstIndex].headline);await expect(select).toHaveAttribute("aria-pressed","true");await expect(preview).toContainText("Your selected image is retained");await expect(page.getByLabel("Apply director storyboard")).toBeDisabled();
    await page.setViewportSize({width:390,height:844});await preview.scrollIntoViewIfNeeded();expect(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);await page.screenshot({path:info.outputPath("sl02g-alternate-preview-mobile.png")});
    await preview.getByRole("button",{name:"Keep current"}).click();await expect(preview).toHaveCount(0);await expect(scene.locator("h5").first()).toHaveText(draft.rows[firstIndex].headline);await expect(select).toHaveAttribute("aria-pressed","true");await expect(card).toBeVisible();await expect(page.getByLabel("Editorial observations")).toContainText("source words preserved");
    const acceptedAlternate=await alternateFor(firstIndex);await expect(preview).toBeVisible();
    // The accepted alternate persists the ruleDraft. Settle that exact write
    // before revoking the catalog below; otherwise the autosave rightfully
    // sanitizes the stale draft first and there is no editorial request to test.
    const personalDraftRoute="/api/videos/authored-slides/creation-draft";
    const acceptedSave=page.waitForResponse(r=>{
      if(new URL(r.url()).pathname!==personalDraftRoute||r.request().method()!=="PUT")return false;
      const body=r.request().postDataJSON() as {action?:string;draft?:PersonalCreationInput};
      return body.action==="save"&&body.draft?.director?.ruleDraft?.draftFingerprint===acceptedAlternate.draftFingerprint;
    });
    const useResponse=page.waitForResponse(r=>r.url().endsWith(editorialRoute)&&r.request().method()==="POST");await preview.getByRole("button",{name:"Use alternate"}).click();expect((await useResponse).ok()).toBe(true);await expect(preview).toHaveCount(0);await expect(scene.locator("h5").first()).toHaveText(next.rows[firstIndex].headline);await expect(select).toHaveAttribute("aria-pressed","true");await expect(card).toHaveCount(0);
    await page.clock.runFor(500); // real 400ms autosave debounce on installed browser clock
    const savedResponse=await acceptedSave;expect(savedResponse.status()).toBe(200);
    const savedReceipt=await savedResponse.json() as PersonalCreationReceipt;
    expect(savedReceipt.revision).not.toBeNull();expect(savedReceipt.warning).toBeNull();
    expect(savedReceipt.draft?.director.ruleDraft?.draftFingerprint).toBe(acceptedAlternate.draftFingerprint);
    const privateDraft=page.getByLabel("Private authored creation draft");
    await expect(privateDraft.getByText("Saved to your account",{exact:true})).toBeVisible();
    await expect(privateDraft.getByRole("status")).toHaveCount(0);
    for(const [i,row] of draft.rows.entries())if(i!==firstIndex)await expect(page.getByLabel(`Director scene ${i+1}`).locator("h5").first()).toHaveText(peerBefore[i]??row.headline);
    const stepsIndex=next.rows.findIndex(r=>r.layout==="steps");expect(stepsIndex).toBeGreaterThanOrEqual(0);await alternateFor(stepsIndex);const stepsPreview=page.getByLabel(`Alternate preview for scene ${stepsIndex+1}`);await expect(stepsPreview).toContainText("removes the numbered step layout");
    // A pending comparison is volatile and must not change the saved proposal.
    const stillSaved=await page.request.get(personalDraftRoute);expect(stillSaved.status()).toBe(200);
    const stillReceipt=await stillSaved.json() as PersonalCreationReceipt;
    expect(stillReceipt.revision).toBe(savedReceipt.revision);expect(stillReceipt.warning).toBeNull();
    expect(stillReceipt.draft?.director.ruleDraft?.draftFingerprint).toBe(acceptedAlternate.draftFingerprint);
    await expect(stepsPreview.getByRole("button",{name:"Use alternate"})).toBeEnabled();
    await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"rejected"}});
    const changed=page.waitForResponse(r=>r.url().endsWith(editorialRoute)&&r.request().method()==="POST");await stepsPreview.getByRole("button",{name:"Use alternate"}).click();expect((await changed).status()).toBe(409);
    await expect(page.getByRole("alert").filter({hasText:"Image catalog changed; direct a fresh draft"})).toBeVisible();await expect(stepsPreview).toHaveCount(0);
    await expect(page.getByLabel("Apply director storyboard")).toBeDisabled();await expect(page.getByLabel("Review visual treatment")).toBeDisabled();await expect(page.getByText("The current image catalog changed. Draft again before applying or reviewing photos.")).toBeVisible();
    await page.setViewportSize({width:1440,height:900});
    const freshResponse=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
    await page.getByLabel("Draft storyboard direction").click();
    const fresh=await freshResponse;expect(fresh.ok()).toBe(true);
    const newDraft=(await fresh.json()).draft as AuthoredSlideDirectionDraft;
    expect(newDraft.rows.every(r=>r.candidates.length===0)).toBe(true);
    await expect(page.getByLabel("Review visual treatment")).toBeEnabled();
    const freshReview=page.waitForResponse(r=>r.url().endsWith(advice)&&r.request().method()==="POST");
    await page.getByLabel("Review visual treatment").click();expect((await freshReview).ok()).toBe(true);
    await page.getByLabel("Apply director storyboard").click();
    for(const [i,row] of newDraft.rows.entries()){
      await expect(page.getByLabel(`Slide ${i+1} design`)).toHaveValue(row.layout);
      await expect(page.getByLabel(`Slide ${i+1} narration`)).toHaveValue(row.narration);
      await expect(page.getByLabel(`Slide ${i+1} duration seconds`)).toHaveValue(String(row.durationMs/1000));
    }
    // Existing creator fields only. Nothing is auto-selected, approved, or
    // saved by advice (including when the catalogue becomes stale).
    await expect(page.getByLabel("Director storyboard review")).toHaveCount(0);
    expect(await counts()).toEqual(before);expect(modelRequests).toBe(0);expect(externalRequests).toBe(0);
    // The separately explicit cinematic action composes only a reviewed photo;
    // ordinary Apply above is still unchanged. Save via the normal creator route.
    await db.mediaAsset.update({where:{id:asset.id},data:{rightsStatus:"approved"}});
    await page.getByLabel("Direct my video",{exact:true}).click();
    await page.getByLabel("Director source script").fill([
      "Steel holds the bridge up, so people can walk across the path.",
      "The path runs over a small stream in this model of a bridge.",
      "The base is wide enough to stand on the two banks safely.",
      "A small beam sits on top of the legs in this example.",
      "Look at the beam and the legs in the supplied model now.",
      "The legs pass the load to the base of the scale model.",
      "The base rests on the ground at both ends of the bridge.",
      "Review the path, legs and base to see how they fit together."
    ].join(" "));
    const filmResponse=page.waitForResponse(r=>r.url().endsWith(direction)&&r.request().method()==="POST");
    await page.getByLabel("Draft storyboard direction").click();const filmResult=await filmResponse;expect(filmResult.ok()).toBe(true);
    const film=(await filmResult.json()).draft as AuthoredSlideDirectionDraft;
    const photoIndex=film.rows.findIndex(r=>r.layout==="statement"&&r.headline.length<=44&&r.headline.split(/\s+/).every(w=>w.length<=12)&&r.candidates.some(c=>c.asset.assetId===asset.id));expect(photoIndex).toBeGreaterThanOrEqual(0);
    await expect(page.getByLabel("Apply cinematic storyboard")).toHaveCount(0);
    await page.getByLabel(`Inspect director photos for scene ${photoIndex+1}`).click();
    await expect(page.getByLabel(`Director scene ${photoIndex+1}`).getByAltText("Eligible library candidate")).toBeVisible();
    await page.getByLabel(`Select director image ${asset.id} for scene ${photoIndex+1}`).click();
    await page.getByLabel("Apply cinematic storyboard").click();
    await expect(page.getByLabel(`Slide ${photoIndex+1} photo presentation`)).toHaveValue("landscape-feature-v2");
    await expect(page.getByLabel("Cinematic dark captions")).toBeChecked();await expect(page.getByLabel("Balanced caption pacing")).toBeChecked();
    for(const [i,row] of film.rows.entries()){
      await expect(page.getByLabel(`Slide ${i+1} narration`)).toHaveValue(row.narration);
      await expect(page.getByLabel(`Slide ${i+1} duration seconds`)).toHaveValue(String(row.durationMs/1000));
    }
    await page.clock.runFor(600);
    await expect(privateDraft.getByText("Saved to your account",{exact:true})).toBeVisible();
    expect(await counts()).toEqual(before);
    const created=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
    await page.getByLabel("Create authored narrated deck").click();const savedFilm=await created;expect(savedFilm.status()).toBe(201);
    const {video}=await savedFilm.json();expect(video.authoredSlideDeck.version).toBe(9);expect(video.authoredSlideDeck.captionAppearance).toBe("cinema-dark-v1");
    expect(video.authoredSlideDeck.rows[photoIndex].presentation).toBe("landscape-feature-v2");expect(video.authoredSlideDeck.rows[photoIndex].image.assetId).toBe(asset.id);
    expect(video.authoredSlideDeck.rows.map((r:{narration:string})=>r.narration)).toEqual(film.rows.map(r=>r.narration));
    expect(video.hasVideo).toBe(false);expect(modelRequests).toBe(0);expect(externalRequests).toBe(0);
  }finally{
    await storage.remove(key).catch(()=>undefined);
    await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});
  }
});
