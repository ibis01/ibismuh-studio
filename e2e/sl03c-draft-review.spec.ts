import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

test("draft review explains blockers, focuses exact fields, and preserves saved versions", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const registration = await page.request.post("/api/auth/register", { data: { name: "Review fixture", email: `sl03c-${randomUUID()}@ibismuh.test`, password: randomUUID() + "Aa1!" } });
  expect(registration.status()).toBe(201);
  const account = await registration.json();
  if (account.verification?.url) await page.request.get(account.verification.url);
  await page.route("**/api/music**", route => route.fulfill({ json: { tracks: [] } }));
  try {
    await page.goto("/#/create");
    await page.locator("button[aria-pressed]").filter({ hasText: "Keynote slides" }).click();
    await page.getByLabel("Build authored silent deck").click();
    const sequence = page.getByLabel("Draft slide sequence");
    const summary = sequence.getByLabel("Draft review summary");
    const checks = (n:number) => sequence.getByLabel(`Slide ${n} draft checks`);
    const create = page.getByLabel("Create authored silent deck");
    await expect(summary).toContainText("0/3 slides clear");
    await expect(create).toBeDisabled();
    await summary.getByRole("button",{name:/Enter the deck title/}).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Authored deck title")).toBeFocused();
    await page.getByLabel("Authored deck title").fill("Draft review fixture");
    await page.getByLabel("Slide 1 design").selectOption("photo");
    await checks(1).getByRole("button",{name:/Enter a single-line headline/}).click();
    await expect(page.getByLabel("Slide 1 headline")).toBeFocused();
    await page.getByLabel("Slide 1 headline").fill("Fictional image");
    await checks(1).getByRole("button",{name:/Choose or upload a photo/}).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Choose image for slide 1")).toBeFocused();
    await page.getByLabel("Choose image for slide 1").click();
    const png = await sharp({ create: { width: 320, height: 180, channels: 3, background: "#0f766e" } }).png().toBuffer();
    await page.getByLabel("Slide 1 photo file").setInputFiles({name:"review-fixture.png",mimeType:"image/png",buffer:png});
    await page.getByLabel("Slide 1 photo creator").fill("Fictional original raster");
    await page.getByLabel("Slide 1 photo rights attestation").check();
    const upload = page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");
    await page.getByLabel("Upload photo for slide 1").click();
    expect((await upload).status()).toBe(201);
    await expect(checks(1)).toContainText("Fields complete");
    await page.getByLabel("Choose image for slide 1").click();
    await page.getByLabel("Slide 2 headline").fill("Process");
    await checks(2).getByRole("button",{name:/Enter step 2/}).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Slide 2 step 2")).toBeFocused();
    for(let i=1;i<=3;i++)await page.getByLabel(`Slide 2 step ${i}`).fill(`Step ${i}`);
    await expect(checks(2)).toContainText("Fields complete");
    await page.getByLabel("Slide 3 headline").fill("Comparison");
    await page.getByLabel("Slide 3 bar 1 label").fill("Small");
    await page.getByLabel("Slide 3 bar 2 label").fill("Large");
    await page.getByLabel("Slide 3 bar 1 value").fill("3");
    await page.getByLabel("Slide 3 bar 2 value").fill("100");
    await checks(3).getByRole("button",{name:/smallest value must be at least 4%/}).click();
    await expect(page.getByLabel("Slide 3 bar 1 value")).toBeFocused();
    await expect(create).toBeDisabled();
    // Actual correction: retain creator-supplied values by changing design
    // rather than silently changing the scale or fabricated data.
    await page.getByLabel("Slide 3 design").selectOption("statement");
    await page.getByLabel("Slide 2 design").selectOption("statement");
    await page.getByLabel("Slide 2 headline").fill("Repeated title");
    await page.getByLabel("Slide 3 headline").fill("Repeated title");
    await expect(checks(3)).toContainText("Review reminder:");
    await expect(summary).toContainText("3/3 slides clear · 1 reminder");
    await expect(create).toBeEnabled();
    const creation=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
    await create.click();
    const created=await creation;
    expect(created.status()).toBe(201);
    const original=(await created.json()).video;
    expect(original.hasVideo).toBe(false);
    await page.getByLabel("Edit current deck").click();
    await expect(checks(3)).toContainText("Review reminder:");
    await expect(page.getByLabel("Save new deck version")).toBeDisabled();
    await page.getByLabel("Slide 3 headline").fill("");
    await expect(checks(3)).toContainText("1 correction needed");
    await expect(page.getByLabel("Save new deck version")).toBeDisabled();
    for(const width of [1440,768,390,320]){
      await page.setViewportSize({width,height:844});
      await sequence.scrollIntoViewIfNeeded();
      const g=await sequence.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth}));
      expect(g.scroll,`Review overflow at ${width}px`).toBeLessThanOrEqual(g.width+1);
      await page.screenshot({path:test.info().outputPath(`draft-review-${width}.png`)});
    }
    await checks(3).getByRole("button",{name:/Enter a single-line headline/}).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Slide 3 headline")).toBeFocused();
    await page.getByLabel("Slide 3 headline").fill("Corrected ending");
    await expect(checks(3)).not.toContainText("Review reminder:");
    await expect(summary).toContainText("3/3 slides clear");
    await expect(page.getByLabel("Save new deck version")).toBeEnabled();
    const revision=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");
    await page.getByLabel("Save new deck version").click();
    const saved=await revision;
    expect(saved.status()).toBe(201);
    const revised=(await saved.json()).video;
    expect(revised.id).not.toBe(original.id);
    expect(revised.hasVideo).toBe(false);
    expect(revised.authoredSlideDeck.rows[0].image.assetId).toBe(original.authoredSlideDeck.rows[0].image.assetId);
    const old=await page.request.get(`/api/videos/${original.id}/authored-slides`);
    expect(old.status()).toBe(200);
    const oldState=await old.json();
    expect(oldState.deck.fingerprint).toBe(original.authoredSlideDeck.fingerprint);
    expect(oldState.deck.rows[2].spec.headline).toBe("Repeated title");
    expect(oldState.job).toBeNull();
    const next=await page.request.get(`/api/videos/${revised.id}/authored-slides`);
    expect(next.status()).toBe(200);
    const nextState=await next.json();
    expect(nextState.deck.rows[2].spec.headline).toBe("Corrected ending");
    expect(nextState.job).toBeNull();
    expect(nextState.previewReadyIndices).toEqual([]);
    // A silent saved version has no earlier spoken source. Choosing a voice
    // must not create a bogus source comparison against empty narration.
    await page.getByLabel("Edit current deck").click();
    await expect(page.getByLabel("Director post-edit critique")).toContainText("Silent deck");
    await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");
    await page.getByLabel("Slide 1 narration").fill("Newly written narration, not an earlier source.");
    await expect(page.getByLabel("Director post-edit critique")).toContainText("No narration reference for this session");
    await expect(page.getByLabel("Director post-edit critique")).toContainText("Warnings: 0");
    await page.getByRole("button",{name:"Discard draft",exact:true}).click();
    // An independent fictional tenant cannot read either immutable version.
    const outsider=await browser.newContext({baseURL:new URL(page.url()).origin});
    try {
      const rr=await outsider.request.post("/api/auth/register",{data:{name:"Unrelated fixture",email:`sl03c-other-${randomUUID()}@ibismuh.test`,password:randomUUID()+"Aa1!"}});
      expect(rr.status()).toBe(201);
      const other=await rr.json();
      if(other.verification?.url)await outsider.request.get(other.verification.url);
      expect((await outsider.request.get(`/api/videos/${original.id}/authored-slides`)).status()).toBe(404);
      expect((await outsider.request.get(`/api/videos/${revised.id}/authored-slides`)).status()).toBe(404);
    } finally {await outsider.request.post("/api/account/delete",{data:{confirm:"DELETE"}});await outsider.close();}
  } finally {
    await page.request.post("/api/account/delete",{data:{confirm:"DELETE"}});
  }
});
