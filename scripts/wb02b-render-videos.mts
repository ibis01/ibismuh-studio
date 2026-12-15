#!/usr/bin/env node
/**
 * WB-02B — the four §16 rendered comparison videos.
 *
 *   node --import tsx scripts/wb02b-render-videos.mts [outDir]
 *
 * Renders variants A–D of the two benchmark illustrations (architecture
 * house, engineering circuit) through the EXISTING native Whiteboard
 * renderer (`src/lib/ibismuh/whiteboard/render.ts` — real Playwright
 * Chromium rasterization + FFmpeg encode, the production lane).
 *
 * FROZEN CONDITIONS (spec §16): 1920×1080 @ 24 fps (web-1080p), the SAME
 * hand (marker), placements, narration text and scene order for every
 * variant — and, unlike the WB-02A comparison (whose durations were
 * derived per variant), an EXPLICIT EQUAL durationMs (12 s per scene, 24 s
 * total) frozen across all four renders, so the comparison is duration-
 * controlled as §16 requires.
 *
 * GEOMETRY GATE (before any pixel is rendered): every variant's extracted
 * paths are parsed back against the benchmark-written
 * `overlays/<fixture>-variant-<V>-extracted-paths.svg` (M/L/Q, the
 * benchmark's documented scale law) and any mismatch is a hard failure —
 * the videos draw exactly the geometry the committed evidence pins.
 *
 * Agent A's files (production configuration, renderer) are NOT modified.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { followCenterlines, simplifyPolyline, skeletonize } from "../src/lib/ibismuh/whiteboard/trace";
import { extractJunctionAware } from "../src/lib/ibismuh/whiteboard/skeleton-graph";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import type { WhiteboardRenderResult } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { buildWb02bCorpus, type Wb02aFixture } from "./wb02b-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const OUT_DIR = process.argv[2] ?? path.join(root, "validation", "wb02b-videos");
const EVIDENCE_DIR = path.join(root, "docs", "demos", "wb02b-graph-extraction");

/** THE FROZEN EQUAL DURATION (spec §16: "the primary comparison must use
 *  equal durations"). Explicit per scene — overrides the derived clock. */
const FROZEN_SCENE_DURATION_MS = 12000;

const sha256File = (f: string): string => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

function die(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

// --- the geometry derivation (EXACTLY the benchmark's laws) -------------------

const armsOf = (f: Wb02aFixture) =>
  f.requiredArms.map((a) => ({ id: a.id, samples: a.samples, anchor: a.anchor, advisory: a.advisory }));

interface DerivedPaths {
  paths: Array<{ points: Array<{ x: number; y: number }>; quad?: ({ x: number; y: number } | undefined)[] }>;
  pipeline: string;
}

function deriveVariant(f: Wb02aFixture, variant: "A" | "B" | "C" | "D"): DerivedPaths {
  if (variant === "A" || variant === "B") {
    const skel =
      variant === "A"
        ? skeletonize(f.mask, f.w, f.h).skel
        : canonicalThinning(f.mask, f.w, f.h, { algorithm: "zhang-suen", maxCycles: 4096, borderPolicy: "zero-pad" }).skeleton;
    const { strokes } = followCenterlines(skel, f.w, f.h);
    return {
      paths: strokes.map((st) => ({ points: simplifyPolyline(st.points, 1.2) })).filter((p) => p.points.length >= 2),
      pipeline: variant === "A" ? "existing production extraction (legacy skeletonize + followCenterlines + DP)" : "canonical thinning + existing extraction",
    };
  }
  // identical options/thresholds to the benchmark (same arms, same laws)
  const r = extractJunctionAware(f.mask, f.w, f.h, {
    thinning: "zhang-suen",
    refinement: variant === "D" ? "protected-anchor" : "none",
    arms: armsOf(f),
  });
  return {
    paths: r.guides.map((g) => ({ points: g.points, quad: g.quad })),
    pipeline: variant === "C" ? "canonical thinning + junction-aware graph extraction" : "junction-aware extraction + protected-anchor refinement",
  };
}

// --- the geometry gate vs the benchmark-written overlays ----------------------

/** Parse the overlay's path data back into raster-space points (inverting
 *  the benchmark's documented scale law: x*SCALE + SCALE/2). */
function parseOverlayPaths(fixtureId: string, variant: string, fixtureW: number, fixtureH: number): Array<{ points: Array<{ x: number; y: number }>; quad?: ({ x: number; y: number } | undefined)[] }> {
  const file = path.join(EVIDENCE_DIR, "overlays", `${fixtureId}-variant-${variant}-extracted-paths.svg`);
  if (!fs.existsSync(file)) die(`overlay missing (run scripts/wb02b-benchmark.mts first): ${file}`);
  const svg = fs.readFileSync(file, "utf8");
  const scale = Math.max(4, Math.floor(640 / Math.max(fixtureW, fixtureH)));
  const out: Array<{ points: Array<{ x: number; y: number }>; quad?: ({ x: number; y: number } | undefined)[] }> = [];
  for (const m of svg.matchAll(/<path d="([^"]+)"/g)) {
    const d = m[1];
    const tokens = [...d.matchAll(/(M|L|Q)\s*(-?[\d.]+)\s+(-?[\d.]+)(?:\s+(-?[\d.]+)\s+(-?[\d.]+))?/g)];
    const points: Array<{ x: number; y: number }> = [];
    const quad: ({ x: number; y: number } | undefined)[] = [];
    let first = true;
    for (const t of tokens) {
      const inv = (v: string): number => Math.round(((Number(v) - scale / 2) / scale) * 100) / 100;
      if (first) {
        // M — the start point; no incoming segment
        points.push({ x: inv(t[2]), y: inv(t[3]) });
        first = false;
        continue;
      }
      if (t[1] === "Q") {
        // Q controlX controlY endX endY — the CONTROL feeds quad[i] (which
        // curves points[i]→points[i+1]); the END is the next polyline point.
        quad.push({ x: inv(t[2]), y: inv(t[3]) });
        points.push({ x: inv(t[4]), y: inv(t[5]) });
      } else {
        quad.push(undefined);
        points.push({ x: inv(t[2]), y: inv(t[3]) });
      }
    }
    out.push({ points, quad: quad.some((q) => q) ? quad : undefined });
  }
  return out;
}

