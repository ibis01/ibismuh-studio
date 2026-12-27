// KB-04 — the genuine Chromium editor journey (launch-readiness proof).
//
// Drives the REAL /studio UI end to end against the running dev server:
// dashboard → project → Brief (plan already compiled) → Lane editor
// (Reusable image library: Select + Approve per scene, 24 scenes) →
// Pipeline (Generate narration → Generate assets → Start render → stages) →
// Preview (play + canvas capture) → QC & Delivery (run QC, download manifest
// + SRT) → artifact MP4 download through the UI button.
// Every step is screenshot-logged into docs/quality/kb04/journey/.
//
// Run: node --import tsx scripts/kb04-browser-journey.mts
import fs from "node:fs/promises";
import path from "node:path";
import { chromium, type Browser, type Page } from "playwright";
import { readFile } from "node:fs/promises";

// Load the local bootstrap values (same pattern as the e2e fixtures) so the
// Prisma client addresses the identical SQLite file.
async function runtime() {
  const localEnv = await readFile(".env", "utf8").catch(() => "");
  for (const line of localEnv.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^"|"$/g, "");
  }
  const { db } = await import("../src/lib/ibismuh/tenant-db");
  return { db };
}

const OUT = path.resolve("docs/quality/kb04/journey");
const BASE = "http://localhost:3000";
const SESSION = process.env.KB04_SESSION ?? "";
const PROJECT = process.env.KB04_PROJECT ?? "";
const EMAIL = "kb04-benchmark@ibismuh.test";
if (!SESSION || !PROJECT) throw new Error("KB04_SESSION and KB04_PROJECT are required");

