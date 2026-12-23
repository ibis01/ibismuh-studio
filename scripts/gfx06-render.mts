import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { compileVisualProduction } from "../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { waterCycleRegistry, waterCyclePlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/water-cycle";
import { batteryLampRegistry, batteryLampPlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/battery-lamp";

for (const [name, registry, plan] of [
  ["water", waterCycleRegistry(), waterCyclePlan],
  ["battery", batteryLampRegistry(), batteryLampPlan],
] as const) {
  if (process.argv[3] && process.argv[3] !== name) continue;
  const outDir = resolve(process.argv[2] ?? "gfx06-output", name);
  mkdirSync(outDir, {recursive:true});
  const {doc,qualityReport} = compileVisualProduction(plan(registry),defaultArtDirection(),registry);
  writeFileSync(resolve(outDir,"quality.json"),JSON.stringify(qualityReport,null,2));
  if (!doc) throw new Error(JSON.stringify(qualityReport.docErrors));
  if (qualityReport.compileIssues.length || qualityReport.qaFindings.some(f => f.severity === "error")) {
    throw new Error("Graphics quality checks failed in " + outDir);
  }
  writeFileSync(resolve(outDir,"doc.json"),JSON.stringify(doc,null,2));
  console.log((await renderGraphics(doc,{outDir})).file);
}
