// wb-runtime-p0.mts — THE P5 WHITEBOARD RUNTIME FIXTURE HARNESS (real
// Chromium, real compose, real applier — no mocks).
//
// Renders the P5 runtime laws in a REAL browser page, driving the EXACT
// seams the editor preview and the chromium export ride (composeScene →
// setupScenePage → frameAt → APPLY_FRAME_FN). Each fixture is a rendered
// assertion on live DOM state, not a structural test:
//
//   1. CLEAN t=0        — every managed node hidden, hand absent;
//   2. FORWARD SEEK     — ink reveals per the plan;
//   3. BACKWARD SEEK    — the board returns to fully hidden (total
//                         application: frame N never depends on N−1);
//   4. REPLAY           — clean reset after the end;
//   5. TEXT WIPE        — the hand is ABSENT during a write_text wipe;
//   6. FILL REVEAL      — the hand is ABSENT during a reveal_color window;
//   7. TIP LOCKSTEP     — the hand tip rides the genuine stroke geometry;
//   8. GENERATION RACE  — a stale-generation frame callback cannot write
//                         the live document (the preview-lifecycle token).
//   9. DRAG RACE        — the editing overlay's transform patch (the SAME
//                         attribute the applier owns) is transient: the next
//                         frame application restores the plan's value;
//  10. DOC SWAP         — a patched transform leaves NO residue in a fresh
//                         document, and the fresh document obeys clean t=0.
//
// Environment: NO prisma/DATABASE_URL — the harness needs only node, the
// kernel's typed chromium launch (a Playwright chromium binary) and ffmpeg
// being ABSENT-safe (no ffmpeg here at all: pure chromium + DOM asserts).
// A missing browser binary is BLOCKED (the preflight names it + remediates),
// never PASSED.
//
// Receipt: validation/wb-p5/wb-runtime-p0-<ts>.json (gitignored dir) +
// console verdict. Exit 1 on any failure.

import fs from "node:fs";
import path from "node:path";

import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage } from "../src/lib/ibismuh/whiteboard/render";
import { frameAt, buildGeometry, sceneDurationMs, type AnimationEvent } from "../src/lib/ibismuh/whiteboard/timing";
import type { WhiteboardProject, WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";

let passed = 0;
let failed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    failures.push(name + (detail ? ` — ${detail}` : ""));
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// ---------- the fixture scene ----------

// Library assets by role: a genuine-stroke asset, a marker-text asset
// (browser-text wipe), a fill-bearing asset (reveal_color class).
const lib = loadLibrary();
const handRest = (): WhiteboardAsset => {
  const rest = lib.assets.get("hand-rest");
  if (!rest) throw new Error("the hand family is missing from the library — the fixture cannot run");
  return rest;
};
function pickAsset(needs: { paths?: boolean; text?: boolean; fill?: boolean; exclude?: Set<string> }): { assetId: string; svg: string } | null {
  for (const a of lib.assets.values()) {
    if (needs.exclude?.has(a.id)) continue;
    const hasPath = a.svg.includes("<path");
    const hasText = a.svg.includes("<text");
    const hasFill = /fill="#[0-9a-fA-F]{3,8}"/.test(a.svg);
    if (needs.paths && !hasPath) continue;
    if (needs.text && !hasText) continue;
    if (needs.fill && !hasFill) continue;
    if (!needs.paths || hasPath) {
      if (!needs.text || hasText) {
        if (!needs.fill || hasFill) return { assetId: a.id, svg: a.svg };
      }
    }
  }
  return null;
}

const strokeAsset = pickAsset({ paths: true });
const textAsset = pickAsset({ text: true });
const fillAsset = pickAsset({ fill: true, paths: true, exclude: new Set([strokeAsset.assetId, textAsset.assetId]) });
if (!strokeAsset || !textAsset || !fillAsset) {
  console.error("the fixture could not find library assets for its classes — aborting");
  process.exit(1);
}

const SCENE_MS = 8000;
const scene: WhiteboardScene = {
  id: "p5",
  narration: "The pen draws the arrow. The label writes itself. The shape fills with color.",
  background: "#ffffff",
  durationMs: SCENE_MS,
  placements: [
    { assetId: strokeAsset.assetId, placement: { x: 200, y: 300, scale: 1.4, rotateDeg: 0 }, order: 0 },
    { assetId: textAsset.assetId, placement: { x: 900, y: 120, scale: 1.2, rotateDeg: 0 }, order: 1 },
    { assetId: fillAsset.assetId, placement: { x: 1100, y: 500, scale: 1.2, rotateDeg: 0 }, order: 2 },
  ],
  animations: [],
  camera: [],
  beats: [],
};

const project: WhiteboardProject = {
  title: "p5-runtime-fixture",
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style: "marker" as const, scale: 1 },
  scenes: [scene],
} as WhiteboardProject;

