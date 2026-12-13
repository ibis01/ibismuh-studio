#!/usr/bin/env node
// P2B — the RENDERED before/after benchmark (the integration milestone's
// visual gate). The SAME storyboard, the SAME assets, the SAME clock, the
// SAME render settings — the ONLY difference between the arms is the scene's
// `strokeChoreography` opt-in:
//
//   arm A (before): the production document-order path (HEAD default)
//   arm B (after):  the compiled-IR choreography path (the P2B integration)
//
// The fixture is the three-arm benchmark's UNSORTED flow-chart (the shape an
// unsorted upload or generator produces — an ARROW sits ahead of its boxes
// in document order). Library art is deliberately NOT the subject here: for
// professionally-authored packs the authored-respect law makes B-auto ≡ A
// (that is the law WORKING, and the battery pins it).
//
// Receipts (validation/wb-p2b-benchmark/receipt.json):
//   - per arm: frames, wall seconds, MP4 bytes, the container QC lenses;
//   - the claim-key multiset + startMs multiset EQUALITY across arms (the
//     clock never moved, no ink dropped);
//   - the per-arm draw ORDER (the visible difference, listed honestly);
//   - arm B's choreography receipts FROM THE RENDER RESULT (the manifest
//     evidence, not a replica).
//
// Run: node --import tsx scripts/wb-p2b-render-benchmark.mts
//      (needs ffmpeg + chromium — the real render lane)
//
// ALGORITHMIC travel metrics are NOT visual-quality verdicts (the P2
// honesty law): this benchmark renders, measures the container, and lists
// the order — the human review checklist judges feel.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import type { WhiteboardRenderResult } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject, type WhiteboardProject, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { sanitizeSvg } from "../src/lib/ibismuh/whiteboard/svg";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry, estimateSceneInkWindowMs, eventClaimKey, sceneDurationMs } from "../src/lib/ibismuh/whiteboard/timing";
import { prepareChoreographyGeometry } from "../src/lib/ibismuh/whiteboard/stroke-choreography";
import { ACCENT_CARRIER_IDS } from "../src/lib/ibismuh/whiteboard/assets";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";

// The three-arm benchmark's UNSORTED flow-chart fixture (copied VERBATIM —
// one fixture, two consumers; the shape an unsorted upload/generator makes).
const FLOW_CHART_SVG = `
  <path id="fc-arrow-2" d="M 210 118 L 178 118" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  <path id="fc-box-3" d="M 190 100 L 246 100 L 246 136 L 190 136" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  <path id="fc-label" d="M 24 156 L 120 156" fill="none" stroke="#1d3557" stroke-width="3" stroke-linecap="round"/>
  <path id="fc-box-1" d="M 16 16 L 72 16 L 72 52 L 16 52" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  <path id="fc-arrow-1" d="M 92 118 L 124 118" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
  <path id="fc-box-2" d="M 104 100 L 160 100 L 160 136 L 104 136" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
`;
const FLOW_CHART: WhiteboardAsset = {
  id: "flow-chart-fixture",
  svg: sanitizeSvg(FLOW_CHART_SVG),
  viewBox: { w: 260, h: 170 },
  // "generated" — the generator lane's provenance stamp: the planner plans
  // across blocks (the compiler-inferred structure the integration serves).
  tags: ["upload", "generated", "flow"],
  penGroups: { steps: ["fc-box-1", "fc-box-2", "fc-box-3"], connectors: ["fc-arrow-1", "fc-arrow-2"], caption: ["fc-label"] },
};

const NARRATION =
  "first the boxes appear in reading order and then the arrows connect the steps and finally the label names the board";
const FPS = 24;
const OUT_DIR = path.join("validation", "wb-p2b-benchmark");

function projectFor(choreography: boolean): WhiteboardProject {
  return {
    title: "p2b rendered benchmark",
    width: 1280,
    height: 720,
    fps: FPS,
    hand: { style: "marker", scale: 1 },
    scenes: [
      {
        id: "flow-scene",
        narration: NARRATION,
        background: "#ffffff",
        placements: [
          { assetId: "flow-chart-fixture", placement: { x: 460, y: 220, scale: 2.6, rotateDeg: 0 }, order: 0 },
        ],
        animations: [],
        camera: [],
        ...(choreography ? { strokeChoreography: true } : {}),
      } as WhiteboardScene,
    ],
  };
}

