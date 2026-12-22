#!/usr/bin/env node
// GFX-SPRINT-05 — the flagship render driver.
//
// Renders the 672-frame benchmark THROUGH the public compilation entry
// point (compileSolarFlagship), refuses on any error-class finding, then
// rides the PRODUCTION lane (renderGraphics): the two-run determinism
// receipt, the ffprobe container probe, the FIVE Phase-12 keyframes and
// the contact sheet.
//
//   node --import tsx scripts/gfx05-render.mts [--out DIR]
// ---------------------------------------------------------------------------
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
import { validateGraphicsDoc, writeGraphicsDoc, type GraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { compileSolarFlagship, buildSolarFlagship } from "../src/lib/ibismuh/graphics/authoring/benchmarks/solar-energy";

const execFileP = promisify(execFile);
const sha256File = (p: string): string => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

async function renderOnce(doc: GraphicsDoc, outDir: string): Promise<{ file: string; wallSec: number; shots: number; reused: number; events: number }> {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const t0 = Date.now();
  const result = await renderGraphics(doc, { outDir });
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
  const tw = Math.round(w / 3);
  const th = Math.round(h / 3);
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

async function main(): Promise<void> {
  installGraphicsFontMetrics();

  // 1. THE PUBLIC ENTRY POINT — the benchmark never builds a custom doc.
  const compilation = compileSolarFlagship();
  const q = compilation.qualityReport;
  const planErrors = q.planIssues.filter((i) => i.severity === "error");
  const compileIssueCount = q.compileIssues.reduce((n, c) => n + c.issues.length, 0);
  const criticalCreative = q.creativeFindings.filter((f) => f.severity === "error");
  console.log(`[compile] ${compilation.reproducibility.compilerVersion} planHash=${compilation.reproducibility.planHash}`);
  console.log(`[compile] planErrors=${planErrors.length} compileIssues=${compileIssueCount} docErrors=${q.docErrors.length} qa=${q.qaFindings.length} creative=${q.creativeFindings.length} (${criticalCreative.length} critical)`);
  for (const i of planErrors.slice(0, 10)) console.log(`  [plan/${i.code}] ${i.path}: ${i.message}`);
  for (const c of q.compileIssues) for (const i of c.issues) console.log(`  [compile/${i.code}] ${c.sceneId}: ${i.message}`);
  for (const e of q.docErrors.slice(0, 10)) console.log("  [doc]", e);
  for (const f of criticalCreative.slice(0, 10)) console.log(`  [creative/${f.code}] ${f.sceneId}: ${f.evidence}`);
  if (compilation.doc === null || planErrors.length > 0 || compileIssueCount > 0 || q.docErrors.length > 0 || criticalCreative.length > 0) {
    console.error("\nCOMPILATION REFUSED — fix the findings before rendering");
    process.exit(1);
  }
  let doc: GraphicsDoc = compilation.doc;
  console.log(`[anchors] ${JSON.stringify(q.continuityAnchors)}`);

  function arg(name: string): string | undefined {
    const i = process.argv.indexOf(name);
    return i >= 0 ? process.argv[i + 1] : undefined;
  }

  // 2. Strict write + re-validate (the serialization-loss check).
  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID after strict write:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  for (const w of validated.warnings) console.log("[validate] warning:", w);
  doc = validated.doc;
  fs.mkdirSync(outRoot(), { recursive: true });
  fs.writeFileSync(path.join(outRoot(), "graphics-doc.json"), JSON.stringify(JSON.parse(raw), null, 2) + "\n");
  fs.writeFileSync(path.join(outRoot(), "compilation-quality.json"), JSON.stringify({ ...q, reproducibility: compilation.reproducibility, assetManifest: compilation.assetManifest }, null, 2) + "\n");

  function outRoot(): string {
    const custom = arg("--out");
    return custom !== undefined ? custom : path.join("docs", "demos", "gfx-sprint-05", "flagship");
  }

  // 3. The visual-QA sweep (with the plan's DECLARED allowances).
  const allowances = buildSolarFlagship().plan.qaAllowPrefixPairs;
  const qa = qaReport(doc, {
    ...(allowances !== undefined ? { allowPrefixPairs: allowances } : {}),
    intervalMs: 1600,
  });
  console.log(`[qa] framesChecked=${qa.framesChecked} framesTextScanned=${qa.framesTextScanned} fails=${qa.failCount} notes=${qa.noteCount}`);
  const ordered = [...qa.findings].sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "fail" ? -1 : 1)).slice(0, 24);
  for (const f of ordered) {
    console.log(`  [${f.kind}/${f.severity}] ${f.sampleSceneId}@${f.tMs}ms ${f.a}${f.b ? ` vs ${f.b}` : ""}: ${f.detail}`);
  }
  fs.writeFileSync(path.join(outRoot(), "qa-report.json"), JSON.stringify(qa, null, 2) + "\n");
  if (qa.failCount > 0) {
    console.error("\nQA FAILED — fix the findings before rendering");
    process.exit(1);
  }

  // 4. The frame plan — the 672-frame law.
  const sceneMs = graphicsSceneDurationsMs(doc);
  const plan = framePlanWindows(sceneMs, doc.fps);
  const deliveredFrames = plan.scenes.reduce((s, w) => s + w.frames, 0);
  const deliveredSec = plan.scenes.reduce((s, w) => s + w.deliveredSec, 0);
  console.log(`[plan] ${doc.scenes.length} scenes, ${deliveredSec.toFixed(2)}s, ${deliveredFrames} frames @ ${doc.fps}fps, ${doc.width}x${doc.height}`);
  if (deliveredFrames !== 672) {
    console.error(`FRAME COUNT REFUSED: delivered ${deliveredFrames}, the benchmark law is exactly 672`);
    process.exit(1);
  }

  // 5. The two-run determinism receipt.
  const runA = await renderOnce(doc, path.join(outRoot(), "render"));
  console.log(`  [run A] ${runA.wallSec.toFixed(1)}s shots=${runA.shots} reused=${runA.reused} events=${runA.events}`);
  const runB = await renderOnce(doc, path.join(outRoot(), "render-b"));
  console.log(`  [run B] ${runB.wallSec.toFixed(1)}s shots=${runB.shots} reused=${runB.reused} events=${runB.events}`);
  const shaA = sha256File(runA.file);
  const shaB = sha256File(runB.file);
  const deterministic = shaA === shaB;
  console.log(`  [determinism] A=${shaA.slice(0, 16)} B=${shaB.slice(0, 16)} identical=${deterministic}`);
  fs.rmSync(path.join(outRoot(), "render-b"), { recursive: true, force: true });
  const finalFile = runA.file;
  const finalBytes = fs.statSync(finalFile).size;

  const probe = await execFileP("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", finalFile]);
  const probeJson = JSON.parse(probe.stdout) as { streams?: { codec_type: string; codec_name?: string; width?: number; height?: number; avg_frame_rate?: string; pix_fmt?: string; sample_rate?: number; channels?: number }[]; format?: { format_name?: string; duration?: string } };
  const v = (probeJson.streams ?? []).find((s) => s.codec_type === "video");
  const a = (probeJson.streams ?? []).find((s) => s.codec_type === "audio");

  // 6. The FIVE Phase-12 keyframes + the contact sheet.
  const framesDir = path.join(outRoot(), "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  const stills = [
    { tSec: 3.5, name: "kf-1-environment" },
    { tSec: 7.0, name: "kf-2-roof-closeup" },
    { tSec: 11.0, name: "kf-3-pv-cutaway" },
    { tSec: 19.0, name: "kf-4-conversion" },
    { tSec: 27.5, name: "kf-5-resolution" },
  ];
  const stillFiles: string[] = [];
  for (const st of stills) {
    const out = path.join(framesDir, `${st.name}.png`);
    await execFileP("ffmpeg", ["-y", "-ss", st.tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", out]);
    stillFiles.push(out);
  }
  const sheet = path.join(outRoot(), "contact-sheet.png");
  await contactSheet(stillFiles, sheet, doc.width, doc.height);

  const receipt = {
    sprint: "GFX-SPRINT-05",
    program: "flagship",
    topic: "How sunlight becomes electricity — the 28-second, 672-frame benchmark through the visual authoring compiler",
    compilation: {
      compilerVersion: compilation.reproducibility.compilerVersion,
      planHash: compilation.reproducibility.planHash,
      styleHash: compilation.reproducibility.styleHash,
      registryFingerprint: compilation.reproducibility.registryFingerprint,
      assetCount: compilation.assetManifest.length,
      quality: {
        planErrors: planErrors.length,
        compileIssues: compileIssueCount,
        docErrors: q.docErrors.length,
        docWarnings: q.docWarnings.length,
        qaFindings: q.qaFindings.length,
        creativeFindings: q.creativeFindings.length,
        continuityAnchors: q.continuityAnchors,
      },
    },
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
    audioNote: "silent render — audio is outside this visual sprint (the disclosed production limitation)",
    sourceRevision: { commit: process.env.GFX_SOURCE_COMMIT ?? "unknown-at-render-time" },
  };
  fs.writeFileSync(path.join(outRoot(), "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(`[done] ${path.basename(finalFile)} ${(finalBytes / 1024 / 1024).toFixed(2)}MB ${receipt.output.durationSec.toFixed(2)}s ${v?.codec_name}@${v?.width}x${v?.height} audio=${a?.codec_name ?? "none"}`);
}

main().catch((err) => {
  console.error("RENDER FAILED:", err instanceof Error ? err.message : err);
  process.exit(1);
});
