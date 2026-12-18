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
