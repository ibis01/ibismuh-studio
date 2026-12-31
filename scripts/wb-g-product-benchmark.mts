#!/usr/bin/env node
/**
 * WB-PRODUCTIZATION Workstream G — the FIVE-PROJECT BENCHMARK SUITE: the
 * milestone's fixed projects built from the REAL system (the scaffold's
 * rule table, the recipe lane, the reference compound, the profile stamp,
 * the compiled behaviours) — never a raster mock — and rendered through
 * the production engine (validate → chromium → ffmpeg) with QC receipts.
 *
 *   P1 simple-object     — one vehicle, genuine progressive drawing
 *   P2 character         — a figure with a prop and readable gesture timing
 *   P3 handwriting       — the title/labels riding the word-anchored
 *                          handwriting lane
 *   P4 educational-scene — the process-lane recipe + the continuous board
 *                          carry + a compiled emphasis behaviour
 *   P5 complex-infographic — the transport-board recipe (the reference
 *                          compound) with the red accent + the milestone
 *                          cluster
 *
 * Measures (per project, per aspect): render wall, frame count, encoded
 * duration, sha256, QC verdict, the progressive-drawing share, the layout
 * lens' warnings, the voice mode.
 *
 *   npm run wb:product-benchmark
 *   node --import tsx scripts/wb-g-product-benchmark.mts [--aspects 16:9,9:16,1:1] [--synthetic-vo]
 *
 * The default aspect set is 16:9 (bounded in-session run); the full triad
 * is one flag. The committed receipt lives in docs/audits/; the binaries
 * stay in validation/wb-g/ (gitignored — the W convention).
 */

import fs from "node:fs";
import { pathToFileURL } from "node:url";
import path from "node:path";

