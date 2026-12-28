// test-data-states.mts — Phase 2 data-integrity UI pins (pure, no DB, no DOM).
//
// Every fix in this battery is one law: FAILURE IS NOT EMPTINESS. A failed
// fetch must render the designed error state (with a working retry), never
// silently masquerade as "no data yet" — and a late in-flight response must
// never clobber state the user edited while it flew. These tests pin the
// load-bearing source lines so the class cannot regress silently:
//
//   A. LIBRARY VIEW   — list loader throws on non-2xx BEFORE parsing; the
//                       catch keeps the last-good list (no setVideos([])).
//   B. DASHBOARD      — videosFailed exists; quick-start chips gated on the
//                       authoritative empty-studio signal AND fetch success;
//                       failed Recent Projects render an inline error +
//                       retry; the stats retry resets `loading`.
//   C. SETTINGS VIEW  — loadFailed withholds the form (no defaults-as-truth,
//                       no Save); save gate wired; every loader carries a
//                       cancelled guard; loadAi preserves typed keys and
//                       touched provider rows.
//   D. ACCOUNT CARD   — usage failure keeps the last-good usage (no
//                       setUsage(null)) and offers a live retry nonce.
//   E. PLAN CARD      — the !data branch carries a visible Retry button.
//   F. MUSIC CONTROLS — useMusicLibrary checks res.ok so an error body
//                       cannot clear tracks.
//
// Run: npm run test:data-states   (part of check; pure — reads sources only)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

/** Sequential plan: suites and tests run strictly in declaration order. */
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

// --- source-pinning helpers ---------------------------------------------------

