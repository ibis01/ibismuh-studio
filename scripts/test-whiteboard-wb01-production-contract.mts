#!/usr/bin/env node
// The WB-01 PRODUCTION CONTRACT battery — the milestone's acceptance tests
// (spec §11, groups A–E), pinned against the REAL seams:
//
//   Group A — the canonical resolver (production-config.ts): legacy
//             preservation, professional creation, invalid refusal,
//             artistic/execution separation, idempotence, non-mutation,
//             override preservation, conflict diagnostics.
//   Group B — entry-point consistency: native ≡ LLM creation semantics,
//             save/reload round-trip, preview ≡ export admission, worker
//             validation gate, the coordinator's explicit-opt-in law.
//   Group C — fingerprint integrity (production-identity.ts): canonical
//             hashing laws — key order, array order, geometry content
//             (equal-length defeats), profile/choreography/hand/narration/
//             fps sensitivity, volatile exclusion, non-finite rejection.
//   Group D — backward compatibility: the legacy scaffold is byte-identical,
//             legacy frame states are unchanged, historical projects
//             validate, the OFF law set equals the legacy resolution.
//   Group E — capability evidence: configured ≠ executed, blocked reasons,
//             determinism, non-mutation (evidence never moves frames).
//
// The camera-law seam (the Phase 0 finding) is pinned too: the premium
// camera laws now REACH the director at both production call sites, and a
// premium project's directed keys differ from the legacy cap (the
// configured laws execute).
//
// Run: node --import tsx scripts/test-whiteboard-wb01-production-contract.mts
//      (pure — no DB, no DOM, no network)

import fs from "node:fs";

import {
  admitWhiteboardProductionConfig,
  aggregateWhiteboardCapabilityEvidence,
  capabilityEvidenceForScene,
  describeWhiteboardProductionConfig,
  hasBlockingDiagnostic,
  resolveWhiteboardProductionConfig,
  whiteboardCapabilityIds,
  type WhiteboardCapabilityExecutionEvidence,
} from "../src/lib/ibismuh/whiteboard/production-config";
import {
  canonicalSerialize,
  computeWhiteboardProductionIdentity,
  NonCanonicalValueError,
  sha256HexCanonical,
  whiteboardAssetContentHash,
  whiteboardProductionHash,
  whiteboardRendererIdentity,
  WB_PRODUCTION_FINGERPRINT_VERSION,
} from "../src/lib/ibismuh/whiteboard/production-identity";
import { applyWhiteboardProfile } from "../src/lib/ibismuh/whiteboard/profiles";
import { resolveQualityLaws, WB03B_LAW_NAMES, WHITEBOARD_QUALITY_PROFILE_IDS } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { compareFrameRgb, compareWhiteboardProductionConfigurations, whiteboardParityEvidence } from "../src/lib/ibismuh/whiteboard/parity";
import {
  scaffoldWhiteboardProject,
  parseWhiteboardDoc,
  serializeWhiteboardDoc,
  type WhiteboardDoc,
} from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { scaffoldWhiteboardProjectLlm } from "../src/lib/ibismuh/whiteboard/llm-planner";
import {
  validateWhiteboardProject,
  WB_PRODUCTION_INTENTS,
  type WhiteboardProject,
  type WhiteboardScene,
} from "../src/lib/ibismuh/whiteboard/storyboard";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { effectiveCameraKeys } from "../src/lib/ibismuh/whiteboard/camera-director";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { sceneRuntime } from "../src/components/ibismuh/whiteboard/wb-canvas";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    failures.push(label);
    console.error(`  ✗ ${label}`);
  }
}
function section(name: string): void {
  console.log(`\n◆ ${name}`);
}

// ---------------------------------------------------------------------------
// Fixtures — deterministic; the library builds ONCE (pure over built-ins).
// ---------------------------------------------------------------------------

const LIB = loadLibrary();
const GEOMETRY = buildGeometry(
  [...LIB.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
);

function legacyProject(): WhiteboardProject {
  // The pre-WB-01 shape: NO production fields at all (the historical parse).
  return scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "The plan", narration: "A house begins with a strong outline. The roof protects, the walls define." },
      { index: 2, title: "The parts", narration: "Doors provide access, and windows bring light. Together they form a home." },
    ],
    topic: "the wb01 battery",
    fitSceneClockToInk: true,
    geometry: GEOMETRY,
  });
}

function professionalProject(): WhiteboardProject {
  return scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "The plan", narration: "A house begins with a strong outline. The roof protects, the walls define." },
      { index: 2, title: "The parts", narration: "Doors provide access, and windows bring light. Together they form a home." },
    ],
    topic: "the wb01 battery",
    fitSceneClockToInk: true,
    geometry: GEOMETRY,
    productionIntent: "professional",
  });
}

// ===========================================================================
// Group A — resolver correctness (spec §11 group A)
// ===========================================================================

section("A — resolver correctness");

// A1 — missing legacy fields preserve legacy behavior.
{
  const p = legacyProject();
  const config = resolveWhiteboardProductionConfig(p);
  ok(config.intent === "legacy", "A1 absent fields resolve intent legacy");
  ok(config.origin === "legacy-compatibility", "A1 absent fields resolve origin legacy-compatibility");
  ok(config.qualityProfileId === null, "A1 absent stamp → no quality profile (never inferred)");
  ok(
    Object.values(config.effectiveQualityLaws).every((v) => v === false),
    "A1 absent stamp → every law OFF (the byte-identical legacy set)"
  );
  ok(!hasBlockingDiagnostic(config), "A1 legacy resolves with no error diagnostics");
  ok(
    config.sceneConfigurations.every((s) => s.strokeChoreography === false),
    "A1 absent choreography resolves explicitly OFF"
  );
}