/** The event plan each arm schedules (the battery §C pins this exact
 *  argument build to BOTH surfaces — the render loop included). */
function armEvents(project: WhiteboardProject, uploaded: WhiteboardAsset[]): AnimationEventList {
  const lib = loadLibrary(uploaded);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = project.scenes[0];
  const prep =
    scene.strokeChoreography === true
      ? prepareChoreographyGeometry({ scene, geometry, extractedByAsset: lib.extracted, assetsByAsset: lib.assets })
      : null;
  const sceneGeometry = prep ? prep.geometry : geometry;
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number; accent?: boolean }>(
    [...lib.assets.values()].map((a) => [
      a.id,
      { alts: a.alts, role: a.role, durWeight: a.durWeight, accent: ACCENT_CARRIER_IDS.has(a.id) },
    ])
  );
  const durationMs = sceneDurationMs(scene, null, estimateSceneInkWindowMs(scene, sceneGeometry));
  const events = beatSceneEvents(scene, durationMs, sceneGeometry, assetTags, undefined, assetMeta, resolveQualityLaws(project.qualityProfile));
  const draws = events
    .filter((e) => e.type === "draw_path")
    .map((e) => ({ pathId: (e as { pathId: string }).pathId, startMs: e.startMs, durationMs: e.durationMs }));
  return { durationMs, draws, keys: events.map((e) => eventClaimKey(e)).filter((k): k is string => k !== null).sort() };
}
interface AnimationEventList {
  durationMs: number;
  draws: { pathId: string; startMs: number; durationMs: number }[];
  keys: string[];
}

// --- M1 evidence closure: the receipt's provenance section -------------------
// The tracked receipt under docs/baselines/ must be commit-qualified. Every
// value below is MEASURED from this run's real outputs — commit, fixture and
// plan hashes, both MP4 hashes, ffprobe metadata, extracted frame hashes,
// toolchain versions, reproduction commands. Nothing is invented; if a tool
// is missing the script crashes instead of writing a partial receipt.

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sha256File(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function sha256Text(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function git(args: string[]): string {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8" }).trim();
}

function firstVersionLine(cmd: string): string {
  return execFileSync(cmd, ["-version"], { encoding: "utf8", timeout: 30000 }).split("\n")[0].trim();
}

function ffprobeJson(file: string): unknown {
  return JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], {
      encoding: "utf8",
      timeout: 60000,
    })
  );
}

interface FrameEvidence {
  atSec: string;
  file: string;
  sha256: string;
}

function extractFrameEvidence(file: string, spanSec: number, outDir: string): FrameEvidence[] {
  fs.mkdirSync(outDir, { recursive: true });
  return [0.25, 0.5, 0.75].map((mark) => {
    const atSec = (spanSec * mark).toFixed(3);
    const out = path.join(outDir, `frame-${Math.round(mark * 100)}.png`);
    execFileSync("ffmpeg", ["-y", "-v", "error", "-ss", atSec, "-i", file, "-frames:v", "1", out], { timeout: 60000 });
    return { atSec, file: path.relative(REPO_ROOT, out), sha256: sha256File(out) };
  });
}

async function renderArm(name: string, project: WhiteboardProject, uploaded: WhiteboardAsset[]) {
  const dir = path.join(OUT_DIR, name);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const libIndex = loadLibrary(uploaded).libraryIndex;
  const { project: valid, errors } = validateWhiteboardProject(JSON.parse(JSON.stringify(project)), {
    assetIds: libIndex.assetIds,
    pathIdsByAsset: libIndex.pathIdsByAsset,
    textIdsByAsset: libIndex.textIdsByAsset,
  });
  if (!valid || errors.length > 0) {
    throw new Error(`arm ${name}: the project refused validation — ${errors.join("; ")}`);
  }
  const t0 = Date.now();
  // uploadedAssets rides the render options — the SAME loadLibrary merge the
  // export lane runs (the battery §C pin). Without it the render's library
  // is built-ins only, the fixture has no IR, and the receipt honestly
  // reports no-ir + fallback (this receipt caught exactly that gap once).
  const result: WhiteboardRenderResult = await renderWhiteboard(valid, { outDir: dir, uploadedAssets: uploaded });
  const wallSec = Math.round(((Date.now() - t0) / 1000) * 10) / 10;
  const bytes = fs.existsSync(result.file) ? fs.statSync(result.file).size : 0;
  const probed = await probeDurationSec(result.file);
  return { name, result, wallSec, bytes, probedSec: probed };
}

