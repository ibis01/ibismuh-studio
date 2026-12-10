#!/usr/bin/env node
/**
 * advertisement-engine — THE S4 BATTERY (multi-engine Phase 3, Gate-H).
 *
 * The advertisement lane's per-engine quality contract, enforced. Every
 * registry-declared criterion (LANE_CONTRACTS.advertisement.qualityCriteria)
 * is pinned HERE, plus the honesty laws the engine lives by:
 *
 *   IDENTITY     — the advertisement contract seats in both surfaces'
 *                  registries; the shared story+graphics execution is
 *                  DECLARED (SHARED_RENDER_MODES), the queue kind rides
 *                  graphics, the workspace maps to a real component file.
 *   PURITY       — the planner imports the graphics grammar, the house
 *                  timing model and the cliché detector only: no provider/
 *                  llm/db import (deterministicWithoutProvider = true is a
 *                  DECLARATION the battery verifies at the import-graph
 *                  level, not prose).
 *   DETERMINISM  — the same brief compiles byte-identical plans and
 *                  byte-identical GraphicsDocs (writeGraphicsDoc bytes).
 *   HONEST COPY  — the engine invents NOTHING: a numberless brief renders
 *                  no counter and cites nothing; a numbered brief renders
 *                  exactly ONE counter with the brief's own value, cited
 *                  "creator brief"; the graphics2d pseudo-stat law does
 *                  NOT cross into advertising (pinned negatively).
 *   CTA LAW      — the closing shot is always the call to action (the
 *                  playbook's cta-present check, engine-enforced at
 *                  compile time; derived from the product when absent).
 *   HOOK LAW     — the deterministic hook score: product/audience/number/
 *                  cliché-free reasons are citable; a banned opener
 *                  withholds its 10 (the opening-intelligence detector).
 *   PACING LAW   — every shot's estimate rides the ONE house clock; the
 *                  band violations are DECLARED in the receipt, never
 *                  silent.
 *   SUBSTRATE    — the compiled doc passes the REAL graphics validator and
 *                  the REAL preflight, and a full render through the shared
 *                  graphics substrate (chromium + ffmpeg) lands a golden
 *                  MP4 whose probed duration matches the delivered clock —
 *                  the acceptance criterion "renders a golden MP4 through
 *                  the shared substrate".
 *   DISPATCH     — planLane routes the lane to planAdvertisement (the
 *                  guarded contract); the universal LaneScene emission
 *                  carries components + beat receipts.
 *
 * Receipts land under validation/advertisement/ (gitignored — the 535c90e
 * law). Run: npm run test:advertisement-engine   (CI step; needs ffmpeg +
 * chromium for the substrate section, like the whiteboard smoke render).
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

import {
  LANE_CONTRACTS,
  LANE_ORDER,
  SHARED_RENDER_MODES,
  WORKSPACE_COMPONENTS,
  computeLaneContractFingerprint,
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
  AD_SHOT_MS_MAX,
  AD_TOTAL_MS_MAX,
  adGraphicsDoc,
  adHookScore,
  adQualityReceipt,
  adVideoScenes,
  compileAdPlan,
  deriveCta,
  parseAdBrief,
  AdBriefError,
  hookLine,
  type AdBrief,
} from "../src/lib/ibismuh/advertisement/planner";
import { runQcReport } from "../src/lib/ibismuh/qc";

const execFileP = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve("validation/advertisement");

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

// ---------------------------------------------------------------------------
// The fixtures — a FULL brief (every field) and a THINNED brief (product only)
// ---------------------------------------------------------------------------

const FULL_BRIEF: AdBrief = {
  product: "Acme Training Peaks",
  audience: "first-time marathoners",
  objective: "A 12-week plan that takes you from couch to your first 10K",
  cta: "Start your first week today",
};
const THIN_BRIEF: AdBrief = { product: "Acme Training Peaks" };

// --- IDENTITY ----------------------------------------------------------------

await test("IDENTITY: the advertisement contract seats in the registry with its declared execution", () => {
  ok(LANE_ORDER.includes("advertisement"), "the lane joins LANE_ORDER");
  const c = LANE_CONTRACTS.advertisement;
  eq(c.format, "story");
  eq(c.renderMode, "graphics", "the shared-execution law: the ad rides the graphics renderMode");
  eq(c.queueJobKind, "graphics", "the ad render rides the graphics job — no new queue kind");
  eq(c.analyticsId, "lane.advertisement");
  eq(c.engineCapabilities.deterministicWithoutProvider, true);
  eq([...c.engineCapabilities.requiresProvider], ["voice-provider"]);
  ok(c.qualityCriteria.length >= 1, "quality criteria declared (ADR 0006)");
  eq(validateLaneRegistry(), [], "the registry validates clean with the lane in it");
});

await test("IDENTITY: the workspace maps to a REAL component file (fs-checked)", () => {
  const c = LANE_CONTRACTS.advertisement;
  eq(c.workspace, "advertisement-studio");
  const component = WORKSPACE_COMPONENTS[c.workspace];
  ok(fs.existsSync(path.resolve(here, "..", component)), `the ad studio component exists at ${component}`);
});

await test("IDENTITY: the shared-renderMode declaration covers graphics, and the stamp is pinned", () => {
  // The SHARED_RENDER_MODES law lives in the registry — the battery pins
  // the declaration and the lane's presence in the fingerprint surface.
  ok(SHARED_RENDER_MODES.includes("kenburns") && SHARED_RENDER_MODES.includes("graphics"), "the shared set declares both deliberate sharings");
  ok(computeLaneContractFingerprint().length === 64, "the fingerprint computes over the surface including advertisement");
});

// --- PURITY ------------------------------------------------------------------

await test("PURITY: the engine imports the grammar, the clock and the detector only (fs-checked)", () => {
  // grammar.ts is the CLIENT-SAFE core (the Ad Studio compiles its preview
  // through it) — it must not reference the planner barrel or any
  // server-only module, or the Turbopack client graph dies on fs/promises.
  const grammar = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/advertisement/grammar.ts"), "utf8");
  for (const banned of ['from "../planners', 'from "../providers', 'from "./providers', "chatJson", "tenant-db", "@/lib/db", "prisma", "fetch(", "child_process"]) {
    ok(!grammar.includes(banned), `the ad grammar must not reference "${banned}" — a planner that calls out is a metered side effect, and the client graph must stay pure`);
  }
  // Slice A — the shared text/timing primitives moved to the NEUTRAL kernel
  // (render-kernel/text.ts); the pin follows the one source, not the old
  // whiteboard path.
  for (const required of ["../graphics/native-defaults", "../opening-intelligence", "../render-kernel/text"]) {
    ok(grammar.includes(required), `the ad grammar must ride the shared module: ${required}`);
  }
  ok(!grammar.includes('"../whiteboard/'), "the ad grammar must not import a whiteboard module (the import-direction law)");
  // planner.ts (the server-side planLane seam) may import the barrel for
  // sceneShell, but never a provider/llm/db module in its own source.
  const src = fs.readFileSync(path.resolve(here, "..", "src/lib/ibismuh/advertisement/planner.ts"), "utf8");
  for (const banned of ["providers/", "chatJson", "tenant-db", "@/lib/db", "prisma", "fetch(", "child_process"]) {
    ok(!src.includes(banned), `the ad planner seam must not reference "${banned}"`);
  }
});

// --- DETERMINISM -------------------------------------------------------------

await test("DETERMINISM: the same brief compiles byte-identical plans and docs", () => {
  const p1 = compileAdPlan(FULL_BRIEF);
  const p2 = compileAdPlan(FULL_BRIEF);
  eq(JSON.stringify(p1), JSON.stringify(p2), "the AdPlan compiles deterministically");
  const d1 = writeGraphicsDoc(adGraphicsDoc(p1, "16:9"));
  const d2 = writeGraphicsDoc(adGraphicsDoc(p2, "16:9"));
  eq(d1, d2, "the GraphicsDoc compiles byte-identically (writeGraphicsDoc bytes)");
  const d9 = writeGraphicsDoc(adGraphicsDoc(p1, "9:16"));
  ok(d9 !== d1, "the 9:16 surface compiles a DIFFERENT doc (geometry is the aspect's own)");
});

// --- THE BRIEF WALLS ----------------------------------------------------------

await test("BRIEF WALLS: a missing product is a named refusal; junk shapes fail closed", () => {
  let threw: unknown = null;
  try {
    parseAdBrief({});
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof AdBriefError && /needs "product"/.test((threw as Error).message), `got: ${String(threw)}`);
  threw = null;
  try {
    parseAdBrief("not an object");
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof AdBriefError, "a non-object brief is an AdBriefError");
  threw = null;
  try {
    parseAdBrief({ product: "x".repeat(201) });
  } catch (err) {
    threw = err;
  }
  ok(threw instanceof AdBriefError && /brief wall/.test((threw as Error).message), "the 200-char brief wall holds");
  eq(parseAdBrief({ product: "  Acme  " }).product, "Acme", "whitespace collapses");
});

// --- HONEST COPY (no invented claims) ----------------------------------------

await test("HONEST COPY: a numberless brief renders NO counter and cites NOTHING (the pseudo-stat law does not cross into advertising)", () => {
  const plan = compileAdPlan(THIN_BRIEF);
  const receipt = adQualityReceipt(plan);
  eq(receipt.citedNumbers, [], "no numbers — nothing cited");
  const doc = adGraphicsDoc(plan, "16:9");
  const counters = doc.scenes.flatMap((s) => s.elements.filter((el) => el.kind === "counter"));
  eq(counters, [], "no counter element exists in the compiled doc");
  // The narrations carry ONLY the brief's own words + connective tissue.
  ok(plan.shots.every((s) => s.narration.includes(THIN_BRIEF.product) || s.narration === deriveCta(THIN_BRIEF) + "."), "every narration is the creator's own words");
});

await test("HONEST COPY: a numbered brief renders EXACTLY ONE counter with the brief's own value, cited", () => {
  const plan = compileAdPlan(FULL_BRIEF); // "12-week" is the brief's number
  const receipt = adQualityReceipt(plan);
  eq(receipt.citedNumbers, ["12"], "the ONE brief number is cited");
  const doc = adGraphicsDoc(plan, "16:9");
  const counters = doc.scenes.flatMap((s) => s.elements.filter((el) => el.kind === "counter"));
  eq(counters.length, 1, "exactly one counter element");
  const counter = counters[0];
  ok(counter && counter.counter && counter.counter.to === 12, `the counter counts UP to the brief's own 12 (got ${String(counter?.counter?.to)})`);
  const valueShot = plan.shots.find((s) => s.role === "value");
  ok(valueShot?.narration.includes("12-week"), "the value shot speaks the brief's objective verbatim");
});

// --- CTA LAW -------------------------------------------------------------------

await test("CTA LAW: the closing shot is ALWAYS the call to action; absent CTA derives from the product", () => {
  const plan = compileAdPlan(THIN_BRIEF);
  eq(plan.shots[plan.shots.length - 1].role, "cta", "the push-through order is fixed");
  eq(plan.shots[plan.shots.length - 1].narration, `${deriveCta(THIN_BRIEF)}.`);
  eq(deriveCta(THIN_BRIEF), `Try ${THIN_BRIEF.product}`, "the derived CTA carries the creator's product word");
  const receipt = adQualityReceipt(plan);
  eq(receipt.cta.present, true, "the receipt says the CTA lands");
  eq(receipt.cta.sceneId, "shot-4");
  ok(receipt.declared.some((d) => /no CTA in the brief/.test(d)), "the derived CTA is DECLARED, never silent");
});

// --- HOOK LAW ------------------------------------------------------------------

await test("HOOK LAW: the deterministic score cites its reasons; a banned opener withholds its 10", () => {
  const full = adHookScore(hookLine(FULL_BRIEF), FULL_BRIEF);
  eq(full.score, 100, "product + audience + number + cliché-free = 100");
  ok(full.reasons.length >= 4, "the reasons are citable");
  ok(full.cliches.length === 0, "the engine's own hook is cliché-free by construction");

  // The detector is wired: a banned default opener loses the cliché bonus.
  const cliched = adHookScore("Have you ever wondered about Acme Training Peaks?", FULL_BRIEF);
  ok(cliched.cliches.includes("have-you-ever-wondered"), "the opening-intelligence detector fires");
  eq(cliched.score, 75, "the cliché withholds its 10 (the clean hypothetical 85 = 40+20+15+10 — minus the cliché's 10)");

  const thin = adHookScore(hookLine(THIN_BRIEF), THIN_BRIEF);
  eq(thin.score, 70, "product-named, cliché-free, but no audience and no number");
});

// --- PACING LAW ----------------------------------------------------------------

await test("PACING LAW: the band walls are declared, and an over-long brief reports its violations", () => {
  ok(AD_SHOT_MS_MAX > 0 && AD_TOTAL_MS_MAX > AD_SHOT_MS_MAX, "the band constants are sane");
  const quick = adQualityReceipt(compileAdPlan(THIN_BRIEF));
  eq(quick.pacing.violations, [], "the thin plan rides inside the band");
  ok(quick.pacing.shotMs.every((ms) => ms > 0), "every shot carries a positive house-clock estimate");

  const longBrief: AdBrief = {
    product: "Overrun",
    objective: "word ".repeat(120), // ≈ 120 words ≈ 46s — over the 12s band
  };
  const slow = adQualityReceipt(compileAdPlan(longBrief));
  ok(slow.pacing.violations.length >= 1, "the over-band shot is DECLARED");
  ok(slow.pacing.violations.some((v) => /over the 12000ms spotlight band/.test(v)), "the violation names the band wall");
});

// --- SUBSTRATE: validator + preflight (fail-closed, BEFORE chromium) ----------

await test("SUBSTRATE: the compiled doc passes the REAL graphics validator and preflight", () => {
  const doc = adGraphicsDoc(compileAdPlan(FULL_BRIEF), "16:9");
  const v = validateGraphicsDoc(doc);
  ok(v.doc !== null, `the validator admits the doc (errors: ${v.errors.slice(0, 3).join(" · ")})`);
  eq(doc.fps, 30, "the ad doc rides 30 fps (the lane's declared truth)");
  eq(doc.scenes.length, 4, "the spotlight compiles four shots");
  ok(doc.scenes.every((s) => /^scene-\d+$/.test(s.id)), "the scene ids map the WAV layout (scene-N)");
  const deliveredMs = doc.scenes.reduce((a, s) => a + (s.durationMs ?? 0), 0); // estimates ride the clock
  const budget = graphicsBudgetReport(v.doc ?? doc);
  ok(budget.ok, `the preflight admits the doc (${budget.frames}/${budget.wall} frames)`);
  ok(deliveredMs <= AD_TOTAL_MS_MAX, "the doc's own clock stays inside the ad wall");
});

// --- THE SCENES EMISSION -------------------------------------------------------

await test("SCENES: the /videos row emission parses through the REAL scene parser", () => {
  const plan = compileAdPlan(FULL_BRIEF);
  const rows = adVideoScenes(plan);
  const parsed = parseScenes(JSON.stringify(rows));
  eq(parsed.length, 4, "parseScenes accepts all four shots");
  ok(parsed.every((s) => s.narration.length > 0 && s.visual.length > 0), "every scene carries narration + visual (the parser's own filter)");
  eq(parsed[0].camera, "zoom-in", "the spotlight camera law: zoom-only (the playbook's appliedDefaults)");
  eq(parsed[0].rehook, true, "shot 1 rides the rehook");
  eq(parsed[0].sfx, "sting", "the rehook carries the sting");
  eq(parsed[3].rehook, false, "the closing shot does not rehook");
});

// --- DISPATCH (the planLane seam) ----------------------------------------------

await test("DISPATCH: planLane routes the lane; the universal emission carries components + beats", async () => {
  const out = await planLane("advertisement", {
    brief: { topic: FULL_BRIEF.product, script: FULL_BRIEF.objective },
    aspect: "16:9",
    fps: 30,
    voice: "tongtong",
  });
  eq(out.lane, "advertisement");
  eq(out.scenes.length, 4);
  ok(out.scenes.every((s) => (s.components ?? []).length >= 2), "every scene carries a headline + a main component");
  const value = out.scenes[1];
  eq(value.components?.[1]?.kind, "statistic", "the numbered brief's value shot renders a statistic on the universal seam");
  eq(value.components?.[2]?.citation, "creator brief", "the citation rides as the lower-third (data provenance)");
  eq(out.plannerMeta.llmPass, "skipped", "the LLM pass is skipped BY DECLARATION — the deterministic truth is real");
  eq(out.plannerMeta.beats?.length, 4, "the beat receipts ride plannerMeta");
  ok(out.plannerMeta.note?.includes("hook 85/100"), "the receipt note carries the hook score (product+number+cliché-free: 40+20+15+10)");
  // The thin brief through the SAME seam: quote mains, no statistic.
  const thin = await planLane("advertisement", {
    brief: { topic: THIN_BRIEF.product },
    aspect: "16:9",
    fps: 30,
    voice: "tongtong",
  });
  eq(thin.scenes[1].components?.[1]?.kind, "quote", "a numberless value shot renders a pull-quote, never a pseudo-stat");
});

// --- THE GOLDEN RENDER (the shared substrate, chromium + ffmpeg) ---------------

await test("SUBSTRATE PARITY: the ad doc renders a real MP4 through the shared graphics engine", async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const plan = compileAdPlan(FULL_BRIEF);
  const doc = adGraphicsDoc(plan, "16:9");
  // The VO slots: the shots spoken (synth sines — the audio path is
  // exercised; the narration WAVs ride scene-N like the real voiceover).
  const voFiles = new Map<string, string>();
  for (let i = 1; i <= doc.scenes.length; i++) {
    const f = path.join(OUT_DIR, `vo-s${i}.wav`);
    await synthWav(f, [
      "-f", "lavfi", "-i", `sine=frequency=${200 + i * 40}:duration=2.2`,
      "-af", "afade=t=in:d=0.1,afade=t=out:st=1.9:d=0.2,volume=0.8",
      "-ar", "48000", "-ac", "2",
    ]);
    voFiles.set(`scene-${i}`, f);
  }

  // THE CLOCK LAW (explicit > measured VO + tail > estimate — the graphics
  // sceneClocks): the golden's delivered clock is the MEASURED VO clock,
  // so the expectation is computed through the same helper the render uses,
  // fed the SAME measured WAV map.
  const { wavDurationSec } = await import("../src/lib/ibismuh/wav");
  const voMs = new Map<string, number>();
  for (const [sceneId, file] of voFiles) {
    voMs.set(sceneId, Math.round(wavDurationSec(fs.readFileSync(file)) * 1000));
  }
  const sceneMs = graphicsSceneDurationsMs(doc, voMs);
  const framePlan = framePlanWindows(sceneMs, doc.fps);
  const deliveredSec = framePlan.scenes.reduce((a, w) => a + w.deliveredSec, 0);
  ok(deliveredSec > 0 && deliveredSec <= AD_TOTAL_MS_MAX / 1000, `the delivered clock is ${deliveredSec.toFixed(2)}s — inside the ad wall`);

  console.log("  [render] the spotlight goes through the REAL engine (chromium + ffmpeg)…");
  const result = await renderGraphics(doc, {
    outDir: path.join(OUT_DIR, "golden"),
    voFiles,
    onProgress: () => {},
  });

  ok(fs.existsSync(result.file), "final.mp4 exists — the golden ad landed");
  eq(result.scenes.length, 4, "four per-scene encodes recorded (the graphics machinery, untouched)");
  ok(result.scenes.every((s) => fs.existsSync(s.file)), "every per-scene encode landed");

  // The two-clock assert, MEASURED on the artifact (the S136 probe law).
  const { stdout } = await execFileP("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", result.file]);
  const probed = Number(JSON.parse(stdout).format?.duration ?? 0);
  ok(Math.abs(probed - deliveredSec) < 0.2, `the probed duration matches the delivered clock (${probed.toFixed(2)}s ≈ ${deliveredSec.toFixed(2)}s)`);

  // The full QC battery on the golden ad (the ship-gate evidence).
  const qc = await runQcReport({
    mp4Path: result.file,
    videoDuration: probed,
    narrationSec: null,
    srtPath: null,
  });
  ok(qc.ok !== false, `the QC battery passes on the golden ad (${JSON.stringify(qc).slice(0, 200)})`);

  // The receipt files (gitignored — the 535c90e law).
  const receipt = adQualityReceipt(plan);
  fs.writeFileSync(
    path.join(OUT_DIR, "golden-receipt.json"),
    JSON.stringify({ brief: plan.brief, receipt, probedSec: probed, deliveredSec, frames: result.scenes.map((s) => s.frames) }, null, 2) + "\n",
  );
  console.log(`  [render] golden ad: ${probed.toFixed(2)}s, 4 shots, receipt filed`);
});

// --- teardown -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
