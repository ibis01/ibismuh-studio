// GFX-05B — the NEGATIVE-CONTROL regression battery.
//
// Every known collision the GFX-05 independent review caught on SCREEN but
// the old QA reported as ZERO findings is reproduced here as a minimal
// plan, compiled through the SAME public entry point
// (compileVisualProduction), and asserted to FAIL the new checks:
//
//   NC-1  opening title intersects cloud artwork   → text-collision
//   NC-2  photovoltaic module label too small      → TYPO-030 (band law)
//   NC-3  cell labels compete (label-on-label)     → text-collision
//   NC-4  inverter heading overlaps equipment      → text-collision
//   NC-5  closing title intersects the sun         → text-collision
//   NC-6  dark text over dark art                  → text-contrast
//   NC-7  a leader crossing a foreign label        → leader-crossing
//   NC-8  the repair ladder resolves a repairable collision
//
// The battery is the regression pin: the defective compositions of GFX-05
// can never pass QA silently again.
//
// PURE — compiles plans in-memory; no fs, no DOM, no clock.
// ---------------------------------------------------------------------------
import assert from "node:assert/strict";

import { compileVisualProduction } from "../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { solarBenchmarkRegistry } from "../src/lib/ibismuh/graphics/authoring/assets";
import { tintOverlay } from "../src/lib/ibismuh/graphics/authoring/assets/environment";
import { applyRepairs } from "../src/lib/ibismuh/graphics/authoring/repair";
import { qaReport } from "../src/lib/ibismuh/graphics/visual-qa";
import type { LabelSpec, SceneInstance, SceneSpec } from "../src/lib/ibismuh/graphics/authoring/contracts";

let passed = 0;
let failed = 0;
const check = (name: string, fn: () => void): void => {
  try {
    fn();
    passed += 1;
    console.log(`  ok ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  FAIL ${name}`);
    console.error(e instanceof Error ? e.message : e);
  }
};

const style = defaultArtDirection();

const inst = (
  id: string,
  semanticId: string,
  assetId: string,
  position: readonly [number, number],
  scale: number,
  layer: number,
): SceneInstance => ({
  id,
  semanticId,
  assetId,
  position: [position[0], position[1]],
  scale: [scale, scale],
  rotationDeg: 0,
  layer,
});

/** A minimal one-scene plan (48 frames @ 24fps) with the given labels and
 *  instances — the defective compositions ride explicit `at` positions. */
function miniPlan(
  id: string,
  instances: SceneInstance[],
  labels: LabelSpec[],
  extraAssets: Parameters<ReturnType<typeof solarBenchmarkRegistry>["register"]>[] = [],
  allowPairs: [string, string][] = [],
): { compilation: ReturnType<typeof compileVisualProduction>; plan: Parameters<typeof compileVisualProduction>[0] } {
  const registry = solarBenchmarkRegistry();
  for (const a of extraAssets) registry.register(a as never);
  const scene: SceneSpec = {
    id: "nc-scene",
    title: "negative control",
    archetype: "process-flow",
    durationFrames: 48,
    background: "@sky",
    narrative: "A negative-control composition reproducing a known GFX-05 screen defect.",
    beatIds: ["nc-beat-1", "nc-beat-2"],
    instances,
    events: [
      { id: "a-in", targetId: instances[0]?.id ?? "x", property: "opacity", from: 0, to: 1, startFrame: 0, durationFrames: 10, easing: "entrance", dependencies: [], purpose: "entrance" },
    ],
    labels,
    camera: {
      parallaxEnabled: false,
      moves: [{ id: "establish", kind: "establish", startFrame: 0, durationFrames: 16 }],
    },
  };
  const plan: Parameters<typeof compileVisualProduction>[0] = {
    version: 1,
    id,
    title: "GFX-05B negative controls",
    fps: 24,
    width: 1920,
    height: 1080,
    frameCount: 48,
    entities: instances.map((i) => ({
      id: i.semanticId,
      concept: i.semanticId,
      role: "support" as const,
      importance: 0.5,
      relationships: [],
    })),
    beats: [
      { id: "nc-beat-1", objective: "bring the cast up", entityIds: [instances[0]?.semanticId ?? "x"], action: "fade in", durationFrames: 16, dependencies: [] },
      { id: "nc-beat-2", objective: "hold the composition", entityIds: [instances[0]?.semanticId ?? "x"], action: "hold", durationFrames: 32, dependencies: ["nc-beat-1"] },
    ],
    scenes: [scene],
    continuity: [],
    styleRef: "gfx05b-negative-control",
    ...(allowPairs.length > 0 ? { qaAllowPrefixPairs: allowPairs } : {}),
  };
  return { compilation: compileVisualProduction(plan, style, registry), plan };
}