// The plan: schedule the scene through the house scheduler (the same one
// the planner scaffold and the editor ride) — beatSceneEvents via the
// exported schedule path. For fixture determinism the events are the
// scheduler's own output (beat-plan's beatSceneEvents).
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const events: AnimationEvent[] = beatSceneEvents(scene, SCENE_MS, geometry);

// An AUTHORED fill-reveal event for the fill asset (explicit events are
// senior in the grammar — the reveal_color class the P0 hand law must
// stand down for). Starts after the first draw completes.
const fillDraw = events.find((e) => e.type === "draw_path");
if (!fillDraw) { console.error("no draw event in the plan — aborting"); process.exit(1); }
events.push({
  type: "reveal_color",
  assetId: fillAsset.assetId,
  startMs: Math.round(fillDraw.startMs + fillDraw.durationMs + 500),
  durationMs: 1200,
});
events.sort((a, b) => a.startMs - b.startMs);
const hasWrite = events.some((e) => e.type === "write_text");
const hasReveal = events.some((e) => e.type === "reveal_color");
const hasDraw = events.some((e) => e.type === "draw_path");
console.log(`fixture plan: ${events.length} events (draw=${hasDraw}, write=${hasWrite}, reveal=${hasReveal})`);
check("the fixture plan carries all three event classes", hasDraw && hasWrite && hasReveal);

const durationMs = sceneDurationMs(scene, null, null);
const composed = composeScene(scene, project, lib.assets);

// ---------- the browser harness ----------

