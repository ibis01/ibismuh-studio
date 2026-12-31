import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

// The creation-entry battery — the seven-type picker's honest-state laws, driven
// at the REAL surface (no mocks; the one failure probe is client-side route
// interception so the shared dev server stays healthy):
//
//   1. exactly the eight verified type cards, each carrying its "Best for" line
//      (the shared LANE_UI_META_BASE truth; S4 added Advertisement, S5 Podcast);
//   2. the cards are keyboard-operable and expose aria-pressed selection;
//   3. NO premature creation — picking every card and walking the steps never
//      creates a project;
//   4. the character card speaks its honest state when no cast member rides
//      the brief (hint + the Cast path), and goes quiet when the pick changes;
//   5. the classic lane's step 2 states what it really renders (no empty
//      stop); the story lane shows the render-style grid;
//   6. a failed workspace detail fetch is a retryable ErrorState whose Retry
//      actually recovers — never a false "No project open" (G2); a genuine
//      404 still reads as the honest empty.
//
// Cleanup end-state law (premium-ux's pattern): every account deletes itself
// afterAll through its own front door.

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = "create-types-pass-123";
const accounts: string[] = [];
let seq = 0;

const TYPE_TITLES = [
  "Classic narration",
  "Scene story",
  "Whiteboard explainer",
  "Motion graphics (2D)",
  "Character animation",
  "Keynote slides",
  "Advertisement",
  "Podcast",
];

