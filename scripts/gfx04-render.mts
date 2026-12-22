// GFX-SPRINT-04 — the sprint render driver (generalized over the release
// programs). Renders through the PRODUCTION lane (renderGraphics), runs
// the QA sweep first, records the two-run determinism receipt, probes with
// ffprobe, extracts representative stills + the contact sheet.
//
//   node --import tsx scripts/gfx04-render.mts --program film [--out DIR]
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
import { buildFilm, FILM_ALLOW_PREFIX } from "./gfx04-film";
import { buildRain, RAIN_ALLOW, buildData, DATA_ALLOW, buildPostal, POSTAL_ALLOW } from "./gfx04-films2";
import { buildAspect, ASPECT_ALLOW } from "./gfx04-aspects";

const execFileP = promisify(execFile);
const sha256File = (p: string) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

type Program = { build: () => GraphicsDoc; allow: [string, string][]; topic: string; stills: { tSec: number; name: string }[] };

const PROGRAMS: Record<string, Program> = {
  rain: {
    build: buildRain,
    allow: RAIN_ALLOW,
    topic: "How Rain Forms — the corrected benchmark (4 beats: 10/10/10/12s)",
    stills: [
      { tSec: 6.0, name: "01-sea-vapor" },
      { tSec: 16.0, name: "02-cloud" },
      { tSec: 27.0, name: "03-rain-field" },
      { tSec: 38.0, name: "04-runoff" },
    ],
  },
  data: {
    build: buildData,
    allow: DATA_ALLOW,
    topic: "One household, one sunny day — the editorial data film (4 × 12s)",
    stills: [
      { tSec: 8.0, name: "01-generation" },
      { tSec: 20.0, name: "02-comparison" },
      { tSec: 32.0, name: "03-storage-export" },
      { tSec: 45.0, name: "04-reconciled" },
    ],
  },
  postal: {
    build: buildPostal,
    allow: POSTAL_ALLOW,
    topic: "How a letter reaches your door — six ten-second beats",
    stills: [
      { tSec: 5.0, name: "01-writing" },
      { tSec: 15.0, name: "02-sealing" },
      { tSec: 25.0, name: "03-collection" },
      { tSec: 35.0, name: "04-sorting" },
      { tSec: 45.0, name: "05-transport" },
      { tSec: 55.0, name: "06-delivery" },
    ],
  },
  portrait: {
    build: () => buildAspect("portrait"),
    allow: ASPECT_ALLOW,
    topic: "The 9:16 portrait recomposition of the flagship arc (genuine re-solve)",
    stills: [
      { tSec: 2.5, name: "01-night" },
      { tSec: 7.5, name: "02-dawn" },
      { tSec: 12.5, name: "03-cell" },
      { tSec: 17.5, name: "04-inverter" },
      { tSec: 22.5, name: "05-household" },
      { tSec: 27.5, name: "06-night-recap" },
    ],
  },
  square: {
    build: () => buildAspect("square"),
    allow: ASPECT_ALLOW,
    topic: "The 1:1 square recomposition of the flagship arc (genuine re-solve)",
    stills: [
      { tSec: 2.5, name: "01-night" },
      { tSec: 7.5, name: "02-dawn" },
      { tSec: 12.5, name: "03-cell" },
      { tSec: 17.5, name: "04-inverter" },
      { tSec: 22.5, name: "05-household" },
      { tSec: 27.5, name: "06-night-recap" },
    ],
  },
  film: {
    build: buildFilm,
    allow: FILM_ALLOW_PREFIX,
    topic: "Where sunlight goes after dark — the 84-second flagship (10 scenes)",
    stills: [
      { tSec: 0.8, name: "01-night-window" },
      { tSec: 5.5, name: "02-night-street" },
      { tSec: 10.6, name: "03-dawn" },
      { tSec: 15.6, name: "04-approach" },
      { tSec: 20.5, name: "05-cell" },
      { tSec: 31.5, name: "06-field-dc-pulled" },
      { tSec: 38.5, name: "07-inverter" },
      { tSec: 48.5, name: "08-household" },
      { tSec: 58.0, name: "09-battery" },
      { tSec: 68.0, name: "10-night-battery" },
      { tSec: 79.0, name: "11-recap" },
    ],
  },
};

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
  installGraphicsFontMetrics();
  const program = arg("--program") ?? "film";
  const spec = PROGRAMS[program];
  if (spec === undefined) throw new Error(`unknown program "${program}"`);
  const outRoot = arg("--out") ?? path.join("docs", "demos", "gfx-sprint-04", program);

  let doc: GraphicsDoc = spec.build();
  const raw = writeGraphicsDoc(doc);
  const validated = validateGraphicsDoc(JSON.parse(raw));
  if (validated.doc === null) {
    console.error("DOC INVALID:\n" + validated.errors.join("\n"));
    process.exit(1);
  }
  for (const w of validated.warnings) console.log("[validate] warning:", w);
  doc = validated.doc;

  const qa = qaReport(doc, { allowPrefixPairs: spec.allow, intervalMs: 1600 });
  console.log(`[qa] framesChecked=${qa.framesChecked} framesTextScanned=${qa.framesTextScanned} fails=${qa.failCount} notes=${qa.noteCount}`);
  const ordered = [...qa.findings].sort((x, y) => (x.severity === y.severity ? 0 : x.severity === "fail" ? -1 : 1)).slice(0, 24);
  for (const f of ordered) {
    console.log(`  [${f.kind}/${f.severity}] ${f.sampleSceneId}@${f.tMs}ms ${f.a}${f.b ? ` vs ${f.b}` : ""}: ${f.detail}`);
  }
  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(path.join(outRoot, "qa-report.json"), JSON.stringify(qa, null, 2) + "\n");
  if (qa.failCount > 0) {
    console.error("\nQA FAILED — fix the findings before rendering");
    process.exit(1);
  }

  const sceneMs = graphicsSceneDurationsMs(doc);
  const plan = framePlanWindows(sceneMs, doc.fps);
  const deliveredFrames = plan.scenes.reduce((s, w) => s + w.frames, 0);
  const deliveredSec = plan.scenes.reduce((s, w) => s + w.deliveredSec, 0);
  console.log(`[plan] ${doc.scenes.length} scenes, ${deliveredSec.toFixed(2)}s, ${deliveredFrames} frames @ ${doc.fps}fps, ${doc.width}x${doc.height}`);

  fs.mkdirSync(outRoot, { recursive: true });
  fs.writeFileSync(path.join(outRoot, "graphics-doc.json"), JSON.stringify(JSON.parse(raw), null, 2) + "\n");
  fs.writeFileSync(path.join(outRoot, "qa-report.json"), JSON.stringify(qa, null, 2) + "\n");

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

  const framesDir = path.join(outRoot, "frames");
  fs.mkdirSync(framesDir, { recursive: true });
  const stillFiles: string[] = [];
  for (const st of spec.stills) {
    const out = path.join(framesDir, `${st.name}.png`);
    await execFileP("ffmpeg", ["-y", "-ss", st.tSec.toFixed(3), "-i", finalFile, "-frames:v", "1", out]);
    stillFiles.push(out);
  }
  const sheet = path.join(outRoot, "contact-sheet.png");
  if (stillFiles.length > 1) await contactSheet(stillFiles, sheet, doc.width, doc.height);

  const receipt = {
    sprint: "GFX-SPRINT-04",
    program,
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
    audioNote: "silent render — no approved TTS provider in the sandbox; narration rides the caption track + subtitle files (the honesty law)",
    sourceRevision: { commit: process.env.GFX_SOURCE_COMMIT ?? "unknown-at-render-time" },
  };
  fs.writeFileSync(path.join(outRoot, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(`[done] ${path.basename(finalFile)} ${(finalBytes / 1024 / 1024).toFixed(2)}MB ${receipt.output.durationSec.toFixed(2)}s ${v?.codec_name}@${v?.width}x${v?.height} audio=${a?.codec_name ?? "none"}`);
}

main().catch((err) => {
  console.error("RENDER FAILED:", err?.message ?? err);
  process.exit(1);
});
