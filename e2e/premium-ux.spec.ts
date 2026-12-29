import { expect, test, type APIRequestContext } from "@playwright/test";
// Stage 4a premium-UX smoke (T-4.7) — pins the new interaction surfaces:
//
//   • ⌘K command palette opens, filters, and navigates
//   • the Create guided brief advances step-by-step with gating + draft save
//   • the classic Director area autosaves edits through PATCH /api/videos/[id]
//
// Registers fresh accounts (same pattern as isolation.spec.ts). No live AI
// calls — the classic editor probe uses the synchronous custom-script path.

const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const PASSWORD = "premium-ux-123";
let seq = 0;
const accounts: string[] = []; // every email this suite creates — cleaned in afterAll

async function register(request: APIRequestContext): Promise<string> {
  seq += 1;
  const email = `ux-${RUN}-${seq}@ibismuh.test`;
  accounts.push(email);
  const res = await request.post("/api/auth/register", {
    data: { name: "UX Probe", email, password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  const d = (await res.json()) as { verification?: { url?: string } };
  if (d.verification?.url) await request.get(d.verification.url);
  const setCookie = res.headers()["set-cookie"];
  const cookie = (Array.isArray(setCookie) ? setCookie[0] : setCookie)?.split(";")[0] ?? "";
  expect(cookie.startsWith("ibismuh_session=")).toBe(true);
  return cookie;
}

/** Keep THIS spec's incidental music-picker fetches from consuming the
 *  harness's one-shot music seed (create-types.stubIncidentalMusic's exact
 *  precedent): the workspace tuning grid and the Settings music section
 *  mount MusicPickerCard/MusicLibrarySection, and an empty library makes the
 *  CLIENT auto-seed — a full ffmpeg synthesis pass under THIS probe's org
 *  that the teardown deletes. This spec does not test music; the stub (an
 *  empty library, the same shape the picker parses) keeps the real
 *  auto-seed behavior with the specs that own it (integrity.spec.ts). */
function stubIncidentalMusic(page: import("@playwright/test").Page): Promise<void> {
  return page.route("**/api/music**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ tracks: [], settings: null, needsSeed: false }) }),
  ).then(() => undefined);
}

// The end-state law: both describes register accounts through the shared
// helper, so ONE sweep here deletes them through the account's own front
// door (login → POST /api/account/delete).
test.afterAll(async ({ request }) => {
  for (const email of accounts) {
    const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
    if (!login.ok()) continue; // account never landed — nothing to clean
    const cookie = ((login.headers()["set-cookie"] as string | undefined) ?? "").split(";")[0];
    if (!cookie) continue;
    await request.post("/api/account/delete", {
      headers: { cookie, "Content-Type": "application/json" },
      data: { confirm: "DELETE" },
    });
  }
});

test.describe("Stage 4a premium UX", () => {
  test("⌘K palette: open, filter, navigate (T-4.1)", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");

    // Palette opens on mod+K…
    await page.keyboard.press("Control+k");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
    // …filters by keyword (a term unique to the Projects destination — the
    // Home hint also mentions "projects", so "projects" alone matches two)…
    await page.getByLabel("Command palette search").fill("continue");
    await expect(page.getByRole("button", { name: /Projects Create & continue videos/ })).toBeVisible();
    // …and Enter navigates.
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Projects" })).toBeVisible();
  });

  test("guided brief: steps gate and the draft survives a reload (T-4.3)", async ({ page }) => {
    const cookie = await register(page.request as unknown as APIRequestContext);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("button", { name: "New Project", exact: true }).click();

    // Step 1 (Video type): the FIRST decision — four presets, always valid,
    // nothing generated. S76 moved the type choice ahead of everything else.
    const next = page.getByRole("button", { name: /Next: Concept/ });
    await expect(page.getByText(/Choose the type of video first/)).toBeVisible();
    await expect(next).toBeEnabled();
    await page.getByRole("button", { name: /Whiteboard explainer/ }).click();
    await next.click();

    // Step 2 (Concept): Next is disabled until a topic exists.
    const nextShape = page.getByRole("button", { name: /Next: Shape & tone/ });
    await expect(nextShape).toBeDisabled();
    await page.getByLabel("Video topic").fill("The secret economy of container ships");
    await expect(nextShape).toBeEnabled();
    await nextShape.click();

    // Step rail shows progress; the draft lands in localStorage.
    await expect(page.getByText("step 3 of 5")).toBeVisible();
    // The debounced save fires 700ms after the LAST brief-field change —
    // and the settings/fetch chain (defaults, voices, channels, characters)
    // legitimately re-arms it for a few seconds on a cold dev server, so a
    // guessed delay is a race against machine speed (the CI flake this
    // replaces). Await the WRITE itself, never a sleep.
    await expect(async () => {
      const draft = await page.evaluate(() => localStorage.getItem("ibismuh:create-draft") ?? localStorage.getItem("ibismuh:create-draft"));
      expect(draft).toContain("container ships");
    }).toPass({ timeout: 15_000 });

    // Reload → the reload law (URL-anchored views) restores the view DIRECTLY:
    // Create remounts with the draft banner, no navigation needed. The draft
    // always reopens at step 0 (the type picker) — walk to Concept for the topic.
    await page.reload();
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await expect(page.getByText("Brief draft restored from your last visit.")).toBeVisible();
    await page.getByRole("button", { name: /Next: Concept/ }).click();
    await expect(page.getByLabel("Video topic")).toHaveValue(/container ships/);
  });

  test("director area: classic editor autosaves through PATCH (T-4.4)", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await stubIncidentalMusic(page);

    // Classic-format video with a custom script (synchronous, no AI calls).
    const classic = await request.post("/api/videos", {
      headers: { cookie },
      data: {
        topic: `Classic probe ${RUN}`,
        format: "script",
        script: "Original narration. It exists so the editor has text to change.",
        approved: true,
      },
    });
    expect(classic.status()).toBeLessThan(300);
    const classicBody = (await classic.json()) as { video: { id: string } };
    const classicVideoId = classicBody.video.id;

    // Open the video's production workspace through the Projects destination.
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Projects").click();
    await page.getByText(`Classic probe ${RUN}`).first().click();
    await expect(page.getByRole("heading", { name: `Classic probe ${RUN}` })).toBeVisible();

    // Classic format gets two workspace areas — Director + Inspector.
    await page.getByRole("tab", { name: "Director" }).click();
    const editor = page.getByLabel("Script editor");
    await expect(editor).toHaveValue(/Original narration/);

    // Edit + autosave (1s debounce) → the text persists server-side.
    // The debounce + PATCH round-trip is genuinely slow under load (the
    // sandbox filesystem measured a 5.4s write; the fixed 2.2s sleep raced
    // the in-flight PATCH and read the PRE-save row — the flake this
    // replaces). Await the WRITE itself, per the neighboring test's law:
    // poll the read model until the saved text lands, never guess a delay.
    await editor.fill("Edited narration. The autosave path proves the Director area writes through.");
    await expect(async () => {
      const after = await request.get(`/api/videos/${classicVideoId}`, { headers: { cookie } });
      expect(after.status()).toBeLessThan(500);
      const afterBody = (await after.json()) as { video: { script: string } };
      expect(afterBody.video.script).toContain("Edited narration");
    }).toPass({ timeout: 20_000 });
  });
});

// Stage 4b premium-UX smoke (T-4.14) — pins the five new surfaces:
//
//   • Voice Studio renders the catalog and pronunciations roundtrip through
//     the real route (add via UI → GET, remove via UI → GET)
//   • Cast roster shows identity readiness and the studio shows "Cast in"
//   • the workspace's voice panel deep-links into the Voice Studio
//   • the Research workspace renders its scan rail and empty state
//
// Still no live AI calls — character creation and the pronunciation route are
// deterministic; the research toolbar and analytics niche block are verified
// in the live browser pass instead (they need seeded scan/stats data).
test.describe("Stage 4b premium UX", () => {
  test("voice studio: catalog renders and pronunciations roundtrip (T-4.10/T-4.11)", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");

    // The tenth surface: Voice Studio — a first-class sidebar destination
    // (2026-11 law): page heading, catalog grid.
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Voice Studio").click();
    await expect(page.getByRole("heading", { name: "Voice Studio" })).toBeVisible();
    await expect(page.getByText("Narration voices", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Audition" }).first()).toBeVisible();

    // Pronunciation: add via the UI → persisted server-side.
    await page.getByPlaceholder("Word or phrase (e.g. colonel)").fill("colonel");
    await page.getByPlaceholder("Say it as (e.g. kernel)").fill("kernel");
    await page.getByRole("button", { name: /^Add$/ }).click();
    await expect(page.getByText("colonel", { exact: true })).toBeVisible();
    const saved = await request.get("/api/voices/pronunciations", { headers: { cookie } });
    const savedBody = (await saved.json()) as { entries: { from: string; to: string }[] };
    expect(savedBody.entries).toEqual([{ from: "colonel", to: "kernel" }]);

    // Remove via the chip × → the map is empty again.
    await page.getByRole("button", { name: "Remove colonel" }).click();
    await expect(page.getByText("colonel", { exact: true })).toBeHidden();
    const cleared = await request.get("/api/voices/pronunciations", { headers: { cookie } });
    const clearedBody = (await cleared.json()) as { entries: unknown[] };
    expect(clearedBody.entries).toEqual([]);
  });

  test("logical voice identities retain exact local and HTTP audition routes and saved selection", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([{ name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" }]);
    const headers = { cookie };
    // A real saved keyless HTTP selection (no service is contacted).
    const saved = await request.put("/api/settings/ai", { headers, data: { scope:"capability", capability:"tts", provider:"kokoro", model:"kokoro", baseUrl:"http://127.0.0.1:18765/v1" } });
    expect(saved.status()).toBe(200);
    const before = await (await request.get("/api/settings/ai", { headers })).json();
    expect(before.capabilities.tts.baseUrl).toBe("http://127.0.0.1:18765/v1");
    const library = await (await request.get("/api/voices/library?provider=kokoro", { headers })).json();
    const direct = library.entries.find((e: {transport?:string;voiceId:string}) => e.transport === "local-direct");
    expect(direct.voiceId).toBe("kokoro:am_michael");
    const expanded = library.entries.filter((e: {transport?:string}) => e.transport === "local-direct");
    expect(expanded).toHaveLength(13);
    expect(expanded.filter((e: {auditionOnly?:boolean}) => e.auditionOnly)).toHaveLength(0);
    expect(expanded.find((e: {voiceId:string})=>e.voiceId==="kokoro:bf_emma").locale).toBe("en-GB");
    expect(library.entries.filter((e: {transport?:string}) => e.transport === "http").every((e: {availability:string}) => e.availability === "http-unverified")).toBe(true);
    expect(["local-configured", "local-unavailable"]).toContain(direct.availability);
    const invalid = await request.post("/api/voices/library/audition", { headers, data: { provider: "piper", voiceId: "kokoro:am_michael", transport: "local-direct" } });
    expect(invalid.status()).toBe(400);
    const conflicting = await request.post("/api/settings/ai", { headers, data: { capability: "tts", provider: "kokoro", voice: direct.voiceId, transport: "local-direct", baseUrl: "http://localhost:8880/v1" } });
    expect((await conflicting.json()).ok).toBe(false);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Voice Studio").click();
    const list = page.getByRole("list", {name:"Unified voice library"});
    const search = page.getByRole("textbox", { name: "Search the voice library" });
    const providerFilter = page.getByRole("combobox",{name:"Filter by provider"});
    await expect(list).toBeVisible();
    await providerFilter.click();
    await page.getByRole("option",{name:"kokoro (13)",exact:true}).click();
    await expect(list.getByRole("listitem")).toHaveCount(13);
    const row = list.getByRole("listitem").filter({hasText:/Michael/});
    const route = row.getByRole("combobox",{name:"Audition route for kokoro:am_michael"});
    await expect(route).toHaveValue(direct.availability === "local-configured" ? "local-direct" : "http");
    await route.selectOption("local-direct");
    await expect(row.getByText("Direct local", {exact:true})).toBeVisible();
    if (direct.availability === "local-unavailable") await expect(row.getByText("Local runtime unavailable",{exact:true})).toBeVisible();
    else await expect(row.getByText("Files found · test needed",{exact:true})).toBeVisible();
    await route.selectOption("http");
    await expect(row.getByText("HTTP unverified",{exact:true})).toBeVisible();
    // Search either route's label; preserve one identity and both choices.
    await search.fill("Michael — local Kokoro");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(route).toHaveValue("http");
    await expect(route.locator("option")).toHaveCount(2);
    await search.fill("Emma");
    const emma = list.getByRole("listitem").filter({hasText:/Emma/});
    await expect(list.getByRole("listitem")).toHaveCount(1);
    const emmaRoute = emma.getByRole("combobox",{name:"Audition route for kokoro:bf_emma"});
    await emmaRoute.selectOption("local-direct");
    await expect(emma.getByText("Audition only",{exact:true})).toHaveCount(0);
    await expect(emma.getByText("en-GB",{exact:true})).toBeVisible();
    if (direct.availability === "local-unavailable") {
      await expect(emma.getByText("Local runtime unavailable",{exact:true})).toBeVisible();
      await expect(emma.getByRole("button",{name:/^Audition Emma/})).toBeDisabled();
    }
    // Intercept audition requests in Chromium, never run real synthesis.
    const auditionRequests: unknown[] = [];
    await page.route("**/api/voices/library/audition", async intercepted => {
      auditionRequests.push(intercepted.request().postDataJSON());
      await intercepted.fulfill({status:400,contentType:"application/json",body:JSON.stringify({error:"Fictional transport fixture"})});
    });
    await emmaRoute.selectOption("http");
    await expect(emma.getByText("Audition only",{exact:true})).toHaveCount(0);
    await expect(emma.getByText("HTTP unverified",{exact:true})).toBeVisible();
    await emma.getByRole("button",{name:/^Audition Emma/}).click();
    await expect.poll(() => auditionRequests).toEqual([{provider:"kokoro",voiceId:"bf_emma",transport:"http"}]);
    await page.getByRole("button",{name:"Ready only"}).click();
    await expect(page.getByText("No voices match — widen the filters.")).toBeVisible();
    await page.getByRole("button",{name:"Ready only"}).click();
    await expect(emmaRoute).toHaveValue("http");
    // Configured-presence presentation fixture, not a claim of real runtime readiness.
    await page.route("**/api/voices/library", async intercepted => {
      const actual = await intercepted.fetch();
      const body = await actual.json();
      body.entries = body.entries.map((entry:{provider:string;transport?:string;availability:string}) => entry.provider==="kokoro" && entry.transport==="local-direct" ? {...entry,availability:"local-configured"} : entry);
      await intercepted.fulfill({response:actual,json:body});
    });
    await page.reload();
    await expect(list).toBeVisible();
    await providerFilter.click();
    await page.getByRole("option",{name:"kokoro (13)",exact:true}).click();
    await expect(list.getByRole("listitem")).toHaveCount(13);
    await expect(emmaRoute).toHaveValue("local-direct");
    await expect(emma.getByText("Files found · test needed",{exact:true})).toBeVisible();
    await expect(emma.getByText("Audition only",{exact:true})).toHaveCount(0);
    await emma.getByRole("button",{name:/^Audition Emma/}).click();
    await expect.poll(() => auditionRequests).toEqual([
      {provider:"kokoro",voiceId:"bf_emma",transport:"http"},
      {provider:"kokoro",voiceId:"kokoro:bf_emma",transport:"local-direct"},
    ]);
    // Mobile: native accessible selector stays inside the row.
    await page.setViewportSize({width:390,height:844});
    await search.fill("Emma");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    const geometry = await emmaRoute.evaluate(el => {
      const parent=el.closest("[role=listitem]");
      if (!parent) throw new Error("Missing voice row");
      const select=el.getBoundingClientRect(), row=parent.getBoundingClientRect();
      return {inside:select.left>=row.left && select.right<=row.right, viewport:select.right<=window.innerWidth};
    });
    expect(geometry).toEqual({inside:true,viewport:true});
    await page.setViewportSize({width:1280,height:720});
    const noTransport = await request.post("/api/voices/library/audition", {headers,data:{provider:"kokoro",voiceId:"kokoro:bf_emma"}});
    expect(noTransport.status()).toBe(400);
    await stubIncidentalMusic(page);
    await page.getByRole("navigation", { name:"Main navigation" }).getByText("Settings").click();
    const voiceRow = page.getByText("Text-to-speech narration (and audio transcription)").locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
    await expect(voiceRow.getByRole("button",{name:"Test HTTP server",exact:true})).toBeVisible();
    await expect(voiceRow.getByRole("button",{name:"Test installed local voice"})).toBeVisible();
    // CI intentionally has no installed model. Never synthesize real voice
    // on a developer's configured machine from this synthetic browser test.
    if (direct.availability === "local-unavailable") {
      await voiceRow.getByRole("button",{name:"Test installed local voice"}).click();
      await expect(voiceRow.getByRole("status")).toContainText(/not configured|failed model or runtime verification/);
    }
    const after = await (await request.get("/api/settings/ai", { headers })).json();
    expect(after.capabilities.tts).toEqual(before.capabilities.tts);
  });

  test("cast: roster readiness + the Cast-in section (T-4.9)", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);

    // A character with a complete persona but no art (deterministic — no AI).
    const created = await request.post("/api/characters", {
      headers: { cookie },
      data: {
        name: "Professor Vex",
        role: "Skeptical science storyteller",
        personality: "Wry, curious, allergic to hype.",
        appearance: "Silver-haired, round glasses, dark cardigan.",
        voice: "jam",
        artStyle: "cinematic",
      },
    });
    expect(created.status()).toBe(201);

    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Cast", { exact: true }).click();

    // Roster card + identity readiness chips (Bible done, art not yet).
    await expect(page.getByText("Professor Vex")).toBeVisible();
    await expect(page.getByText("Bible", { exact: true })).toBeVisible();
    await expect(page.getByText("0/3 poses")).toBeVisible();
    await expect(page.getByText("Portrait", { exact: true })).toBeVisible();

    // Open the studio → the Cast-in section explains itself while empty.
    await page.getByText("Professor Vex").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText("Cast in")).toBeVisible();
    await expect(page.getByText(/assign this character in Create/)).toBeVisible();
  });

  test("workspace: the voice panel deep-links to the Voice Studio (T-4.10)", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await stubIncidentalMusic(page);

    const classic = await request.post("/api/videos", {
      headers: { cookie },
      data: {
        topic: `Clone link probe ${RUN}`,
        format: "script",
        script: "A narration that exists so the workspace opens on the Director area.",
        approved: true,
      },
    });
    expect(classic.status()).toBeLessThan(300);

    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Projects").click();
    await page.getByText(`Clone link probe ${RUN}`).first().click();
    await expect(page.getByRole("heading", { name: `Clone link probe ${RUN}` })).toBeVisible();

    // Inspector area (the package surface) → voice panel → clone tab → the
    // deep-link navigates.
    await page.getByRole("tab", { name: "Inspector" }).click();
    await page.getByRole("button", { name: /Change the voice/ }).click();
    await page.getByRole("button", { name: "Clone", exact: true }).click();
    await page.getByText("Manage & clone voices in the Voice Studio").click();
    await expect(page.getByRole("heading", { name: "Voice Studio" })).toBeVisible();
  });

  test("research: scan rail and empty state render (T-4.8)", async ({ page, request }) => {
    const cookie = await register(request);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");

    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Topic Radar").click();
    await expect(page.getByRole("heading", { name: "Topic Radar" })).toBeVisible();
    await expect(page.getByText("Scan a niche")).toBeVisible();
    await expect(page.getByText("Run Topic Radar")).toBeVisible();
    await expect(page.getByText("No scans yet")).toBeVisible();
    // The niche pulse rail renders only with sessions — a fresh account has
    // none, so the empty state (not the pulse) must show.
    await expect(page.getByText("Niche pulse")).toBeHidden();
  });
});