async function register(request: APIRequestContext): Promise<string> {
  seq += 1;
  const email = `ct-${RUN}-${seq}@ibismuh.test`;
  accounts.push(email);
  const res = await request.post("/api/auth/register", {
    data: { name: "Create Types Probe", email, password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  const d = (await res.json()) as { verification?: { url?: string } };
  if (d.verification?.url) await request.get(d.verification.url);
  const setCookie = res.headers()["set-cookie"];
  const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(";")[0] ?? "";
  expect(cookie.startsWith("ibismuh_session=")).toBe(true);
  return cookie;
}

async function signIn(page: Page, cookie: string): Promise<void> {
  await page.context().addCookies([
    { name: "ibismuh_session", value: cookie.split("=")[1], domain: "localhost", path: "/" },
  ]);
}

/** Keep THIS spec's incidental music-picker fetches from consuming the
 *  harness's one-shot music seed: MusicPickerCard mounts in the wizard's
 *  step 3 and in the workspace deck, and its GET /api/music AUTO-SEEDS the
 *  original library under the probe's org (teardown deletes it) — which
 *  starved the integrity spec's fresh org (the seed was once-per-PROCESS
 *  while the library is per-org). This spec does not test music; the stub
 *  (an empty library, the same shape the picker parses) keeps the process
 *  ordering contract intact. The real auto-seed behavior is exercised by
 *  the specs that own it (settings/music flows + integrity.spec.ts). */
async function stubIncidentalMusic(page: Page): Promise<void> {
  await page.route("**/api/music**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tracks: [] }) }),
  );
}

async function openCreate(page: Page): Promise<void> {
  await page.goto("/#/create");
  // The auth gate + view boot barrier is the picker itself — the sidebar is
  // hidden below the shell's lg breakpoint (the hamburger sheet takes over,
  // shell-responsive's law), so the nav is NOT a width-safe wait target.
  await expect(page.getByText("What are you making?", { exact: true }).last()).toBeVisible({
    timeout: 30_000,
  });
}

async function videoCount(request: APIRequestContext, cookie: string): Promise<number> {
  const res = await request.get("/api/videos", { headers: { cookie } });
  expect(res.status()).toBe(200);
  const d = (await res.json()) as { videos: unknown[] };
  return d.videos.length;
}

test.afterAll(async ({ request }) => {
  for (const email of accounts) {
    const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
    if (!login.ok()) continue;
    const cookie = ((login.headers()["set-cookie"] as string | undefined) ?? "").split(";")[0];
    if (!cookie) continue;
    await request.post("/api/account/delete", {
      headers: { cookie, "Content-Type": "application/json" },
      data: { confirm: "DELETE" },
    });
  }
});

test.describe("creation entry — the eight-type picker", () => {
  test("exactly eight verified cards, each with its Best-for line, keyboard-operable", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await signIn(page, cookie);
    await openCreate(page);

    // Eight cards (S4 added Advertisement, S5 added Podcast), honest titles,
    // each carrying the shared "Best for" line.
    const cards = page.locator("button[aria-pressed]");
    await expect(cards).toHaveCount(8);
    for (const title of TYPE_TITLES) {
      const card = cards.filter({ hasText: title });
      await expect(card).toHaveCount(1);
      await expect(card.getByText("Best for:")).toBeVisible();
    }

    // Selection is visible state: clicking one card presses it and releases
    // the others.
    const classic = cards.filter({ hasText: "Classic narration" });
    await classic.click();
    await expect(classic).toHaveAttribute("aria-pressed", "true");
    const story = cards.filter({ hasText: "Scene story" });
    await expect(story).toHaveAttribute("aria-pressed", "false");

    // Keyboard-only: Tab reaches the pressed card from the grid's first card,
    // Enter activates.
    await cards.first().focus();
    await page.keyboard.press("Tab");
    const active = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el?.tagName === "BUTTON" && el.getAttribute("aria-pressed") !== null
        ? (el.querySelector("span")?.textContent ?? "")
        : null;
    });
    expect(active, "Tab from a card must land on the next card (focus-visible loop)").not.toBeNull();
    await page.keyboard.press("Enter");
    await expect(cards.filter({ hasText: active ?? "" })).toHaveAttribute("aria-pressed", "true");
  });

  test("picking every card and walking the steps creates NOTHING (no premature creation)", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await signIn(page, cookie);
    await openCreate(page);
    const before = await videoCount(page.request as unknown as APIRequestContext, cookie);
    expect(before).toBe(0);

    await stubIncidentalMusic(page);
    const cards = page.locator("button[aria-pressed]");
    for (const title of TYPE_TITLES) {
      await cards.filter({ hasText: title }).click();
    }
    // Walk forward through the wizard's steps and back — still nothing POSTed
    // (the Concept step needs a topic to advance, so the walk types one: form
    // state, never a creation).
    await page.getByRole("button", { name: /^Next:/ }).click();
    await page.getByLabel("Video topic").fill(`Walk probe ${RUN}`);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: /^Next:/ }).click();
    }
    for (let i = 0; i < 4; i++) {
      await page.getByRole("button", { name: "Back" }).click();
    }
    await expect(page.getByText("What are you making?", { exact: true }).last()).toBeVisible();

    const after = await videoCount(page.request as unknown as APIRequestContext, cookie);
    expect(after, "exploring the picker must never create a project").toBe(0);
  });

  test("the character card speaks its honest state when no cast member rides the brief", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await signIn(page, cookie);
    await openCreate(page);

    const cards = page.locator("button[aria-pressed]");
    const character = cards.filter({ hasText: "Character animation" });
    await character.click();

    // The hint: the truthful fallback named, the Cast path one click away.
    const hint = page.getByRole("note", { name: "Character animation needs a cast character" });
    await expect(hint).toBeVisible();
    await expect(hint.getByText("runs as a Scene story")).toBeVisible();
    await expect(hint.getByRole("button", { name: "Open Cast" })).toBeVisible();
    // …and the card itself is NOT pressed — the derived truth (no cast = a
    // Scene story) is never faked.
    await expect(character).toHaveAttribute("aria-pressed", "false");

    // Picking another lane goes quiet again.
    await cards.filter({ hasText: "Whiteboard explainer" }).click();
    await expect(hint).toBeHidden();
    await character.click();
    await expect(hint).toBeVisible();
  });

  test("classic step 2 states what it renders; story step 2 shows the style grid", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await signIn(page, cookie);
    await openCreate(page);

    const cards = page.locator("button[aria-pressed]");
    const next = page.getByRole("button", { name: /^Next:/ });

    // Classic: step 2 is an honest fixed card — the lane's real render truth.
    await cards.filter({ hasText: "Classic narration" }).click();
    await next.click(); // → Concept
    await page.getByLabel("Video topic").fill(`Classic step-2 probe ${RUN}`);
    await next.click(); // → Shape & tone
    await expect(page.getByText("Smart Motion · cover image")).toBeVisible();
    // The render-style GRID (story controls) must NOT be on the classic path.
    const slideStyleButton = page.locator("button").filter({ hasText: "Keynote slides" });
    await expect(slideStyleButton).toHaveCount(0);

    // Story: the same step offers the render-mode grid.
    await page.getByRole("button", { name: "Back" }).click();
    await page.getByRole("button", { name: "Back" }).click();
    await cards.filter({ hasText: "Scene story" }).click();
    await next.click();
    await page.getByLabel("Video topic").fill(`Story step-2 probe ${RUN}`);
    await next.click();
    await expect(slideStyleButton).toBeVisible();
    await expect(page.locator("button").filter({ hasText: "Ken Burns" }).first()).toBeVisible();
  });
});

test("the picker stays fully usable at a narrow mobile width", async ({ page }) => {
  const cookie = await register(page.request as unknown as APIRequestContext);
  await signIn(page, cookie);
  await page.setViewportSize({ width: 390, height: 844 });
  await openCreate(page);

  const cards = page.locator("button[aria-pressed]");
  await expect(cards).toHaveCount(8);
  for (const title of TYPE_TITLES) {
    await expect(cards.filter({ hasText: title })).toBeVisible();
  }
  // Selection works by touch-tap sized targets and the hint still speaks.
  await cards.filter({ hasText: "Character animation" }).click();
  await expect(page.getByRole("note", { name: "Character animation needs a cast character" })).toBeVisible();
  await cards.filter({ hasText: "Classic narration" }).click();
  await expect(cards.filter({ hasText: "Classic narration" })).toHaveAttribute("aria-pressed", "true");
  // The Next action remains reachable at 390px.
  await expect(page.getByRole("button", { name: /^Next:/ })).toBeVisible();
});

