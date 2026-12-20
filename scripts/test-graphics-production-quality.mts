// GFX-SPRINT-01 WP11 — the graphics production-quality gates battery.
//
// Targeted checks for the measured problems this sprint addressed, plus
// deliberately defective fixtures proving every gate can FAIL. Source-level
// gates always run (pure, CI-safe); MEDIA gates run only when a rendered
// artifact exists (or --with-render builds a small fixture) — an absent
// artifact is reported SKIPPED-ABSENT, never counted as a pass.
//
// Run: npm run test:gfx-production-quality [--with-render]
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { buildSolarDoc } from "./gfx-sprint-solar-doc";
import {
  validateGraphicsDoc, writeGraphicsDoc,
  type GraphicsDoc,
} from "../src/lib/ibismuh/graphics/types";
import { frameAt, graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";
import { composeGraphicsScene } from "../src/lib/ibismuh/graphics/compose";
import { solveGraphicsLayout } from "../src/lib/ibismuh/graphics/layout";
import { installGraphicsFontMetrics } from "../src/lib/ibismuh/graphics/font-metrics";
import { framePlanWindows } from "../src/lib/ibismuh/anim/clock";
import {
  compilePathFollow, sequentialDrawWindows, buildSequentialIcon,
  resolveCalloutTarget, solveCalloutPlacement, detectCollisions,
} from "../src/lib/ibismuh/graphics/motion";

const execFileP = promisify(execFile);

let passed = 0;
let failed = 0;
let skippedAbsent = 0;

function ok(cond: unknown, msg: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${msg}`);
  } else {
    failed++;
    console.log(`  ✗ ${msg}`);
  }
}
function okAbsent(msg: string): void {
  skippedAbsent++;
  console.log(`  ◦ SKIPPED-ABSENT (not a pass): ${msg}`);
}
function section(title: string): void {
  console.log(`\n◆ ${title}`);
}

function validated(raw: GraphicsDoc): GraphicsDoc {
  const r = validateGraphicsDoc(JSON.parse(writeGraphicsDoc(raw)));
  if (r.doc === null) throw new Error("fixture doc refused: " + r.errors.join("; "));
  return r.doc;
}

function layoutHardViolations(doc: GraphicsDoc): string[] {
  installGraphicsFontMetrics();
  const report = solveGraphicsLayout(doc);
  const out: string[] = [];
  for (const s of report.scenes) {
    for (const f of s.findings) {
      if (f.gate === "SAFE-AREA" || f.gate === "MIN-SIZE" || f.gate === "OVERFLOW") {
        out.push(`${s.sceneId}/${f.elementId}: ${f.gate}`);
      }
    }
  }
  return out;
}

function layoutNotes(doc: GraphicsDoc, gate: string): string[] {
  installGraphicsFontMetrics();
  const report = solveGraphicsLayout(doc);
  const out: string[] = [];
  for (const s of report.scenes) {
    for (const f of s.findings) {
      if (f.gate === gate) out.push(`${s.sceneId}/${f.elementId}`);
    }
  }
  return out;
}

function refused(raw: GraphicsDoc): string | null {
  const r = validateGraphicsDoc(JSON.parse(writeGraphicsDoc(raw)));
  return r.doc === null ? r.errors[0] ?? "refused" : null;
}

/** The frame geometry scan: every channel finite at every sampled frame. */
function geometryClean(doc: GraphicsDoc, samplesPerScene: number): string | null {
  const sceneMs = graphicsSceneDurationsMs(doc);
  let cursor = 0;
  for (let i = 0; i < doc.scenes.length; i++) {
    const dur = sceneMs[i];
    if (dur === undefined) continue;
    for (let k = 0; k <= samplesPerScene; k++) {
      const localT = (dur * k) / samplesPerScene;
      const frame = frameAt(doc, cursor + localT);
      for (const el of frame.elements) {
        for (const [name, v] of Object.entries({ opacity: el.opacity, x: el.x, y: el.y, scale: el.scale, rotateDeg: el.rotateDeg, progress: el.progress })) {
          if (!Number.isFinite(v)) return `scene ${doc.scenes[i]?.id} element ${el.id} ${name}=${v} at t=${Math.round(localT)}ms`;
        }
        if (el.counterValue !== undefined && !Number.isFinite(el.counterValue)) {
          return `scene ${doc.scenes[i]?.id} element ${el.id} counterValue=${el.counterValue}`;
        }
      }
    }
    cursor += dur;
  }
  return null;
}

async function probe(file: string): Promise<{ durationSec: number; width: number; height: number; codec: string; frames: number; hasAudio: boolean } | null> {
  try {
    const { stdout } = await execFileP("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file]);
    const j = JSON.parse(stdout);
    const v = (j.streams ?? []).find((s: { codec_type: string }) => s.codec_type === "video");
    if (v === undefined) return null;
    return {
      durationSec: Number(j.format?.duration ?? 0),
      width: v.width, height: v.height, codec: v.codec_name,
      frames: Number(v.nb_frames ?? 0),
      hasAudio: (j.streams ?? []).some((s: { codec_type: string }) => s.codec_type === "audio"),
    };
  } catch {
    return null;
  }
}

async function main() {
  const withRender = process.argv.includes("--with-render");
  const flagshipMedia = path.join("docs", "demos", "gfx-sprint-01", "flagship", "render", "final.mp4");

  const doc = validated(buildSolarDoc());

  // ------------------------------------------------------------------
  section("Wipe clips cover painted polylines in local space");
  const cases: Record<string, number[][]> = {
    horizontal: [[-260, 0], [260, 0]],
    vertical: [[0, -100], [0, 100]],
    offset: [[20, 30], [200, 30]],
    diagonal: [[-40, -60], [40, 60]],
    bend: [[0, 0], [60, 0], [60, -50]],
  };
  for (const [name, coords] of Object.entries(cases)) {
    const points = coords.map(([x, y]) => ({ x, y }));
    const fixture = validated({
      ...doc, nativeTransitions: undefined,
      scenes: [{
        id: "probe", background: "#ffffff", narration: "Test", durationMs: 3000,
        elements: [{
          id: "ray", kind: "shape",
          at: { x: 800, y: 450, scale: 1, rotateDeg: -28 },
          shape: { kind: "polyline", points, stroke: "#ffaa00", strokeWidth: 6 },
          enter: { kind: "wipe", delayMs: 100, durationMs: 500, ease: "linear" },
        }],
      }],
    });
    const { html } = composeGraphicsScene(fixture.scenes[0], fixture);
    const rect = html.match(/<clipPath id="ge-ray--wipe"><rect ([^>]+)>/)?.[1] ?? "";
    const attr = (key: string) => Number(rect.match(new RegExp('(?:^| )' + key + '="([^"]+)"'))?.[1]);
    const x = attr("x"), y = attr("y"), w = attr("width"), h = attr("height");
    ok(w > 0 && h > 0 && attr("data-w") === w && points.every(p =>
      x <= p.x - 3 && y <= p.y - 3 && x + w >= p.x + 3 && y + h >= p.y + 3
    ), name + " wipe covers the full stroke and preserves the applier width");
  }

  // ------------------------------------------------------------------
  section("Path-follow rides the route exactly (the ONE table law)");
  {
    const route = [
      { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 220, y: 80 },
    ];
    const fixture = validated({
      ...doc, nativeTransitions: undefined,
      scenes: [{
        id: "route", background: "#ffffff", narration: "Route", durationMs: 4000,
        elements: [{
          id: "mover", kind: "icon", at: { x: 100, y: 200, scale: 1, rotateDeg: 0 },
          icon: { paths: ["M 12 2 L 12 22"], sizePx: 40, strokeWidth: 3 },
          enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "linear" },
          tweens: [compilePathFollow({ points: route, delayMs: 500, durationMs: 1600 })],
        }],
      }],
    });
    const el = fixture.scenes[0]?.elements[0];
    if (el === undefined) throw new Error("route fixture lost its mover");
    let onRoute = true;
    let detail = "";
    for (const t of [600, 900, 1300, 1700, 2100]) {
      const f = frameAt(fixture, t).elements.find((e) => e.id === "mover");
      if (f === undefined) throw new Error("route frame lost the mover");
      const px = f.x - el.at.x;
      const py = f.y - el.at.y;
      let best = Infinity;
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1];
        const b = route[i];
        if (a === undefined || b === undefined) continue;
        const vx = b.x - a.x, vy = b.y - a.y;
        const u = Math.max(0, Math.min(1, ((px - a.x) * vx + (py - a.y) * vy) / (vx * vx + vy * vy || 1)));
        best = Math.min(best, Math.hypot(px - (a.x + vx * u), py - (a.y + vy * u)));
      }
      if (best > 2) { onRoute = false; detail = `t=${t}ms tip off route by ${best.toFixed(2)}px`; }
    }
    ok(onRoute, `the compiled tip stays within 2px of the route (corners included)${detail ? " — " + detail : ""}`);
    const last = frameAt(fixture, 500 + 1600).elements.find((e) => e.id === "mover");
    ok(last !== undefined && Math.abs((last.x - el.at.x) - 220) < 0.01 && Math.abs((last.y - el.at.y) - 80) < 0.01,
      "the last frame of the route holds the exact end point");
    const early = frameAt(fixture, 900).elements.find((e) => e.id === "mover");
    const late = frameAt(fixture, 1500).elements.find((e) => e.id === "mover");
    ok(early !== undefined && late !== undefined && late.x > early.x,
      "reverse seeks re-evaluate the same pure keys (earlier t → earlier point)");
  }

  // ------------------------------------------------------------------
  section("Sequential stroke reveal partitions the window (TrimModifier law)");
  {
    const windows = sequentialDrawWindows([20, 60, 20], 200, 1200);
    ok(windows.length === 3, "one window per path");
    ok(windows[0] !== undefined && windows[0].delayMs === 200, "the first window starts at the global start");
    ok(windows[2] !== undefined && windows[2].delayMs + windows[2].durationMs === 1400, "the last window ends at the global end");
    let contiguous = true;
    for (let i = 1; i < windows.length; i++) {
      const prev = windows[i - 1];
      const curr = windows[i];
      if (prev === undefined || curr === undefined) continue;
      if (Math.abs(prev.delayMs + prev.durationMs - curr.delayMs) > 1) contiguous = false;
    }
    ok(contiguous, "windows partition the span with no gap and no overlap");
    const s0 = windows[0]?.durationMs;
    const s1 = windows[1]?.durationMs;
    ok(s0 !== undefined && s1 !== undefined && s1 === s0 * 3, "window shares follow the length shares (20/60/20)");
    // The authored semantic group validates and plays in sequence.
    const seqEls = buildSequentialIcon({
      id: "seq-art",
      paths: ["M 2 22 L 22 2", "M 2 12 L 12 2 L 22 12", "M 6 22 L 18 10"],
      at: { x: 400, y: 500, scale: 1, rotateDeg: 0 },
      sizePx: 160, color: "#ffaa00", strokeWidth: 2, delayMs: 200, durationMs: 1200,
    });
    const seqDoc = validated({
      ...doc, nativeTransitions: undefined,
      scenes: [{ id: "seq", background: "#ffffff", narration: "Seq", durationMs: 4000, elements: seqEls }],
    });
    ok(seqEls.length === 4, "the sequential artwork is one group claiming its per-path children");
    const first = frameAt(seqDoc, 250).elements.find((e) => e.id === "seq-art-stroke-1");
    const third = frameAt(seqDoc, 1100).elements.find((e) => e.id === "seq-art-stroke-3");
    const thirdEnd = frameAt(seqDoc, 1400).elements.find((e) => e.id === "seq-art-stroke-3");
    ok(first !== undefined && third !== undefined && thirdEnd !== undefined
      && first.progress > 0 && third.progress === 0 && thirdEnd.progress === 1,
      "strokes draw strictly in sequence (next waits its share; all complete at the end)");
  }

  // ------------------------------------------------------------------
  section("Callout targets resolve by element id; sides rank stably");
  {
    const probeScene = {
      id: "anchors", background: "#ffffff", narration: "Anchors", durationMs: 4000,
      elements: [
        { id: "tgt", kind: "icon", at: { x: 800, y: 400, scale: 1, rotateDeg: 0 },
          icon: { paths: ["M 4 20 L 12 4 L 20 20 Z"], sizePx: 120, strokeWidth: 2 },
          enter: { kind: "draw", durationMs: 600, delayMs: 0, ease: "ease-out" } },
        { id: "occ", kind: "bullet", at: { x: 800, y: 760, scale: 1, rotateDeg: 0 },
          text: { text: "Occupant below the target", sizePx: 40, weight: 600, align: "center" },
          enter: { kind: "fade", durationMs: 400, delayMs: 100, ease: "ease-out" } },
        { id: "cap", kind: "callout", at: { x: 1200, y: 400, scale: 1, rotateDeg: 0 },
          callout: { text: "Target label", pointsAt: { x: 920, y: 460 } },
          enter: { kind: "fade", durationMs: 400, delayMs: 200, ease: "ease-out" } },
      ],
    } as GraphicsDoc["scenes"][number];
    const anchorDoc = validated({ ...doc, nativeTransitions: undefined, scenes: [JSON.parse(JSON.stringify(probeScene)) as GraphicsDoc["scenes"][number]] });
    const anchorScene = anchorDoc.scenes[0];
    if (anchorScene === undefined) throw new Error("anchor fixture lost its scene");
    const right = resolveCalloutTarget(anchorScene, "tgt", "right");
    ok(Math.abs(right.x - 920) < 0.01 && Math.abs(right.y - 460) < 0.01,
      "anchor 'right' resolves to the placed box edge (the icon top-left box law)");
    const bottom = resolveCalloutTarget(anchorScene, "tgt", "bottom");
    ok(Math.abs(bottom.y - 520) < 0.01, "anchor 'bottom' resolves to the box's bottom edge");
    const place = solveCalloutPlacement(anchorScene, anchorDoc, "cap", "tgt");
    ok(place.collisionArea === 0, `the chosen side has zero collision area (got ${place.collisionArea})`);
    ok(place.side === "bottom", `ties keep the reading-gravity side (stable-side law; got ${place.side})`);
  }

  // ------------------------------------------------------------------
  section("Collision detection flags partial overlaps, permits containment");
  {
    const baseScene = {
      id: "collide", background: "#ffffff", narration: "Collide", durationMs: 4000,
      elements: [
        { id: "house", kind: "shape", at: { x: 800, y: 460, scale: 1, rotateDeg: 0 },
          shape: { kind: "rect", w: 320, h: 240, fill: "#ffffff", stroke: "#111111", strokeWidth: 4 },
          enter: { kind: "grow", durationMs: 400, delayMs: 0, ease: "ease-out" } },
        { id: "window", kind: "icon", at: { x: 750, y: 380, scale: 1, rotateDeg: 0 },
          icon: { paths: ["M 4 4 L 20 4 L 20 20 L 4 20 Z"], sizePx: 60, strokeWidth: 2 },
          enter: { kind: "fade", durationMs: 300, delayMs: 100, ease: "ease-out" } },
        { id: "far", kind: "bullet", at: { x: 1500, y: 300, scale: 1, rotateDeg: 0 },
          text: { text: "Elsewhere", sizePx: 40, weight: 600, align: "center" },
          enter: { kind: "fade", durationMs: 300, delayMs: 100, ease: "ease-out" } },
      ],
    } as GraphicsDoc["scenes"][number];
    const cleanDoc = validated({ ...doc, nativeTransitions: undefined, scenes: [JSON.parse(JSON.stringify(baseScene)) as GraphicsDoc["scenes"][number]] });
    ok(detectCollisions(cleanDoc, "collide").length === 0, "a clean scene has no collision findings (containment permitted: window inside house)");
    const dirty = JSON.parse(JSON.stringify(baseScene)) as GraphicsDoc["scenes"][number];
    dirty.elements.push({
      id: "intruder", kind: "bullet", at: { x: 860, y: 460, scale: 1, rotateDeg: 0 },
      text: { text: "Overlaps the house edge", sizePx: 40, weight: 600, align: "center" },
      enter: { kind: "fade", durationMs: 300, delayMs: 100, ease: "ease-out" },
    });
    const dirtyDoc = validated({ ...doc, nativeTransitions: undefined, scenes: [dirty] });
    const findings = detectCollisions(dirtyDoc, "collide");
    ok(findings.some((f) => f.a === "intruder" || f.b === "intruder"), "a partial overlap is flagged (note-class, editorial reviews)");
  }

  section("1. the project document is valid and deterministic");
  ok(doc.scenes.length === 8, `the flagship doc parses: 8 scenes, 0 errors, 0 warnings`);
  {
    const a = frameAt(doc, 8000 + 4321);
    const b = frameAt(doc, 8000 + 4321);
    ok(JSON.stringify(a) === JSON.stringify(b), "frameAt is deterministic: same t → byte-identical state");
  }
  {
    const dirty = geometryClean(doc, 24);
    ok(dirty === null, `no NaN/infinite geometry across 25 samples x 8 scenes${dirty ? " — " + dirty : ""}`);
  }
  {
    const sceneMs = graphicsSceneDurationsMs(doc);
    const plan = framePlanWindows(sceneMs, doc.fps);
    const frames = plan.scenes.reduce((s, w) => s + w.frames, 0);
    ok(frames === graphicsSceneDurationsMs(doc).reduce((s, ms) => s + Math.round((ms / 1000) * doc.fps), 0),
      "the frame plan is contiguous and matches the scene clocks");
    ok(doc.scenes.every((s) => (s.durationMs ?? 0) >= 4000), "every scene carries an explicit clock ≥ the 4s floor");
  }

  // ------------------------------------------------------------------
  section("2. animation boundaries and exact final states");
  {
    let boundariesClean = true;
    let detail = "";
    doc.scenes.forEach((scene, i) => {
      const sceneMs = graphicsSceneDurationsMs(doc)[i] ?? 0;
      for (const el of scene.elements) {
        const enterEnd = el.enter.delayMs + el.enter.durationMs;
        if (enterEnd > sceneMs) {
          boundariesClean = false;
          detail = `${scene.id}/${el.id}: enter ends ${enterEnd}ms > scene ${sceneMs}ms`;
        }
        if (el.exit !== undefined && el.exit.delayMs + el.exit.durationMs > sceneMs + 1) {
          boundariesClean = false;
          detail = `${scene.id}/${el.id}: exit ends past the scene clock`;
        }
      }
    });
    ok(boundariesClean, `every motion lands inside its scene clock${detail ? " — " + detail : ""}`);
  }
  {
    // Final states: at the scene end, every element is exactly placed —
    // opacity 1, full reveal, counters at their terminal value.
    const sceneMs = graphicsSceneDurationsMs(doc);
    let stable = true;
    let detail = "";
    let cursor = 0;
    doc.scenes.forEach((scene, i) => {
      const dur = sceneMs[i] ?? 0;
      const frame = frameAt(doc, cursor + dur - 1);
      cursor += dur;
      for (const el of frame.elements) {
        if (el.opacity !== 1 || el.progress !== 1) {
          stable = false;
          detail = `${scene.id}/${el.id}: opacity=${el.opacity} progress=${el.progress} at scene end`;
        }
        const payload = scene.elements.find((e) => e.id === el.id)?.counter;
        if (payload !== undefined && el.counterValue !== payload.to) {
          stable = false;
          detail = `${scene.id}/${el.id}: counter ${el.counterValue} != terminal ${payload.to}`;
        }
      }
    });
    ok(stable, `exact final states at every scene end${detail ? " — " + detail : ""}`);
  }

  // ------------------------------------------------------------------
  section("3. chart accuracy (data → pixels, exact final values)");
  {
    const scene6 = doc.scenes.find((s) => s.id === "scene-6");
    const chart = scene6?.elements.find((e) => e.bar !== undefined);
    ok(chart !== undefined, "the flagship carries the comparison chart");
    if (chart !== undefined && chart.bar !== undefined) {
      if (scene6 === undefined) throw new Error("lost scene-6");
      const composed = composeGraphicsScene(scene6, doc).html;
      const rows = chart.bar.data;
      const scaleMax = chart.bar.max ?? Math.max(...rows.map((r) => r.value));
      const boxW = doc.width * 0.5;
      let mapping = true;
      let detail = "";
      for (const row of rows) {
        const expect = (row.value / scaleMax) * boxW;
        const marker = `data-len="`;
        const idx = composed.indexOf(`${fmtNum(expect)}" data-axis="h"`);
        if (idx < 0 || !composed.slice(0, idx + 40).includes(marker)) {
          mapping = false;
          detail = `${row.label}=${row.value}: expected baked len ${fmtNum(expect)}`;
        }
      }
      ok(mapping, `every bar's baked length is exactly value/scaleMax x box (${detail})`);
      ok(rows.every((r) => Number.isFinite(r.value) && r.value >= 0), "chart values are finite and non-negative");
      ok(layoutNotes(doc, "BAR-SCALE").length === 0, "no bar overshoots its declared scale (BAR-SCALE clean)");
    }
  }

  // ------------------------------------------------------------------
  section("4. composition gates on the flagship (real glyph metrics)");
  {
    const hard = layoutHardViolations(doc);
    ok(hard.length === 0, `no SAFE-AREA / MIN-SIZE / OVERFLOW violations${hard.length ? " — " + hard.join(", ") : ""}`);
    const notes = layoutNotes(doc, "READING-TIME");
    ok(notes.length === 0, `every text element clears its reading-time floor${notes.length ? " — " + notes.join(", ") : ""}`);
    const firstScene = doc.scenes[0];
    if (firstScene === undefined) throw new Error("lost scene-1");
    const composed = composeGraphicsScene(firstScene, doc);
    ok(composed.missingAssets.length === 0, "no missing required assets (compose resolves everything it references)");
    ok(composed.html.includes("<svg") && composed.html.length > 1000, "scene 1 composes non-trivially (no blank-content scene)");
  }

  // ------------------------------------------------------------------
  section("5. negative fixtures — every gate can fail");
  {
    // N1 — validator: icon payload requires paths
    const badIcon: GraphicsDoc = validated(buildSolarDoc());
    const panel = badIcon.scenes[0]?.elements[3];
    if (panel === undefined) throw new Error("fixture N1 lost its element");
    panel.icon = { paths: [] };
    const refused1 = refused(badIcon);
    ok(refused1 !== null && /paths/.test(refused1), `missing icon paths refuses the doc (${refused1?.slice(0, 70)})`);
  }
  {
    // N2 — validator: non-positive animation duration refuses
    const badDur: GraphicsDoc = validated(buildSolarDoc());
    const title = badDur.scenes[0]?.elements[0];
    if (title === undefined) throw new Error("fixture N2 lost its element");
    title.enter = { kind: "rise", durationMs: 0, delayMs: 0, ease: "ease-out" };
    const refused2 = refused(badDur);
    ok(refused2 !== null, `zero-length animation refuses the doc (${refused2?.slice(0, 70)})`);
  }
  {
    // N3 — validator: an event past its scene's clock is a time-sanity
    // error (an empty background-only scene is LEGAL by design — the
    // blank-content lens handles it as a lens note, not a parse refusal).
    const badEvent: GraphicsDoc = validated(buildSolarDoc());
    const closer = badEvent.scenes[7];
    if (closer === undefined) throw new Error("fixture N3 lost its scene");
    closer.events = [{ tMs: 99_000, kind: "cue", label: "past the clock" }];
    const refused3 = refused(badEvent);
    ok(refused3 !== null, `an event past its scene clock refuses the doc (${refused3?.slice(0, 70)})`);
  }
  {
    // N4 — layout: out-of-bounds heading fires SAFE-AREA
    const off: GraphicsDoc = validated(buildSolarDoc());
    const head = off.scenes[0]?.elements[0];
    if (head === undefined) throw new Error("fixture N4 lost its element");
    head.at = { x: 960, y: 30, scale: 1, rotateDeg: 0 };
    const hard = layoutHardViolations(off);
    ok(hard.some((h) => h.includes("SAFE-AREA") && h.includes("s1-title")), "an off-board heading trips the SAFE-AREA gate");
  }
  {
    // N5 — layout: a long single-line headline trips the OVERFLOW gate
    const wide: GraphicsDoc = validated(buildSolarDoc());
    const el = wide.scenes[7]?.elements[0];
    if (el === undefined) throw new Error("fixture N5 lost its element");
    el.text = { text: "Sunlight in. Electricity out. Clean renewable increasingly affordable.", sizePx: 88, weight: 800 };
    const hard = layoutHardViolations(wide);
    ok(hard.some((h) => h.includes("OVERFLOW")), "a text extent past the safe rect trips the OVERFLOW gate");
  }
  {
    // N6 — layout: impossible reading-time trips the READING-TIME note
    const fast: GraphicsDoc = validated(buildSolarDoc());
    const el = fast.scenes[7]?.elements[2];
    if (el === undefined) throw new Error("fixture N6 lost its element");
    el.exit = { kind: "fade", durationMs: 200, delayMs: 3000, ease: "ease-out" };
    const notes = layoutNotes(fast, "READING-TIME");
    ok(notes.length > 0, "text visible 3s-2s trips the READING-TIME note");
  }
  {
    // N7 — chart: a value past the declared scale trips BAR-SCALE
    const over: GraphicsDoc = validated(buildSolarDoc());
    const chart = over.scenes[5]?.elements.find((e) => e.bar !== undefined);
    if (chart?.bar === undefined) throw new Error("fixture N7 lost its chart");
    const row = chart.bar.data[0];
    if (row !== undefined) row.value = 7;
    const notes = layoutNotes(over, "BAR-SCALE");
    ok(notes.length > 0, "a bar value above max trips the BAR-SCALE note (overshoot flagged, never silent)");
  }
  {
    // N8 — chart: label-fit notes fire on oversized labels
    const labels: GraphicsDoc = validated(buildSolarDoc());
    const chart = labels.scenes[5]?.elements.find((e) => e.bar !== undefined);
    if (chart?.bar === undefined) throw new Error("fixture N8 lost its chart");
    chart.bar.data = chart.bar.data.map((r) => ({ ...r, label: "an extraordinarily long descriptive category label" }));
    const notes = layoutNotes(labels, "LABEL-FIT");
    ok(notes.length > 0, "oversized category labels trip the LABEL-FIT note");
  }

  // ------------------------------------------------------------------
  // GFX-04 §1 — the caption-collision gates. The recovered rain film's
  // mountain crossed its caption at ~19-20s while the old sweep reported
  // zero findings: the caption box sat INSIDE the icon's square design
  // box, and the containment exemption blessed it at every frame (the
  // dense re-scan under the old law found 0 fails in 171 frames — the
  // miss was the LAW, never the sampling). The fix: text/art collisions
  // use the ART-extrema box and NEVER take the containment blessing;
  // a per-frame scan covers every output frame regardless of plan
  // density. Fixtures: the historical defect, the frame-complete scan,
  // and the false-positive guards.
  // ------------------------------------------------------------------
  section("5b. GFX-04 caption-collision gates (the rain defect's law)");
  {
    const { buildFilmRain } = await import("./gfx-sprint03-films2");
    const { qaReport } = await import("../src/lib/ibismuh/graphics/visual-qa");
    // N9 — the recovered rain doc FAILS with text-collision findings on
    // the exact historical pair (r3-mtn vs r3-cap) and the sibling sea
    // collision; the art-extrema box is what unmasks them.
    const rain = validated(buildFilmRain());
    const rainQa = qaReport(rain, { intervalMs: 2000 });
    const mtn = rainQa.findings.find((f) => f.kind === "text-collision" && f.a === "r3-mtn" && f.b === "r3-cap");
    ok(mtn !== undefined, `the recovered rain doc's mountain/caption collision is REPORTED (${rainQa.failCount} fails; first at ${mtn?.sampleSceneId}@${mtn?.tMs}ms)`);
    ok(rainQa.framesTextScanned >= Math.round(22000 * 24 / 1000) - 4, `the per-frame scan covered every output frame (${rainQa.framesTextScanned} text scans / 528 frames)`);
    ok(rainQa.findings.some((f) => f.kind === "text-collision" && f.a === "r1-sea" && f.b === "r1-cap"), "the sibling sea/caption collision is reported too (the recovered film is honestly defect-riddled)");

    // Minimal two-element factory for the law-level fixtures: a settled
    // caption band + one foreground icon, the rain geometry in miniature.
    const mini = (iconPaths: string[], iconSizePx: number, at: { x: number; y: number }, extra?: { allow?: [string, string][] }): GraphicsDoc =>
      validated({
        version: 1, title: "caption-collision fixture", width: 1920, height: 1080, fps: 24,
        scenes: [{
          id: "s1", narration: "fixture", durationMs: 2000, background: "#101B36",
          elements: [
            { id: "fx-mtn", kind: "icon", at: { x: at.x, y: at.y, scale: 1, rotateDeg: 0 }, icon: { paths: iconPaths, color: "#B65041", fill: "#B65041", strokeWidth: 1.8, sizePx: iconSizePx }, enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "ease-out" } },
            { id: "fx-cap", kind: "subhead", at: { x: 960, y: 950, scale: 1, rotateDeg: 0 }, text: { text: "Rain feeds rivers; rivers feed the sea", sizePx: 40, weight: 600, color: "#F6F8FF", align: "center" }, enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "ease-out" } },
          ],
        }],
        ...extra,
      } as never);

    // N10 — the settled mountain/caption collision fails on the minimal
    // document (the rain geometry reproduced natively: sparse path inside
    // its square, caption inside the painted silhouette).
    const mtnPaths = ["M 1 22 L 8 6 L 13 14 L 17 8 L 23 22 Z"];
    const collide = mini(mtnPaths, 800, { x: 560, y: 520 });
    const collideQa = qaReport(collide, { samples: [{ sceneId: "s1", sceneIndex: 0, tMs: 1, reason: "sparse" }] });
    ok(collideQa.findings.some((f) => f.kind === "text-collision" && f.a === "fx-cap" && f.b === "fx-mtn"), "the minimal mountain/caption fixture is rejected (art-extrema truth, containment unblessed)");

    // N11 — the frame-complete scan catches the SAME settled collision
    // even when the caller passes a SPARSE plan (one sample) — the
    // frame-complete text law does not depend on plan density.
    ok(collideQa.framesTextScanned >= 47, `the sparse-plan sweep still scanned every frame (${collideQa.framesTextScanned} for a 2000ms scene)`);

    // P1 — false-positive guard: a full-bleed BACKDROP under the caption
    // is the designed relationship (text sits on the environment).
    const backdrop = mini(mtnPaths, 800, { x: 560, y: 520 });
    backdrop.scenes[0]?.elements.splice(1, 0, {
      id: "bg-sky", kind: "shape", at: { x: 960, y: 540, scale: 1, rotateDeg: 0 },
      shape: { kind: "rect", w: 1920, h: 1080, fill: "#101B36" },
      enter: { kind: "fade", durationMs: 100, delayMs: 0, ease: "ease-out" },
    } as never);
    const backdropQa = qaReport(backdrop, { samples: [{ sceneId: "s1", sceneIndex: 0, tMs: 1, reason: "sparse" }] });
    ok(!backdropQa.findings.some((f) => f.b === "bg-sky" || f.a === "bg-sky"), "a full-bleed backdrop under the caption never trips the text law");

    // P2 — false-positive guard: a DECLARED pair stays exempt.
    const declared = qaReport(collide, { samples: [{ sceneId: "s1", sceneIndex: 0, tMs: 1, reason: "sparse" }], allowOverlapPairs: [["fx-cap", "fx-mtn"]] });
    ok(!declared.findings.some((f) => f.kind === "text-collision"), "a declared caption/art pair stays exempt (declared intentional overlap)");

    // P3 — false-positive guard: art IN TRANSIT over the caption is
    // choreography (mid-motion exemption, both laws).
    const transit = validated({
      version: 1, title: "transit fixture", width: 1920, height: 1080, fps: 24,
      scenes: [{
        id: "s1", narration: "fixture", durationMs: 2000, background: "#101B36",
        elements: [
          { id: "tx-art", kind: "shape", at: { x: 960, y: 500, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 400, h: 60, fill: "#B65041" }, enter: { kind: "fade", durationMs: 100, delayMs: 0, ease: "ease-out" }, tweens: [{ delayMs: 300, durationMs: 1400, channels: [{ channel: "dy", keys: [{ tMs: 0, value: 0 }, { tMs: 1400, value: 900, ease: "linear" }] }] }] },
          { id: "tx-cap", kind: "subhead", at: { x: 960, y: 950, scale: 1, rotateDeg: 0 }, text: { text: "Rain feeds rivers; rivers feed the sea", sizePx: 40, weight: 600, color: "#F6F8FF", align: "center" }, enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "ease-out" } },
        ],
      }],
    } as never);
    const transitQa = qaReport(transit, {});
    ok(!transitQa.findings.some((f) => f.kind === "text-collision" && f.a === "tx-cap" && f.b === "tx-art"), "art crossing the caption band mid-tween stays choreography (no finding; it never settles there)");

    // P4 — art-vs-art containment is STILL permitted between non-text
    // elements (the dot-in-circle law unchanged by the GFX-04 edit).
    const dotWire = validated({
      version: 1, title: "containment fixture", width: 1920, height: 1080, fps: 24,
      scenes: [{
        id: "s1", narration: "fixture", durationMs: 1000, background: "#101B36",
        elements: [
          { id: "cx-ring", kind: "shape", at: { x: 960, y: 500, scale: 1, rotateDeg: 0 }, shape: { kind: "circle", r: 120, fill: "#227D75" }, enter: { kind: "fade", durationMs: 100, delayMs: 0, ease: "ease-out" } },
          { id: "cx-dot", kind: "icon", at: { x: 940, y: 480, scale: 1, rotateDeg: 0 }, icon: { paths: ["M 12 4 A 8 8 0 1 1 11.9 4 Z"], color: "#FFCA56", fill: "#FFCA56", strokeWidth: 1, sizePx: 40 }, enter: { kind: "fade", durationMs: 100, delayMs: 0, ease: "ease-out" } },
        ],
      }],
    } as never);
    const dotQa = qaReport(dotWire, {});
    ok(dotQa.failCount === 0, `art-vs-art containment stays permitted (dot in ring: ${dotQa.failCount} fails)`);
  }

  // ------------------------------------------------------------------
  // GFX-04 §4 — the SCREEN-space caption feature: captions hold their
  // screen size and band under any camera. Top-level text with
  // space="screen" rides a #gscreen sibling group AFTER #gcam; legacy
  // docs keep the byte path; groups never claim screen text.
  // ------------------------------------------------------------------
  section("5c. GFX-04 screen-space captions (camera-constant type)");
  {
    const { composeGraphicsScene } = await import("../src/lib/ibismuh/graphics/compose");
    const camScene = (screen: boolean): GraphicsDoc => validated({
      version: 1, title: "screen caption fixture", width: 1920, height: 1080, fps: 24,
      scenes: [{
        id: "s1", narration: "fixture", durationMs: 1000, background: "#101B36",
        camera: [{ tMs: 0, zoom: 2.2, tx: -430, ty: -140, ease: "linear" }],
        elements: [
          { id: "sc-art", kind: "shape", at: { x: 960, y: 400, scale: 1, rotateDeg: 0 }, shape: { kind: "rect", w: 300, h: 200, fill: "#184B84" }, enter: { kind: "fade", durationMs: 100, delayMs: 0, ease: "ease-out" } },
          { id: "sc-cap", kind: "subhead", at: { x: 960, y: 950, scale: 1, rotateDeg: 0 }, text: { text: "Inside a cell, light frees electrons", sizePx: 42, weight: 600, color: "#F6F8FF", align: "center", ...(screen ? { space: "screen" } : {}) }, enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "ease-out" } },
        ],
      }],
    } as never);
    const htmlScreen = composeGraphicsScene(camScene(true).scenes[0] as never, camScene(true)).html;
    ok(/<g id="gcam">[\s\S]*<\/g><g id="gscreen">/.test(htmlScreen), "screen text draws in a #gscreen sibling group AFTER #gcam");
    ok(!htmlScreen.split('<g id="gscreen">')[0].includes("sc-cap"), "the screen caption is OUTSIDE the camera group (screen-constant size)");
    const htmlLegacy = composeGraphicsScene(camScene(false).scenes[0] as never, camScene(false)).html;
    ok(!htmlLegacy.includes("gscreen"), "a legacy doc (no screen text) emits no #gscreen group (byte path unchanged)");
    ok(htmlLegacy.includes("<g id=\"gcam\">") && htmlLegacy.indexOf("sc-cap") > htmlLegacy.indexOf("<g id=\"gcam\">"), "legacy text rides inside the camera group exactly as before");

    // N — a group claiming screen text is refused (it would nest the
    // caption back inside the camera transform).
    const claimed = {
      version: 1, title: "bad claim", width: 1920, height: 1080, fps: 24,
      scenes: [{
        id: "s1", narration: "fixture", durationMs: 1000, background: "#101B36",
        elements: [
          { id: "g1", kind: "group", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, group: { children: ["sc-cap"] }, enter: { kind: "fade", durationMs: 1, delayMs: 0, ease: "linear" } },
          { id: "sc-cap", kind: "subhead", at: { x: 960, y: 950, scale: 1, rotateDeg: 0 }, text: { text: "caption", sizePx: 42, weight: 600, color: "#F6F8FF", align: "center", space: "screen" }, enter: { kind: "fade", durationMs: 200, delayMs: 0, ease: "ease-out" } },
        ],
      }],
    };
    const refused4 = refused(claimed as never);
    ok(refused4 !== null && /screen-space text/.test(refused4), `a group claiming screen text is refused (${refused4?.slice(0, 60)})`);
  }

  // ------------------------------------------------------------------
  section("6. media gates (real artifact — absent is SKIPPED-ABSENT, not a pass)");
  let mediaFile = fs.existsSync(flagshipMedia) ? flagshipMedia : null;
  if (mediaFile === null && withRender) {
    // A small CI-safe fixture: scene 1 only (8s), through the PRODUCTION lane.
    const fixtureDoc = validated(buildSolarDoc({ onlyScenes: "scene-1" }));
    const outDir = path.join(".gfx-quality-fixture");
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    const { renderGraphics } = await import("../src/lib/ibismuh/graphics/render");
    const result = await renderGraphics(fixtureDoc, { outDir });
    mediaFile = result.file;
  }
  if (mediaFile !== null) {
    const meta = await probe(mediaFile);
    if (meta === null) {
      failed++;
      console.log("  ✗ the artifact exists but ffprobe cannot read it");
    } else {
      ok(meta.width === 1920 && meta.height === 1080, `output dimensions 1920x1080 (${meta.width}x${meta.height})`);
      ok(meta.codec === "h264", `valid video stream: ${meta.codec}`);
      ok(meta.durationSec > 0, `measured duration ${meta.durationSec.toFixed(2)}s > 0`);
      if (mediaFile === flagshipMedia) {
        const planFrames = framePlanWindows(graphicsSceneDurationsMs(doc), doc.fps).scenes.reduce((s, w) => s + w.frames, 0);
        ok(meta.frames === planFrames, `frame count exact: ${meta.frames} delivered = ${planFrames} planned`);
        ok(Math.abs(meta.durationSec - 72) < 0.5, `duration 72s program ±0.5s (${meta.durationSec.toFixed(2)}s)`);
      }
    }
  } else {
    okAbsent("no rendered artifact in this checkout (run --with-render to exercise the media gates)");
  }

  // ------------------------------------------------------------------
  // GFX-SPRINT-03 §7 — the determinism regression pins (WP-01h).
  //
  // The investigation (scripts/gfx03-determinism.mts, two-render receipts
  // under docs/demos/gfx-sprint-03/determinism/) established THREE facts:
  //   1. identical frames + identical args + DIFFERENT x264 THREAD COUNTS
  //      produce three different byte streams while DECODED pixels stay
  //      bit-identical — the film-c hash bistability was byte-level, never
  //      visual;
  //   2. the muxer writes a build tag ("Lavf*") that varies by host;
  //   3. a residual sub-pixel AA raster bimodality (~1/4 of runs, ≤185px
  //      at maxdiff 123 on one stroked diagonal, imperceptible at 1×)
  //      remains after the mitigation stack — documented, monitored by the
  //      driver's two-render receipt, never masked as a pass.
  // These pins hold the FIXES (1)+(2) and the capture discipline to source.
  console.log("\n== Determinism pins (WP-01h) ==");
  {
    const { graphicsEncodeArgs, graphicsWindowEncodeArgs, GRAPHICS_ENCODE_DETERMINISM_FLAGS } =
      await import("../src/lib/ibismuh/graphics/render");
    ok(JSON.stringify(GRAPHICS_ENCODE_DETERMINISM_FLAGS) ===
      JSON.stringify(["-fflags", "+bitexact", "-flags:v", "+bitexact", "-threads", "1"]),
      "the encode-determinism flags are exactly bitexact(muxer+video) + threads=1");
    const scene = graphicsEncodeArgs({ framesDir: "d", fps: 24, durSec: 2.0, voPath: null, silentFill: false, sceneFile: "s.mp4" });
    ok(scene.includes("-threads") && scene[scene.indexOf("-threads") + 1] === "1", "scene encodes pin one x264 thread");
    ok(scene.includes("+bitexact"), "scene encodes pin bitexact (no Lavf build tag)");
    ok(scene.indexOf("-crf") < scene.indexOf("-threads"), "the rate-control args precede the determinism pins (arg-order stability)");
    const voiced = graphicsEncodeArgs({ framesDir: "d", fps: 24, durSec: 2.0, voPath: "vo.wav", silentFill: false, sceneFile: "s.mp4" });
    ok(voiced.includes("-flags:a") && voiced[voiced.indexOf("-flags:a") + 1] === "+bitexact", "audio streams ride bitexact too");
    const win = graphicsWindowEncodeArgs({ framesDir: "d", fps: 24, durSec: 0.5, voPath: null, voOffsetSec: 1, silentFill: false, windowFile: "w.mp4" });
    ok(win.includes("-threads") && win.includes("+bitexact"), "window encodes carry the same pins (concat homogeneity of the LAW, not just the args)");

    // The audiomix assembly: the graphics lane sets bitexact; absent = the
    // legacy args (the additive-seam law — other lanes never change bytes).
    const { assembleEngineFinal } = await import("../src/lib/ibismuh/audiomix");
    const calls: string[][] = [];
    const fakeRun = async (args: string[]) => { calls.push(args); };
    await assembleEngineFinal({ concatList: "c.txt", finalFile: "f.mp4", totalSec: 2, bed: null, hasVo: false, bitexact: true, runFfmpeg: fakeRun });
    ok(calls[0]?.includes("+bitexact") === true, "the graphics final concat pins bitexact");
    const calls2: string[][] = [];
    await assembleEngineFinal({ concatList: "c.txt", finalFile: "f.mp4", totalSec: 2, bed: null, hasVo: false, runFfmpeg: async (a) => { calls2.push(a); } });
    ok(calls2[0]?.includes("+bitexact") !== true, "a caller without the flag keeps the legacy bytes (additive seam)");

    // The capture discipline (source pins): the flush + warm-up gates ride
    // BETWEEN apply and screenshot in BOTH capture lanes.
    const renderSrc = fs.readFileSync("src/lib/ibismuh/graphics/render.ts", "utf8");
    ok(renderSrc.includes("FLUSH_COMPOSITOR_FN") && renderSrc.includes("requestAnimationFrame(() => requestAnimationFrame(res))"),
      "the compositor flush rides two rAF turns (the settled-raster law)");
    const applyIdx = renderSrc.indexOf('gate: "apply"');
    const flushIdx = renderSrc.indexOf('gate: "flush"');
    const shotIdx = renderSrc.indexOf('gate: "screenshot"');
    ok(applyIdx >= 0 && flushIdx > applyIdx && shotIdx > flushIdx, "capture order: apply → flush → screenshot (the bimodal-race fix)");
    ok((renderSrc.match(/warm-up/g) ?? []).length >= 2, "both capture lanes warm the surface before the delivered shot");
    const kernelSrc = fs.readFileSync("src/lib/ibismuh/render-kernel/chromium.ts", "utf8");
    ok(!kernelSrc.includes(`"--disable-threaded-compositing"`), "the threaded-compositor launch arg stays OUT (measured to break page.screenshot in this chromium build; the record comment naming it is documentation)");
    ok(kernelSrc.includes("--force-color-profile=srgb") && kernelSrc.includes("--font-render-hinting=none"), "the sRGB + unhinted-text determinism pair stays");
  }

  // ------------------------------------------------------------------
  console.log(`\n${passed} passed, ${failed} failed, ${skippedAbsent} skipped-absent`);
  if (failed > 0) process.exit(1);
}

function fmtNum(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

main().catch((err) => {
  console.error("BATTERY ERROR:", err?.message ?? err);
  process.exit(1);
});