function geometryEqual(a: Array<{ x: number; y: number }>, b: Array<{ x: number; y: number }>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].x - b[i].x) > 0.05 || Math.abs(a[i].y - b[i].y) > 0.05) return false;
  }
  return true;
}

// --- the video project ---------------------------------------------------------

const HOUSE_NARRATION = "the hand sketches an architecture house outline with a roof walls a door a window and a chimney";
const CIRCUIT_NARRATION = "the hand draws an engineering circuit diagram with a battery a resistor a switch and grounded dots";

function buildAsset(id: string, paths: DerivedPaths["paths"], w: number, h: number): WhiteboardAsset {
  if (paths.length === 0) die(`asset ${id} has zero paths`);
  const parts: string[] = [];
  paths.forEach((st, i) => {
    if (st.points.length < 2) return;
    const seg: string[] = [];
    st.points.forEach((p, k) => {
      const c = st.quad?.[k - 1];
      const x = p.x.toFixed(2);
      const y = p.y.toFixed(2);
      if (k === 0) seg.push(`M ${x} ${y}`);
      else if (c) seg.push(`Q ${c.x.toFixed(2)} ${c.y.toFixed(2)} ${x} ${y}`);
      else seg.push(`L ${x} ${y}`);
    });
    parts.push(`<path id="${id}-s${String(i).padStart(3, "0")}" d="${seg.join(" ")}" fill="none" stroke="#1d3557" stroke-width="1" stroke-linecap="round"/>`);
  });
  return {
    id,
    svg: sanitizeSvg(parts.join("\n")),
    viewBox: { w, h },
    tags: ["upload", "generated", "diagram"],
  };
}

function projectFor(variant: string, algoLabel: string, houseAsset: WhiteboardAsset, circuitAsset: WhiteboardAsset): WhiteboardProject {
  const width = 1920;
  const height = 1080;
  const houseScale = 13;
  const circuitScale = 13;
  return {
    title: `wb02b comparison — variant ${variant} (${algoLabel})`,
    width,
    height,
    fps: 24,
    hand: { style: "marker", scale: 1 },
    scenes: [
      {
        id: "house",
        narration: HOUSE_NARRATION,
        background: "#ffffff",
        durationMs: FROZEN_SCENE_DURATION_MS,
        placements: [
          {
            assetId: houseAsset.id,
            placement: { x: Math.round((width - 64 * houseScale) / 2), y: Math.round((height - 64 * houseScale) / 2), scale: houseScale, rotateDeg: 0 },
            order: 0,
          },
        ],
        animations: [],
        camera: [],
      },
      {
        id: "circuit",
        narration: CIRCUIT_NARRATION,
        background: "#ffffff",
        durationMs: FROZEN_SCENE_DURATION_MS,
        placements: [
          {
            assetId: circuitAsset.id,
            placement: { x: Math.round((width - 80 * circuitScale) / 2), y: Math.round((height - 56 * circuitScale) / 2), scale: circuitScale, rotateDeg: 0 },
            order: 0,
          },
        ],
        animations: [],
        camera: [],
      },
    ],
  };
}

function ffprobeJson(file: string): { format: { duration: string }; streams: Array<{ codec_type: string; codec_name: string; width: number; height: number; r_frame_rate: string; nb_frames?: string }> } {
  return JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { encoding: "utf8", timeout: 120000 })
  );
}

// --- main -----------------------------------------------------------------------