test.describe("creation entry — the workspace opens honestly (G2)", () => {
  test("a failed detail fetch is a retryable ErrorState whose Retry recovers; a 404 stays an honest empty", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await signIn(page, cookie);

    // A real project via the synchronous custom-script path (no AI).
    const createRes = await page.request.post("/api/videos", {
      data: {
        topic: `G2 failure probe ${RUN}`,
        format: "script",
        script: "A short probe script for the workspace failure law.",
        approved: true,
      },
    });
    expect(createRes.status()).toBeLessThan(300);
    const { video } = (await createRes.json()) as { video: { id: string } };
    expect(video.id).toBeTruthy();

    // The workspace deck mounts the music picker — stub the incidental
    // fetch (see stubIncidentalMusic) so this spec never consumes the
    // harness's one-shot seed before the integrity spec's fresh org.
    await stubIncidentalMusic(page);
    await page.goto("/#/library");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    const card = page.locator("button", { hasText: `G2 failure probe ${RUN}` }).first();

    // 500 the detail route BEFORE the card opens it.
    await page.route(`**/api/videos/${video.id}`, (route) => route.fulfill({ status: 500, body: "boom" }));
    await card.click();

    const alert = page.getByRole("alert");
    await expect(alert.getByText("Could not open the project")).toBeVisible({
      timeout: 10_000,
    });
    // Failure is not emptiness — the false-empty copy must NOT appear.
    await expect(page.getByText("No project open")).toHaveCount(0);
    // Retry actually recovers once the API answers again.
    await page.unroute(`**/api/videos/${video.id}`);
    await alert.getByRole("button", { name: "Retry" }).click();
    await expect(page.getByText(`G2 failure probe ${RUN}`).first()).toBeVisible({
      timeout: 10_000,
    });

    // A genuine 404 (the project is gone) is the honest empty — with the
    // same retry affordance NOT pretending otherwise.
    await page.route(`**/api/videos/${video.id}`, (route) => route.fulfill({ status: 404, body: "gone" }));
    await page.goto("/#/library");
    await page.locator("button", { hasText: `G2 failure probe ${RUN}` }).first().click();
    await expect(page.getByText("No project open")).toBeVisible({ timeout: 10_000 });
    await page.unroute(`**/api/videos/${video.id}`);
  });
});

// The explicit local deck is a real canonical create route, not the generic
// narrated Slides wizard or the additive Canvas placeholder.
test("authored silent Slides opens the native deck review without script or voice generation",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
  await page.getByLabel("Build authored silent deck").click();
  await expect(page.getByLabel("Create authored silent deck")).toBeDisabled();
  await page.getByLabel("Authored deck title").fill(`Local Slides ${RUN}`);
  await page.getByLabel("Slide 1 headline").fill("Plan the inspection");await page.getByLabel("Slide 2 headline").fill("Three actions");
  for(const [i,word] of ["Observe","Record","Review"].entries())await page.getByLabel(`Slide 2 step ${i+1}`).fill(word);
  await page.getByLabel("Slide 3 headline").fill("Illustrative counts");await page.getByLabel("Slide 3 bar 1 label").fill("A");await page.getByLabel("Slide 3 bar 1 value").fill("3");await page.getByLabel("Slide 3 bar 2 label").fill("B");await page.getByLabel("Slide 3 bar 2 value").fill("6");
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored silent deck").click();const created=await creating;expect(created.status()).toBe(201);
  const {video}=await created.json();expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);expect(video.authoredSlideDeck.rows.map((r:{spec:{layout:string}})=>r.spec.layout)).toEqual(["statement","steps","bars"]);
  await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible({timeout:60_000});
  await expect(page.getByLabel("Authored deck slide list").getByRole("button")).toHaveCount(3);
  await expect(page.getByLabel("Render authored silent deck")).toBeEnabled();
  await expect(page.getByLabel("Completed authored deck video")).toHaveCount(0);
  await expect(page.getByLabel("Download authored slide deck MP4")).toHaveCount(0);
  const reroll=await page.request.post(`/api/videos/${video.id}/slides`,{data:{scene:2}});expect(reroll.ok()).toBeFalsy();
});