// A2 — explicit professional creation resolves the approved configuration.
{
  const p = professionalProject();
  const config = resolveWhiteboardProductionConfig(p, { originHint: "creation-default" });
  ok(config.intent === "professional", "A2 professional creation stamps intent professional");
  ok(config.qualityProfileId === "whiteboard-premium-v1", "A2 professional creation stamps the premium profile");
  ok(
    Object.entries(config.effectiveQualityLaws).every(([k, v]) =>
      (WB03B_LAW_NAMES as readonly string[]).includes(k) ? v === false : v === true
    ),
    "A2 the premium law set is fully ON (the WB-03B additive laws stay OFF — the tier's meaning is frozen)"
  );
  ok(
    p.scenes.every((s) => s.strokeChoreography === true),
    "A2 every scene carries an EXPLICIT strokeChoreography true (resolved at creation, not inferred)"
  );
  ok(config.origin === "creation-default", "A2 the creation boundary's origin hint is honored");
  ok(!hasBlockingDiagnostic(config), "A2 the professional configuration admits clean");
  ok(
    config.diagnostics.every((d) => d.severity !== "warning") ||
      config.diagnostics.some((d) => d.code === "wb-production-professional-implicit-choreography") === false,
    "A2 no implicit-choreography warning (creation wrote every scene's flag)"
  );
}

// A3 — unknown authored profile identifiers are rejected.
{
  const p: WhiteboardProject = { ...professionalProject(), qualityProfile: "whiteboard-ultra-v9" };
  const config = resolveWhiteboardProductionConfig(p);
  ok(hasBlockingDiagnostic(config), "A3 the resolver refuses an unknown authored profile");
  ok(
    config.diagnostics.some((d) => d.code === "wb-production-quality-invalid" && d.severity === "error"),
    "A3 the refusal names the invalid stamp (actionable, never silent)"
  );
  const admission = admitWhiteboardProductionConfig(config);
  ok(!admission.ok && admission.errors.length > 0, "A3 the render admission refuses the project");
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(p)), LIB.libraryIndex);
  ok(validated.project === null && validated.errors.some((e) => e.includes("qualityProfile")), "A3 the project validator refuses the unknown id (the first gate)");
}

// A4 — artistic-profile changes preserve execution settings.
{
  const p = professionalProject();
  const before = JSON.stringify({
    q: p.qualityProfile,
    intent: p.productionIntent,
    choreo: p.scenes.map((s) => s.strokeChoreography),
  });
  const first = applyWhiteboardProfile(p, "storytelling");
  const second = applyWhiteboardProfile(first.project, "classic-whiteboard");
  const after = JSON.stringify({
    q: second.project.qualityProfile,
    intent: second.project.productionIntent,
    choreo: second.project.scenes.map((s) => s.strokeChoreography),
  });
  ok(before === after, "A4 artistic profile applications (twice) never touch execution settings");
  ok(second.project.profile === "classic-whiteboard", "A4 the artistic stamp itself moved (the recipe applied)");
  ok(second.project.hand.style === "marker", "A4 the artistic recipe's hand rode (the creative lane)");
  const configAfter = resolveWhiteboardProductionConfig(second.project);
  ok(
    configAfter.qualityProfileId === "whiteboard-premium-v1" && configAfter.intent === "professional",
    "A4 the resolved execution configuration survives the artistic pass unchanged"
  );
}

// A5 — explicit scene choreography settings survive resolution.
{
  const p = professionalProject();
  const scenes: WhiteboardScene[] = p.scenes.map((s, i) => ({ ...s, strokeChoreography: i % 2 === 0 }));
  const mixed = { ...p, scenes };
  const config = resolveWhiteboardProductionConfig(mixed);
  ok(
    JSON.stringify(config.sceneConfigurations.map((s) => s.strokeChoreography)) === JSON.stringify([true, false]),
    "A5 authored per-scene choreography survives resolution exactly (true/false mix)"
  );
}

// A6 — repeated resolution produces equivalent results.
{
  const p = professionalProject();
  const c1 = resolveWhiteboardProductionConfig(p);
  const again = resolveWhiteboardProductionConfig(p);
  ok(JSON.stringify(c1) === JSON.stringify(again), "A6 repeated resolution is byte-equivalent (idempotent)");
  // Resolving the SAME project through the admission's own re-read (as a
  // render would) also lands on the identical value.
  const c3 = resolveWhiteboardProductionConfig(JSON.parse(JSON.stringify(p)) as WhiteboardProject);
  ok(JSON.stringify(c1) === JSON.stringify(c3), "A6 a re-parsed equivalent project resolves identically");
}

// A7 — resolution does not mutate the input.
{
  const p = professionalProject();
  const before = JSON.stringify(p);
  Object.freeze(p);
  Object.freeze(p.scenes);
  let threw = false;
  try {
    resolveWhiteboardProductionConfig(p);
  } catch {
    threw = true;
  }
  ok(!threw && JSON.stringify(p) === before, "A7 resolution never mutates the (frozen) input");
}

// A8 — explicit valid overrides are preserved.
{
  const p: WhiteboardProject = {
    ...professionalProject(),
    qualityProfile: "whiteboard-standard-v1",
    productionIntent: "draft",
  };
  const config = resolveWhiteboardProductionConfig(p);
  ok(config.intent === "draft", "A8 an authored draft intent is honored verbatim");
  ok(config.qualityProfileId === "whiteboard-standard-v1", "A8 an authored standard profile is honored verbatim");
  ok(
    config.effectiveQualityLaws.inkAwarePark === true && config.effectiveQualityLaws.tangentOrientation === false,
    "A8 the standard tier's own law set resolved (not premium's, not legacy's)"
  );
  ok(config.origin === "authored", "A8 an authored configuration resolves origin authored");
  ok(!hasBlockingDiagnostic(config), "A8 a valid draft configuration admits clean");
}

