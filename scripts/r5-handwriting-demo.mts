// WB-SPRINT-01B-R5 WP3 — the handwriting demonstration video (30–45 s).
//
// A REAL render through the ONE production pipeline (renderWhiteboard — the
// same chromium + ffmpeg lane CI's batteries ride) that demonstrates the
// WB-04a centerline handwriting engine end to end:
//   - upper + lower case letters, digits, punctuation (scene 2/3)
//   - a math expression (scene 4 — the honest glyph boundary: "×" refuses
//     with a typed GLYPH_MISSING, so the ASCII form rides and the refusal
//     is recorded in the receipt)
//   - three distinct font sizes on one board (64 / 84 / 72 / 48 px …)
//   - natural pen lifts (every glyph is multiple centerline strokes with
//     travel between them; multi-word lines lift per word)
//   - semantic stroke order (the beat scheduler's draw_path events, recorded
//     per scene in the receipt — every scene rides a FEASIBLE §6 verdict)
//   - hand–pen tip alignment (the same plan drives both the ink and the
//     pen sprite — the WB-03B pixel gates certify it on this engine)
//   - smooth accel/decel (the naturalist timing law — stroke durations
//     ride real path lengths)
//   - a readable finished composition + a handwriting+illustration mix
//     (scene 5: a stroke-drawn sun/panel illustration with a hand caption)
//
// Artifacts (docs/demos/r5-handwriting-demo/):
//   final.mp4 · receipt.json (per-scene draw-event receipts + ink rows +
//   genuineness + the glyph probe) · contact-sheet.png (12 stamps) ·
//   sheet-before.png / sheet-after.png (per-scene first/last stamps) ·
//   SHA256SUMS.txt
//
// Run: node --import tsx scripts/r5-handwriting-demo.mts [--out DIR]

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { beatSceneEventsWithReport } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { applyHandTextMode } from "../src/lib/ibismuh/whiteboard/text-draw";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { guideMetaFromAsset } from "../src/lib/ibismuh/whiteboard/registered-ink";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { analyzeGrayFrames } from "./test-whiteboard-visual-gates.mts";

const execFileP = promisify(execFile);

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/demos/r5-handwriting-demo";
})();

const FPS = 24;
const HAND_SCALE = 1.5; // the benchmark's provisional default — unchanged
const CAPACITY_PROFILE = "whiteboard-wb03bs-capacity-v1";
const INK = "#1d3557";
const ACCENT = "#e76f51";
const GATE_W = 320;
const GATE_H = 180;

function f2(n: number): string {
  return Math.round(n * 100) / 100 + "";
}
const line = (x0: number, y0: number, x1: number, y1: number): string => `M ${f2(x0)} ${f2(y0)} L ${f2(x1)} ${f2(y1)}`;
const poly = (pts: Array<[number, number]>, close = false): string =>
  `M ${pts.map(([x, y]) => `${f2(x)} ${f2(y)}`).join(" L ")}${close ? " Z" : ""}`;
const circle = (cx: number, cy: number, r: number): string =>
  `M ${f2(cx + r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx - r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx + r)} ${f2(cy)}`;
