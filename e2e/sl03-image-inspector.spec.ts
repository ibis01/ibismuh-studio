import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import sharp from "sharp";

// Actual creator entry, authentic local-image upload, server-bound selection
// and append-only revision; no renderer or external provider needed.
test("Slides photo inspector filters approved assets and saves exact manual selections", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `sl03-${randomUUID()}@ibismuh.test`;
  const password = `${randomUUID()}Aa1!`;
  const registration = await page.request.post("/api/auth/register", { data: { name: "Slides creator fixture", email, password } });
  expect(registration.status()).toBe(201);
  const registered = await registration.json();
  if (registered.verification?.url) await page.request.get(registered.verification.url);
  // Incidental generic music library mount does not belong to this test.
  await page.route("**/api/music**", route => route.fulfill({ json: { tracks: [] } }));
  try {
    await page.goto("/#/create");
    await page.locator("button[aria-pressed]").filter({ hasText: "Keynote slides" }).click();
    await page.getByLabel("Build authored silent deck").click();
    await page.getByLabel("Authored deck title").fill("Fictional shape study");
    await page.getByLabel("Slide 1 design").selectOption("photo");
    await page.getByLabel("Slide 1 headline").fill("Study a shape");
    const toggle = page.getByLabel("Choose image for slide 1");
    // Force one observed failed GET, not an empty-library response.
    await page.route("**/api/videos/authored-slide-assets", route => route.request().method() === "GET"
      ? route.fulfill({ status: 503, json: { error: "Fixture library unavailable" } }) : route.continue(), { times: 1 });
    await toggle.click();
    await expect(page.getByText("Library unavailable. Refresh to try again.")).toBeVisible();
    await expect(page.getByText("No approved images loaded yet.")).toHaveCount(0);
    await page.getByLabel("Refresh images for slide 1").click();
    await expect(page.getByText("0 of 0 loaded approved images")).toBeVisible();
    const upload = async (width: number, height: number, creator: string, color: string) => {
      const buffer = await sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
      await page.getByLabel("Slide 1 photo file").setInputFiles({ name: "original-fixture.png", mimeType: "image/png", buffer });
      await page.getByLabel("Slide 1 photo creator").fill(creator);
      const attest = page.getByLabel("Slide 1 photo rights attestation");
      await attest.check();
      await page.getByLabel("Slide 1 photo creator").fill(creator + " artwork");
      await expect(attest).not.toBeChecked();
      await expect(page.getByLabel("Upload photo for slide 1")).toBeDisabled();
      await attest.check();
      const response = page.waitForResponse(r => r.url().endsWith("/api/videos/authored-slide-assets") && r.request().method() === "POST");
      await page.getByLabel("Upload photo for slide 1").click();
      const uploaded = await response;
      expect(uploaded.status()).toBe(201);
      const { asset } = await uploaded.json();
      await expect(page.getByLabel("Slide 1 photo file")).toHaveValue("");
      return asset.assetId as string;
    };
    const landscape = await upload(640, 360, "Atlas", "#147d91");
    const portrait = await upload(360, 640, "Boreal", "#e6b65a");
    const square = await upload(400, 400, "Cedar", "#4169a1");
    const search = page.getByLabel("Search approved images for slide 1");
    const orientation = page.getByLabel("Image orientation for slide 1");
    const pick = (id: string) => page.getByLabel(`Select image ${id} for slide 1`);
    await expect(page.getByText("3 of 3 loaded approved images")).toBeVisible();
    await search.fill("ATLAS");
    await expect(pick(landscape)).toBeVisible();
    await expect(pick(portrait)).toHaveCount(0);
    await orientation.selectOption("portrait");
    await expect(page.getByText("No loaded photos match these filters.", { exact: false })).toBeVisible();
    await expect(page.getByAltText("Selected image for slide 1")).toBeVisible();
    await expect.poll(() => page.getByAltText("Selected image for slide 1").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await orientation.selectOption("portrait");
    await expect(pick(portrait)).toBeVisible();
    await pick(portrait).focus();
    await page.keyboard.press("Enter");
    await expect(pick(portrait)).toHaveAttribute("aria-pressed", "true");
    await page.getByLabel("Slide 1 image fit").selectOption("cover");
    await expect(page.getByLabel("Slide 1 image fit")).toHaveValue("cover");
    await orientation.selectOption("square");
    await expect(pick(square)).toBeVisible();
    // Filtering never silently replaces the selected draft image.
    await expect(page.getByText("360 × 640 · portrait", { exact: false }).first()).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(page.getByText("3 of 3 loaded approved images")).toBeVisible();
    await expect(pick(portrait)).toHaveAttribute("aria-pressed", "true");
    const picker = page.getByLabel("Slide 1 image selection");
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await picker.scrollIntoViewIfNeeded();
      // The active SL02A branch owns page-shell overflow; don't conflate it
      // with this component. Assert the inspector's own children fit.
      const geometry = await picker.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        const outside = Array.from(el.querySelectorAll("button,input,select,label,fieldset")).filter(node => {
          const b = node.getBoundingClientRect();
          return b.width > 0 && (b.right > bounds.right + 1 || b.left < bounds.left - 1);
        }).map(node => node.getAttribute("aria-label") ?? node.tagName);
        return { width: el.clientWidth, scrollWidth: el.scrollWidth, outside };
      });
      expect(geometry.scrollWidth, `Inspector overflow at ${width}px: ${JSON.stringify(geometry)}`).toBeLessThanOrEqual(geometry.width + 1);
      expect(geometry.outside).toEqual([]);
      await expect(search).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`image-inspector-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.getByLabel("Slide 2 design").selectOption("statement");
    await page.getByLabel("Slide 2 headline").fill("Look closely");
    await page.getByLabel("Slide 3 design").selectOption("statement");
    await page.getByLabel("Slide 3 headline").fill("Try another shape");
    const creation = page.waitForResponse(r => r.url().endsWith("/api/videos/authored-slides") && r.request().method() === "POST");
    await page.getByLabel("Create authored silent deck").click();
    const created = await creation;
    expect(created.ok()).toBeTruthy();
    const original = (await created.json()).video;
    expect(original.hasVideo).toBe(false);
    expect(original.authoredSlideDeck.rows[0].image.assetId).toBe(portrait);
    expect(original.authoredSlideDeck.rows[0].image.fit).toBe("cover");
    await page.getByLabel("Edit current deck").click();
    await page.getByLabel("Choose image for slide 1").click();
    await expect(pick(portrait)).toHaveAttribute("aria-pressed", "true");
    await search.fill("Cedar");
    await pick(square).click();
    await page.getByLabel("Slide 1 image fit").selectOption("contain");
    const revision = page.waitForResponse(r => r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`) && r.request().method() === "POST");
    await page.getByLabel("Save new deck version").click();
    const edited = await revision;
    expect(edited.ok()).toBeTruthy();
    const revised = (await edited.json()).video;
    expect(revised.id).not.toBe(original.id);
    expect(revised.hasVideo).toBe(false);
    expect(revised.authoredSlideDeck.rows[0].image.assetId).toBe(square);
    expect(revised.authoredSlideDeck.rows[0].image.fit).toBe("contain");
    const old = await page.request.get(`/api/videos/${original.id}/authored-slides`);
    expect(old.ok()).toBeTruthy();
    expect((await old.json()).deck.fingerprint).toBe(original.authoredSlideDeck.fingerprint);
  } finally {
    await page.request.post("/api/account/delete", { data: { confirm: "DELETE" } });
  }
});
