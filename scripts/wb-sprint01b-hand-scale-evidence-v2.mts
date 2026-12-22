#!/usr/bin/env node
// WB-SPRINT-01B-R2 WP8 — the hand-scale occlusion evidence harness, V2.
//
// The R2 reconstruction of the lost R1 v2 harness, built on the branch's v1
// scaffolding (composeScene/setupScenePage/framePayload + the luma<200 ink
// definition — identical arithmetic). The v2 methodology (per
// docs/wb-sprint-01b/HAND-SCALE-EVIDENCE-V2.md):
//
//   FOUR separate metrics per probe (never one blended number):
//     M1  occluded COMPLETED ink / currently completed visible ink
//         (THE required completed-area occlusion metric; target ≤ 10%)
//     M2  occluded COMPLETED ink / full finished artwork ink
//         (the v1 denominator — continuity; NOT the gate metric)
//     M3  occluded ACTIVE-stroke ink / visible active-stroke ink
//     M4  hand footprint / frame area (gate ≤ 22%)
//
//   Per probe: renders A (hand+active), B (no hand+active),
//   C (completed-so-far reference: hand hidden + active stroke suppressed);
//   D (full finished artwork, hand hidden, t=end) once per fixture×scale.
//   Rendered at 1920×1080, MEASURED at the 960×540 raster (per-frame ratios).
//
//   6 fixtures × 7 scales × 8 probes (4 draw midpoints + 2 travel midpoints
//   + 1 presentation hold + camera-transition when applicable).
//
// RESUMABLE: one raw row file per fixture×scale unit (raw pixel COUNTS, not
// ratios) — re-runs skip completed units; `--merge` rebuilds the aggregate
// tables deterministically from the raw rows alone.
//
// Usage:
//   node --import tsx scripts/wb-sprint01b-hand-scale-evidence-v2.mts [--out DIR]
//        [--fixtures architecture-house,human-figure,...] [--scales 0.65,1.0,...] [--merge]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

import sharp from "sharp";
import { launchRenderBrowser } from "../src/lib/ibismuh/render-kernel/chromium";
import { composeScene, framePayload, APPLY_FRAME_FN } from "../src/lib/ibismuh/whiteboard/wb-page";
import { setupScenePage, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor, handTrembleScaleFor } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, frameAt } from "../src/lib/ibismuh/whiteboard/timing";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import { buildWb03bsFixtures } from "./wb03bs-fixtures.mts";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/wb-sprint-01b/hand-scale-evidence-v2";
})();
const RAW_DIR = path.join(OUT_DIR, "raw");
const MERGE_ONLY = process.argv.includes("--merge");
const FIXTURES_ARG = (() => {
  const i = process.argv.indexOf("--fixtures");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1].split(",") : null;
})();
const SCALES = (() => {
  const i = process.argv.indexOf("--scales");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1].split(",").map(Number) : [0.65, 1.0, 1.2, 1.4, 1.5, 1.6, 1.8];
})();

const RASTER_W = 960, RASTER_H = 540;
const FRAME_AREA = RASTER_W * RASTER_H;
const PROFILE = "whiteboard-wb03b-performance-v1";
const M1_TARGET = 0.10;
const M4_GATE = 0.22;

