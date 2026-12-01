#!/usr/bin/env node
/**
 * W1 — the whiteboard perceptual baseline harness (the s67-e9a-proof
 * pattern: scaffold-free, real-render evidence).
 *
 * docs/design/whiteboard-videoscribe-reconciliation.md §9 W1: render the
 * FIVE fixed scene types (benchmark-scenarios.ts — pure, frozen) at all
 * three house aspects through the real engine (validate → chromium →
 * ffmpeg), and drop receipts the later W-stages diff against:
 *   - per-scene engine receipts (frames, durations)
 *   - RAW-RGB frame hashes at frozen sample points (the determinism anchor:
 *     the 16:9 video is rendered TWICE and the hashes MUST match)
 *   - ink coverage + dark-pixel ratio per sample (the blankness lens)
 *   - seam integrity per scene boundary (outgoing ink present, incoming
 *     clean board — the W6 gap recorded honestly, not failed)
 *   - the house QC battery on every final (zero-fail gate)
 *   - the blind kit (codenamed copies + local-only key) for the human
 *     rubric in docs/audits/w1-blind-rubric.md
 * The committed baseline lands in docs/baselines/ — binaries stay in
 * validation/w1/ (gitignored).
 *
 *   node --import tsx scripts/w1-whiteboard-benchmark.mts
 *   node --import tsx scripts/w1-whiteboard-benchmark.mts --aspects 16:9
 *   node --import tsx scripts/w1-whiteboard-benchmark.mts --no-repeat --no-blind
 */
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import {
  W1_ASPECTS,
  W1_ASPECT_IDS,
  W1_FPS,
  W1_RUBRIC_DIMENSIONS,
  W1_SCENE_IDS,
  W1_SCENE_KINDS,
  W1_TRACED_FIXTURE,
  W1_SUBJECT_SLOTS,
  SUBJECT_IDS,
  buildBenchmarkProject,
  buildSubjectBenchmarkProject,
  buildTracedBenchmarkProject,
  subjectSamplePlan,
  subjectSeamPlan,
  subjectSpans,
  subjectTotalDurationMs,
  w1SamplePlan,
  w1SceneSpans,
  w1SeamPlan,
  w1TotalDurationMs,
  type W1AspectId,
  type W1SceneId,
} from "../src/lib/ibismuh/whiteboard/benchmark-scenarios";
import { traceRasterToStrokes } from "../src/lib/ibismuh/whiteboard/trace";

type SubjectIdUnion = (typeof SUBJECT_IDS)[number] | "science";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { renderWhiteboard, probeDurationSec, WHITEBOARD_SCENE_CUT_THRESHOLD } from "../src/lib/ibismuh/whiteboard/render";
import { runQcReport } from "../src/lib/ibismuh/qc";
import { formatSrtCues } from "../src/lib/ibismuh/captions";
import type { NarrationAlignmentEvidence } from "../src/lib/ibismuh/avsync";
import { bedExpression, ORIGINAL_LIBRARY } from "../src/lib/ibismuh/music";

const execFileP = promisify(execFile);
const OUT_DIR = path.resolve("validation/w1");

interface FrameStats {
  sha256: string;
  /** Ratio of near-white pixels (r,g,b ≥ 245) — the whiteboard canvas. */
  inkCoverage: number;
  /** Ratio of dark pixels (luma < 128) — the INK itself. */
  darkRatio: number;
  meanLuma: number;
}

function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** Decode ONE frame at tSec as raw RGB (codec-independent hashing — the
 *  bytes are the decoded pixels, not a lossy re-encode). */
function decodeFrameRgb(file: string, tSec: number, w: number, h: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-v", "error",
      "-ss", tSec.toFixed(3),
      "-i", file,
      "-frames:v", "1",
      "-f", "rawvideo",
      "-pix_fmt", "rgb24",
      "pipe:1",
    ]);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (c: Buffer) => chunks.push(c));
    child.on("error", reject);
    child.on("close", (code) => {
      const buf = Buffer.concat(chunks);
      const expected = w * h * 3;
      if (code !== 0 || buf.length !== expected) {
        reject(new Error(`frame decode @${tSec}s: exit ${code}, got ${buf.length} bytes, expected ${expected}`));
        return;
      }
      resolve(buf);
    });
  });
}

function analyzeFrame(buf: Buffer, w: number, h: number): FrameStats {
  const total = w * h;
  let nearWhite = 0;
  let dark = 0;
  let lumaSum = 0;
  for (let i = 0; i < total; i++) {
    const r = buf[i * 3];
    const g = buf[i * 3 + 1];
    const b = buf[i * 3 + 2];
    if (r >= 245 && g >= 245 && b >= 245) nearWhite++;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < 128) dark++;
    lumaSum += luma;
  }
  return {
    sha256: sha256(buf),
    inkCoverage: nearWhite / total,
    darkRatio: dark / total,
    meanLuma: lumaSum / total,
  };
}

async function decodedFrameCount(file: string): Promise<number | null> {
  try {
    const { stdout } = await execFileP("ffprobe", [
      "-v", "error", "-count_frames", "-select_streams", "v:0",
      "-show_entries", "stream=nb_read_frames", "-of", "json", file,
    ]);
    return Number(JSON.parse(stdout).streams?.[0]?.nb_read_frames ?? NaN) || null;
  } catch {
    return null;
  }
}

