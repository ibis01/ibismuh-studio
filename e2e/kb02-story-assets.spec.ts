import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Playwright runs in a separate Node process from Next. Load the same local
// bootstrap values before importing Prisma/storage so both processes address
// the identical SQLite file and upload root.
async function runtime() {
  const localEnv = await readFile(".env", "utf8").catch(() => "");
  for (const line of localEnv.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return { db: await import("../src/lib/db"), storage: await import("../src/lib/ibismuh/storage") };
}

// KB-02 closure: this is deliberately a browser-page proof, not an
// APIRequestContext-only report. The API is used only to establish the local
// fixture (account/project/plan); every asset-library action is performed by
// Chromium against /studio.
const RUN = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const PASSWORD = "kb02-ui-pass-123";
const EMAIL_A = `kb02-ui-a-${RUN}@ibismuh.test`;
const EMAIL_B = `kb02-ui-b-${RUN}@ibismuh.test`;
const accounts = [EMAIL_A, EMAIL_B];

async function register(request: APIRequestContext, email: string): Promise<string> {
  const res = await request.post("/api/auth/register", {
    data: { name: "KB02 UI Fixture", email, password: PASSWORD },
  });
  expect(res.status()).toBe(201);
  const body = (await res.json()) as { verification?: { url?: string } };
  if (body.verification?.url) await request.get(body.verification.url);
  const raw = res.headers()["set-cookie"];
  const cookie = (Array.isArray(raw) ? raw[0] : raw)?.split(";")[0] ?? "";
  expect(cookie.startsWith("ibismuh_session=")).toBe(true);
  return cookie.slice("ibismuh_session=".length);
}

async function signIn(page: Page, session: string): Promise<void> {
  await page.context().clearCookies();
  await page.context().addCookies([{ name: "ibismuh_session", value: session, domain: "localhost", path: "/" }]);
}

async function createProject(request: APIRequestContext, session: string, title: string) {
  const res = await request.post("/api/projects", {
    headers: { cookie: `ibismuh_session=${session}` },
    data: {
      lane: "story",
      title,
      topic: "Making tea: water, kettle, leaves, brewing, pouring and sharing",
      contentPolicy: "standard",
    },
  });
  expect(res.status(), "story project creation").toBe(201);
  return ((await res.json()) as { project: { id: string } }).project.id;
}

async function seedCatalog(email: string): Promise<string[]> {
  const { db: dbModule, storage } = await runtime();
  const db = dbModule.db;
  const user = await db.user.findUnique({ where: { email }, include: { memberships: true } });
  const organizationId = user?.memberships[0]?.organizationId;
  expect(organizationId, "fixture account has an organization").toBeTruthy();
  const root = `e2e/kb02/${RUN}`;
  const files = ["story-01.png", "story-02.png", "story-03.png"];
  const ids: string[] = [];
  for (const [index, file] of files.entries()) {
    const bytes = await readFile(`scripts/golden/story/thumbs/${file}`);
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const key = `${root}/${file}`;
    const thumbKey = `${root}/${file.replace(".png", ".thumb.png")}`;
    await storage.put(key, bytes, { system: true });
    await storage.put(thumbKey, bytes, { system: true });
    const row = await db.mediaAsset.create({
      data: {
        organizationId: organizationId as string,
        videoId: null,
        kind: "image",
        sourceKind: "stock",
        provider: "fixture",
        providerAssetId: `${RUN}-${index}`,
        sourcePageUrl: "https://commons.wikimedia.org/wiki/Commons:CC0",
        storageKey: key,
        contentHash: checksum,
        bytes: bytes.length,
        width: 1920,
        height: 1080,
        licenseLabel: "CC0-1.0",
        licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
        attributionRequired: false,
        attributionText: "Wikimedia Commons CC0 fixture",
        rightsStatus: "approved",
        verificationStatus: "pass",
        verificationJson: JSON.stringify({ fixture: true, checksum, thumbnailKey: thumbKey }),
        requestJson: JSON.stringify({ subject: ["tea", "kettle", "leaves"], action: ["boiling", "brewing", "pouring"], focalRegion: index === 1 ? "right" : "center", thumbnailKey: thumbKey, faceStatus: "none" }),
      },
    });
    ids.push(row.id);
  }
  return ids;
}

test.describe.serial("KB-02 Story asset library — real Chromium journey", () => {
  let sessionA = "";
  let sessionB = "";
  let projectA = "";
  let projectA2 = "";
  let projectB = "";

  test.afterAll(async ({ request }) => {
    for (const email of accounts) {
      const login = await request.post("/api/auth/login", { data: { email, password: PASSWORD } });
      if (!login.ok()) continue;
      const cookie = ((login.headers()["set-cookie"] as string | undefined) ?? "").split(";")[0];
      if (cookie) await request.post("/api/account/delete", { headers: { cookie, "Content-Type": "application/json" }, data: { confirm: "DELETE" } });
    }
  });

  test("plan, browse, select, replace, approve, reload, reuse and export in the Story editor", async ({ request, page }) => {
    test.setTimeout(180_000);
    sessionA = await register(request, EMAIL_A);
    sessionB = await register(request, EMAIL_B);
    projectA = await createProject(request, sessionA, `KB02 tea primary ${RUN}`);
    projectA2 = await createProject(request, sessionA, `KB02 tea reuse ${RUN}`);
    expect(projectA2).toBeTruthy();
    projectB = await createProject(request, sessionB, `KB02 isolated ${RUN}`);
    expect(projectB).toBeTruthy();
    const assetIds = await seedCatalog(EMAIL_A);
    await seedCatalog(EMAIL_B);

    await signIn(page, sessionA);
    await page.goto("/studio");
    await page.getByLabel(`Open project KB02 tea primary ${RUN}`).click();
    await page.getByRole("tab", { name: "Brief" }).click();
    await page.getByLabel("Compile plan with the AI planner").click();
    await expect(page.locator('[data-sonner-toast]').getByText("Plan compiled", { exact: true })).toBeVisible({ timeout: 60_000 });
    const storyAssets = await page.evaluate(async (id) => {
      const response = await fetch(`/api/projects/${id}/story-assets`);
      return { status: response.status, body: await response.json() };
    }, projectA) as { status: number; body: { scenes?: Array<{ match?: { status?: string; candidates?: Array<{ asset: { id: string }; previewUrl?: string }> } }> } };
    expect(storyAssets.status).toBe(200);
    expect(storyAssets.body.scenes?.[0]?.match?.status, `first scene must have a deterministic match: ${JSON.stringify(storyAssets.body)}`).toBe("matched");
    const previewUrl = storyAssets.body.scenes?.[0]?.match?.candidates?.[0]?.previewUrl;
    expect(previewUrl).toMatch(/^\/api\/media-assets\//);
    expect(await page.evaluate(async (url) => (await fetch(url)).status, previewUrl as string)).toBe(200);
    await page.getByRole("tab", { name: "Lane editor" }).click();
    await page.getByRole("listbox", { name: "Scenes" }).getByRole("option").first().click();
    await expect(page.getByRole("region", { name: "Scene transition" })).toContainText("Applied: Hard Cut");
    await expect(page.getByRole("region", { name: "Scene transition", exact: true })).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Scene Smart Motion", exact: true })).toHaveCount(1);
    await expect(page.getByLabel("Smart Motion mode")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Apply Smart Motion" })).toBeDisabled();
    await expect(page.getByLabel("Transition style")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Save transition" })).toBeDisabled();
    await page.getByRole("listbox", { name: "Scenes" }).getByRole("option").nth(1).click();
    await expect(page.getByRole("region", { name: "Scene transition" })).toContainText("Measure narration before editing a boundary.");
    await expect(page.getByRole("region", { name: "Scene transition", exact: true })).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Scene Smart Motion", exact: true })).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Scene Smart Motion", exact: true })).toContainText("Measure narration before adding Smart Motion.");
    await expect(page.getByLabel("Transition style")).toHaveValue("cut");
    await expect(page.getByRole("button", { name: "Save transition" })).toBeDisabled();
    await page.getByRole("listbox", { name: "Scenes" }).getByRole("option").first().click();
    await expect(page.getByText("Reusable image & motion library", { exact: true })).toBeVisible();
    const image0 = page.locator(`img[alt="candidate ${assetIds[0]}"]`);
    const image1 = page.locator(`img[alt="candidate ${assetIds[1]}"]`);
    await expect(image0).toBeVisible({ timeout: 30_000 });
    await expect(image0).toHaveJSProperty("naturalWidth", 1920);
    await expect(image1).toHaveJSProperty("naturalWidth", 1920);
    // Wait for the real successful action response before another decision or
    // reload; a click is not evidence that a server-side write has settled.
    for (const [image, name] of [[image0,"Select"],[image1,"Replace"],[image1,"Approve"]] as const) {
      const button=image.locator("xpath=../..").getByRole("button",{name});
      await expect(button).toBeEnabled();
      const response=page.waitForResponse(r=>r.url().endsWith(`/api/projects/${projectA}/story-assets`)&&r.request().method()==="POST");
      // Hold delivery of the actual successful approval response to force a
      // deterministic pending window, not a fabricated API result or sleep.
      const pattern=`**/api/projects/${projectA}/story-assets`;
      let release=()=>{};
      if(name==="Approve"){
        const gate=new Promise<void>(resolve=>{release=resolve;});
        await page.route(pattern,async route=>{
          if(route.request().method()!=="POST")return route.continue();
          const actual=await route.fetch();await gate;await route.fulfill({response:actual});
        });
      }
      try {
        await button.click();
        if(name==="Approve"){
          await expect(page.getByText("Saving asset decision…",{exact:true})).toBeVisible();
          await expect(button).toBeDisabled();
          await expect(page.getByRole("button",{name:"Decline all"})).toBeDisabled();
        }
      } finally { release(); }
      expect((await response).ok(),`${name} decision completed`).toBeTruthy();
      if(name==="Approve")await page.unroute(pattern);
      await expect(page.getByText("Saving asset decision…",{exact:true})).toBeHidden();
    }
    await page.reload();
    await page.getByRole("tab", { name: "Lane editor" }).click();
    await page.getByRole("option").first().click();
    await expect(page.locator(`img[alt="candidate ${assetIds[1]}"]`)).toBeVisible();
    const restored = await page.evaluate(async (id) => (await (await fetch(`/api/projects/${id}/story-assets`)).json()).scenes[0].selection, projectA) as { assetId: string; status: string };
    expect(restored).toEqual(expect.objectContaining({ assetId: assetIds[1], status: "approved", reason: expect.any(String) }));

    // KB-04 regression: the post-approval bound AssetRecord points at the
    // same library storage key that render uses, not db/assets. Seed that
    // binding (without invoking unrelated unapproved image generation) and
    // exercise the browser's actual preview endpoint, including revocation.
    const { db: boundDbModule } = await runtime();
    const library = await boundDbModule.db.mediaAsset.findUniqueOrThrow({ where: { id: assetIds[1] } });
    if (!library.storageKey || !library.contentHash) throw new Error("fixture image is missing storage/provenance");
    const bound = await boundDbModule.db.assetRecord.create({ data: {
      projectId: projectA, organizationId: library.organizationId, assetId: "img-s1", kind: "image", sourceKind: "reused", provider: library.provider,
      storageKey: library.storageKey, contentHash: library.contentHash, width: library.width, height: library.height, bytes: library.bytes, sceneRef: "s1", license: library.licenseLabel ?? "CC0-1.0",
    } });
    const boundUrl = `/api/assets/${bound.id}`;
    const loaded = await page.evaluate(async (url) => {
      const res = await fetch(url); const data = await res.arrayBuffer();
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", data))).map((v) => v.toString(16).padStart(2,"0")).join("");
      return { status: res.status, digest };
    }, boundUrl);
    expect(loaded).toEqual({ status: 200, digest: library.contentHash });
    await boundDbModule.db.mediaAsset.update({ where: { id: library.id }, data: { rightsStatus: "restricted" } });
    try { expect(await page.evaluate(async (url) => (await fetch(url)).status, boundUrl)).toBe(404); }
    finally { await boundDbModule.db.mediaAsset.update({ where: { id: library.id }, data: { rightsStatus: "approved" } }); }

    await page.getByRole("option").nth(1).click();
    const declineResponse=page.waitForResponse(r=>r.url().endsWith(`/api/projects/${projectA}/story-assets`)&&r.request().method()==="POST");
    await page.getByRole("button", { name: "Decline all" }).click();
    expect((await declineResponse).ok()).toBeTruthy();
    await expect(page.getByText("Saving asset decision…",{exact:true})).toBeHidden();
    const declined = await page.evaluate(async (id) => (await (await fetch(`/api/projects/${id}/story-assets`)).json()).scenes[1].selection, projectA) as { assetId: string | null; status: string };
    expect(declined.status).toBe("declined");

    // The approved library image is reusable in another authorized project.
    await page.getByLabel(`Open project KB02 tea reuse ${RUN}`).click();
    await page.getByRole("tab", { name: "Brief" }).click();
    await page.getByLabel("Compile plan with the AI planner").click();
    await expect(page.locator('[data-sonner-toast]').getByText("Plan compiled", { exact: true })).toBeVisible({ timeout: 60_000 });
    await page.getByRole("tab", { name: "Lane editor" }).click();
    await page.getByRole("option").first().click();
    await expect(page.locator('img[alt^="candidate "]').first()).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`img[alt="candidate ${assetIds[1]}"]`)).toBeVisible();

    // Export is initiated by the actual delivery UI, not by an API-only call.
    await page.getByRole("tab", { name: "QC & Delivery" }).click();
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download render manifest JSON" }).click();
    await download;

    // A second tenant sees neither the project nor its shared catalog bytes.
    await signIn(page, sessionB);
    await page.goto("/studio");
    await expect(page.getByLabel(`Open project KB02 tea primary ${RUN}`)).toHaveCount(0);
    const crossTenant = await page.evaluate(async (id) => {
      const response = await fetch(`/api/projects/${id}/story-assets`);
      return response.status;
    }, projectA);
    expect([403, 404]).toContain(crossTenant);
    expect(await page.evaluate(async (url) => (await fetch(url)).status, boundUrl)).toBe(404);
  });
});
