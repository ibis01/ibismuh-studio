// GFX-SPRINT-03 — the PRE-RENDER QA sweep + the benchmark render driver in
// one file? No — this file is the render driver (generalized over all six
// programs). Renders through the PRODUCTION lane (renderGraphics —
// chromium rasterize + ffmpeg encode, the same lane the app's video jobs
// use; no second renderer exists), probes with ffprobe, extracts
// representative frames, builds a contact sheet, writes a receipt +
// strict-write doc + checksums. The TWO-RENDER receipt: every program is
// rendered TWICE and the two finals' SHA-256s recorded (the WP-01h
// determinism monitor — identical is expected at the pinned tree; any
// difference is disclosed, never masked).
//
//   --film a|b|c|portrait|square|rain
//   --out DIR   (default docs/demos/gfx-sprint-03/<film>)
//
// Run: node --import tsx scripts/gfx-sprint03-render.mts --film a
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
import { buildFilmA, buildFilmB } from "./gfx-sprint03-films";
import { buildFilmC, buildFilmPortrait, buildFilmSquare, buildFilmRain } from "./gfx-sprint03-films2";

const execFileP = promisify(execFile);
const sha256File = (p: string) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const FILMS: Record<string, { build: () => GraphicsDoc; topic: string }> = {
  a: { build: buildFilmA, topic: "How Solar Energy Powers Your Home (cinematic technology)" },
  b: { build: buildFilmB, topic: "Understanding Household Solar Energy (editorial, illustrative data)" },
  c: { build: buildFilmC, topic: "How a Letter Reaches Your Door (illustrated educational)" },
  portrait: { build: buildFilmPortrait, topic: "Solar Energy — 9:16 portrait program (independent composition)" },
  square: { build: buildFilmSquare, topic: "Solar Energy — 1:1 square program (independent composition)" },
  rain: { build: buildFilmRain, topic: "How Rain Forms — unseen subject through the same engine" },
};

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
  const cols = 4;
  const rows = Math.ceil(pngs.length / cols);
  const pad = cols * rows - pngs.length;
  const tw = Math.round(w / 4), th = Math.round(h / 4);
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
  const film = arg("--film") ?? "a";
  const spec = FILMS[film];
  if (spec === undefined) throw new Error(`unknown film "${film}" (a|b|c|portrait|square|rain)`);
  const outRoot = arg("--out") ?? path.join("docs", "demos", "gfx-sprint-03", `film-${film}`);

  let doc: GraphicsDoc = spec.build();
  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  for (const w of validated.warnings) console.log("[validate] warning:", w);
  doc = validated.doc;

  const sceneMs = graphicsSceneDurationsMs(doc);
  const plan = framePlanWindows(sceneMs, doc.fps);
  const deliveredFrames = plan.scenes.reduce((s, w) => s + w.frames, 0);
  const deliveredSec = plan.scenes.reduce((s, w) => s + w.deliveredSec, 0);
  console.log(`[plan] ${doc.scenes.length} scenes, ${deliveredSec.toFixed(2)}s, ${deliveredFrames} frames @ ${doc.fps}fps, ${doc.width}x${doc.height}`);

  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(path.join(outRoot, "graphics-doc.json"), JSON.stringify(JSON.parse(raw), null, 2) + "\n");

  // THE TWO-RENDER RECEIPT (the WP-01h determinism monitor).
  const runA = await renderOnce(doc, path.join(outRoot, "render"));
  console.log(`  [run A] ${runA.wallSec.toFixed(1)}s shots=${runA.shots} reused=${runA.reused} events=${runA.events}`);
  const runB = await renderOnce(doc, path.join(outRoot, "render-b"));
  console.log(`  [run B] ${runB.wallSec.toFixed(1)}s shots=${runB.shots} reused=${runB.reused} events=${runB.events}`);
  const shaA = sha256File(runA.file);
  const shaB = sha256File(runB.file);
  const deterministic = shaA === shaB;
  console.log(`  [determinism] A=${shaA.slice(0, 16)} B=${shaB.slice(0, 16)} identical=${deterministic}`);
  if (!deterministic) {
    console.log("  [determinism] WARNING: byte difference — disclosed in the receipt (the raster AA residual)");
  }
  // Remove the duplicate run's media (keep the evidence hash in the receipt).
  fs.rmSync(path.join(outRoot, "render-b"), { recursive: true, force: true });
  const finalFile = runA.file;
  const finalBytes = fs.statSync(finalFile).size;

  const probe = await execFileP("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", finalFile]);
  const probeJson = JSON.parse(probe.stdout);
  const v = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
  const a = (probeJson.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "audio");

  // Representative frames (one per scene at 70% of its clock).
  const framesDir = path.join(outRoot, "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  let cursorMs = 0;
  const frameShots: { scene: string; tSec: number; file: string }[] = [];
  for (let i = 0; i < doc.scenes.length; i++) {
    const scene = doc.scenes[i];
    const sceneMsI = sceneMs[i];
    if (scene === undefined || sceneMsI === undefined) continue;
    const tSec = (cursorMs + sceneMsI * 0.7) / 1000;
    const out = path.join(framesDir, `${String(i + 1).padStart(2, "0")}-${scene.id}.png`);
    await execFileP("ffmpeg", ["-y", "-ss", tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", out]);
    frameShots.push({ scene: scene.id, tSec: Math.round(tSec * 100) / 100, file: path.relative(outRoot, out) });
    cursorMs += sceneMsI;
  }
  const sheet = path.join(outRoot, "contact-sheet.png");
  const pngs = frameShots.map((f) => path.join(outRoot, f.file)).filter((f) => fs.existsSync(f));
  if (pngs.length > 1) await contactSheet(pngs, sheet, doc.width, doc.height);
  else if (pngs.length === 1) fs.copyFileSync(pngs[0], sheet);

  const receipt = {
    sprint: "GFX-SPRINT-03",
    film,
    topic: spec.topic,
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
    audioNote: "no narration audio rendered — no approved voice provider in the sandbox; narration copy rides the doc and timing is declared, not fabricated (the honesty law)",
    representativeFrames: frameShots,
    sourceRevision: { note: "recorded by the driver at render time", commit: process.env.GFX_SOURCE_COMMIT ?? "unknown-at-render-time" },
  };
  fs.writeFileSync(path.join(outRoot, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  console.log(`[done] ${path.basename(finalFile)} ${(finalBytes / 1024 / 1024).toFixed(2)}MB ${receipt.output.durationSec.toFixed(2)}s ${v?.codec_name}@${v?.width}x${v?.height} audio=${a?.codec_name ?? "none"}`);
  console.log(`[receipt] ${path.join(outRoot, "receipt.json")}`);
}

main().catch((err) => {
  console.error("RENDER FAILED:", err?.message ?? err);
  process.exit(1);
});