// ---- the dense-geometry fixture (NEW original — overlapping construction
// circles + hexagon + spokes + diagonals; the dense-intersection shape) ----
const INK = "#1d3557";
const f2 = (n: number): number => Math.round(n * 100) / 100;
const P = (id: string, d: string, opts: { width?: number } = {}): string =>
  `<path id="${id}" d="${d}" fill="none" stroke="${INK}" stroke-width="${opts.width ?? 3}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dgCircle = (cx: number, cy: number, r: number): string =>
  `M ${f2(cx + r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx - r)} ${f2(cy)} A ${f2(r)} ${f2(r)} 0 1 0 ${f2(cx + r)} ${f2(cy)}`;
function denseGeometryAsset(): WhiteboardAsset {
  const paths: string[] = [];
  paths.push(P("dg-c1", dgCircle(150, 150, 100)));
  paths.push(P("dg-c2", dgCircle(150, 110, 60)));
  paths.push(P("dg-c3", dgCircle(150, 190, 55)));
  const hex: Array<[number, number]> = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    hex.push([150 + Math.cos(a) * 80, 150 + Math.sin(a) * 80]);
  }
  paths.push(P("dg-hex", `M ${hex.map(([x, y]) => `${f2(x)} ${f2(y)}`).join(" L ")} Z`));
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    paths.push(P(`dg-spoke-${i}`, `M 150 150 L ${f2(150 + Math.cos(a) * 100)} ${f2(150 + Math.sin(a) * 100)}`, { width: 2 }));
  }
  for (let i = 0; i < 3; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    paths.push(P(`dg-diag-${i}`, `M ${f2(150 - Math.cos(a) * 100)} ${f2(150 - Math.sin(a) * 100)} L ${f2(150 + Math.cos(a) * 100)} ${f2(150 + Math.sin(a) * 100)}`, { width: 2 }));
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">${paths.join("")}</svg>`;
  const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const asset: WhiteboardAsset = { id: "wbs1br-dense-geometry", svg: inner, viewBox: { w: 300, h: 300 }, tags: ["upload", "geometry", "dense", "construction"] };
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  if (!report.ok) {
    const detail = report.findings.map((f) => `${f.check}: ${f.reason ?? ""} (${f.pathId ?? ""})`).join(" · ");
    throw new Error(`dense-geometry fixture failed the W3 upload validator: ${detail}`);
  }
  return asset;
}

interface FixtureSpec {
  id: string;
  asset: WhiteboardAsset;
  placementScale: number;
  note: string;
}

function buildFixtures(): Record<string, FixtureSpec> {
  const house = buildHouseFixtures();
  const fx = buildWb03bsFixtures();
  const norm = (vbW: number, target = 760): number => Math.round((target / vbW) * 100) / 100;
  const out: Record<string, FixtureSpec> = {
    "architecture-house": { id: "architecture-house", asset: house.assetRegisteredObject, placementScale: 1.02, note: "the registered-ink house (wb03a)" },
    "human-figure": { id: "human-figure", asset: fx.person.asset, placementScale: norm(fx.person.asset.viewBox?.w ?? 300), note: "the wb03bs person (long contours + fine detail)" },
    "electronic-circuit": { id: "electronic-circuit", asset: fx.circuit.asset, placementScale: norm(fx.circuit.asset.viewBox?.w ?? 300), note: "the wb03bs circuit (wires + zigzag + dots)" },
    "solar-system": { id: "solar-system", asset: fx.solar.asset, placementScale: norm(fx.solar.asset.viewBox?.w ?? 300), note: "the wb03bs solar (radial rays + panel grid)" },
    "text-heavy-process": { id: "text-heavy-process", asset: fx.process.asset, placementScale: norm(fx.process.asset.viewBox?.w ?? 300), note: "the wb03bs process (boxes + TEXT labels ride the text law)" },
    "dense-geometry": { id: "dense-geometry", asset: denseGeometryAsset(), placementScale: norm(300), note: "NEW original: overlapping construction circles + hexagon + spokes + diagonals" },
  };
  return out;
}

// ---- shared render plumbing (the v1 mechanics, unchanged) ----

function pngToRgb(png: Buffer, w: number, h: number): Buffer {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1bv2-png-"));
  const pngPath = path.join(tmp, "f.png");
  const rawPath = path.join(tmp, "f.raw");
  fs.writeFileSync(pngPath, png);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pngPath, "-vf", `scale=${w}:${h}`, "-f", "rawvideo", "-pix_fmt", "rgb24", rawPath]);
  const rgb = fs.readFileSync(rawPath);
  fs.rmSync(tmp, { recursive: true, force: true });
  return rgb;
}

interface ProbeLike {
  browser: Awaited<ReturnType<typeof launchRenderBrowser>>["browser"];
}