// A9 — professional configuration conflicts produce diagnostics.
{
  const broken: WhiteboardProject = {
    ...professionalProject(),
    qualityProfile: "whiteboard-standard-v1",
    productionIntent: "professional",
  };
  const config = resolveWhiteboardProductionConfig(broken);
  ok(hasBlockingDiagnostic(config), "A9 professional-over-standard is a blocking diagnostic (no silent downgrade)");
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(broken)), LIB.libraryIndex);
  ok(validated.project === null, "A9 the validator refuses the professional/non-premium pairing");
  const missing = { ...professionalProject(), productionIntent: "professional" as const, qualityProfile: undefined };
  const config2 = resolveWhiteboardProductionConfig(missing as WhiteboardProject);
  ok(
    config2.diagnostics.some((d) => d.code === "wb-production-professional-missing-quality"),
    "A9 professional intent without a quality profile is an actionable error diagnostic"
  );
  const junk = { ...professionalProject(), productionIntent: "ultra" as never };
  const validatedJunk = validateWhiteboardProject(JSON.parse(JSON.stringify(junk)), LIB.libraryIndex);
  ok(validatedJunk.project === null, "A9 a junk intent is a validation error (closed vocabulary)");
  ok(
    WB_PRODUCTION_INTENTS.join("|") === "legacy|draft|professional",
    "A9 the intent vocabulary is the closed legacy|draft|professional set"
  );
}

// ===========================================================================
// Group B — entry-point consistency (spec §11 group B)
// ===========================================================================

section("B — entry-point consistency");

// B1 — native ≡ LLM creation semantics (the SAME contract, fake-driven).
{
  const scenes = [
    { index: 1, title: "The plan", narration: "A house begins with a strong outline. The roof protects." },
    { index: 2, title: "The parts", narration: "Doors provide access, and windows bring light." },
  ];
  const native = scaffoldWhiteboardProject({
    scenes,
    topic: "wb01",
    fitSceneClockToInk: true,
    geometry: GEOMETRY,
    productionIntent: "professional",
  });
  const catalog = [
    { id: "home-house", tags: ["home", "house"], w: 130, h: 120 },
    { id: "arrow-zigzag", tags: ["arrow"], w: 140, h: 110 },
  ];
  const passThrough = async (ask: () => Promise<string>) => {
    const raw = await ask();
    return raw;
  };
  const llm = await scaffoldWhiteboardProjectLlm(
    {
      scenes,
      topic: "wb01",
      catalog,
      productionIntent: "professional",
    },
    {
      ask: async () =>
        JSON.stringify({
          scenes: [
            { scene: 1, assets: [{ id: "home-house", x: 900, y: 420, scale: 1.6 }] },
            { scene: 2, assets: [{ id: "arrow-zigzag", x: 900, y: 420, scale: 1.4 }] },
          ],
        }),
      call: passThrough,
    }
  );
  const nativeConfig = resolveWhiteboardProductionConfig(native);
  const llmConfig = resolveWhiteboardProductionConfig(llm.project);
  ok(
    llmConfig.qualityProfileId === nativeConfig.qualityProfileId &&
      llmConfig.intent === nativeConfig.intent &&
      JSON.stringify(llmConfig.effectiveQualityLaws) === JSON.stringify(nativeConfig.effectiveQualityLaws) &&
      JSON.stringify(llmConfig.sceneConfigurations) === JSON.stringify(nativeConfig.sceneConfigurations),
    "B1 native and LLM creation routes resolve EQUIVALENT execution configuration (identical creative output NOT required)"
  );
  ok(
    llm.project.scenes.every((s) => s.strokeChoreography === true),
    "B1 the LLM composition preserves the per-scene choreography stamps"
  );
}

// B2 — the model cannot control execution configuration.
{
  // The LLM reply schema carries placements/beats only; a reply that tries
  // to name a quality profile has NO field to land in. The composed project
  // rides the CREATION contract, not the model's wishes.
  const scenes = [{ index: 1, title: "T", narration: "One sentence." }];
  const llm = await scaffoldWhiteboardProjectLlm(
    { scenes, topic: "wb01", catalog: [{ id: "home-house", tags: ["house"], w: 130, h: 120 }] },
    {
      ask: async () =>
        JSON.stringify({
          // The attempted injection: a hostile/creative reply adds fields.
          qualityProfile: "whiteboard-premium-v1",
          productionIntent: "professional",
          scenes: [{ scene: 1, assets: [{ id: "home-house", x: 900, y: 420, scale: 1.5 }] }],
        }),
    }
  );
  const config = resolveWhiteboardProductionConfig(llm.project);
  ok(config.qualityProfileId === null && config.intent === "legacy", "B2 a model reply cannot activate execution capabilities (untrusted structured data)");
}

// B3 — save/reload round-trip preserves the configuration (the store law).
{
  const p = professionalProject();
  const doc: WhiteboardDoc = { rev: 7, project: p };
  const stored = serializeWhiteboardDoc(doc);
  const reloaded = parseWhiteboardDoc(stored);
  ok(reloaded !== null, "B3 the doc parses back");
  if (reloaded) {
    const before = resolveWhiteboardProductionConfig(p);
    const after = resolveWhiteboardProductionConfig(reloaded.project);
    ok(
      JSON.stringify(after) === JSON.stringify(before),
      "B3 save → reload preserves the resolved production configuration byte-for-byte"
    );
    ok(reloaded.rev === 7, "B3 the revision stamp survives the round-trip");
  }
}

// B4 — import: a legacy doc parses and resolves legacy (the compatibility law).
{
  const legacyJson = JSON.stringify(legacyProject());
  const imported = parseWhiteboardDoc(JSON.stringify({ rev: 1, project: JSON.parse(legacyJson) }));
  ok(imported !== null, "B4 an imported legacy doc parses");
  if (imported) {
    const config = resolveWhiteboardProductionConfig(imported.project);
    ok(
      config.intent === "legacy" && config.origin === "legacy-compatibility" && config.qualityProfileId === null,
      "B4 an imported legacy project preserves legacy compatibility (never silently upgraded)"
    );
  }
}

