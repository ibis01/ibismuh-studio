#!/usr/bin/env node
/**
 * podcast-engine — THE S5 BATTERY (multi-engine Phase 3, Gate-H).
 *
 * The podcast lane's per-engine quality contract, enforced — the second
 * Gate-H proof, riding the same shared-execution law as S4:
 *
 *   IDENTITY     — the podcast contract seats in the registry; the
 *                  story+graphics pair now hosts THREE lanes
 *                  (graphics2d/advertisement/podcast); the queue kind
 *                  rides graphics; the workspace maps to a real component.
 *   PURITY       — the grammar imports the graphics defaults, the house
 *                  clock and the sentence splitter only (fs-checked, and
 *                  the client-graph law: no barrel/provider/db import).
 *   STRUCTURE    — the host opens and closes, body turns alternate across
 *                  the named speakers; the creator's segments ride
 *                  verbatim; the topic's own sentences distribute when no
 *                  segments ride (declared in the receipt).
 *   HONEST WAVE  — a turn's waveform exists ONLY from real amplitudes;
 *                  waveformBars reproduces the supplied peaks (scaled,
 *                  padded by HOLDING the measured tail — never a zero);
 *                  absent audio = no wave, declared.
 *   DETERMINISM  — same brief → byte-identical plan and doc bytes.
 *   SUBSTRATE    — the compiled doc (WITH real decoded waves from synth
 *                  WAVs) passes the REAL validator and preflight, and a
 *                  full chromium+ffmpeg render lands a golden MP4 whose
 *                  probed clock matches the delivered clock.
 *   WAVEFORM LAW — the server-side decoder reads a REAL synth WAV and the
 *                  buckets it returns are the bars the doc renders (the
 *                  decode → grammar → render chain measured end to end).
 *
 * Receipts land under validation/podcast/ (gitignored). Run:
 *   npm run test:podcast-engine   (CI: the E2E job's chromium+ffmpeg)
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import {
  LANE_CONTRACTS,
  LANE_ORDER,
  WORKSPACE_COMPONENTS,
  computeLaneContractFingerprint,
  resolveLaneFromRow,
  deriveLaneForBackfill,
} from "../src/lib/ibismuh/lane-contracts";
import { validateLaneRegistry } from "../src/lib/ibismuh/video-lanes";
import { validateGraphicsDoc, writeGraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import { graphicsBudgetReport } from "../src/lib/ibismuh/graphics/preflight";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";
import { framePlanWindows } from "../src/lib/ibismuh/anim/clock";
import { parseScenes } from "../src/lib/ibismuh/story";
import { planLane } from "../src/lib/ibismuh/planners";
import {
  PODCAST_WAVEFORM_BUCKETS,
  PodcastBriefError,
  compilePodcastPlan,
  introLine,
  outroLine,
  parsePodcastBrief,
  podcastGraphicsDoc,
  podcastQualityReceipt,
  podcastVideoScenes,
  waveformBars,
  type PodcastBrief,
} from "../src/lib/ibismuh/podcast/grammar";
import { wavPeakBuckets } from "../src/lib/ibismuh/podcast/waveform";
import { runQcReport } from "../src/lib/ibismuh/qc";

const execFileP = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve("validation/podcast");

let passed = 0;
let failed = 0;
const failures: string[] = [];

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed++;
    const msg = e instanceof Error ? e.message : String(e);
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, label = "value"): void {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

async function synthWav(file: string, args: string[]): Promise<void> {
  await execFileP("ffmpeg", ["-y", ...args, file], { maxBuffer: 32 * 1024 * 1024 });
}

const FULL_BRIEF: PodcastBrief = {
  showTitle: "The Deep Dive",
  topic:
    "Small teams ship faster because the feedback loop is minutes, not weeks. But nobody warns you about the bus factor. The fix is documentation that writes itself.",
  speakers: ["Maya", "Jonas"],
};
const SEGMENTED_BRIEF: PodcastBrief = {
  showTitle: "The Deep Dive",
  topic: "ignored when segments ride",
  speakers: ["Maya", "Jonas", "Ana"],
  segments: [
    { speaker: "Maya", text: "Small teams win because the feedback loop is minutes, not weeks." },
    { speaker: "Jonas", text: "But nobody warns you about the bus factor." },
    { speaker: "Ana", text: "The fix is documentation that writes itself." },
  ],
};

// --- IDENTITY ----------------------------------------------------------------

await test("IDENTITY: the podcast contract seats in the registry with its declared execution", () => {
  ok(LANE_ORDER.includes("podcast"), "the lane joins LANE_ORDER");
  const c = LANE_CONTRACTS.podcast;
  eq(c.format, "story");
  eq(c.renderMode, "graphics", "the shared-execution law: the visualizer rides the graphics renderMode");
  eq(c.queueJobKind, "graphics", "no new queue kind — the graphics job renders the doc");
  eq(c.analyticsId, "lane.podcast");
  eq(c.engineCapabilities.deterministicWithoutProvider, true);
  eq([...c.engineCapabilities.requiresProvider], ["voice-provider"]);
  eq(validateLaneRegistry(), [], "the registry validates clean with the lane in it");
});

await test("IDENTITY: the workspace maps to a REAL component file (fs-checked)", () => {
  const component = WORKSPACE_COMPONENTS[LANE_CONTRACTS.podcast.workspace];
  eq(LANE_CONTRACTS.podcast.workspace, "podcast-studio");
  ok(fs.existsSync(path.resolve(here, "..", component)), `the podcast studio component exists at ${component}`);
});

await test("IDENTITY: the story+graphics ambiguity now names all three lanes, and the fingerprint is pinned", () => {
  const g = resolveLaneFromRow("story", "graphics");
  eq(g.status, "ambiguous");
  if (g.status === "ambiguous") {
    eq(g.candidates, ["graphics2d", "advertisement", "podcast"], "three lanes share the pair — the column disambiguates");
  }
  const d = deriveLaneForBackfill("story", "graphics");
  eq(d.status, "ambiguous-labeled");
  if (d.status === "ambiguous-labeled") {
    eq(d.lane, "graphics2d", "deterministic history: rows predating the engine lanes are graphics2d");
    ok(/predating the engine lanes/.test(d.rationale), "the recorded rationale names the deterministic-history law");
  }
  ok(computeLaneContractFingerprint().length === 64, "the fingerprint computes over the surface including podcast");
});

// --- PURITY ------------------------------------------------------------------

await test("PURITY: the grammar imports the defaults, the clock and the sentence model only (fs-checked)", () => {
  const grammar = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/podcast/grammar.ts"), "utf8");
  for (const banned of ['from "../planners', 'from "../providers', 'from "./providers', "chatJson", "tenant-db", "@/lib/db", "prisma", "fetch(", "child_process"]) {
    ok(!grammar.includes(banned), `the podcast grammar must not reference "${banned}" — the client graph must stay pure`);
  }
  // Slice A — the shared text/timing primitives moved to the NEUTRAL kernel
  // (render-kernel/text.ts); the pin follows the one source, not the old
  // whiteboard paths.
  for (const required of ["../graphics/native-defaults", "../render-kernel/text"]) {
    ok(grammar.includes(required), `the podcast grammar must ride the shared module: ${required}`);
  }
  ok(!grammar.includes('"../whiteboard/'), "the podcast grammar must not import a whiteboard module (the import-direction law)");
  // The waveform decoder is server-side BY DESIGN (it touches fs).
  const wf = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/podcast/waveform.ts"), "utf8");
  ok(wf.includes("readInt16LE"), "the decoder parses the PCM directly");
});

// --- THE BRIEF WALLS ----------------------------------------------------------

await test("BRIEF WALLS: show/topic/2 speakers are required; segments must name known speakers", () => {
  let threw: unknown = null;
  try {
    parsePodcastBrief({});
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof PodcastBriefError && /needs "showTitle"/.test((threw as Error).message), `got: ${String(threw)}`);
  threw = null;
  try {
    parsePodcastBrief({ showTitle: "x", topic: "y", speakers: ["Solo"] });
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof PodcastBriefError && /at least two/.test((threw as Error).message), "one speaker is not a conversation");
  threw = null;
  try {
    parsePodcastBrief({ showTitle: "x", topic: "y", speakers: ["A", "B"], segments: [{ speaker: "Z", text: "hi" }] });
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof PodcastBriefError && /not in the brief's speakers/.test((threw as Error).message), "a segment from an unknown speaker is a named refusal");
});

// --- STRUCTURE ----------------------------------------------------------------

await test("STRUCTURE: the host opens and closes; the topic's sentences distribute across the guests", () => {
  const plan = compilePodcastPlan(FULL_BRIEF);
  const receipt = podcastQualityReceipt(plan);
  eq(plan.turns[0].role, "intro");
  eq(plan.turns[0].speaker, "Maya", "the first named speaker hosts");
  eq(plan.turns[plan.turns.length - 1].role, "outro");
  eq(plan.turns[plan.turns.length - 1].speaker, "Maya", "the host closes");
  eq(plan.turns[0].narration, introLine(FULL_BRIEF), "the intro is the derived connective");
  ok(plan.turns[0].narration.includes("The Deep Dive"), "the intro carries the creator's show title");
  eq(plan.turns[plan.turns.length - 1].narration, outroLine(FULL_BRIEF));
  const body = plan.turns.filter((t) => t.role === "body");
  eq(body.map((t) => t.speaker), ["Jonas", "Jonas", "Jonas"], "the topic's three sentences ride ONE guest (i%n) — the single-guest structure is declared");
  eq(receipt.structure.hostOpens, true);
  eq(receipt.structure.hostCloses, true);
  ok(receipt.declared.some((d) => /no segments in the brief/.test(d)), "the topic-distribution is DECLARED");
});

await test("STRUCTURE: creator segments ride VERBATIM and alternate across the named speakers", () => {
  const plan = compilePodcastPlan(SEGMENTED_BRIEF);
  const receipt = podcastQualityReceipt(plan);
  const body = plan.turns.filter((t) => t.role === "body");
  eq(body.map((t) => t.narration), SEGMENTED_BRIEF.segments?.map((s) => s.text), "the segments ride verbatim — no rewriting");
  eq(body.map((t) => t.speaker), ["Maya", "Jonas", "Ana"], "each segment keeps its named speaker");
  eq(receipt.structure.alternating, true, "no two consecutive body turns share a speaker");
  eq(receipt.declared.length, 0, "no degradation to declare — the brief is complete");
});

// --- HONEST WAVE ----------------------------------------------------------------

await test("HONEST WAVE: waveformBars reproduces the REAL amplitudes; absent audio means NO wave", () => {
  const amplitudes = [0.9, 0.4, 0.7, 0.2, 1.0, 0.5, 0.8, 0.3];
  const bars = waveformBars(amplitudes);
  eq(bars.map((b) => b.value), [90, 40, 70, 20, 100, 50, 80, 30], "the bars ARE the audio (scaled 0..100)");
  eq(bars.length, PODCAST_WAVEFORM_BUCKETS, "the bucket wall is the graphics grammar's barDataMax");
  // A SHORTER reading pads by HOLDING the measured tail (never a zero).
  const short = waveformBars([0.8, 0.2]);
  ok(short.every((b) => b.value > 0), "the pad holds the measured tail — no invented zeros");
  // No amplitudes → no wave element in the doc.
  const bare = podcastGraphicsDoc(compilePodcastPlan(FULL_BRIEF), "16:9");
  eq(bare.scenes.flatMap((s) => s.elements.filter((el) => el.kind === "barChart")), [], "a compile without audio renders NO wave — declared, never faked");
  const receipt = podcastQualityReceipt(compilePodcastPlan(FULL_BRIEF));
  eq(receipt.waveform.covered, 0, "the receipt honestly reports zero coverage");
  eq(receipt.waveform.declaredMissing.length, 5, "every turn without audio is declared missing (intro + 3 body + outro)");
});

// --- DETERMINISM -------------------------------------------------------------

await test("DETERMINISM: the same brief compiles byte-identical plans and docs", () => {
  const p1 = compilePodcastPlan(SEGMENTED_BRIEF);
  const p2 = compilePodcastPlan(SEGMENTED_BRIEF);
  eq(JSON.stringify(p1), JSON.stringify(p2), "the plan compiles deterministically");
  const amps = [0.5, 0.8, 0.3, 0.9, 0.6, 0.4, 0.7, 1.0];
  const waves = new Map(p1.turns.map((t) => [t.id, amps] as const));
  const d1 = writeGraphicsDoc(podcastGraphicsDoc(p1, "16:9", waves));
  const d2 = writeGraphicsDoc(podcastGraphicsDoc(p2, "16:9", waves));
  eq(d1, d2, "the doc compiles byte-identically (writeGraphicsDoc bytes)");
});

// --- THE SCENES EMISSION -------------------------------------------------------

await test("SCENES: the /videos row emission parses through the REAL scene parser", () => {
  const rows = podcastVideoScenes(compilePodcastPlan(SEGMENTED_BRIEF));
  const parsed = parseScenes(JSON.stringify(rows));
  eq(parsed.length, 5, "intro + 3 segments + outro");
  ok(parsed.every((s) => s.narration.length > 0 && s.visual.length > 0), "every turn carries narration + visual");
  eq(parsed[0].rehook, false, "a conversation does not rehook");
  eq(parsed[0].sfx, "none");
});

// --- DISPATCH (the planLane seam) ----------------------------------------------

await test("DISPATCH: planLane routes the lane; the universal emission carries the turn components", async () => {
  const out = await planLane("podcast", {
    brief: { topic: SEGMENTED_BRIEF.showTitle, script: SEGMENTED_BRIEF.topic },
    aspect: "16:9",
    fps: 30,
    voice: "tongtong",
  });
  eq(out.lane, "podcast");
  ok(out.scenes.length >= 3, "intro + body + outro");
  ok(out.scenes.every((s) => (s.components ?? []).length >= 2), "every scene carries a headline + a main component");
  eq(out.plannerMeta.llmPass, "skipped", "the LLM pass is skipped BY DECLARATION");
  ok(out.plannerMeta.note?.includes("host opens+closes"), "the receipt note carries the structure");
});

// --- THE WAVEFORM DECODE CHAIN (server-side) -----------------------------------

await test("WAVEFORM LAW: a REAL synth WAV decodes to the buckets the doc renders (decode → grammar chain)", async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // A deliberately SHAPED wave: three loud/quiet arms so the peaks differ.
  const wav = path.join(OUT_DIR, "wave-test.wav");
  await synthWav(wav, [
    "-f", "lavfi", "-i", "sine=frequency=220:duration=1,volume=1.0",
    "-f", "lavfi", "-i", "sine=frequency=220:duration=1,volume=0.15",
    "-f", "lavfi", "-i", "sine=frequency=220:duration=1,volume=0.5",
    "-filter_complex", "[0:a][1:a][2:a]concat=n=3:v=0:a=1",
    "-ar", "48000", "-ac", "1",
  ]);
  const buckets = wavPeakBuckets(fs.readFileSync(wav), PODCAST_WAVEFORM_BUCKETS);
  ok(buckets !== null, "the decoder reads the studio WAV");
  if (!buckets) return;
  eq(buckets.length, PODCAST_WAVEFORM_BUCKETS);
  // The loud arm (first third) peaks: the first third of the buckets sits
  // above the quiet arm's third (the decode tracks the audio's shape).
  const firstThird = buckets.slice(0, Math.floor(PODCAST_WAVEFORM_BUCKETS / 3));
  const quietThird = buckets.slice(Math.floor(PODCAST_WAVEFORM_BUCKETS / 3), Math.floor((2 * PODCAST_WAVEFORM_BUCKETS) / 3));
  ok(
    firstThird.reduce((a, b) => a + b, 0) / firstThird.length > quietThird.reduce((a, b) => a + b, 0) / quietThird.length,
    "the decoded peaks TRACK the audio: the loud arm outranks the quiet arm",
  );
  // The doc renders those EXACT buckets as the bars.
  const plan = compilePodcastPlan(SEGMENTED_BRIEF);
  const waves = new Map([[plan.turns[0].id, buckets] as const]);
  const doc = podcastGraphicsDoc(plan, "16:9", waves);
  const chart = doc.scenes[0]?.elements.find((el) => el.kind === "barChart");
  ok(chart && chart.bar, "the first turn carries its wave");
  if (chart?.bar) {
    eq(
      chart.bar.data.map((d) => d.value),
      buckets.map((b) => Math.round(b * 100)),
      "the doc's bars ARE the decoded audio peaks",
    );
  }
  // A junk buffer returns null — the honesty branch, never a fake wave.
  eq(wavPeakBuckets(Buffer.from("not a wav"), PODCAST_WAVEFORM_BUCKETS), null);
});

// --- THE GOLDEN RENDER (the shared substrate, chromium + ffmpeg) ---------------

await test("SUBSTRATE PARITY: the podcast doc renders a real MP4 through the shared graphics engine", async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const plan = compilePodcastPlan(SEGMENTED_BRIEF);

  // The REAL audio: synth a shaped WAV per turn (the voiceover stage's
  // stand-in), decode the peaks, and compile WITH them — the golden has
  // real waves on every turn.
  const waves = new Map<string, number[]>();
  const voFiles = new Map<string, string>();
  for (let i = 1; i <= plan.turns.length; i++) {
    const f = path.join(OUT_DIR, `vo-s${i}.wav`);
    const vol = 0.3 + ((i * 7) % 5) * 0.15;
    await synthWav(f, [
      "-f", "lavfi", "-i", `sine=frequency=${180 + i * 30}:duration=2.2`,
      "-af", `volume=${vol.toFixed(2)},afade=t=in:d=0.1,afade=t=out:st=1.9:d=0.2`,
      "-ar", "48000", "-ac", "2",
    ]);
    voFiles.set(`scene-${i}`, f);
    const buckets = wavPeakBuckets(fs.readFileSync(f), PODCAST_WAVEFORM_BUCKETS);
    if (buckets) waves.set(plan.turns[i - 1].id, buckets);
  }
  eq(waves.size, plan.turns.length, "every turn's REAL audio decoded");

  // The clock law: measured VO + tail beats the estimate — the expectation
  // feeds the SAME measured map the render resolves.
  const { wavDurationSec } = await import("../src/lib/ibismuh/wav");
  const voMs = new Map<string, number>();
  for (const [sceneId, file] of voFiles) {
    voMs.set(sceneId, Math.round(wavDurationSec(fs.readFileSync(file)) * 1000));
  }

  const doc = podcastGraphicsDoc(plan, "16:9", waves);
  const validated = validateGraphicsDoc(doc);
  ok(validated.doc !== null, `the validator admits the doc (errors: ${validated.errors.slice(0, 3).join(" · ")})`);
  const budget = graphicsBudgetReport(validated.doc ?? doc);
  ok(budget.ok, `the preflight admits the doc (${budget.frames}/${budget.wall} frames)`);
  ok(
    doc.scenes.every((s) => s.elements.some((el) => el.kind === "barChart")),
    "every turn's scene carries its REAL waveform",
  );

  const sceneMs = graphicsSceneDurationsMs(doc, voMs);
  const framePlan = framePlanWindows(sceneMs, doc.fps);
  const deliveredSec = framePlan.scenes.reduce((a, w) => a + w.deliveredSec, 0);
  ok(deliveredSec > 0, `the delivered clock is ${deliveredSec.toFixed(2)}s`);

  console.log("  [render] the conversation goes through the REAL engine (chromium + ffmpeg)…");
  const result = await renderGraphics(doc, {
    outDir: path.join(OUT_DIR, "golden"),
    voFiles,
    onProgress: () => {},
  });

  ok(fs.existsSync(result.file), "final.mp4 exists — the golden podcast landed");
  eq(result.scenes.length, plan.turns.length, "one per-turn encode each (the graphics machinery, untouched)");

  const { stdout } = await execFileP("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", result.file]);
  const probed = Number(JSON.parse(stdout).format?.duration ?? 0);
  ok(Math.abs(probed - deliveredSec) < 0.2, `the probed duration matches the delivered clock (${probed.toFixed(2)}s ≈ ${deliveredSec.toFixed(2)}s)`);

  const qc = await runQcReport({
    mp4Path: result.file,
    videoDuration: probed,
    narrationSec: null,
    srtPath: null,
  });
  ok(qc.ok !== false, `the QC battery passes on the golden podcast (${JSON.stringify(qc).slice(0, 160)})`);

  const receipt = podcastQualityReceipt(plan, waves);
  fs.writeFileSync(
    path.join(OUT_DIR, "golden-receipt.json"),
    JSON.stringify({ brief: plan.brief, receipt, probedSec: probed, deliveredSec }, null, 2) + "\n",
  );
  console.log(`  [render] golden podcast: ${probed.toFixed(2)}s, ${plan.turns.length} turns, all waves real`);
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
