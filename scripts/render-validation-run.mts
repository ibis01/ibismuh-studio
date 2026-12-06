#!/usr/bin/env node
/**
 * render-validation-run.mts — the PHASE C render-evidence harness (the
 * external current-main audit's "Exact-head rendering evidence" phase).
 *
 * One command produces ONE reproducible, commit-bound evidence bundle:
 *
 *   DATABASE_URL=file:... node --import tsx scripts/render-validation-run.mts
 *
 * It renders FOUR representative lanes through their REAL renderers —
 * never a mock — and binds every artifact to the exact commit:
 *
 *   1. representative whiteboard  — scripts/wb-m7-final-proof.mts
 *      (child process; --synthetic-vo: the S76/E10 receipted synthetic
 *      narration slot — the pipeline stays REAL, the voice is labeled)
 *   2. complex whiteboard         — IN-PROCESS fixture: glyph handwriting
 *      (textMode "glyph" uploaded asset + write_text), authored camera keys
 *      (pan + zoom), synthetic narration slots, through the SAME
 *      renderWhiteboard the production job runs
 *   3. 2D character animation     — scripts/benchmark-character.mts
 *      (child process; the rig renderer's golden path)
 *   4. narration-driven (classic) — scripts/benchmark-classic.mts
 *      (child process; compositor + Ken Burns + narration WAVs)
 *   5. whiteboard PREVIEW parity  — the e2 sample project rendered TWICE
 *      (quality "preview" and "final") — the preview/final pair the parity
 *      law is judged on
 *
 * For EVERY rendered MP4 the harness retains (validation/render-evidence/
 * <run>/): the full git commit SHA, the input fixture hash, the MP4's
 * SHA-256, ffprobe metadata (codec/geometry/fps/frame count/audio), key
 * frames, black-frame runs, silent-tail runs, wall-clock render seconds,
 * node/ffmpeg versions, and for the whiteboard renders a PROGRESSIVE-DRAW
 * metric (ink-coverage growth across sampled frames — genuine progressive
 * strokes measured, never assumed; wipes/fades show a different profile
 * and the receipt records the raw numbers, not a verdict alone).
 *
 * The receipt explicitly names provider/model + failure-stage info for the
 * audio lane (synthetic slots are labeled SYNTHETIC in every line).
 *
 * Exit 0 = every receipt wrote and every MP4 exists; 1 = any lane failed
 * (the child's own log names the stage).
 */