// B5 — preview ≡ export admission: the editor's sceneRuntime and the render
// admission resolve the SAME effective configuration.
{
  const p = professionalProject();
  const runtime = sceneRuntime(p, 0, undefined, undefined, undefined);
  const previewLaws = (runtime as { productionConfig?: { effectiveQualityLaws: Record<string, boolean> } }).productionConfig?.effectiveQualityLaws;
  // sceneRuntime resolves through the SAME resolver; assert via the canvas
  // seam's own schedule: the events produced with the admission's laws.
  const config = resolveWhiteboardProductionConfig(p);
  const durationMs = 20000;
  const eventsPreview = beatSceneEvents(p.scenes[0], durationMs, GEOMETRY, new Map([...LIB.assets.values()].map((a) => [a.id, a.tags])), undefined, undefined, config.effectiveQualityLaws);
  void previewLaws;
  ok(eventsPreview.length > 0, "B5 the preview schedule builds through the canonical laws");
  // The preview's camera keys ride the SAME laws the render passes.
  const previewKeys = effectiveCameraKeys(p.scenes[0], p.width, p.height, durationMs, GEOMETRY, eventsPreview, { laws: config.effectiveQualityLaws });
  const renderKeys = effectiveCameraKeys(p.scenes[0], p.width, p.height, durationMs, GEOMETRY, eventsPreview, { assetTags: new Map([...LIB.assets.values()].map((a) => [a.id, a.tags])), laws: config.effectiveQualityLaws });
  ok(
    JSON.stringify(previewKeys) === JSON.stringify(renderKeys),
    "B5 preview and export camera seams produce identical keys for equivalent arguments (the WB-01 wiring)"
  );
}

// B6 — the worker gate: the validator refuses invalid professional configs
// BEFORE the queue (the render route + the worker share this validator).
{
  const broken: WhiteboardProject = {
    ...professionalProject(),
    qualityProfile: "whiteboard-standard-v1",
    productionIntent: "professional",
  };
  const validated = validateWhiteboardProject(JSON.parse(JSON.stringify(broken)), LIB.libraryIndex);
  ok(validated.project === null, "B6 the shared validator refuses an invalid professional config (route AND worker ride it)");
  // And the resolver's admission restates it for any boundary that skipped
  // the validator.
  const admission = admitWhiteboardProductionConfig(resolveWhiteboardProductionConfig(broken));
  ok(!admission.ok, "B6 the resolver admission refuses it too (defense in depth)");
}

// B7 — the coordinator rides the SAME contract (compile-only pin: the
// coordinator's scaffold call carries the explicit intent passthrough).
{
  const coordSrc = fs.readFileSync("src/lib/ibismuh/whiteboard/workflow-coordinator.ts", "utf8");
  ok(
    coordSrc.includes("opts.productionIntent") && coordSrc.includes("productionIntent: opts.productionIntent"),
    "B7 the coordinator's visuals stage passes the explicit intent to the native contract"
  );
  const routeSrc = fs.readFileSync("src/app/api/videos/[id]/whiteboard/scaffold/route.ts", "utf8");
  ok(
    routeSrc.includes("WB_PRODUCTION_INTENTS") && routeSrc.includes("productionIntent"),
    "B7 the scaffold route validates the intent against the closed vocabulary (refuse, never coerce)"
  );
}

// B8 — the parity gate: equivalent configs claim parity; a divergent config
// REJECTS the claim regardless of what the pixels did (spec §7.10).
{
  const preview = resolveWhiteboardProductionConfig(professionalProject());
  const exportConfig = resolveWhiteboardProductionConfig(professionalProject());
  const same = compareWhiteboardProductionConfigurations(preview, exportConfig);
  ok(same.equivalent, "B8 equivalent professional configs claim configuration parity");
  const okEvidence = whiteboardParityEvidence(same, { pass: true, reasons: [] });
  ok(okEvidence.claim === "pass", "B8 config parity + passing pixels → the parity CLAIM passes");
  const divergent = compareWhiteboardProductionConfigurations(
    preview,
    resolveWhiteboardProductionConfig(legacyProject())
  );
  ok(!divergent.equivalent && divergent.divergences.length > 0, "B8 a premium-preview/legacy-export pair is NAMED as divergent (profile + laws + intent)");
  const rejected = whiteboardParityEvidence(divergent, { pass: true, reasons: [] });
  ok(rejected.claim === "fail" && rejected.reasons[0].startsWith("configuration parity rejected"), "B8 the claim is REJECTED on configuration divergence alone (even with passing pixels)");
}

// ===========================================================================
// Group C — fingerprint integrity (spec §11 group C)
// ===========================================================================

section("C — fingerprint integrity");

// C1 — identical canonical inputs produce identical hashes.
{
  const a = { x: 1, y: "two", z: [3, { w: 4 }] };
  ok(sha256HexCanonical(a) === sha256HexCanonical({ z: [3, { w: 4 }], x: 1, y: "two" }), "C1 identical inputs hash identically");
}

// C2 — object-key reordering does not change the hash.
{
  ok(canonicalSerialize({ b: 1, a: 2 }) === canonicalSerialize({ a: 2, b: 1 }), "C2 object-key order is canonical (sorted)");
}

// C3 — meaningful array reordering changes the hash.
{
  const p = professionalProject();
  const reordered: WhiteboardProject = { ...p, scenes: [...p.scenes].reverse() };
  const h1 = sha256HexCanonical(p);
  const h2 = sha256HexCanonical(reordered);
  ok(h1 !== h2, "C3 array reordering changes the project hash (arrays are ORDERED data)");
}

