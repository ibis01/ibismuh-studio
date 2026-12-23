// GFX-SPRINT-01 — the benchmark render driver.
//
// Validates the solar doc, renders it through the PRODUCTION renderer
// (renderGraphics — chromium rasterize + ffmpeg encode, the same lane the
// app's video jobs use), probes the artifact, extracts representative
// frames, and writes a receipt + checksums. No second renderer exists.
//
// Modes:
//   --max-scenes N    fixture: only the first N scenes (fast pipeline check)
//   --scenes id,id    fixture: explicit scene ids
//   --step 2          look-rate lever (half-rate look, labelled non-reviewable)
//   --resume          resume an interrupted render (fingerprint-checked)
//   --style NAME      baseline | editorial | cinematic-tech | illustrated
//   --out DIR         output root (default docs/demos/gfx-sprint-01/<style>)
//
// Run: node --import tsx scripts/gfx-sprint-render.mts [--max-scenes 2]
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";
import { framePlanWindows } from "../src/lib/ibismuh/anim/clock";
import {
  validateGraphicsDoc, writeGraphicsDoc, type GraphicsDoc,
} from "../src/lib/ibismuh/graphics/types";
import { buildSolarDoc } from "./gfx-sprint-solar-doc";

const execFileP = promisify(execFile);

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function hasFlag(name: string): boolean {
  return process.argv.includes(name);
}

