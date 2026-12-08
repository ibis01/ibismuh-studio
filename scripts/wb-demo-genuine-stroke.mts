// GENUINE-STROKE DIRECTIVE (2026-11-30) — the demonstration render.
//
// Renders the original five-scene demonstration ("How a studio turns a
// script into a finished film") through the REAL product path — the exact
// `renderWhiteboard` function the whiteboard job runs — with:
//   - REAL narration WAVs (validation/wb-demo/vo/scene-N.wav, house TTS)
//     consumed through voFiles + asrAnchors (the measured-clock + per-word
//     anchor path the production job uses);
//   - the original demo assets (scripts/wb-demo-assets.mts) loaded through
//     the SAME loadLibrary merge the upload lane rides, every one through
//     the W3 validator FIRST (a failure refuses the render — no silent
//     degradation);
//   - a synthesized house music bed (the ORIGINAL_LIBRARY synthesizer's own
//     expression, loudness-anchored) mixed through the shared audiomix
//     contract;
//   - whiteboard SFX on (pen strokes, page turns).
//
// Output: validation/wb-demo/final.mp4 + a receipt JSON (render stats, the
// D6 genuineness receipt per scene, ffprobe facts, QC verdict).
//
// STAGE-RESUMABLE (the sandbox's 10-minute foreground wall makes one-shot
// renders marginal): the stages are the engine's OWN seams, one function
// each — never a second implementation:
//
//   node --import tsx scripts/wb-demo-genuine-stroke.mts scene=N   → render
//       scene N ONLY, as a one-scene project through renderWhiteboard (the
//       identical loop body — scenes are independent: all-clean boards, no
//       carry) → validation/wb-demo/render/scene-N.mp4;
//   node --import tsx scripts/wb-demo-genuine-stroke.mts assemble → concat
//       the per-scene MP4s + the SFX layer (whiteboardSfxCues +
//       buildSceneSfxFile — the engine's own builder) + the bed through
//       assembleEngineFinal, then ffprobe + QC + forensics + receipt;
//   node --import tsx scripts/wb-demo-genuine-stroke.mts all       → the
//       whole pipeline in one run (the original shape).
//
//   node --import tsx scripts/wb-demo-genuine-stroke.mts
import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