// Explicit SL01B landscape selection uses the same canonical silent workflow;
// the previous test remains the unmodified default-portrait journey.
test("authored landscape Slides binds the selected format without launching a render",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
  await page.getByLabel("Build authored silent deck").click();
  await expect(page.getByLabel("Authored deck aspect ratio")).toHaveValue("9:16");
  await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
  await expect(page.getByText(/9s total · 1920 × 1080/)).toBeVisible();
  await page.getByLabel("Authored deck title").fill(`Landscape Slides ${RUN}`);
  await page.getByLabel("Slide 1 headline").fill("Plan the inspection");await page.getByLabel("Slide 2 headline").fill("Three actions");
  for(const [i,word] of ["Observe","Record","Review"].entries())await page.getByLabel(`Slide 2 step ${i+1}`).fill(word);
  await page.getByLabel("Slide 3 headline").fill("Illustrative counts");await page.getByLabel("Slide 3 bar 1 label").fill("A");await page.getByLabel("Slide 3 bar 1 value").fill("3");await page.getByLabel("Slide 3 bar 2 label").fill("B");await page.getByLabel("Slide 3 bar 2 value").fill("6");
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored silent deck").click();const created=await creating;expect(created.status()).toBe(201);
  const {video}=await created.json();expect(video.authoredSlideDeck.version).toBe(2);expect(video.authoredSlideDeck.aspect).toBe("16:9");expect(video.aspectRatio).toBe("16:9");expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
  await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible({timeout:60_000});
  await expect(page.getByText(/landscape 1920 × 1080/)).toBeVisible();await expect(page.getByLabel("Authored deck aspect ratio")).toHaveCount(0);
  await expect(page.getByLabel("Completed authored deck video")).toHaveCount(0);await expect(page.getByLabel("Download authored slide deck MP4")).toHaveCount(0);
  const wrong=await page.request.post(`/api/videos/${video.id}/render`,{data:{mode:"slides",expectedFingerprint:video.authoredSlideDeck.fingerprint,music:false,subtitles:false,aspectRatio:"9:16"}});expect(wrong.status()).toBe(400);
  for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);}
});

// Actual authenticated image upload/selection inside the same canonical
// authored workspace. The tiny PNG is a repository test-owned image, not a
// product photograph or a provider output. Rendering is independently gated.
test("authored Slides accepts an explicitly attested photo and binds it to hero and features",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Build authored silent deck").click();
  await page.getByLabel("Authored deck title").fill(`Photo Slides ${RUN}`);await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");await page.getByLabel("Slide 1 design").selectOption("photo");await page.getByLabel("Slide 1 headline").fill("Photo hero");
  await page.getByLabel("Choose image for slide 1").click();await expect(page.getByLabel("Slide 1 photo file")).toBeVisible();
  const sharp=(await import("sharp")).default;const bytes=await sharp({create:{width:320,height:180,channels:3,background:"#2456a6"}}).png().toBuffer();await page.getByLabel("Slide 1 photo file").setInputFiles({name:"owned-test-fixture.png",mimeType:"image/png",buffer:bytes});await page.getByLabel("Slide 1 photo creator").fill("Repository-owned synthetic test fixture");
  await expect(page.getByLabel("Upload photo for slide 1")).toBeDisabled();await page.getByLabel("Slide 1 photo rights attestation").check();
  const uploading=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");await page.getByLabel("Upload photo for slide 1").click();const uploaded=await uploading;expect(uploaded.ok()).toBeTruthy();const {asset}=await uploaded.json();expect(asset.width).toBe(320);expect(asset.height).toBe(180);expect(asset.contentHash).toMatch(/^[a-f0-9]{64}$/);expect(asset.storageKey).toBeUndefined();
  await expect(page.getByAltText("Selected image for slide 1")).toBeVisible();await expect(page.getByLabel("Slide 1 image fit")).toHaveValue("contain");
  await page.getByLabel("Slide 2 headline").fill("Features");for(const [i,word] of ["Inspect","Choose","Review"].entries())await page.getByLabel(`Slide 2 step ${i+1}`).fill(word);
  await page.getByLabel("Choose image for slide 2").click();await page.getByLabel(`Select image ${asset.assetId} for slide 2`).click();await page.getByLabel("Slide 2 image fit").selectOption("cover");
  await page.getByLabel("Slide 3 design").selectOption("statement");await page.getByLabel("Slide 3 headline").fill("Review before export");
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored silent deck").click();const created=await creating;expect(created.status()).toBe(201);
  const {video}=await created.json();expect(video.hasVideo).toBe(false);expect(video.hasVoiceover).toBe(false);expect(video.authoredSlideDeck.version).toBe(3);expect(video.authoredSlideDeck.aspect).toBe("16:9");expect(video.authoredSlideDeck.rows[0].image.contentHash).toBe(asset.contentHash);expect(video.authoredSlideDeck.rows[0].image.fit).toBe("contain");expect(video.authoredSlideDeck.rows[1].image.assetId).toBe(asset.assetId);expect(video.authoredSlideDeck.rows[1].image.fit).toBe("cover");expect(video.authoredSlideDeck.rows[0].image.storageKey).toBeUndefined();expect(video.authoredSlideDeck.rows[2].image).toBeUndefined();
  await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible({timeout:60_000});await expect(page.getByAltText("Approved source photo")).toBeVisible();await expect(page.getByLabel("Completed authored deck video")).toHaveCount(0);
});