async function main() {
  const style = arg("--style") ?? "baseline";
  const outRoot = arg("--out") ?? path.join("docs", "demos", "gfx-sprint-01", style);
  const outDir = path.join(outRoot, "render");
  const maxScenes = arg("--max-scenes") ? Number(arg("--max-scenes")) : undefined;
  const scenesArg = arg("--scenes");
  const frameStep = arg("--step") === "2" ? 2 : 1;

  let doc: GraphicsDoc = buildSolarDoc({ style });
  if (maxScenes !== undefined) doc = { ...doc, scenes: doc.scenes.slice(0, maxScenes) };
  if (scenesArg) doc = { ...doc, scenes: doc.scenes.filter((s) => scenesArg.split(",").includes(s.id)) };
  if (doc.scenes.length === 0) throw new Error("no scenes selected");

  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  if (validated.warnings.length > 0) {
    console.log(`[validate] ${validated.warnings.length} warning(s):`);
    for (const w of validated.warnings) console.log("  -", w);
  }
  doc = validated.doc;

  const sceneMs = graphicsSceneDurationsMs(doc);
  const plan = framePlanWindows(sceneMs, doc.fps);
  const deliveredFrames = plan.scenes.reduce((s, w) => s + w.frames, 0);
  const deliveredSec = plan.scenes.reduce((s, w) => s + w.deliveredSec, 0);
  console.log(`[plan] ${doc.scenes.length} scenes, ${deliveredSec.toFixed(2)}s, ${deliveredFrames} frames @ ${doc.fps}fps, step ${frameStep}`);

  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(path.join(outRoot, "graphics-doc.json"), JSON.stringify(JSON.parse(raw), null, 2) + "\n");

  const postOnly = hasFlag("--post-only");
  let finalFile: string;
  let result: Awaited<ReturnType<typeof renderGraphics>> | null = null;
  let wallSec = 0;
  if (postOnly) {
    finalFile = path.join(outDir, "final.mp4");
    if (!fs.existsSync(finalFile)) throw new Error("--post-only: no final.mp4 under " + outDir);
  } else {
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const t0 = Date.now();
    result = await renderGraphics(doc, {
      outDir,
      frameStep: frameStep === 2 ? 2 : undefined,
      resume: hasFlag("--resume"),
      onProgress: (label, fraction) => {
        if (Math.abs(fraction * 100 - Math.round(fraction * 100)) < 2 || fraction === 1) {
          console.log(`[render] ${label} ${(fraction * 100).toFixed(0)}%`);
        }
      },
    });
    wallSec = (Date.now() - t0) / 1000;
    finalFile = result.file;
  }
  const finalBytes = fs.statSync(finalFile).size;
  const sha256 = createHash("sha256").update(fs.readFileSync(finalFile)).digest("hex");

  // ---- probe (ffprobe) ----
  const probe = await execFileP("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", finalFile,
  ]);
  const probeJson = JSON.parse(probe.stdout);
  const v = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
  const a = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "audio");

  // ---- representative frames (one per scene, at 70% of the scene) ----
  const framesDir = path.join(outRoot, "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  let cursorMs = 0;
  const frameShots: { scene: string; tSec: number; file: string }[] = [];
  for (let i = 0; i < doc.scenes.length; i++) {
    const scene = doc.scenes[i];
    const sceneMsI = sceneMs[i];
    if (scene === undefined || sceneMsI === undefined) continue;
    const sceneId = result?.scenes[i]?.sceneId ?? scene.id;
    const tSec = (cursorMs + sceneMsI * 0.7) / 1000;
    const out = path.join(framesDir, `${String(i + 1).padStart(2, "0")}-${sceneId}.png`);
    await execFileP("ffmpeg", [
      "-y", "-ss", tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", out,
    ]);
    frameShots.push({ scene: sceneId, tSec: Math.round(tSec * 100) / 100, file: path.relative(outRoot, out) });
    cursorMs += sceneMsI;
  }

  // ---- contact sheet (4 cols) — one image to eyeball the whole film ----
  const sheet = path.join(outRoot, "contact-sheet.png");
  const pngs = frameShots.map((f) => path.join(outRoot, f.file)).filter((f) => fs.existsSync(f));
  const firstPng = pngs[0];
  if (pngs.length === 1 && firstPng !== undefined) {
    fs.copyFileSync(firstPng, sheet);
  } else if (pngs.length > 1) {
    // xstack's grid shorthand needs the inputs to FILL the grid — pad the
    // remainder with black color sources (the sheet is an eyechart, not an
    // artifact).
    const cols = 4;
    const rows = Math.ceil(pngs.length / cols);
    const pad = cols * rows - pngs.length;
    const inputs = [
      ...pngs.flatMap((p) => ["-i", p]),
      ...Array.from({ length: pad }, () => ["-f", "lavfi", "-i", "color=c=0x333333:s=1920x1080:d=1"]).flat(),
    ];
    const all = [...pngs.map((_, i) => `[${i}:v]scale=480:270,pad=480:280:0:5:white[a${i}]`),
      ...Array.from({ length: pad }, (_, i) => `[${pngs.length + i}:v]scale=480:270,pad=480:280:0:5:white[a${pngs.length + i}]`)].join(";");
    await execFileP("ffmpeg", [
      "-y", ...inputs,
      "-filter_complex",
      `${all};` +
      `${Array.from({ length: pngs.length + pad }, (_, i) => `[a${i}]`).join("")}` +
      `xstack=inputs=${pngs.length + pad}:grid=${cols}x${rows}:fill=black`,
      "-frames:v", "1", "-update", "1", sheet,
    ]);
  }

  // ---- receipt ----
  const receipt = {
    sprint: "GFX-SPRINT-01",
    postOnly,
    kind: maxScenes !== undefined || scenesArg ? "fixture" : frameStep === 2 ? "look" : "final",
    style,
    topic: "How Solar Energy Becomes Electricity",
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
    render: {
      wallSec: Math.round(wallSec * 10) / 10,
      screenshotsTaken: result?.scenes.reduce((s, x) => s + (x.dedup?.screenshotsTaken ?? x.frames), 0) ?? null,
      reusedFrames: result?.scenes.reduce((s, x) => s + (x.dedup?.reusedFrames ?? 0), 0) ?? null,
      scenes: (result?.scenes ?? []).map((s) => ({
        sceneId: s.sceneId, frames: s.frames, durationMs: s.durationMs,
        ...(s.dedup ? { dedup: s.dedup } : {}),
      })),
      events: result?.events.length ?? null,
    },
    output: {
      file: path.basename(finalFile),
      bytes: finalBytes,
      sha256,
      container: probeJson.format?.format_name ?? null,
      durationSec: Number(probeJson.format?.duration ?? 0),
      video: v ? { codec: v.codec_name, width: v.width, height: v.height, fps: v.avg_frame_rate, pixFmt: v.pix_fmt } : null,
      audio: a ? { codec: a.codec_name, sampleRate: a.sample_rate, channels: a.channels } : null,
    },
    representativeFrames: frameShots,
    sourceRevision: {
      note: "recorded by the driver at render time",
      commit: process.env.GFX_SOURCE_COMMIT ?? "unknown-at-render-time",
    },
  };
  fs.writeFileSync(path.join(outRoot, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  console.log(`[done] ${path.basename(finalFile)} ${(finalBytes / 1024 / 1024).toFixed(2)}MB ` +
    `${receipt.output.durationSec.toFixed(2)}s ${v?.codec_name}@${v?.width}x${v?.height} audio=${a?.codec_name ?? "none"} ` +
    `wall ${wallSec.toFixed(1)}s shots=${receipt.render.screenshotsTaken} reused=${receipt.render.reusedFrames}`);
  console.log(`[receipt] ${path.join(outRoot, "receipt.json")}`);
}

main().catch((err) => {
  console.error("RENDER FAILED:", err?.message ?? err);
  process.exit(1);
});
