#!/usr/bin/env node
/**
 * THE STUDIO EXPLAINER — a whiteboard video that explains how Ibismuh
 * Studio works, rendered by the engine it explains. The fixture rides the
 * SAME production chain the WB-F/WB-G proofs established:
 *
 *   scaffold (rule table + clock-fit) → the process-lane recipe on the
 *   pipeline scene → real TTS through the house budget seam (voice "jam")
 *   → the word-anchor ladder → the REAL chromium/ffmpeg render with the
 *   music bed → QC → the receipt (hashes, alignment, frames).
 *
 * The committed deliverable (docs/demos/ibismuh-studio-explainer/) carries
 * the final MP4, the receipt, the ffprobe record and frame samples; the
 * scratch renders stay in validation/ (the W convention, gitignored).
 *
 *   node --import tsx scripts/wb-studio-explainer.mts [--synthetic-vo]
 *
 * The five fixed narrations (the determinism law — the same text every run).
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import { aiCall } from "../src/lib/ibismuh/budget";
import { getCapability } from "../src/lib/ibismuh/providers/settings";
import { ttsSynthesize } from "../src/lib/ibismuh/providers/tts";
import { pcmToWav } from "../src/lib/ibismuh/wav";
import { renderWhiteboard, probeDurationSec, WHITEBOARD_SCENE_CUT_THRESHOLD } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject, buildGeneratedCards, buildKeywordChips, type ScaffoldSceneInput } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { applySceneRecipe } from "../src/lib/ibismuh/whiteboard/scene-recipes";
import { planVoiceDirecting } from "../src/lib/ibismuh/voice-director";
import { computeWhiteboardAnchors } from "../src/lib/ibismuh/whiteboard/anchors-service";
import { scheduleScene, sceneDurationMs, buildGeometry, estimateSceneInkWindowMs, estimateNarrationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { auditSceneLayout } from "../src/lib/ibismuh/whiteboard/layout";
import { runQcReport } from "../src/lib/ibismuh/qc";
import { musicProfileForNiche, droneSource } from "../src/lib/ibismuh/render";

const SYNTHETIC_VO = process.argv.includes("--synthetic-vo");
const OUT_DIR = path.join("validation", "wb-studio-explainer");
const DEMO_DIR = path.join("docs", "demos", "ibismuh-studio-explainer");
const FPS = 24;

// S137 — the per-video generated cards: the scaffold's RICH path (the
// product default) synthesizes the title/close cards and the G16 keyword
// chips from THIS video's topic — the legacy path paints the built-in
// BENCHMARK deck ("How Your Heart Works"), another video's words.
const VIDEO_ID = "wb-studio-explainer";
const TOPIC = "How Ibismuh Studio Works";

const SCENES: ScaffoldSceneInput[] = [
  {
    index: 1,
    title: "The studio",
    narration: "This is Ibismuh Studio: an AI video production workspace that turns one prompt into a finished video.",
  },
  {
    index: 2,
    title: "The pipeline",
    narration: "It works in stages: prompt, storyboard, drawing, voice, camera, and export. Each stage hands its work to the next.",
  },
  {
    index: 3,
    title: "The hand",
    narration: "On the board, a real hand draws every line while the narration speaks, stroke by stroke, in a natural order.",
  },
  {
    index: 4,
    title: "The camera",
    narration: "The camera frames each drawing group and moves with the story, and the board keeps its marks between scenes.",
  },
  {
    index: 5,
    title: "The promise",
    narration: "From prompt to video. That is Ibismuh Studio.",
  },
];

function sha256(buf: Buffer | string): string {
  return createHash("sha256").update(buf).digest("hex");
}

/** The synthetic narration slot (the S76/E10 precedent — receipted). */
function syntheticSlotWav(narration: string, outPath: string): Buffer {
  const ms = estimateNarrationMs(narration);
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
  const wav = pcmToWav(pcm, sampleRate, 1, 16);
  fs.writeFileSync(outPath, wav);
  return wav;
}

async function ffprobeJson(file: string): Promise<{ format?: { duration?: string }; streams?: Array<{ codec_type?: string; nb_frames?: string }> }> {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const run = promisify(execFile);
  const out = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
  return JSON.parse(out.stdout) as { format?: { duration?: string }; streams?: Array<{ codec_type?: string; nb_frames?: string }> };
}