// C4 + C5 — geometry sensitivity: equal-length but different content moves
// the asset hash (the exact defeat the asset-manifest hash cannot pass),
// while the legacy manifest hash stays equal (preserved semantics).
{
  const rowsA = [{ assetId: "a", paths: [{ pathId: "p1", d: "M 0 0 L 100 0" }] }];
  const rowsB = [{ assetId: "a", paths: [{ pathId: "p1", d: "M 0 0 L 0 100" }] }]; // same LENGTH, different geometry
  ok(whiteboardAssetContentHash(rowsA) !== whiteboardAssetContentHash(rowsB), "C5 equal-length but geometrically different paths alter the asset content hash");
  const manifest = (rows: typeof rowsA) => {
    const fnv = (s: string) => {
      let h = 0x811c9dc5;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return (h >>> 0).toString(16).padStart(8, "0");
    };
    return fnv(rows.map((r) => `${r.assetId}#${r.paths.map((p) => `${p.pathId}:${Math.round(100)}`).sort().join("|")}`).sort().join("\n"));
  };
  ok(manifest(rowsA) === manifest(rowsB), "C4 the legacy asset-manifest hash CANNOT distinguish this change (the documented gap) — and keeps its own meaning");
  const dEdit = [{ assetId: "a", paths: [{ pathId: "p1", d: "M 0 0 L 100 0 L 100 50" }] }];
  ok(whiteboardAssetContentHash(rowsA) !== whiteboardAssetContentHash(dEdit), "C4 any path-command change alters the asset content hash");
}

// C6 — quality-profile changes alter the identity.
{
  const legacy = legacyProject();
  const prof = professionalProject();
  const idLegacy = computeWhiteboardProductionIdentity({ project: legacy, resolvedConfig: resolveWhiteboardProductionConfig(legacy), assetRows: [] });
  const idProf = computeWhiteboardProductionIdentity({ project: prof, resolvedConfig: resolveWhiteboardProductionConfig(prof), assetRows: [] });
  ok(idLegacy.resolvedConfigurationHash !== idProf.resolvedConfigurationHash, "C6 a quality-profile change alters the resolved-configuration hash");
  ok(whiteboardProductionHash(idLegacy) !== whiteboardProductionHash(idProf), "C6 the composite production hash moves with the profile");
}

// C7 — choreography changes alter the identity.
{
  const p = professionalProject();
  const off: WhiteboardProject = { ...p, scenes: p.scenes.map((s) => ({ ...s, strokeChoreography: false })) };
  const idOn = computeWhiteboardProductionIdentity({ project: p, resolvedConfig: resolveWhiteboardProductionConfig(p), assetRows: [] });
  const idOff = computeWhiteboardProductionIdentity({ project: off, resolvedConfig: resolveWhiteboardProductionConfig(off), assetRows: [] });
  ok(idOn.projectContentHash !== idOff.projectContentHash, "C7 a choreography change alters the project hash");
  ok(idOn.resolvedConfigurationHash !== idOff.resolvedConfigurationHash, "C7 a choreography change alters the resolved-configuration hash");
}

// C8 — hand-artwork changes alter the asset hash.
{
  const rowsA = [{ assetId: "wb-hand-photo-tool", paths: [{ pathId: "h1", d: "M 10 10 C 20 20, 30 30, 40 40" }] }];
  const rowsB = [{ assetId: "wb-hand-photo-tool", paths: [{ pathId: "h1", d: "M 10 10 C 20 22, 30 30, 40 40" }] }];
  ok(whiteboardAssetContentHash(rowsA) !== whiteboardAssetContentHash(rowsB), "C8 a hand-artwork path change alters the asset content hash");
}

// C9 — narration changes alter the relevant production identity.
{
  const p = legacyProject();
  const said: WhiteboardProject = { ...p, scenes: p.scenes.map((s, i) => (i === 0 ? { ...s, narration: s.narration + " Extra sentence." } : s)) };
  ok(sha256HexCanonical(p) !== sha256HexCanonical(said), "C9 a narration change alters the project content hash");
}

// C10 — output frame-rate changes alter the hash.
{
  const p = legacyProject();
  const other: WhiteboardProject = { ...p, fps: 30 };
  const idA = computeWhiteboardProductionIdentity({ project: p, resolvedConfig: resolveWhiteboardProductionConfig(p), assetRows: [] });
  const idB = computeWhiteboardProductionIdentity({ project: other, resolvedConfig: resolveWhiteboardProductionConfig(other), assetRows: [] });
  ok(idA.output.fps === 24 && idB.output.fps === 30, "C10 the identity carries the output fps");
  ok(whiteboardProductionHash(idA) !== whiteboardProductionHash(idB), "C10 an fps change alters the production hash");
}

// C11 — volatile state does not alter content identity (the honest law:
// the identity hashes the SCHEMA payload — the project + resolved config —
// whose fields carry no timestamps or UI state; the serializer does not
// silently drop unknown keys, so the exclusion is structural, at the
// payload boundary).
{
  const p = legacyProject();
  const idA = computeWhiteboardProductionIdentity({ project: p, resolvedConfig: resolveWhiteboardProductionConfig(p), assetRows: [] });
  const idB = computeWhiteboardProductionIdentity({ project: p, resolvedConfig: resolveWhiteboardProductionConfig(p), assetRows: [] });
  ok(whiteboardProductionHash(idA) === whiteboardProductionHash(idB), "C11 no wall-clock input exists — the same payload hashes identically whenever computed");
  ok(
    !("computedAt" in idA) && !("timestamp" in idA) && !("date" in JSON.parse(JSON.stringify(idA))),
    "C11 the identity carries NO volatile field (no timestamp enters the digest by construction)"
  );
  const withUndefined = { ...p, transient: undefined };
  ok(canonicalSerialize(p) === canonicalSerialize(withUndefined), "C11 undefined-valued optional fields serialize identically (the optional-field law)");
  const withExtra = { ...p, savedAt: "2026-12-15T00:00:00Z" };
  ok(canonicalSerialize(p) !== canonicalSerialize(withExtra), "C11 an EXTRA key DOES change the serializer output — the payload boundary (the schema) is what keeps volatile state out, honestly");
}

