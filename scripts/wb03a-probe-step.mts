import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

buildHouseFixtures();
const svgDoc = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="1600" height="1000">${fx.artworkSvg}</svg>`;
const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoc)}`;
const { browser } = await launchRenderBrowser("probe-step");
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await context.route("**/*", (r) => r.abort());
  const page = await context.newPage();
  await page.setContent("<!doctype html><html><body><canvas id=c></canvas></body></html>", { waitUntil: "load" });
  const step1 = await page.evaluate(async (uri) => {
    const img = new Image();
    await new Promise<void>(function (res, rej) {
      img.onload = () => res();
      img.onerror = () => rej(new Error("image load failed"));
      img.src = uri;
    });
    return { nw: img.naturalWidth, nh: img.naturalHeight };
  }, dataUri);
  console.log("step1 image:", JSON.stringify(step1));
  await context.close();
} finally {
  await browser.close();
}
