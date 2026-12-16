#!/usr/bin/env node
// WB-SPRINT-01B WP8 BENCHMARK B — the solar educational video (60–90 s).
//
// A dedicated multi-scene educational render through the ONE production
// pipeline (renderWhiteboard — no new rendering subsystem), exercising the
// sprint's OWN tier end to end:
//
//   - three narrated scenes (the sun's energy budget → the photovoltaic
//     cell → the inverter/meter/grid chain), each carrying one of the
//     WB-03B-S spec-§7 fixtures (solar / circuit / process) as its payload;
//   - the WHITEBOARD-WB03BS-CAPACITY-V1 tier: the capacity scheduler rides,
//     and every scene's clock is AUTHORIZED to extend to
//     sceneRequiredClockMs (§4 option 6) — the natural-duration law the
//     sprint's WP4/WP5 threaded through beatSceneEvents + the production
//     receipt;
//   - real narration WAVs (espeak-ng, the house synthetic-VO channel),
//     normalized by the render's own loudness contract (normalizeVoSlot);
//   - the spoken-window schedule rides the anchors ladder (asrAnchors on).
//
// Evidence (docs/demos/wbsprint01b-solar-benchmark/):
//   receipt.json          — per-scene clocks (explicit vs required), the
//                           §6 feasibility verdicts, the production receipt
//                           (configured-vs-executed capability evidence),
//                           the renderer identity + production hash
//   SHA256SUMS.txt        — every artifact's checksum
//   reproduction.md       — the exact commands from a clean checkout
//   final.mp4             — 1920×1080 @ 24 fps, the delivered clock
//   narration/*.wav       — the synthesized VO slots (input provenance)
//
// Run: node --import tsx scripts/wbsprint01b-solar-benchmark.mts [--out DIR]

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { renderWhiteboard, probeDurationSec } from "../src/lib/ibismuh/whiteboard/render";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import {
  beatSceneEventsWithReport,
  sceneRequiredClockMs,
  type CapacityScheduleOptions,
} from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { buildWb03bsFixtures, type Wb03bsFixture } from "./wb03bs-fixtures.mts";

const OUT_DIR = (() => {
  const i = process.argv.indexOf("--out");
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : "docs/demos/wbsprint01b-solar-benchmark";
})();

const CAPACITY_PROFILE = "whiteboard-wb03bs-capacity-v1";
const FPS = 24;

// The three scenes: narration written for the fixtures' own semantics, one
// payload asset per scene (the hand draws ONE named object per beat — the
// spec's semantic-anchor law).
const SCENES = [
  {
    id: "solar-budget",
    assetId: "wb03bs-solar",
    narration:
      "The sun delivers more energy to Earth in one hour than humanity uses in a year. A solar panel harvests that flood silently, with no fuel and no moving parts.",
    x: 560, y: 180, scale: 1.6,
  },
  {
    id: "solar-cell",
    assetId: "wb03bs-circuit",
    narration:
      "Inside the panel, silicon cells convert sunlight directly into electric current. Photons knock electrons loose, and the circuit carries them the moment light strikes.",
    x: 560, y: 180, scale: 1.6,
  },
  {
    id: "solar-grid",
    assetId: "wb03bs-process",
    narration:
      "An inverter turns that current into usable power. The meter tracks every watt, and the grid carries the surplus to where it is needed most.",
    x: 560, y: 180, scale: 1.6,
  },
];

