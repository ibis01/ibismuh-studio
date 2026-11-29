// test-render-cta-lockstep.mts — Phase 4 (3-b) acceptance battery.
//
// A PURE source-pin harness (no DB, no network, no ffmpeg): it pins, by
// reading the touched sources, that —
//
//   A. THE ONE GATE LAW     — src/lib/ibismuh/render-cta.ts exists, exports
//                             the pure typed gate (slides-renderMode bypass
//                             + both hasStoryboard/hasVoiceover conditions,
//                             zero imports) and BEHAVES (imported and run).
//   B. LOCKSTEP             — production-workspace.tsx's board CTA and the
//                             deck's renderDisabledReason BOTH call the
//                             shared function; the old duplicated inline
//                             boolean chains + copied reason strings are
//                             GONE from the component.
//   C. THE REV ENVELOPE     — the graphics PUT route carries the whiteboard
//                             precedent (409 + current doc on a stale echo,
//                             unconditional write on no rev, envelope
//                             storage) and the studio carries a 409
//                             conflict branch that preserves the buffer
//                             with reload / compare / retry actions.
//   D. COST DISCLOSURE      — the Motion-Graphics "$0" claims are narrowed
//                             to the native-engine render everywhere
//                             (lane-contracts, types, graphics-studio); the
//                             old unconditional phrasings are gone.
//
// Run: npm run test:render-cta   (part of check)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const _root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(_root);

// --- the sequential harness block (copied from scripts/test-studio-artifact.mts) ---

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

/** Read a repo source file (relative to the root) as text. */
function src(rel: string): string {
  const p = path.join(_root, rel);
  if (!fs.existsSync(p)) throw new Error(`missing source file: ${rel}`);
  return fs.readFileSync(p, "utf8");
}

// --- fixtures -------------------------------------------------------------------

const RENDER_CTA = "src/lib/ibismuh/render-cta.ts";
const WORKSPACE = "src/components/ibismuh/production-workspace.tsx";
const GFX_ROUTE = "src/app/api/videos/[id]/graphics/route.ts";
const GFX_STUDIO = "src/components/ibismuh/graphics/graphics-studio.tsx";
const LANE_CONTRACTS = "src/lib/ibismuh/lane-contracts.ts";
const TYPES = "src/lib/ibismuh/types.ts";

// --- plan -----------------------------------------------------------------------

suiteStart("A. the ONE gate law — render-cta.ts");

test("A.1 the module exists and exports the typed pure gate", () => {
  const t = src(RENDER_CTA);
  ok(t.includes("export function renderGateReason"), "exports renderGateReason");
  ok(
    /renderGateReason\(\s*video:\s*RenderGateVideo\s*,?\s*opts\?:\s*\{\s*boardCopy\?:\s*boolean\s*\}\s*\):\s*string\s*\|\s*null/.test(t),
    "the declared signature: (video: RenderGateVideo, opts?: { boardCopy?: boolean }): string | null"
  );
  ok(t.includes("export interface RenderGateVideo"), "the RenderGateVideo interface is exported");
  // The gate's three inputs, typed exactly (the structural contract VideoDTO satisfies).
  ok(/hasStoryboard:\s*boolean/.test(t), "hasStoryboard: boolean");
  ok(/hasVoiceover:\s*boolean/.test(t), "hasVoiceover: boolean");
  ok(/renderMode:\s*string/.test(t), "renderMode: string");
});

test("A.2 the law's semantics: slides bypass + both gates", () => {
  const t = src(RENDER_CTA);
  // The slides-renderMode bypass — Keynote slides design their own deck.
  ok(t.includes('video.renderMode !== "slides"'), 'the slides bypass: video.renderMode !== "slides"');
  ok(/!video\.hasStoryboard/.test(t), "gate 1: !video.hasStoryboard");
  ok(/!video\.hasVoiceover/.test(t), "gate 2: !video.hasVoiceover");
  // The bypass rides gate 1 only — art is optional for slides, voice never is.
  ok(
    /if \(!video\.hasStoryboard && video\.renderMode !== "slides"\)/.test(t),
    "the art gate is compound with the slides bypass"
  );
  ok(
    /if \(!video\.hasVoiceover\)/.test(t),
    "the voice gate stands alone (no bypass)"
  );
  ok(t.includes("opts?.boardCopy ?? false"), "boardCopy defaults to the deck's short copy");
});

