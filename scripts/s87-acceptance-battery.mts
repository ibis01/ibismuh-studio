// S87 slice 5 — THE §4.C ACCEPTANCE BATTERY (the Universal Timeline close).
//
// The S76 §4.C conditions, proven the S76 standard way: deterministic pins
// (already in scripts/test-unit.mts, slices 1-4) PAIRED with real output
// artifacts and mechanical measurement, human-reviewable. This script is
// the artifacts half — it renders REAL videos through BOTH engine lanes
// with zero AI spend and holds the delivered pixels to the contract:
//
//   §4.C-1  cross-engine rendering through the contract:
//             A) the Whiteboard lane — renderWhiteboard over a scaffolded
//                project (real planner, real chromium, synthesized VO +
//                music bed) composing on the frame-quantized tracks clock;
//             B) the compositor lane — renderVideo (kenburns) over a
//                schema-2 doc, the plan feed driving durations + kinds.
//   §4.C-2  sync: VO slots + the music bed ride the scene windows (A: the
//             final carries audio; the per-scene encodes carry their VO);
//             B: the narration segments ride the plan windows.
//   §4.C-3  transition timing: cut boundaries land where the contract says
//             (A: probed per-scene durations ≡ the plan windows; B: the
//             render's expectedCuts ≡ the plan boundary, hard cuts).
//   §4.C-4  round-trip identity: serialize → parse → serialize is
//             byte-identical (B's doc); the engine tracks re-derive
//             byte-identically from the same frame plan (A).
//   §4.C-5  future-engine compatibility: the engine-authored tracks read
//             back through the SAME planFromTracks (A re-proves it on the
//             real render's own numbers).
//
// Usage: node --import tsx scripts/s87-acceptance-battery.mts [--out DIR]
//        [--only A,B,C,D,E]   (run a subset — the S165 parts run standalone)
//        [--write-golden]     (with --only=D: re-render + commit the S165
//                              golden baselines — a DELIBERATE act)
// Exit 0 = the battery passed; anything else prints the failing condition.
// Artifacts (final.mp4s, per-scene encodes, the report JSON) stay in the
// out dir for human review — the battery never claims visual quality.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile as execFileCb } from "child_process";
import { promisify } from "util";
import { resolveGoldenFile, writeGoldenParts } from "./benchmark-lib.mts";

const execFileP = promisify(execFileCb);

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "/tmp/s87-battery";
})();

// S165 — the subset selector: "--only D" runs just the golden harness,
// "--only E" just the dedup benchmark; absent, ALL parts run (A–E).
const ONLY = (() => {
  const i = process.argv.indexOf("--only");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1].split(",") : null;
})();
const WRITE_GOLDEN = process.argv.includes("--write-golden");
const runPart = (id: string): boolean => ONLY === null || ONLY.includes(id);

// ---- receipts -------------------------------------------------------------
interface Check {
  condition: string;
  label: string;
  ok: boolean;
  detail: string;
}
const checks: Check[] = [];
let failed = 0;
function check(condition: string, label: string, ok: boolean, detail: string): void {
  checks.push({ condition, label, ok, detail });
  if (!ok) failed++;
  console.log(`  ${ok ? "✓" : "✗"} [${condition}] ${label} — ${detail}`);
}
const near = (a: number, b: number, tol: number) =>
  Math.abs(a - b) <= tol ? `${a}s ≡ ${b}s (±${tol})` : `${a}s vs ${b}s (tol ${tol}) — MISMATCH`;