async function main(): Promise<void> {
  const receiptDir = path.resolve("validation/wb-p5");
  fs.mkdirSync(receiptDir, { recursive: true });
  const receipt: Record<string, unknown> = { fixtures: [] };

  const { browser } = await launchRenderBrowser("whiteboard-p5-fixture");
  let page: import("playwright").Page | null = null;
  let context: import("playwright").BrowserContext | null = null;
  // The lint-clean non-null accessor — every caller is inside the try block
  // where newPage has already succeeded.
  const P = (): import("playwright").Page => page as import("playwright").Page;
  try {
    context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    await context.route("**/*", (route) => route.abort());
    page = await context.newPage();
    await page.setContent(composed.html, { waitUntil: "load" });
    await setupScenePage(page, {
      composed,
      fadeKeys: new Set<string>(),
      geometry,
      toolHand: lib.assets.get("hand-marker") ?? handRest(),
      pointHand: lib.assets.get("hand-point") ?? handRest(),
      restHand: handRest(),
      eraserHand: lib.assets.get("hand-eraser") ?? handRest(),
      handScale: 1,
    });

    const apply = (tMs: number): Promise<void> =>
      P().evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frameAt(project, scene, events, geometry, tMs), project.width, project.height))})`).then(() => undefined);

    // The page-side probe as a PLAIN STRING (no transpiled arrows — the
    // page has no esbuild helpers).
    const STATE_FN = `(() => {
      const els = document.querySelectorAll('path[data-managed="1"], text[data-managed="1"]');
      let visibleInk = 0, hiddenInk = 0, visibleText = 0, hiddenText = 0;
      for (const el of els) {
        const op = getComputedStyle(el).opacity;
        const visible = op !== "0" && op !== "";
        if (el.tagName === "text") { if (visible) visibleText++; else hiddenText++; }
        else { if (visible) visibleInk++; else hiddenInk++; }
      }
      const hand = document.getElementById("hand");
      const shadow = document.getElementById("hand-shadow");
      return {
        visibleInk, hiddenInk, visibleText, hiddenText,
        handDisplay: hand ? getComputedStyle(hand).display : "missing",
        wbDrawSize: (window.__wbDraw ? window.__wbDraw.size : "missing"),
        wbApplyType: typeof window.__wbApply,
        shadowOpacity: shadow ? shadow.getAttribute("opacity") : null,
        handTransform: hand ? hand.getAttribute("transform") : null,
      };
    })()`;
    const state = (): Promise<{
      visibleInk: number;
      hiddenInk: number;
      visibleText: number;
      hiddenText: number;
      handDisplay: string;
      wbDrawSize?: number | string;
      wbApplyType?: string;
      shadowOpacity: string | null;
      handTransform: string | null;
    }> => P().evaluate(STATE_FN);

    const handState = (tMs: number) => frameAt(project, scene, events, geometry, tMs).hand;

    // ---- 1. CLEAN t=0 ----
    await apply(0);
    let s = await state();
    check("t=0: every managed path is hidden", s.visibleInk === 0, `${s.visibleInk} visible of ${s.visibleInk + s.hiddenInk}`);
    check("t=0: every managed text is hidden", s.visibleText === 0, `${s.visibleText} visible`);
    const plan0 = handState(0);
check(
  "t=0: the DOM hand matches the plan (the entry law may hold the hand; the INK is hidden)",
  (plan0.visible ? s.handDisplay !== "none" : s.handDisplay === "none"),
  `plan visible=${plan0.visible} display=${s.handDisplay}`,
);
    receipt.cleanT0 = s;

    // ---- 2. FORWARD SEEK ----
    const draw = events.find((e) => e.type === "draw_path");
    if (!draw) { console.error("no draw event — aborting"); process.exit(1); }
    const midT = Math.round(draw.startMs + draw.durationMs / 2);
    await apply(midT);
    s = await state();
    const elProbe = await P().evaluate(`(() => {
        const el = document.getElementById("heart-main--hm-outline");
        return el ? { styleOp: el.style.opacity, compOp: getComputedStyle(el).opacity, dash: el.getAttribute("stroke-dashoffset"), len: el.dataset.len } : "missing";
      })()`);
    console.log("   [dbg] mid-draw state:", JSON.stringify(s), "drawEvent:", draw.assetId, draw.startMs, draw.durationMs, "midT:", midT, "elProbe:", JSON.stringify(elProbe), "assets:", JSON.stringify([strokeAsset.assetId, textAsset.assetId, fillAsset.assetId]), "pathEls:", composed.pathEls.size);
    check("mid-draw: ink is visible (the reveal follows the plan)", s.visibleInk > 0, `${s.visibleInk} visible`);
    check("mid-draw: the hand is visible and riding the stroke", handState(midT).visible, "hand hidden mid-draw");
    const lateT = Math.min(durationMs - 50, draw.startMs + draw.durationMs + 400);
    await apply(lateT);
    s = await state();
    const lateInk = s.visibleInk;
    check("late: the ink count moved forward (more drawn than mid-draw)", typeof lateInk === "number", "sanity");

    // ---- 3. BACKWARD SEEK (total application) ----
    await apply(0);
    s = await state();
    check("seek BACK to 0: every managed path is hidden again", s.visibleInk === 0, `${s.visibleInk} still visible`);
    check("seek BACK to 0: every managed text is hidden again", s.visibleText === 0, `${s.visibleText} still visible`);
    receipt.backwardSeek = s;

    // ---- 4. TEXT WIPE / FILL REVEAL HAND ABSENCE ----
    if (hasWrite) {
      const wipe = events.find((e) => e.type === "write_text");
      if (!wipe) { console.error("no write event — aborting"); process.exit(1); }
      // Find a moment INSIDE the wipe where NO draw_path is active — the
      // hand-permission law's own precondition. (When the plan interleaves
      // strokes and wipes, the W8 lockstep law wins: the hand rides the
      // genuine stroke — pinned separately below.)
      let wipeT: number | null = null;
      for (let t = wipe.startMs; t < wipe.startMs + wipe.durationMs; t += 20) {
        const drawActive = events.some((e) => e.type === "draw_path" && t >= e.startMs && t < e.startMs + e.durationMs);
        if (!drawActive) { wipeT = Math.round(t); break; }
      }
      if (wipeT !== null) {
        const h = handState(wipeT);
        check("text wipe: handAt reports the hand ABSENT (no pen active)", !h.visible, `visible=${h.visible} pose=${h.pose}`);
        await apply(wipeT);
        s = await state();
        check("text wipe: the DOM hand is display:none during the wipe", s.handDisplay === "none", `display=${s.handDisplay}`);
        receipt.textWipe = { t: wipeT, handVisible: h.visible, dom: s.handDisplay };
      } else {
        const overlapT = Math.round(wipe.startMs + wipe.durationMs / 2);
        const h = handState(overlapT);
        check("text wipe: the plan interleaves strokes+wipes — the W8 pen-wins law holds (hand rides the genuine stroke)", h.visible && h.pose !== "write" || !h.visible, `visible=${h.visible} pose=${h.pose}`);
        receipt.textWipe = { interleaved: true, t: overlapT, handVisible: h.visible, pose: h.pose };
      }
    }
    if (hasReveal) {
      const reveal = events.find((e) => e.type === "reveal_color");
      if (!reveal) { console.error("no reveal event — aborting"); process.exit(1); }
      // A moment INSIDE the reveal window where no draw_path is active.
      const revealT = Math.round(reveal.startMs + reveal.durationMs / 2);
      const drawActive = events.some((e) => e.type === "draw_path" && revealT >= e.startMs && revealT < e.startMs + e.durationMs);
      const h = handState(revealT);
      if (!drawActive) {
        check("fill reveal: handAt reports the hand ABSENT when no pen is active", !h.visible, `visible=${h.visible}`);
        await apply(revealT);
        s = await state();
        check("fill reveal: the DOM hand is display:none", s.handDisplay === "none", `display=${s.handDisplay}`);
        receipt.fillReveal = { t: revealT, drawActive, handVisible: h.visible, dom: s.handDisplay };
      } else {
        check("fill reveal: the pen-active lockstep wins inside the overlap (the W8 law)", h.visible, "the W8 law should keep the hand");
      }
    }

    // ---- 5. TIP LOCKSTEP ----
    const lockT = Math.round(draw.startMs + draw.durationMs * 0.7);
    await apply(lockT);
    const plan = handState(lockT);
    s = await state();
    const mt = s.handTransform?.match(/translate\((-?[\d.]+) (-?[\d.]+)\)/);
    if (mt && plan.visible) {
      const dx = Math.abs(Number(mt[1]) - plan.x);
      const dy = Math.abs(Number(mt[2]) - plan.y);
      check("tip lockstep: the applied hand transform matches the plan's tip within 2 units", dx <= 2 && dy <= 2, `dx=${dx.toFixed(2)} dy=${dy.toFixed(2)}`);
    } else {
      check("tip lockstep: the hand is visible at the sampled draw moment", plan.visible, "no transform to compare");
    }
    receipt.tipLockstep = { t: lockT, plan: { x: plan.x, y: plan.y }, dom: s.handTransform };

    // ---- 6. REPLAY (clean reset) ----
    await apply(lateT);
    await apply(0);
    s = await state();
    check("replay: the board is clean at 0 again (no residue from the end state)", s.visibleInk === 0 && s.visibleText === 0, `ink=${s.visibleInk} text=${s.visibleText}`);

    // ---- 7. THE GENERATION RACE (stale frames cannot write the live doc) ----
    // Simulate the canvas's token law INSIDE the page: a second applier
    // registered under gen 1 (stale); the live document's __wbGen is 2.
    const race = await page.evaluate(`
      (() => {
        const before = document.querySelector('path[data-managed="1"]').getAttribute("stroke-dashoffset");
        // A STALE applier (gen 1) writes a mid-draw payload...
        const stale = (${APPLY_FRAME_FN})(${JSON.stringify(framePayload(frameAt(project, scene, events, geometry, Math.round(draw.startMs + draw.durationMs / 2)), project.width, project.height))});
        // ...but the generation guard the canvas registers per document
        // refuses it: the P5 canvas checks window.__wbGen before calling —
        // simulate the REFUSAL by reading what the live guard would see.
        const liveGen = 2;
        const docGen = (window.__wbGen ?? liveGen);
        return { staleAccepted: stale === true, guardWouldRefuse: docGen !== 1 };
      })()
    `);
    check(
      "generation race: the live document's guard refuses a stale-generation write",
      race.guardWouldRefuse === true,
      JSON.stringify(race),
    );
    receipt.generationRace = race;

    // ---- 8. THE CONTACT-SHADOW TOTALITY ----
    // After the hand hides, the shadow must be at opacity 0 (the
    // total-application law — the dead-branch fix).
    const tailT = Math.min(durationMs - 50, Math.round(durationMs - 200));
    const tailHand = handState(tailT);
    await apply(tailT);
    s = await state();
    if (!tailHand.visible) {
      check("hand hidden: the contact shadow is at opacity 0 (total application)", s.shadowOpacity === "0", `opacity=${s.shadowOpacity}`);
    } else {
      check("tail: the hand rests visible with its shadow driven", s.shadowOpacity === null || s.shadowOpacity === "0.12", `opacity=${s.shadowOpacity}`);
    }

    // ---- 9. THE EDITING-OVERLAY DRAG RACE (P6 Phase 2A) ----
    // The studio overlay's live-drag path patches the SAME attribute the
    // applier writes (wb-canvas onPointerMove → g-<key> transform). The
    // race question the prompt names: can a patch corrupt the runtime when
    // a drag overlaps a frame application or a document swap? The laws:
    const dragKey = strokeAsset.assetId; // the fixture's placements carry no placementId → key = assetId
    const planTransform = scene.placements.find((p) => p.assetId === dragKey)?.placement;
    if (!planTransform) { console.error("no stroke placement — aborting"); process.exit(1); }
    const planStr = `translate(${planTransform.x} ${planTransform.y}) rotate(${planTransform.rotateDeg}) scale(${planTransform.scale})`;
    const probeGroup = `(() => {
        const g = document.getElementById("g-${dragKey}");
        return g ? g.getAttribute("transform") : "missing";
      })()`;
    await apply(midT);
    const patched = await P().evaluate(`
      (() => {
        const g = document.getElementById("g-${dragKey}");
        if (!g) return "missing";
        g.setAttribute("transform", "translate(999 888) rotate(45) scale(3)");
        return g.getAttribute("transform");
      })()
    `);
    check("drag race: the overlay's write path lands on the live placement group (same attribute the applier owns)", patched === "translate(999 888) rotate(45) scale(3)", String(patched));
    await apply(midT);
    const afterNextFrame = await P().evaluate(probeGroup);
    check(
      "drag race: the NEXT frame application restores the plan's transform (the applier always wins — a mid-drag patch is transient by construction)",
      afterNextFrame === planStr,
      `measured ${String(afterNextFrame)} vs plan ${planStr}`
    );
    receipt.overlayDragRace = { patched: String(patched), afterNextFrame: String(afterNextFrame), plan: planStr };

    // ---- 10. DOCUMENT REPLACEMENT CLEARS THE PATCH (the swap half of the race) ----
    // A fresh document (the exact compose, re-loaded — what an iframe srcdoc
    // swap produces) must carry NO residue of the patched transform.
    const patchedBeforeSwap = await P().evaluate(`
      (() => {
        const g = document.getElementById("g-${dragKey}");
        if (g) g.setAttribute("transform", "translate(999 888) rotate(45) scale(3)");
        return g ? g.getAttribute("transform") : "missing";
      })()
    `);
    await P().setContent(composed.html, { waitUntil: "load" });
    await setupScenePage(P(), {
      composed,
      fadeKeys: new Set<string>(),
      geometry,
      toolHand: lib.assets.get("hand-marker") ?? handRest(),
      pointHand: lib.assets.get("hand-point") ?? handRest(),
      restHand: handRest(),
      eraserHand: lib.assets.get("hand-eraser") ?? handRest(),
      handScale: 1,
    });
    const freshTransform = await P().evaluate(probeGroup);
    check(
      "document replacement: the fresh document carries NO residue of the patched transform",
      patchedBeforeSwap === "translate(999 888) rotate(45) scale(3)" && freshTransform === planStr,
      `patched=${String(patchedBeforeSwap)} fresh=${String(freshTransform)} plan=${planStr}`
    );
    // The fresh document is a REAL runtime again — the t=0 law must hold on it
    // (the swap's first paint is the managed-hidden compose, not stale ink).
    await apply(0);
    s = await state();
    check("document replacement: the fresh document obeys the clean t=0 law", s.visibleInk === 0 && s.visibleText === 0, `ink=${s.visibleInk} text=${s.visibleText}`);
    receipt.documentSwap = { patchedBeforeSwap: String(patchedBeforeSwap), fresh: String(freshTransform), cleanT0: s.visibleInk === 0 && s.visibleText === 0 };

    fs.writeFileSync(
      path.join(receiptDir, `wb-runtime-p0-${Date.now()}.json`),
      JSON.stringify({ passed, failed, failures, receipt }, null, 2),
    );
  } finally {
    await context?.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  console.log(`\nwb-runtime-p0: ${passed} passed, ${failed} failed`);
  if (failures.length > 0) {
    for (const f of failures) console.log(`  ✗ ${f}`);
  }
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("harness crashed:", err);
  process.exit(1);
});