import { DEMO_ASSETS, DEMO_NARRATION } from "./wb-demo-assets.mts";
import { loadLibrary, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { renderWhiteboard, buildSceneSfxFile, normalizeVoSlot } from "../src/lib/ibismuh/whiteboard/render";
import { buildCueSrt } from "../src/lib/ibismuh/whiteboard/captions";
import { whiteboardSfxCues } from "../src/lib/ibismuh/whiteboard/sfx-plan";
import { framePlanClock } from "../src/lib/ibismuh/whiteboard/tracks";
import { buildGeometry, drawingGenuineness, estimateSceneInkWindowMs, sceneDurationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { sceneVoiceAnchors } from "../src/lib/ibismuh/whiteboard/voice-anchors";
import { runQcReport } from "../src/lib/ibismuh/qc";
import { expectedCutsForTimeline } from "../src/lib/ibismuh/render-qc";
import { assembleEngineFinal, type EngineBed } from "../src/lib/ibismuh/audiomix";
import { bedExpression, ORIGINAL_LIBRARY } from "../src/lib/ibismuh/music";

const execFileAsync = promisify(execFile);
const OUT_DIR = path.resolve("validation/wb-demo");
const VO_DIR = path.join(OUT_DIR, "vo");
const TRACK_DURATION_SEC = 60; // original beds — the library's own loop length

// ---------------------------------------------------------------------------
// 0. The gate refuses a broken asset — loud, before anything renders.
// ---------------------------------------------------------------------------
for (const a of DEMO_ASSETS) {
  const report = validateAsset(a);
  if (!report.ok) {
    throw new Error(
      `demo asset "${a.id}" failed the W3 validator: ${report.findings.map((f) => `${f.check}(${f.pathId}): ${f.reason}`).join(" · ")}`
    );
  }
}

// ---------------------------------------------------------------------------
// 1. The house music bed — the SAME synthesizer expression the library's
//    own tracks are rendered with (original, $0, loudness-anchored upstream).
// ---------------------------------------------------------------------------
const bedDef = ORIGINAL_LIBRARY.find((d) => d.slug === "curiosity-spark") ?? ORIGINAL_LIBRARY[0];
const bedPath = path.join(OUT_DIR, "bed.flac");
if (!fs.existsSync(bedPath)) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  await execFileAsync(
    "ffmpeg",
    [
      "-f", "lavfi", "-t", String(TRACK_DURATION_SEC),
      "-i", `aevalsrc='${bedExpression(bedDef)}':s=48000`,
      "-af", `lowpass=f=${bedDef.lowpassHz},loudnorm=I=-16:TP=-1.5:LRA=11`,
      "-c:a", "flac", "-compression_level", "8",
      "-y", bedPath,
    ],
    { timeout: 180_000, maxBuffer: 8 * 1024 * 1024 }
  );
}
console.log(`bed: ${bedDef.slug} (${bedPath})`);

// ---------------------------------------------------------------------------
// 2. The project — five scenes, placements authored in DELIBERATE draw
//    order (the fill law draws placements in `order` × document order; the
//    beat compiler joins them to the narration's sentences in the same
//    order). No explicit animation events: the W2 beat planner + W4 word
//    anchors own the timing, the W5 camera director owns the framing.
// ---------------------------------------------------------------------------
const place = (assetId: string, x: number, y: number, scale: number, order: number, rotateDeg = 0) => ({
  assetId,
  placement: { x, y, scale, rotateDeg },
  order,
});

const scenes: WhiteboardScene[] = [
  {
    id: "demo-1-title",
    narration: DEMO_NARRATION["demo-1-title"],
    background: "#ffffff",
    placements: [place("demo-title", 360, 400, 1, 1), place("demo-clapper", 1470, 590, 1.35, 2)],
    animations: [],
    camera: [],
  },
  {
    id: "demo-2-script",
    narration: DEMO_NARRATION["demo-2-script"],
    background: "#ffffff",
    placements: [place("demo-script", 430, 250, 1.55, 1), place("demo-label-words", 940, 470, 1.9, 2)],
    animations: [],
    camera: [],
  },
  {
    id: "demo-3-director",
    narration: DEMO_NARRATION["demo-3-director"],
    background: "#ffffff",
    placements: [
      place("demo-director", 250, 330, 1.5, 1),
      place("demo-arrow-right", 640, 470, 0.9, 2),
      place("demo-storyboard", 900, 370, 1.55, 3),
    ],
    animations: [],
    camera: [],
  },
  {
    id: "demo-4-assets",
    narration: DEMO_NARRATION["demo-4-assets"],
    background: "#ffffff",
    placements: [
      { assetId: "demo-card-picture", placementId: "pic", placement: { x: 300, y: 260, scale: 1.35, rotateDeg: 0 }, order: 1 },
      { assetId: "demo-arrow-short", placementId: "flow-1", placement: { x: 540, y: 360, scale: 0.8, rotateDeg: 0 }, order: 2 },
      { assetId: "demo-card-text", placementId: "txt", placement: { x: 760, y: 260, scale: 1.35, rotateDeg: 0 }, order: 3 },
      { assetId: "demo-label-strokes", placementId: "lbl", placement: { x: 560, y: 740, scale: 1.7, rotateDeg: 0 }, order: 4 },
    ],
    animations: [],
    camera: [],
  },
  {
    id: "demo-5-render",
    narration: DEMO_NARRATION["demo-5-render"],
    background: "#ffffff",
    placements: [
      place("demo-monitor", 500, 260, 1.75, 1),
      place("demo-film-card", 1280, 460, 1.45, 2),
      // The closing phrase: 560 units wide × 1.5 = 840 → 1000..1840, inside
      // the 1920 board (the first render placed it at 1.8 scale from x=1240
      // and the final letters drew past the right edge — the frame forensics
      // caught it: "ready to shar|" at the cut).
      place("demo-label-ready", 1000, 750, 1.5, 3),
    ],
    animations: [],
    camera: [],
  },
];

const project: WhiteboardProject = {
  title: "How a video gets made — the genuine-stroke demonstration",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker", scale: 1 },
  sfxOn: true,
  scenes,
};

// The validator gate — the EXACT call the render route makes.
const lib = loadLibrary(DEMO_ASSETS as WhiteboardAsset[]);
if (lib.warnings.length > 0) {
  throw new Error(`demo assets the library refused: ${JSON.stringify(lib.warnings)}`);
}
const validated = validateWhiteboardProject(project, lib.libraryIndex);
if (!validated.project) {
  throw new Error(`demo project failed validation: ${JSON.stringify(validated.errors)}`);
}

// The library derivations the render loop builds internally (the same four
// maps, one build — the staged assembly reads the SAME schedules the
// renderer drew from).
const geometry = buildGeometry(
  [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
);
const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
  [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
);
const glyphAssets = new Set(
  [...lib.assets.values()].filter((a) => a.textMode === "glyph").map((a) => a.id)
);

// ---------------------------------------------------------------------------
// 3. Render — the REAL product path: measured VO clock, per-word anchors,
//    beat planner, camera director, genuineness receipt, audiomix contract.
// ---------------------------------------------------------------------------
const voFiles = new Map(
  scenes.map((s, i) => [s.id, path.join(VO_DIR, `scene-${i + 1}.wav`)])
);
for (const [, p] of voFiles) {
  if (!fs.existsSync(p)) throw new Error(`missing narration WAV: ${p}`);
}

const bed: EngineBed = {
  kind: "track",
  filePath: bedPath,
  gain: 0.16,
  fadeInSec: 1.5,
  fadeOutSec: 2,
  duckIntensity: "standard",
  why: "the genuine-stroke demonstration bed (the house synthesizer's own expression)",
};

const stage = (process.argv[2] ?? "all").toLowerCase();
const RENDER_DIR = path.join(OUT_DIR, "render");

// The shared per-scene derivation (the render loop's own inputs — one
// source for every stage): measured VO duration → scene clock → the
// normalized-VO anchors → the beat schedule → the genuineness receipt.
async function deriveScene(i: number) {
  const scene = scenes[i];
  const raw = voFiles.get(scene.id);
  if (!raw) throw new Error(`no narration WAV registered for scene "${scene.id}"`);
  const voMs =
    Number.parseFloat(
      (await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", raw])).stdout
    ) * 1000;
  // THE ONE CLOCK LAW (the A-contract's §8): the assemble stage books the
  // concat clock through the SAME derivation the renderer ran — the ink
  // floor rides (estimateProjectFrames passes the geometry-derived floor),
  // or a dense scene's derived clock DIVERGES from its own delivered file
  // (the receipted finding: scene-4 booked 11504ms while the renderer's
  // ink-floor clock delivered 12273ms/295 frames — one cut measured
  // missing at the booked boundary that was 0.79s away from the real one).
  const durationMs = sceneDurationMs(scene, voMs, estimateSceneInkWindowMs(scene, geometry));
  const norm = await normalizeVoSlot(raw, path.join(RENDER_DIR, "vo-norm"), scene.id);
  const normMs =
    Number.parseFloat(
      (await execFileAsync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", norm])).stdout
    ) * 1000;
  const anchors = await sceneVoiceAnchors({
    narration: scene.narration,
    voPath: norm,
    voDurationSec: normMs / 1000,
    sceneDurationMs: durationMs,
    asr: true,
  }).catch(() => null);
  const events = beatSceneEvents(scene, durationMs, geometry, assetTags, anchors, assetMeta);
  return { scene, durationMs, events, anchors };
}

// ---------------------------------------------------------------------------
// 3. Render — the REAL product path: measured VO clock, per-word anchors,
//    beat planner, camera director, genuineness receipt, audiomix contract.
// ---------------------------------------------------------------------------
if (stage === "all") {
  console.log("rendering (this drives chromium + ffmpeg — the real pipeline)...");
  const result = await renderWhiteboard(project, {
    outDir: RENDER_DIR,
    voFiles,
    asrAnchors: true,
    music: bed,
    uploadedAssets: DEMO_ASSETS,
    onProgress: (label, fraction) => {
      if (process.stdout.isTTY) process.stdout.write(`\r${Math.round(fraction * 100)}% ${label}          `);
      else if (label.includes("composing")) console.log(label);
    },
  });
  console.log("");
  console.log("=== the drawing-genuineness receipt (per scene) ===");
  for (let i = 0; i < result.genuineness.length; i++) {
    const g = result.genuineness[i];
    console.log(
      `${scenes[i].id}: progressive=${g.progressiveStrokes} handwritten=${g.handwrittenStrokes} wipe=${g.maskWipeTexts} fades=${g.fadedReveals} traced=${g.tracedRemainderFades} share=${g.progressiveShare}`
    );
  }
  // The captions lane (E-contract): the engine derived + validated the
  // sentence cues on the delivered clock (render.ts captions slice) — the
  // publish step materializes them as subtitles.srt beside the final, the
  // SAME move the production success path's publisher makes. No cues ⇒ no
  // file (the honesty law — never fabricate timings).
  if (result.captions?.cues?.length) {
    const srtPath = path.join(RENDER_DIR, "subtitles.srt");
    fs.writeFileSync(srtPath, buildCueSrt(result.captions.cues), "utf8");
    console.log(`CAPTIONS: ${srtPath} (${result.captions.cues.length} cues, engine-validated: ${JSON.stringify(result.captions.validation.ok)})`);
  } else {
    console.log("CAPTIONS: none — the engine derived no cues (honest absence)");
  }
  console.log(`FINAL: ${result.file}`);
  process.exit(0);
}

if (stage.startsWith("scene=")) {
  const n = Number.parseInt(stage.slice(6), 10);
  if (!(n >= 1 && n <= scenes.length)) throw new Error(`scene index out of range: ${stage}`);
  const scene = scenes[n - 1];
  // sfxOn OFF here: the one-scene project's own SFX layer would bake pen
  // sounds into the scene file AND the assemble stage would add the plan's
  // layer again — the SFX joins ONCE, at assembly (the full-run shape).
  const oneScene: WhiteboardProject = { ...project, scenes: [scene], sfxOn: false };
  console.log(`rendering scene ${n}/${scenes.length} ("${scene.id}") through renderWhiteboard...`);
  const result = await renderWhiteboard(oneScene, {
    outDir: path.join(RENDER_DIR, `scene-run-${n}`),
    voFiles: new Map([[scene.id, voFiles.get(scene.id) ?? ""]]),
    asrAnchors: true,
    music: null, // the bed joins once, at assembly
    uploadedAssets: DEMO_ASSETS,
    onProgress: (label, fraction) => {
      if (process.stdout.isTTY) process.stdout.write(`\r${Math.round(fraction * 100)}% ${label}          `);
      else if (label.includes("composing") || label.includes("frame ")) console.log(label);
    },
  });
  // Land the scene file under the engine's own name (the concat list reads
  // these); the genuineness receipt comes from THIS scene's schedule.
  const dest = path.join(RENDER_DIR, `scene-${n}.mp4`);
  fs.copyFileSync(result.file, dest);
  const g = result.genuineness[0];
  console.log(
    `scene ${n}: ${dest} (${result.scenes[0].frames} frames) genuineness: progressive=${g.progressiveStrokes} handwritten=${g.handwrittenStrokes} wipe=${g.maskWipeTexts} fades=${g.fadedReveals} share=${g.progressiveShare}`
  );
  process.exit(0);
}


// ---------------------------------------------------------------------------
// 4. ASSEMBLE stage — the engine's own assembly, from the per-scene MP4s:
//    concat + the SFX layer (the engine's own cue planner and builder) +
//    the bed through assembleEngineFinal, then ffprobe + QC + forensics.
// ---------------------------------------------------------------------------
if (stage !== "assemble") {
  throw new Error(`unknown stage "${stage}" — use scene=N, assemble, or all`);
}
for (let n = 1; n <= scenes.length; n++) {
  const f = path.join(RENDER_DIR, `scene-${n}.mp4`);
  if (!fs.existsSync(f)) throw new Error(`missing scene file ${f} — run scene=${n} first`);
}

// The per-scene schedules (the SAME derivation the render loop ran — one
// source) feed the SFX cue plan and the genuineness receipt.
const sceneMs: number[] = [];
const eventsByScene: AnimationEvent[][] = [];
const genuineness: DrawingGenuineness[] = [];
for (let i = 0; i < scenes.length; i++) {
  const d = await deriveScene(i);
  sceneMs.push(d.durationMs);
  eventsByScene.push(d.events);
  genuineness.push(drawingGenuineness(d.events, { glyphAssets, remainderKeys: new Set() }));
}

console.log("=== the drawing-genuineness receipt (per scene) ===");
for (let i = 0; i < genuineness.length; i++) {
  const g = genuineness[i];
  console.log(
    `${scenes[i].id}: progressive=${g.progressiveStrokes} handwritten=${g.handwrittenStrokes} wipe=${g.maskWipeTexts} fades=${g.fadedReveals} traced=${g.tracedRemainderFades} share=${g.progressiveShare}`
  );
}

// The SFX layer — the engine's own cue plan + builder over the shared clock.
const clock = framePlanClock(sceneMs, project.fps);
const sfxDir = path.join(RENDER_DIR, "sfx");
fs.mkdirSync(sfxDir, { recursive: true });
const { cues, startMsByScene } = whiteboardSfxCues(project, clock, eventsByScene);
const sfxParts: string[] = [];
for (let i = 0; i < scenes.length; i++) {
  const part = path.join(sfxDir, `sfx-${i + 1}.wav`);
  await buildSceneSfxFile(cues.filter((c) => c.sceneIndex === i), startMsByScene[i], clock.scenes[i].deliveredSec, part);
  sfxParts.push(part);
}
const sfxFile = path.join(RENDER_DIR, "sfx.wav");
await execFileAsync(
  "ffmpeg",
  ["-y", ...sfxParts.flatMap((p) => ["-i", p]), "-filter_complex", `concat=n=${sfxParts.length}:v=0:a=1[a]`, "-map", "[a]", "-c:a", "pcm_s16le", sfxFile],
  { timeout: 120_000, maxBuffer: 8 * 1024 * 1024 }
);

// The concat list + the engine's own final assembly (bed mix, loudness).
const totalSec = clock.scenes.reduce((a, s) => a + s.deliveredSec, 0);
const listFile = path.join(RENDER_DIR, "concat.txt");
fs.writeFileSync(listFile, scenes.map((_, i) => `file '${path.resolve(RENDER_DIR, `scene-${i + 1}.mp4`)}'`).join("\n") + "\n");
const finalFile = path.join(RENDER_DIR, "final.mp4");
const audio = await assembleEngineFinal({
  concatList: listFile,
  finalFile,
  totalSec,
  bed,
  hasVo: true,
  sfx: { inputArgs: ["-i", sfxFile], chains: [], labels: ["[2:a]"] },
  runFfmpeg: async (args: string[], gateDetail?: string) => {
    await execFileAsync("ffmpeg", args, { timeout: 300_000, maxBuffer: 32 * 1024 * 1024 });
    if (gateDetail) console.log(`  assembled: ${gateDetail}`);
  },
});
console.log(`audio receipt: ${JSON.stringify(audio)}`);

// ffprobe facts.
const probe = await execFileAsync("ffprobe", [
  "-v", "error",
  "-show_entries", "format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,duration",
  "-of", "json",
  finalFile,
]);
const probeJson = JSON.parse(probe.stdout);
console.log("=== ffprobe ===");
console.log(JSON.stringify(probeJson, null, 1));

// The QC battery. W1 — the harness books the cut expectation the SAME way
// the engine does (hard-concat scene boundaries on the delivered clock),
// so cut-alignment MEASURES in the receipt instead of reporting "no
// timeline reconstruction" (the W1 receipt gap, closed).
console.log("=== QC battery ===");
const totalNarrationSec = sceneMs.reduce((a, b) => a + b, 0) / 1000;
const qc = await runQcReport({
  mp4Path: finalFile,
  videoDuration: Number(probeJson.format?.duration ?? 0),
  narrationSec: totalNarrationSec,
  srtPath: null,
  expectedAspect: "16:9",
  frameRate: 24,
  expectedCuts: expectedCutsForTimeline(
    clock.scenes.map((s) => s.deliveredSec),
    clock.scenes.slice(1).map(() => ({ style: "cut" as const, durationSec: 0 }))
  ),
});
const qcChecks = (qc as { checks?: { id: string; status: string; value?: string }[] }).checks ?? [];
for (const c of qcChecks) console.log(`  ${c.id}: ${c.status}${c.value ? ` (${c.value})` : ""}`);
console.log(`  overall: ${(qc as { overall?: string }).overall ?? "unreported"}`);

// The W1 environment receipt — the runtime the demo actually rode, stamped
// against the contract runtimes (node 24 = the ci.yml + Dockerfile pin; the
// pinned playwright's own chromium revision). A receipt that cannot say
// WHAT it ran on is not evidence (the review's Node-version mismatch and
// browser-config findings land here). Never fabricated: a failed probe
// stays "unknown".
async function renderEnvironmentReceipt() {
  const ffmpegLine = await execFileAsync("ffmpeg", ["-version"])
    .then((r) => String(r.stdout).split("\n")[0]?.trim() ?? "unknown")
    .catch(() => "unknown");
  let playwright = "unknown";
  let chromiumPath = "unknown";
  try {
    const pw = await import("playwright");
    chromiumPath = pw.chromium.executablePath();
    const pkg = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "node_modules", "playwright-core", "package.json"), "utf8")
    ) as { version?: string };
    playwright = pkg.version ?? "unknown";
  } catch {
    /* unknown stays */
  }
  return {
    node: process.version,
    nodeContract: "24 (ci.yml + Dockerfile pin)",
    nodeMatchesContract: process.version.startsWith("v24."),
    platform: `${process.platform} ${process.arch}`,
    ffmpeg: ffmpegLine,
    playwright,
    chromiumPath,
  };
}
const environment = await renderEnvironmentReceipt();

// The frame forensics — named timestamps for visual inspection.
const framesDir = path.join(OUT_DIR, "forensics");
fs.mkdirSync(framesDir, { recursive: true });
for (const f of fs.readdirSync(framesDir)) fs.unlinkSync(path.join(framesDir, f));
const probeDur = Number(probeJson.format?.duration ?? 0);
const sampleTimes = [0.8, 2.5, 5, 8, 12, 15, 18, 21, 25, 28, 32, 36, 40, 44, 48, 51, 55, 60, 64, 68, 72, probeDur - 1].filter(
  (t) => t > 0 && t < probeDur
);
for (const t of sampleTimes) {
  const out = path.join(framesDir, `t${String(Math.round(t * 10)).padStart(4, "0")}.jpg`);
  await execFileAsync("ffmpeg", ["-y", "-ss", String(t), "-i", finalFile, "-frames:v", "1", "-q:v", "2", out], {
    timeout: 60_000,
  });
}
console.log(`forensics: ${sampleTimes.length} frames -> ${framesDir}`);

// The receipt JSON — the render's own record. W1: the environment stamp
// (what actually ran) and the stated QC verdict ride alongside the checks.
const receipt = {
  generatedAt: new Date().toISOString(),
  environment,
  project: { title: project.title, scenes: scenes.map((s) => s.id), fps: project.fps, width: project.width, height: project.height },
  assets: DEMO_ASSETS.map((a) => a.id),
  narration: DEMO_NARRATION,
  bed: { slug: bedDef.slug, path: bedPath },
  render: {
    finalFile,
    scenes: scenes.map((s, i) => ({ sceneId: s.id, durationMs: sceneMs[i], frames: clock.scenes[i].frames })),
    boardModes: scenes.map((s) => s.board?.mode ?? "clean"),
    audio,
  },
  genuineness,
  probe: probeJson,
  qc: {
    overall: (qc as { overall?: string }).overall ?? "unreported",
    checks: qcChecks.map((c) => ({ id: c.id, status: c.status, value: c.value ?? "" })),
  },
};
fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2));
console.log(`receipt: ${path.join(OUT_DIR, "receipt.json")}`);
console.log(`FINAL: ${finalFile}`);