async function toolVersion(cmd: string, args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileP(cmd, args);
    return stdout.split("\n")[0].trim();
  } catch {
    return `${cmd}: unavailable`;
  }
}

function chromiumReceipt(): string {
  try {
    const cache = path.join(os.homedir(), ".cache", "ms-playwright");
    const hits = fs.readdirSync(cache).filter((d) => d.includes("chromium"));
    return hits.length ? hits.join(", ") : "no ms-playwright chromium cache found";
  } catch {
    return "ms-playwright cache unreadable";
  }
}

/** The production runtime contract the receipts are judged against (the
 * external review's environment finding: a Node-22 receipt is valid for
 * ITS environment but is not the production-runtime receipt). Stated on
 * every receipt as `nodeContract` + `nodeContractSatisfied` — an
 * off-contract run is DISCLOSED, never silently relabeled. */
const RUNTIME_NODE_CONTRACT = "24 (production Dockerfile)";

function runtimeEnvironment() {
  return {
    node: process.version,
    nodeContract: RUNTIME_NODE_CONTRACT,
    nodeContractSatisfied: process.version.startsWith("v24."),
  };
}

/** W-receipt — the render-runtime preflight (the review's browser-
 * provisioning finding): a clean `npm ci` does NOT provision Playwright's
 * pinned Chromium, and a benchmark that discovers that 80 seconds into a
 * render reports a deep launcher error. The preflight fails FAST with the
 * actionable fix (the production Docker image provisions the browser;
 * local runs must do it once). */
function assertChromiumProvisioned(): void {
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  let provisioned = false;
  try {
    provisioned = fs.readdirSync(cache).some((d) => d.includes("chromium"));
  } catch {
    provisioned = false;
  }
  if (!provisioned) {
    throw new Error(
      "render runtime not provisioned: no ms-playwright chromium cache — " +
        "run `npx playwright install chromium` before the benchmark " +
        "(the production Docker image provisions it; local renders need it once)"
    );
  }
}

// The house music bed (the s64 pattern): the QC battery's "playable"
// contract is H.264 + AAC — production whiteboard renders always carry
// the bed, so the baseline must too. Audio-only: zero effect on the
// frame hashes, full effect on QC fidelity.
async function synthBed(outPath: string, seconds: number): Promise<void> {
  if (fs.existsSync(outPath)) return;
  const def = ORIGINAL_LIBRARY.find((t) => t.slug === "curiosity-spark");
  if (!def) throw new Error("curiosity-spark missing from ORIGINAL_LIBRARY");
  // The house synthesizer's exact shape (music.ts): the stereo graph feeds
  // aevalsrc unwrapped — the "|" is the channel separator, parens would
  // break it — and the lowpass+loudnorm finishing pass rides along.
  const expr = bedExpression(def);
  await execFileP("ffmpeg", [
    "-y", "-f", "lavfi", "-t", String(Math.ceil(seconds) + 4),
    "-i", `aevalsrc=${expr}:s=48000`,
    "-af", `lowpass=f=${def.lowpassHz},loudnorm=I=-16:TP=-1.5:LRA=11`,
    "-c:a", "flac", outPath,
  ]);
}

interface AspectReceipt {
  aspect: W1AspectId;
  dim: string;
  outDir: string;
  durationSec: number;
  decodedFrames: number | null;
  expectedFrames: number;
  renderWallMs: number;
  sceneReceipts: { id: string; frames: number; durationMs: number }[];
  samples: (FrameStats & { id: string; kind: string; tSec: number })[];
  seams: {
    between: [string, string];
    lastTSec: number;
    firstTSec: number;
    outgoing: FrameStats;
    incoming: FrameStats;
  }[];
  qc: {
    overall: "pass" | "fail" | "unmeasured" | "error";
    checks: { id: string; status: string }[];
    /** W-receipt — the cut lens's structured evidence (the render's own
     * booked timeline, the probe's detections, the tolerance, both
     * mismatch lists). Present when the lens measured. */
    cuts?: {
      detected: number[];
      expected: number[];
      blendWindows: [number, number][];
      toleranceSec: number;
      missing: number[];
      unexpected: number[];
      /** W-receipt — the direct boundary verification (the sparse-ink
       *  blind spot): booked cuts the boundary-contrast law confirmed,
       *  with the measured local-contrast ratios. */
      verified: number[];
      verifyRatios: { t: number; ratio: number; bnd: number }[];
    };
  };
  /** W1N — the narrated lane's evidence: the VO fixtures' immutable
   * hashes + measured durations, the narrationSec the QC battery judged
   * against, the SRT's hash, and the stitch-clock alignment evidence the
   * render measured on the bedless base. Present only on narrated runs. */
  narration?: {
    voFiles: { id: string; file: string; sha256: string; durationSec: number | null }[];
    narrationSec: number;
    srtSha256: string | null;
    alignment: NarrationAlignmentEvidence | null;
  };
}