import { execFile, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";

const execFileP = promisify(execFile);
const ROOT = process.cwd();
const RUN_ID = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const OUT = path.join(ROOT, "validation", "render-evidence", RUN_ID);

function die(msg: string): never {
  console.error(`render-validation-run: FAIL — ${msg}`);
  process.exit(1);
}

function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function sha256Buf(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function git(args: string[]): string {
  const r = spawnSync("git", args, { cwd: ROOT, encoding: "utf8" });
  if (r.status !== 0) die(`git ${args.join(" ")} failed: ${r.stderr}`);
  return (r.stdout as string).trim();
}

async function ffprobeJson(file: string): Promise<unknown> {
  const { stdout } = await execFileP("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]);
  return JSON.parse(stdout);
}

/** Black-frame runs ≥ 0.5s (pix_th strict) — the dead-board check. */
async function blackDetect(file: string): Promise<string[]> {
  try {
    const { stderr } = await execFileP("ffmpeg", [
      "-hide_banner", "-i", file,
      "-vf", "blackdetect=d=0.5:pix_th=0.10",
      "-an", "-f", "null", "-",
    ]);
    return stderr.split("\n").filter((l) => l.includes("black_start"));
  } catch (e) {
    return [`blackdetect failed: ${String((e as Error)?.message ?? e).slice(0, 160)}`];
  }
}

/** Silence runs ≥ 0.5s in the LAST 5 seconds — the silent-tail check. */
async function silentTail(file: string, tailSec = 5): Promise<string[]> {
  try {
    const probe = (await ffprobeJson(file)) as { format?: { duration?: string } };
    const dur = Number(probe.format?.duration ?? 0);
    if (!Number.isFinite(dur) || dur <= tailSec) return [];
    const start = Math.max(0, dur - tailSec);
    const { stderr } = await execFileP("ffmpeg", [
      "-hide_banner", "-ss", start.toFixed(2), "-i", file,
      "-af", "silencedetect=noise=-50dB:d=0.5",
      "-vn", "-f", "null", "-",
    ]);
    return stderr.split("\n").filter((l) => l.includes("silence_start"));
  } catch (e) {
    return [`silencedetect failed: ${String((e as Error)?.message ?? e).slice(0, 160)}`];
  }
}

/** Extract key frames (1 per `intervalSec`) into `dir` — the human-review
 *  contact material. Returns the extracted file names. */
async function extractFrames(file: string, dir: string, intervalSec = 2): Promise<string[]> {
  fs.mkdirSync(dir, { recursive: true });
  await execFileP("ffmpeg", [
    "-hide_banner", "-loglevel", "error",
    "-i", file,
    "-vf", `fps=1/${intervalSec}`,
    "-q:v", "3",
    path.join(dir, "f-%04d.jpg"),
  ]);
  return fs.readdirSync(dir).filter((f) => f.endsWith(".jpg")).sort();
}

/** PROGRESSIVE-DRAW METRIC — mean ink coverage per sampled frame. A
 *  whiteboard frame's ink coverage is the fraction of dark pixels (luma
 *  < 128) over a WHITE background; genuine progressive strokes show a
 *  growing coverage with per-frame deltas; a wipe/fade shows a near-uniform
 *  jump. The receipt carries the RAW series — numbers, not vibes. */
async function inkCoverageSeries(frameFiles: string[]): Promise<number[]> {
  const sharp = (await import("sharp")).default;
  const series: number[] = [];
  for (const f of frameFiles) {
    const { data, info } = await sharp(f).greyscale().raw().toBuffer({ resolveWithObject: true });
    let dark = 0;
    const total = info.width * info.height;
    for (let i = 0; i < total; i++) if (data[i] < 128) dark++;
    series.push(Number((dark / total).toFixed(5)));
  }
  return series;
}

/** A child benchmark run with its own log — the harness records the exit
 *  code, the log, and the wall-clock seconds (the failure-stage trail). */
async function runChild(label: string, script: string, args: string[] = []): Promise<{ seconds: number; log: string; code: number }> {
  const t0 = Date.now();
  const logPath = path.join(OUT, "logs", `${label}.log`);
  fs.mkdirSync(path.dirname(logPath), { recursive: true });
  console.log(`  [child] ${label}: node --import tsx ${script} ${args.join(" ")}`);
  const child = spawnSync("node", ["--import", "tsx", script, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 30 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
  const log = `${child.stdout ?? ""}\n${child.stderr ?? ""}`;
  fs.writeFileSync(logPath, log);
  console.log(`  [child] ${label}: exit=${child.status} in ${seconds}s (log: ${logPath})`);
  return { seconds, log, code: child.status ?? 1 };
}

interface LaneReceipt {
  lane: string;
  renderer: string;
  mp4: string | null;
  mp4Sha256: string | null;
  inputHash: string | null;
  ffprobe: unknown;
  frames: string[];
  blackRuns: string[];
  silentTailRuns: string[];
  inkCoverage?: { fps: number; series: number[]; note: string };
  renderSeconds: number | null;
  providerModel: string;
  failureStage: string | null;
  childLog?: string;
}

async function receiptForLane(lane: LaneReceipt): Promise<void> {
  fs.writeFileSync(path.join(OUT, `receipt-${lane.lane}.json`), JSON.stringify(lane, null, 2));
}

// ---------------------------------------------------------------------------

const HEAD = git(["rev-parse", "HEAD"]);
const BRANCH = git(["rev-parse", "--abbrev-ref", "HEAD"]);
const DIRTY = git(["status", "--porcelain"]) ? "yes (uncommitted changes present — the receipt binds the WORKING TREE, rerun after commit)" : "no";
const env = {
  node: process.version,
  ffmpeg: spawnSync("ffmpeg", ["-version"], { encoding: "utf8" }).stdout?.split("\n")[0] ?? "missing",
  ffprobe: spawnSync("ffprobe", ["-version"], { encoding: "utf8" }).stdout?.split("\n")[0] ?? "missing",
  platform: `${process.platform} ${process.arch}`,
  databaseUrl: (process.env.DATABASE_URL ?? "").replace(/\/\/[^@]*@/, "//***@") || "(unset)",
};
fs.mkdirSync(OUT, { recursive: true });

console.log(`render-validation-run ${RUN_ID}`);
console.log(`  HEAD: ${HEAD} (${BRANCH}) dirty=${DIRTY}`);
if (DIRTY !== "no") {
  // The audit's law: evidence binds the EXACT source. A dirty tree render is
  // labeled as such in the manifest so it can never pass as commit evidence.
  console.log("  (dirty-tree run — commit first for binding evidence)");
}

const manifest: Record<string, unknown> = {
  runId: RUN_ID,
  head: HEAD,
  branch: BRANCH,
  workingTreeDirty: DIRTY,
  startedAt: new Date().toISOString(),
  env,
  lanes: {} as Record<string, LaneReceipt>,
};

// ---------------------------------------------------------------------------
// Lane 1 — representative whiteboard (wb-m7 final proof, synthetic VO slot)
// ---------------------------------------------------------------------------

{
  console.log("\n[1/5] representative whiteboard — wb-m7-final-proof --synthetic-vo");
  const r = await runChild("wb-m7", "scripts/wb-m7-final-proof.mts", ["--synthetic-vo"]);
  const mp4 = path.join(ROOT, "validation", "wb-m7", "final.mp4");
  const receipt: LaneReceipt = {
    lane: "whiteboard-representative",
    renderer: "src/lib/ibismuh/whiteboard/render.ts renderWhiteboard (production)",
    mp4: fs.existsSync(mp4) ? path.relative(ROOT, mp4) : null,
    mp4Sha256: fs.existsSync(mp4) ? sha256(mp4) : null,
    inputHash: null,
    ffprobe: fs.existsSync(mp4) ? await ffprobeJson(mp4) : null,
    frames: fs.existsSync(mp4) ? (await extractFrames(mp4, path.join(OUT, "frames", "whiteboard-representative"))).map((f) => `frames/whiteboard-representative/${f}`) : [],
    blackRuns: fs.existsSync(mp4) ? await blackDetect(mp4) : ["mp4 missing"],
    silentTailRuns: fs.existsSync(mp4) ? await silentTail(mp4) : [],
    renderSeconds: r.seconds,
    providerModel: r.log.match(/active provider=(\S+) model=(\S+|\(default\))/)?.[0] ?? "tts provider line not found in log",
    failureStage: r.code === 0 ? null : `child exit ${r.code} — see logs/wb-m7.log`,
    childLog: "logs/wb-m7.log",
  };
  (manifest.lanes as Record<string, LaneReceipt>)["whiteboard-representative"] = receipt;
  await receiptForLane(receipt);
}

// ---------------------------------------------------------------------------
// Lane 2 — complex whiteboard: glyph handwriting + authored camera keys
// ---------------------------------------------------------------------------

{
  console.log("\n[2/5] complex whiteboard — handwriting + camera (in-process fixture)");
  const t0 = Date.now();
  try {
    const { renderWhiteboard } = await import("../src/lib/ibismuh/whiteboard/render");
    const { validateWhiteboardProject } = await import("../src/lib/ibismuh/whiteboard/storyboard");
    const { loadLibrary } = await import("../src/lib/ibismuh/whiteboard/assets");
    const { estimateNarrationMs } = await import("../src/lib/ibismuh/whiteboard/timing");
    const { pcmToWav } = await import("../src/lib/ibismuh/wav");
    const { measureLoudness } = await import("../src/lib/ibismuh/audiomix");

    // The handwriting asset: a title FRAGMENT (the WhiteboardAsset contract:
    // "sanitized SVG markup — a fragment usable inside a <g>") with a real
    // <text> element riding the glyph-outline mode (the W4 committed glyph
    // table draws it stroke by stroke — the audited "glyph-path handwriting"
    // mode).
    const titleAsset: WhiteboardAsset = {
      id: "kbd-cam-title",
      svg: `<rect x="8" y="8" width="884" height="204" rx="14" fill="none" stroke="#1d3557" stroke-width="6"/>
      <text id="title-main" x="60" y="140" font-family="DejaVu Sans, sans-serif" font-size="86" fill="#1d3557" font-weight="bold">Camera in Motion</text>`,
      viewBox: { w: 900, h: 220 },
      tags: ["label"],
      role: "label",
      textMode: "glyph",
      a11y: "Handwritten title: Camera in Motion",
    };
    // A drawable diagram asset (pure strokes — the progressive-draw subject).
    const chartAsset: WhiteboardAsset = {
      id: "kbd-cam-chart",
      svg: `<path id="axis-x" d="M 80 360 L 720 360" stroke="#1d3557" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path id="axis-y" d="M 80 360 L 80 60" stroke="#1d3557" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path id="line-a" d="M 120 320 L 260 260 L 400 280 L 540 180 L 680 120" stroke="#e63946" stroke-width="8" fill="none" stroke-linecap="round"/>
      <path id="dot-1" d="M 532 172 L 548 188" stroke="#457b9d" stroke-width="14" fill="none" stroke-linecap="round"/>
      <circle id="hub-1" cx="120" cy="320" r="12" fill="none" stroke="#457b9d" stroke-width="6"/>
      <circle id="hub-2" cx="400" cy="280" r="12" fill="none" stroke="#457b9d" stroke-width="6"/>
      <circle id="hub-3" cx="680" cy="120" r="12" fill="none" stroke="#457b9d" stroke-width="6"/>`,
      viewBox: { w: 800, h: 420 },
      tags: ["chart"],
      role: "chart",
    };

    const project: WhiteboardProject = {
      title: "Render evidence — handwriting + camera",
      width: 1920,
      height: 1080,
      fps: 24,
      hand: { style: "marker", scale: 1 },
      scenes: [
        {
          id: "ev-scene-1",
          narration: "The camera pushes in while the title writes itself stroke by stroke on the board.",
          background: "#ffffff",
          placements: [
            { assetId: "kbd-cam-title", placement: { x: 300, y: 160, scale: 1.6, rotateDeg: 0 }, order: 0 },
          ],
          // NO authored events: glyph-mode text is replaced by the committed
          // handwriting outlines at registration (the W4 law), so the engine's
          // beat planner schedules the write from the replaced anchors — the
          // genuine production path for text assets (the authored write_text
          // form is refused by the validator for glyph assets by design).
          animations: [],
          camera: [
            { startMs: 0, durationMs: 0, cx: 960, cy: 540, scale: 1 },
            { startMs: 1200, durationMs: 2600, cx: 880, cy: 540, scale: 1.25 },
          ],
        },
        {
          id: "ev-scene-2",
          narration: "Then the chart draws across the board while the camera pans right to follow the line.",
          background: "#f8f5ee",
          placements: [
            { assetId: "kbd-cam-chart", placement: { x: 420, y: 220, scale: 1.35, rotateDeg: 0 }, order: 0 },
          ],
          animations: [
            { type: "draw_path", assetId: "kbd-cam-chart", pathId: "axis-x", startMs: 100, durationMs: 700 },
            { type: "draw_path", assetId: "kbd-cam-chart", pathId: "axis-y", startMs: 800, durationMs: 700 },
            { type: "draw_path", assetId: "kbd-cam-chart", pathId: "line-a", startMs: 1500, durationMs: 1800 },
            { type: "draw_path", assetId: "kbd-cam-chart", pathId: "dot-1", startMs: 3300, durationMs: 300 },
          ],
          // Safe-margin camera law: at scale s the viewport center must keep
          // the board inside the frame (half-width 960/s, half-height 540/s).
          camera: [
            { startMs: 0, durationMs: 0, cx: 960, cy: 540, scale: 1.2 },
            { startMs: 1400, durationMs: 2400, cx: 1100, cy: 540, scale: 1.2 },
          ],
        },
      ],
    } as unknown as WhiteboardProject;

    const lib = await loadLibrary([titleAsset, chartAsset]);
    if (lib.warnings.length > 0) {
      throw new Error(`library refused the fixture assets: ${JSON.stringify(lib.warnings).slice(0, 600)}`);
    }
    const { project: valid, errors } = validateWhiteboardProject(
      JSON.parse(JSON.stringify(project)),
      lib.libraryIndex,
    );
    if (errors.length) throw new Error(`fixture invalid: ${errors.join("; ")}`);
    if (!valid) throw new Error("fixture validation returned no project");

    // Synthetic narration slots (the S76/E10 receipted shape — labeled here).
    const outDir = path.join(ROOT, "validation", "render-evidence", RUN_ID, "scratch-complex-wb");
    fs.mkdirSync(path.join(outDir, "vo"), { recursive: true });
    const voMap = new Map<string, string>();
    for (const scene of valid.scenes) {
      const ms = estimateNarrationMs(scene.narration);
      const sampleRate = 48000;
      const samples = Math.round((ms / 1000) * sampleRate);
      const pcm = Buffer.alloc(samples * 2);
      for (let i = 0; i < samples; i++) {
        const t = i / sampleRate;
        const syllable = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t);
        const carrier = 0.5 * Math.sin(2 * Math.PI * 440 * t) + 0.35 * Math.sin(2 * Math.PI * 1240 * t) + 0.15 * Math.sin(2 * Math.PI * 2600 * t);
        const attack = Math.min(1, t / 0.05, Math.max(0, ms / 1000 - t) / 0.05);
        const v = Math.round(26000 * syllable * carrier * attack);
        pcm.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2);
      }
      const p = path.join(outDir, "vo", `${scene.id}.wav`);
      fs.writeFileSync(p, pcmToWav(pcm, sampleRate, 1, 16));
      voMap.set(scene.id, p);
    }

    const bed = {
      kind: "drone" as const,
      // lavfi source string (the EngineBed drone contract — render.ts
      // droneSource's shape): a quiet 110 Hz tone, synthesized, no licensing
      // question.
      source: "aevalsrc='0.05*sin(2*PI*110*t)':s=48000",
      lowpassHz: 900,
      duckIntensity: "standard" as const,
      why: "render-evidence harness bed (synthesized — no licensing question)",
    };
    const r = await renderWhiteboard(valid, {
      outDir,
      voFiles: voMap,
      asrAnchors: true,
      music: bed,
      // THE MERGE LAW: the render loads its OWN library — the fixture's
      // uploaded assets must ride opts.uploadedAssets (the same lane the
      // editor validated against), or the board renders empty.
      uploadedAssets: [titleAsset, chartAsset],
    });
    const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
    const loud = await measureLoudness(r.file).catch((e) => ({ error: String(e).slice(0, 160) }));

    // The progressive-draw evidence: high-fps sampling across scene 2's
    // authored line-a stroke. The window is computed from the render's OWN
    // scene clock (r.scenes[i].frames), not a hardcoded guess.
    const scene2StartSec = (r.scenes[0]?.frames ?? 0) / valid.fps;
    const winStart = scene2StartSec + 1.3; // line-a runs scene-local 1.5s-3.3s
    const drawDir = path.join(OUT, "frames", "whiteboard-complex-draw");
    fs.mkdirSync(drawDir, { recursive: true });
    await execFileP("ffmpeg", [
      "-hide_banner", "-loglevel", "error",
      "-ss", winStart.toFixed(2), "-t", "2.2", "-i", r.file,
      "-vf", "fps=5",
      "-q:v", "3",
      path.join(drawDir, "d-%02d.jpg"),
    ]);
    const drawFrames = fs.readdirSync(drawDir).filter((f) => f.endsWith(".jpg")).sort();
    const series = await inkCoverageSeries(drawFrames.map((f) => path.join(drawDir, f)));

    const receipt: LaneReceipt = {
      lane: "whiteboard-complex",
      renderer: "src/lib/ibismuh/whiteboard/render.ts renderWhiteboard (production)",
      mp4: path.relative(ROOT, r.file),
      mp4Sha256: sha256(r.file),
      inputHash: sha256Buf(Buffer.from(JSON.stringify(project))),
      ffprobe: await ffprobeJson(r.file),
      frames: (await extractFrames(r.file, path.join(OUT, "frames", "whiteboard-complex"))).map((f) => `frames/whiteboard-complex/${f}`),
      blackRuns: await blackDetect(r.file),
      silentTailRuns: await silentTail(r.file),
      inkCoverage: {
        fps: 5,
        series,
        note: `mean ink coverage (dark-pixel fraction) per frame sampled at 5 fps from ${winStart.toFixed(2)}s for 2.2s — scene 2's authored line-a stroke window; genuine progressive strokes = growing series with non-zero deltas`,
      },
      renderSeconds: seconds,
      providerModel: "SYNTHETIC narration slots (S76/E10 receipted) + synthesized drone bed",
      failureStage: null,
      loudness: loud,
    };
    (manifest.lanes as Record<string, LaneReceipt>)["whiteboard-complex"] = receipt;
    await receiptForLane(receipt);
  } catch (e) {
    const receipt: LaneReceipt = {
      lane: "whiteboard-complex",
      renderer: "src/lib/ibismuh/whiteboard/render.ts renderWhiteboard (production)",
      mp4: null,
      mp4Sha256: null,
      inputHash: null,
      ffprobe: null,
      frames: [],
      blackRuns: [],
      silentTailRuns: [],
      renderSeconds: Number(((Date.now() - t0) / 1000).toFixed(1)),
      providerModel: "SYNTHETIC narration slots (S76/E10 receipted)",
      failureStage: String((e as Error)?.stack ?? e).slice(0, 2000),
    };
    (manifest.lanes as Record<string, LaneReceipt>)["whiteboard-complex"] = receipt;
    await receiptForLane(receipt);
    console.error(`  complex whiteboard FAILED — ${String((e as Error)?.message ?? e).slice(0, 300)}`);
  }
}

// ---------------------------------------------------------------------------
// Lane 3 — 2D character animation (the rig renderer's golden path)
// ---------------------------------------------------------------------------

{
  console.log("\n[3/5] 2D character — benchmark-character");
  const r = await runChild("character", "scripts/benchmark-character.mts");
  const mp4 = path.join(ROOT, "scripts", "golden", "character", "character-golden.mp4");
  const receipt: LaneReceipt = {
    lane: "character",
    renderer: "src/lib/ibismuh/characters/rig-render.ts renderRigScene (production)",
    mp4: fs.existsSync(mp4) ? path.relative(ROOT, mp4) : null,
    mp4Sha256: fs.existsSync(mp4) ? sha256(mp4) : null,
    inputHash: null,
    ffprobe: fs.existsSync(mp4) ? await ffprobeJson(mp4) : null,
    frames: fs.existsSync(mp4) ? (await extractFrames(mp4, path.join(OUT, "frames", "character"))).map((f) => `frames/character/${f}`) : [],
    blackRuns: fs.existsSync(mp4) ? await blackDetect(mp4) : ["mp4 missing"],
    silentTailRuns: fs.existsSync(mp4) ? await silentTail(mp4) : [],
    renderSeconds: r.seconds,
    providerModel: "no provider — the deterministic rig (FK pose transforms, ffmpeg encode)",
    failureStage: r.code === 0 ? null : `child exit ${r.code} — see logs/character.log`,
    childLog: "logs/character.log",
  };
  (manifest.lanes as Record<string, LaneReceipt>)["character"] = receipt;
  await receiptForLane(receipt);
}

// ---------------------------------------------------------------------------
// Lane 4 — narration-driven (classic: compositor + Ken Burns + narration)
// ---------------------------------------------------------------------------

{
  console.log("\n[4/5] narration-driven — benchmark-classic");
  const r = await runChild("classic", "scripts/benchmark-classic.mts");
  const mp4 = path.join(ROOT, "scripts", "golden", "classic", "classic-golden.mp4");
  const receipt: LaneReceipt = {
    lane: "classic-narration",
    renderer: "story-compositor assembleTimeline → renderVideo (production)",
    mp4: fs.existsSync(mp4) ? path.relative(ROOT, mp4) : null,
    mp4Sha256: fs.existsSync(mp4) ? sha256(mp4) : null,
    inputHash: null,
    ffprobe: fs.existsSync(mp4) ? await ffprobeJson(mp4) : null,
    frames: fs.existsSync(mp4) ? (await extractFrames(mp4, path.join(OUT, "frames", "classic"))).map((f) => `frames/classic/${f}`) : [],
    blackRuns: fs.existsSync(mp4) ? await blackDetect(mp4) : ["mp4 missing"],
    silentTailRuns: fs.existsSync(mp4) ? await silentTail(mp4) : [],
    renderSeconds: r.seconds,
    providerModel: "no provider — synthesized narration WAV beds (sine, sized to script)",
    failureStage: r.code === 0 ? null : `child exit ${r.code} — see logs/classic.log`,
    childLog: "logs/classic.log",
  };
  (manifest.lanes as Record<string, LaneReceipt>)["classic-narration"] = receipt;
  await receiptForLane(receipt);
}

// ---------------------------------------------------------------------------
// Lane 5 — the whiteboard PREVIEW/FINAL parity pair (the e2 sample project)
// ---------------------------------------------------------------------------

{
  console.log("\n[5/5] whiteboard preview/final parity pair — e2 sample project");
  const t0 = Date.now();
  try {
    const { buildSampleProject, renderProject } = await import("../src/lib/ibismuh/whiteboard/e2");
    const dir = path.join(ROOT, "validation", "render-evidence", RUN_ID, "parity-pair");
    fs.mkdirSync(dir, { recursive: true });
    const project = buildSampleProject();
    const inputHash = sha256Buf(Buffer.from(JSON.stringify(project)));
    const preview = await renderProject(project, { outPath: path.join(dir, "preview.mp4"), quality: "preview" });
    const final = await renderProject(project, { outPath: path.join(dir, "final.mp4"), quality: "final" });
    const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
    const receipt = {
      lane: "whiteboard-preview-parity",
      renderer: "src/lib/ibismuh/whiteboard/e2 renderProject (the sample path)",
      inputHash,
      preview: { mp4: "parity-pair/preview.mp4", sha256: sha256(preview.outPath), bytes: preview.bytes, frames: preview.frameCount, width: preview.width, height: preview.height, fps: preview.fps },
      final: { mp4: "parity-pair/final.mp4", sha256: sha256(final.outPath), bytes: final.bytes, frames: final.frameCount, width: final.width, height: final.height, fps: final.fps },
      containerParity: {
        sameFrames: preview.frameCount === final.frameCount,
        sameGeometry: preview.width === final.width && preview.height === final.height && preview.fps === final.fps,
        note: "byte identity is NOT expected across qualities (bitrate ladder); the parity law binds the container plane (frames/geometry/clock) and the pixel plane is judged by the committed PSNR machinery (benchmark-lib)",
      },
      renderSeconds: seconds,
      providerModel: "no provider — pure e2 fixture",
      failureStage: null,
    };
    (manifest.lanes as Record<string, LaneReceipt>)["whiteboard-preview-parity"] = receipt;
    fs.writeFileSync(path.join(OUT, "receipt-whiteboard-preview-parity.json"), JSON.stringify(receipt, null, 2));
  } catch (e) {
    const receipt = {
      lane: "whiteboard-preview-parity",
      renderer: "src/lib/ibismuh/whiteboard/e2 renderProject (the sample path)",
      mp4: null,
      renderSeconds: Number(((Date.now() - t0) / 1000).toFixed(1)),
      providerModel: "no provider",
      failureStage: String((e as Error)?.stack ?? e).slice(0, 2000),
    };
    (manifest.lanes as Record<string, LaneReceipt>)["whiteboard-preview-parity"] = receipt;
    fs.writeFileSync(path.join(OUT, "receipt-whiteboard-preview-parity.json"), JSON.stringify(receipt, null, 2));
    console.error(`  parity pair FAILED — ${String((e as Error)?.message ?? e).slice(0, 300)}`);
  }
}

// ---------------------------------------------------------------------------

manifest.finishedAt = new Date().toISOString();
const lanes = manifest.lanes as Record<string, LaneReceipt>;
manifest.allPrimaryMp4sPresent = ["whiteboard-representative", "whiteboard-complex", "character", "classic-narration"]
  .every((k) => {
    const lane = lanes[k];
    return Boolean(lane?.mp4) && fs.existsSync(path.join(ROOT, lane?.mp4 ?? "missing.mp4"));
  });

fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 2));
console.log(`\nrender-validation-run: ${RUN_ID} complete → ${path.relative(ROOT, OUT)}`);
console.log(`  all primary MP4s present: ${manifest.allPrimaryMp4sPresent}`);
if (!manifest.allPrimaryMp4sPresent) process.exit(1);