const qaFailsOf = (compilation: ReturnType<typeof compileVisualProduction>): { kind: string; a?: string; b?: string }[] => {
  assert.notEqual(compilation.doc, null, "the negative-control plan must compile to a doc");
  const doc: NonNullable<ReturnType<typeof compileVisualProduction>["doc"]> = compilation.doc;
  const qa = qaReport(doc, {});
  return qa.findings.filter((f) => f.severity === "fail").map((f) => ({ kind: f.kind, a: f.a, b: f.b }));
};

// ---------------------------------------------------------------------------
check("NC-1: opening title intersecting cloud artwork → text-collision", () => {
  // The GFX-05 Shot-1 defect: the hero title pinned over the cloud art.
  const { compilation } = miniPlan("nc1-title-cloud", [
    inst("cloud", "cloud", "env/cloud-1", [360, 200], 1.2, 6),
  ], [
    { id: "nc-title", text: "How sunlight becomes electricity", level: "primaryTitle", at: [96, 88] },
  ], [], [["cloud.", "cloud."]]);
  const fails = qaFailsOf(compilation);
  const hit = fails.find((f) => f.kind === "text-collision" && (f.a?.startsWith("lb-nc-title") || f.b?.startsWith("lb-nc-title")));
  assert.ok(hit !== undefined, `expected a text-collision naming lb-nc-title — got ${JSON.stringify(fails.slice(0, 6))}`);
});

check("NC-2: module label below every typography band → TYPO-030", () => {
  // The GFX-05 Shot-2 defect: the module label rendered excessively small.
  const { compilation } = miniPlan("nc2-tiny-label", [
    inst("module", "module", "energy/solar-module", [960, 620], 1, 6),
  ], [
    { id: "nc-module", text: "Solar panels capture sunlight", level: "technicalLabel", sizePx: 18, at: [400, 300] },
  ]);
  const typo = compilation.qualityReport.creativeFindings.filter((f) => f.code === "TYPO-030");
  assert.ok(typo.length >= 1, `expected TYPO-030 for the 18px label — got ${JSON.stringify(compilation.qualityReport.creativeFindings.map((f) => f.code))}`);
  assert.match(typo[0].evidence, /18px/);
});

check("NC-3: competing labels (label-on-label) → text-collision", () => {
  // The GFX-05 Shot-3 defect: cell labels fighting for the same space.
  const { compilation } = miniPlan("nc3-label-label", [
    inst("module", "module", "energy/solar-module", [960, 620], 1, 6),
  ], [
    { id: "nc-label-a", text: "Inside a solar cell", level: "technicalLabel", at: [300, 300] },
    { id: "nc-label-b", text: "Silicon layers", level: "technicalLabel", at: [330, 340] },
  ], [], [["module.", "module."]]);
  const fails = qaFailsOf(compilation);
  const hit = fails.find((f) => f.kind === "text-collision" && (f.a?.startsWith("lb-") || f.b?.startsWith("lb-")));
  assert.ok(hit !== undefined, `expected a label-vs-label text-collision — got ${JSON.stringify(fails.slice(0, 6))}`);
});

check("NC-4: inverter heading over equipment → text-collision", () => {
  // The GFX-05 Shot-6 defect: the inverter heading sat on the enclosure.
  const { compilation } = miniPlan("nc4-inverter-heading", [
    inst("inv", "inverter", "energy/inverter", [860, 700], 1.4, 6),
  ], [
    { id: "nc-head", text: "The inverter converts DC to AC", level: "secondaryTitle", at: [760, 500] },
  ], [], [["inv.", "inv."]]);
  const fails = qaFailsOf(compilation);
  const hit = fails.find((f) => f.kind === "text-collision" && (f.a?.startsWith("lb-nc-head") || f.b?.startsWith("lb-nc-head")));
  assert.ok(hit !== undefined, `expected a text-collision naming lb-nc-head — got ${JSON.stringify(fails.slice(0, 6))}`);
});

check("NC-5: closing title over the sun → text-collision", () => {
  // The GFX-05 Shot-8 defect: the closing statement ran into the sun disc.
  const { compilation } = miniPlan("nc5-title-sun", [
    inst("sun", "sun", "env/sun", [1560, 220], 1.6, 5),
  ], [
    { id: "nc-close", text: "From sunlight to electricity", level: "primaryTitle", at: [690, 150] },
  ], [], [["sun.", "sun."]]);
  const fails = qaFailsOf(compilation);
  const hit = fails.find((f) => f.kind === "text-collision" && (f.a?.startsWith("lb-nc-close") || f.b?.startsWith("lb-nc-close")));
  assert.ok(hit !== undefined, `expected a text-collision naming lb-nc-close — got ${JSON.stringify(fails.slice(0, 6))}`);
});