// The benchmark stage's harness: the W1 frozen set IS the science slot;
// --subject renders one of the other four authored sets; --traced renders
// the P0 raster-to-stroke seed (the committed fixture traced at run time).
// Every mode rides the SAME renderAspect lenses (samples, seams, QC) —
// the receipts stay comparable by construction.
interface RenderHarness {
  id: string;
  label: string;
  buildProject(aspect: W1AspectId): WhiteboardProject;
  totalDurationMs(aspect: W1AspectId): number;
  samplePlan(aspect: W1AspectId): { id: string; kind: string; tSec: number }[];
  seamPlan(aspect: W1AspectId): { between: [string, string]; lastTSec: number; firstTSec: number }[];
  sceneCount: number;
  /** Extra (uploaded/traced) assets merged into the render library. */
  extraAssets?: WhiteboardAsset[];
  /** W1N — the narrated lane: real VO per scene id. Presence switches the
   * render to the production narration path (voFiles + asrAnchors) and
   * the QC battery to the narrated contract (narrationSec + SRT + the
   * stitch-clock alignment evidence). */
  voFiles?: Map<string, string>;
  /** W1N — the probed VO durations (seconds) per scene id, and their sum
   * as the QC narrationSec (probed ONCE in main; the render's own clock
   * derives from the same files). */
  voDurations?: Map<string, number>;
  voFilesNarrationSec?: number;
}

const W1_HARNESS: RenderHarness = {
  id: "science",
  label: "W1",
  buildProject: (a) => buildBenchmarkProject(a),
  totalDurationMs: () => w1TotalDurationMs(),
  samplePlan: () => w1SamplePlan(),
  seamPlan: () => w1SeamPlan(),
  sceneCount: W1_SCENE_IDS.length,
};

async function renderAspect(
  harness: RenderHarness,
  aspect: W1AspectId,
  outDir: string,
  label: string
): Promise<AspectReceipt> {
  const { width, height } = W1_ASPECTS[aspect];
  const project = harness.buildProject(aspect);

  // S69 — validate against the MERGED library (uploads included), exactly
  // what the editor and the render route do; the traced seed rides as an
  // uploaded asset through the same merge law.
  const lib = loadLibrary(harness.extraAssets ?? []);
  const { project: valid, errors } = validateWhiteboardProject(project, lib.libraryIndex);
  if (!valid) throw new Error(`[${label}] benchmark project failed validation: ${errors.join(" · ")}`);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "project.json"), JSON.stringify(valid, null, 2));

  const t0 = Date.now();
  const result = await renderWhiteboard(valid, {
    outDir,
    musicPath: path.join(OUT_DIR, "bed.flac"),
    // W1N — the narrated lane rides the PRODUCTION narration path: real
    // VO slots (normalized to the loudness contract), the anchor ladder
    // (ASR when a provider answers; silence-run refinement otherwise —
    // the ladder's own honest degradation, never a failed render).
    ...(harness.voFiles && harness.voFiles.size > 0
      ? { voFiles: harness.voFiles, asrAnchors: true }
      : {}),
    ...(harness.extraAssets && harness.extraAssets.length > 0 ? { uploadedAssets: harness.extraAssets } : {}),
    onProgress: (l, frac) => {
      const pct = Math.round(frac * 100);
      if (pct % 20 === 0) console.log(`      [${label}] ${pct}% ${l}`);
    },
  });
  const renderWallMs = Date.now() - t0;

  const durSec = (await probeDurationSec(result.file)) ?? 0;
  const decoded = await decodedFrameCount(result.file);
  const expectedFrames = Math.round(harness.totalDurationMs(aspect) / 1000 * W1_FPS);

  // Sample frames — the rubric's JPEGs + the hash receipts.
  const framesDir = path.join(outDir, "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  const samples: AspectReceipt["samples"] = [];
  for (const s of harness.samplePlan(aspect)) {
    const buf = await decodeFrameRgb(result.file, s.tSec, width, height);
    const stats = analyzeFrame(buf, width, height);
    samples.push({ id: s.id, kind: s.kind, tSec: s.tSec, ...stats });
    await execFileP("ffmpeg", [
      "-y", "-v", "error", "-ss", s.tSec.toFixed(3), "-i", result.file,
      "-frames:v", "1", "-q:v", "2", path.join(framesDir, `${s.id}.jpg`),
    ]);
  }

  // Seam integrity — the honest W6 record, measured with the lens the
  // engine's ACTUAL seam behavior demands. The board is a dot-grid paper
  // (a blank board reads ~97.4% near-white — near-white is the WRONG lens
  // here) and the incoming scene's frame 0 carries the resting hand
  // (~0.16% dark) with NO ink strokes. So: outgoing must still carry ink
  // (dark ≥ 0.1%), incoming must be stroke-free (dark ≤ 0.5%).
  const seams: AspectReceipt["seams"] = [];
  for (const seam of harness.seamPlan(aspect)) {
    const last = await decodeFrameRgb(result.file, seam.lastTSec, width, height);
    const first = await decodeFrameRgb(result.file, seam.firstTSec, width, height);
    seams.push({
      between: seam.between,
      lastTSec: seam.lastTSec,
      firstTSec: seam.firstTSec,
      outgoing: analyzeFrame(last, width, height),
      incoming: analyzeFrame(first, width, height),
    });
  }

  // The house QC battery (the same lenses the ship gate runs) — with the
  // aspect + fps this render was BUILT for, exactly as production passes
  // them (a 9:16 whiteboard video is not a squeezed 16:9).
  // W-receipt — the cut-alignment lens finally has its timeline: the
  // render's OWN booked expectation (the concat order + the frame-quantized
  // delivered clock render.ts derives), never a second source of truth.
  // The external review's exact finding — "cut-alignment: unmeasured …
  // the benchmark does not pass expectedCuts" — closes here.
  // W1N — the narrated lane's QC inputs, built from the render's OWN
  // outputs (never a second source of truth): the SRT from the plan's
  // delivered windows through the captions module's overlap law, the
  // narrationSec from the VO fixtures' probed durations (probed once in
  // main, carried on the harness), and the stitch-clock evidence the
  // render measured on its bedless base.
  let srtPath: string | null = null;
  let srtSha256: string | null = null;
  let narrationSec: number | null = null;
  if (harness.voFiles && harness.voFiles.size > 0) {
    narrationSec = harness.voFilesNarrationSec ?? null;
    const cues = result.plan.scenes.map((ps, i) => ({
      start: ps.startSec,
      end: ps.startSec + Math.max(0.5, ps.durationSec),
      text: project.scenes[i]?.narration ?? "",
    }));
    const srt = formatSrtCues(cues);
    srtPath = path.join(outDir, "subtitles.srt");
    fs.writeFileSync(srtPath, srt);
    srtSha256 = sha256(srt);
  }

  const qc = await runQcReport({
    mp4Path: result.file,
    videoDuration: durSec,
    narrationSec,
    srtPath,
    expectedAspect: aspect,
    frameRate: W1_FPS,
    expectedCuts: result.expectedCuts,
    // The lane's measured calibration (the graphics P5 precedent): a
    // whiteboard seam is an ink-swap on the same paper — 0.034–0.114
    // measured vs in-scene motion < 0.02. The story default 0.40 would
    // book every honest cut "missing".
    sceneCutThreshold: WHITEBOARD_SCENE_CUT_THRESHOLD,
    // W1N — the stitch-clock evidence the render measured on the bedless
    // base (absent when any onset was unknowable — the honest skip).
    narrationAlignment: result.narrationAlignment ?? null,
  }).catch((e: unknown): null => {
    console.error(`[${label}] QC CRASHED — the receipt will record the error honestly: ${e}`);
    return null;
  });
  // W-receipt — the typed verdict straight off the report (fail >
  // unmeasured > pass, the qc.ts law); "error" is the crash shape the
  // old "(unreported)" fallback used to blur. A crash no longer passes
  // the gate silently — gateReceipts demands overall === "pass".
  const checks = (qc?.checks ?? []).map((c) => ({ id: c.id, status: c.status }));
  fs.writeFileSync(
    path.join(outDir, "qc.json"),
    JSON.stringify({ aspect, durSec, qc }, null, 2)
  );

  return {
    aspect,
    dim: `${width}x${height}`,
    outDir: path.relative(process.cwd(), outDir),
    durationSec: Number(durSec.toFixed(2)),
    decodedFrames: decoded,
    expectedFrames,
    renderWallMs,
    sceneReceipts: result.scenes.map((s) => ({
      id: s.sceneId,
      frames: s.frames,
      durationMs: s.durationMs,
    })),
    samples,
    seams,
    qc: {
      overall: qc ? qc.overall : "error",
      checks,
      ...(qc?.cuts ? { cuts: qc.cuts } : {}),
    },
    ...(harness.voFiles && harness.voFiles.size > 0
      ? {
          narration: {
            voFiles: [...harness.voFiles.entries()].map(([id, file]) => ({
              id,
              file: path.relative(process.cwd(), file),
              sha256: sha256(fs.readFileSync(file)),
              durationSec: harness.voDurations?.get(id) ?? null,
            })),
            narrationSec: narrationSec ?? 0,
            srtSha256,
            alignment: result.narrationAlignment ?? null,
          },
        }
      : {}),
  };
}