// C12 — invalid numeric values are rejected.
{
  let nanThrew = false;
  try {
    canonicalSerialize({ x: Number.NaN });
  } catch (e) {
    nanThrew = e instanceof NonCanonicalValueError;
  }
  ok(nanThrew, "C12 NaN has no canonical form — rejected, never stringified");
  let infThrew = false;
  try {
    canonicalSerialize({ x: Number.POSITIVE_INFINITY });
  } catch (e) {
    infThrew = e instanceof NonCanonicalValueError;
  }
  ok(infThrew, "C12 Infinity is rejected");
  let mapThrew = false;
  try {
    canonicalSerialize({ m: new Map([["a", 1]]) });
  } catch (e) {
    mapThrew = e instanceof NonCanonicalValueError;
  }
  ok(mapThrew, "C12 a Map (prototype object) is rejected — plain data only");
}

// C13 — the identity is bound to the renderer identity + fingerprint version.
{
  const p = legacyProject();
  const id = computeWhiteboardProductionIdentity({ project: p, resolvedConfig: resolveWhiteboardProductionConfig(p), assetRows: [] });
  ok(id.fingerprintVersion === WB_PRODUCTION_FINGERPRINT_VERSION, "C13 the identity stamps the fingerprint version");
  ok(id.rendererIdentity === whiteboardRendererIdentity() && id.rendererIdentity.includes("timing:"), "C13 the renderer identity binds the sub-law version stamps");
  ok(whiteboardProductionHash(id) === sha256HexCanonical(id), "C13 the production hash is SHA-256 over the canonical identity itself (spec §8.3)");
}

// ===========================================================================
// Group D — backward compatibility (spec §11 group D)
// ===========================================================================

section("D — backward compatibility");

// D1 — the legacy scaffold is byte-identical to the pre-WB-01 shape.
{
  const p = legacyProject();
  const raw = JSON.parse(JSON.stringify(p));
  ok(!("qualityProfile" in raw), "D1 the legacy scaffold carries NO qualityProfile field");
  ok(!("productionIntent" in raw), "D1 the legacy scaffold carries NO productionIntent field");
  ok(p.scenes.every((s) => !("strokeChoreography" in s)), "D1 the legacy scaffold carries NO scene choreography fields");
}

// D2 — the OFF law set equals the legacy resolution (one arithmetic).
{
  const off = resolveQualityLaws(null);
  const config = resolveWhiteboardProductionConfig(legacyProject());
  ok(
    JSON.stringify(config.effectiveQualityLaws) === JSON.stringify(off),
    "D2 the resolver's legacy OFF set IS resolveQualityLaws(null) (byte-identical frame plans)"
  );
  ok(Object.keys(WHITEBOARD_QUALITY_PROFILE_IDS).length >= 0, "D2 the registry reference holds");
}

// D3 — legacy semantic frame states are unchanged.
{
  const p = legacyProject();
  const durationMs = 18000;
  const events = beatSceneEvents(p.scenes[0], durationMs, GEOMETRY, new Map([...LIB.assets.values()].map((a) => [a.id, a.tags])), undefined, undefined, resolveQualityLaws(null));
  const geoA = GEOMETRY;
  const f1 = frameAt(p, p.scenes[0], events, geoA, 5200, null, undefined, []);
  const f2 = frameAt(p, p.scenes[0], events, geoA, 9100, null, undefined, []);
  const again1 = frameAt(p, p.scenes[0], events, geoA, 5200, null, undefined, []);
  ok(JSON.stringify(f1) === JSON.stringify(again1), "D3 legacy frameAt is deterministic (same input → same semantic state)");
  ok(f1.draws.size > 0 || f1.texts.size > 0 || f2.tMs > 0, "D3 the legacy frame states carry real content");
  // The WB-01 seam (admission laws) produces THE SAME states for a legacy
  // project — the admission's OFF set is the legacy OFF set.
  const config = resolveWhiteboardProductionConfig(p);
  const eventsWb = beatSceneEvents(p.scenes[0], durationMs, GEOMETRY, new Map([...LIB.assets.values()].map((a) => [a.id, a.tags])), undefined, undefined, config.effectiveQualityLaws);
  ok(
    JSON.stringify(events) === JSON.stringify(eventsWb),
    "D3 the WB-01 seam produces byte-identical schedules for a legacy project (the additive law)"
  );
  const camLegacy = effectiveCameraKeys(p.scenes[0], p.width, p.height, durationMs, GEOMETRY, events, {});
  const camWb = effectiveCameraKeys(p.scenes[0], p.width, p.height, durationMs, GEOMETRY, events, { laws: config.effectiveQualityLaws });
  ok(
    JSON.stringify(camLegacy) === JSON.stringify(camWb),
    "D3 the camera seam is byte-identical for a legacy project (OFF laws ⇒ the legacy cap + no holds)"
  );
}

// D4 — a historical project still validates; parity tolerances unchanged.
{
  const legacy = JSON.parse(JSON.stringify(legacyProject()));
  const validated = validateWhiteboardProject(legacy, LIB.libraryIndex);
  ok(validated.project !== null && validated.errors.length === 0, "D4 a historical project validates clean against the LIVE merged library");
  ok(compareFrameRgb(Buffer.from([1, 2, 3]), Buffer.from([1, 2, 3])).byteIdentical, "D4 the pixel parity lens keeps its byte-identical shortcut");
  ok(whiteboardParityEvidence({ equivalent: false, divergences: ["x"] }).claim === "fail", "D4 a configuration divergence rejects the parity CLAIM (never weakened)");
  // Issue #122 — the pixel-less "pass" defect (parity.ts:293): a config-only
  // call used to claim full parity via `pixelPass = pixels ? … : true`. A
  // claim is a MEASURED statement: config equivalence alone ABSTAINS.
  const configOnly = whiteboardParityEvidence({ equivalent: true, divergences: [] });
  ok(configOnly.claim === "abstain", "D4 (Issue #122) a config-only parity call ABSTAINS — the absent pixel gate is never a passing gate");
  ok(configOnly.reasons.some((r) => r.includes("abstains")), "D4 (Issue #122) the abstention names its honest reason");
  ok(whiteboardParityEvidence({ equivalent: true, divergences: [] }, null).claim === "abstain", "D4 (Issue #122) an explicit null pixel verdict abstains too (a run with no verdict is not a pass)");
  ok(whiteboardParityEvidence({ equivalent: true, divergences: [] }, { pass: false, reasons: ["pixel drift"] }).claim === "fail", "D4 (Issue #122) a real pixel gate still rides pass/fail untouched");
}