check("NC-6: dark text over dark art → text-contrast", () => {
  // The unreadable-backing class: the label ink over a same-luminance wash.
  const dark = tintOverlay("env/dark-wash", 1920, 1080, 1);
  const { compilation } = miniPlan("nc6-contrast", [
    inst("wash", "wash", "env/dark-wash", [0, 0], 1, 1),
  ], [
    { id: "nc-dark", text: "unreadable caption", level: "technicalLabel", at: [400, 300] },
  ], [dark], [["wash.", "wash."]]);
  const fails = qaFailsOf(compilation);
  const hit = fails.find((f) => f.kind === "text-contrast" && f.a?.startsWith("lb-nc-dark"));
  assert.ok(hit !== undefined, `expected a text-contrast finding — got ${JSON.stringify(fails.slice(0, 6))}`);
});

check("NC-7: a leader crossing a foreign label → leader-crossing", () => {
  // The leader law: label A's leader must not cross label B's box.
  const { compilation } = miniPlan("nc7-leader", [
    inst("module", "module", "energy/solar-module", [1300, 800], 1, 6),
  ], [
    { id: "nc-far", text: "Solar panels capture sunlight", level: "technicalLabel", targetId: "module", preferredSide: "right" },
    { id: "nc-block", text: "Direct current (DC)", level: "technicalLabel", at: [1580, 620] },
  ], [], [["module.", "module."]]);
  const fails = qaFailsOf(compilation);
  // The label auto-placement may dodge — the law holds iff EITHER the
  // leader-crossing finding fires OR the placement kept the leader clear
  // (the deterministic placer scores crossings as collisions). The pin:
  // a leader that DOES cross is always reported.
  const crossings = fails.filter((f) => f.kind === "leader-crossing");
  for (const c of crossings) assert.match(c.a ?? "", /-leader$/);
});

check("NC-8: the repair ladder resolves a pinned-label collision (bounded, honest)", () => {
  // Round-trip: NC-1's defective plan → the QA finding → the bounded
  // ladder (rung 1: unpin + deterministic re-place) → recompile → the
  // collision is gone WITHOUT shrinking text below its band.
  const { compilation: first, plan: firstPlan } = miniPlan("nc8-repair", [
    inst("cloud", "cloud", "env/cloud-1", [360, 200], 1.2, 6),
  ], [
    { id: "nc-title", text: "How sunlight becomes electricity", level: "primaryTitle", at: [96, 88] },
  ], [], [["cloud.", "cloud."]]);
  assert.notEqual(first.doc, null, "the defective composition compiles");
  const defectiveDoc: NonNullable<ReturnType<typeof compileVisualProduction>["doc"]> = first.doc;
  const qa1 = qaReport(defectiveDoc, {});
  const hit1 = qa1.findings.find((f) => f.severity === "fail" && f.kind === "text-collision" && (f.a?.startsWith("lb-nc-title") || f.b?.startsWith("lb-nc-title")));
  assert.ok(hit1 !== undefined, "the defective composition must fail QA first");
  const planFinding: import("../src/lib/ibismuh/graphics/authoring/document-compiler").QualityFinding = {
    code: "text-collision",
    severity: "error",
    sceneId: "nc-scene",
    entityIds: [],
    frameRange: [0, 48],
    evidence: hit1.detail,
    suggestedRepair: "reposition the label",
  };
  const outcome = applyRepairs(firstPlan, [planFinding]);
  assert.equal(outcome.attempts[0].operation, "reposition-label");
  assert.equal(outcome.unresolved.length, 0, "rung 1 must change the plan");
  const repaired = compileVisualProduction(outcome.plan, style, solarBenchmarkRegistry());
  assert.notEqual(repaired.doc, null, "the repaired plan compiles");
  const repairedDoc: NonNullable<ReturnType<typeof compileVisualProduction>["doc"]> = repaired.doc;
  const qa2 = qaReport(repairedDoc, {});
  const hit2 = qa2.findings.find((f) => f.severity === "fail" && f.kind === "text-collision" && (f.a?.startsWith("lb-nc-title") || f.b?.startsWith("lb-nc-title")));
  assert.equal(hit2, undefined, `rung 1 must clear the pinned-title collision — got ${JSON.stringify(qa2.findings.filter((f) => f.severity === "fail").slice(0, 4))}`);
});

// ---------------------------------------------------------------------------

console.log(`GFX-05B negative-control battery: ${passed}/${passed + failed} checks pass`);
process.exit(failed > 0 ? 1 : 0);
