#!/usr/bin/env node
// SEMANTIC PRODUCTION INTELLIGENCE — the photosynthesis benchmark through
// the semantic workflow (the mandate's §16), plus the negative regression
// fixture (§18) and an optional unseen-topic generalization render (§17).
//
// WHAT IT PRODUCES (validation/semantic-benchmark/<topic>/):
//   project.json      — the compiled WhiteboardProject (5 scenes, boards,
//                       camera keys, carry policies, semantic groups).
//   plan.json         — the SemanticBeatPlan: beats, entities, acts,
//                       relationships, narration windows, timing source.
//   gate.json         — the pre-render gate verdict: coverage + findings.
//   receipt.json      — the render receipt (sha256, duration, scenes).
//   final.mp4         — the rendered video (when --render is passed).
//   negative/         — the LEGACY keyword scaffold for the same narration:
//                       its project.json + the gate refusal proving the
//                       original sparse shape is REJECTED by the new gate.
//
// THE HONEST AUDIO LAW: this benchmark renders SILENT (explicit scene
// clocks, the W1 baseline's own precedent) unless narration WAV files are
// supplied — the narration text rides the doc; estimated timing is labeled
// `estimated` in plan.json, never presented as measured alignment.
//
// Usage:
//   node --import tsx scripts/render-photosynthesis-semantic.mts
//   node --import tsx scripts/render-photosynthesis-semantic.mts --render
//   node --import tsx scripts/render-photosynthesis-semantic.mts --render --topic digestion

import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import { scaffoldSemanticProject } from "../src/lib/ibismuh/whiteboard/semantic-scaffold";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { scaffoldWhiteboardProject, buildGeneratedCards, buildKeywordChips, type ScaffoldSceneInput } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { refuseSparseBoard } from "../src/lib/ibismuh/whiteboard/semantic-quality-gate";

const args = process.argv.slice(2);
const DO_RENDER = args.includes("--render");
const TOPIC = args.includes("--topic") ? (args[args.indexOf("--topic") + 1] ?? "photosynthesis") : "photosynthesis";

const BENCHMARKS: Record<string, { narration: string; label: string }> = {
  photosynthesis: {
    label: "How photosynthesis works",
    narration:
      "How does photosynthesis work? A plant takes in sunlight, water, and carbon dioxide. In the leaves, chlorophyll captures the sunlight and powers a remarkable transformation. Water travels up from the roots. Carbon dioxide enters through tiny openings in the leaves. Using light energy, the plant combines them to make glucose, its food, and releases oxygen into the air. Sunlight in, food made, oxygen out. That is photosynthesis.",
  },
  digestion: {
    label: "How digestion works",
    narration:
      "How does digestion work? Food enters the mouth, where chewing breaks it apart. Saliva and enzymes start breaking down the food chemically. The swallowed food travels down to the stomach, where acid mixes with it. The food then moves into the intestines, and the nutrients are absorbed into the blood. In the end, the body has turned the meal into nutrients and energy.",
  },
  "water-cycle": {
    label: "The water cycle",
    narration:
      "The water cycle never stops. The sun heats the oceans and lakes, and water evaporates into vapor. The vapor rises and condenses into clouds high in the sky. When the clouds grow heavy, rain falls as precipitation. The water collects in rivers and back in the seas, and the cycle begins again.",
  },
  circuit: {
    label: "Simple electrical circuits",
    narration:
      "A simple electrical circuit needs four parts. The battery pushes the current through the wires. The bulb lights up when the current flows through it. The switch controls the loop. If the switch is open, the current stops, and the bulb goes dark.",
  },
};