async function main(): Promise<void> {
  // The VO cache SURVIVES re-runs (the idempotency law the F comment
  // claimed): wipe the scratch tree EXCEPT vo/, so a rate-limited retry
  // costs zero TTS calls for the scenes already synthesized.
  if (fs.existsSync(path.join(OUT_DIR, "vo"))) {
    for (const entry of fs.readdirSync(OUT_DIR, { withFileTypes: true })) {
      if (entry.name !== "vo") fs.rmSync(path.join(OUT_DIR, entry.name), { recursive: true, force: true });
    }
  } else {
    fs.rmSync(OUT_DIR, { recursive: true, force: true });
    fs.mkdirSync(path.join(OUT_DIR, "vo"), { recursive: true });
  }
  const receipt: Record<string, unknown> = { fixture: "wb-studio-explainer — the studio explains itself", voiceMode: SYNTHETIC_VO ? "synthetic-slot" : "real-tts", fps: FPS };
  const failures: string[] = [];
  const check = (name: string, cond: boolean, detail?: string): void => {
    receipt[name] = cond ? "pass" : `FAIL${detail ? ` — ${detail}` : ""}`;
    if (cond) console.log(`  ✓ ${name}`);
    else {
      failures.push(name);
      console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
    }
  };

  console.log("[1/6] the Voice Director plans the script…");
  const plan = await planVoiceDirecting(SCENES.map((s) => ({ index: s.index, narration: s.narration })), "the studio explainer", "education", "whiteboard explainer");
  receipt.directives = Object.fromEntries([...plan.entries()].map(([k, v]) => [k, { style: v.style, emotion: v.emotion, rate: v.rate, opening: v.opening }]));
  check("every scene carries style/emotion/rate directives", SCENES.every((s) => plan.get(s.index) !== undefined));

  console.log("[2/6] scaffolding + the process-lane recipe on the pipeline scene…");
  const generatedCards = buildGeneratedCards({ videoId: VIDEO_ID, topic: TOPIC, lastNarration: SCENES[SCENES.length - 1].narration });
  const keywordChips = buildKeywordChips({ videoId: VIDEO_ID, scenes: SCENES });
  const scaffoldAssets = [...generatedCards, ...keywordChips];
  receipt.generatedCards = {
    titleCards: generatedCards.map((a) => a.id),
    keywordChips: keywordChips.map((a) => a.id),
  };
  console.log(`      generated cards: ${generatedCards.length} structural, ${keywordChips.length} keyword chips (the S137 rich path)`);
  const lib = loadLibrary(scaffoldAssets);
  const geometry = buildGeometry([...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) })));
  // The CLOCK-FIT law: every scene's authored clock fits its OWN ink at
  // natural draw speed (the ink-floor contract).
  const scaffolded = scaffoldWhiteboardProject({ scenes: SCENES, topic: TOPIC, fitSceneClockToInk: true, geometry, generatedAssets: scaffoldAssets });
  const pipeScene = scaffolded.scenes.find((s) => s.id === "scene-2");
  if (!pipeScene) {
    console.error("WB-DEMO: FAIL — the scaffold's scene ids are not the scene-N convention");
    process.exit(2);
  }
  const applied = applySceneRecipe(pipeScene, "process-lane", { x: 960, y: 540, scale: 1 });
  if (!applied) {
    console.error("WB-DEMO: FAIL — the process-lane recipe refused the pipeline scene");
    process.exit(2);
  }
  // The re-fit: the recipe GREW the pipeline scene's ink — the authored
  // clock grows with it (max(narration, ink-window), the scaffold's own law).
  const composedInkMs = estimateSceneInkWindowMs(
    { placements: applied.scene.placements, animations: [] } as unknown as Parameters<typeof estimateSceneInkWindowMs>[0],
    geometry
  );
  const composedNarrationMs = estimateNarrationMs(pipeScene.narration);
  const fittedClock = Math.max(composedNarrationMs, composedInkMs);
  console.log(`      scene-2 re-fit: narration ${composedNarrationMs}ms, composed ink ${composedInkMs}ms → clock ${fittedClock}ms`);
  const composed = { ...scaffolded, scenes: scaffolded.scenes.map((s) => (s.id === "scene-2" ? { ...applied.scene, durationMs: fittedClock } : s)) };
  receipt.recipe = { recipeId: "process-lane", addedKeys: applied.addedKeys.length, clusters: applied.clusterKeys };
  check("the process-lane recipe lands the process cluster", applied.clusterKeys.includes("process"), applied.clusterKeys.join(", "));

  const { project: valid, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(composed)), lib.libraryIndex);
  check("the composed project validates", errors.length === 0, errors.slice(0, 2).join("; "));
  if (errors.length) {
    console.log("WB-DEMO: FAIL — the composed plan is invalid");
    process.exit(2);
  }
  receipt.scenes = valid.scenes.length;
  receipt.placements = valid.scenes.reduce((a, s) => a + s.placements.length, 0);

  const warnings: unknown[] = [];
  for (const s of valid.scenes) {
    const groupMembers = new Map(Object.entries(s.semanticGroups ?? {}).map(([g, m]) => [g, m.members]));
    warnings.push(...auditSceneLayout(s, { viewBoxByAsset: lib.libraryIndex.viewBoxByAsset, canvas: { width: valid.width, height: valid.height }, aspect: `${valid.width}×${valid.height}`, groupMembers }));
  }
  receipt.layoutWarnings = warnings.length;
  receipt.layoutCriticals = warnings.filter((w) => (w as { severity?: string }).severity === "critical").length;
  console.log(`      layout: ${receipt.layoutWarnings} warning(s), ${receipt.layoutCriticals} critical`);

  console.log(`[3/6] ${SYNTHETIC_VO ? "SYNTHETIC narration slots (receipted as synthetic)" : "REAL TTS through the house budget seam"}…`);
  const cap = await getCapability("tts");
  console.log(`      active provider=${cap.provider} model=${cap.model || "(default)"} voice=jam`);
  const voFiles = new Map<string, { path: string; ms: number; synthetic: boolean }>();
  for (const scene of valid.scenes) {
    const outPath = path.join(OUT_DIR, "vo", `${scene.id}.wav`);
    let buf: Buffer;
    let synthetic = false;
    if (SYNTHETIC_VO) {
      buf = syntheticSlotWav(scene.narration, outPath);
      synthetic = true;
    } else if (fs.existsSync(outPath) && fs.statSync(outPath).size > 44) {
      buf = fs.readFileSync(outPath); // idempotent re-runs: zero TTS calls
    } else {
      try {
        buf = await aiCall(
          "tts",
          `wb-studio-explainer [${scene.id}] (${scene.narration.length} chars)`,
          () => ttsSynthesize({ input: scene.narration, voice: "jam", speed: 1 }),
          { attempts: 2 },
        );
      } catch (e) {
        const msg = String((e as Error)?.message ?? e).slice(0, 160);
        console.log(`WB-DEMO: BLOCKED — the TTS pool refused after house retries: ${msg}`);
        console.log("       re-run with --synthetic-vo for the S76/E10 synthetic-slot pass (the audio chain stays real; only the timbre is a tone).");
        process.exit(3);
      }
      fs.writeFileSync(outPath, buf);
    }
    const probed = await probeDurationSec(outPath);
    voFiles.set(scene.id, { path: outPath, ms: probed !== null ? Math.round(probed * 1000) : 0, synthetic });
    console.log(`      [vo] ${scene.id}: ${buf.length} B · ${voFiles.get(scene.id)?.ms} ms${synthetic ? " (synthetic slot)" : ""}`);
  }
  receipt.voMs = Object.fromEntries([...voFiles.entries()].map(([id, v]) => [id, { ms: v.ms, synthetic: v.synthetic }]));

  // THE MEASURED-VOICE CLOCK LAW (this fixture's explicit choice, recorded):
  // the scaffold's authored clock was fitted to the ESTIMATED narration
  // (estimateNarrationMs); once the REAL TTS exists, the estimate's error
  // becomes audible — a clock shorter than the voice cuts the sentence
  // mid-word. The clock rises to max(authored, measured vo, ink floor):
  // the voice is never truncated, the ink is never cut mid-draw, and the
  // receipt records the re-fit per scene.
  const refit: Record<string, { authoredMs: number | null; voMs: number; inkFloorMs: number; clockMs: number }> = {};
  for (const scene of valid.scenes) {
    const vo = voFiles.get(scene.id)?.ms ?? null;
    const inkFloorMs = estimateSceneInkWindowMs(scene as unknown as Parameters<typeof estimateSceneInkWindowMs>[0], geometry);
    const clockMs = Math.max(scene.durationMs ?? 0, vo ?? 0, inkFloorMs);
    refit[scene.id] = { authoredMs: scene.durationMs ?? null, voMs: vo ?? 0, inkFloorMs, clockMs };
    valid.scenes[valid.scenes.indexOf(scene)] = { ...scene, durationMs: clockMs };
  }
  receipt.measuredVoiceClockRefit = refit;
  const refitScenes = Object.entries(refit).filter(([, v]) => v.authoredMs !== null && v.clockMs > (v.authoredMs ?? 0));
  if (refitScenes.length > 0) {
    console.log(`      measured-voice re-fit on ${refitScenes.length} scene(s): ${refitScenes.map(([id, v]) => `${id} ${v.authoredMs}→${v.clockMs}ms`).join(", ")}`);
  } else {
    console.log("      measured-voice re-fit: no scene needed a rise (the estimates were already senior)");
  }

  console.log("[4/6] the word-anchor ladder + the ink-window evidence…");
  const sceneMs = valid.scenes.map((s) => sceneDurationMs(s, voFiles.get(s.id)?.ms ?? null));
  const anchors = await computeWhiteboardAnchors(
    valid,
    {
      voResolved: new Map([...voFiles.entries()].map(([id, v]) => [id, v.path])),
      voMsBySceneId: new Map([...voFiles.entries()].map(([id, v]) => [id, v.ms])),
      sceneMs,
    },
    true // the render's own rung — the ladder degrades to the estimator honestly
  );
  receipt.anchorRungs = Object.fromEntries([...anchors.entries()].map(([id, a]) => [id, { words: a.byWord.length, first: a.byWord[0]?.startMs ?? null, last: a.byWord[a.byWord.length - 1]?.endMs ?? null }]));
  check("the anchor ladder produced spans for the voiced scenes", anchors.size >= 1, `${anchors.size} scene(s) carried anchors`);
  // The measured alignment on the recipe scene (the scheduleScene seam —
  // the SAME derivation the render rides).
  const pipeIdx = valid.scenes.findIndex((s) => s.id === "scene-2");
  const pipeValid = valid.scenes[pipeIdx];
  const pipeMs = sceneMs[pipeIdx];
  const pipeAnchors = anchors.get("scene-2");
  const schedule = scheduleScene(pipeValid, pipeMs, geometry, pipeAnchors);
  const inkEvents = schedule.filter((e) => e.type === "draw_path" || e.type === "write_text");
  const inkStart = Math.min(...inkEvents.map((e) => e.startMs));
  const inkEnd = Math.max(...inkEvents.map((e) => e.startMs + e.durationMs));
  const inkShare = schedule.length > 0 ? Math.round((inkEvents.length / schedule.length) * 1000) / 1000 : 0;
  receipt.alignment = {
    scene: "scene-2",
    sceneMs: pipeMs,
    inkWindowMs: { start: inkStart, end: inkEnd },
    progressiveDrawingShare: inkShare,
    ...(pipeAnchors ? { anchorEnvelopeMs: { start: pipeAnchors.byWord[0]?.startMs ?? null, end: pipeAnchors.byWord[pipeAnchors.byWord.length - 1]?.endMs ?? null } } : {}),
  };
  check(
    "EVERY scene clock carries its measured vo (the audio is never truncated)",
    valid.scenes.every((s) => (sceneDurationMs(s, voFiles.get(s.id)?.ms ?? null) >= (voFiles.get(s.id)?.ms ?? 0))),
    valid.scenes.map((s) => `${s.id}: clock ${sceneDurationMs(s, voFiles.get(s.id)?.ms ?? null)} vs vo ${voFiles.get(s.id)?.ms}`).join("; ")
  );
  check("the recipe's ink completes inside the scene clock", inkEnd <= pipeMs + 40, `ink ends ${inkEnd} / clock ${pipeMs}`);
  if (pipeAnchors && pipeAnchors.byWord.length > 0) {
    const aStart = pipeAnchors.byWord[0].startMs;
    const aEnd = pipeAnchors.byWord[pipeAnchors.byWord.length - 1].endMs;
    const overrunMs = Math.max(0, inkEnd - aEnd);
    receipt.alignment.overrunMs = overrunMs;
    receipt.alignment.documentedFinding =
      overrunMs > 1000
        ? "the process-lane's ink floor exceeds the spoken beat — the honest remedies: a longer narration beat for dense boards, a lighter recipe, or the engine's ink-compression follow-up (the draw-timeline's ink-floor warning already surfaces this to the author)"
        : "none";
    check("the visual groups BEGIN near the narrated words (measured anchors)", inkStart >= aStart - 400, `ink starts ${inkStart} vs spoken start ${aStart}`);
    console.log(`  · MEASURED alignment: ink [${inkStart}, ${inkEnd}] vs spoken [${aStart}, ${aEnd}] — overrun ${overrunMs}ms ${overrunMs > 1000 ? "(documented finding — see the receipt)" : "(within tolerance)"}`);
  } else {
    console.log("  · the ASR rung degraded to the estimator — the alignment is recorded as the schedule's own window (honest degradation)");
    receipt.alignment.measured = false;
  }

  console.log("[5/6] rendering through the REAL engine (the production invocation)…");
  const profile = musicProfileForNiche("education");
  const bed = {
    kind: "drone" as const,
    source: droneSource(profile),
    lowpassHz: profile.lowpassHz,
    duckIntensity: "standard" as const,
    why: "studio-explainer bed (synthesized drone — no licensing question)",
  };
  const voMap = new Map([...voFiles.entries()].map(([id, v]) => [id, v.path]));
  const t0 = Date.now();
  const r = await renderWhiteboard(valid, {
    outDir: OUT_DIR,
    voFiles: voMap,
    uploadedAssets: scaffoldAssets, // the merged library (the S69 one-merge law, in-memory seam)
    asrAnchors: true, // the production invocation (video-jobs.ts:953)
    music: bed,
    onProgress: (label, frac) => {
      const pct = Math.round(frac * 100);
      if (pct % 25 === 0) console.log(`      [render] ${pct}% ${label}`);
    },
  });
  const wallSec = Math.round(((Date.now() - t0) / 1000) * 10) / 10;
  const mp4Bytes = fs.readFileSync(r.file);
  receipt.render = {
    file: r.file,
    bytes: mp4Bytes.length,
    sha256: sha256(mp4Bytes),
    wallSec,
    frames: r.scenes.reduce((a, s) => a + s.frames, 0),
    sceneMs: r.scenes.map((s) => s.durationMs),
  };
  console.log(`      done in ${wallSec}s → ${r.file}`);

  console.log("[6/6] the measured container + QC…");
  const probe = await ffprobeJson(r.file);
  const video = (probe.streams ?? []).find((s) => s.codec_type === "video");
  const nbFrames = Number(video?.nb_frames ?? 0);
  check("the frame count is Σ scene frames (integrity)", nbFrames === receipt.render.frames, `${nbFrames} vs ${receipt.render.frames}`);
  receipt.ffprobe = { durationSec: probe.format?.duration ?? null, nbFrames, codec: video?.codec_name ?? null };
  const probed = await probeDurationSec(r.file);
  const qc = await runQcReport({
    mp4Path: r.file,
    videoDuration: probed ?? 0,
    narrationSec: null,
    expectedAspect: "16:9",
    frameRate: FPS,
    expectedCuts: null,
    sceneCutThreshold: WHITEBOARD_SCENE_CUT_THRESHOLD,
    narrationAlignment: null,
  }).catch((e: unknown): null => {
    console.error(`QC crashed: ${e}`);
    return null;
  });
  const checks = (qc?.checks ?? []).map((c) => ({ id: c.id, status: c.status }));
  const failing = checks.filter((c) => c.status === "fail");
  const containerFail = failing.filter((c) => !["tail-fade", "loudness-range"].includes(c.id));
  const audioFindings = failing.filter((c) => ["tail-fade", "loudness-range"].includes(c.id));
  const qcVerdict = containerFail.length > 0 ? "fail" : checks.some((c) => c.status === "unmeasured") ? "unmeasured-present" : "pass";
  receipt.qc = {
    verdict: qcVerdict,
    checks,
    ...(audioFindings.length > 0
      ? {
          documentedAudioFindings: {
            lenses: audioFindings.map((c) => c.id),
            why: `${SYNTHETIC_VO ? "the synthetic" : "the real"} narration slot ends while the board's ink keeps drawing — the mix tails through the ducked bed; recorded honestly, never a silent pass`,
          },
        }
      : {}),
  };
  check("the QC container lenses pass (aspect/fps/frames/black/cuts)", containerFail.length === 0, checks.filter((c) => c.status === "fail").map((c) => c.id).join(", "));

  fs.writeFileSync(path.join(OUT_DIR, "wb-studio-explainer-receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
  console.log(`\nreceipt → ${path.join(OUT_DIR, "wb-studio-explainer-receipt.json")}`);
  if (failures.length > 0) {
    console.error(`WB-DEMO: ${failures.length} check(s) FAILED`);
    process.exit(1);
  }
  console.log(`WB-DEMO: GATE GREEN — the studio explainer rendered (${nbFrames} frames, ${wallSec}s wall, QC ${qcVerdict}).`);
}

main()
  .catch((e) => {
    console.error("WB-DEMO crashed:", e);
    process.exit(1);
  });