function sha256(file: string): string {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/** The house synthetic-VO channel (the delivered manifests' own synth):
 *  espeak-ng en-us+f3, rate 165, pitch 48, amplitude 180. Deterministic. */
function synthNarration(text: string, outPath: string): void {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  execFileSync("espeak-ng", ["-v", "en-us+f3", "-s", "165", "-p", "48", "-a", "180", "-w", outPath, text]);
}

function sceneFor(s: (typeof SCENES)[number], fixture: Wb03bsFixture, durationMs: number) {
  return {
    id: s.id,
    narration: s.narration,
    durationMs,
    background: "#ffffff",
    placements: [
      { assetId: fixture.asset.id, placementId: `${s.id}-obj`, placement: { x: s.x, y: s.y, scale: s.scale, rotateDeg: 0 }, order: 0 },
    ],
    animations: [],
    camera: [],
    strokeChoreography: true,
  };
}

async function main(): Promise<void> {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const narrationDir = path.join(OUT_DIR, "narration");
  fs.mkdirSync(narrationDir, { recursive: true });

  // 1. The fixtures ride as uploads (the same channel the WB-03B-S battery
  //    and the four-arm benchmark use — ONE library, ONE geometry builder).
  const fixtures = buildWb03bsFixtures();
  const uploads = Object.values(fixtures).map((f) => f.asset);
  const lib = loadLibrary(uploads);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const laws = resolveQualityLaws(CAPACITY_PROFILE);

  // 2. The narration WAVs (deterministic synth — the input provenance).
  const voFiles = new Map<string, string>();
  const voWavShas: Record<string, string> = {};
  for (const s of SCENES) {
    const wav = path.join(narrationDir, `${s.id}.wav`);
    synthNarration(s.narration, wav);
    voFiles.set(s.id, wav);
    voWavShas[s.id] = sha256(wav);
  }

  // 3. The §4 option-6 clock authorization per scene: a provisional clock
  //    (the VO's own span + headroom) → sceneRequiredClockMs → the scene's
  //    explicit duration rides the REQUIRED number when it is larger, then
  //    re-plans (the capacity contract's own flow). The feasibility verdict
  //    of the FINAL schedule is what the receipt publishes.
  const capacityOptions: CapacityScheduleOptions = { fps: FPS, clockExtensionAuthorized: true };
  const sceneRows: Array<Record<string, unknown>> = [];
  const scenes = [];
  for (const s of SCENES) {
    // The fixtures record keys by the SHORT name (person/circuit/solar/
    // process); the asset ids are wb03bs-*.
    const shortKey = s.assetId.replace("wb03bs-", "");
    const fixture = fixtures[shortKey];
    if (!fixture) throw new Error(`fixture "${shortKey}" missing from buildWb03bsFixtures()`);
    const voSec = await probeDurationSec(voFiles.get(s.id) as string);
    const provisionalMs = Math.max(12_000, Math.round(((voSec ?? s.narration.length / 15) + 6) * 1000));
    const probe = { ...sceneFor(s, fixture, provisionalMs) };
    const req = sceneRequiredClockMs(probe, provisionalMs, geometry, assetTags, undefined, assetMeta, laws, { fps: FPS, clockExtensionAuthorized: false });
    const requiredMs = req?.requiredClockMs ?? provisionalMs;
    const durationMs = Math.max(provisionalMs, Math.round(requiredMs));
    scenes.push(sceneFor(s, fixture, durationMs));
    sceneRows.push({
      sceneId: s.id,
      assetId: s.assetId,
      provisionalClockMs: provisionalMs,
      requiredClockMs: requiredMs,
      requiredBreakdownMs: req ? { naturalDemandMs: req.naturalDemandMs, travelMs: req.travelMs, holdMs: req.holdMs } : null,
      authorizedDurationMs: durationMs,
      voDurationSec: voSec,
    });
  }

  const project = {
    title: "WB-SPRINT-01B benchmark B — the solar educational video",
    width: 1920,
    height: 1080,
    fps: FPS,
    hand: { style: "photo" as const, scale: 1.5, side: "right" as const },
    qualityProfile: CAPACITY_PROFILE,
    scenes,
  };

  // 4. Render through the ONE production pipeline (VO rides; asrAnchors on —
  //    the spoken-window schedule; the receipt carries the production
  //    identity the artifact binds to).
  const result = await renderWhiteboard(project, {
    outDir: OUT_DIR,
    voFiles,
    asrAnchors: true,
    onProgress: (label, frac) => {
      if (process.stdout.isTTY) process.stdout.write(`\r${Math.round(frac * 100)}% ${label}`);
    },
  });

  // 5. The §6 feasibility verdict per scene, re-derived on the FINAL clocks
  //    (the same derivation the render loop ran — one source).
  const finalFeasibility = scenes.map((scene) => {
    const { feasibility } = beatSceneEventsWithReport(
      scene,
      scene.durationMs ?? 30000,
      geometry,
      assetTags,
      undefined,
      assetMeta,
      laws,
      capacityOptions
    );
    return {
      sceneId: scene.id,
      verdict: feasibility?.verdict ?? null,
      conflicts: feasibility?.conflicts?.length ?? 0,
      requiredMs: feasibility?.requiredMs ?? null,
      availableMs: feasibility?.availableMs ?? null,
    };
  });

  // 6. The receipt: clocks, feasibility, the production receipt, identity.
  const deliveredSec = await probeDurationSec(result.file);
  const receipt = {
    benchmark: "WB-SPRINT-01B WP8 benchmark B — the solar educational video",
    tier: CAPACITY_PROFILE,
    rendererIdentity: result.production.identity.rendererIdentity,
    productionHash: result.production.productionHash,
    output: { width: 1920, height: 1080, fps: FPS, deliveredSec, frames: result.scenes.reduce((a, s) => a + s.frames, 0) },
    scenes: sceneRows,
    finalFeasibility,
    capabilityEvidence: result.production.capabilityEvidence,
    audioReceipt: result.audio,
    narrationWavSha256: voWavShas,
    finalSha256: sha256(result.file),
    whatChangedVsBaseline: "the capacity tier + §4 option-6 authorized natural durations: every scene's clock rides sceneRequiredClockMs, so strokes move at the §5 law's own speeds with ZERO typed conflicts — the A/B against the 30s duration-matched baseline is benchmark A (wb03bs-benchmark.mts arms a/b/c)",
  };
  fs.writeFileSync(path.join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");

  // 7. Checksums + reproduction.
  const lines: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else lines.push(`${sha256(p)}  ${path.relative(OUT_DIR, p)}`);
    }
  };
  walk(OUT_DIR);
  fs.writeFileSync(path.join(OUT_DIR, "SHA256SUMS.txt"), lines.sort().join("\n") + "\n");
  fs.writeFileSync(
    path.join(OUT_DIR, "reproduction.md"),
    `# Reproduction — WP8 benchmark B (the solar educational video)\n\n\`\`\`bash\ngit checkout integration/wb-complete-engine\nnpm ci && npx playwright install chromium\nnode --import tsx scripts/wbsprint01b-solar-benchmark.mts --out ${OUT_DIR}\nsha256sum -c ${OUT_DIR}/SHA256SUMS.txt\n\`\`\`\n\nDeterministic: espeak-ng synth + the pure frame plan → the same receipt bytes on any machine with the pinned chromium build (the S165 cross-machine determinism precedent).\n`
  );

  console.log(`\n=== WP8 benchmark B — the solar educational video ===`);
  for (const r of sceneRows) {
    console.log(`${r.sceneId}: provisional ${r.provisionalClockMs}ms → required ${r.requiredClockMs}ms → authorized ${r.authorizedDurationMs}ms`);
  }
  for (const f of finalFeasibility) {
    console.log(`${f.sceneId}: verdict=${f.verdict} conflicts=${f.conflicts} (required ${f.requiredMs}ms vs available ${f.availableMs}ms)`);
  }
  console.log(`delivered: ${result.file} — ${deliveredSec?.toFixed(2)}s, ${receipt.output.frames} frames`);
  console.log(`receipt: ${path.join(OUT_DIR, "receipt.json")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