async function ffmpeg(args: string[]): Promise<void> {
  await execFileP("ffmpeg", ["-y", "-v", "error", ...args], { maxBuffer: 32 * 1024 * 1024 });
}
async function probeDurationSec(file: string): Promise<number | null> {
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error", "-show_entries", "format=duration", "-of", "json", file,
    ]);
    return Number(JSON.parse(stdout).format?.duration ?? NaN) || null;
  } catch {
    return null;
  }
}
async function hasAudioStream(file: string): Promise<boolean> {
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error", "-select_streams", "a", "-show_entries", "stream=codec_type", "-of", "csv=p=0", file,
    ]);
    return stdout.includes("audio");
  } catch {
    return false;
  }
}
function deepEq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ===========================================================================
// PART A — the ENGINE lane: a real Whiteboard render on the contract clock
// ===========================================================================
async function partA(): Promise<void> {
  console.log("\nPart A — the Whiteboard lane (real chromium render, $0 AI spend)");
  const { renderWhiteboard } = await import("../src/lib/ibismuh/whiteboard/render");
  const { scaffoldWhiteboardProject } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
  const { loadLibrary } = await import("../src/lib/ibismuh/whiteboard/assets");
  const { validateWhiteboardProject } = await import("../src/lib/ibismuh/whiteboard/storyboard");
  const { buildGeometry, estimateProjectFrames } = await import("../src/lib/ibismuh/whiteboard/timing");
  const { framePlanClock, whiteboardTracks } = await import("../src/lib/ibismuh/whiteboard/tracks");
  const { planFromTracks } = await import("../src/lib/ibismuh/composition-plan");

  const dir = path.join(OUT_DIR, "whiteboard");
  fs.mkdirSync(dir, { recursive: true });

  // The REAL planner scaffolds the project (rule-table picks, engine
  // placements, 640×360@24 to keep the battery fast).
  const project = scaffoldWhiteboardProject({
    scenes: [
      { index: 1, title: "The hook", narration: "money grows when you measure the budget" },
      { index: 2, title: "The proof", narration: "the data chart shows the growth trend" },
      { index: 3, title: "The close", narration: "one two three four five" },
    ],
    topic: "acceptance battery",
    width: 640,
    height: 360,
    fps: 24,
  });
  // Mixed duration sources — every precedence the estimator supports:
  // scene-1 EXPLICIT 4000ms; scene-2 VO-MEASURED (a 4.0s WAV + the 350ms
  // tail); scene-3 NARRATION-ESTIMATED (5 words → the 4s clamp floor).
  project.scenes[0].durationMs = 4000;
  const lib = loadLibrary();
  const { project: valid, errors } = validateWhiteboardProject(project, lib.libraryIndex);
  if (!valid) throw new Error(`the battery fixture is invalid: ${errors.join("; ")}`);

  // Synthesized VO (scene-2 only — the VO-measured path) + the music bed.
  const vo2 = path.join(dir, "vo-scene-2.wav");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:duration=4", "-ar", "48000", "-ac", "1", vo2]);
  const bed = path.join(dir, "bed.flac");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=15", "-ar", "48000", "-ac", "2", bed]);

  // The independent recompute the assertions hold the render to. WB-P3:
  // the renderer floors the derived clocks at the ink window (the geometry
  // rides), so the battery's recompute rides the SAME derivation (the
  // two-clock pin's own law — the estimator and the render can never
  // disagree); the expected windows derive from that recompute instead of
  // a hardcoded literal (the floors are part of the clock truth now).
  const voMsBySceneId = new Map<string, number>([["scene-2", 4000]]);
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
  );
  const { sceneMs } = estimateProjectFrames(valid, voMsBySceneId, geometry);
  // The frame-quantized windows, derived from the SAME clock the render
  // used (explicit > VO-measured-with-floor > estimate-with-floor).
  const clock = framePlanClock(sceneMs, valid.fps);
  const expectedWindows = clock.scenes.map((s) => ({
    startSec: s.startSec,
    endSec: s.endSec,
    durationSec: Math.round(s.deliveredSec * 100) / 100,
  }));
  const expectedTracks = whiteboardTracks(valid, sceneMs, { voSceneIds: ["scene-2"], musicOn: true });

  const result = await renderWhiteboard(valid, {
    outDir: dir,
    voFiles: new Map([["scene-2", vo2]]),
    musicPath: bed,
  });

  // §4.C-1 — the render composed through the contract: the returned plan is
  // the tracks read, and the tracks are the frame plan in the grammar.
  check("4.C-1", "the engine emits contract tracks (re-derivation is byte-identical)",
    deepEq(result.tracks, expectedTracks),
    `${result.tracks[0].clips.length} whiteboard clips, kinds ${result.tracks.map((t) => t.kind).join("/")}`);
  check("4.C-1", "the plan is the tracks read (one consumer, every engine)",
    deepEq(result.plan, planFromTracks({ tracks: result.tracks }, 3)),
    `origin=${result.plan.origin}, total=${result.plan.totalSec}s`);
  check("4.C-1", "the composition clock is the frame plan",
    result.plan.scenes.map((s) => [s.startSec, s.endSec]).join(" | ") === expectedWindows.map((w) => [w.startSec, w.endSec]).join(" | "),
    `windows ${result.plan.scenes.map((s) => `${s.startSec}-${s.endSec}`).join(", ")}`);

  // §4.C-3 — the delivered cut: per-scene encodes land on the plan windows.
  for (let i = 0; i < result.scenes.length; i++) {
    const dur = (await probeDurationSec(result.scenes[i].file)) ?? -1;
    check("4.C-3", `scene ${i + 1} encodes on its contract window`,
      Math.abs(dur - expectedWindows[i].durationSec) <= 0.06,
      near(dur, expectedWindows[i].durationSec, 0.06));
  }
  const finalDur = (await probeDurationSec(result.file)) ?? -1;
  check("4.C-3", "the concat total is the contract total",
    Math.abs(finalDur - result.plan.totalSec) <= 0.25,
    near(finalDur, result.plan.totalSec, 0.25));

  // §4.C-2 — sync: the VO slots and the bed actually ride the file.
  check("4.C-2", "the final carries the mixed audio (VO slot + bed)",
    await hasAudioStream(result.file), (await hasAudioStream(result.file)) ? "audio stream present" : "NO audio stream");
  const voScene = await probeDurationSec(result.scenes[1].file);
  check("4.C-2", "the VO-carrying scene keeps its narration (apad to the window)",
    voScene !== null && Math.abs(voScene - expectedWindows[1].durationSec) <= 0.06,
    near(voScene ?? -1, expectedWindows[1].durationSec, 0.06));

  // §4.C-5 — future-engine compatibility, re-proven on the real numbers:
  // the engine-authored tracks parse through the shared reader with the
  // scaffold's row linkages intact.
  check("4.C-5", "engine tracks carry the row linkages through the shared reader",
    result.plan.scenes.map((s) => s.sceneIndex).join(",") === "1,2,3",
    `sceneIndex [${result.plan.scenes.map((s) => s.sceneIndex).join(", ")}]`);
}