async function main(): Promise<void> {
  const corpus = buildWb02bCorpus();
  const house = corpus.find((f) => f.id === "architecture-house") as Wb02aFixture;
  const circuit = corpus.find((f) => f.id === "engineering-circuit") as Wb02aFixture;
  const benchmarks: Wb02aFixture[] = [house, circuit];

  const summary: Record<string, unknown> = {
    probe: "wb02b-rendered-comparison-videos",
    renderer: "src/lib/ibismuh/whiteboard/render.ts (native Whiteboard renderer — Playwright Chromium + FFmpeg, web-1080p)",
    frozenConditions: { sceneDurationMs: FROZEN_SCENE_DURATION_MS, width: 1920, height: 1080, fps: 24, hand: "marker", narration: "identical across variants", camera: "none (static board)" },
    geometryGate: "paths parsed back against the benchmark-written overlays/<fixture>-variant-<V>-extracted-paths.svg (M/L/Q exact, scale law inverted)",
    variants: [],
  };

  for (const variant of ["A", "B", "C", "D"] as const) {
    const assets: WhiteboardAsset[] = [];
    const gateResults: Array<{ fixture: string; paths: number; pinnedPaths: number; geometryEqual: boolean }> = [];
    let pipelineLabel = "";
    for (const f of benchmarks) {
      const derived = deriveVariant(f, variant);
      pipelineLabel = derived.pipeline;
      // GEOMETRY GATE — exact parse-back of the benchmark-written overlay
      const pinned = parseOverlayPaths(f.id, variant, f.w, f.h);
      if (pinned.length !== derived.paths.length) {
        die(`${f.id} variant ${variant}: ${derived.paths.length} derived paths ≠ ${pinned.length} pinned overlay paths`);
      }
      for (let i = 0; i < derived.paths.length; i++) {
        if (!geometryEqual(derived.paths[i].points, pinned[i].points)) {
          die(`${f.id} variant ${variant}: path #${i} geometry does NOT match the pinned overlay — refusing to render`);
        }
        if (Boolean(derived.paths[i].quad) !== Boolean(pinned[i].quad)) {
          die(`${f.id} variant ${variant}: path #${i} quad presence differs from the pinned overlay`);
        }
        if (derived.paths[i].quad && pinned[i].quad) {
          for (let k = 0; k < derived.paths[i].quad.length; k++) {
            const qa = derived.paths[i].quad?.[k];
            const qb = pinned[i].quad?.[k];
            if (Boolean(qa) !== Boolean(qb)) die(`${f.id} variant ${variant}: path #${i} quad#${k} presence mismatch`);
            if (qa && qb && (Math.abs(qa.x - qb.x) > 0.05 || Math.abs(qa.y - qb.y) > 0.05)) {
              die(`${f.id} variant ${variant}: path #${i} quad#${k} control point mismatch`);
            }
          }
        }
      }
      gateResults.push({ fixture: f.id, paths: derived.paths.length, pinnedPaths: pinned.length, geometryEqual: true });
      const assetId = `${f.id.split("-")[0]}-${variant.toLowerCase()}`;
      assets.push(buildAsset(assetId, derived.paths, f.w, f.h));
    }

    const project = projectFor(variant, pipelineLabel, assets[0], assets[1]);
    const lib = loadLibrary(assets);
    const validation = validateWhiteboardProject(project, {
      assetIds: new Set([...lib.assets.keys()]),
      pathIdsByAsset: new Map([...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.paths.map((p) => p.id))])),
      textIdsByAsset: new Map([...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.texts.map((t) => t.id))])),
    });
    if (validation.project === null) die(`variant ${variant} project invalid: ${JSON.stringify(validation.errors)}`);

    const outDir = path.join(OUT_DIR, `variant-${variant}`);
    fs.mkdirSync(outDir, { recursive: true });
    console.log(`rendering variant ${variant} (${pipelineLabel}) → ${path.relative(root, outDir)} …`);
    const result: WhiteboardRenderResult = await renderWhiteboard(project, { outDir, uploadedAssets: assets });

    const mp4 = path.join(outDir, "final.mp4");
    if (!fs.existsSync(mp4)) die(`variant ${variant}: renderer did not produce final.mp4`);
    const probe = ffprobeJson(mp4);
    const videoStream = probe.streams.find((s) => s.codec_type === "video");
    const record = {
      variant,
      pipeline: pipelineLabel,
      mp4: path.relative(root, mp4),
      mp4Bytes: fs.statSync(mp4).size,
      mp4Sha256: sha256File(mp4),
      durationSec: Number(probe.format.duration).toFixed(2),
      width: videoStream?.width,
      height: videoStream?.height,
      fps: videoStream?.r_frame_rate,
      codec: videoStream?.codec_name,
      frames: videoStream?.nb_frames ? Number(videoStream.nb_frames) : undefined,
      rendererFile: result.file,
      geometryGate: gateResults,
    };
    summary.variants.push(record);
    console.log(`  variant ${variant}: ${record.durationSec}s ${record.width}×${record.height}@${record.fps} ${record.codec}, ${record.frames} frames, ${(Number(record.mp4Bytes) / 1024).toFixed(0)} KB, sha256 ${String(record.mp4Sha256).slice(0, 16)}…`);
  }

  const summaryPath = path.join(OUT_DIR, "render-summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
  console.log(`summary: ${path.relative(root, summaryPath)}`);
}

main().catch((e) => die(e instanceof Error ? (e.stack ?? e.message) : String(e)));
