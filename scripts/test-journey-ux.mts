// test-journey-ux.mts — the creation-to-render journey UX battery.
//
// A PURE source-pin harness (no DB, no network, no ffmpeg): it pins the
// honest-state laws the journey task added, by reading the touched sources —
//
//   A. WORKSPACE FAILURE IS NOT EMPTINESS (G2) — workspace-view renders a
//      retryable ErrorState on a failed detail fetch (the pending id rides
//      the error), keeps the honest EmptyState for a genuine 404, and never
//      wipes a loaded project on a background refresh failure.
//   B. STALENESS IS VISIBLE (G3) — poll.ts's RenderStatus carries the
//      staleness verdict; production-workspace derives it read-time, refetches
//      whenever the content moves, renders the non-fresh banner next to the
//      player, and gates its re-render CTA through renderGateReason (the ONE
//      gate law) — a locked gate shows its unlock sentence, never a dead
//      button.
//   C. ELAPSED IS OBSERVED, NEVER FABRICATED (G6) — the render progress
//      carries elapsedSec computed from the poll's own ticks (started at
//      request acceptance), and no invented percentage/ETA exists.
//   D. RETRIEVAL WITHOUT A DETOUR (G8) — the library card's download rides
//      the SAME authorized mp4 route (?download=1) the deck uses.
//   E. NO PREMATURE CREATION (B-phase law) — the type cards set brief state
//      only; nothing POSTs from the picker.
//
// Run: npm run test:journey-ux   (part of check)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const _root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(_root);

// --- the sequential harness block (copied from scripts/test-render-cta-lockstep.mts) ---

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

type PlanEntry = { kind: "suite"; name: string } | { kind: "test"; name: string; fn: () => void | Promise<void> };
const PLAN: PlanEntry[] = [];

function suiteStart(name: string) {
  PLAN.push({ kind: "suite", name });
}

function test(name: string, fn: () => void | Promise<void>) {
  PLAN.push({ kind: "test", name, fn });
}

function ok(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

/** Read a repo source file (relative to the root) as text. */
function src(rel: string): string {
  const p = path.join(_root, rel);
  if (!fs.existsSync(p)) throw new Error(`missing source file: ${rel}`);
  return fs.readFileSync(p, "utf8");
}

// --- fixtures -------------------------------------------------------------------

const WORKSPACE_VIEW = "src/components/ibismuh/views/workspace-view.tsx";
const WORKSPACE = "src/components/ibismuh/production-workspace.tsx";
const POLL = "src/lib/ibismuh/poll.ts";
const LIBRARY = "src/components/ibismuh/views/library-view.tsx";
const CREATE_VIEW = "src/components/ibismuh/views/create-view.tsx";

// --- plan -----------------------------------------------------------------------

suiteStart("A — workspace failure is not emptiness (G2)");

test("a failed detail fetch renders the retryable ErrorState with the pending id preserved", () => {
  const t = src(WORKSPACE_VIEW);
  ok(t.includes("Could not open the project"), "the designed failure state exists");
  ok(t.includes("ErrorState") && t.includes("RetryButton"), "ErrorState + RetryButton render the failure");
  ok(
    /setLoadError\(e instanceof LoadStatusError && e\.status === 404 \? null : \{ videoId: focusVideoId \}\)/.test(t),
    "404 stays the honest empty; every other failure carries its videoId for the retry"
  );
  ok(
    /const id = loadError\.videoId;\s*setLoadError\(null\);\s*setFocusVideoId\(id\);/.test(t),
    "Retry re-issues the SAME load (the selection survives)"
  );
});

test("a non-2xx detail response throws into the failure path (never parses as empty)", () => {
  const t = src(WORKSPACE_VIEW);
  ok(
    /if \(!r\.ok\) throw new LoadStatusError\(r\.status\);/.test(t),
    "the load throws before parsing — a failed response cannot masquerade as 'no project'"
  );
});

suiteStart("B — staleness is visible (G3)");

test("RenderStatus carries the staleness verdict", () => {
  const t = src(POLL);
  ok(t.includes("export interface RenderStalenessStatus"), "the client-side staleness type exists");
  ok(
    /staleness\?: RenderStalenessStatus \| null;/.test(t),
    "RenderStatus.staleness is declared (the GET /render payload is no longer dropped)"
  );
});

test("the workspace derives the verdict read-time and refetches when content moves", () => {
  const t = src(WORKSPACE);
  ok(
    /const renderStaleness: RenderStalenessStatus \| null = video\?\.hasVideo\s*\?\s*renderStalenessState\s*:\s*null;/.test(t),
    "no final ⇒ no verdict (derived, never stale-flagged)"
  );
  ok(
    /\}, \[video\?\.id, video\?\.updatedAt, video\?\.hasVideo\]\);/.test(t),
    "the verdict re-proves itself on every content move (updatedAt is the row's clock)"
  );
  ok(t.includes("renderStaleness && renderStaleness.status !== \"fresh\""), "the non-fresh banner renders");
});