// ===========================================================================
// PART B — the COMPOSITOR lane: a real kenburns render on the plan feed
// ===========================================================================
async function partB(): Promise<void> {
  console.log("\nPart B — the compositor lane (real kenburns render, the plan feed)");
  const { renderVideo } = await import("../src/lib/ibismuh/render");
  const { assembleTimeline, serializeTimeline, parseTimeline } = await import("../src/lib/ibismuh/timeline");
  const { compositionPlan } = await import("../src/lib/ibismuh/composition-plan");
  const { videoDir } = await import("../src/lib/ibismuh/ai");
  const { sceneImageFile, sceneWavFile } = await import("../src/lib/ibismuh/story");
  type Scene = import("../src/lib/ibismuh/types").Scene;

  const videoId = "s87-battery-compositor";
  const dir = videoDir(videoId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });

  const scenes: Scene[] = [
    {
      index: 1, title: "Beat one", narration: "one two three four five",
      visual: "a red frame", camera: "slow push", mood: "bright",
      caption: "", hostInScene: false, rehook: false, sfx: "none",
    },
    {
      index: 2, title: "Beat two", narration: "six seven eight nine ten",
      visual: "a blue frame", camera: "gentle pan", mood: "warm",
      caption: "", hostInScene: false, rehook: false, sfx: "none",
    },
  ];

  // Synthetic art + narration (measured lengths the doc will carry).
  await ffmpeg(["-f", "lavfi", "-i", "color=c=0x803030:s=1280x720:d=0.04", "-frames:v", "1", path.join(dir, sceneImageFile(1))]);
  await ffmpeg(["-f", "lavfi", "-i", "color=c=0x304080:s=1280x720:d=0.04", "-frames:v", "1", path.join(dir, sceneImageFile(2))]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-ar", "48000", "-ac", "1", path.join(dir, sceneWavFile(1))]);
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:duration=3.5", "-ar", "48000", "-ac", "1", path.join(dir, sceneWavFile(2))]);

  // The contract doc: assemble (measured WAV windows) → a studio-style
  // boundary edit (the doc's per-scene pick is SENIOR to the video-level
  // seam — the S2 law; pinning it to "cut" makes §4.C-3 mechanically exact:
  // the assembled default is a blend, whose windows are already
  // parity-pinned in the unit suite) → save → reopen.
  const doc = assembleTimeline(scenes, {
    ttsSpeed: 1,
    renderMode: "kenburns",
    wavDurations: { 1: 3.0, 2: 3.5 },
  });
  doc.scenes[1].transitionIn = "cut";
  const stored = serializeTimeline(doc);
  const reopened = parseTimeline(stored);
  if (!reopened) throw new Error("the battery doc failed to reopen — the battery cannot run");

  // §4.C-4 — round-trip identity: serialize → parse → serialize, byte-identical.
  const reserialized = serializeTimeline(reopened);
  check("4.C-4", "a saved timeline reopens and re-serializes byte-identically",
    reserialized === stored,
    stored === reserialized ? `${stored.length} bytes identical` : "the bytes DIVERGED");

  const plan = compositionPlan(reopened, 2);
  if (!plan) throw new Error("the battery doc produced no plan — the battery cannot run");
  check("4.C-1", "the compositor reads the TRACKS (schema 2, origin ledger)",
    plan.origin === "tracks", `origin=${plan.origin}, windows ${plan.scenes.map((s) => `${s.startSec}-${s.endSec}`).join(", ")}`);
  check("4.C-1", "the studio's boundary edit rides the tracks (the per-scene pick is senior)",
    plan.scenes[1].transitionIn === "cut", `plan transitionIn[1]=${String(plan.scenes[1].transitionIn)}`);

  // The real render — the plan feed drives durations + kinds (the slice-2
  // cutover), hard cuts so §4.C-3 is mechanically exact.
  const result = await renderVideo({
    videoId,
    scenes,
    mode: "kenburns",
    burnSubtitles: false,
    smartCaptions: false,
    music: false,
    sfx: false,
    timelinePlan: plan,
    sceneDurationsSec: plan.scenes.map((s) => s.durationSec),
    transition: { style: "cut", durationSec: 0.4 },
    quality: "draft",
    aspectRatio: "16:9",
    frameRate: 24,
  });

  // §4.C-3 — the cut lands exactly where the contract says.
  const boundary = plan.scenes[1].startSec;
  const cuts = result.expectedCuts?.cuts ?? [];
  check("4.C-3", "the hard cut sits on the contract boundary",
    cuts.length === 1 && Math.abs(cuts[0] - boundary) <= 0.01,
    `expectedCuts [${cuts.join(", ")}] vs the plan boundary ${boundary}s`);

  const finalPath = path.join(dir, result.fileName);
  const finalDur = (await probeDurationSec(finalPath)) ?? -1;
  check("4.C-3", "the delivered total is the contract total (cuts: no overlap)",
    Math.abs(finalDur - plan.totalSec) <= 0.25,
    near(finalDur, plan.totalSec, 0.25));
  check("4.C-4", "the render result's own clock agrees with the file",
    Math.abs(result.durationSec - finalDur) <= 0.3,
    near(result.durationSec, finalDur, 0.3));

  // §4.C-2 — the narration segments ride the file.
  check("4.C-2", "the final carries the narration audio",
    await hasAudioStream(finalPath), (await hasAudioStream(finalPath)) ? "audio stream present" : "NO audio stream");

  // §4.C-1 — the lanes' geometries: the compositor kept the row's 16:9.
  check("4.C-1", "the compositor lane rendered at the row geometry",
    result.aspect === "16:9", `aspect=${result.aspect}`);
}