// ---------------------------------------------------------------------------
// The gate lenses — shared by all three modes (the W1 lenses ARE the
// benchmark stage's lenses; every receipt earns the same scrutiny).
// ---------------------------------------------------------------------------
function gateReceipts(
  receipts: Record<string, AspectReceipt>,
  harness: RenderHarness,
  aspects: W1AspectId[]
): string[] {
  const failures: string[] = [];
  for (const aspect of aspects) {
    const r = receipts[aspect];
    const expectedSec = harness.totalDurationMs(aspect) / 1000;
    if (Math.abs(r.durationSec - expectedSec) > 0.5)
      failures.push(`${aspect}: duration ${r.durationSec}s != expected ${expectedSec}s (0.5s)`);
    if (r.decodedFrames === null || Math.abs(r.decodedFrames - r.expectedFrames) > r.expectedFrames * 0.02)
      failures.push(`${aspect}: decoded ${r.decodedFrames} frames vs expected ${r.expectedFrames} (2%)`);
    if (r.sceneReceipts.length !== harness.sceneCount)
      failures.push(`${aspect}: ${r.sceneReceipts.length} scenes != ${harness.sceneCount}`);
    for (const s of r.samples) {
      if (s.darkRatio < 0.001)
        failures.push(`${aspect}/${s.id}: sample @${s.tSec}s reads blank (dark ratio ${(s.darkRatio * 100).toFixed(3)}%)`);
    }
    for (const seam of r.seams) {
      if (seam.outgoing.darkRatio < 0.001)
        failures.push(`${aspect}: seam ${seam.between.join("->")} — outgoing last frame lost its ink (dark ${(seam.outgoing.darkRatio * 100).toFixed(3)}%)`);
      if (seam.incoming.darkRatio > 0.005)
        failures.push(`${aspect}: seam ${seam.between.join("->")} — incoming first frame carries unexpected ink (dark ${(seam.incoming.darkRatio * 100).toFixed(3)}%)`);
    }
    const qcFails = r.qc.checks.filter((c) => c.status === "fail");
    if (qcFails.length > 0)
      failures.push(`${aspect}: qc fails — ${qcFails.map((c) => c.id).join(", ")}`);
    // W-receipt — the fail-closed law the external review demanded: the
    // gate demands a FULLY MEASURED clean report, not a no-fails one. An
    // unmeasured lens ("could not verify") or a crashed battery ("error")
    // holds the baseline exactly like a measured failure — "zero unmeasured
    // ship-gate checks" is now structural, not a reading convention.
    if (r.qc.overall !== "pass")
      failures.push(`${aspect}: qc overall ${r.qc.overall} — the receipt must be fully measured and clean`);
    // W-receipt — the cut lens's own numbers, when it measured: every
    // booked boundary present, nothing stray.
    if (r.qc.cuts) {
      if (r.qc.cuts.missing.length > 0)
        failures.push(`${aspect}: cuts missing at ${r.qc.cuts.missing.map((t) => t.toFixed(2) + "s").join(", ")}`);
      if (r.qc.cuts.unexpected.length > 0)
        failures.push(`${aspect}: stray cuts at ${r.qc.cuts.unexpected.map((t) => t.toFixed(2) + "s").join(", ")}`);
    }
  }
  return failures;
}