async function renderPayloadShot(
  probe: ProbeLike,
  project: { width: number; height: number },
  composed: ReturnType<typeof composeScene>,
  derived: { geometry: Map<string, AssetGeometry>; lib: ReturnType<typeof loadLibrary> },
  handScale: number,
  payloadText: string,
): Promise<Buffer> {
  const context = await probe.browser.newContext({ viewport: { width: project.width, height: project.height }, deviceScaleFactor: 1 });
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  await page.setContent(composed.html, { waitUntil: "load" });
  const toolHand = derived.lib.assets.get(handAssetIdFor("photo", "right"));
  const pointHand = derived.lib.assets.get(poseHandAssetIdFor("point", "photo"));
  const restHand = derived.lib.assets.get(poseHandAssetIdFor("rest", "photo"));
  const eraserHand = derived.lib.assets.get(poseHandAssetIdFor("erase", "photo"));
  if (!toolHand || !pointHand || !restHand || !eraserHand) throw new Error("the hand family is missing");
  await setupScenePage(page, {
    composed,
    fadeKeys: new Set<string>(),
    geometry: derived.geometry as unknown as Map<string, AssetGeometry>,
    toolHand,
    pointHand,
    restHand,
    eraserHand,
    handScale,
    handTrembleScale: handTrembleScaleFor("photo"),
  });
  await page.evaluate(`(${APPLY_FRAME_FN})(${JSON.stringify(payloadText)})`);
  const png = await page.screenshot({ type: "png" });
  await context.close();
  return png;
}

// ---- the measurement (raw pixel COUNTS at the 960×540 raster) ----

interface RawCounts {
  kind: string;
  tMs: number;
  cInkPx: number;            // completed-so-far ink (C)
  fullInkPx: number;         // full finished artwork ink (D, per unit)
  occludedCompletedPx: number; // C ink missing in A
  visibleCompletedPx: number;  // C ink present in A
  activeVisiblePx: number;     // (B∧¬C) present in A
  activeOccludedPx: number;    // (B∧¬C) missing in A
  handPx: number;              // |A−B| channel-sum diff > 24
}

function measureProbe(a: Buffer, b: Buffer, c: Buffer, kind: string, tMs: number): RawCounts {
  let cInk = 0, occ = 0, vis = 0, av = 0, ao = 0, hand = 0;
  const n = RASTER_W * RASTER_H;
  for (let i = 0; i < n; i++) {
    const i3 = i * 3;
    const ar = a[i3], ag = a[i3 + 1], ab = a[i3 + 2];
    const br = b[i3], bg = b[i3 + 1], bb = b[i3 + 2];
    const cr = c[i3], cg = c[i3 + 1], cb = c[i3 + 2];
    const aL = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab;
    const bL = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
    const cL = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
    const aInk = aL < 200, bInk = bL < 200, cInkPx = cL < 200;
    const aSum = ar + ag + ab, bSum = br + bg + bb;
    if (cInkPx) {
      cInk++;
      if (aInk) vis++; else occ++;
    }
    if (bInk && !cInkPx) {
      if (aInk) av++; else ao++;
    }
    if (Math.abs(aSum - bSum) > 24) hand++;
  }
  return { kind, tMs, cInkPx: cInk, fullInkPx: 0, occludedCompletedPx: occ, visibleCompletedPx: vis, activeVisiblePx: av, activeOccludedPx: ao, handPx: hand };
}

function countInk(rgb: Buffer): number {
  let ink = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const l = 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
    if (l < 200) ink++;
  }
  return ink;
}

// ---- one fixture×scale unit ----