// ===========================================================================
// PART C — the GRAPHICS engine lane: a real motion-graphics render on the
// contract clock. THE S136 STABILISATION GATE (gate 4's decode-side proof):
// the graphics artifact was mux-proven (ffmpeg exit 0 + served bytes) but
// never DECODED in CI — the exact blind spot that let S130's render-killer
// ship behind green flags. This part ffprobe-measures the delivered MP4
// the same way Part A measures the whiteboard lane: per-scene encodes on
// the plan windows, the concat total, the audio stream, the one-consumer
// contract read-back.
// ===========================================================================
async function partC(): Promise<void> {
  console.log("\nPart C — the Graphics lane (real chromium render, $0 AI spend)");
  const { renderGraphics } = await import("../src/lib/ibismuh/graphics/render");
  const { scaffoldGraphicsDocLlm } = await import("../src/lib/ibismuh/graphics/llm-planner");
  const { graphicsTracks } = await import("../src/lib/ibismuh/graphics/tracks");
  const { planFromTracks } = await import("../src/lib/ibismuh/composition-plan");
  const { wavDurationSec } = await import("../src/lib/ibismuh/wav");

  const dir = path.join(OUT_DIR, "graphics");
  fs.mkdirSync(dir, { recursive: true });

  // The ZERO-AI native scaffold (no ask/call → the deterministic rule-table
  // base, exactly the production degradation floor).
  const { doc } = await scaffoldGraphicsDocLlm({
    scenes: [
      { index: 1, title: "The opener", narration: "the budget holds when the render proves it" },
      { index: 2, title: "The chart", narration: "one two three four five" },
    ],
    topic: "acceptance battery graphics",
    width: 640,
    height: 360,
    fps: 24,
  });

  // Synthesized VO (scene-2 slot) + the music bed — the same sync inputs
  // Part A gives the whiteboard lane.
  const vo2 = path.join(dir, "vo-scene-2.wav");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=330:duration=2", "-ar", "48000", "-ac", "1", vo2]);
  const bed = path.join(dir, "bed.flac");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=12", "-ar", "48000", "-ac", "2", bed]);

  // S152 — the MEASURED-VO clock: the render measures each narration WAV
  // (header math, Math.round(sec*1000)) and threads the map through the ONE
  // derivation, so an unplanned scene extends to its narration + the 350 ms
  // tail. The expected side of the contract must ride the SAME measured
  // clock — deriving it from the estimate alone compared two different
  // worlds (the CI receipt: vo2 is a real 2.0 s WAV, the estimate for the
  // same line lands elsewhere, and the byte-identity check read the
  // mismatch as an engine bug). The battery measures the SAME file the
  // render receives, with the SAME function, and mirrors the renderer's
  // rounding exactly.
  const vo2Ms = Math.round(wavDurationSec(fs.readFileSync(vo2)) * 1000);
  const expectedTracks = graphicsTracks(doc, {
    voSceneIds: ["scene-2"],
    musicOn: true,
    voMsBySceneId: new Map([["scene-2", vo2Ms]]),
  });

  const result = await renderGraphics(doc, {
    outDir: dir,
    voFiles: new Map([["scene-2", vo2]]),
    musicPath: bed,
  });

  // §4.C-1 — the same one-consumer law Part A proves for the whiteboard:
  // the graphics engine emits contract tracks, and the plan IS the tracks
  // read (never a second derivation).
  check("4.C-1", "the graphics engine emits contract tracks (re-derivation is byte-identical)",
    deepEq(result.tracks, expectedTracks),
    `${result.tracks[0].clips.length} graphics clips, kinds ${result.tracks.map((t) => t.kind).join("/")}`);
  check("4.C-1", "the plan is the tracks read (one consumer, every engine)",
    deepEq(result.plan, planFromTracks({ tracks: result.tracks }, 2)),
    `origin=${result.plan.origin}, total=${result.plan.totalSec}s`);

  // §4.C-3 — DECODE-SIDE MEASUREMENT (the gate's missing half): ffprobe
  // every delivered artifact against the contract.
  for (let i = 0; i < result.scenes.length; i++) {
    const win = result.plan.scenes[i];
    const dur = (await probeDurationSec(result.scenes[i].file)) ?? -1;
    check("4.C-3", `graphics scene ${i + 1} encodes on its contract window`,
      win && Math.abs(dur - (win.endSec - win.startSec)) <= 0.06,
      near(dur, win ? win.endSec - win.startSec : -1, 0.06));
  }
  const finalDur = (await probeDurationSec(result.file)) ?? -1;
  check("4.C-3", "the graphics concat total is the contract total",
    Math.abs(finalDur - result.plan.totalSec) <= 0.25,
    near(finalDur, result.plan.totalSec, 0.25));

  // §4.C-2 — sync: the VO slot and the bed actually ride the file.
  check("4.C-2", "the graphics final carries the mixed audio (VO slot + bed)",
    await hasAudioStream(result.file), (await hasAudioStream(result.file)) ? "audio stream present" : "NO audio stream");

  // §4.C-5 — the scene linkages ride the shared reader (the future-engine
  // law, re-proven on the graphics lane's own numbers).
  check("4.C-5", "graphics tracks carry the row linkages through the shared reader",
    result.plan.scenes.map((s) => s.sceneIndex).join(",") === "1,2",
    `sceneIndex [${result.plan.scenes.map((s) => s.sceneIndex).join(", ")}]`);
}

// ===========================================================================
// PART D — the S165 GOLDEN-VIDEO regression harness. The audit's staging:
// "golden-video regression harness extension to the s87 battery (committed
// baselines + {minPsnr, maxFrameFailures, minAudioCorrelation} metadata)".
//
// Each engine renders the SAME tiny deterministic fixture it always
// renders (zero-AI scaffolds / a hand-built 3D doc — no network, no
// randomness), and the delivered bytes are held to the COMMITTED baseline
// within committed tolerances:
//   • minPsnr          — the per-frame PSNR floor vs the baseline video
//   • maxFrameFailures — how many frames may fall below that floor
//   • minAudioCorrelation — the Pearson r between the fresh and baseline
//     audio (null = the fixture carries no audio — the 3D clip is silent)
// A pixel change that matters drops PSNR far below 30 dB; codec/build
// drift lands far above it. A DELIBERATE visual change re-baselines on
// purpose (--only=D --write-golden), which is exactly the review moment
// the harness exists to force.
// ===========================================================================

const GOLDEN_DIR = path.join(fileURLToPath(new URL(".", import.meta.url)), "golden", "s165");

