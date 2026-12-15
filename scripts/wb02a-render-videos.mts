#!/usr/bin/env node
/**
 * WB-02A-CLOSE — the four §19.2 rendered comparison videos.
 *
 *   node --import tsx scripts/wb02a-render-videos.mts [outDir]
 *
 * Renders variants A–D (A legacy, B canonical Zhang–Suen, C canonical Guo–Hall,
 * D the §11 validated candidate selection) of the two WB-02A benchmark
 * illustrations (architecture-house, engineering-circuit) through the EXISTING
 * native Whiteboard renderer (`src/lib/ibismuh/whiteboard/render.ts` — real
 * Playwright Chromium rasterization + FFmpeg encode, the production lane).
 *
 * Design laws:
 *  - IDENTICAL rendering conditions across variants: same board (1920×1080 @
 *    24fps, the web-1080p delivery profile), same hand, same placements, same
 *    narration text, same scene order. The ONLY difference between the four
 *    renders is the traced stroke geometry fed in (produced by each variant's
 *    thinning algorithm through the SAME pipeline the §19.3 overlays used:
 *    skeleton → existing followCenterlines → DP simplify ε=1.2).
 *  - GEOMETRY GATE: every variant's strokes are parsed back against the
 *    PINNED `variant-overlays/<fixture>-variant-<V>-drawable-paths.svg`
 *    (ledger digest verified at execution time). A mismatch is a hard failure
 *    — the videos must draw exactly the geometry the committed evidence pins.
 *  - NO FABRICATION: durations, sizes and hashes below are MEASURED from the
 *    real outputs; a failed render is a named failure, never a mock.
 *
 * Agent A's files (production configuration, renderer) are NOT modified: this
 * is an additive script consuming the public modules.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { canonicalThinning } from "../src/lib/ibismuh/whiteboard/canonical-thinning";
import { followCenterlines, simplifyPolyline } from "../src/lib/ibismuh/whiteboard/trace";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import type { WhiteboardRenderResult } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { buildFixtureCorpus, type Wb02aFixture } from "./wb02a-fixtures.mts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const OUT_DIR = process.argv[2] ?? path.join(root, "validation", "wb02a-videos");
const EVIDENCE_DIR = path.join(root, "docs", "demos", "wb02a-canonical-thinning");

const sha256File = (f: string): string =>
  crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");

function die(msg: string): never {
  console.error(`FAIL: ${msg}`);
  process.exit(1);
}

// --- the legacy engine, verbatim from wb02a-benchmark.mts (the battery-pinned
// --- faithful port of production trace.ts Stage 3 skeletonize) ---------------

type Algo = "legacy" | "zhang-suen" | "guo-hall";

function runLegacy(mask: Uint8Array, w: number, h: number): { skel: Uint8Array; iterations: number } {
  const ZS = [
    [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1],
  ] as const;
  let cur = Uint8Array.from(mask);
  let nxt = new Uint8Array(cur.length);
  let iterations = 0;
  for (let pass = 0; pass < 64; pass++) {
    let deleted = 0;
    for (let step = 0; step < 2; step++) {
      nxt.set(cur);
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!cur[i]) continue;
          const seq = [
            cur[i + ZS[0][1] * w + ZS[0][0]], cur[i + ZS[1][1] * w + ZS[1][0]],
            cur[i + ZS[2][1] * w + ZS[2][0]], cur[i + ZS[3][1] * w + ZS[3][0]],
            cur[i + ZS[4][1] * w + ZS[4][0]], cur[i + ZS[5][1] * w + ZS[5][0]],
            cur[i + ZS[6][1] * w + ZS[6][0]], cur[i + ZS[7][1] * w + ZS[7][0]],
          ];
          let b = 0;
          let a = 0;
          for (let k = 0; k < 8; k++) {
            b += seq[k];
            if (seq[k] === 0 && seq[(k + 1) % 8] === 1) a++;
          }
          if (b < 2 || b > 6 || a !== 1) continue;
          const p2 = seq[0];
          const p4 = seq[2];
          const p6 = seq[4];
          const p8 = seq[6];
          if (step === 0) {
            if (p2 * p4 * p6 !== 0 || p8 * p2 * p4 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0 || p2 * p6 * p8 !== 0) continue;
          }
          nxt[i] = 0;
          deleted++;
        }
      }
      const swap = cur;
      cur = nxt;
      nxt = swap;
      if (deleted === 0) break;
    }
    iterations = pass + 1;
    if (deleted === 0) break;
  }
  return { skel: cur, iterations };
}

function runThinning(algo: Algo, mask: Uint8Array, w: number, h: number): Uint8Array {
  if (algo === "legacy") return runLegacy(mask, w, h).skel;
  const r = canonicalThinning(mask, w, h, { algorithm: algo, maxCycles: 4096, borderPolicy: "zero-pad" });
  if (!r.converged) die(`${algo} did not converge on a benchmark fixture`);
  return r.skeleton;
}

// --- variant D selection read from the COMMITTED variant-summary.json --------

interface VariantSummaryRow {
  fixture: string;
  variant: string;
  algorithm: string;
  selectionReason?: string;
}

function selectionFor(variants: VariantSummaryRow[], fixture: string): { algorithm: Algo; reason: string } {
  const row = variants.find((v) => v.fixture === fixture && v.variant === "D");
  if (!row) die(`variant D selection missing from the committed variant-summary.json for ${fixture}`);
  if (row.algorithm !== "zhang-suen" && row.algorithm !== "guo-hall") {
    die(`variant D selection for ${fixture} is "${row.algorithm}" — not a canonical algorithm; no video can be rendered for it`);
  }
  return { algorithm: row.algorithm as Algo, reason: row.selectionReason ?? "(no reason recorded)" };
}

// --- geometry gate: strokes ≡ the pinned drawable-path SVGs ------------------

function pinnedStrokePaths(fixtureId: string, variant: string): string[] {
  const file = path.join(EVIDENCE_DIR, "variant-overlays", `${fixtureId}-variant-${variant}-drawable-paths.svg`);
  if (!fs.existsSync(file)) die(`pinned drawable-paths overlay missing: ${file}`);
  const svg = fs.readFileSync(file, "utf8");
  const ds: string[] = [];
  for (const m of svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)) ds.push(m[1]);
  return ds;
}

function parsePathPoints(d: string, scale: number): Array<{ x: number; y: number }> {
  const pts: Array<{ x: number; y: number }> = [];
  for (const m of d.matchAll(/(M|L)\s*(-?\d+\.?\d*),(-?\d+\.?\d*)/g)) {
    pts.push({ x: Number(m[2]) / scale, y: Number(m[3]) / scale });
  }
  return pts;
}

function strokesEqual(a: Array<{ x: number; y: number }>, b: Array<{ x: number; y: number }>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].x - b[i].x) > 0.05 || Math.abs(a[i].y - b[i].y) > 0.05) return false;
  }
  return true;
}

// --- the video project --------------------------------------------------------

const HOUSE_NARRATION =
  "the hand sketches an architecture house outline with a roof walls a door a window and a chimney";
const CIRCUIT_NARRATION =
  "the hand draws an engineering circuit diagram with a battery a resistor a switch and grounded dots";

function buildAsset(
  id: string,
  strokes: Array<{ points: Array<{ x: number; y: number }> }>,
  w: number,
  h: number,
): WhiteboardAsset {
  if (strokes.length === 0) die(`asset ${id} has zero strokes`);
  // The asset markup is a BARE PATH FRAGMENT (the P2B upload convention):
  // composeScene embeds it inside the placement group and the fragment must
  // NOT carry its own <svg> wrapper — a nested <svg> without width/height
  // defaults to 100% of the page viewport and throws the ink off-board.
  const parts: string[] = [];
  strokes.forEach((st, i) => {
    if (st.points.length < 2) return;
    const d = st.points.map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
    parts.push(
      `<path id="${id}-s${String(i).padStart(3, "0")}" d="${d}" fill="none" stroke="#1d3557" stroke-width="1" stroke-linecap="round"/>`
    );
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
  // placement scale: the fixture viewBox scales up to ~55-60% of the board
  const houseScale = 13; // 64×64 → 832×832
  const circuitScale = 13; // 80×56 → 1040×728
  return {
    title: `wb02a comparison — variant ${variant} (${algoLabel})`,
    width,
    height,
    fps: 24,
    hand: { style: "marker", scale: 1 },
    scenes: [
      {
        id: "house",
        narration: HOUSE_NARRATION,
        background: "#ffffff",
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

// --- measurement helpers (the P2B receipt discipline) --------------------------

function ffprobeJson(file: string): { format: { duration: string }; streams: Array<{ codec_type: string; codec_name: string; width: number; height: number; r_frame_rate: string; nb_frames?: string }> } {
  return JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], {
      encoding: "utf8",
      timeout: 120000,
    })
  );
}

// --- main -----------------------------------------------------------------------

async function main(): Promise<void> {
  const ledger = JSON.parse(fs.readFileSync(path.join(EVIDENCE_DIR, "artifacts-ledger.json"), "utf8")) as { artifacts: Record<string, string> };
  // Verify the ledger-pinned digests of EVERY overlay the geometry gate is
  // about to parse back — the videos must draw the geometry the pinned
  // digests describe, not a regenerated lookalike.
  for (const key of Object.keys(ledger.artifacts)) {
    if (!key.startsWith("variant-overlays/")) continue;
    const file = path.join(EVIDENCE_DIR, key);
    if (!fs.existsSync(file)) die(`ledger-pinned overlay missing: ${key}`);
    const actual = sha256File(file);
    if (actual !== ledger.artifacts[key]) {
      die(`ledger digest mismatch for ${key}: pinned ${ledger.artifacts[key].slice(0, 12)}… ≠ actual ${actual.slice(0, 12)}… — regenerate the overlays (wb02a-benchmark.mts) and re-verify before rendering`);
    }
  }
  console.log(`ledger gate: all pinned variant-overlays digests verified (${Object.keys(ledger.artifacts).filter((k) => k.startsWith("variant-overlays/")).length} files)`);
  const variantSummary: { variants: VariantSummaryRow[] } = JSON.parse(
    fs.readFileSync(path.join(EVIDENCE_DIR, "variant-summary.json"), "utf8")
  );

  const corpus = [...buildFixtureCorpus()];
  const house = corpus.find((f) => f.id === "architecture-house");
  const circuit = corpus.find((f) => f.id === "engineering-circuit");
  if (!house || !circuit) die("benchmark fixtures (architecture-house / engineering-circuit) not found in the corpus");
  const benchmarks: Wb02aFixture[] = [house, circuit];

  const variants: Array<{ id: "A" | "B" | "C" | "D"; algo: Algo; label: string }> = [
    { id: "A", algo: "legacy", label: "legacy skeletonization" },
    { id: "B", algo: "zhang-suen", label: "canonical Zhang-Suen" },
    { id: "C", algo: "guo-hall", label: "canonical Guo-Hall" },
    { id: "D", algo: "zhang-suen", label: "validated candidate selection (§11)" },
  ];

  const summary: Record<string, unknown> = {
    probe: "wb02a-rendered-comparison-videos",
    renderer: "src/lib/ibismuh/whiteboard/render.ts (native Whiteboard renderer — Playwright Chromium + FFmpeg, web-1080p)",
    geometryGate: "strokes parsed back against the pinned variant-overlays/*-drawable-paths.svg (ledger digests verified)",
    variants: [],
  };

  for (const v of variants) {
    if (v.id === "D") {
      const sel = selectionFor(variantSummary.variants, "architecture-house");
      const selCircuit = selectionFor(variantSummary.variants, "engineering-circuit");
      if (sel.algorithm !== selCircuit.algorithm) {
        die(`variant D selection differs across benchmarks (${sel.algorithm} vs ${selCircuit.algorithm}) — render D per fixture is required`);
      }
      v.algo = sel.algorithm;
      v.label = `validated candidate selection (§11) → ${sel.algorithm}`;
      console.log(`variant D selection: ${sel.algorithm} (${sel.reason})`);
    }

    const assets: WhiteboardAsset[] = [];
    const gateResults: Array<{ fixture: string; strokes: number; pinnedStrokes: number; geometryEqual: boolean }> = [];
    for (const f of benchmarks) {
      const skeleton = runThinning(v.algo, f.mask, f.w, f.h);
      const strokes = followCenterlines(skeleton, f.w, f.h).strokes
        .map((st) => ({ points: simplifyPolyline(st.points, 1.2) }))
        .filter((st) => st.points.length >= 2);

      // geometry gate vs the pinned overlay (same scale law strokesToSvg used)
      const scale = Math.max(2, Math.floor(640 / Math.max(f.w, f.h)));
      const pinnedDs = pinnedStrokePaths(f.id, v.id);
      if (pinnedDs.length !== strokes.length) {
        die(`${f.id} variant ${v.id}: ${strokes.length} strokes ≠ ${pinnedDs.length} pinned paths`);
      }
      let geometryEqual = true;
      for (let i = 0; i < strokes.length; i++) {
        const pinned = parsePathPoints(pinnedDs[i], scale);
        if (!strokesEqual(strokes[i].points, pinned)) { geometryEqual = false; break; }
      }
      if (!geometryEqual) {
        die(`${f.id} variant ${v.id}: stroke geometry does NOT match the pinned drawable-path overlay — refusing to render`);
      }
      gateResults.push({ fixture: f.id, strokes: strokes.length, pinnedStrokes: pinnedDs.length, geometryEqual: true });

      const assetId = `${f.id.split("-")[0]}-${v.id.toLowerCase()}`; // house-a / circuit-a …
      assets.push(buildAsset(assetId, strokes, f.w, f.h));
    }

    const project = projectFor(v.id, v.label, assets[0], assets[1]);
    const lib = loadLibrary(assets);
    const validation = validateWhiteboardProject(project, {
      assetIds: new Set([...lib.assets.keys()]),
      pathIdsByAsset: new Map(
        [...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.paths.map((p) => p.id))])
      ),
      textIdsByAsset: new Map(
        [...lib.extracted.entries()].map(([id, ex]) => [id, new Set(ex.texts.map((t) => t.id))])
      ),
    });
    if (validation.project === null) die(`variant ${v.id} project invalid: ${JSON.stringify(validation.errors)}`);

    const outDir = path.join(OUT_DIR, `variant-${v.id}`);
    fs.mkdirSync(outDir, { recursive: true });
    console.log(`rendering variant ${v.id} (${v.label}) → ${path.relative(root, outDir)} …`);
    const result: WhiteboardRenderResult = await renderWhiteboard(project, { outDir, uploadedAssets: assets });

    const mp4 = path.join(outDir, "final.mp4");
    if (!fs.existsSync(mp4)) die(`variant ${v.id}: renderer did not produce final.mp4`);
    const probe = ffprobeJson(mp4);
    const videoStream = probe.streams.find((s) => s.codec_type === "video");

    const record = {
      variant: v.id,
      algorithm: v.algo,
      label: v.label,
      selectionReason: v.id === "D" ? selectionFor(variantSummary.variants, "architecture-house").reason : undefined,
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
      renderResult: result as unknown as Record<string, unknown>,
    };
    summary.variants.push(record);
    console.log(
      `  variant ${v.id}: ${record.durationSec}s ${record.width}×${record.height}@${record.fps} ${record.codec}, ${record.frames} frames, ${(Number(record.mp4Bytes) / 1024).toFixed(0)} KB, sha256 ${String(record.mp4Sha256).slice(0, 16)}…`
    );
  }

  const summaryPath = path.join(OUT_DIR, "render-summary.json");
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2) + "\n");
  console.log(`summary: ${path.relative(root, summaryPath)}`);
}

main().catch((e) => die(e instanceof Error ? (e.stack ?? e.message) : String(e)));