const svgWrap = (w: number, h: number, body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>`;

function makeAsset(id: string, svg: string, tags: string[], textMode?: "hand"): WhiteboardAsset {
  const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const asset: WhiteboardAsset = { id, svg: inner, viewBox: { w: 0, h: 0 }, tags };
  if (textMode) asset.textMode = textMode;
  const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
  asset.viewBox = { w: Number(m?.[1] ?? 300), h: Number(m?.[2] ?? 300) };
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  if (!report.ok) {
    const detail = report.findings.map((f) => `${f.check}: ${f.reason ?? ""} (${f.pathId ?? ""})`).join(" · ");
    throw new Error(`demo asset "${id}" failed the W3 upload validator: ${detail}`);
  }
  return asset;
}

function handText(id: string, text: string, fontSize: number, vw: number, vh: number, fill = INK): WhiteboardAsset {
  return makeAsset(
    id,
    svgWrap(vw, vh, `<text id="lbl" x="30" y="${Math.round(vh * 0.72)}" font-size="${fontSize}" fill="${fill}">${text}</text>`),
    ["upload", "label"],
    "hand"
  );
}

// The scene-5 illustration — a stroke-drawn sun + panel (the progressive
// non-hand lane) the hand-written caption sits under. The ink budget is
// deliberately lean: the capacity law rides NATURAL hand velocity
// (~93 px/s), so a dense illustration would compress the pen past its
// motion ceiling — the demo keeps every scene inside the FEASIBLE verdict.
function sunPanelSvg(): string {
  const paths: string[] = [];
  paths.push(`<path id="sp-sun" d="${circle(110, 100, 44)}" fill="none" stroke="${ACCENT}" stroke-width="5" stroke-linecap="round"/>`);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (Math.PI / 6) * i;
    paths.push(
      `<path id="sp-ray-${i}" d="${line(110 + Math.cos(a) * 56, 100 + Math.sin(a) * 56, 110 + Math.cos(a) * 76, 100 + Math.sin(a) * 76)}" fill="none" stroke="${ACCENT}" stroke-width="4.5" stroke-linecap="round"/>`
    );
  }
  paths.push(`<path id="sp-arrow" d="${line(168, 150, 250, 220)}" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>`);
  paths.push(`<path id="sp-frame" d="${poly([[220, 270], [470, 230], [486, 350], [236, 390]], true)}" fill="none" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`);
  paths.push(`<path id="sp-col" d="${line(352, 250, 362, 370)}" fill="none" stroke="${INK}" stroke-width="2.5"/>`);
  paths.push(`<path id="sp-row" d="${line(228, 310, 478, 272)}" fill="none" stroke="${INK}" stroke-width="2.5"/>`);
  return svgWrap(520, 420, paths.join(""));
}

interface DemoEvent {
  type: string;
  assetId: string;
  pathId?: string;
  textId?: string;
  startMs: number;
  durationMs: number;
  inkLen?: number;
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 0. The honest glyph probe — the multiplication sign refuses (typed
  //    GLYPH_MISSING); the ASCII form rides the math scene and the refusal
  //    is a receipt row, never a silent substitution.
  let glyphProbe: { probe: string; refused: boolean; error?: string } = { probe: "12 × 4 = 48", refused: false };
  try {
    applyHandTextMode('<text id="gp" x="20" y="80" font-size="64" fill="#1d3557">12 × 4 = 48</text>');
  } catch (e) {
    glyphProbe = { probe: "12 × 4 = 48", refused: true, error: e instanceof Error ? e.message.split("\n")[0] : String(e) };
  }

  // 1. The uploads — seven hand-text assets + one illustration.
  const uploads: WhiteboardAsset[] = [
    handText("r5-title", "Handwriting", 64, 820, 140),
    handText("r5-subtitle", "the centerline pen", 44, 760, 100),
    handText("r5-alphabet", "AaBbCcDdEeFf", 84, 820, 160),
    handText("r5-digits", "0123456789", 84, 660, 160),
    handText("r5-punct", ".,;:!?", 84, 460, 160),
    handText("r5-math-1", "f(x) = 2x + 7", 72, 720, 150),
    handText("r5-math-2", "12 * 4 = 48", 72, 620, 150),
    makeAsset("r5-sun-panel", sunPanelSvg(), ["upload", "object"]),
    handText("r5-caption", "Solar power", 48, 460, 120, ACCENT),
  ];

  const scenes = [
    {
      id: "title",
      narration: "Handwriting.",
      durationMs: 10000,
      background: "#ffffff",
      placements: [
        { assetId: "r5-title", placementId: "t1", placement: { x: 540, y: 300, scale: 1.25, rotateDeg: 0 }, order: 0 },
        { assetId: "r5-subtitle", placementId: "t2", placement: { x: 560, y: 540, scale: 1.1, rotateDeg: 0 }, order: 1 },
      ],
      animations: [],
      camera: [],
    },
    {
      id: "alphabet",
      narration: "Upper and lower case, drawn glyph by glyph.",
      durationMs: 8000,
      background: "#ffffff",
      placements: [{ assetId: "r5-alphabet", placementId: "a1", placement: { x: 520, y: 400, scale: 1.2, rotateDeg: 0 }, order: 0 }],
      animations: [],
      camera: [],
    },
    {
      id: "digits-punct",
      narration: "Digits and punctuation.",
      durationMs: 8000,
      background: "#ffffff",
      placements: [
        { assetId: "r5-digits", placementId: "d1", placement: { x: 400, y: 280, scale: 1.45, rotateDeg: 0 }, order: 0 },
        { assetId: "r5-punct", placementId: "p1", placement: { x: 400, y: 640, scale: 1.45, rotateDeg: 0 }, order: 1 },
      ],
      animations: [],
      camera: [],
    },
    {
      id: "math",
      narration: "A function and its arithmetic.",
      durationMs: 8000,
      background: "#ffffff",
      placements: [
        { assetId: "r5-math-1", placementId: "m1", placement: { x: 420, y: 300, scale: 1.3, rotateDeg: 0 }, order: 0 },
        { assetId: "r5-math-2", placementId: "m2", placement: { x: 420, y: 570, scale: 1.3, rotateDeg: 0 }, order: 1 },
      ],
      animations: [],
      camera: [],
    },
    {
      id: "mixed",
      narration: "Solar power.",
      durationMs: 9000,
      background: "#ffffff",
      placements: [
        { assetId: "r5-sun-panel", placementId: "ill1", placement: { x: 520, y: 110, scale: 1.0, rotateDeg: 0 }, order: 0 },
        { assetId: "r5-caption", placementId: "c1", placement: { x: 560, y: 740, scale: 1.15, rotateDeg: 0 }, order: 1 },
      ],
      animations: [],
      camera: [],
    },
  ];

  const project = {
    title: "WB-SPRINT-01B-R5 WP3 — the handwriting demonstration",
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "photo" as const, scale: HAND_SCALE, side: "right" as const },
    qualityProfile: CAPACITY_PROFILE,
    scenes,
  };

  // 2. The draw-event receipts — re-derived through the SAME scheduling
  //    seam the render loop rides (loadLibrary → geometry → beatSceneEvents).
  const lib = loadLibrary(uploads);
  const geometry = buildGeometry(
    [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths, guides: guideMetaFromAsset(ex.asset) }))
  );
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const laws = resolveQualityLaws(CAPACITY_PROFILE);
  const inkLenOf = (pathId: string): number | undefined => {
    for (const ex of lib.extracted.values()) {
      const p = ex.paths.find((pp) => pp.id === pathId);
      if (!p) continue;
      const pts = [...p.d.matchAll(/([\d.-]+) ([\d.-]+)/g)].map((m) => ({ x: Number(m[1]), y: Number(m[2]) }));
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      return Math.round(len * 10) / 10;
    }
    return undefined;
  };
  const sceneReceipts = scenes.map((s) => {
    const { events, feasibility } = beatSceneEventsWithReport(s as never, s.durationMs, geometry, assetTags, undefined, assetMeta, laws, {
      fps: FPS,
    });
    const evs = (events as unknown as DemoEvent[]).map((e) => ({
      type: e.type,
      assetId: e.assetId,
      pathId: e.pathId,
      startMs: Math.round(e.startMs),
      durationMs: Math.round(e.durationMs),
      ...(e.pathId ? { inkLen: inkLenOf(e.pathId) } : {}),
    }));
    const draws = evs.filter((e) => e.type === "draw_path");
    const wipes = evs.filter((e) => e.type === "write_text");
    return {
      sceneId: s.id,
      durationMs: s.durationMs,
      drawEvents: draws.length,
      writeTexts: wipes.length,
      totalEvents: evs.length,
      feasibility: feasibility ? { verdict: (feasibility as { verdict?: string }).verdict ?? "recorded" } : null,
      events: evs,
    };
  });

  // 3. THE RENDER — the one production pipeline, no VO (explicit scene clocks).
  console.log("render: 1920x1080@24, 5 scenes, 43s planned …");
  const t0 = Date.now();
  const result = await renderWhiteboard(project as never, { outDir: OUT_DIR, uploadedAssets: uploads });
  const renderSec = Math.round((Date.now() - t0) / 100) / 10;
  const deliveredSec = await probeDurationSec(result.file);
  const totalFrames = (result.scenes as Array<{ frames: number }>).reduce((a, s) => a + s.frames, 0);
  console.log(`render done in ${renderSec}s — ${result.file} (${deliveredSec}s, ${totalFrames} frames)`);

  // 4. The ink receipt — the delivered MP4 measured at the gate raster; the
  //    per-scene final-ink rows ride the cumulative frame ranges.
  const raw = await execFileP(
    "ffmpeg",
    ["-y", "-i", result.file, "-vf", `scale=${GATE_W}:${GATE_H},format=gray`, "-f", "rawvideo", "-"],
    { maxBuffer: 1024 * 1024 * 512, encoding: "buffer" as never }
  );
  const rows = analyzeGrayFrames(raw.stdout as unknown as Buffer, GATE_W, GATE_H);
  let cursor = 0;
  const inkByScene = scenes.map((s) => {
    const frames = Math.round((s.durationMs / 1000) * FPS);
    const seg = rows.slice(cursor, cursor + frames);
    cursor += frames;
    const inks = seg.map((r) => r.inkFraction);
    return {
      sceneId: s.id,
      frames: seg.length,
      firstFrameInk: inks.length ? Math.round(inks[0] * 10000) / 10000 : null,
      maxInk: inks.length ? Math.round(Math.max(...inks) * 10000) / 10000 : null,
      finalInk: inks.length ? Math.round(inks[inks.length - 1] * 10000) / 10000 : null,
    };
  });

  // 5. The contact sheets — 12 overview stamps + the per-scene before/after.
  const sceneStarts: number[] = [];
  let acc = 0;
  for (const s of scenes) {
    sceneStarts.push(acc);
    acc += s.durationMs;
  }
  const totalSec = acc / 1000;
  const stamp = async (t: number, out: string): Promise<void> => {
    await execFileP("ffmpeg", ["-y", "-ss", Math.max(0.05, t).toFixed(2), "-i", result.file, "-frames:v", "1", "-vf", "scale=480:-1", out]);
  };
  const framesDir = path.join(OUT_DIR, ".frames");
  fs.rmSync(framesDir, { recursive: true, force: true });
  fs.mkdirSync(framesDir, { recursive: true });
  for (let i = 0; i < 12; i++) await stamp((totalSec / 12) * (i + 0.5), path.join(framesDir, `ov${String(i).padStart(2, "0")}.png`));
  await execFileP("ffmpeg", ["-y", "-pattern_type", "glob", "-i", path.join(framesDir, "ov*.png"), "-filter_complex", "tile=4x3", "-frames:v", "1", path.join(OUT_DIR, "contact-sheet.png")]);
  for (let i = 0; i < scenes.length; i++) {
    await stamp(sceneStarts[i] / 1000 + 0.3, path.join(framesDir, `bf${i}.png`));
    await stamp(Math.max(0.1, sceneStarts[i] / 1000 + scenes[i].durationMs / 1000 - 0.2), path.join(framesDir, `af${i}.png`));
  }
  await execFileP("ffmpeg", ["-y", "-pattern_type", "glob", "-i", path.join(framesDir, "bf*.png"), "-filter_complex", "tile=5x1", "-frames:v", "1", path.join(OUT_DIR, "sheet-before.png")]);
  await execFileP("ffmpeg", ["-y", "-pattern_type", "glob", "-i", path.join(framesDir, "af*.png"), "-filter_complex", "tile=5x1", "-frames:v", "1", path.join(OUT_DIR, "sheet-after.png")]);
  fs.rmSync(framesDir, { recursive: true, force: true });

  // 6. The receipt + the SHA256 manifest.
  const receipt = {
    demo: "WB-SPRINT-01B-R5 WP3 — the handwriting demonstration (five scenes, the production render lane)",
    sourceRevision: "integration/wb-complete-engine @ a8371e0221fe144477a0b005be2a764d4e291f54",
    rendererIdentity: (result as { rendererIdentity?: string }).rendererIdentity ?? null,
    productionHash: (result as { productionHash?: string }).productionHash ?? null,
    tier: CAPACITY_PROFILE,
    handScale: HAND_SCALE,
    output: { width: 1920, height: 1080, fps: FPS, deliveredSec, frames: totalFrames, renderWallSec: renderSec },
    glyphProbe,
    scenes: sceneReceipts,
    inkByScene,
    genuineness: (result as { genuineness?: unknown }).genuineness ?? null,
    capacityFeasibilityByScene: (result as { capacityFeasibilityByScene?: unknown }).capacityFeasibilityByScene ?? null,
    vo: "none — the demo rides explicit scene clocks (no narration audio claimed)",
  };
  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 1));
  const sha = (f: string): string => `${createHash("sha256").update(fs.readFileSync(f)).digest("hex")}  ${path.basename(f)}`;
  fs.writeFileSync(
    path.join(OUT_DIR, "SHA256SUMS.txt"),
    ["final.mp4", "contact-sheet.png", "sheet-before.png", "sheet-after.png", "receipt.json"]
      .map((f) => sha(path.join(OUT_DIR, f)))
      .join("\n") + "\n"
  );
  console.log(`artifacts: ${OUT_DIR}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