interface GoldenEngineMeta {
  engine: string;
  baseline: string;
  minPsnr: number;
  maxFrameFailures: number;
  minAudioCorrelation: number | null;
  fixture: string;
}

async function countVideoFrames(file: string): Promise<number | null> {
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error", "-select_streams", "v", "-count_frames",
      "-show_entries", "stream=nb_read_frames", "-of", "json", file,
    ]);
    return Number(JSON.parse(stdout).streams?.[0]?.nb_read_frames ?? NaN) || null;
  } catch {
    return null;
  }
}

/** Per-frame PSNR between two videos via the psnr filter's stats_file —
 *  parsed by the ONE reading law in graphics/static-dedup.ts. */
async function psnrRunStats(fresh: string, baseline: string, floorDb: number): Promise<import("../src/lib/ibismuh/graphics/static-dedup").PsnrRunStats | null> {
  const statsPath = path.join(OUT_DIR, "golden-psnr-stats.txt");
  try {
    await execFileP("ffmpeg", [
      "-y", "-v", "error", "-i", fresh, "-i", baseline,
      "-filter_complex", `[0:v][1:v]psnr=stats_file=${statsPath}`,
      "-f", "null", "-",
    ], { maxBuffer: 32 * 1024 * 1024 });
    const { parsePsnrFrameStats } = await import("../src/lib/ibismuh/graphics/static-dedup");
    return parsePsnrFrameStats(fs.readFileSync(statsPath, "utf8"), floorDb);
  } catch {
    return null;
  }
}

/** The Pearson correlation between two files' mono 48 kHz float PCM. */
async function audioCorrelation(a: string, b: string): Promise<number | null> {
  try {
    const pcmA = path.join(OUT_DIR, "golden-a.pcm");
    const pcmB = path.join(OUT_DIR, "golden-b.pcm");
    for (const [file, out] of [[a, pcmA], [b, pcmB]] as const) {
      await execFileP("ffmpeg", ["-y", "-v", "error", "-i", file, "-f", "f32le", "-ac", "1", "-ar", "48000", out], { maxBuffer: 32 * 1024 * 1024 });
    }
    const read = (p: string): Float32Array => {
      const buf = fs.readFileSync(p);
      return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
    };
    const x = read(pcmA);
    const y = read(pcmB);
    const n = Math.min(x.length, y.length);
    if (n < 4800) return null; // <0.1s — nothing to correlate
    const at = (v: Float32Array, i: number): number => v[i] ?? 0;
    let sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { sx += at(x, i); sy += at(y, i); }
    const mx = sx / n, my = sy / n;
    let num = 0, dx2 = 0, dy2 = 0;
    for (let i = 0; i < n; i++) {
      const dx = at(x, i) - mx, dy = at(y, i) - my;
      num += dx * dy; dx2 += dx * dx; dy2 += dy * dy;
    }
    if (dx2 === 0 && dy2 === 0) return 1; // both silent — same silence
    if (dx2 === 0 || dy2 === 0) return 0;
    return num / Math.sqrt(dx2 * dy2);
  } catch {
    return null;
  }
}

// The deterministic fixture renderers — one per engine, all $0 AI spend.
// The metadata's `fixture` field describes each; changing one is a
// re-baseline (deliberate, via --write-golden).

async function renderGoldenGraphics(dir: string): Promise<string> {
  const { renderGraphics } = await import("../src/lib/ibismuh/graphics/render");
  // THE PURE NATIVE SCAFFOLD — deliberately NOT scaffoldGraphicsDocLlm:
  // without a provided `call` that planner dials the REAL gateway when the
  // environment carries keys (temperature 0.3 — different plan every run),
  // and a golden fixture must be bit-deterministic BY CONSTRUCTION, not
  // deterministic-when-the-gateway-is-down. The rule-table base IS the
  // production degradation floor — the same shape Part C renders in CI.
  const { scaffoldGraphicsDoc } = await import("../src/lib/ibismuh/graphics/planner");
  const doc = scaffoldGraphicsDoc({
    scenes: [{ index: 1, title: "The golden frame", narration: "one two three four five" }],
    topic: "s165 golden graphics",
    width: 640,
    height: 360,
    fps: 24,
  });
  const bed = path.join(dir, "bed.flac");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=8", "-ar", "48000", "-ac", "2", bed]);
  const res = await renderGraphics(doc, { outDir: dir, musicPath: bed });
  return res.file;
}

async function renderGoldenWhiteboard(dir: string): Promise<string> {
  const { renderWhiteboard } = await import("../src/lib/ibismuh/whiteboard/render");
  const { scaffoldWhiteboardProject } = await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
  const { loadLibrary } = await import("../src/lib/ibismuh/whiteboard/assets");
  const { validateWhiteboardProject } = await import("../src/lib/ibismuh/whiteboard/storyboard");
  const project = scaffoldWhiteboardProject({
    scenes: [{ index: 1, title: "The golden board", narration: "one two three four five" }],
    topic: "s165 golden whiteboard",
    // 640x360 — the ORIGINAL golden resolution, restored (KB-01R). The
    // interim 320x180 shrink was INVALID: the scaffold's clamp grammar
    // floors both dimensions at 320, so height 180 silently fell back to
    // the house 1080 and the fixture actually rendered 320x1080 — CI run
    // 51800391567 then compared a 320x1080 fresh render against the
    // 640x360 committed baseline and the psnr filter refused the size
    // mismatch. The deliberate re-baseline (the drifted ink-AA baseline is
    // re-rendered — the receipt rides the golden metadata) stays at the
    // original resolution through the text-part storage seam; the floors,
    // tolerances and comparator are untouched.
    width: 640,
    height: 360,
    fps: 24,
  });
  project.scenes[0].durationMs = 3000; // explicit clock — the fixture stays small
  const lib = loadLibrary();
  const { project: valid, errors } = validateWhiteboardProject(project, lib.libraryIndex);
  if (!valid) throw new Error(`the golden whiteboard fixture is invalid: ${errors.join("; ")}`);
  const bed = path.join(dir, "bed.flac");
  await ffmpeg(["-f", "lavfi", "-i", "sine=frequency=220:duration=6", "-ar", "48000", "-ac", "2", bed]);
  const res = await renderWhiteboard(valid, { outDir: dir, musicPath: bed });
  return res.file;
}