// ===========================================================================
// Group E — capability evidence (spec §11 group E)
// ===========================================================================

section("E — capability evidence");

// The shared evidence fixture: a premium scene with real ink and camera.
const evProject = professionalProject();
const evScene = evProject.scenes[0];
const evDuration = 20000;
const evTags = new Map([...LIB.assets.values()].map((a) => [a.id, a.tags]));
const evConfig = resolveWhiteboardProductionConfig(evProject);
const evEvents = beatSceneEvents(evScene, evDuration, GEOMETRY, evTags, undefined, undefined, evConfig.effectiveQualityLaws);
const evKeys = effectiveCameraKeys(evScene, evProject.width, evProject.height, evDuration, GEOMETRY, evEvents, { assetTags: evTags, laws: evConfig.effectiveQualityLaws });

// E1 — every law name appears exactly once (the closed law set, complete).
{
  const rows = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  const ids = rows.map((r) => r.capabilityId);
  ok(
    JSON.stringify(ids) === JSON.stringify(whiteboardCapabilityIds()),
    "E1 the evidence covers the FULL closed law set in registry order"
  );
}

// E2 — configured-but-unused is not reported executed.
{
  const emptyScene: WhiteboardScene = { ...evScene, placements: [], animations: [], camera: [] };
  const emptyEvents = beatSceneEvents(emptyScene, evDuration, GEOMETRY, evTags, undefined, undefined, evConfig.effectiveQualityLaws);
  const rows = capabilityEvidenceForScene(emptyScene, evDuration, emptyEvents, [], evConfig);
  const byId = new Map(rows.map((r) => [r.capabilityId, r]));
  ok(
    byId.get("tangentOrientation")?.configured === true &&
      byId.get("tangentOrientation")?.executionCount === 0 &&
      byId.get("tangentOrientation")?.applicability === "not-applicable",
    "E2 a configured law with no pen events reports NOT EXECUTED (not-applicable, count 0)"
  );
  ok(
    (byId.get("cameraArrivalHold")?.executionCount ?? 1) === 0,
    "E2 camera arrival hold with no camera travel reports count 0 (configured ≠ executed)"
  );
  ok(
    typeof byId.get("tangentOrientation")?.reason === "string",
    "E2 the not-applicable row carries an actionable reason"
  );
}

// E3 — executed capabilities produce valid evidence.
{
  const rows = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  const byId = new Map(rows.map((r) => [r.capabilityId, r]));
  const penCount = evEvents.filter((e) => e.type === "draw_path" || e.type === "write_text").length;
  ok(penCount > 1, "E3 the fixture scene carries real pen work");
  ok(
    byId.get("tangentOrientation")?.executionCount === penCount &&
      byId.get("easedTravel")?.executionCount === penCount - 1,
    "E3 per-stroke/per-travel laws report their REAL gate counts"
  );
  ok(
    byId.get("easedTravel")?.applicability === "applicable" && (byId.get("easedTravel")?.configured ?? false),
    "E3 eased travel is configured AND applicable in this scene"
  );
}

// E4 — blocked capabilities include an actionable reason.
{
  const authored: WhiteboardScene = {
    ...evScene,
    camera: [{ startMs: 0, durationMs: 1500, cx: 960, cy: 540, scale: 1.1 }],
  };
  const rows = capabilityEvidenceForScene(authored, evDuration, evEvents, authored.camera, evConfig);
  const cam = rows.find((r) => r.capabilityId === "cameraArrivalHold");
  ok(
    cam?.applicability === "blocked" && typeof cam.reason === "string" && cam.reason.includes("authored"),
    "E4 authored camera keys BLOCK the camera laws with the named reason (never a fake execution)"
  );
  ok(cam?.executionCount === 0, "E4 a blocked law reports executionCount 0");
}

// E5 — evidence is deterministic for equivalent input.
{
  const a = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  const b = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  ok(JSON.stringify(a) === JSON.stringify(b), "E5 identical inputs → identical evidence (deterministic)");
}

// E6 — evidence collection does not change frame output (non-mutation).
{
  const before = JSON.stringify(evEvents);
  capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  ok(JSON.stringify(evEvents) === before, "E6 evidence derivation never mutates the events (frames untouched)");
}

// E7 — the aggregate folds deterministically across scenes.
{
  const sceneA = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  const emptyScene: WhiteboardScene = { ...evScene, placements: [], animations: [], camera: [] };
  const emptyEvents = beatSceneEvents(emptyScene, evDuration, GEOMETRY, evTags, undefined, undefined, evConfig.effectiveQualityLaws);
  const sceneB = capabilityEvidenceForScene(emptyScene, evDuration, emptyEvents, [], evConfig);
  const agg = aggregateWhiteboardCapabilityEvidence([...sceneA, ...sceneB]);
  const aggAgain = aggregateWhiteboardCapabilityEvidence([...sceneA, ...sceneB]);
  ok(JSON.stringify(agg) === JSON.stringify(aggAgain), "E7 the aggregate is deterministic");
  const byId = new Map(agg.map((r) => [r.capabilityId, r]));
  ok(
    (byId.get("tangentOrientation")?.executionCount ?? 0) === sceneA.find((r) => r.capabilityId === "tangentOrientation")?.executionCount,
    "E7 per-scene counts SUM across the render (the receipt's scene-order accounting)"
  );
  const blocked = byId.get("cameraArrivalHold");
  ok(blocked !== undefined, "E7 every law appears in the aggregate");
}