// The editor makes an append-only revision in the same project, never an
// implicit generation job. Actual old and new video proof is a separate
// bounded normal-worker journey, not a browser mock.
test("authored Slides creator edits and saves a new version without losing the original",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Build authored silent deck").click();
  await page.getByLabel("Authored deck title").fill(`Revision Slides ${RUN}`);await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
  await page.getByLabel("Slide 1 design").selectOption("photo");await page.getByLabel("Slide 1 headline").fill("Laptop");
  await page.getByLabel("Choose image for slide 1").click();
  const sharp=(await import("sharp")).default;
  const bytes=await sharp({create:{width:320,height:180,channels:3,background:"#2456a6"}}).png().toBuffer();
  await page.getByLabel("Slide 1 photo file").setInputFiles({name:"owned-revision-fixture.png",mimeType:"image/png",buffer:bytes});
  await page.getByLabel("Slide 1 photo creator").fill("Repository-owned synthetic revision fixture");
  await page.getByLabel("Slide 1 photo rights attestation").check();
  const uploading=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");
  await page.getByLabel("Upload photo for slide 1").click();const uploaded=await uploading;expect(uploaded.ok()).toBeTruthy();const {asset}=await uploaded.json();
  await page.getByLabel("Slide 2 design").selectOption("statement");await page.getByLabel("Slide 2 headline").fill("Ask for price");
  await page.getByLabel("Slide 3 design").selectOption("steps");await page.getByLabel("Slide 3 headline").fill("Features");
  for(const [i,word] of ["Inspect","Choose","Review"].entries())await page.getByLabel(`Slide 3 step ${i+1}`).fill(word);
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
  await page.getByLabel("Create authored silent deck").click();const created=await creating;expect(created.status()).toBe(201);const {video:original}=await created.json();
  await expect(page.getByLabel("Edit current deck")).toBeEnabled();await page.getByLabel("Edit current deck").click();
  await expect(page.getByLabel("Slide 1 headline")).toHaveValue("Laptop");await expect(page.getByAltText("Selected image for slide 1")).toBeVisible();
  await expect(page.getByLabel("Save new deck version")).toBeDisabled();
  await page.getByLabel("Authored deck aspect ratio").selectOption("9:16");await page.getByLabel("Slide 1 headline").fill("Find your everyday laptop");await page.getByLabel("Slide 1 duration seconds").selectOption("4");
  await page.getByLabel("Move slide 3 up").click();await expect(page.getByLabel("Slide 2 headline")).toHaveValue("Features");
  await page.getByLabel("Slide 2 headline").fill("Choose with confidence");
  await page.getByLabel("Choose image for slide 2").click();await page.getByLabel(`Select image ${asset.assetId} for slide 2`).click();await page.getByLabel("Slide 2 image fit").selectOption("cover");
  await page.getByLabel("Slide 3 headline").fill("Ask for configuration and price");
  for(const width of [1440,768,390,320]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(width);}
  const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");
  await page.getByLabel("Save new deck version").click();const saved=await saving;expect(saved.status()).toBe(201);const {video:revised}=await saved.json();
  expect(original.authoredSlideDeck.aspect).toBe("16:9");expect(revised.authoredSlideDeck.aspect).toBe("9:16");expect(revised.id).not.toBe(original.id);expect(revised.authoredSlideDeck.fingerprint).not.toBe(original.authoredSlideDeck.fingerprint);
  expect(revised.authoredSlideDeck.rows.map((r:{spec:{headline:string}})=>r.spec.headline)).toEqual(["Find your everyday laptop","Choose with confidence","Ask for configuration and price"]);
  expect(revised.authoredSlideDeck.rows[0].durationMs).toBe(4000);expect(revised.authoredSlideDeck.rows[1].image.assetId).toBe(asset.assetId);expect(revised.authoredSlideDeck.rows[1].image.fit).toBe("cover");
  const latestState=await page.request.get(`/api/videos/${revised.id}/authored-slides`);expect(latestState.ok()).toBeTruthy();expect((await latestState.json()).job).toBeNull();
  await expect(page.getByLabel("Deck version")).toHaveValue(revised.id);await expect(page.getByLabel("Render authored silent deck")).toBeEnabled();await expect(page.getByLabel("Download authored slide deck MP4")).toHaveCount(0);
  const list=await page.request.get("/api/videos?status=all");expect(list.ok()).toBeTruthy();const {videos}=await list.json();expect(videos.filter((v:{id:string})=>v.id===original.id||v.id===revised.id).map((v:{id:string})=>v.id)).toEqual([revised.id]);
  await page.getByLabel("Deck version").selectOption(original.id);await expect(page.getByLabel("Deck version")).toHaveValue(original.id);await expect(page.getByLabel("Edit current deck")).toHaveCount(0);await expect(page.getByLabel("Render authored silent deck")).toBeDisabled();
  const old=await page.request.get(`/api/videos/${original.id}`);expect(old.ok()).toBeTruthy();expect((await old.json()).video.authoredSlideDeck).toEqual(original.authoredSlideDeck);
  await page.getByLabel("Deck version").selectOption(revised.id);await expect(page.getByLabel("Deck version")).toHaveValue(revised.id);await expect(page.getByLabel("Edit current deck")).toBeEnabled();
});

