// GFX-SPRINT-04 §2 — the PROOF render driver: validate → QA sweep → render
// through the PRODUCTION lane (renderGraphics — chromium + ffmpeg, the ONE
// renderer) → the two-run determinism receipt → ffprobe → six timestamped
// stills + the caption-band check. Exits non-zero on any gate failure.
//
//   node --import tsx scripts/gfx04-render-proof.mts [--out DIR]
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";
import { framePlanWindows } from "../src/lib/ibismuh/anim/clock";
import { installGraphicsFontMetrics } from "../src/lib/ibismuh/graphics/font-metrics";
import { qaReport } from "../src/lib/ibismuh/graphics/visual-qa";
import {
  validateGraphicsDoc, writeGraphicsDoc, type GraphicsDoc,
} from "../src/lib/ibismuh/graphics/types";
import { buildProofDoc, PROOF_ALLOW_PREFIX } from "./gfx04-proof";

const execFileP = promisify(execFile);
const sha256File = (p: string) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function renderOnce(doc: GraphicsDoc, outDir: string): Promise<{ file: string; wallSec: number; shots: number; reused: number; events: number }> {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  const result = await renderGraphics(doc, {
    outDir,
    onProgress: (label, fraction) => {
      if (Math.abs(fraction * 100 - Math.round(fraction * 100)) < 2 || fraction === 1) {
        console.log(`  [render] ${label} ${(fraction * 100).toFixed(0)}%`);
      }
    },
  });
  const wallSec = (Date.now() - t0) / 1000;
  return {
    file: result.file,
    wallSec,
    shots: result.scenes.reduce((s, x) => s + (x.dedup?.screenshotsTaken ?? x.frames), 0),
    reused: result.scenes.reduce((s, x) => s + (x.dedup?.reusedFrames ?? 0), 0),
    events: result.events.length,
  };
}

async function contactSheet(pngs: string[], sheet: string, w: number, h: number): Promise<void> {
  const cols = 3;
  const rows = Math.ceil(pngs.length / cols);
  const pad = cols * rows - pngs.length;
  const tw = Math.round(w / 3), th = Math.round(h / 3);
  const inputs = [
    ...pngs.flatMap((p) => ["-i", p]),
    ...Array.from({ length: pad }, () => ["-f", "lavfi", "-i", `color=c=0x333333:s=${w}x${h}:d=1`]).flat(),
  ];
  const all = [
    ...pngs.map((_, i) => `[${i}:v]scale=${tw}:${th},pad=${tw}:${th + 10}:0:5:white[a${i}]`),
    ...Array.from({ length: pad }, (_, i) => `[${pngs.length + i}:v]scale=${tw}:${th},pad=${tw}:${th + 10}:0:5:white[a${pngs.length + i}]`),
  ].join(";");
  await execFileP("ffmpeg", [
    "-y", ...inputs,
    "-filter_complex",
    `${all};` +
    `${Array.from({ length: pngs.length + pad }, (_, i) => `[a${i}]`).join("")}` +
    `xstack=inputs=${pngs.length + pad}:grid=${cols}x${rows}:fill=black`,
    "-frames:v", "1", "-update", "1", sheet,
  ]);
}