async function renderReceiptDir(
  harness: RenderHarness,
  aspects: W1AspectId[],
  dirRoot: string,
  receiptFile: string,
  extraDefinition: Record<string, unknown> = {}
): Promise<void> {
  const receipts: Record<string, AspectReceipt> = {};
  for (const aspect of aspects) {
    const dirName = `aspect-${aspect.replace(":", "x")}`;
    console.log(`\n[${harness.id}] rendering ${aspect} (${W1_ASPECTS[aspect].width}x${W1_ASPECTS[aspect].height})...`);
    receipts[aspect] = await renderAspect(harness, aspect, path.join(dirRoot, dirName), aspect);
    const r = receipts[aspect];
    console.log(
      `[${harness.id}] ${aspect}: ${r.durationSec}s, decoded ${r.decodedFrames ?? "?"} frames ` +
      `(expected ${r.expectedFrames}), ${r.renderWallMs}ms wall, qc ${r.qc.overall}`
    );
  }
  const failures = gateReceipts(receipts, harness, aspects);
  const today = new Date().toISOString().slice(0, 10);
  const projectHashes: Record<string, string> = {};
  for (const a of aspects) projectHashes[a] = sha256(JSON.stringify(harness.buildProject(a)));
  const receipt = {
    stage: harness.id,
    what: `whiteboard benchmark — ${harness.label}`,
    definition: {
      module: "src/lib/ibismuh/whiteboard/benchmark-scenarios.ts",
      projectHashes,
      fps: W1_FPS,
      totalDurationMs: harness.totalDurationMs(aspects[0]),
      sceneIds: harness.buildProject(aspects[0]).scenes.map((s) => s.id),
      ...(harness.id !== "traced-seed" && harness.id !== "w1-narrated"
        ? { spans: subjectSpans(harness.id as SubjectIdUnion) }
        : {}),
      ...extraDefinition,
    },
    recordedAt: new Date().toISOString(),
    environment: {
      ...runtimeEnvironment(),
      ffmpeg: await toolVersion("ffmpeg", ["-version"]),
      chromium: chromiumReceipt(),
    },
    aspects: receipts,
    gate: { passed: failures.length === 0, failures },
  };
  fs.mkdirSync(path.dirname(receiptFile), { recursive: true });
  fs.writeFileSync(receiptFile.replace("<date>", today), JSON.stringify(receipt, null, 2));
  console.log(`\n[${harness.id}] receipt: ${path.relative(process.cwd(), receiptFile.replace("<date>", today))}`);
  console.log(`[${harness.id}] GATE ${failures.length === 0 ? "GREEN" : "RED"}${failures.length ? " — " + failures.join(" | ") : ""}`);
  if (failures.length > 0) process.exit(1);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  // W-receipt — the runtime preflight: fail fast, with the fix, before any
  // render spends a minute discovering the browser is missing.
  assertChromiumProvisioned();
  const aspectsIdx = args.indexOf("--aspects");
  const aspectsEq = args.find((a) => a.startsWith("--aspects="));
  const aspectsRaw = aspectsEq
    ? aspectsEq.split("=")[1] ?? ""
    : aspectsIdx >= 0 ? args[aspectsIdx + 1] ?? "" : "";
  const aspectsGiven: W1AspectId[] | null = aspectsRaw
    ? aspectsRaw.split(",").filter((a): a is W1AspectId =>
        (W1_ASPECT_IDS as string[]).includes(a))
    : null;
  if (aspectsGiven && aspectsGiven.length === 0)
    throw new Error(`--aspects: none of the given ids are in ${W1_ASPECT_IDS.join("/")}`);
  const repeat = !args.includes("--no-repeat");
  const blind = !args.includes("--no-blind");

  // ---- The benchmark stage's modes ----------------------------------------
  const subjectIdx = args.indexOf("--subject");
  const subjectEq = args.find((a) => a.startsWith("--subject="));
  const subjectRaw = subjectEq
    ? subjectEq.split("=")[1] ?? ""
    : subjectIdx >= 0 ? args[subjectIdx + 1] ?? "" : "";
  const traced = args.includes("--traced");
  if (traced && subjectRaw) throw new Error("--traced and --subject are one mode per run");
  const narrated = args.includes("--narrated");
  if (narrated && (traced || subjectRaw))
    throw new Error("--narrated is its own mode per run (one of --subject/--traced/--narrated)");

  // --narrated: W1N — the narrated lane (the external review's missing
  // evidence lane). The SAME frozen five scenes, but with REAL VO per
  // scene (the committed fixtures, house TTS voice "jam"), the production
  // narration path (voFiles + asrAnchors → VO-measured scene durations,
  // word-anchor ladder), and the narrated QC contract (narrationSec + SRT
  // + the stitch-clock alignment evidence the render measured on its
  // bedless base). Its OWN manifest — never combined with the silent
  // baseline's numbers (the review's law: "make the narration lane its
  // own immutable manifest").
  if (narrated) {
    const aspects = aspectsGiven ?? (["16:9"] as W1AspectId[]);
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const voDir = path.resolve("scripts/fixtures/w1-vo");
    const voFiles = new Map<string, string>();
    const voDurations = new Map<string, number>();
    let narrationSec = 0;
    for (const [i, id] of W1_SCENE_IDS.entries()) {
      const f = path.join(voDir, `scene-${i + 1}.wav`);
      if (!fs.existsSync(f))
        throw new Error(`--narrated: VO fixture missing: ${f} (scripts/fixtures/w1-vo — the immutable narrated-lane set)`);
      const d = await probeDurationSec(f);
      if (d === null || d <= 0) throw new Error(`--narrated: VO fixture unreadable: ${f}`);
      voFiles.set(id, f);
      voDurations.set(id, d);
      narrationSec += d;
    }
    // The VO-measured spans (the production law: voMs + 350ms tail) —
    // tracked in FRAME space (frameCount: round(ms·fps/1000), min 1): the
    // delivered boundary is a frame index, and ms-rounded times can land
    // sub-millisecond EARLY (decoding the outgoing scene's last frame as
    // "incoming" — the live catch at the 21.5417s boundary). The seam
    // probes decode at (boundaryFrame + 0.5)/fps — unambiguously the
    // incoming scene's first frame whatever the ms rounding does.
    let cumFrames = 0;
    const spans = W1_SCENE_IDS.map((id) => {
      const voMs = Math.round((voDurations.get(id) as number) * 1000);
      const frames = Math.max(1, Math.round(((voMs + 350) / 1000) * W1_FPS));
      const s = { id, startMs: Math.round((cumFrames / W1_FPS) * 1000), durationMs: Math.round((frames / W1_FPS) * 1000), endMs: Math.round(((cumFrames + frames) / W1_FPS) * 1000), startFrame: cumFrames, endFrame: cumFrames + frames };
      cumFrames += frames;
      return s;
    });
    const totalMs = spans[spans.length - 1].endMs;
    const harness: RenderHarness = {
      id: "w1-narrated",
      label: "W1N — the narrated lane (real VO, anchor ladder, AV-sync receipts)",
      buildProject: (a) => {
        // The production law: NO explicit durationMs — the VO-measured
        // clock (voMs + 350) wins, exactly what a narrated product render
        // derives. The frozen placements/animations stay byte-identical.
        const p = buildBenchmarkProject(a);
        for (const s of p.scenes) delete s.durationMs;
        return p;
      },
      totalDurationMs: () => totalMs,
      samplePlan: () =>
        spans.map((s) => ({ id: s.id, kind: W1_SCENE_KINDS[s.id as W1SceneId], tSec: Math.round((s.startMs + s.durationMs * 0.6) / 1000 * 1000) / 1000 })),
      seamPlan: () => {
        const seams: { between: [string, string]; lastTSec: number; firstTSec: number }[] = [];
        for (let i = 0; i < spans.length - 1; i++) {
          const b = spans[i].endFrame; // the incoming scene's first frame index
          seams.push({
            between: [spans[i].id, spans[i + 1].id],
            lastTSec: Number(((b - 2) / W1_FPS).toFixed(4)), // the outgoing scene's tail
            firstTSec: Number(((b + 0.5) / W1_FPS).toFixed(4)), // solidly the incoming first frame
          });
        }
        return seams;
      },
      sceneCount: W1_SCENE_IDS.length,
      voFiles,
      voDurations,
      voFilesNarrationSec: narrationSec,
    };
    // The bed must cover the NARRATED clock (~50s, not the silent lane's
    // 38s) — the QC battery's playable contract rides the bed's AAC.
    await synthBed(path.join(OUT_DIR, "bed.flac"), totalMs / 1000);
    await renderReceiptDir(harness, aspects, path.join(OUT_DIR, "narrated"),
      path.join(OUT_DIR, "narrated", "w1-narrated-<date>.json"),
      {
        voice: "jam (house TTS)",
        fixtures: "scripts/fixtures/w1-vo",
        narrationSec: Number(narrationSec.toFixed(2)),
        voSpans: spans.map((s) => ({ id: s.id, startSec: s.startMs / 1000, durationSec: s.durationMs / 1000 })),
      });
    return;
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const bedPath = path.join(OUT_DIR, "bed.flac");
  await synthBed(bedPath, w1TotalDurationMs() / 1000); // covers every mode (subject 38s, traced 8.5s)

  // --subject: one authored subject set through the same lenses. Aspects
  // default to 16:9 (cost); --aspects widens.
  if (subjectRaw) {
    if (!(SUBJECT_IDS as readonly string[]).includes(subjectRaw)) {
      throw new Error(`--subject: unknown subject "${subjectRaw}" (one of ${SUBJECT_IDS.join(", ")})`);
    }
    const subjectId = subjectRaw as (typeof SUBJECT_IDS)[number];
    const aspects = aspectsGiven ?? (["16:9"] as W1AspectId[]);
    const harness: RenderHarness = {
      id: subjectId,
      label: `five fixed scene types — ${subjectId}`,
      buildProject: (a) => buildSubjectBenchmarkProject(subjectId, a),
      totalDurationMs: () => subjectTotalDurationMs(subjectId),
      samplePlan: () => subjectSamplePlan(subjectId),
      seamPlan: () => subjectSeamPlan(subjectId),
      sceneCount: 5,
    };
    await renderReceiptDir(harness, aspects, path.join(OUT_DIR, "subjects", subjectId),
      path.join(OUT_DIR, "subjects", `w1-subjects-${subjectId}-<date>.json`),
      { subject: subjectId, policyId: W1_SUBJECT_SLOTS.find((s) => s.id === subjectId)?.policyId ?? "standard" });
    return;
  }

  // --traced: the P0 raster-to-stroke seed. The committed line-art fixture
  // is traced at run time through the SAME traceRasterToStrokes the upload
  // gates ride; the traced fragment registers as an uploaded asset so the
  // renderer sees exactly what the editor would. This is the "after" half
  // of the before/after pair (before = the frozen W1 library run above).
  if (traced) {
    const bytes = fs.readFileSync(path.resolve(W1_TRACED_FIXTURE));
    const t0 = Date.now();
    const traced = await traceRasterToStrokes(bytes);
    const traceMs = Date.now() - t0;
    const tracedInput = {
      assetId: "wb-traced-fixture",
      svg: traced.svgFragment,
      viewBox: traced.viewBox,
      strokes: traced.strokes,
    };
    const harness: RenderHarness = {
      id: "traced-seed",
      label: "raster-to-stroke seed — the traced fixture draws progressively",
      buildProject: (a) => buildTracedBenchmarkProject(a, tracedInput),
      totalDurationMs: () => 8500,
      samplePlan: () => [{ id: "w1-traced", kind: "process diagram (traced)", tSec: 5.1 }],
      seamPlan: () => [],
      sceneCount: 1,
      extraAssets: [{ id: "wb-traced-fixture", svg: traced.svgFragment, viewBox: traced.viewBox, tags: ["traced"] }],
    };
    await renderReceiptDir(harness, ["16:9" as W1AspectId], path.join(OUT_DIR, "traced"),
      path.join(OUT_DIR, "traced", "wb-traced-<date>.json"),
      {
        trace: {
          fixture: W1_TRACED_FIXTURE,
          strokes: traced.strokes,
          commands: traced.commands,
          quality: traced.receipt.quality,
          sourceBytes: traced.receipt.sourceBytes,
          traceMs,
        },
      });
    return;
  }

  // ---- The frozen W1 path (the baseline; behavior byte-identical) ---------
  const aspects = aspectsGiven ?? W1_ASPECT_IDS;
  await synthBed(bedPath, w1TotalDurationMs() / 1000);

  console.log(`[w1] five fixed scenes × aspects ${aspects.join(", ")} @ ${W1_FPS}fps — total ${(w1TotalDurationMs() / 1000).toFixed(1)}s each`);

  // The frozen definition hash — WHAT produced this baseline (the projects
  // are pure builds; their canonical JSON hashes pin the definition).
  const projectHashes: Record<string, string> = {};
  for (const a of aspects) {
    projectHashes[a] = sha256(JSON.stringify(buildBenchmarkProject(a)));
  }

  const receipts: Record<string, AspectReceipt> = {};
  for (const aspect of aspects) {
    const dirName = `aspect-${aspect.replace(":", "x")}`;
    console.log(`\n[w1] rendering ${aspect} (${W1_ASPECTS[aspect].width}x${W1_ASPECTS[aspect].height})...`);
    receipts[aspect] = await renderAspect(W1_HARNESS, aspect, path.join(OUT_DIR, dirName), aspect);
    const r = receipts[aspect];
    console.log(
      `[w1] ${aspect}: ${r.durationSec}s, decoded ${r.decodedFrames ?? "?"} frames ` +
      `(expected ${r.expectedFrames}), ${r.renderWallMs}ms wall, qc ${r.qc.overall}`
    );
  }

  // THE DETERMINISM PIN — the reconciliation's W1 exit test: two runs,
  // identical frame hashes. Only the full 16:9 run repeats (cost), the
  // engine law it proves is aspect-independent (frameAt is pure).
  let determinismPin: {
    aspect: W1AspectId;
    runs: number;
    sampleHashesIdentical: boolean;
    sceneFrameCountsIdentical: boolean;
    hashes: string[][];
  } | null = null;
  if (repeat && aspects.includes("16:9")) {
    console.log("\n[w1] determinism pin — re-rendering 16:9...");
    const second = await renderAspect(W1_HARNESS, "16:9", path.join(OUT_DIR, "aspect-16x9-run2"), "16:9-r2");
    const first = receipts["16:9"];
    const h1 = first.samples.map((s) => s.sha256);
    const h2 = second.samples.map((s) => s.sha256);
    const f1 = first.sceneReceipts.map((s) => s.frames);
    const f2 = second.sceneReceipts.map((s) => s.frames);
    determinismPin = {
      aspect: "16:9",
      runs: 2,
      sampleHashesIdentical: JSON.stringify(h1) === JSON.stringify(h2),
      sceneFrameCountsIdentical: JSON.stringify(f1) === JSON.stringify(f2),
      hashes: [h1, h2],
    };
    console.log(
      `[w1] determinism pin: hashes ${determinismPin.sampleHashesIdentical ? "IDENTICAL" : "DIVERGED"}, ` +
      `scene frame counts ${determinismPin.sceneFrameCountsIdentical ? "identical" : "DIVERGED"}`
    );
  }

  // The blind kit — codenamed copies of the finals + the rubric's frames.
  // The key stays in gitignored validation/; the scorer scores codes, not
  // aspects (the rubric's protocol; what W2+ comparisons rely on).
  if (blind) {
    const blindDir = path.join(OUT_DIR, "blind");
    fs.mkdirSync(blindDir, { recursive: true });
    const key: Record<string, string> = {};
    for (const aspect of aspects) {
      const file = path.join(OUT_DIR, `aspect-${aspect.replace(":", "x")}`, "final.mp4");
      if (!fs.existsSync(file)) continue;
      const code = `WB-${sha256(fs.readFileSync(file)).slice(0, 8)}`;
      fs.copyFileSync(file, path.join(blindDir, `${code}.mp4`));
      const sampleIdx = new Map(w1SamplePlan().map((s, i) => [s.id, i + 1]));
      for (const s of receipts[aspect].samples) {
        const src = path.join(OUT_DIR, `aspect-${aspect.replace(":", "x")}`, "frames", `${s.id}.jpg`);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(blindDir, `${code}-P${sampleIdx.get(s.id)}.jpg`));
        }
      }
      key[code] = aspect;
    }
    fs.writeFileSync(path.join(blindDir, "key.json"), JSON.stringify(key, null, 2));
    console.log(`[w1] blind kit: ${Object.keys(key).length} codenamed finals in validation/w1/blind/ (key is local-only)`);
  }

  // ---------------------------------------------------------------------------
  // The gate — hard receipts or the baseline does not land.
  // ---------------------------------------------------------------------------
  const failures = gateReceipts(receipts, W1_HARNESS, aspects);
  if (determinismPin && !determinismPin.sampleHashesIdentical)
    failures.push("determinism pin: 16:9 frame hashes DIVERGED between runs");

  // ---------------------------------------------------------------------------
  // The dated receipt is a LOCAL artifact (the 535c90e law, now structural):
  // it lands in gitignored validation/w1/ so a local run can never shadow
  // the FROZEN committed baseline (docs/baselines/w1-whiteboard-baseline-
  // 2026-11-13.json) — the S75 source pin reads the latest baseline-* in
  // docs/baselines/, and a dated file written there once broke it.
  const today = new Date().toISOString().slice(0, 10);
  const baseline = {
    stage: "W1",
    what: "whiteboard perceptual baseline — five fixed scene types × three aspects",
    definition: {
      module: "src/lib/ibismuh/whiteboard/benchmark-scenarios.ts",
      projectHashes,
      fps: W1_FPS,
      totalDurationMs: w1TotalDurationMs(),
      sceneIds: [...W1_SCENE_IDS],
      spans: w1SceneSpans(),
      narrations: Object.fromEntries(W1_SCENE_IDS.map((id) => {
        const p = buildBenchmarkProject("16:9").scenes.find((s) => s.id === id);
        return [id, p?.narration ?? ""];
      })),
    },
    recordedAt: new Date().toISOString(),
    environment: {
      ...runtimeEnvironment(),
      ffmpeg: await toolVersion("ffmpeg", ["-version"]),
      playwright: await toolVersion("node_modules/.bin/playwright", ["--version"]),
      chromium: chromiumReceipt(),
    },
    aspects: receipts,
    determinismPin,
    rubric: {
      doc: "docs/audits/w1-blind-rubric.md",
      dimensions: [...W1_RUBRIC_DIMENSIONS],
    },
    gate: { passed: failures.length === 0, failures },
  };
  const baselinePath = path.join(OUT_DIR, `w1-whiteboard-baseline-${today}.json`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(baselinePath, JSON.stringify(baseline, null, 2));

  console.log(`\n[w1] baseline: ${path.relative(process.cwd(), baselinePath)}`);
  console.log(`[w1] GATE ${failures.length === 0 ? "GREEN" : "RED"}${failures.length ? " — " + failures.join(" | ") : ""}`);
  if (failures.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error("W1 BENCHMARK FAILED:", err);
  process.exit(1);
});