// S98 — the provider-row honesty pass. A live browser audit of the AI
// Providers section found three gaps, all pinned here:
//   • the score line attributed the TOP pick's factors to "yours"
//   • model hints (FREE vs paid) lived only in hover titles — dead on touch
//   • the image test hint said "(real cost)" on together's $0 Free lane
test.describe("S98 settings provider row honesty", () => {
  test("artwork row: attributed priors, explicit model selection and retired/free-test refusal", async ({ page, request }) => {
    const cookie = await register(request);
    await stubIncidentalMusic(page);
    await page.context().addCookies([
      { name: "ibismuh_session", value: cookie.split("=")[1], url: "http://localhost:3000" },
    ]);
    await page.goto("/");
    await page.waitForSelector("nav[aria-label='Main navigation']");
    await page.getByRole("navigation", { name: "Main navigation" }).getByText("Settings").click();
    await page.getByRole("heading", { name: "Settings", exact: true }).waitFor();
    await page.getByRole("heading", { name: "AI Providers" }).scrollIntoViewIfNeeded();

    // The Artwork capability row — the nearest rounded card around the label.
    const artworkRow = page
      .getByText("Thumbnails, storyboard scenes, portraits")
      .locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");

    // Switch the provider to Together AI (the S96 free lane).
    await artworkRow.getByRole("combobox").click();
    await page.getByRole("option", { name: "Together AI (FLUX.1-schnell)" }).click();

    // 1. The score line must attribute YOUR factors after "yours" —
    //    together's own quality prior (0.84 → "quality 84"), not the top
    //    pick zai's 82.
    await expect(artworkRow.getByText(/yours \d+\/100 \(quality prior 84/)).toBeVisible();

    // Retired free model is not suggested. Switching a provider does not
    // automatically choose or pay for a replacement.
    await expect(artworkRow.getByText(/Together FLUX free model was retired/).first()).toBeVisible();
    await expect(artworkRow.getByRole("button",{name:/FLUX\.1-schnell-Free/})).toHaveCount(0);
    await expect(artworkRow.getByText("Cost unverified")).toBeVisible();
    await expect(artworkRow.getByText(/external generation is paused until cost verification/)).toBeVisible();
    // The valid model chip is an explicit choice. Current cost and quality
    // are still unknown; the absence of an automatic replacement is visible.
    await artworkRow.getByRole("button",{name:/FLUX\.1-schnell — Suggested model/}).click();
    await expect(artworkRow.getByText(/FLUX\.1-schnell — Suggested model; output quality and account availability unverified/)).toBeVisible();
    await expect(artworkRow.getByText(/external generation is paused until cost verification/)).toBeVisible();

  });
});
