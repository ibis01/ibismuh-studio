#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject, buildGeneratedCards, buildKeywordChips, type ScaffoldSceneInput } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { buildGeometry, estimateSceneInkWindowMs, sceneDurationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { musicProfileForNiche, droneSource } from "../src/lib/ibismuh/render";

const OUT_DIR = path.join("validation", "photosynthesis-explainer");
const AUDIO = path.resolve(OUT_DIR, "photosynthesis-narration.wav");
const SCRIPT = "How does photosynthesis work? A plant takes in sunlight, water, and carbon dioxide. In the leaves, chlorophyll captures the sunlight and powers a remarkable transformation. Water travels up from the roots. Carbon dioxide enters through tiny openings in the leaves. Using light energy, the plant combines them to make glucose, its food, and releases oxygen into the air. Sunlight in, food made, oxygen out. That is photosynthesis.";

async function main(): Promise<void> {
  if (!fs.existsSync(AUDIO)) throw new Error(`Narration file is missing: ${AUDIO}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const sceneInput: ScaffoldSceneInput = { index: 1, title: "How photosynthesis works", narration: SCRIPT };
  const generated = [
    ...buildGeneratedCards({ videoId: "photosynthesis-explainer", topic: "How photosynthesis works", lastNarration: SCRIPT }),
    ...buildKeywordChips({ videoId: "photosynthesis-explainer", scenes: [sceneInput] }),
  ];
  const lib = loadLibrary(generated);
  const geometry = buildGeometry([...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) })));
  const scaffolded = scaffoldWhiteboardProject({ scenes: [sceneInput], topic: "photosynthesis sunlight water carbon dioxide glucose oxygen", fitSceneClockToInk: true, geometry, generatedAssets: generated });
  const draft = scaffolded.scenes[0];
  const inkFloor = estimateSceneInkWindowMs(draft as never, geometry);
  const narrationMs = Math.round((await probeDurationSec(AUDIO) ?? 0) * 1000);
  const durationMs = Math.max(30000, narrationMs, inkFloor);
  const project = { ...scaffolded, scenes: [{ ...draft, durationMs }] };
  const checked = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), lib.libraryIndex);
  if (checked.errors.length) throw new Error(`Whiteboard project validation failed: ${checked.errors.join("; ")}`);
  const profile = musicProfileForNiche("education");
  const result = await renderWhiteboard(checked.project, {
    outDir: OUT_DIR,
    uploadedAssets: generated,
    voFiles: new Map([[checked.project.scenes[0].id, AUDIO]]),
    music: { kind: "drone", source: droneSource(profile), lowpassHz: profile.lowpassHz, duckIntensity: "standard", why: "quiet educational bed" },
    asrAnchors: true,
    onProgress: (label, fraction) => { if (Math.round(fraction * 100) % 25 === 0) console.log(`${Math.round(fraction * 100)}% ${label}`); },
  });
  const bytes = fs.readFileSync(result.file);
  const receipt = {
    topic: "How photosynthesis works",
    narration: SCRIPT,
    narrationFile: AUDIO,
    targetDurationMs: 30000,
    renderedDurationMs: durationMs,
    video: result.file,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
    scenes: result.scenes,
    assets: generated.map((a) => a.id),
  };
  fs.writeFileSync(path.join(OUT_DIR, "photosynthesis-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(JSON.stringify(receipt, null, 2));
}

main().catch((error) => { console.error(error); process.exit(1); });