async function runUnit(probe: ProbeLike, spec: FixtureSpec, scale: number, unitPath: string): Promise<void> {
  const project = {
    title: `wbs1b-v2 ${spec.id}`, width: 1920, height: 1080, fps: 24,
    hand: { style: "photo" as const, scale, side: "right" as const },
    qualityProfile: PROFILE,
    scenes: [{
      id: "obj", narration: "x", durationMs: 30000, background: "#ffffff",
      placements: [{ assetId: spec.asset.id, placementId: "obj", placement: { x: 560, y: 120, scale: spec.placementScale, rotateDeg: 0 }, order: 0 }],
      animations: [], camera: [],
    }],
  };
  const lib = loadLibrary([spec.asset]);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = project.scenes[0];
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const events = beatSceneEvents(scene, scene.durationMs ?? 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  const composed = composeScene(scene, project, lib.assets, null);
  const evts = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  evts.sort((a2, b2) => a2.startMs - b2.startMs);
  if (evts.length < 4) throw new Error(`fixture ${spec.id}: only ${evts.length} draw events — probe schedule needs ≥ 4`);

  // The 8 probes: 4 draw midpoints (evenly spread) + 2 travel midpoints (the
  // two largest pen-up gaps) + 1 presentation hold + camera-transition when
  // the scene carries camera events (none authored here → not applicable,
  // recorded as such).
  const probes: Array<{ kind: string; tMs: number }> = [];
  for (let i = 0; i < 4; i++) {
    const e = evts[Math.floor(((i + 0.5) / 4) * evts.length)];
    probes.push({ kind: "draw", tMs: e.startMs + e.durationMs * 0.5 });
  }
  const gaps = evts.slice(1).map((e, i) => ({ start: evts[i].startMs + evts[i].durationMs, end: e.startMs, len: e.startMs - (evts[i].startMs + evts[i].durationMs) }))
    .sort((x, y) => y.len - x.len).slice(0, 2);
  for (const g of gaps) {
    probes.push({ kind: g.len > 0 ? "travel" : "travel-zero-gap", tMs: Math.round((g.start + g.end) / 2) });
  }
  const lastEnd = evts[evts.length - 1].startMs + evts[evts.length - 1].durationMs;
  probes.push({ kind: "hold", tMs: Math.round(lastEnd + (30000 - lastEnd) / 2) });

  // D — the full finished artwork (hand hidden, t=end), once per unit.
  const fullFrame = frameAt(project, scene, events, geometry, 29900, null, undefined, undefined);
  const fullPayload = JSON.parse(framePayload(fullFrame, project.width, project.height)) as { hand: { visible: boolean }; draws: [string, number][] };
  fullPayload.hand.visible = false;
  const fullRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(fullPayload)), RASTER_W, RASTER_H);
  const fullInkPx = countInk(fullRgb);

  // Contact-sheet source frames (A renders at probes 0, 3, 6 + the D frame).
  const sheetRaws: Array<{ label: string; rgb: Buffer }> = [];

  const rows: Array<RawCounts & { fullInkPx: number }> = [];
  for (const p of probes) {
    const tMs = Math.round(p.tMs);
    const frame = frameAt(project, scene, events, geometry, tMs, null, undefined, undefined);
    const withText = framePayload(frame, project.width, project.height);
    const aRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, withText), RASTER_W, RASTER_H);
    const withoutPayload = JSON.parse(withText) as { hand: { visible: boolean } };
    withoutPayload.hand.visible = false;
    const bRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(withoutPayload)), RASTER_W, RASTER_H);
    const active = evts.find((x) => tMs >= x.startMs && tMs < x.startMs + x.durationMs) ?? null;
    const completedPayload = JSON.parse(withText) as { hand: { visible: boolean }; draws: [string, number][] };
    completedPayload.hand.visible = false;
    if (active) {
      const row = completedPayload.draws.find(([key]) => key === `obj::${active.pathId}`);
      if (row) row[1] = 0;
    }
    const cRgb = pngToRgb(await renderPayloadShot(probe, project, composed, { geometry, lib }, scale, JSON.stringify(completedPayload)), RASTER_W, RASTER_H);
    const counts = measureProbe(aRgb, bRgb, cRgb, p.kind, tMs);
    counts.fullInkPx = fullInkPx;
    rows.push(counts);
    if (sheetRaws.length < 3 && p.kind === "draw") sheetRaws.push({ label: `${p.kind}@${tMs}`, rgb: aRgb });
  }
  sheetRaws.push({ label: "finished", rgb: fullRgb });

  // The per-unit contact sheet (4 tiles, half raster).
  const sheet = sharp({ create: { width: (RASTER_W / 2) * 2 + 6, height: (RASTER_H / 2) * 2 + 6, channels: 3, background: { r: 255, g: 255, b: 255 } } });
  const composites: sharp.OverlayOptions[] = [];
  for (let i = 0; i < Math.min(4, sheetRaws.length); i++) {
    const buf = await sharp(sheetRaws[i].rgb, { raw: { width: RASTER_W, height: RASTER_H, channels: 3 } })
      .resize(Math.floor(RASTER_W / 2), Math.floor(RASTER_H / 2)).png().toBuffer();
    composites.push({ input: buf, left: (i % 2) * (RASTER_W / 2 + 4), top: Math.floor(i / 2) * (RASTER_H / 2 + 4) });
  }
  const sheetPath = path.join(OUT_DIR, `contact-${spec.id}-${String(scale).replace(".", "p")}.png`);
  await sheet.composite(composites).png().toFile(sheetPath);

  const unit = {
    fixture: spec.id,
    scale,
    note: spec.note,
    profile: PROFILE,
    raster: { w: RASTER_W, h: RASTER_H, frameArea: FRAME_AREA },
    probeSchedule: "4 draw midpoints + 2 travel midpoints + 1 presentation hold + camera-transition when applicable (none authored — recorded not-applicable)",
    fullInkPx,
    contactSheet: path.basename(sheetPath),
    rows,
  };
  fs.writeFileSync(unitPath, JSON.stringify(unit, null, 2) + "\n");
  const m1s = rows.filter((r) => r.cInkPx > 0).map((r) => r.occludedCompletedPx / (r.occludedCompletedPx + r.visibleCompletedPx));
  const m4max = Math.max(...rows.map((r) => r.handPx / FRAME_AREA));
  console.log(`unit ${spec.id}@${scale}: probes=${rows.length} fullInkPx=${fullInkPx} M1-P95=${p95(m1s).toFixed(4)} M4max=${m4max.toFixed(4)} -> ${path.basename(unitPath)}`);
}