test("explicit authored Slides stock narrator persists without starting speech or render",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
  await page.getByLabel("Build authored silent deck").click();
  const voice=page.getByLabel("Authored deck voice");await expect(voice).toHaveValue("");
  await voice.selectOption("kokoro:bf_emma");
  await page.getByLabel("Authored deck title").fill(`Stock Slides ${RUN}`);
  for(let i=1;i<=8;i++){
    await page.getByLabel(`Slide ${i} design`).selectOption("statement");
    await page.getByLabel(`Slide ${i} headline`).fill(`Fictional idea ${i}`);
    await page.getByLabel(`Slide ${i} narration`).fill(`Fictional sentence ${i}.`);
  }
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored narrated deck").click();const created=await creating;expect(created.status()).toBe(201);
  const {video}=await created.json();expect(video.authoredSlideDeck.voice).toBe("kokoro:bf_emma");expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
  await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible({timeout:60_000});
  await expect(page.getByText(/Local voice · Emma · measured speech/)).toBeVisible();
  await expect(page.getByLabel("Generate local narration")).toBeEnabled();
  await expect(page.getByLabel("Render authored narrated deck")).toBeDisabled();
});


test("extra Piper authored Slides picker preserves exact English and Arabic local identities without auto-synthesis",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);
  const scope=await page.request.get("/api/videos/authored-slides/creation-draft?scope=1");expect(scope.ok()).toBeTruthy();
  const {scopeToken}=await scope.json();expect(scopeToken).toMatch(/^[a-f0-9]{64}$/);
  await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();
  await page.getByLabel("Build authored silent deck").click();
  const voice=page.getByLabel("Authored deck voice");await expect(voice).toHaveValue("");
  await expect(voice.locator('option[value^="piper:"]')).toHaveCount(7);
  await expect(voice.locator('option[value="piper:en_US-joe-medium"]')).toHaveText("Joe · local Piper");
  await expect(voice.locator('option[value="piper:en_US-mike-medium"]')).toHaveText("Mike · local Piper · en-US");
  await expect(voice.locator('option[value="piper:ar_JO-clartts-medium"]')).toHaveText("ClArTTS · local Piper · ar-JO · general speech");
  await voice.selectOption("piper:en_US-mike-medium");await expect(voice).toHaveValue("piper:en_US-mike-medium");
  await voice.selectOption("piper:ar_JO-clartts-medium");await expect(voice).toHaveValue("piper:ar_JO-clartts-medium");
  await page.getByLabel("Authored deck title").fill(`Fictional Arabic stock Slides ${RUN}`);
  for(let i=1;i<=8;i++){
    await page.getByLabel(`Slide ${i} design`).selectOption("statement");
    await page.getByLabel(`Slide ${i} headline`).fill(`Fictional idea ${i}`);
    await page.getByLabel(`Slide ${i} narration`).fill("هذه جملة تدريبية قصيرة.");
  }
  await expect(page.getByLabel("Private authored creation draft").getByText("Saved to your account",{exact:true})).toBeVisible({timeout:30_000});
  const savedDraft=await page.request.get("/api/videos/authored-slides/creation-draft");expect(savedDraft.ok()).toBeTruthy();
  const savedState=await savedDraft.json();expect(savedState.draft.form.voice).toBe("piper:ar_JO-clartts-medium");
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");
  await page.getByLabel("Create authored narrated deck").click();const created=await creating;expect(created.status()).toBe(201);
  const submitted=created.request().headers();expect(submitted["x-ibismuh-draft-scope"]).toBe(scopeToken);expect(submitted["x-ibismuh-draft-revision"]).toBe(savedState.revision);
  const {video}=await created.json();expect(video.authoredSlideDeck.voice).toBe("piper:ar_JO-clartts-medium");expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
  await expect(page.getByLabel("Authored local Slides workspace")).toBeVisible({timeout:60_000});
  await expect(page.getByText(/Local voice · ClArTTS · measured speech/)).toBeVisible();
  const evidence=await page.request.get(`/api/videos/${video.id}/authored-slides/narration`);expect(evidence.ok()).toBeTruthy();expect((await evidence.json()).narration).toBeNull();
  await expect(page.getByLabel("Generate local narration")).toBeEnabled();
  await expect(page.getByLabel("Render authored narrated deck")).toBeDisabled();
});