test("A.3 the leaf-module law: zero imports (pure)", () => {
  const t = src(RENDER_CTA);
  ok(!/^import\s/m.test(t) && !/^export\s+[^{]*\bfrom\s*["']/.test(t), "no imports — the gate law is a leaf");
});

test("A.4 the gate BEHAVES (imported and run — one law, two copy lengths)", async () => {
  const { renderGateReason } = await import("../" + RENDER_CTA.replace(/\.ts$/, ""));

  // The slides bypass: Keynote slides design their own deck — the ART gate
  // opens without a storyboard. The VOICE gate stands alone (no bypass).
  eq(
    renderGateReason({ hasStoryboard: false, hasVoiceover: false, renderMode: "slides" }),
    "Generate the voiceover first",
    "slides bypasses ONLY the art gate; the voice gate still locks"
  );
  eq(
    renderGateReason({ hasStoryboard: false, hasVoiceover: true, renderMode: "slides" }),
    null,
    "slides + voice: open with no art"
  );
  // The art gate on a non-slides mode.
  ok(
    renderGateReason({ hasStoryboard: false, hasVoiceover: true, renderMode: "kenburns" }) !== null,
    "kenburns + no art: locked"
  );
  eq(
    renderGateReason({ hasStoryboard: true, hasVoiceover: false, renderMode: "kenburns" }),
    "Generate the voiceover first",
    "art without voice: the voice gate locks"
  );
  eq(
    renderGateReason({ hasStoryboard: true, hasVoiceover: true, renderMode: "kenburns" }),
    null,
    "art + voice: open"
  );
  // Copy length varies; the boolean verdict never does.
  const deck = renderGateReason({ hasStoryboard: false, hasVoiceover: false, renderMode: "kenburns" });
  const board = renderGateReason({ hasStoryboard: false, hasVoiceover: false, renderMode: "kenburns" }, { boardCopy: true });
  eq(deck, "Generate the storyboard first", "deck copy: terse");
  ok(board !== null && board.startsWith("Paint the storyboard first"), "board copy: the longer sentence");
  const deckV = renderGateReason({ hasStoryboard: true, hasVoiceover: false, renderMode: "kenburns" });
  const boardV = renderGateReason({ hasStoryboard: true, hasVoiceover: false, renderMode: "kenburns" }, { boardCopy: true });
  eq(deckV, "Generate the voiceover first", "deck voice copy: terse");
  ok(boardV !== null && boardV.includes("the Inspector area"), "board voice copy: the longer sentence");
});

suiteStart("B. lockstep — production-workspace consumes the ONE law");

test("B.1 both call sites import and call the shared gate", () => {
  const t = src(WORKSPACE);
  ok(
    t.includes('import { renderGateReason } from "@/lib/ibismuh/render-cta";'),
    "the import of the shared law"
  );
  ok(
    t.includes("renderGateReason(video, { boardCopy: true })"),
    "the board CTA calls the shared gate with boardCopy"
  );
  ok(
    t.includes("const renderDisabledReason = renderGateReason(video);"),
    "the deck gate calls the SAME shared gate (same video object)"
  );
  // One renderMode source: both call sites read the standing DTO's field
  // through the gate — the deck's local renderMode selector draft must not
  // feed the gate.
  ok(
    !/renderGateReason\([^)]*\brenderMode\b/.test(t),
    "the gate never receives the local renderMode selector draft"
  );
});

test("B.2 the duplicated inline boolean chains are GONE", () => {
  const t = src(WORKSPACE);
  ok(
    !/!video\.hasStoryboard && renderMode !== "slides"/.test(t),
    'the board chain (!video.hasStoryboard && renderMode !== "slides") is gone'
  );
  ok(
    !/!video\.hasStoryboard && video\.renderMode !== "slides"/.test(t),
    'the deck chain (!video.hasStoryboard && video.renderMode !== "slides") is gone'
  );
  ok(
    !/\? "Generate the storyboard first"\s*\n\s*: !video\.hasVoiceover/.test(t),
    "the deck's inline ternary chain is gone"
  );
});

test("B.3 the duplicated reason strings live ONLY in render-cta.ts", () => {
  const t = src(WORKSPACE);
  const law = src(RENDER_CTA);
  const boardArtCopy = "Paint the storyboard first — Generate storyboard renders the scene art";
  const boardVoiceCopy = "Generate the voiceover first — the Inspector area writes the narration";
  ok(!t.includes(boardArtCopy), "the board art copy is not inlined in the component");
  ok(!t.includes(boardVoiceCopy), "the board voice copy is not inlined in the component");
  ok(law.includes(boardArtCopy), "the board art copy lives in the shared law");
  ok(law.includes(boardVoiceCopy), "the board voice copy lives in the shared law");
  ok(law.includes('"Generate the storyboard first"'), "the deck art copy lives in the shared law");
  ok(law.includes('"Generate the voiceover first"'), "the deck voice copy lives in the shared law");
});

suiteStart("C. the advisory-rev envelope — the whiteboard precedent on graphics");

test("C.1 the graphics PUT carries the 409 + current-doc branch", () => {
  const t = src(GFX_ROUTE);
  ok(/status:\s*409/.test(t), "the stale-rev branch returns 409");
  ok(
    t.includes("current: { rev: current.rev, doc: current.doc }"),
    "409 carries the server's current doc + rev"
  );
  ok(
    /typeof bodyRev === "number" &&\s*\n\s*Number\.isInteger\(bodyRev\) &&\s*\n\s*bodyRev !== current\.rev/.test(t),
    "the guard mirrors the whiteboard shape: integer echo, mismatch only"
  );
  ok(
    t.includes("This graphics doc changed under you — server rev"),
    "the error wording mirrors the whiteboard's convention"
  );
  ok(
    t.includes("const current = parseGraphicsProject(video.graphicsDoc);"),
    "the route reads the stored envelope's rev before the write"
  );
  ok(
    /LWW stays the\s*\n\s*\*\s*final law|LWW stays the final law/.test(t),
    "the comment names LWW as the final law (rev is UX, not a guarantee)"
  );
});

test("C.2 the back-compat no-rev write + the envelope storage", () => {
  const t = src(GFX_ROUTE);
  ok(
    /Back-compat:[\s\S]{0,160}?unconditionally/.test(t),
    "a PUT with no rev writes unconditionally (old clients keep working) — declared"
  );
  ok(
    t.includes("serializeGraphicsProject({ rev, doc: result.doc })"),
    "the stored bytes are the {rev, doc} envelope (strict byte-stable write)"
  );
  ok(t.includes("const rev = (current?.rev ?? 0) + 1;"), "the rev increments off the stored envelope (0 on a bare doc)");
  ok(
    /return NextResponse\.json\(\{\s*\n\s*rev,\s*\n\s*doc: result\.doc,\s*\n\s*warnings: result\.warnings,\s*\n\s*\}\);/.test(t),
    "the success response echoes the new rev to the editor"
  );
  ok(
    t.includes("rev: env?.rev ?? 0,") && t.includes("parseGraphicsProject(video.graphicsDoc)"),
    "GET hands the editor the advisory rev to echo"
  );
});

test("C.3 the studio's 409 conflict branch preserves the local buffer", () => {
  const t = src(GFX_STUDIO);
  ok(/res\.status === 409/.test(t), "the studio handles the 409");
  ok(
    t.includes("current?: { rev: number; doc: GraphicsDoc }"),
    "the conflict body types the server's current doc + rev"
  );
  ok(
    t.includes("setConflict({ rev: body.current.rev, againstRev: revOverride ?? data?.rev ?? 0, doc: body.current.doc })"),
    "the conflict state captures the server rev AND the rev saved against"
  );
  ok(
    t.includes("againstRev"),
    "the saved-against rev is tracked for the compare view"
  );
  // The 409 branch itself must NOT write the working buffer (the whiteboard
  // precedent: conflict preserves the local edits; only the explicit reload
  // action adopts the server doc).
  const conflictBranch = t.slice(t.indexOf("res.status === 409"), t.indexOf("const body = (await res.json()) as { doc?: GraphicsDoc; rev?: number"));
  ok(!/setBuffer\(/.test(conflictBranch), "the 409 branch never touches the working buffer");
  ok(
    t.includes("Load server version (rev {conflict.rev})"),
    "the reload action offers the server version (the whiteboard action)"
  );
  ok(t.includes('"Compare"') || t.includes("{compareOpen ?"), "the compare action toggles the rev comparison");
  ok(
    t.includes("Retry save (overwrite rev {conflict.rev})"),
    "the retry action re-echoes the server's rev — the LWW overwrite"
  );
  ok(
    t.includes("doc: buffer, rev: revOverride ?? data?.rev ?? 0"),
    "the save echoes the advisory rev it read (the envelope contract)"
  );
  ok(
    t.includes("setConflict(null)") && t.includes("setCompareOpen(false)"),
    "the conflict state clears on reload/retry/load"
  );
});

test("C.4 the envelope-tolerant engine read (persistence integrity)", () => {
  // The engine's tolerant read must unwrap the {rev, doc} envelope so the
  // OTHER column readers (render admission, scaffold, import, video-jobs)
  // keep seeing the doc after the PUT switches storage to the envelope.
  const t = src("src/lib/ibismuh/graphics/types.ts");
  ok(
    /"doc" in raw/.test(t),
    "parseGraphicsDoc unwraps the {rev, doc} envelope (every reader sees the doc)"
  );
  ok(
    /const body: unknown =\s*\n\s*typeof raw === "object" && raw !== null && "doc" in raw/.test(t),
    "the unwrap guards the object shape before the key probe"
  );
  // The envelope helpers (the route family's storage contract) exist.
  ok(t.includes("export function parseGraphicsProject"), "the rev-bearing reader exists");
  ok(t.includes("export function serializeGraphicsProject"), "the envelope writer exists");
});

suiteStart("D. the narrowed cost disclosure — the native-engine render is the $0");

test("D.1 lane-contracts.ts: the graphics2d lane claims only the render", () => {
  const t = src(LANE_CONTRACTS);
  ok(
    t.includes("renders natively at $0 (no image generation); voice and LLM planning ride your configured providers and may be metered"),
    "the narrowed wording: render $0, voice/LLM metered"
  );
  ok(!t.includes("kinetic and $0"), 'the old unconditional "kinetic and $0" claim is gone');
});

test("D.2 types.ts: the graphics RENDER_MODE claims only the render", () => {
  const t = src(TYPES);
  ok(
    t.includes("renders natively at $0 (no image generation); voice and LLM planning ride your configured providers and may be metered"),
    "the narrowed wording on the graphics render mode"
  );
  ok(
    !t.includes("cut to your narration (no image gen, $0)"),
    'the old unconditional "cut to your narration (no image gen, $0)" claim is gone'
  );
  // The whiteboard sibling is out of this slice's scope — untouched.
  ok(t.includes("(no image gen, $0)"), "the whiteboard mode's desc is untouched (out of scope)");
});

test("D.3 graphics-studio.tsx: the studio surface carries the full narrowed disclosure", () => {
  const t = src(GFX_STUDIO);
  ok(
    t.includes("The native engine render is $0 (no image generation); voice synthesis and any LLM planning pass ride your configured providers and may incur charges."),
    "the scaffold card carries the FULL narrowed disclosure"
  );
  ok(
    t.includes("the native engine render is $0 (no image-generation charge)"),
    "the render notice keeps the scoped $0"
  );
  ok(
    t.includes("deterministic — no provider charges"),
    "the native-scaffold notice drops the bare $0 for what is guaranteed"
  );
  ok(!/renders natively at \$0/.test(t), 'the old "renders natively at $0" phrasing is gone from the studio');
  ok(!/\(\$0, deterministic\)/.test(t), 'the old "($0, deterministic)" claim is gone');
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
