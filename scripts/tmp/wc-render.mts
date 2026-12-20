import fs from "node:fs";
import { installGraphicsFontMetrics } from "../../src/lib/ibismuh/graphics/font-metrics";
import { renderGraphics } from "../../src/lib/ibismuh/graphics/render";
import { validateGraphicsDoc } from "../../src/lib/ibismuh/graphics/types";
import { compileVisualProduction } from "../../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../../src/lib/ibismuh/graphics/authoring/style-bible";
import { waterCyclePlan, waterCycleRegistry } from "../../src/lib/ibismuh/graphics/authoring/fixtures/water-cycle";
installGraphicsFontMetrics();
const result = compileVisualProduction(waterCyclePlan(waterCycleRegistry()), defaultArtDirection(), waterCycleRegistry());
if (result.doc === null) { console.error("refused"); process.exit(1); }
const v = validateGraphicsDoc(result.doc);
if (v.doc === null) { console.error("doc invalid"); process.exit(1); }
const outDir = "/home/z/my-project/gfx05-water-cycle/render";
const r = await renderGraphics(v.doc, { outDir });
console.log("fixture mp4:", r.file, fs.statSync(r.file).size, "bytes");