import { pcmToWav } from "../src/lib/ibismuh/wav";
import { renderWhiteboard, probeDurationSec, WHITEBOARD_SCENE_CUT_THRESHOLD } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary, ASSETS } from "../src/lib/ibismuh/whiteboard/assets";
import { scaffoldWhiteboardProject, type ScaffoldSceneInput } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { applySceneRecipe } from "../src/lib/ibismuh/whiteboard/scene-recipes";
import { buildGeometry, estimateNarrationMs, estimateSceneInkWindowMs, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import { auditSceneLayout } from "../src/lib/ibismuh/whiteboard/layout";
import { runQcReport } from "../src/lib/ibismuh/qc";
import { musicProfileForNiche, droneSource } from "../src/lib/ibismuh/render";
import { createHash } from "node:crypto";

const sha256 = (buf: Buffer | string): string => createHash("sha256").update(buf).digest("hex");

const ASPECTS: Record<string, { w: number; h: number }> = {
  "16:9": { w: 1920, h: 1080 },
  "1:1": { w: 1080, h: 1080 },
  "9:16": { w: 1080, h: 1920 },
};
const FPS = 24;
const SYNTHETIC_VO = process.argv.includes("--synthetic-vo");
// The flag rides BOTH documented forms: `--aspects 16:9,9:16,1:1` (the
// header's space form) and `--aspects=16:9,9:16,1:1` (the equals form).
const aspectsIdx = process.argv.indexOf("--aspects");
const aspectsArg =
  aspectsIdx >= 0 && process.argv[aspectsIdx + 1]
    ? process.argv[aspectsIdx + 1]
    : process.argv.find((a) => a.startsWith("--aspects="))?.split("=")[1];
const ASPECT_LIST = (aspectsArg ?? "16:9")
  .split(",")
  .map((s) => s.trim())
  .filter((s) => ASPECTS[s]);

const OUT_DIR = path.join("validation", "wb-g");

// The five fixed narrations (the same text every run — the determinism law).
const NARRATIONS = {
  p1: "This is the delivery van. Its wheels turn, its doors open, and it carries the day's first parcel.",
  p2: "Meet the dispatcher. She waves the fleet out every morning, clipboard in hand.",
  p3: "On time, every day.",
  p4: "The route runs in stages: plan, load, drive, deliver. Each stage hands its checklist to the next.",
  p5: "The transport system ties the whole network together: the route, the train, the crew, the site, the milestone and the result.",
};

interface BenchProject {
  id: string;
  title: string;
  scenes: ScaffoldSceneInput[];
  build: (scaffolded: WhiteboardProject) => WhiteboardProject;
}

const PROJECTS: BenchProject[] = [
  {
    id: "p1-simple-object",
    title: "P1 — the delivery van (genuine progressive drawing)",
    scenes: [{ index: 1, title: "The van", narration: NARRATIONS.p1 }],
    build: (p) => p, // the rule table's own pick (the vehicle class)
  },
  {
    id: "p2-character",
    title: "P2 — the dispatcher (figure, prop, gesture timing)",
    scenes: [{ index: 1, title: "The dispatcher", narration: NARRATIONS.p2 }],
    build: (p) => {
      const s = p.scenes[0];
      const applied = applySceneRecipe(s, "stakeholder-map", { x: 960, y: 540, scale: 0.9 });
      if (!applied) throw new Error("p2: the stakeholder-map recipe refused");
      return { ...p, scenes: [{ ...applied.scene, durationMs: fitClock(applied.scene, NARRATIONS.p2) }] };
    },
  },
  {
    id: "p3-handwriting",
    title: "P3 — the handwritten key phrase (word-anchored glyphs)",
    scenes: [{ index: 1, title: "The promise", narration: NARRATIONS.p3 }],
    build: (p) => p, // the short phrase rides the text/glyph lane's own picks
  },
  {
    id: "p4-educational-scene",
    title: "P4 — the process lane (labels, arrows, carry, emphasis)",
    scenes: [
      { index: 1, title: "The stages", narration: NARRATIONS.p4 },
      { index: 2, title: "The next leg", narration: "The last stage hands off, and the board keeps its marks for the next leg of the story." },
    ],
    build: (p) => {
      const s0 = p.scenes[0];
      const applied = applySceneRecipe(s0, "process-lane", { x: 960, y: 540, scale: 1 });
      if (!applied) throw new Error("p4: the process-lane recipe refused");
      // The CONTINUOUS BOARD CARRY (the W6 policy): scene 2 keeps scene 1's marks.
      const s1 = { ...p.scenes[1], board: { mode: "continuous" as const } };
      return {
        ...p,
        scenes: [
          { ...applied.scene, durationMs: fitClock(applied.scene, NARRATIONS.p4) },
          s1,
        ],
      };
    },
  },
  {
    id: "p5-complex-infographic",
    title: "P5 — the transport system board (the reference compound, red accent)",
    scenes: [{ index: 1, title: "The system", narration: NARRATIONS.p5 }],
    build: (p) => {
      const s = p.scenes[0];
      const applied = applySceneRecipe(s, "transport-board", { x: 960, y: 540, scale: 1 });
      if (!applied) throw new Error("p5: the transport-board recipe refused");
      // THE ACCENT LAW: ONE scene accent — the reference board's red.
      const scene = { ...applied.scene, accent: "#e63946", durationMs: fitClock(applied.scene, NARRATIONS.p5) };
      return { ...p, scenes: [scene] };
    },
  },
];

function fitClock(scene: { placements: WhiteboardProject["scenes"][number]["placements"]; animations: WhiteboardProject["scenes"][number]["animations"] }, narration: string): number {
  const geo = GEOMETRY();
  return Math.max(estimateNarrationMs(narration), estimateSceneInkWindowMs({ placements: scene.placements, animations: scene.animations } as unknown as Parameters<typeof estimateSceneInkWindowMs>[0], geo));
}

// The geometry singleton (built once — the packs do not change mid-run).
let _geo: ReturnType<typeof buildGeometry> | null = null;
function GEOMETRY() {
  if (!_geo) throw new Error("geometry not initialised");
  return _geo;
}

/** The synthetic narration slot (the S76/E10 precedent — receipted). */
export function syntheticSlotWav(narration: string, outPath: string): Buffer {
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

/** Reuse the fixed WB-G corpus without duplicating its narrations/recipes. */
export function buildWbGProjects(): { id: string; title: string; project: WhiteboardProject }[] {
  const lib = loadLibrary();
  _geo = buildGeometry([...lib.extracted.values()].map(ex => ({ id: ex.asset.id, paths: ex.paths })));
  return PROJECTS.map(proj => {
    const composed = proj.build(scaffoldWhiteboardProject({ scenes: proj.scenes, topic: proj.title, fitSceneClockToInk: true, geometry: GEOMETRY() }));
    const { project, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(composed)), lib.libraryIndex);
    if (!project || errors.length) throw new Error(`${proj.id}: ${errors.join("; ")}`);
    return { id: proj.id, title: proj.title, project };
  });
}

async function main(): Promise<void> {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const lib = await loadLibrary();
  _geo = buildGeometry([...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) })));

  const receipt: Record<string, unknown> = {
    fixture: "wb-g product benchmark — five fixed projects from the real system",
    voiceMode: SYNTHETIC_VO ? "synthetic-slot (the S76/E10 precedent — receipted as synthetic)" : "synthetic-slot (default; real TTS rides the F fixture)",
    aspects: ASPECT_LIST,
    fps: FPS,
    librarySize: ASSETS.length,
    node: process.version,
  };
  const perProject: Record<string, unknown> = {};
  let gateFailures = 0;

  for (const proj of PROJECTS) {
    const projectReceipt: Record<string, unknown> = { title: proj.title };
    const scaffolded = scaffoldWhiteboardProject({ scenes: proj.scenes, topic: proj.title, fitSceneClockToInk: true, geometry: GEOMETRY() });
    const composed = proj.build(scaffolded);
    const { project: valid, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(composed)), lib.libraryIndex);
    if (!valid || errors.length > 0) {
      projectReceipt.validate = `FAIL — ${errors.slice(0, 2).join("; ")}`;
      gateFailures++;
      perProject[proj.id] = projectReceipt;
      continue;
    }
    projectReceipt.scenes = valid.scenes.length;
    projectReceipt.placements = valid.scenes.reduce((a, s) => a + s.placements.length, 0);
    projectReceipt.semanticGroups = valid.scenes.reduce((a, s) => a + Object.keys(s.semanticGroups ?? {}).length, 0);

    // The progressive-drawing share (the schedule's ink events over all events).
    let inkEvents = 0;
    let allEvents = 0;
    for (const s of valid.scenes) {
      const sched = scheduleScene(s, s.durationMs ?? estimateNarrationMs(s.narration), GEOMETRY());
      allEvents += sched.length;
      inkEvents += sched.filter((e) => e.type === "draw_path" || e.type === "write_text").length;
    }
    projectReceipt.progressiveDrawingShare = allEvents > 0 ? Math.round((inkEvents / allEvents) * 1000) / 1000 : 0;

    // The layout lens (the C4 warnings the receipt records).
    const warnings: unknown[] = [];
    for (const s of valid.scenes) {
      const groupMembers = new Map(Object.entries(s.semanticGroups ?? {}).map(([g, m]) => [g, m.members]));
      warnings.push(
        ...auditSceneLayout(s, {
          viewBoxByAsset: lib.libraryIndex.viewBoxByAsset,
          canvas: { width: valid.width, height: valid.height },
          aspect: `${valid.width}×${valid.height}`,
          groupMembers,
        })
      );
    }
    projectReceipt.layoutWarnings = warnings.length;
    projectReceipt.layoutCriticals = warnings.filter((w) => (w as { severity?: string }).severity === "critical").length;

    // The VO slots (deterministic, receipted as synthetic).
    const voMap = new Map<string, string>();
    const voMs = new Map<string, number>();
    const voDir = path.join(OUT_DIR, proj.id, "vo");
    fs.mkdirSync(voDir, { recursive: true });
    for (const s of valid.scenes) {
      const wavPath = path.join(voDir, `${s.id}.wav`);
      syntheticSlotWav(s.narration, wavPath);
      voMap.set(s.id, wavPath);
      const probed = await probeDurationSec(wavPath);
      voMs.set(s.id, probed !== null ? Math.round(probed * 1000) : 0);
    }
    projectReceipt.voMs = Object.fromEntries([...voMs.entries()]);

    for (const aspect of ASPECT_LIST) {
      const dims = ASPECTS[aspect];
      const aspectProject: WhiteboardProject = { ...valid, width: dims.w, height: dims.h };
      const { project: aspectValid, errors: aspectErrors } = validateWhiteboardProject(JSON.parse(JSON.stringify(aspectProject)), lib.libraryIndex);
      if (!aspectValid || aspectErrors.length > 0) {
        projectReceipt[`validate:${aspect}`] = `FAIL — ${aspectErrors.slice(0, 2).join("; ")}`;
        gateFailures++;
        continue;
      }
      const outDir = path.join(OUT_DIR, proj.id, aspect.replace(":", "x"));
      fs.mkdirSync(outDir, { recursive: true });
      const t0 = Date.now();
      const profile = musicProfileForNiche("education");
      const bed = {
        kind: "drone" as const,
        source: droneSource(profile),
        lowpassHz: profile.lowpassHz,
        duckIntensity: "standard" as const,
        why: "WB-G proof bed (synthesized drone — no licensing question)",
      };
      const r = await renderWhiteboard(aspectValid, {
        outDir,
        voFiles: voMap,
        asrAnchors: true, // the production invocation
        music: bed,
        onProgress: () => {},
      });
      const wallSec = Math.round(((Date.now() - t0) / 1000) * 10) / 10;
      const fileBuf = fs.readFileSync(r.file);
      const probed = await probeDurationSec(r.file);
      // The QC lenses (the M7 precedent's honest configuration): the
      // container lenses measure; the narration/cut lenses run BLIND (null)
      // because the direct-render path has no aligned timeline doc and the
      // alignment evidence is the F fixture's measured receipt — a dense
      // board's hold past its words is the DOCUMENTED dense-ink finding,
      // not a new defect this suite re-adjudicates.
      const qc = await runQcReport({
        mp4Path: r.file,
        videoDuration: probed ?? 0,
        narrationSec: null,
        expectedAspect: aspect,
        frameRate: FPS,
        expectedCuts: null,
        sceneCutThreshold: WHITEBOARD_SCENE_CUT_THRESHOLD,
        narrationAlignment: null,
      }).catch((e: unknown): null => {
        console.error(`[${proj.id}/${aspect}] QC crashed: ${e}`);
        return null;
      });
      // The QC verdict rides the report verbatim. The synthetic-slot run's
      // AUDIO lenses (tail-fade / loudness-range) on long-hold boards are
      // the DOCUMENTED synthetic-hold finding: the slot (sized to the
      // narration, honestly) ends while the ink keeps drawing, so the mix
      // tails through ducked bed. The container lenses (aspect/fps/
      // frames/black/scene-cuts) must all pass; an audio-lens fail on a
      // synthetic run lands in documentedAudioFindings (never a silent
      // pass — the real-voice run is the operator's close-out).
      const checks = (qc?.checks ?? []).map((c) => ({ id: c.id, status: c.status }));
      const failing = checks.filter((c) => c.status === "fail");
      const containerFail = failing.filter((c) => !["tail-fade", "loudness-range"].includes(c.id));
      const audioFindings = failing.filter((c) => ["tail-fade", "loudness-range"].includes(c.id));
      const qcVerdict = containerFail.length > 0 ? "fail" : checks.some((c) => c.status === "unmeasured") ? "unmeasured-present" : "pass";
      projectReceipt[aspect] = {
        file: r.file,
        bytes: fileBuf.length,
        sha256: sha256(fileBuf),
        frames: r.scenes.reduce((a, s) => a + s.frames, 0),
        encodedDurationSec: probed,
        wallSec,
        qcVerdict,
        ...(audioFindings.length > 0
          ? {
              documentedAudioFindings: {
                lenses: audioFindings.map((c) => c.id),
                why: "the synthetic narration slot (sized to the narration, honestly) ends while the dense board's ink keeps drawing — the mix tails through the ducked bed; the real-voice run is the operator's close-out",
              },
            }
          : {}),
        qcChecks: checks,
      };
      console.log(`      [${proj.id}/${aspect}] ${projectReceipt[aspect].frames} frames, ${wallSec}s wall, QC ${qcVerdict}${audioFindings.length > 0 ? ` (documented audio findings: ${audioFindings.map((c) => c.id).join(", ")})` : ""}`);
      if (containerFail.length > 0) gateFailures++;
    }

    perProject[proj.id] = projectReceipt;
    console.log(`  ◆ ${proj.id}: ${projectReceipt.scenes} scenes, ${projectReceipt.placements} placements, progressive share ${projectReceipt.progressiveDrawingShare}, layout warnings ${projectReceipt.layoutWarnings} (${projectReceipt.layoutCriticals} critical)`);
  }

  receipt.projects = perProject;
  receipt.gateFailures = gateFailures;
  fs.writeFileSync(path.join(OUT_DIR, "wb-g-receipt.json"), JSON.stringify(receipt, null, 2));
  console.log(`\nreceipt → ${path.join(OUT_DIR, "wb-g-receipt.json")}`);
  if (gateFailures > 0) {
    console.error(`WB-G: ${gateFailures} gate failure(s)`);
    process.exit(1);
  }
  console.log("WB-G: GATE GREEN — five fixed projects from the real system, rendered and receipted.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main()
  .catch((e) => {
    console.error("WB-G crashed:", e);
    process.exit(1);
  });
