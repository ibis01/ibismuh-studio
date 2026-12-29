import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

test("draft timeline, keyboard jump and duplicate preserve immutable slide versions", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `sl03b-${randomUUID()}@ibismuh.test`;
  const registration = await page.request.post("/api/auth/register", { data: { name: "Sequence fixture", email, password: randomUUID() + "Aa1!" } });
  expect(registration.status()).toBe(201);
  const user = await registration.json();
  if (user.verification?.url) await page.request.get(user.verification.url);
  await page.route("**/api/music**", route => route.fulfill({ json: { tracks: [] } }));
  try {
    await page.goto("/#/create");
    await page.locator("button[aria-pressed]").filter({ hasText: "Keynote slides" }).click();
    await page.getByLabel("Build authored silent deck").click();
    await page.getByLabel("Authored deck title").fill("Original sequence fixture");
    await page.getByLabel("Slide 1 design").selectOption("photo");
    await page.getByLabel("Slide 1 headline").fill("Original photo");
    await page.getByLabel("Slide 1 duration seconds").selectOption("3");
    await page.getByLabel("Choose image for slide 1").click();
    const buffer = await sharp({ create: { width: 640, height: 360, channels: 3, background: "#155e75" } }).png().toBuffer();
    await page.getByLabel("Slide 1 photo file").setInputFiles({ name: "original-sequence.png", mimeType: "image/png", buffer });
    await page.getByLabel("Slide 1 photo creator").fill("Original fictional raster");
    await page.getByLabel("Slide 1 photo rights attestation").check();
    const uploadPending = page.waitForResponse(r => r.url().endsWith("/api/videos/authored-slide-assets") && r.request().method() === "POST");
    await page.getByLabel("Upload photo for slide 1").click();
    const uploaded = await uploadPending;
    expect(uploaded.status()).toBe(201);
    const asset = (await uploaded.json()).asset;
    await page.getByLabel("Slide 1 image fit").selectOption("cover");
    await page.getByLabel("Choose image for slide 1").click();
    await page.getByLabel("Slide 2 design").selectOption("statement");
    await page.getByLabel("Slide 2 headline").fill("Second statement");
    await page.getByLabel("Slide 2 duration seconds").selectOption("4");
    await page.getByLabel("Slide 3 design").selectOption("statement");
    await page.getByLabel("Slide 3 headline").fill("Third statement");
    await page.getByLabel("Slide 3 duration seconds").selectOption("5");
    const creation = page.waitForResponse(r => r.url().endsWith("/api/videos/authored-slides") && r.request().method() === "POST");
    await page.getByLabel("Create authored silent deck").click();
    const created = await creation;
    expect(created.ok()).toBeTruthy();
    const original = (await created.json()).video;
    expect(original.hasVideo).toBe(false);
    expect(original.authoredSlideDeck.rows.map((r: { durationMs: number }) => r.durationMs)).toEqual([3000, 4000, 5000]);
    const originalFingerprint = original.authoredSlideDeck.fingerprint;
    await page.getByLabel("Edit current deck").click();
    const sequence = page.getByLabel("Draft slide sequence");
    const card = (index: number) => sequence.getByRole("listitem").nth(index);
    await expect(sequence.getByText("3/7 slides · 12s / 30s")).toBeVisible();
    await expect(card(1).getByText("0:03–0:07 · 4s")).toBeVisible();
    await page.getByLabel("Jump to slide 2").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel("Slide 2 headline")).toBeFocused();
    await page.getByLabel("Duplicate slide 1").focus();
    await page.keyboard.press("Enter");
    await expect(sequence.getByText("4/7 slides · 15s / 30s")).toBeVisible();
    await expect(page.getByLabel("Slide 2 headline")).toBeFocused();
    await expect(page.getByLabel("Slide 2 headline")).toHaveValue("Original photo");
    await expect(page.getByLabel("Slide 2 image fit")).toHaveValue("cover");
    await expect.poll(() => page.getByAltText("Selected image for slide 2").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // Existing remove operation reverses the copy without mutating persisted source.
    await page.getByLabel("Remove slide 2").click();
    await expect(sequence.getByText("3/7 slides · 12s / 30s")).toBeVisible();
    await expect(page.getByLabel("Save new deck version")).toBeDisabled();
    await page.getByLabel("Duplicate slide 1").click();
    await page.getByLabel("Slide 2 headline").fill("Copied and edited photo");
    await page.getByLabel("Slide 2 image fit").selectOption("contain");
    await page.getByLabel("Slide 2 duration seconds").selectOption("8");
    await page.getByLabel("Move slide 2 down").click();
    await expect(card(2).getByText("0:07–0:15 · 8s")).toBeVisible();
    await expect(card(2).getByText("Copied and edited photo")).toBeVisible();
    await expect(page.getByLabel("Slide 1 headline")).toHaveValue("Original photo");
    await expect(page.getByLabel("Slide 1 image fit")).toHaveValue("cover");
    await expect(sequence.getByText("4/7 slides · 20s / 30s")).toBeVisible();
    // A duplicate would exceed 30 after this additional temporary copy.
    await page.getByLabel("Duplicate slide 3").click();
    await expect(sequence.getByText("5/7 slides · 28s / 30s")).toBeVisible();
    await expect(page.getByLabel("Duplicate slide 3")).toBeDisabled();
    await expect(card(2).getByText("Copy would exceed the 30s maximum.", { exact: false })).toBeVisible();
    await page.getByLabel("Remove slide 4").click();
    await expect(sequence.getByText("4/7 slides · 20s / 30s")).toBeVisible();
    await expect(sequence.getByRole("status")).toHaveText("Last action: Slide 4 removed; 8s removed from the draft.");
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await sequence.scrollIntoViewIfNeeded();
      const geometry = await sequence.evaluate(el => ({ width: el.clientWidth, scrollWidth: el.scrollWidth }));
      expect(geometry.scrollWidth, `Sequence overflow at ${width}px`).toBeLessThanOrEqual(geometry.width + 1);
      await page.screenshot({ path: test.info().outputPath(`sequence-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    const revision = page.waitForResponse(r => r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`) && r.request().method() === "POST");
    await page.getByLabel("Save new deck version").click();
    const saved = await revision;
    expect(saved.ok()).toBeTruthy();
    const revised = (await saved.json()).video;
    expect(revised.id).not.toBe(original.id);
    expect(revised.hasVideo).toBe(false);
    expect(revised.authoredSlideDeck.rows.map((r: {durationMs:number;spec:{headline:string}}) => [r.durationMs,r.spec.headline])).toEqual([
      [3000,"Original photo"], [4000,"Second statement"], [8000,"Copied and edited photo"], [5000,"Third statement"],
    ]);
    expect(revised.authoredSlideDeck.rows[0].image.assetId).toBe(asset.assetId);
    expect(revised.authoredSlideDeck.rows[2].image.assetId).toBe(asset.assetId);
    expect(revised.authoredSlideDeck.rows[0].image.fit).toBe("cover");
    expect(revised.authoredSlideDeck.rows[2].image.fit).toBe("contain");
    const old = await page.request.get(`/api/videos/${original.id}/authored-slides`);
    expect(old.ok()).toBeTruthy();
    const oldState = await old.json();
    expect(oldState.deck.fingerprint).toBe(originalFingerprint);
    expect(oldState.deck.rows).toHaveLength(3);
    expect(oldState.job).toBeNull();
  } finally {
    await page.request.post("/api/account/delete", { data: { confirm: "DELETE" } });
  }
});