async function renderGoldenScene3d(dir: string): Promise<string> {
  const { renderScene3D } = await import("../src/lib/ibismuh/render3d");
  // 640x360 + the S160 look seam (sky, shadows, several lit objects): the
  // first frame must carry real raster detail — the engine's blank-frame
  // guard refuses a sub-4KB first JPEG, and a tiny dark canvas can duck
  // under it while rendering perfectly.
  const doc: import("../src/lib/ibismuh/scene3d").Scene3D = {
    version: 1,
    aspect: "16:9",
    width: 640,
    height: 360,
    fps: 24,
    durationSec: 4,
    background: "#1a2436",
    sky: { top: "#7fb0e8", horizon: "#f0d8b8" },
    shadows: true,
    camera: {
      fov: 55,
      keyframes: [
        { t: 0, position: [0, 2.2, 7], lookAt: [0, 0.3, 0] },
        { t: 0.5, position: [1.6, 2.2, 5.6], lookAt: [0, 0.3, 0], ease: "measured-out" },
        { t: 1, position: [-1.2, 2.8, 4.8], lookAt: [0, 0.3, 0], ease: "measured-in-out" },
      ],
    },
    objects: [
      { id: "ground", kind: "plane", position: [0, -0.5, 0], scale: [12, 1, 12], material: { color: "#c8b890", roughness: 0.9 } },
      { id: "cube", kind: "box", position: [0, 0.3, 0], material: { color: "#e08040", metalness: 0.1, roughness: 0.5 } },
      { id: "pillar", kind: "box", position: [-1.4, 0.5, -0.8], scale: [0.6, 2, 0.6], material: { color: "#40a080", roughness: 0.6 } },
      { id: "ball", kind: "sphere", position: [1.3, 0.4, 0.5], scale: [1.4, 1.4, 1.4], material: { color: "#8050c0", roughness: 0.35 } },
    ],
    lights: [
      { kind: "ambient", color: "#8fa8c0", intensity: 0.5 },
      { kind: "directional", color: "#ffffff", intensity: 1.2, direction: [0.4, 1, 0.6] },
    ],
  };
  const res = await renderScene3D(doc, { outDir: dir });
  return res.file;
}

/** MP8 → s87 Part D — the CHARACTER lane's golden fixture: the S125 smoke
 *  rig (standard slots + mouth variants + pose sheet) through the REAL
 *  native-rig channel (renderRigScene — chromium + poseAt + ffmpeg). One
 *  3000ms scene at 24fps on a 480x270 canvas, the word-proportional
 *  estimate clock (no ASR — the declared deterministic fallback). Silent:
 *  the rig scene clip is video-only (minAudioCorrelation null). The
 *  character golden existed (scripts/golden/character/) but was never wired
 *  into the CI gate — the Phase-Zero audit's finding ("the rig lane has no
 *  golden/visual pin" in the chain that runs on every push). This wires it. */
async function renderGoldenCharacter(dir: string): Promise<string> {
  const { K1_SMOKE_FIXTURE } = await import("./k1-rig-smoke.mts");
  const { renderRigScene } = await import("../src/lib/ibismuh/characters/rig-render");
  const {
    validateRigDoc,
    validateRigParts,
    scaffoldRigDoc,
  } = await import("../src/lib/ibismuh/characters/rig2d");
  const { planRigTimeline } = await import("../src/lib/ibismuh/characters/rig-director");
  const artCheck = validateRigParts(K1_SMOKE_FIXTURE.art);
  if (artCheck.parts === null) {
    throw new Error(`the golden character fixture's parts fail the validator gate: ${JSON.stringify(artCheck)}`);
  }
  const scaffolded = scaffoldRigDoc({ parts: K1_SMOKE_FIXTURE.seeds, art: K1_SMOKE_FIXTURE.art });
  const docCheck = scaffolded.doc
    ? validateRigDoc({ ...scaffolded.doc, poses: K1_SMOKE_FIXTURE.poseSheet }, artCheck.parts)
    : { doc: null, errors: ["scaffold refused"], warnings: [] };
  if (!docCheck.doc) {
    throw new Error(`the golden character fixture's rig doc fails the validator gate: ${docCheck.errors.join("; ")}`);
  }
  const plan = planRigTimeline({
    narration: K1_SMOKE_FIXTURE.narration,
    rig: docCheck.doc,
    durationMs: 3000,
    anchors: null,
  });
  const res = await renderRigScene({
    rig: docCheck.doc,
    art: artCheck.parts,
    timeline: plan.timeline,
    speech: plan.speech,
    slot: { sceneIndex: 1, durationMs: 3000 },
    opts: { outDir: dir, canvas: { width: 480, height: 270 }, fps: 24 },
  });
  return res.file;
}

const GOLDEN_FIXTURES: Record<string, (dir: string) => Promise<string>> = {
  graphics: renderGoldenGraphics,
  whiteboard: renderGoldenWhiteboard,
  scene3d: renderGoldenScene3d,
  character: renderGoldenCharacter,
};

