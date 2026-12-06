// test-engine-retry.mts — the storyboard-retry dispatch battery.
//
// A PURE source-pin harness (no DB, no network, no ffmpeg): it pins, by
// reading the touched sources, that —
//
//   A. THE ONE DISPATCH LAW  — src/lib/ibismuh/engine-retry.ts exists, is
//                             pure (zero imports), exports the lane resolver,
//                             the probe path and the doc-presence test, and
//                             BEHAVES (imported and run against the shapes).
//   B. LOCKSTEP              — create-view's retryStoryboardLeg dispatches
//                             through the shared law and the retry path in
//                             resumeStage passes the ROW's renderMode; the
//                             old wrong-dispatch shape (an unconditional
//                             startStoryboard(video.id) in the storyboard
//                             retry branch) is GONE.
//   C. THE PROBE CONTRACT    — the engine GETs answer with a NULL doc field
//                             when no scaffold exists (whiteboard `project`,
//                             graphics `doc`) and the scaffold POSTs refuse
//                             an existing doc with 409 (force regenerates) —
//                             so the probe-first retry can never silently
//                             regenerate over a user's edited doc.
//
// Run: npm run test:engine-retry   (part of check)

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

function eq<T>(actual: T, expected: T, label = "value") {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) throw new Error(`${label}: expected ${b}, got ${a}`);
}

/** Read a repo source file (relative to the root) as text. */
function src(rel: string): string {
  const p = path.join(_root, rel);
  if (!fs.existsSync(p)) throw new Error(`missing source file: ${rel}`);
  return fs.readFileSync(p, "utf8");
}

// --- fixtures -------------------------------------------------------------------

const ENGINE_RETRY = "src/lib/ibismuh/engine-retry.ts";
const CREATE_VIEW = "src/components/ibismuh/views/create-view.tsx";
const WB_ROUTE = "src/app/api/videos/[id]/whiteboard/route.ts";
const GFX_ROUTE = "src/app/api/videos/[id]/graphics/route.ts";
const WB_SCAFFOLD = "src/app/api/videos/[id]/whiteboard/scaffold/route.ts";
const GFX_SCAFFOLD = "src/app/api/videos/[id]/graphics/scaffold/route.ts";

// --- plan -----------------------------------------------------------------------

suiteStart("A — the one dispatch law (engine-retry.ts)");