test("the banner's re-render CTA rides the ONE gate law — never a dead button", () => {
  const t = src(WORKSPACE);
  ok(
    /renderDisabledReason \? \(/.test(t),
    "the banner keys its CTA off the shared gate verdict"
  );
  ok(
    /\{renderDisabledReason\}<\/span>/.test(t),
    "a locked gate renders its unlock sentence"
  );
  ok(
    /disabled=\{Boolean\(busy\)\}[\s\S]{0,300}?Re-render/.test(t),
    "an open gate renders the Re-render action (busy-guarded)"
  );
});

suiteStart("C — elapsed is observed, never fabricated (G6)");

test("renderProgress carries elapsedSec from the poll's own ticks", () => {
  const t = src(WORKSPACE);
  ok(
    /elapsedSec: Math\.round\(\(Date\.now\(\) - startedAt\) \/ 1000\)/.test(t),
    "elapsed is computed from the accepted-request timestamp"
  );
  ok(t.includes("elapsed"), "the UI speaks the elapsed time");
  ok(!/%\s*\+\s*100|Math\.random\(\)\s*\*\s*\d+\s*%\s*complete/.test(t), "no invented percentage exists");
});

suiteStart("D — retrieval without a detour (G8)");

test("the library card downloads through the SAME authorized mp4 route", () => {
  const t = src(LIBRARY);
  ok(
    /href=\{`\/api\/videos\/\$\{v\.id\}\/mp4\?download=1`\}/.test(t),
    "the card's download uses /api/videos/[id]/mp4?download=1 (tenant-checked, attachment disposition)"
  );
  ok(!/window\.location\.href/.test(t), "no location-assign navigation");
});

suiteStart("E — no premature creation from the picker (Phase B law)");

test("the type cards only set brief state — nothing POSTs from step 0", () => {
  const t = src(CREATE_VIEW);
  const step0 = t.slice(t.indexOf("{step === 0 && ("), t.indexOf("{step === 1 && ("));
  ok(step0.includes("setFormat(t.format)"), "card click sets the brief's format");
  ok(step0.includes("setRenderMode(t.renderMode)"), "card click sets the brief's render mode");
  ok(!step0.includes("api(") && !step0.includes("fetch("), "no request fires from the picker");
  ok(!step0.includes("createVideo"), "no project is created from the picker");
});

test("the character hint speaks the honest state and offers the Cast path", () => {
  const t = src(CREATE_VIEW);
  ok(
    /pickedType === "character" && characterId === "none"/.test(t),
    "the hint keys on the honest state (character picked, no cast member)"
  );
  ok(t.includes("runs as a Scene story"), "the hint names the truthful fallback");
  ok(t.includes(`setView("cast")`), "the Cast path is one click away");
});

suiteStart("Video type routing");
test("all eight choices survive shared render modes and point to supported workspace areas", async () => {
  const { LANE_ORDER, LANE_CONTRACTS } = await import("../src/lib/ibismuh/lane-contracts");
  const { generationLane, generationFlows, requiresStudioPlan, compatibleLane } = await import("../src/lib/ibismuh/generation-flow");
  for (const type of LANE_ORDER) {
    const { format, renderMode } = LANE_CONTRACTS[type];
    // G5 — the character lane is only REAL once a cast member rides the
    // brief: without one the honest derivation is a Scene story (the picker
    // hint names it, the E2E picker battery pins the unpressed card). Every
    // OTHER lane's explicit pick survives untouched.
    const expected = type === "character" ? "story" : type;
    ok(generationLane(type, format, renderMode, false) === expected, type + " selection lost");
    ok(compatibleLane(type, format, renderMode) === type, type + " request lost");
    ok(requiresStudioPlan(type) === (type === "podcast" || type === "advertisement"), type + " handoff");
    const areas = generationFlows[type].map(([area]) => area);
    ok(areas[0] === "director" && areas.includes("inspector"), type + " needs script and audio");
    ok(type === "classic" ? areas.length === 2 : areas.includes("timeline") && areas.includes("storyboard"), type + " editor");
  }
  ok(generationLane("character","story","kenburns",true) === "character", "the character pick survives once a cast member rides");
  ok(generationLane("podcast","story","whiteboard",false) === "whiteboard", "stale podcast after style change");
  ok(generationLane(null,"story","graphics",false) === "graphics2d", "legacy graphics draft");
  ok(compatibleLane("story","story","stock") === undefined, "stock cannot send a contradictory lane");
  ok(compatibleLane("character","story","animated") === undefined, "animated cannot send a contradictory lane");
});

suiteStart("Editable production plans");
test("briefs round trip beside render documents, with strict separation between editors", async () => {
  const { writePlannedGraphics, readEditorBrief } = await import("../src/lib/ibismuh/editor-brief");
  const { parseGraphicsProject, serializeGraphicsProject } = await import("../src/lib/ibismuh/graphics/types");
  const { parseAdBrief, compileAdPlan, adGraphicsDoc } = await import("../src/lib/ibismuh/advertisement/grammar");
  const { parsePodcastBrief, compilePodcastPlan, podcastGraphicsDoc } = await import("../src/lib/ibismuh/podcast/grammar");
  const ad = parseAdBrief({ product: "Studio", objective: "Write a script", cta: "Try today" });
  const episode = parsePodcastBrief({
    showTitle: "Studio Talk", topic: "Illustrations", speakers: ["Ada", "Tola"],
    segments: [{speaker: "Ada", text: "Where do you begin?"}, {speaker: "Tola", text: "With a sketch."}],
  });
  const doc = adGraphicsDoc(compileAdPlan(ad), "9:16");
  const saved = writePlannedGraphics(1, doc, "advertisement", "9:16", ad);
  const restored = readEditorBrief(saved, "advertisement", parseAdBrief);
  ok(restored?.aspect === "9:16" && restored.brief.cta === ad.cta, "restore ad format and call to action");
  ok(parseGraphicsProject(saved)?.rev === 1, "graphics reader accepts the new envelope");
  ok(!readEditorBrief(saved, "podcast", parsePodcastBrief), "never import the wrong source");
  ok(!readEditorBrief(serializeGraphicsProject({ rev: 1, doc }), "advertisement", parseAdBrief), "legacy documents remain readable without a source");
  ok(!readEditorBrief('{"editor":{"lane":"advertisement","aspect":"16:9","brief":{}}}',"advertisement",parseAdBrief), "invalid briefs are ignored");
  const podcast = podcastGraphicsDoc(compilePodcastPlan(episode), "1:1");
  const raw = writePlannedGraphics(4, podcast, "podcast", "1:1", episode);
  const result = readEditorBrief(raw, "podcast", parsePodcastBrief);
  ok(result?.brief.segments?.[1]?.text === "With a sketch." && result.aspect === "1:1", "restore dialogue");
  ok(parseGraphicsProject(raw)?.rev === 4, "episode render document remains valid");
});

suiteStart("Scene review");
test("review respects saved scene identity and only proposes longer cuts for measured audio", async () => {
  const { sceneReview } = await import("../src/lib/ibismuh/scene-review");
  const { GRAPHICS_BUDGETS } = await import("../src/lib/ibismuh/graphics/types");
  const { WB_BUDGETS } = await import("../src/lib/ibismuh/whiteboard/storyboard");
  const saved = [
    { id: "first", narration: "Opener", durationMs: 5000 },
    { id: "second", narration: "Example", durationMs: 5000 },
  ];
  const scenes = [{ ...saved[1], narration: "Rewritten" }, saved[0], { id: "auto", narration: "Close" }];
  const voice = { first: 7000, second: 5300, auto: 9000 };
  for (const limits of [GRAPHICS_BUDGETS, WB_BUDGETS]) {
    const review = sceneReview(scenes, 0, saved, voice, limits);
    ok(review?.restore === saved[1] && review.mismatch, "find saved scene by id after reordering");
    ok(review.target === 5650 && review.nextClipped === 1, "extend to voice plus tail");
    const next = sceneReview(scenes, 1, saved, voice, limits);
    ok(next?.nextClipped === 0 && !next.restore, "wrap the review, skip automatic scenes");
    ok(!sceneReview(scenes, 2, saved, voice, limits)?.target, "leave automatic clocks untouched");
    ok(!sceneReview(scenes, 1, saved, { first: 4800 }, limits)?.target, "never shorten");
    ok(!sceneReview(scenes, 1, saved, undefined, limits)?.target, "no advice from estimates");
    const over = sceneReview(scenes, 1, saved, {first: limits.sceneDurationMsMax}, limits);
    ok(over?.tooLong && !over.target, "respect the scene duration budget");
    const full = sceneReview(scenes, 1, saved, voice, { ...limits, projectExplicitDurationMsMax: 11000 });
    ok(full?.tooLong && !full.target, "account for sibling scenes in the project budget");
    ok(scenes[1].durationMs === 5000 && saved[1].narration === "Example", "leave both inputs intact");
  }
});

// --- run (the sequential harness block) ----------------------------------------

for (const entry of PLAN) {
  if (entry.kind === "suite") {
    suite = entry.name;
    console.log(`\n◆ ${entry.name}`);
    continue;
  }
  try {
    await entry.fn();
    passed++;
    console.log(`  ✓ ${entry.name}`);
  } catch (err) {
    failed++;
    const msg = err instanceof Error ? err.message : String(err);
    failures.push(`[${suite}] ${entry.name} — ${msg}`);
    console.error(`  ✗ ${entry.name} — ${msg}`);
  }
}

console.log(`\n${passed} passed, ${failed} failed${failures.length ? ":" : ""}`);
for (const f of failures) console.log(`  ✗ ${f}`);
process.exit(failed > 0 ? 1 : 0);