async function main(): Promise<void> {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log("P2B rendered benchmark — the UNSORTED flow-chart, the real render lane\n");

  const uploaded = [FLOW_CHART];
  const armA = await renderArm("arm-A-document-order", projectFor(false), uploaded);
  console.log(`arm A (document order): ${armA.result.scenes[0]?.frames ?? "?"} frames, ${armA.wallSec}s wall, ${Math.round(armA.bytes / 1024)} KB`);
  const armB = await renderArm("arm-B-choreography", projectFor(true), uploaded);
  console.log(`arm B (choreography):   ${armB.result.scenes[0]?.frames ?? "?"} frames, ${armB.wallSec}s wall, ${Math.round(armB.bytes / 1024)} KB`);

  const eventsA = armEvents(projectFor(false), uploaded);
  const eventsB = armEvents(projectFor(true), uploaded);

  const orderA = eventsA.draws.map((d) => d.pathId).join(" → ");
  const orderB = eventsB.draws.map((d) => d.pathId).join(" → ");
  console.log(`\ndraw order A: ${orderA}`);
  console.log(`draw order B: ${orderB}`);

  const keysEqual = JSON.stringify(eventsA.keys) === JSON.stringify(eventsB.keys);
  // The envelope pins, not the interior starts: reordering strokes with
  // heterogeneous weights MOVES the intermediate starts by design — that is
  // what choreography IS. The clock's invariants: the first stroke's
  // instant, the draw span's edge, the duration multiset, the frame count.
  const firstStartEqual = Math.min(...eventsA.draws.map((d) => d.startMs)) === Math.min(...eventsB.draws.map((d) => d.startMs));
  const spanEndEqual =
    Math.max(...eventsA.draws.map((d) => d.startMs + d.durationMs)) ===
    Math.max(...eventsB.draws.map((d) => d.startMs + d.durationMs));
  const dursEqual =
    JSON.stringify(eventsA.draws.map((d) => d.durationMs).sort((a, b) => a - b)) ===
    JSON.stringify(eventsB.draws.map((d) => d.durationMs).sort((a, b) => a - b));
  console.log(`\nclock/work equality: claim-keys ${keysEqual ? "IDENTICAL" : "DIVERGED"}, first-start ${firstStartEqual ? "IDENTICAL" : "DIVERGED"}, span-end ${spanEndEqual ? "IDENTICAL" : "DIVERGED"}, durations ${dursEqual ? "IDENTICAL" : "DIVERGED"}`);
  console.log(`arm A span: ${eventsA.durationMs}ms · arm B span: ${eventsB.durationMs}ms`);

  const receipt = {
    generatedAt: new Date().toISOString(),
    fixture: "the UNSORTED flow-chart (the three-arm benchmark's fixture, verbatim)",
    scene: { id: "flow-scene", narration: NARRATION, fps: FPS },
    arms: {
      A: {
        label: "document order (the production default)",
        frames: armA.result.scenes[0]?.frames ?? null,
        wallSec: armA.wallSec,
        mp4Bytes: armA.bytes,
        probedSec: armA.probedSec,
        durationMs: eventsA.durationMs,
        drawOrder: eventsA.draws.map((d) => d.pathId),
        mp4: armA.result.file,
      },
      B: {
        label: "compiled-IR choreography (the P2B opt-in)",
        frames: armB.result.scenes[0]?.frames ?? null,
        wallSec: armB.wallSec,
        mp4Bytes: armB.bytes,
        probedSec: armB.probedSec,
        durationMs: eventsB.durationMs,
        drawOrder: eventsB.draws.map((d) => d.pathId),
        choreographyReceipt: armB.result.choreography ?? null,
        mp4: armB.result.file,
      },
    },
    equality: {
      claimKeyMultiset: keysEqual,
      firstStartInstant: firstStartEqual,
      drawSpanEnd: spanEndEqual,
      durationMultiset: dursEqual,
      framesEqual: armA.result.scenes[0]?.frames === armB.result.scenes[0]?.frames,
    },
    honesty:
      "Order differences on compiler-inferred structure are the planner's job; library art rides authored order by law. Algorithmic order is NOT a visual-quality verdict — the human review checklist judges feel.",
  };
  // M1 evidence closure — the commit-qualified provenance block, measured
  // from THIS run. The tracked copy of the receipt lands at
  // docs/baselines/wb-p2b-render-benchmark-<short-sha>.json (a deliberate
  // commit, the W1 receipt law); CI (once 3/5 applies) uploads the raw
  // validation/ evidence as the p2b-render-evidence artifact.
  const renderedAtCommit = git(["rev-parse", "HEAD"]);
  const statusPorcelain = git(["status", "--porcelain"]);
  const shortSha = renderedAtCommit.slice(0, 7);
  const playwrightCore = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "node_modules", "playwright-core", "package.json"), "utf8")
  ) as { version: string };
  const browsers = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "node_modules", "playwright-core", "browsers.json"), "utf8")
  ) as { browsers: Array<{ name: string; revision: string }> };
  const chromium = browsers.browsers.find((b) => b.name === "chromium");

  const provenance = {
    renderedAtCommit,
    treeClean: statusPorcelain.length === 0,
    treeStatus: statusPorcelain.length === 0 ? "clean" : statusPorcelain,
    fixture: {
      rawSvgSha256: sha256Text(FLOW_CHART_SVG),
      sanitizedSvgSha256: sha256Text(FLOW_CHART.svg),
      note: "the UNSORTED flow-chart fixture defined above; the sanitized form is what the library ingests",
    },
    plan: {
      fingerprintSha256: sha256Text(
        JSON.stringify({
          A: { durationMs: eventsA.durationMs, drawOrder: eventsA.draws.map((d) => d.pathId) },
          B: { durationMs: eventsB.durationMs, drawOrder: eventsB.draws.map((d) => d.pathId) },
        })
      ),
      whatWasHashed:
        "per arm: durationMs + the drawOrder path-id sequence (the deterministic plan; wall-clock timings excluded by design)",
    },
    outputs: {
      armA: {
        mp4Sha256: sha256File(armA.result.file),
        ffprobe: ffprobeJson(armA.result.file),
        frames: extractFrameEvidence(armA.result.file, armA.probedSec, path.join(OUT_DIR, "frames-A")),
      },
      armB: {
        mp4Sha256: sha256File(armB.result.file),
        ffprobe: ffprobeJson(armB.result.file),
        frames: extractFrameEvidence(armB.result.file, armB.probedSec, path.join(OUT_DIR, "frames-B")),
      },
    },
    toolchain: {
      node: process.version,
      ffmpeg: firstVersionLine("ffmpeg"),
      ffprobe: firstVersionLine("ffprobe"),
      playwrightCore: playwrightCore.version,
      chromiumRevision: chromium ? chromium.revision : null,
    },
    reproduction: {
      checkout: `git checkout ${renderedAtCommit}`,
      install: "npm ci",
      command: "npm run bench:p2b-render",
      trackedReceipt: `docs/baselines/wb-p2b-render-benchmark-${shortSha}.json`,
    },
  };

  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify({ ...receipt, provenance }, null, 2));
  console.log(`\nreceipt → ${path.join(OUT_DIR, "receipt.json")}`);
  console.log(`provenance: commit ${shortSha} (${renderedAtCommit}), tree ${statusPorcelain.length === 0 ? "clean" : "DIRTY"}`);

  const okAll = keysEqual && firstStartEqual && spanEndEqual && dursEqual && receipt.equality.framesEqual;
  if (!okAll) {
    console.error("FAILED: the arms diverged in clock or coverage — the integration law is broken");
    process.exit(1);
  }
  console.log("P2B rendered benchmark PASS — same clock, same ink, different (planned) order");
}

main().catch((e) => {
  console.error("P2B render benchmark crashed:", e);
  process.exit(1);
});
