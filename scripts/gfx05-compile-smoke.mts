#!/usr/bin/env node
// GFX-SPRINT-05 M5 — the flagship compile smoke: build the 672-frame plan
// through the PUBLIC entry point and report every finding honestly.
//
//   node --import tsx scripts/gfx05-compile-smoke.mts
// ---------------------------------------------------------------------------
import { compileSolarFlagship } from "../src/lib/ibismuh/graphics/authoring/benchmarks/solar-energy";
import { planSummary } from "../src/lib/ibismuh/graphics/authoring/semantic-plan";
import { buildSolarFlagship } from "../src/lib/ibismuh/graphics/authoring/benchmarks/solar-energy";

const { plan } = buildSolarFlagship();
console.log("plan:", JSON.stringify(planSummary(plan)));

const result = compileSolarFlagship();
console.log("doc:", result.doc === null ? "REFUSED" : `${result.doc.scenes.length} scenes, frames=${result.reproducibility.frameCount}`);
console.log("reproducibility:", JSON.stringify(result.reproducibility));

const q = result.qualityReport;
console.log("planIssues:", q.planIssues.filter((i) => i.severity === "error").length, "errors /", q.planIssues.length, "total");
if (q.planIssues.length > 0) {
  for (const i of q.planIssues.slice(0, 20)) console.log(`  [${i.severity}] ${i.code} ${i.path}: ${i.message}`);
}
console.log("compileIssues:", q.compileIssues.length);
for (const c of q.compileIssues) for (const i of c.issues) console.log(`  [${c.sceneId}] ${i.code}: ${i.message}`);
console.log("docErrors:", q.docErrors.length);
for (const e of q.docErrors.slice(0, 20)) console.log("  doc-err:", e);
console.log("docWarnings:", q.docWarnings.length);
for (const w of q.docWarnings.slice(0, 12)) console.log("  doc-warn:", w);
console.log("qaFindings:", q.qaFindings.length);
for (const f of q.qaFindings.slice(0, 20)) console.log(`  [${f.severity}] ${f.code} ${f.sceneId ?? ""}: ${f.evidence}`);
console.log("creativeFindings:", q.creativeFindings.length);
for (const f of q.creativeFindings.slice(0, 20)) console.log(`  [${f.severity}] ${f.code} ${f.sceneId}: ${f.evidence}`);
console.log("continuityAnchors:", JSON.stringify(q.continuityAnchors));

if (result.doc !== null) {
  for (const s of result.doc.scenes) {
    console.log(`scene ${s.id}: ${s.elements.length} elements, ${s.durationMs}ms, camera keys ${s.camera?.length ?? 0}`);
    if (process.env.DUMP === "1") console.log("  ", s.elements.map((e) => e.id).join(" "));
  }
}