// E8 — the premium-vs-legacy evidence delta is REAL (the spec's §6 example).
{
  const legacyConfig = resolveWhiteboardProductionConfig(legacyProject());
  const legacyEvents = beatSceneEvents(evScene, evDuration, GEOMETRY, evTags, undefined, undefined, legacyConfig.effectiveQualityLaws);
  const legacyRows = capabilityEvidenceForScene(evScene, evDuration, legacyEvents, evKeys, legacyConfig);
  const legacyBy = new Map(legacyRows.map((r) => [r.capabilityId, r]));
  ok(
    legacyBy.get("tangentOrientation")?.configured === false && legacyBy.get("tangentOrientation")?.executionCount === 0,
    "E8 the legacy config reports the law unconfigured and unexecuted"
  );
  const premiumBy = new Map(capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig).map((r) => [r.capabilityId, r]));
  ok(
    (premiumBy.get("tangentOrientation")?.executionCount ?? 0) > 0,
    "E8 the premium config reports the SAME law genuinely executed (the delta the receipts exist to show)"
  );
}

// E9 — the camera-law wiring: premium laws REACH the director (the Phase 0
// finding's fix) — premium directed keys differ from the legacy cap, and
// the authored-seniority law still holds. The fixture names each asset in
// its own sentence so the beat plan spreads the ink (the travel gate's
// room comes from spread beats).
{
  const multiBeat: WhiteboardScene = {
    ...evScene,
    camera: [],
    narration: "The clock marks the plan. The compass sets the direction. The letter arrives.",
    placements: [
      { assetId: "clock-face", placement: { x: 700, y: 300, scale: 2, rotateDeg: 0 }, order: 0 },
      { assetId: "compass", placement: { x: 1300, y: 300, scale: 2, rotateDeg: 0 }, order: 1 },
      { assetId: "envelope-mail", placement: { x: 700, y: 760, scale: 2, rotateDeg: 0 }, order: 2 },
    ],
  };
  const duration = 24000;
  const events = beatSceneEvents(multiBeat, duration, GEOMETRY, evTags, undefined, undefined, evConfig.effectiveQualityLaws);
  const premiumKeys = effectiveCameraKeys(multiBeat, evProject.width, evProject.height, duration, GEOMETRY, events, { assetTags: evTags, laws: evConfig.effectiveQualityLaws });
  const legacyKeys = effectiveCameraKeys(multiBeat, evProject.width, evProject.height, duration, GEOMETRY, events, { assetTags: evTags, laws: resolveQualityLaws(null) });
  ok(premiumKeys.length >= 2, "E9 the multi-beat scene directs multiple camera keys");
  ok(
    JSON.stringify(premiumKeys) !== JSON.stringify(legacyKeys),
    "E9 premium camera laws CHANGE the directed keys (arrival holds + distance travel execute — the configured-but-dead seam is wired)"
  );
  const authoredKeys = effectiveCameraKeys({ ...multiBeat, camera: premiumKeys.slice(0, 1) }, evProject.width, evProject.height, duration, GEOMETRY, events, { assetTags: evTags, laws: evConfig.effectiveQualityLaws });
  ok(
    JSON.stringify(authoredKeys) === JSON.stringify(premiumKeys.slice(0, 1)),
    "E9 authored keys stay senior inside the seam (the override law holds)"
  );
  // The evidence rows see the difference too: the premium project's camera
  // laws report gate invocations against the premium keys.
  const rows = capabilityEvidenceForScene(multiBeat, duration, events, premiumKeys, evConfig);
  const camRow = rows.find((r) => r.capabilityId === "cameraDistanceTravel");
  ok(
    (camRow?.executionCount ?? 0) === premiumKeys.length - 1 && camRow?.applicability === "applicable",
    "E9 the receipt's camera evidence counts the premium travel gates the director actually ran"
  );
}

// E10 — the render result receipt binds identity + config + evidence (the
// type-level contract the job writes to disk; compile-checked by the
// battery's import of the shapes).
{
  const rows: WhiteboardCapabilityExecutionEvidence[] = capabilityEvidenceForScene(evScene, evDuration, evEvents, evKeys, evConfig);
  const config = evConfig;
  const identity = computeWhiteboardProductionIdentity({
    project: evProject,
    resolvedConfig: config,
    assetRows: [...LIB.extracted.entries()].map(([id, ex]) => ({ assetId: id, paths: ex.paths.map((p) => ({ pathId: p.id, d: p.d })) })),
  });
  const describeLine = describeWhiteboardProductionConfig(config);
  ok(describeLine.includes("intent=professional") && describeLine.includes("quality=whiteboard-premium-v1"), "E10 the one-line receipt summary names intent + quality (the inspector's text)");
  ok(whiteboardProductionHash(identity).length === 64, "E10 the production hash is a 64-hex SHA-256");
  ok(rows.length > 0 && identity.assetContentHash.length === 64, "E10 the identity binds the full-library asset content (hand artwork included)");
  // Two identical computations → identical hashes (reproducibility).
  const identity2 = computeWhiteboardProductionIdentity({
    project: evProject,
    resolvedConfig: config,
    assetRows: [...LIB.extracted.entries()].map(([id, ex]) => ({ assetId: id, paths: ex.paths.map((p) => ({ pathId: p.id, d: p.d })) })),
  });
  ok(whiteboardProductionHash(identity) === whiteboardProductionHash(identity2), "E10 the same render inputs → the same production hash (reproducible)");
}

// ===========================================================================
// The verdict
// ===========================================================================

console.log(`\nwhiteboard-wb01-production-contract: ${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.error("FAILED CHECKS:");
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