// Explicit V8 focus is a creator choice, not a crop, a provider result or
// an automatic Director action. Actual render is the separate native proof.
test("authored diagram focus persists, reorders and explicitly returns to split",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Build authored silent deck").click();
  await page.getByLabel("Authored deck title").fill(`Diagram focus ${RUN}`);await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
  await page.getByLabel("Slide 1 design").selectOption("photo");await page.getByLabel("Slide 1 headline").fill("A source diagram");
  await page.getByLabel("Choose image for slide 1").click();const sharp=(await import("sharp")).default;
  const bytes=await sharp({create:{width:320,height:200,channels:3,background:"#2456a6"}}).png().toBuffer();
  await page.getByLabel("Slide 1 photo file").setInputFiles({name:"owned-focus-fixture.png",mimeType:"image/png",buffer:bytes});await page.getByLabel("Slide 1 photo creator").fill("Repository-owned synthetic diagram fixture");await page.getByLabel("Slide 1 photo rights attestation").check();
  const uploading=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");await page.getByLabel("Upload photo for slide 1").click();const uploaded=await uploading;expect(uploaded.ok()).toBe(true);const {asset}=await uploaded.json();
  await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("standard");await page.getByLabel("Slide 1 photo presentation").selectOption("diagram-focus-v1");
  await expect(page.getByLabel("Authored deck aspect ratio")).toBeDisabled();await expect(page.getByLabel("Authored deck voice")).toBeDisabled();
  await page.getByLabel("Slide 1 image fit").selectOption("cover");await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("diagram-focus-v1");await expect(page.getByLabel("Create authored silent deck")).toBeDisabled();await page.getByLabel("Slide 1 image fit").selectOption("contain");
  await page.getByLabel("Slide 2 design").selectOption("statement");await page.getByLabel("Slide 2 headline").fill("Inspect the source");
  await page.getByLabel("Slide 3 design").selectOption("statement");await page.getByLabel("Slide 3 headline").fill("Review the result");
  const privateDraft=page.getByLabel("Private authored creation draft");await expect(privateDraft).toContainText("Saved to your account");
  const stored=await page.request.get("/api/videos/authored-slides/creation-draft");expect(stored.ok()).toBe(true);expect((await stored.json()).draft.form.rows[0].presentation).toBe("diagram-focus-v1");
  await page.reload();const resume=page.getByRole("button",{name:"Resume authored Slides draft"}),title=page.getByLabel("Authored deck title");await expect(resume.or(title).first()).toBeVisible({timeout:60000});if(await resume.isVisible())await resume.click();
  await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("diagram-focus-v1");
  // Restored image references are inert until explicit review/selection.
  await expect(page.getByLabel("Create authored silent deck")).toBeDisabled();await page.getByLabel("Choose image for slide 1").click();await page.getByLabel(`Select image ${asset.assetId} for slide 1`).click();
  await expect(privateDraft).toContainText("Saved to your account");await expect(page.getByLabel("Create authored silent deck")).toBeEnabled();
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored silent deck").click();const created=await creating;expect(created.status()).toBe(201);const {video:original}=await created.json();
  expect(original.authoredSlideDeck.version).toBe(8);expect(original.authoredSlideDeck.rows[0].presentation).toBe("diagram-focus-v1");expect(original.authoredSlideDeck.rows[0].image.contentHash).toBe(asset.contentHash);expect(original.hasVideo).toBe(false);
  await page.getByLabel("Edit current deck").click();await expect(page.getByLabel("Slide 1 photo presentation")).toHaveValue("diagram-focus-v1");await page.getByLabel("Move slide 1 down").click();await expect(page.getByLabel("Slide 2 photo presentation")).toHaveValue("diagram-focus-v1");
  await page.getByLabel("Slide 2 photo presentation").selectOption("standard");
  const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${original.id}/authored-slides/revisions`)&&r.request().method()==="POST");await page.getByLabel("Save new deck version").click();const saved=await saving;expect(saved.status()).toBe(201);const {video:revised}=await saved.json();
  expect(revised.authoredSlideDeck.version).toBe(3);expect(revised.authoredSlideDeck.rows[1].presentation).toBeUndefined();expect(revised.authoredSlideDeck.rows[1].image.assetId).toBe(asset.assetId);expect(revised.id).not.toBe(original.id);expect(revised.authoredSlideDeck.fingerprint).not.toBe(original.authoredSlideDeck.fingerprint);
  const historical=await page.request.get(`/api/videos/${original.id}/authored-slides`);expect(historical.ok()).toBe(true);expect((await historical.json()).deck.fingerprint).toBe(original.authoredSlideDeck.fingerprint);
  await page.getByLabel("Edit current deck").click();await page.getByLabel("Slide 2 photo presentation").selectOption("landscape-detail-v1");await expect(page.getByLabel("Editorial layout sketch")).toBeVisible();
  await page.getByLabel("Slide 2 image fit").selectOption("cover");await expect(page.getByLabel("Save new deck version")).toBeDisabled();await expect(page.getByLabel("Slide 2 photo presentation")).toHaveValue("landscape-detail-v1");await page.getByLabel("Slide 2 image fit").selectOption("contain");
  const editorialSaving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${revised.id}/authored-slides/revisions`)&&r.request().method()==="POST");await page.getByLabel("Save new deck version").click();const editorialSaved=await editorialSaving;expect(editorialSaved.status()).toBe(201);const {video:editorial}=await editorialSaved.json();
  expect(editorial.authoredSlideDeck.version).toBe(9);expect(editorial.authoredSlideDeck.audioMode).toBe("silent");expect(editorial.authoredSlideDeck.rows[1].presentation).toBe("landscape-detail-v1");expect(editorial.authoredSlideDeck.rows[1].image.contentHash).toBe(asset.contentHash);expect(editorial.hasVideo).toBe(false);
  const historicalSplit=await page.request.get(`/api/videos/${revised.id}/authored-slides`);expect(historicalSplit.ok()).toBe(true);expect((await historicalSplit.json()).deck.fingerprint).toBe(revised.authoredSlideDeck.fingerprint);
});

