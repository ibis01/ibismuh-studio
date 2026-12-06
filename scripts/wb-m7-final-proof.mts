#!/usr/bin/env node
/**
 * WB-M7 — the master plan's Phase 7 FINAL EVIDENCE: one representative
 * whiteboard video through the REAL product pipeline, verified — never
 * assumed.
 *
 *   story scenes (5 beats hitting the director's lanes)
 *   → scaffoldWhiteboardProject  (the native planner seam — zero AI, free)
 *   → validateWhiteboardProject  (the engine gate)
 *   → REAL TTS per scene         (the house aiCall/budget seam; idempotent)
 *   → renderWhiteboard           (chromium + ffmpeg; asrAnchors:true — the
 *                                 production invocation; the synthesized
 *                                 drone bed — no licensing question)
 *   → QC receipts, measured:
 *       · streams (video+audio), resolution, aspect, fps
 *       · frame integrity (nb_frames = Σ scene frames)
 *       · the engine's tail law (rendered = voMs + 350 ± 1 frame)
 *       · the MEASURED delivery loudness — integrated LUFS inside
 *         LUFS_PASS_WINDOW and true peak ≤ −1 dBTP (verified, not assumed)
 *       · black-frame detection (no dead board runs ≥ 0.5s)
 *       · A–V duration drift
 *       · the house runQcReport battery (expectedCuts null — blind by modality)
 *   → validation/wb-m7/final-proof.json (the evidence artifact)
 *
 * Exit codes: 0 PASS · 1 FAIL (receipts say why) · 2 plan invalid ·
 * 3 TTS pool blocked (429-class; defer — never hammer).
 *
 * `--synthetic-vo` — the S76/E10 honesty precedent: when the shared TTS
 * pool is 429-blocked, the proof may run on SYNTHETIC narration-slot WAVs
 * (speech-band modulated tones sized to the house narration estimate),
 * receipted as such — the whole audio chain (slot normalize → mix → bed
 * ducking → measure-then-normalize) stays REAL; only the voice is a tone.
 * The receipt says SYNTHETIC in every line that matters; a real-voice run
 * (no flag, idempotent vo/ cache) is the close-out.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { LUFS_PASS_WINDOW, measureLoudness } from "../src/lib/ibismuh/audiomix";
import { droneSource, musicProfileForNiche } from "../src/lib/ibismuh/render";
import { runQcReport } from "../src/lib/ibismuh/qc";
import { aiCall } from "../src/lib/ibismuh/budget";
import { ttsSynthesize } from "../src/lib/ibismuh/providers/tts";
import { getCapability } from "../src/lib/ibismuh/providers/settings";
import { estimateNarrationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { pcmToWav } from "../src/lib/ibismuh/wav";

const SYNTHETIC_VO = process.argv.includes("--synthetic-vo");

const execFileP = promisify(execFile);
const OUT_DIR = "validation/wb-m7";

// Five beats whose narration hits DIFFERENT director lanes (ensemble cast,
// emotion mark, honest counter) plus the title/close bookends — the same
// diversity discipline s67 pinned.
const SCENES = [
  { index: 1, title: "Opening", narration: "Every big idea starts as a small, stubborn question worth drawing out loud." },
  { index: 2, title: "The team", narration: "Imagine three friends building it together, sharing the work and celebrating every small win." },
  { index: 3, title: "The setback", narration: "Then the setback hits hard, the launch slips away, and the whole team feels the sting of doubt." },
  { index: 4, title: "The numbers", narration: "The numbers tell the truth: revenue doubles every single quarter the team keeps shipping weekly." },
  { index: 5, title: "The close", narration: "Start small, ship every week, and let the results speak for themselves in the end." },
];

interface ProbeStream {
  codec_type?: string;
  codec_name?: string;
  sample_rate?: string;
  nb_frames?: string;
  duration?: string;
  r_frame_rate?: string;
}

interface ProbeResult {
  streams?: ProbeStream[];
  format?: { duration?: string };
}

async function ffprobeJson(file: string): Promise<ProbeResult> {
  const { stdout } = await execFileP("ffprobe", [
    "-v", "error", "-print_format", "json", "-show_format", "-show_streams", file,
  ]);
  return JSON.parse(stdout);
}

/** Black-frame runs ≥ 0.5s (pix_th strict). Returns the raw report lines. */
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

