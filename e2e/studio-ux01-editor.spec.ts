// Real /studio editor with an isolated fictional tenant, authored source
// scenes and repository-owned fixture art. No AI, paid providers, rendering
// or production claims. Screenshots are of the actual authenticated surface.
import { expect, test, type APIRequestContext } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const run = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
const email = `ux01-${run}@ibismuh.test`;
const password = "ux01-editor-test-123";
const title = "Wilderness to city — workspace fixture";
const base = "http://localhost:3000";
let cookie = "";
const fixtureKeys: string[] = [];

async function runtime() {
  const localEnv = await readFile(".env", "utf8").catch(() => "");
  for (const line of localEnv.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  return { db: (await import("../src/lib/db")).db, storage: await import("../src/lib/ibismuh/storage") };
}

async function seed(request: APIRequestContext) {
  const registered = await request.post("/api/auth/register", { data: { name: "Studio UX fixture", email, password } });
  expect(registered.status()).toBe(201);
  const body = await registered.json();
  if (body.verification?.url) await request.get(body.verification.url);
  cookie = (registered.headers()["set-cookie"] ?? "").split(";")[0];
  expect(cookie).toMatch(/^ibismuh_session=/);
  const headers = { cookie };
  const made = await request.post("/api/projects", { headers, data: {
    lane: "story", title, topic: "From wilderness to city",
    scenes: [
      { narration: "A quiet forest surrounds a lake at dawn.", visualIntent: "Lake at dawn" },
      { narration: "A city skyline glows in the evening light.", visualIntent: "City at dusk" },
    ],
  } });
  expect(made.status()).toBe(201);
  const id = (await made.json()).project.id as string;
  const compiled = await request.post(`/api/projects/${id}/plan`, { headers });
  expect(compiled.status()).toBe(201);
  const scenes = (await compiled.json()).planRevision.laneScenes as { id: string }[];
  expect(scenes).toHaveLength(2);
  const { db, storage } = await runtime();
  const project = await db.studioProject.findUniqueOrThrow({ where: { id } });
  // Explicit synthetic UI fixtures, not a generated or approved render.
  for (const [index, scene] of scenes.entries()) {
    // Existing repository transition-preview imagery, for this UI fixture only.
    const bytes = await readFile(`public/transitions/scene-${index === 0 ? "a" : "b"}.jpg`);
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const storageKey = `e2e/ux01/${run}/scene-${index}.jpg`;
    fixtureKeys.push(storageKey);
    await storage.put(storageKey, bytes, { system: true });
    await db.mediaAsset.create({ data: {
      organizationId: project.organizationId, videoId: null, kind: "image", sourceKind: "builtin", provider: "ux01-fixture",
      providerAssetId: `${run}-${index}`, storageKey, contentHash: checksum, bytes: bytes.length,
      width: 640, height: 360, licenseLabel: "Existing UI test fixture (not export evidence)",
      rightsStatus: "approved", verificationStatus: "pass",
    } });
    await db.assetRecord.create({ data: {
      organizationId: project.organizationId, projectId: id, assetId: `img-${scene.id}`, kind: "image", sourceKind: "reused",
      provider: "ux01-fixture", storageKey, contentHash: checksum, bytes: bytes.length, width: 640, height: 360, license: "Existing UI test fixture (not export evidence)", sceneRef: scene.id,
    } });
  }
}

test.afterAll(async ({ request }) => {
  if (!cookie) return;
  const login = await request.post("/api/auth/login", { data: { email, password } });
  if (login.ok()) {
    const pair = (login.headers()["set-cookie"] ?? "").split(";")[0];
    if (pair) await request.post("/api/account/delete", { headers: { cookie: pair }, data: { confirm: "DELETE" } });
  }
  if (fixtureKeys.length) {
    const { storage } = await runtime();
    for (const key of fixtureKeys) await storage.remove(key).catch(() => undefined);
  }
});

test("professional native editor: real controls, keyboard, four viewports", async ({ page, request }, info) => {
  test.setTimeout(180_000);
  await seed(request);
  await page.context().addCookies([{ name: "ibismuh_session", value: cookie.slice("ibismuh_session=".length), url: base }]);
  await page.goto("/studio");
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
  await page.getByRole("tab", { name: "Lane editor" }).click();
  const monitor = page.getByRole("region", { name: "Program monitor" });
  const storyboard = page.getByRole("region", { name: "Storyboard and scene controls" });
  const timeline = page.getByRole("slider", { name: "Timeline — click or drag to seek" });
  const sceneRail = storyboard.getByRole("listbox", { name: "Scenes" });
  await expect(sceneRail.getByRole("option")).toHaveCount(2);
  await expect(sceneRail.locator("img").first()).toHaveJSProperty("naturalWidth", 640);
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width >= 768 ? 900 : 844 });
    await page.evaluate(() => document.fonts.ready);
    await monitor.evaluate((el) => el.closest('[role="tabpanel"]')?.scrollTo({ top: 0 }));
    await expect(monitor.getByRole("heading", { name: "Program monitor" })).toBeInViewport();
    await expect(monitor.getByRole("button", { name: "Play preview" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const canvas = monitor.locator("canvas");
    const bounds = await canvas.boundingBox();
    if (!bounds) throw new Error("Preview canvas has no visible bounds");
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    await page.screenshot({ path: info.outputPath(`studio-ux01-${width}.png`) });
    // Playback and keyboard transport use the real canvas clock.
    await monitor.getByLabel("Preview player — press space to play or pause").focus();
    await page.keyboard.press("Space");
    await expect(monitor.getByRole("button", { name: "Pause preview" })).toBeVisible();
    await page.keyboard.press("Space");
    await expect(monitor.getByRole("button", { name: "Play preview" })).toBeVisible();
    await timeline.focus();
    await page.keyboard.press("Home");
    await expect(timeline).toHaveAttribute("aria-valuenow", "0");
    await page.keyboard.press("ArrowRight");
    await expect(timeline).toHaveAttribute("aria-valuenow", "500");
    await sceneRail.getByRole("option").nth(1).click();
    await expect(sceneRail.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await page.getByRole("button", { name: "Render workspace" }).click();
    await expect(page.getByRole("tab", { name: "Pipeline" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Background music — optional", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: "Lane editor" }).click();
    if (width < 1280) {
      await page.getByRole("button", { name: "Inspector", exact: true }).click();
      await expect(page.getByRole("region", { name: "Selection summary" })).toBeVisible();
      await page.getByRole("button", { name: "Inspector", exact: true }).click();
    }
  }
});