test("the module exists, is PURE (zero imports), and exports the three helpers", () => {
  const t = src(ENGINE_RETRY);
  ok(!/^import\s/m.test(t) && !/^const .*require\(/m.test(t), "engine-retry.ts stays pure — no imports, no require");
  for (const name of ["engineLaneOf", "engineDocProbePath", "engineDocPresent"]) {
    ok(t.includes(`export function ${name}`), `exports ${name}`);
  }
});

test("engineLaneOf resolves exactly the two engine lanes and nothing else", async () => {
  const { engineLaneOf } = await import("../src/lib/ibismuh/engine-retry.ts");
  eq(engineLaneOf("whiteboard"), "whiteboard", "whiteboard lane");
  eq(engineLaneOf("graphics"), "graphics", "graphics lane");
  for (const other of ["kenburns", "slides", "stock", "animated", "", "whiteboardx"]) {
    eq(engineLaneOf(other), null, `non-engine mode "${other}"`);
  }
});

test("engineDocProbePath mounts the lane's own GET route", async () => {
  const { engineDocProbePath } = await import("../src/lib/ibismuh/engine-retry.ts");
  eq(engineDocProbePath("whiteboard"), "whiteboard", "whiteboard probe");
  eq(engineDocProbePath("graphics"), "graphics", "graphics probe");
});

test("engineDocPresent reads the probe's null-doc contract, fail-safe on garbage", async () => {
  const { engineDocPresent } = await import("../src/lib/ibismuh/engine-retry.ts");
  // whiteboard probes answer { project: <doc|null> }
  eq(engineDocPresent("whiteboard", { project: { scenes: [] } }), true, "whiteboard doc present");
  eq(engineDocPresent("whiteboard", { project: null }), false, "whiteboard doc absent");
  // graphics probes answer { doc: <doc|null> }
  eq(engineDocPresent("graphics", { doc: { scenes: [] } }), true, "graphics doc present");
  eq(engineDocPresent("graphics", { doc: null }), false, "graphics doc absent");
  // fail-safe: a failed request / unexpected shape reads ABSENT → re-scaffold
  // (the scaffold route itself 409s if a doc quietly landed in between).
  eq(engineDocPresent("whiteboard", null), false, "null payload");
  eq(engineDocPresent("graphics", "garbage"), false, "string payload");
  eq(engineDocPresent("whiteboard", {}), false, "missing field");
  // cross-lane honesty: a graphics payload's doc field must NOT satisfy a
  // whiteboard probe (the wrong-field shape is absent for that lane).
  eq(engineDocPresent("whiteboard", { doc: { scenes: [] } }), false, "wrong field for lane");
});

suiteStart("B — lockstep: the retry rides the autopilot's dispatch law");

test("create-view imports the dispatch law and retryStoryboardLeg dispatches through it", () => {
  const t = src(CREATE_VIEW);
  ok(t.includes('from "@/lib/ibismuh/engine-retry"'), "create-view imports engine-retry");
  ok(
    /const retryStoryboardLeg = useCallback\(\s*\(\s*id: string, laneRenderMode: string\s*\) => \{\s*const lane = engineLaneOf\(laneRenderMode\);/.test(t),
    "retryStoryboardLeg resolves the lane through engineLaneOf"
  );
  ok(t.includes("engineDocProbePath(lane)"), "the retry probes the lane's own GET route");
  ok(t.includes("engineDocPresent(lane, payload)"), "the retry consults the doc-presence law");
  ok(
    /engineDocPresent\(lane, payload\)\s*\?\s*[\s\S]*?\.then\(\(d\) => d\.video\)\s*:\s*startEngineDoc\(id, lane, direction\)/.test(t),
    "a landed doc satisfies the stage (refetch); an absent doc re-scaffolds with the autopilot's DirectionChoice"
  );
});

test("the retry rebuilds the SAME DirectionChoice the autopilot sent (whiteboard-only, catalogue-pinned version)", () => {
  const t = src(CREATE_VIEW);
  ok(
    /const direction: DirectionChoice \| null =\s*lane === "whiteboard" && selectedDirection && directionCatalog\s*\?\s*\{\s*id: selectedDirection,\s*version: directionCatalog\.currentVersions\[selectedDirection\],\s*\}\s*:\s*null;/.test(t),
    "the retry's DirectionChoice derivation mirrors the autopilot's"
  );
});

test("the storyboard retry branch passes the ROW's renderMode (never a stale local)", () => {
  const t = src(CREATE_VIEW);
  ok(
    /retryStoryboardLeg\(video\.id, video\.renderMode\)/.test(t),
    "resumeStage dispatches with video.renderMode"
  );
  ok(
    !/stage === "storyboard"\) \{[\s\S]{0,400}?startStoryboard\(video\.id\)/.test(t),
    "the old wrong-dispatch (unconditional startStoryboard in the retry branch) is gone"
  );
});

test("the retry keeps runStage's VideoDTO contract and preserves work on failure", () => {
  const t = src(CREATE_VIEW);
  ok(
    /runStage\("storyboard", \(\)\s*=>\s*retryStoryboardLeg\(video\.id, video\.renderMode\)/.test(t),
    "the dispatch rides runStage (same error state + preserved form)"
  );
});

suiteStart("C — the probe contract (the GETs and the 409 walls)");

test("the whiteboard GET answers { project } — null when no doc exists", () => {
  const t = src(WB_ROUTE);
  ok(/(let|const) project = doc\?\.project \?\? null;/.test(t), "the GET resolves project from the doc (null when absent — reassigned post-validation)");
  ok(/return NextResponse\.json\(\{\s*project,/.test(t), "the success payload carries the project field");
});

test("the graphics GET answers { doc } — null when no doc exists", () => {
  const t = src(GFX_ROUTE);
  ok(/const doc = env\?\.doc \?\? null;/.test(t), "the GET resolves doc from the envelope (null when absent)");
  ok(/return NextResponse\.json\(\{\s*doc,/.test(t), "the success payload carries the doc field");
});

test("both scaffold POSTs refuse an existing doc with 409 (force regenerates — never the retry's default)", () => {
  const wb = src(WB_SCAFFOLD);
  const gfx = src(GFX_SCAFFOLD);
  ok(wb.includes("already has a whiteboard project"), "the whiteboard scaffold names the 409");
  ok(gfx.includes("already has a graphics doc"), "the graphics scaffold names the 409");
  ok(wb.includes("status: 409") && gfx.includes("status: 409"), "both refusals are 409s");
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