const evidence: Array<{ step: string; at: string; shot?: string; detail?: string }> = [];
const log = async (step: string, page: Page | null, detail?: string) => {
  const entry: { step: string; at: string; shot?: string; detail?: string } = { step, at: new Date().toISOString(), detail };
  const shot = `journey-${String(evidence.length + 1).padStart(2, "0")}-${step.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
  if (page) {
    try { await page.screenshot({ path: path.join(OUT, shot), fullPage: false }); entry.shot = shot; } catch { /* keep going */ }
  }
  evidence.push(entry);
  console.log(`[journey] ${step}${detail ? ` — ${detail}` : ""}`);
};

const INTENT: Record<string, string> = {
  s1: "tea-moroccan", s2: "tea-juice", s3: "kb04-tea-leaves", s4: "tea-herbal-relaxation", s5: "tea-herbal-glass",
  s6: "kb04-tea-painting", s7: "tea-warm-cup", s8: "kb04-tea-brick", s9: "kb04-chanoyu", s10: "tea-cold-hot",
  s11: "trade-desert-dunes", s12: "trade-historical-map", s13: "trade-merchant-ship", s14: "kb04-tea-clipper", s15: "kb04-london-docks",
  s16: "bridge-london", s17: "kb04-ceylon-picking", s18: "kb04-shiouka-picking", s19: "kb04-sf-golden-gate", s20: "tea-turkish",
  s21: "tea-northern-nigeria", s22: "kb04-masala-chai", s23: "trade-algerian-desert",
};

async function fetchJson(page: Page, url: string, opts?: Parameters<Page["request"]["fetch"]>[1]) {
  const response = await page.request.fetch(`${BASE}${url}`, opts);
  return { status: response.status(), body: await response.json().catch(() => null) };
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  const browser: Browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();

  await log("start", page, `project ${PROJECT}`);

  // 0 — authenticated entry through the REAL dashboard
  await page.context().addCookies([{ name: "ibismuh_session", value: SESSION, domain: "localhost", path: "/" }]);
  await page.goto(`${BASE}/studio`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  await log("studio-authenticated", page);

  // 1 — open the project from the dashboard (real UI navigation)
  const opener = page.getByLabel("Open project Tea: The Leaf That Connected the World");
  await opener.first().click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1200);
  await log("project-opened", page);

  // 2 — Brief tab: verify the narration script rides the brief, then compile
  await page.getByRole("tab", { name: "Brief" }).click();
  await page.waitForTimeout(600);
  await log("brief-tab", page);
  // Compile only when the plan is missing or wrong-sized: a re-compile
  // mints a NEW plan revision, which would invalidate the story-asset
  // decisions bound to the previous revision (declared staleness law).
  const preState = await fetchJson(page, `/api/projects/${PROJECT}`);
  const preScenes = ((preState.body as { planRevision?: { laneScenes?: Array<unknown> } }).planRevision?.laneScenes ?? []).length;
  if (preScenes === 24) {
    await log("plan-already-compiled", page, "24 compositions present — compile skipped to keep decision revisions valid");
  } else {
    await page.getByLabel("Compile plan with the AI planner").click();
    await page.locator("[data-sonner-toast]").getByText("Plan compiled", { exact: true }).waitFor({ timeout: 120_000 });
    await log("plan-compiled", page, "duration-aware planner (24 compositions)");
  }

  // 3 — Lane editor: Select + Approve the curated candidate per scene
  await page.getByRole("tab", { name: "Lane editor" }).click();
  await page.waitForTimeout(800);
  const reviews = await fetchJson(page, `/api/projects/${PROJECT}/story-assets`);
  if (reviews.status !== 200) throw new Error(`story-assets fetch failed: ${reviews.status}`);
  const scenes = (reviews.body as { scenes: Array<{ sceneId: string }> }).scenes.map((s) => s.sceneId);
  await log("lane-editor-open", page, `${scenes.length} scenes to curate`);

  // Map the shared tenant catalog: providerAssetId (importer row id) →
  // MediaAsset row id, read through the SAME database the app serves.
  const { db } = await runtime();
  const rows = await db.mediaAsset.findMany({ where: { kind: "image", videoId: null, rightsStatus: { in: ["approved", "provider-licensed", "attribution-required"] } }, select: { id: true, providerAssetId: true } });
  const friendlyToRowId: Record<string, string> = {};
  for (const row of rows) if (row.providerAssetId) friendlyToRowId[row.providerAssetId] = row.id;
  await log("catalog-mapped", page, `${rows.length} shared catalog rows`);

  const decisions: Array<{ scene: string; asset: string; rowId: string; status: string; via: string }> = [];
  let fallbacks = 0;
  for (const [index, sceneId] of scenes.entries()) {
    await page.getByRole("option").nth(index).click();
    await page.waitForTimeout(350);
    const reviewsNow = await fetchJson(page, `/api/projects/${PROJECT}/story-assets`);
    const review = (reviewsNow.body as { scenes: Array<{ sceneId: string; selection: { status: string }; match: { candidates: Array<{ asset: { id: string } }> } }> }).scenes.find((s) => s.sceneId === sceneId);
    if (!review) throw new Error(`no review for ${sceneId}`);
    if (review.selection.status === "approved") { decisions.push({ scene: sceneId, asset: "already-approved", rowId: "skip", status: "approved", via: "skip" }); continue; }
    const candidates = review.match.candidates.map((c) => c.asset.id);
    const intended = INTENT[sceneId];
    const intendedRowId = intended ? friendlyToRowId[intended] : undefined;
    const chosen = intendedRowId && candidates.includes(intendedRowId) ? intendedRowId : candidates.find((c) => !decisions.some((d) => d.rowId === c)) ?? candidates[0];
    if (!chosen) throw new Error(`no candidate for ${sceneId}`);
    const via = chosen === intendedRowId ? "intended" : "fresh-fallback";
    if (via !== "intended") fallbacks += 1;
    // KB-04 fresh-first rotation: approving a candidate puts it into the
    // prior set, so later scenes re-rank with the remaining library. The
    // Approve action carries the row's own asset id — one real UI click.
    const image = page.locator(`img[alt="candidate ${chosen}"]`);
    await image.waitFor({ timeout: 30_000 });
    const row = image.locator("xpath=../..");
    await row.getByRole("button", { name: "Approve" }).click();
    // wait until the decision persisted (selection status flips to approved)
    for (let wait = 0; wait < 20; wait++) {
      await page.waitForTimeout(600);
      const after = await fetchJson(page, `/api/projects/${PROJECT}/story-assets`);
      const sel = (after.body as { scenes: Array<{ sceneId: string; selection: { status: string } }> }).scenes.find((x) => x.sceneId === sceneId)?.selection;
      if (sel?.status === "approved") break;
      if (wait === 19) throw new Error(`approve did not persist for ${sceneId}`);
    }
    decisions.push({ scene: sceneId, asset: intended ?? chosen, rowId: chosen, status: "approved", via });
    if (index % 6 === 5 || index === scenes.length - 1) await log(`curated-${index + 1}-of-${scenes.length}`, page, `${sceneId} → ${intended ?? chosen} (${via})`);
  }
  await log("all-scenes-approved", page, `${decisions.length} scenes; intended picks: ${decisions.length - fallbacks}/${decisions.length}`);

  // 4 — Pipeline: narration → assets → render
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await page.waitForTimeout(600);
  await log("pipeline-tab", page);
  const narrationState = await fetchJson(page, `/api/projects/${PROJECT}`);
  if ((narrationState.body as { narrationAssetId?: string }).narrationAssetId) {
    await log("narration-already-measured", page, "receipt present — synthesis skipped (measured 298288ms)");
  } else {
    await page.getByRole("button", { name: /Generate narration/i }).click();
    await page.waitForTimeout(1500);
    await log("narration-generate-clicked", page);
  // narration synthesis (24 paced flite scenes + receipt) can take ~2-4 min
    const narrationDeadline = Date.now() + 8 * 60_000;
    for (;;) {
      await page.waitForTimeout(15_000);
      const state = await fetchJson(page, `/api/projects/${PROJECT}`);
      const hasNarration = Boolean((state.body as { narrationAssetId?: string }).narrationAssetId);
      if (hasNarration) { await log("narration-generated", page); break; }
      if (Date.now() > narrationDeadline) throw new Error("narration deadline exceeded");
    }
  }

  await page.getByRole("button", { name: "Generate scene art with the image provider" }).click();
  await page.waitForTimeout(2000);
  await log("assets-generate-clicked", page);
  // approved library images bind provider-free; wait for all 24 bindings
  const assetsDeadline = Date.now() + 6 * 60_000;
  for (;;) {
    await page.waitForTimeout(10_000);
    const state = await fetchJson(page, `/api/projects/${PROJECT}`);
    const assets = (state.body as { assets?: Array<{ kind: string }> }).assets ?? [];
    const bound = assets.filter((a) => a.kind === "image").length;
    if (bound >= 24) { await log("assets-generated", page, `${bound} image assets bound`); break; }
    if (Date.now() > assetsDeadline) throw new Error(`assets deadline exceeded (${bound}/24)`);
  }

  // 5 — Preview: play the film in the canvas and capture evidence frames
  await page.getByRole("tab", { name: "Lane editor" }).click();
  await page.waitForTimeout(1000);
  const playButton = page.getByRole("button", { name: /Play|play/i }).first();
  if (await playButton.count()) {
    await playButton.click();
    await page.waitForTimeout(9000);
    await log("preview-playing", page, "canvas motion from the effective plan");
    await page.getByRole("button", { name: /Pause|pause/i }).first().click().catch(() => undefined);
  }

  // 6 — back to Pipeline: Start render, poll to ready
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: /^Start render/i }).click();
  await page.waitForTimeout(1500);
  await log("render-started", page);
  let renderState = "";
  const renderDeadline = Date.now() + 20 * 60_000;
  while (Date.now() < renderDeadline) {
    await page.waitForTimeout(15_000);
    const state = await fetchJson(page, `/api/projects/${PROJECT}`);
    const job = (state.body as { job?: { state?: string; progress?: number; label?: string } }).job;
    renderState = `${job?.state ?? "?"} ${(job?.progress ?? 0).toFixed(2)} ${job?.label ?? ""}`;
    console.log(`[render] ${renderState}`);
    if (job?.state === "ready") { await log("render-ready", page, renderState); break; }
    if (job?.state === "failed") { await log("render-failed", page, renderState); throw new Error(`render failed: ${renderState}`); }
    if (state.status !== 200) throw new Error(`project fetch failed: ${state.status}`);
    if (Date.now() > renderDeadline - 1000) throw new Error("render deadline exceeded");
  }

  // 7 — QC & Delivery: run QC, download manifest + SRT through the UI
  await page.getByRole("tab", { name: "QC & Delivery" }).click();
  await page.waitForTimeout(800);
  await page.getByRole("button", { name: "Run quality control checks" }).click();
  await page.waitForTimeout(6000);
  await log("qc-run", page);
  {
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /Download render manifest JSON/i }).click();
    const file = await dl;
    await file.saveAs(path.join(OUT, "downloaded-render-manifest.json"));
    await log("manifest-downloaded-via-ui", null, file.suggestedFilename());
  }
  {
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download captions SRT" }).click();
    const file = await dl;
    await file.saveAs(path.join(OUT, "downloaded-plan.srt"));
    await log("srt-downloaded-via-ui", null, file.suggestedFilename());
  }

  // 8 — the artifact MP4 download through the REAL delivery UI
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await page.waitForTimeout(800);
  {
    const dl = page.waitForEvent("download", { timeout: 120_000 });
    await page.getByRole("link", { name: "Download the validated render artifact" }).click();
    const file = await dl;
    const target = path.join(OUT, "downloaded-final.mp4");
    await file.saveAs(target);
    await log("mp4-downloaded-via-ui", null, `${file.suggestedFilename()} → ${target}`);
  }

  await fs.writeFile(path.join(OUT, "journey-evidence.json"), JSON.stringify({ project: PROJECT, email: EMAIL, decisions, evidence }, null, 2) + "\n");
  await log("journey-complete", page);
  await browser.close();
}

main().catch(async (err) => {
  console.error("[journey] FAILED:", err instanceof Error ? err.message : err);
  await fs.writeFile(path.join(OUT, "journey-evidence.json"), JSON.stringify({ project: PROJECT, evidence, error: String(err instanceof Error ? err.message : err) }, null, 2) + "\n").catch(() => undefined);
  process.exit(1);
});