async function partD(): Promise<void> {
  console.log("\nPart D — the S165 golden-video harness (committed baselines + tolerance metadata)");
  const metaPath = path.join(GOLDEN_DIR, "golden-metadata.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8")) as {
    version: number;
    engines: GoldenEngineMeta[];
  };
  if (meta.version !== 1 || !Array.isArray(meta.engines) || meta.engines.length === 0) {
    throw new Error("the golden metadata is not a v1 engines table — the harness cannot run");
  }
  check("GOLDEN", "the committed metadata covers four engines",
    meta.engines.length === 4 && meta.engines.every((e) => e.engine && e.baseline),
    meta.engines.map((e) => e.engine).join(", "));

  for (const engine of meta.engines) {
    const render = GOLDEN_FIXTURES[engine.engine];
    if (!render) throw new Error(`no fixture renderer for engine ${engine.engine} — the metadata names an unknown engine`);
    const dir = path.join(OUT_DIR, `golden-${engine.engine}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });

    const fresh = await render(dir);
    // The baseline storage seam: raw bytes or the ordered gzip+base64 text
    // parts (resolveGoldenFile) — the compared bytes are identical either
    // way; the law is untouched.
    const baselinePath = resolveGoldenFile(GOLDEN_DIR, engine.baseline);
    if (!fs.existsSync(baselinePath)) {
      check("GOLDEN", `${engine.engine}: the committed baseline exists`, false, `${engine.baseline} missing — run --only=D --write-golden to baseline deliberately`);
      continue;
    }

    // Frame counts + the delivered clock first (the two-clock law rides
    // the golden lane too — a clock drift fails before any pixel math).
    const freshFrames = await countVideoFrames(fresh);
    const baseFrames = await countVideoFrames(baselinePath);
    check("GOLDEN", `${engine.engine}: the fresh render delivers the baseline's frame count`,
      freshFrames !== null && freshFrames === baseFrames,
      `fresh ${freshFrames} vs baseline ${baseFrames}`);
    const freshDur = (await probeDurationSec(fresh)) ?? -1;
    const baseDur = (await probeDurationSec(baselinePath)) ?? -1;
    check("GOLDEN", `${engine.engine}: the delivered duration matches the baseline`,
      Math.abs(freshDur - baseDur) <= 0.06,
      near(freshDur, baseDur, 0.06));

    // The per-frame PSNR pass — the committed tolerances.
    const stats = await psnrRunStats(fresh, baselinePath, engine.minPsnr);
    if (stats === null) {
      check("GOLDEN", `${engine.engine}: the PSNR pass ran`, false, "the psnr filter produced no stats — the harness cannot judge");
      continue;
    }
    check("GOLDEN", `${engine.engine}: per-frame PSNR within the committed floor (${engine.minPsnr} dB)`,
      stats.failures <= engine.maxFrameFailures,
      `mean ${Number.isFinite(stats.averagePsnr) ? (stats.averagePsnr ?? 0).toFixed(2) : "inf"} dB, ${stats.failures}/${stats.frames} frames below the floor (allowed ${engine.maxFrameFailures})`);

    // The audio correlation — null floor means the fixture is silent.
    if (engine.minAudioCorrelation === null) {
      check("GOLDEN", `${engine.engine}: audio correlation skipped (the fixture is silent)`, true, "minAudioCorrelation=null in the metadata");
    } else {
      const r = await audioCorrelation(fresh, baselinePath);
      check("GOLDEN", `${engine.engine}: audio correlation within the committed floor (${engine.minAudioCorrelation})`,
        r !== null && r >= engine.minAudioCorrelation,
        r === null ? "unmeasurable" : `r=${r.toFixed(4)}`);
    }
  }

  // The deliberate re-baseline: render fresh, overwrite the committed
  // baselines. Metadata floors stay hand-authored (never machine-stamped).
  if (WRITE_GOLDEN) {
    console.log("\n  --write-golden: re-rendering the baselines (a DELIBERATE re-baseline)");
    for (const engine of meta.engines) {
      const rebaseline = GOLDEN_FIXTURES[engine.engine];
      if (!rebaseline) throw new Error(`no fixture renderer for engine ${engine.engine} — the metadata names an unknown engine`);
      const dir = path.join(OUT_DIR, `golden-${engine.engine}`);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      const fresh = await rebaseline(dir);
      const parts = writeGoldenParts(GOLDEN_DIR, engine.baseline, fresh);
      console.log(`  ✓ ${engine.engine}: baseline rewritten (${path.basename(parts[0])} … ${path.basename(parts[parts.length - 1])} — ${parts.length} part${parts.length === 1 ? "" : "s"}, the text-part form)`);
    }
  }
}

// ===========================================================================
// PART E — the S165 DEDUP THROUGHPUT BENCHMARK (the audit's acceptance:
// "throughput benchmark, dedup on a 30s hold scene"). One graphics scene,
// motion for ~2s then a ~28s legal hold, rendered TWICE through the SAME
// pipeline — staticFrameDedup:false (the per-frame loop) vs default (the
// anchor + PSNR + reuse lane) — and the honest numbers land in the report.
// The faithfulness half matters as much as the speed: the two finals must
// carry the same frame count, the same duration (the two-clock law) and
// PSNR-identical pixels.
// ===========================================================================