function readSrc(rel: string): string {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

/** Slice from the first occurrence of start to the first occurrence of end
 *  AFTER start. Throws with a precise message when either anchor is missing. */
function region(text: string, start: string, end: string, label: string): string {
  const s = text.indexOf(start);
  ok(s >= 0, `${label}: anchor not found: ${JSON.stringify(start)}`);
  const e = text.indexOf(end, s + start.length);
  ok(e >= 0, `${label}: end anchor not found after start: ${JSON.stringify(end)}`);
  return text.slice(s, e + end.length);
}

function at(text: string, needle: string): number {
  const i = text.indexOf(needle);
  ok(i >= 0, `expected load-bearing code not found: ${JSON.stringify(needle)}`);
  return i;
}

// --- A. library-view -----------------------------------------------------------

suiteStart("A. library-view — a failed load is an error state, never an empty library");

test("A.1 the list loader throws on non-2xx BEFORE parsing the body", () => {
  const loader = region(readSrc("src/components/ibismuh/views/library-view.tsx"), "const load = useCallback", "}, [filter]);", "A.1");
  const throwIdx = at(loader, "throw new Error");
  const jsonIdx = at(loader, "r.json()");
  ok(throwIdx < jsonIdx, "the r.ok check must fire before r.json() — an error body must never be parsed into the list");
  ok(loader.includes("if (!r.ok) throw new Error(`HTTP ${r.status}`)"), "the loader must throw a descriptive HTTP error on non-2xx");
});

test("A.2 the catch keeps the last-good list and the designed branches survive", () => {
  const src = readSrc("src/components/ibismuh/views/library-view.tsx");
  eq(src.includes("setVideos([])"), false, "the catch must NOT wipe videos to [] — that is the silent-empty-library bug");
  const catchBlock = region(src, ".catch(() => {", "}, [filter]);", "A.2");
  ok(catchBlock.includes("setLoadError(true)"), "the catch must raise the error state");
  ok(catchBlock.includes("setLoading(false)"), "the catch must end the loading state");
  ok(!catchBlock.includes("setVideos"), "the catch must leave the previous videos array untouched");
  for (const branch of ["<ErrorState", "<RetryButton", "<EmptyState", "<Skeleton"]) {
    ok(src.includes(branch), `the ${branch} render branch must survive the fix`);
  }
});

// --- B. dashboard-view -----------------------------------------------------------

suiteStart("B. dashboard-view — videosFailed separates a failed list from an empty one");

test("B.1 videosFailed exists and is derived from the videos payload, not from emptiness", () => {
  const src = readSrc("src/components/ibismuh/views/dashboard-view.tsx");
  ok(src.includes("const [videosFailed, setVideosFailed] = useState(false);"), "the videosFailed state must be declared");
  ok(src.includes("setVideosFailed(videosData === null);"), "videosFailed must be set exactly when the videos fetch returned nothing usable (null)");
});

test("B.2 the quick-start chips are gated on the authoritative empty-studio signal AND fetch success", () => {
  const src = readSrc("src/components/ibismuh/views/dashboard-view.tsx");
  const gateIdx = src.search(/stats\.total === 0 && !videosFailed/);
  ok(gateIdx >= 0, "the chips gate must reference stats.total === 0 && !videosFailed");
  const chipsIdx = at(src, "Start in one tap");
  ok(gateIdx < chipsIdx, "the gate must sit before the quick-start chips");
  const between = src.slice(gateIdx, chipsIdx);
  ok(between.includes("tf-kicker"), "the gated block must be the chips container that carries the quick-start row");
});

test("B.3 a failed recent-projects fetch renders the section with an honest inline error + retry", () => {
  const src = readSrc("src/components/ibismuh/views/dashboard-view.tsx");
  const failedBranch = region(src, "{videosFailed ? (", ") : videos.length > 0 ? (", "B.3");
  ok(failedBranch.includes("Recent Projects"), "the section header must stay visible on failure");
  ok(failedBranch.includes("Could not load recent projects"), "the failure must be named truthfully inline");
  ok(failedBranch.includes("RetryButton"), "the inline error must carry the shared RetryButton");
});

test("B.4 the stats RetryButton resets loading so the retry shows the skeleton", () => {
  const src = readSrc("src/components/ibismuh/views/dashboard-view.tsx");
  const errState = region(src, 'title="Could not load the dashboard"', "bumpRefresh();", "B.4");
  const loadingIdx = at(errState, "setLoading(true)");
  const bumpIdx = at(errState, "bumpRefresh()");
  ok(loadingIdx < bumpIdx, "the stats retry must setLoading(true) (skeleton back up) before re-running the load effect");
});

// --- C. settings-view -----------------------------------------------------------

suiteStart("C. settings-view — the form is withheld until an authoritative load lands");

test("C.1 loadFailed withholds the form and renders an honest error + retry", () => {
  const src = readSrc("src/components/ibismuh/views/settings-view.tsx");
  ok(src.includes("const [loadFailed, setLoadFailed] = useState(false);"), "the loadFailed state must be declared");
  const failedIdx = src.indexOf("if (loadFailed) {");
  const loadedIdx = src.indexOf("if (!loaded) {");
  ok(failedIdx >= 0, "the loadFailed render branch must exist");
  ok(loadedIdx >= 0, "the skeleton branch must exist");
  ok(failedIdx < loadedIdx, "the error state must render BEFORE (instead of) the skeleton/form");
  const errBlock = region(src, "if (loadFailed) {", "if (!loaded) {", "C.1");
  ok(errBlock.includes("Could not load your settings"), "the failure must be named truthfully");
  ok(errBlock.includes("RetryButton"), "the error state must offer the shared retry");
});

test("C.2 the initial GET checks r.ok AND the response shape, and never merges defaults on failure", () => {
  const src = readSrc("src/components/ibismuh/views/settings-view.tsx");
  const effect = region(src, 'fetch("/api/settings")', "}, [loadJobs, loadYouTube, loadAi, loadScores, loadNonce]);", "C.2");
  ok(effect.includes("if (!r.ok) throw new Error(`HTTP ${r.status}`)"), "a non-2xx body must throw — never parse into the form");
  ok(effect.includes("d?.settings"), "the response shape must be probed via d?.settings");
  ok(effect.includes('typeof s !== "object"'), "a 2xx without a settings object must count as a failed load");
  ok(effect.includes("if (cancelled) return;"), "the main settings effect must carry the stale-response guard");
  const shapeIdx = at(effect, 'typeof s !== "object"');
  const loadedIdx = at(effect, "setLoaded(true)");
  const failedIdx = at(effect, "setLoadFailed(true)");
  ok(shapeIdx < failedIdx, "the malformed-shape branch must set loadFailed (the shape check guards it)");
  ok(loadedIdx > shapeIdx, "setLoaded(true) may only run after the shape check passes");
});

test("C.3 Save All is gated on the authoritative load (disabled wiring + handler guard)", () => {
  const src = readSrc("src/components/ibismuh/views/settings-view.tsx");
  ok(/disabled=\{saving \|\| provSaving \|\| loadFailed\}/.test(src), "the Save All button must be disabled while loadFailed");
  const saveFn = region(src, "const handleSaveAll = async () => {", "setSaving(true);", "C.3");
  ok(saveFn.includes("if (loadFailed) return;"), "handleSaveAll must refuse to run while the load has failed");
});

test("C.4 every loader carries a cancelled guard; the effect wires its flag into all of them", () => {
  const src = readSrc("src/components/ibismuh/views/settings-view.tsx");
  const loaders: Array<[string, string]> = [
    ["loadYouTube", "const loadYouTube = useCallback"],
    ["loadAi", "const loadAi = useCallback"],
    ["loadScores", "const loadScores = useCallback"],
    ["loadJobs", "const loadJobs = useCallback"],
  ];
  for (const [name, anchor] of loaders) {
    const block = region(src, anchor, "}, []);", `C.4/${name}`);
    ok(block.includes("cancelled"), `${name} must carry a cancelled guard for stale responses`);
    ok(block.includes("(cancelled?: () => boolean)"), `${name} must accept the optional cancelled getter`);
  }
  const mainEffect = region(src, "const timer = setTimeout(() => {", "}, [loadJobs, loadYouTube, loadAi, loadScores, loadNonce]);", "C.4/main");
  for (const name of ["loadJobs", "loadYouTube", "loadAi", "loadScores"]) {
    ok(mainEffect.includes(`void ${name}(() => cancelled);`), `the effect must pass its cancelled flag into ${name}`);
  }
});

test("C.5 loadAi never clobbers typed keys or provider switches made while it flew", () => {
  const src = readSrc("src/components/ibismuh/views/settings-view.tsx");
  const loadAi = region(src, "const loadAi = useCallback", "}, []);", "C.5");
  const cancelIdx = at(loadAi, "cancelled");
  const zaiIdx = at(loadAi, "setZaiCreds");
  const provIdx = at(loadAi, "setProv");
  ok(cancelIdx < zaiIdx && cancelIdx < provIdx, "setZaiCreds/setProv must sit behind the cancelled guard");
  ok(loadAi.includes("apiKey: f.chat.apiKey"), "typed chat keys must be preserved from local state (never overwritten with the wire's empty string)");
  ok(loadAi.includes("apiKey: f.apiKey"), "typed shared credentials must be preserved from local state");
  ok(loadAi.includes("zaiTouchedRef.current"), "touched shared credentials must be skipped by the late response");
  ok(loadAi.includes("provTouchedRef.current.has("), "touched provider rows must be skipped by the late response");
  const changeProvider = region(src, "const changeProvider = (v: string) => {", "setGuideOpen(", "C.5/changeProvider");
  ok(changeProvider.includes("provTouchedRef.current.add(cap)"), "a provider switch must mark the row touched so the in-flight GET cannot revert it");
});

// --- D. account-card -----------------------------------------------------------

suiteStart("D. account-card — a failed usage refresh keeps the last-good numbers and retries for real");

test("D.1 the usage catch keeps the previous usage (no wipe to null) and raises the error flag", () => {
  const src = readSrc("src/components/ibismuh/account-card.tsx");
  eq(src.includes("setUsage(null)"), false, "the catch must NOT setUsage(null) — that wipes the last-good panel");
  const loader = region(src, "const loadUsage = useCallback", "}, []);", "D.1");
  ok(loader.includes("setUsageError(true)"), "the catch must raise usageError so the UI can say the truth");
  ok(loader.includes("setLoadedDays(days)"), "the catch must still end the derived busy state");
});

test("D.2 a working retry affordance exists: nonce in the effect deps + retry handlers", () => {
  const src = readSrc("src/components/ibismuh/account-card.tsx");
  ok(src.includes("[loadUsage, usageDays, usageNonce]"), "usageNonce must be in the effect deps so a re-click re-runs the load");
  ok(src.includes("const retryUsage = () => {"), "a retryUsage handler must exist");
  ok(src.includes("<RetryButton onClick={retryUsage} />"), "the no-usage failure state must render the shared RetryButton");
  ok(src.includes("onClick={retryUsage}"), "the stale-data inline note must carry the live retry too");
});

// --- E. plan-card -----------------------------------------------------------

suiteStart("E. plan-card — the !data failure branch carries a visible Retry button");

test("E.1 the failure branch pairs the persistent text with a Retry that calls load()", () => {
  const src = readSrc("src/components/ibismuh/plan-card.tsx");
  const failBranch = region(src, ") : !data ? (", ") : (", "E.1");
  ok(failBranch.includes("Plan unavailable"), "the persistent inline text must stay");
  ok(failBranch.includes("<Button"), "a visible Retry button must sit next to the text");
  ok(failBranch.includes("Retry"), "the button must be labeled Retry");
  ok(failBranch.includes("void load()"), "the retry must actually re-run the plan load");
});

// --- F. music-controls -----------------------------------------------------------

suiteStart("F. music-controls — an error body can no longer clear the track list");

test("F.1 library reads check res.ok; explicit restore reloads only on success", () => {
  const hook = region(readSrc("src/components/ibismuh/music-controls.tsx"), "export function useMusicLibrary", "export async function saveMusicSettings", "F.1");
  const okIdx = at(hook, "if (!res.ok) throw new Error(`HTTP ${res.status}`)");
  const jsonIdx = at(hook, "res.json()");
  ok(okIdx < jsonIdx, "the res.ok check must fire before res.json() — an error body must never set tracks to []");
  ok(!hook.includes('method: "POST"') && !hook.includes('action: "seed"'), "opening an empty library must not synthesize or seed");
  const restore = region(readSrc("src/components/ibismuh/settings-music.tsx"), "const reseed = async ()", "const toggleActive = async", "F.1 explicit restore");
  ok(restore.includes('method: "POST"') && restore.includes('action: "seed"'), "restore remains an explicit user action");
  ok(at(restore,"if(!res.ok)throw") < at(restore,"reload()"), "failed explicit restore must never reload or clear the track list");
});

// --- G. registration -----------------------------------------------------------

suiteStart("G. registration — the battery is wired into the check chain");

test("G.1 package.json registers test:data-states and chains it after test:ui-events", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { scripts: Record<string, string> };
  eq(pkg.scripts["test:data-states"], "node --import tsx scripts/test-data-states.mts", "the script command must match the harness");
  const check = pkg.scripts["check"] ?? "";
  ok(check.includes("npm run test:ui-events && npm run test:data-states"), "test:data-states must run in the check chain right after test:ui-events");
});

// --- run ------------------------------------------------------------------------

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