function p95(sortedInput: number[]): number {
  const s = [...sortedInput].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * 0.95))] : 0;
}

// ---- the deterministic merge (raw rows -> aggregate tables) ----

function merge(): void {
  const units: Array<{ fixture: string; scale: number; fullInkPx: number; rows: Array<RawCounts & { fullInkPx: number }>; contactSheet: string; note: string; raster: { frameArea: number } }> = [];
  for (const f of fs.readdirSync(RAW_DIR).sort()) {
    if (!f.endsWith(".json")) continue;
    units.push(JSON.parse(fs.readFileSync(path.join(RAW_DIR, f), "utf8")));
  }
  const byFixture: Record<string, Record<string, unknown>> = {};
  const summaryRows: Array<Record<string, unknown>> = [];
  const fixtures = [...new Set(units.map((u) => u.fixture))].sort();
  for (const fixture of fixtures) {
    const scales: Record<string, unknown> = {};
    for (const scale of SCALES) {
      const u = units.find((x) => x.fixture === fixture && Math.abs(x.scale - scale) < 1e-9);
      if (!u) continue;
      const area = u.raster.frameArea;
      const m1 = u.rows.filter((r) => r.occludedCompletedPx + r.visibleCompletedPx > 0)
        .map((r) => ({ v: r.occludedCompletedPx / (r.occludedCompletedPx + r.visibleCompletedPx), t: r.tMs }));
      const m1All = u.rows.map((r) => r.occludedCompletedPx + r.visibleCompletedPx);
      const m2 = u.rows.filter((r) => r.fullInkPx > 0).map((r) => r.occludedCompletedPx / r.fullInkPx);
      const m3 = u.rows.filter((r) => r.activeVisiblePx + r.activeOccludedPx > 0)
        .map((r) => r.activeOccludedPx / (r.activeVisiblePx + r.activeOccludedPx));
      const m4 = u.rows.map((r) => r.handPx / area);
      const zeroDen = { m1: m1All.filter((n) => n === 0).length, m3: u.rows.length - m3.length };
      const row = {
        scale,
        samples: { probes: u.rows.length, m1Applicable: m1.length, m2Applicable: m2.length, m3Applicable: m3.length, m4Applicable: m4.length, zeroDenominatorSkips: zeroDen },
        M1: { p95: p95(m1.map((x) => x.v)), max: Math.max(...m1.map((x) => x.v)), passesTargetP95: p95(m1.map((x) => x.v)) <= M1_TARGET },
        M2: { p95: p95(m2), max: Math.max(...m2) },
        M3: { p95: p95(m3), max: m3.length ? Math.max(...m3) : null },
        M4: { max: Math.max(...m4), passesGate: Math.max(...m4) <= M4_GATE },
        contactSheet: u.contactSheet,
      };
      scales[String(scale)] = row;
    }
    byFixture[fixture] = scales;
  }
  // THE MACHINE-GENERATED SUMMARY (the corrected prose — computed, not copied):
  // per scale, how many fixtures' M1 P95 meets the ≤10% target.
  for (const scale of SCALES) {
    const passing: string[] = [];
    const failing: string[] = [];
    for (const fixture of fixtures) {
      const row = (byFixture[fixture]?.[String(scale)] ?? null) as { M1?: { passesTargetP95: boolean; p95: number } } | null;
      if (!row?.M1) continue;
      (row.M1.passesTargetP95 ? passing : failing).push(fixture);
    }
    summaryRows.push({ scale, fixturesPassingM1TargetP95: passing.length, of: passing.length + failing.length, passing, failing });
  }
  const aggregate = {
    method: "V2 four-metric occlusion methodology; A/B/C renders per probe + D per fixture×scale; measured at the 960×540 raster; ratios derived from RAW PIXEL COUNTS in raw/*.json",
    m1TargetP95: M1_TARGET,
    m4Gate: M4_GATE,
    fixtures,
    scales: SCALES,
    unitsMerged: units.length,
    byFixture,
    summaryTableM1: summaryRows,
    honesty: "M1/M3 ratios are computed ONLY over applicable probes (zero-denominator rows are skipped and COUNTED, never treated as passing); a refused schedule is never counted as an executed one; the 1.5 default stays provisional regardless of these numbers",
  };
  fs.writeFileSync(path.join(OUT_DIR, "aggregate-tables.json"), JSON.stringify(aggregate, null, 2) + "\n");
  // The markdown summary — the machine table, rendered.
  const md: string[] = [];
  md.push("# Hand-scale V2 — machine-generated summary (recomputed from raw pixel counts)");
  md.push("");
  md.push(`M1 target (P95 ≤ ${(M1_TARGET * 100).toFixed(0)}%) · M4 gate (≤ ${(M4_GATE * 100).toFixed(0)}%) · ${units.length} units merged · zero-denominator rows skipped AND counted.`);
  md.push("");
  md.push("## M1 P95 per fixture×scale");
  md.push("");
  md.push("| fixture | " + SCALES.join(" | ") + " |");
  md.push("|---|" + SCALES.map(() => "---").join("|") + "|");
  for (const fixture of fixtures) {
    const cells = SCALES.map((s) => {
      const row = byFixture[fixture]?.[String(s)] as { M1?: { p95: number } } | undefined;
      return row?.M1 ? `${(row.M1.p95 * 100).toFixed(1)}%` : "—";
    });
    md.push(`| ${fixture} | ${cells.join(" | ")} |`);
  }
  md.push("");
  md.push("## Fixtures passing the M1 target per scale (the corrected summary table)");
  md.push("");
  md.push("| scale | passing | of | fixtures passing |");
  md.push("|---|---|---|---|");
  for (const r of summaryRows) md.push(`| ${r.scale} | ${r.fixturesPassingM1TargetP95} | ${r.of} | ${(r.passing as string[]).join(", ") || "none"} |`);
  md.push("");
  md.push("## M4 (footprint) max per fixture×scale (gate 22%)");
  md.push("");
  md.push("| fixture | " + SCALES.join(" | ") + " |");
  md.push("|---|" + SCALES.map(() => "---").join("|") + "|");
  for (const fixture of fixtures) {
    const cells = SCALES.map((s) => {
      const row = byFixture[fixture]?.[String(s)] as { M4?: { max: number } } | undefined;
      return row?.M4 ? `${(row.M4.max * 100).toFixed(1)}%` : "—";
    });
    md.push(`| ${fixture} | ${cells.join(" | ")} |`);
  }
  fs.writeFileSync(path.join(OUT_DIR, "SUMMARY.md"), md.join("\n") + "\n");
  console.log(`merge complete: ${units.length} units, ${fixtures.length} fixtures -> aggregate-tables.json + SUMMARY.md`);
}

// ---- main ----

async function main(): Promise<void> {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const fixtures = buildFixtures();
  const wanted = FIXTURES_ARG ?? Object.keys(fixtures);
  if (MERGE_ONLY) {
    merge();
    return;
  }
  const { browser } = await launchRenderBrowser("wbs1b-hand-scale-v2");
  const probe: ProbeLike = { browser };
  try {
    for (const fixture of wanted) {
      const spec = fixtures[fixture];
      if (!spec) throw new Error(`unknown fixture "${fixture}" (known: ${Object.keys(fixtures).join(", ")})`);
      for (const scale of SCALES) {
        const unitPath = path.join(RAW_DIR, `unit-${fixture}-${String(scale).replace(".", "p")}.json`);
        if (fs.existsSync(unitPath)) {
          console.log(`skip ${fixture}@${scale} (raw unit exists)`);
          continue;
        }
        await runUnit(probe, spec, scale, unitPath);
      }
    }
  } finally {
    await browser.close();
  }
  merge();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