async function partE(): Promise<void> {
  console.log("\nPart E — the S165 dedup throughput benchmark (a 30s hold scene)");
  const { renderGraphics } = await import("../src/lib/ibismuh/graphics/render");
  const { scaffoldGraphicsDoc } = await import("../src/lib/ibismuh/graphics/planner");
  const { parsePsnrSummary } = await import("../src/lib/ibismuh/graphics/static-dedup");

  // THE PURE NATIVE SCAFFOLD — deliberately NOT scaffoldGraphicsDocLlm: the
  // benchmark renders the SAME doc TWICE and compares the arms; without a
  // provided `call` that planner dials the REAL gateway when the environment
  // carries keys (temperature 0.3 — the two arms could get two different
  // docs and the comparison would be a lie). The rule-table base is
  // deterministic by construction, $0 AI spend, same shape Part D baselines.
  const makeDoc = (): import("../src/lib/ibismuh/graphics/types").GraphicsDoc => {
    const doc = scaffoldGraphicsDoc({
      scenes: [{ index: 1, title: "The long hold", narration: "one two three four five" }],
      topic: "s165 dedup benchmark",
      width: 640,
      height: 360,
      fps: 24,
    });
    doc.scenes[0].durationMs = 30_000; // ~2s of motion, ~28s of legal hold
    return doc;
  };

  const runArm = async (dedup: boolean): Promise<{
    wallMs: number; file: string; result: Awaited<ReturnType<typeof renderGraphics>>;
  }> => {
    const dir = path.join(OUT_DIR, dedup ? "dedup-on" : "dedup-off");
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const doc = makeDoc();
    const t0 = Date.now();
    const result = await renderGraphics(doc, { outDir: dir, staticFrameDedup: dedup });
    return { wallMs: Date.now() - t0, file: result.file, result };
  };

  const off = await runArm(false);
  const on = await runArm(true);

  const onScene = on.result.scenes[0];
  const offFrames = (await countVideoFrames(off.file)) ?? -1;
  const onFrames = (await countVideoFrames(on.file)) ?? -1;
  const offDur = (await probeDurationSec(off.file)) ?? -1;
  const onDur = (await probeDurationSec(on.file)) ?? -1;
  const reused = onScene?.dedup?.reusedFrames ?? 0;
  const shotsOn = onScene?.dedup?.screenshotsTaken ?? onFrames;
  const shotsOff = offFrames;

  // The two-clock law: dedup must not move the delivered clock.
  check("DEDUP", "the delivered clock NEVER changes (frames + duration identical, dedup on vs off)",
    onFrames === offFrames && Math.abs(onDur - offDur) <= 0.06,
    `${onFrames} frames ≡ ${offFrames} frames, ${onDur.toFixed(2)}s ≡ ${offDur.toFixed(2)}s`);
  // The faithfulness half: the deduped pixels ARE the per-frame pixels.
  // The psnr summary rides stderr at info level; a nonzero exit still
  // carries the summary in the rejection's stderr.
  let psnrDb: number | null = null;
  try {
    const { stderr } = await execFileP("ffmpeg", [
      "-hide_banner", "-i", on.file, "-i", off.file,
      "-filter_complex", "[0:v][1:v]psnr", "-f", "null", "-",
    ], { maxBuffer: 32 * 1024 * 1024 });
    psnrDb = parsePsnrSummary(stderr);
  } catch (e) {
    const err = e as { stderr?: string };
    psnrDb = parsePsnrSummary(err.stderr ?? "");
  }
  check("DEDUP", "the dedup lane is pixel-faithful (PSNR dedup-on vs dedup-off)",
    psnrDb !== null && psnrDb >= 60,
    psnrDb === null ? "unmeasurable" : `${Number.isFinite(psnrDb) ? psnrDb.toFixed(2) + " dB" : "inf"} (floor 60)`);
  // The throughput half — recorded honestly, whatever the numbers say.
  check("DEDUP", "the hold stretch rode the anchor (reuse happened)",
    reused > 0 && shotsOn < shotsOff,
    `${reused} of ${offFrames} frames reused; screenshots ${shotsOn} vs ${shotsOff}`);
  const speedup = off.wallMs / Math.max(1, on.wallMs);
  check("DEDUP", "the wall-clock throughput win is recorded (honest numbers, never fabricated)",
    on.wallMs < off.wallMs,
    `dedup off ${off.wallMs}ms vs on ${on.wallMs}ms (${speedup.toFixed(2)}×)`);

  console.log(`\n  benchmark receipt: 30s hold scene @640×360/24 — dedup OFF: ${off.wallMs}ms wall, ${shotsOff} chromium screenshots; ` +
    `dedup ON: ${on.wallMs}ms wall, ${shotsOn} screenshots, ${reused} frames reused (${speedup.toFixed(2)}×); ` +
    `delivered clock identical (${onFrames} frames, ${onDur.toFixed(2)}s); PSNR off-vs-on ${psnrDb === null ? "unmeasurable" : Number.isFinite(psnrDb) ? psnrDb.toFixed(1) + " dB" : "inf"}`);
}

// ===========================================================================
async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const t0 = Date.now();
  if (runPart("A")) await partA();
  if (runPart("B")) await partB();
  if (runPart("C")) await partC();
  if (runPart("D")) await partD();
  if (runPart("E")) await partE();

  const report = {
    battery: "S87 slice 5 — the §4.C acceptance battery",
    ranAt: new Date().toISOString(),
    durationSec: Math.round((Date.now() - t0) / 100) / 10,
    outDir: OUT_DIR,
    passed: checks.length - failed,
    failed,
    checks,
  };
  fs.writeFileSync(path.join(OUT_DIR, "battery-report.json"), JSON.stringify(report, null, 2));
  console.log(`\n${failed === 0 ? "ALL GREEN" : "FAIL"} — ${checks.length - failed}/${checks.length} checks in ${report.durationSec}s`);
  console.log(`artifacts + report: ${OUT_DIR} (human review — the battery never claims visual quality)`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("the battery crashed:", err instanceof Error ? err.stack : String(err));
  process.exit(1);
});