// Readable pacing is an explicit saved profile, not a global rewrite of
// historical captions or an automatic voice job.
test("balanced photo caption pacing survives private draft and immutable edit",async ({page})=>{
  test.setTimeout(180_000);
  const cookie=await register(page.request as unknown as APIRequestContext);await signIn(page,cookie);await stubIncidentalMusic(page);await openCreate(page);
  await page.locator("button[aria-pressed]").filter({hasText:"Keynote slides"}).click();await page.getByLabel("Build authored silent deck").click();
  await page.getByLabel("Authored deck title").fill(`Balanced captions ${RUN}`);await page.getByLabel("Authored deck aspect ratio").selectOption("16:9");
  await page.getByLabel("Authored deck voice").selectOption("piper:en_US-joe-medium");await page.getByLabel("Burn measured captions").check();
  for(let i=1;i<=8;i++){await page.getByLabel(`Slide ${i} design`).selectOption("statement");await page.getByLabel(`Slide ${i} headline`).fill(`Fictional idea ${i}`);await page.getByLabel(`Slide ${i} narration`).fill("A metal plate touches the chip and carries heat away, helping the processor stay cool.");}
  await page.getByLabel("Slide 2 design").selectOption("photo");await page.getByLabel("Choose image for slide 2").click();
  const sharp=(await import("sharp")).default,bytes=await sharp({create:{width:320,height:200,channels:3,background:"#2456a6"}}).png().toBuffer();
  await page.getByLabel("Slide 2 photo file").setInputFiles({name:"owned-caption-fixture.png",mimeType:"image/png",buffer:bytes});
  await page.getByLabel("Slide 2 photo creator").fill("Repository-owned synthetic caption fixture");await page.getByLabel("Slide 2 photo rights attestation").check();
  const uploaded=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slide-assets")&&r.request().method()==="POST");await page.getByLabel("Upload photo for slide 2").click();const imageResponse=await uploaded;expect(imageResponse.ok()).toBe(true);const {asset}=await imageResponse.json();
  await page.getByLabel("Slide 2 photo presentation").selectOption("landscape-detail-v1");
  const profileSaving=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides/creation-draft")&&r.request().method()==="PUT"&&r.request().postDataJSON()?.draft?.form?.captionProfile==="balanced-readable-v1");
  await page.getByLabel("Balanced caption pacing").check();const profileSaved=await profileSaving;expect(profileSaved.status()).toBe(200);expect((await profileSaved.json()).draft.form.captionProfile).toBe("balanced-readable-v1");
  const privateDraft=page.getByLabel("Private authored creation draft");await expect(privateDraft).toContainText("Saved to your account",{timeout:30000});
  const stored=await page.request.get("/api/videos/authored-slides/creation-draft");expect(stored.ok()).toBe(true);expect((await stored.json()).draft.form.captionProfile).toBe("balanced-readable-v1");
  await page.reload();const resume=page.getByRole("button",{name:"Resume authored Slides draft"}),title=page.getByLabel("Authored deck title");await expect(resume.or(title).first()).toBeVisible({timeout:60000});if(await resume.isVisible())await resume.click();
  await expect(page.getByLabel("Balanced caption pacing")).toBeChecked();await page.getByLabel("Choose image for slide 2").click();await page.getByLabel(`Select image ${asset.assetId} for slide 2`).click();
  await expect(privateDraft).toContainText("Saved to your account",{timeout:30000});await expect(page.getByLabel("Create authored narrated deck")).toBeEnabled();
  const creating=page.waitForResponse(r=>r.url().endsWith("/api/videos/authored-slides")&&r.request().method()==="POST");await page.getByLabel("Create authored narrated deck").click();const created=await creating;expect(created.status()).toBe(201);const {video}=await created.json();
  expect(video.authoredSlideDeck.version).toBe(9);expect(video.authoredSlideDeck.captionProfile).toBe("balanced-readable-v1");expect(video.hasVoiceover).toBe(false);expect(video.hasVideo).toBe(false);
  await expect(page.getByLabel("Generate local narration")).toBeEnabled();await page.getByLabel("Edit current deck").click();await expect(page.getByLabel("Balanced caption pacing")).toBeChecked();await page.getByLabel("Balanced caption pacing").uncheck();
  const saving=page.waitForResponse(r=>r.url().endsWith(`/api/videos/${video.id}/authored-slides/revisions`)&&r.request().method()==="POST");await page.getByLabel("Save new deck version").click();const saved=await saving;expect(saved.status()).toBe(201);const {video:revised}=await saved.json();
  expect(revised.authoredSlideDeck.captionProfile).toBeUndefined();expect(revised.authoredSlideDeck.version).toBe(9);expect(revised.authoredSlideDeck.fingerprint).not.toBe(video.authoredSlideDeck.fingerprint);expect(revised.hasVoiceover).toBe(false);
  const historical=await page.request.get(`/api/videos/${video.id}/authored-slides`);expect(historical.ok()).toBe(true);expect((await historical.json()).deck.fingerprint).toBe(video.authoredSlideDeck.fingerprint);
});