const bench = BENCHMARKS[TOPIC] ?? BENCHMARKS.photosynthesis;
const OUT_DIR = path.join("validation", "semantic-benchmark", TOPIC);
const NEG_DIR = path.join(OUT_DIR, "negative");

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.mkdirSync(NEG_DIR, { recursive: true });

  // ---- The semantic production (the normal workflow: narration → plan →
  // boards → gate → render). Nothing here knows the storyboard; every beat,
  // window and arrow is a compile-time derivation of the narration.
  const out = scaffoldSemanticProject({
    videoId: `semantic-${TOPIC}`,
    narration: bench.narration,
    topic: bench.label,
  });
  fs.writeFileSync(path.join(OUT_DIR, "plan.json"), JSON.stringify({ pack: out.pack?.id ?? null, ...out.plan }, null, 2) + "\n");
  fs.writeFileSync(path.join(OUT_DIR, "gate.json"), JSON.stringify(out.gate, null, 2) + "\n");
  console.log(`semantic plan: pack=${out.pack?.id ?? "generic"} acts=${out.plan?.acts.length} beats=${out.plan?.beats.length}`);
  console.log(`gate: ok=${out.gate?.ok} coverage=${out.gate?.coverage.percent}% essential (${out.gate?.coverage.coveredEssential}/${out.gate?.coverage.totalEssential})`);
  if (!out.ok || !out.project) {
    console.error("SEMANTIC GATE REFUSED THE PRODUCTION:");
    for (const f of out.gate?.findings ?? []) console.error(`  ${f.code}: ${f.message}\n    repair: ${f.repair}`);
    process.exit(1);
  }
  fs.writeFileSync(path.join(OUT_DIR, "project.json"), JSON.stringify(out.project, null, 2) + "\n");

  // ---- The negative regression: the SAME narration through the ORIGINAL
  // keyword scaffold (the failed benchmark's exact path), refused by the
  // new gate.
  const sceneInput: ScaffoldSceneInput = { index: 1, title: bench.label, narration: bench.narration };
  const generated = [
    ...buildGeneratedCards({ videoId: `legacy-${TOPIC}`, topic: bench.label, lastNarration: bench.narration }),
    ...buildKeywordChips({ videoId: `legacy-${TOPIC}`, scenes: [sceneInput] }),
  ];
  const legacyLib = loadLibrary(generated);
  const legacyGeometry = buildGeometry(
    [...legacyLib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
  );
  const legacy = scaffoldWhiteboardProject({
    scenes: [sceneInput],
    topic: bench.narration.split(" ").slice(0, 8).join(" "),
    geometry: legacyGeometry,
    generatedAssets: generated,
    fitSceneClockToInk: true,
  });
  const legacyChecked = validateWhiteboardProject(JSON.parse(JSON.stringify(legacy)), legacyLib.libraryIndex);
  const refusal = legacyChecked.project ? refuseSparseBoard(legacyChecked.project, out.plan.beats.length) : null;
  fs.writeFileSync(
    path.join(NEG_DIR, "project.json"),
    JSON.stringify({ scenes: legacy.scenes.length, placements: legacy.scenes[0]?.placements.length ?? 0, ...legacy }, null, 2) + "\n"
  );
  fs.writeFileSync(
    path.join(NEG_DIR, "gate-refusal.json"),
    JSON.stringify(
      {
        structurallyValid: Boolean(legacyChecked.project),
        structuralErrors: legacyChecked.errors,
        semanticGateRefusal: refusal,
        sentenceCount: out.plan.beats.length,
      },
      null,
      2
    ) + "\n"
  );
  console.log(`negative fixture: legacy scenes=${legacy.scenes.length} structurallyValid=${Boolean(legacyChecked.project)} refused=${refusal !== null}`);

  if (!DO_RENDER) {
    console.log("(dry run — pass --render to produce final.mp4)");
    return;
  }

  // ---- The render (the existing pipeline; deterministic frames).
  const started = Date.now();
  const result = await renderWhiteboard(out.project, {
    outDir: OUT_DIR,
    uploadedAssets: out.generatedAssets,
    onProgress: (label, fraction) => {
      if (Math.round(fraction * 100) % 25 === 0) console.log(`${Math.round(fraction * 100)}% ${label}`);
    },
  });
  const bytes = fs.readFileSync(result.file);
  const receipt = {
    topic: bench.label,
    pipeline: "semantic-increment-1",
    packId: out.pack?.id ?? null,
    coveragePercent: out.gate.coverage.percent,
    essentialPropositions: out.gate.coverage.totalEssential,
    scenes: result.scenes.length,
    renderedDurationMs: Math.round(result.durationSec * 1000),
    narrationClockMs: out.gate.metrics.productionClockMs,
    timingSource: out.plan.timingSource,
    audio: "silent (explicit clocks — the W1 baseline's honest-audio law)",
    video: result.file,
    renderMs: Date.now() - started,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  };
  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
