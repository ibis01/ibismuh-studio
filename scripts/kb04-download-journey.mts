// KB-04 — journey completion: the artifact MP4 + SRT + manifest downloads
// through the REAL delivery UI, against the ready render. Also captures the
// preview WebM. Run: node --import tsx scripts/kb04-download-journey.mts
import fs from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";

const OUT = path.resolve("docs/quality/kb04/journey");
const BASE = "http://localhost:3000";
const SESSION = process.env.KB04_SESSION ?? "";
const PROJECT = process.env.KB04_PROJECT ?? "";
if (!SESSION || !PROJECT) throw new Error("KB04_SESSION and KB04_PROJECT are required");

async function main() {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  await context.addCookies([{ name: "ibismuh_session", value: SESSION, domain: "localhost", path: "/" }]);
  const page = await context.newPage();
  await page.goto(`${BASE}/studio`);
  await page.waitForLoadState("networkidle");
  await page.getByLabel(`Open project Tea: The Leaf That Connected the World`).click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
  console.log("[download] project open");

  // QC & Delivery — SRT download through the UI
  await page.getByRole("tab", { name: "QC & Delivery" }).click();
  await page.waitForTimeout(1000);
  {
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download captions SRT" }).click();
    const file = await dl;
    await file.saveAs(path.join(OUT, "downloaded-plan.srt"));
    console.log(`[download] SRT via UI → ${file.suggestedFilename()}`);
  }
  {
    const dl = page.waitForEvent("download", { timeout: 60_000 });
    await page.getByRole("button", { name: "Download render manifest JSON" }).click();
    const file = await dl;
    await file.saveAs(path.join(OUT, "downloaded-render-manifest.json"));
    console.log(`[download] manifest via UI → ${file.suggestedFilename()}`);
  }

  // Pipeline — the MP4 download through the real artifact card
  await page.getByRole("tab", { name: "Pipeline" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, "journey-21-artifact-card.png") });
  {
    const dl = page.waitForEvent("download", { timeout: 120_000 });
    await page.getByRole("link", { name: "Download the validated render artifact" }).click();
    const file = await dl;
    const target = path.join(OUT, "downloaded-final.mp4");
    await file.saveAs(target);
    const stat = await fs.stat(target);
    console.log(`[download] MP4 via UI → ${target} (${stat.size} bytes)`);
  }

  // preview WebM capture (browser-rendered evidence of the effective plan)
  await page.getByRole("tab", { name: "Lane editor" }).click();
  await page.waitForTimeout(1200);
  const capture = page.getByRole("button", { name: "Capture preview as WebM video" });
  if (await capture.count()) {
    const dl = page.waitForEvent("download", { timeout: 90_000 });
    await capture.click();
    await page.waitForTimeout(20_000);
    await page.getByRole("button", { name: "Capture preview as WebM video" }).click().catch(() => undefined);
    try {
      const file = await dl;
      await file.saveAs(path.join(OUT, "preview-capture.webm"));
      console.log("[download] preview WebM captured");
    } catch (err) {
      console.log("[download] preview capture skipped:", err instanceof Error ? err.message.slice(0, 80) : err);
    }
  }
  await page.screenshot({ path: path.join(OUT, "journey-22-final.png") });
  console.log("[download] complete");
  await browser.close();
}

main().catch((err) => { console.error("[download] FAILED:", err instanceof Error ? err.message : err); process.exit(1); });