async function speechBandSlotWav(narration: string, outPath: string): Promise<Buffer> {
  // The synthetic narration slot: a speech-band (300–3400 Hz) two-tone
  // carrier with a 4 Hz syllable-rate AM envelope, sized to the house
  // narration estimate — the E10 precedent's slot, receipted as synthetic.
  const ms = estimateNarrationMs(narration);
  const sampleRate = 48000;
  const samples = Math.round((ms / 1000) * sampleRate);
  const pcm = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const syllable = 0.55 + 0.45 * Math.sin(2 * Math.PI * 4 * t);
    const carrier =
      0.5 * Math.sin(2 * Math.PI * 440 * t) +
      0.35 * Math.sin(2 * Math.PI * 1240 * t) +
      0.15 * Math.sin(2 * Math.PI * 2600 * t);
    const attack = Math.min(1, t / 0.05, Math.max(0, ms / 1000 - t) / 0.05);
    const v = Math.round(26000 * syllable * carrier * attack);
    pcm.writeInt16LE(Math.max(-32768, Math.min(32767, v)), i * 2);
  }
  const wav = pcmToWav(pcm, sampleRate, 1, 16);
  fs.writeFileSync(outPath, wav);
  return wav;
}

async function main(): Promise<void> {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT_DIR, "vo"), { recursive: true });

  console.log("[1/6] scaffolding through the native planner (zero AI)…");
  const scaffolded = scaffoldWhiteboardProject({ scenes: SCENES, topic: "WB-M7 final proof" });
  const pickRows = scaffolded.scenes.map((s) => s.placements.map((pl) => pl.assetId).join("+"));
  console.log("      picks:", pickRows.join(" | "));
  const distinct = new Set(pickRows.flatMap((p) => p.split("+"))).size;
  if (distinct < 5) throw new Error(`rule-table diversity collapsed: ${distinct} distinct assets`);

  const lib = await loadLibrary();
  const { project: valid, errors } = validateWhiteboardProject(
    JSON.parse(JSON.stringify(scaffolded)),
    lib.libraryIndex,
  );
  if (errors.length) {
    console.log(`WB-M7: FAIL — plan invalid: ${errors.join("; ")}`);
    process.exit(2);
  }
  console.log(`      validated: ${valid.scenes.length} scenes, ${valid.width}×${valid.height} @ ${valid.fps}fps`);

  console.log(`[2/6] ${SYNTHETIC_VO ? "SYNTHETIC narration slots (the S76/E10 precedent — the TTS pool is deferred)" : "REAL TTS through the house budget seam"}…`);
  const cap = await getCapability("tts");
  console.log(`      active provider=${cap.provider} model=${cap.model || "(default)"} voice=jam speed=1.0`);
  const voFiles = new Map<string, { path: string; ms: number; bytes: number }>();
  for (const scene of valid.scenes) {
    const outPath = path.join(OUT_DIR, "vo", `scene-${scene.id}.wav`);
    let buf: Buffer;
    if (SYNTHETIC_VO) {
      buf = await speechBandSlotWav(scene.narration, outPath);
      console.log(`      [vo] ${scene.id}: SYNTHETIC ${buf.length} B`);
    } else if (fs.existsSync(outPath) && fs.statSync(outPath).size > 44) {
      buf = fs.readFileSync(outPath); // idempotent re-runs: zero TTS calls
      console.log(`      [tts] ${scene.id}: REUSED ${buf.length} bytes`);
    } else {
      try {
        buf = await aiCall(
          "tts",
          `wb-m7 final proof [${scene.id}]`,
          () => ttsSynthesize({ input: scene.narration, voice: "jam", speed: 1 }),
          { attempts: 2 },
        );
      } catch (e) {
        const msg = String((e as Error)?.message ?? e).slice(0, 200);
        console.log(`WB-M7: BLOCKED — TTS pool refused after house retries: ${msg}`);
        console.log("       defer to the next cycle; no hammering (S54 discipline).");
        process.exit(3);
      }
      fs.writeFileSync(outPath, buf);
    }
    const probed = await probeDurationSec(outPath);
    voFiles.set(scene.id, { path: outPath, ms: probed !== null ? Math.round(probed * 1000) : 0, bytes: buf.length });
    console.log(`      [vo] ${scene.id}: ${buf.length} B · ${voFiles.get(scene.id)?.ms} ms audio${SYNTHETIC_VO ? " (synthetic slot)" : ""}`);
  }

  console.log("[3/6] rendering through the REAL engine (anchors + synthesized bed)…");
  const profile = musicProfileForNiche("education");
  const bed = {
    kind: "drone" as const,
    source: droneSource(profile),
    lowpassHz: profile.lowpassHz,
    duckIntensity: "standard" as const,
    why: "WB-M7 proof bed (synthesized drone — no licensing question)",
  };
  const voMap = new Map([...voFiles.entries()].map(([id, v]) => [id, v.path]));
  const t0 = Date.now();
  const r = await renderWhiteboard(valid, {
    outDir: OUT_DIR,
    voFiles: voMap,
    asrAnchors: true, // the production invocation (video-jobs.ts:953)
    music: bed,
    onProgress: (label, frac) => {
      if (Math.round(frac * 100) % 25 === 0) console.log(`      [render] ${Math.round(frac * 100)}% ${label}`);
    },
  });
  const renderSec = (Date.now() - t0) / 1000;
  console.log(`      done in ${renderSec.toFixed(1)}s → ${r.file} (${fs.statSync(r.file).size} B)`);

  console.log("[4/6] measuring the artifacts (never assuming)…");
  const probe = await ffprobeJson(r.file);
  const video = (probe.streams ?? []).find((s) => s.codec_type === "video");
  const audio = (probe.streams ?? []).find((s) => s.codec_type === "audio");
  const formatDur = Number(probe.format?.duration ?? 0);
  const nbFrames = Number(video?.nb_frames ?? 0);
  const sumFrames = r.scenes.reduce((a, s) => a + s.frames, 0);
  const fpsNum = video?.r_frame_rate ?? "0/1";
  const [rn, rd] = fpsNum.split("/").map(Number);
  const fps = rd > 0 ? rn / rd : 0;
  const videoDur = Number(video?.duration ?? 0);
  const audioDur = Number(audio?.duration ?? 0);
  const avDriftSec = audio ? Math.abs(videoDur - audioDur) : Number.NaN;

  const loud = await measureLoudness(r.file);
  const black = await blackDetect(r.file);

  // The engine's tail law: rendered scene ms = vo ms + 350 ± 1 frame
  // (authored-free scaffolded scenes ride the derived clock).
  const frameMs = 1000 / valid.fps;
  const tailRows = valid.scenes.map((s, i) => {
    const renderedMs = Math.round((r.scenes[i].frames / valid.fps) * 1000);
    const voMs = voFiles.get(s.id)?.ms ?? 0;
    const delta = renderedMs - voMs - 350;
    return { id: s.id, renderedMs, voMs, delta, pass: Math.abs(delta) <= frameMs + 1 };
  });

  console.log("[5/6] the house QC battery (SRT cut lens, blind by modality)…");
  let cursorFrames = 0;
  const srt = valid.scenes.map((s, i) => {
    const startMs = Math.round((cursorFrames / valid.fps) * 1000);
    cursorFrames += r.scenes[i].frames;
    const endMs = Math.round((cursorFrames / valid.fps) * 1000) - 1;
    const f = (ms: number) =>
      `${String(Math.floor(ms / 3600000)).padStart(2, "0")}:${String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
    return `${i + 1}\n${f(startMs)} --> ${f(endMs)}\n${s.narration}\n`;
  });
  const srtPath = path.join(OUT_DIR, "scenes.srt");
  fs.writeFileSync(srtPath, srt.join("\n"));
  const qc = await runQcReport({
    mp4Path: r.file,
    videoDuration: formatDur,
    narrationSec: null,
    srtPath,
    expectedAspect: "16:9",
    expectedCuts: null,
  }).catch((e) => ({ error: String(e) }));
  const qcChecks = (qc as { checks?: { id?: string; status?: string; detail?: string }[] }).checks ?? [];
  const qcPass = qcChecks.filter((c) => c.status === "pass").length;
  const qcFail = qcChecks.filter((c) => c.status === "fail");

  // ---- the verdicts ----
  const aspectOk = valid.width / valid.height === 16 / 9;
  const fpsOk = Math.abs(fps - valid.fps) < 0.01;
  const framesOk = nbFrames === sumFrames;
  const audioOk = Boolean(audio);
  const lufsOk = loud !== null && loud.integratedLUFS >= LUFS_PASS_WINDOW[0] && loud.integratedLUFS <= LUFS_PASS_WINDOW[1];
  const tpOk = loud !== null && loud.truePeakDBTP <= -1.0;
  const blackOk = black.length === 0;
  const avOk = audio ? avDriftSec <= 0.5 : false;
  const tailOk = tailRows.every((t) => t.pass);
  const qcOk = qcChecks.length > 0 && qcFail.length === 0;
  const pass = audioOk && aspectOk && fpsOk && framesOk && lufsOk && tpOk && blackOk && avOk && tailOk && qcOk;

  console.log("\n===== WB-M7 FINAL-PROOF RECEIPT =====");
  console.log(`provider:        ${cap.provider} (model ${cap.model || "default"})`);
  for (const [id, v] of voFiles) console.log(`tts ${id}:   ${v.bytes} B · ${v.ms} ms`);
  console.log(`render:          ${renderSec.toFixed(1)}s · ${fs.statSync(r.file).size} B · ${formatDur.toFixed(2)}s · ${nbFrames} frames`);
  console.log(`video stream:    ${video?.codec_name ?? "MISSING"} · ${video ? `${video.nb_frames} frames` : ""} · ${fpsNum} fps ${fpsOk ? "(match)" : "(MISMATCH)"}`);
  console.log(`audio stream:    ${audioOk ? `${audio?.codec_name}, ${audio?.sample_rate} Hz` : "MISSING"}`);
  console.log(`aspect:          ${valid.width}×${valid.height} ${aspectOk ? "16:9 ok" : "MISMATCH"}`);
  console.log(`loudness:        ${loud ? `${loud.integratedLUFS.toFixed(1)} LUFS (window ${LUFS_PASS_WINDOW.join("…")}) ${lufsOk ? "ok" : "OUT"}` : "UNMEASURED"}`);
  console.log(`true peak:       ${loud ? `${loud.truePeakDBTP.toFixed(1)} dBTP ${tpOk ? "(≤ −1 ok)" : "OVER"}` : "UNMEASURED"}`);
  console.log(`A–V drift:       ${audio ? `${avDriftSec.toFixed(3)}s ${avOk ? "ok" : "DRIFT"}` : "n/a"}`);
  console.log(`black frames:    ${blackOk ? "none ≥ 0.5s" : black.join(" | ")}`);
  console.log(`frame integrity: ${framesOk ? "pass (nb_frames = Σ scene frames)" : `FAIL (${nbFrames} ≠ Σ ${sumFrames})`}`);
  for (const t of tailRows)
    console.log(`tail ${t.id}:  ${t.renderedMs} ms vs vo+350 ${t.voMs + 350} ms (Δ ${t.delta >= 0 ? "+" : ""}${t.delta} ms) ${t.pass ? "pass" : "FAIL"}`);
  console.log(`qc battery:      ${qcPass}/${qcChecks.length} pass${qcFail.length ? ` — failed: ${qcFail.map((c) => c.id).join(",")}` : ""}`);
  console.log(`WB-M7: ${pass ? "PASS" : "FAIL"} — real planner, ${SYNTHETIC_VO ? "SYNTHETIC voice slots" : "real voice"}, real engine, measured receipts.`);

  const evidence = {
    generatedAt: new Date().toISOString(),
    voiceMode: SYNTHETIC_VO ? "synthetic-slot" : "real-tts",
    project: { scenes: valid.scenes.length, width: valid.width, height: valid.height, fps: valid.fps },
    picks: pickRows,
    tts: { provider: cap.provider, model: cap.model ?? null, perScene: Object.fromEntries([...voFiles.entries()].map(([id, v]) => [id, v])) },
    render: { seconds: renderSec, bytes: fs.statSync(r.file).size, file: r.file },
    qc: {
      videoCodec: video?.codec_name ?? null,
      audioCodec: audio?.codec_name ?? null,
      formatDurationSec: formatDur,
      nbFrames,
      sumFrames,
      fps,
      aspectOk,
      fpsOk,
      framesOk,
      audioOk,
      loudness: loud ? { integratedLUFS: loud.integratedLUFS, truePeakDBTP: loud.truePeakDBTP, lra: loud.lra, window: LUFS_PASS_WINDOW, lufsOk, tpOk } : null,
      avDriftSec: audio ? avDriftSec : null,
      avOk,
      blackRuns: black,
      blackOk,
      tailRows,
      tailOk,
      houseQc: { pass: qcPass, total: qcChecks.length, failed: qcFail.map((c) => c.id), checks: qcChecks },
      verdict: pass ? "PASS" : "FAIL",
    },
  };
  fs.writeFileSync(path.join(OUT_DIR, "final-proof.json"), JSON.stringify(evidence, null, 2));
  console.log(`      evidence → ${path.join(OUT_DIR, "final-proof.json")}`);
  process.exit(pass ? 0 : 1);
}

main().catch((e) => {
  console.log(`WB-M7: FAIL — ${String((e as Error)?.message ?? e).slice(0, 300)}`);
  process.exit(1);
});