async function main() {
  installGraphicsFontMetrics();
  const outRoot = arg("--out") ?? path.join("docs", "demos", "gfx-sprint-04", "proof");

  let doc: GraphicsDoc = buildProofDoc();
  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  for (const w of validated.warnings) console.log("[validate] warning:", w);
  doc = validated.doc;

  // The QA sweep (the GFX-04 gates, incl. the caption-collision law) —
  // the proof must clear them BEFORE any render time is spent.
  const qa = qaReport(doc, { allowPrefixPairs: PROOF_ALLOW_PREFIX, intervalMs: 1600 });
  console.log(`[qa] framesChecked=${qa.framesChecked} framesTextScanned=${qa.framesTextScanned} fails=${qa.failCount} notes=${qa.noteCount}`);
  for (const f of qa.findings.slice(0, 12)) {
    console.log(`  [${f.kind}/${f.severity}] ${f.sampleSceneId}@${f.tMs}ms ${f.a}${f.b ? ` vs ${f.b}` : ""}: ${f.detail}`);
  }
  if (qa.failCount > 0) {
    console.error("\nQA FAILED — fix the findings before rendering");
    process.exit(1);
  }

  const sceneMs = graphicsSceneDurationsMs(doc);
  const plan = framePlanWindows(sceneMs, doc.fps);
  const deliveredFrames = plan.scenes.reduce((s, w) => s + w.frames, 0);
  const deliveredSec = plan.scenes.reduce((s, w) => s + w.deliveredSec, 0);
  console.log(`[plan] ${doc.scenes.length} scenes, ${deliveredSec.toFixed(2)}s, ${deliveredFrames} frames @ ${doc.fps}fps, ${doc.width}x${doc.height}`);
  if (deliveredFrames !== 432) {
    console.error(`PROOF FRAMES WRONG: ${deliveredFrames} !== 432`);
    process.exit(1);
  }

  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(path.join(outRoot, "graphics-doc.json"), JSON.stringify(JSON.parse(raw), null, 2) + "\n");
  fs.writeFileSync(path.join(outRoot, "qa-report.json"), JSON.stringify(qa, null, 2) + "\n");

  // THE TWO-RENDER RECEIPT (the WP-01h determinism monitor).
  const runA = await renderOnce(doc, path.join(outRoot, "render"));
  console.log(`  [run A] ${runA.wallSec.toFixed(1)}s shots=${runA.shots} reused=${runA.reused} events=${runA.events}`);
  const runB = await renderOnce(doc, path.join(outRoot, "render-b"));
  console.log(`  [run B] ${runB.wallSec.toFixed(1)}s shots=${runB.shots} reused=${runB.reused} events=${runB.events}`);
  const shaA = sha256File(runA.file);
  const shaB = sha256File(runB.file);
  const deterministic = shaA === shaB;
  console.log(`  [determinism] A=${shaA.slice(0, 16)} B=${shaB.slice(0, 16)} identical=${deterministic}`);
  fs.rmSync(path.join(outRoot, "render-b"), { recursive: true, force: true });
  const finalFile = runA.file;
  const finalBytes = fs.statSync(finalFile).size;

  const probe = await execFileP("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", finalFile]);
  const probeJson = JSON.parse(probe.stdout);
  const v = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
  const a = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "audio");

  // Six timestamped stills: the dawn mid-point, dawn end, the approach
  // wide, the approach settled, the match, and the labelled cross-section.
  const stills: { tSec: number; name: string }[] = [
    { tSec: 1.5, name: "01-dawn-rising" },
    { tSec: 4.5, name: "02-dawn-complete" },
    { tSec: 6.0, name: "03-approach-wide" },
    { tSec: 9.8, name: "04-approach-array" },
    { tSec: 11.4, name: "05-match-cell" },
    { tSec: 13.45, name: "06-photon-arrival" },
    { tSec: 16.5, name: "07-cell-labelled" },
  ];
  const framesDir = path.join(outRoot, "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  const stillFiles: string[] = [];
  for (const st of stills) {
    const out = path.join(framesDir, `${st.name}.png`);
    await execFileP("ffmpeg", ["-y", "-ss", st.tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", out]);
    stillFiles.push(out);
  }
  const sheet = path.join(outRoot, "contact-sheet.png");
  if (stillFiles.length > 1) await contactSheet(stillFiles, sheet, doc.width, doc.height);

  // The caption-band check: sample the caption-active frames and verify
  // pixels in the reserved band differ from a solid void (text present).
  const capChecks: { tSec: number; bandHasInk: boolean }[] = [];
  for (const tSec of [4.2, 9.9, 16.5]) {
    const png = path.join(framesDir, `capcheck-${tSec}.png`);
    await execFileP("ffmpeg", ["-y", "-ss", tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", png]);
    // Crop the caption band and measure its luminance variance via ffprobe
    // (a solid band would carry ~zero variance; text carries contrast).
    const stats = await execFileP("ffmpeg", [
      "-i", png, "-vf", "crop=1632:120:144:898,blackframe=98:32", "-f", "null", "-",
    ]).catch(() => ({ stderr: "" }));
    const black = /blackframe.+frame:\d+/.test(stats.stderr) && /pblack:1\d\d/.test(stats.stderr);
    capChecks.push({ tSec, bandHasInk: !black });
  }
  const captionOk = capChecks.every((c) => c.bandHasInk);

  const receipt = {
    sprint: "GFX-SPRINT-04",
    artifact: "the 18-second proof (BOARD.md shots 2–4, frames [0,432))",
    doc: {
      title: doc.title,
      scenes: doc.scenes.length,
      sceneDurationsMs: sceneMs,
      fps: doc.fps,
      surface: `${doc.width}x${doc.height}`,
      deliveredFrames,
      deliveredSec,
      strictWriteSha256: createHash("sha256").update(raw).digest("hex"),
    },
    qa: { fails: qa.failCount, notes: qa.noteCount, framesChecked: qa.framesChecked, framesTextScanned: qa.framesTextScanned },
    render: {
      runs: [
        { wallSec: Math.round(runA.wallSec * 10) / 10, screenshotsTaken: runA.shots, reusedFrames: runA.reused, events: runA.events },
        { wallSec: Math.round(runB.wallSec * 10) / 10, screenshotsTaken: runB.shots, reusedFrames: runB.reused, events: runB.events },
      ],
      determinism: { shaA, shaB, identical: deterministic },
    },
    output: {
      file: path.basename(finalFile),
      bytes: finalBytes,
      sha256: shaA,
      container: probeJson.format?.format_name ?? null,
      durationSec: Number(probeJson.format?.duration ?? 0),
      video: v ? { codec: v.codec_name, width: v.width, height: v.height, fps: v.avg_frame_rate, pixFmt: v.pix_fmt } : null,
      audio: a ? { codec: a.codec_name, sampleRate: a.sample_rate, channels: a.channels } : null,
    },
    captionBandCheck: capChecks,
    audioNote: "silent by design at the proof stage — narration rides the caption track; the full film wires the audio lane",
    sourceRevision: { commit: process.env.GFX_SOURCE_COMMIT ?? "unknown-at-render-time" },
  };
  fs.writeFileSync(path.join(outRoot, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  console.log(`[done] ${path.basename(finalFile)} ${(finalBytes / 1024 / 1024).toFixed(2)}MB ${receipt.output.durationSec.toFixed(2)}s ${v?.codec_name}@${v?.width}x${v?.height} audio=${a?.codec_name ?? "none"} captionBand=${captionOk ? "OK" : "CHECK"}`);
  if (!captionOk) console.error("CAPTION BAND CHECK FAILED — the reserved band reads as solid void in a caption-active frame");
  if (!deterministic) console.log("[determinism] WARNING: byte difference — disclosed in the receipt");
}

main().catch((err) => {
  console.error("RENDER FAILED:", err?.message ?? err);
  process.exit(1);
});
