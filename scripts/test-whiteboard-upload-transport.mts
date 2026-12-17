#!/usr/bin/env node
// test-whiteboard-upload-transport.mts — the WB-SPRINT-01B-R WP1 upload
// transport battery.
//
// The seam the b014372 benchmark-B defect rode: a benchmark/project builds
// placements that reference UPLOADED assets; the production renderer
// resolves them ONLY through opts.uploadedAssets (render.ts
// `loadLibrary(opts.uploadedAssets ?? [])`), and the compose seam
// (wb-page.ts composeScene) silently skips every placement whose asset is
// missing (`if (!asset) continue;`). The delivered consequence of the
// missing transport was a clean white board riding a green receipt —
// 1,524 frames measured at mean luma 254.51/255 (no ink, no hand, no
// diagnostic anywhere).
//
// Pins:
//   T1  the resolved-upload scan (positive, pure) — placements over a
//       supplied upload resolve; the compose carries the asset's ink.
//   T2  the missing-asset scan (negative, pure) — the same placement
//       without the upload is reported, and the compose seam's skip is
//       documented (no ink markup).
//   T3  the legitimately empty scene — zero placements scan clean (an
//       intro/transition beat is legal; only CARRIED unresolved artwork
//       refuses).
//   T4  duplicate upload id — the loadLibrary collision refusal.
//   T5  invalid upload — the W3 validator's warn-and-exclude row, and the
//       placement riding it becomes unresolved (refused, never silently
//       rendered).
//   T6  the production preflight refusal on the EXACT b014372 defective
//       call shape (renderWhiteboard without uploadedAssets) — throws
//       BEFORE any launch, naming the missing asset id.
//   T7  the production positive end-to-end (REAL render): a resolved
//       upload actually draws; the result carries the per-scene ACTUAL
//       capacity feasibility evidence (WP2): drawEventCount > 0 for the
//       drawing scene, 0 for the empty intro, the typed §6 report slot,
//       and the honest scheduler execution count.
//
// Run: node --import tsx scripts/test-whiteboard-upload-transport.mts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { validateAsset } from "../src/lib/ibismuh/whiteboard/asset-validate";
import { composeScene } from "../src/lib/ibismuh/whiteboard/wb-page";
import { renderWhiteboard, whiteboardUnresolvedRequiredPlacements } from "../src/lib/ibismuh/whiteboard/render";
import type { WhiteboardAsset, WhiteboardProject } from "../src/lib/ibismuh/whiteboard/assets";
import { buildWb03bsFixtures } from "./wb03bs-fixtures.mts";

let passed = 0;
let failed = 0;
function ok(label: string): void {
  passed += 1;
  console.log(`✓ ${label}`);
}
function fail(label: string, detail: string): never {
  failed += 1;
  throw new Error(`${label} FAIL — ${detail}`);
}
async function expectThrows(label: string, fn: () => Promise<unknown> | unknown, needle: string): Promise<void> {
  try {
    await fn();
    fail(label, `expected a throw containing "${needle}" but nothing was thrown`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes(needle)) fail(label, `throw did not mention "${needle}": ${msg}`);
    ok(`${label} (refusal names the cause)`);
  }
}

// A minimal ORIGINAL upload (authored here — three primitives + one label;
// the same construction law the wb03bs fixtures ride).
function tinyUploadSvg(): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90">` +
    `<path id="tu-ring" d="M 30 45 A 18 18 0 1 1 66 45 A 18 18 0 1 1 30 45" fill="none" stroke="#1d3557" stroke-width="3"/>` +
    `<path id="tu-base" d="M 24 72 L 96 72" fill="none" stroke="#1d3557" stroke-width="3"/>` +
    `<path id="tu-arrow" d="M 78 45 L 96 45" fill="none" stroke="#e63946" stroke-width="3"/>` +
    `<text id="tu-label" x="84" y="40" font-size="10" fill="#1d3557">W</text>` +
    `</svg>`
  );
}
function tinyUpload(): WhiteboardAsset {
  const svg = tinyUploadSvg();
  const inner = svg.replace(/<svg[^>]*>/, "").replace("</svg>", "");
  const asset: WhiteboardAsset = { id: "wbs1br-tiny", svg: inner, viewBox: { w: 120, h: 90 }, tags: ["upload", "energy"] };
  const report = validateAsset(asset as Parameters<typeof validateAsset>[0]);
  if (!report.ok) throw new Error(`tiny upload fixture failed the W3 validator: ${report.findings.map((f) => f.check).join(" · ")}`);
  return asset;
}

function projectWith(placements: Array<{ assetId: string; placementId: string }>, size: { w: number; h: number } = { w: 640, h: 360 }): WhiteboardProject {
  return {
    title: "wbs1br upload transport battery",
    width: size.w,
    height: size.h,
    fps: 24,
    hand: { style: "marker" as const, scale: 1, side: "right" as const },
    scenes: [
      {
        id: "intro-empty",
        narration: "x",
        durationMs: 1200,
        background: "#ffffff",
        placements: [],
        animations: [],
        camera: [],
      },
      {
        id: "draw-beat",
        narration: "x",
        durationMs: 4200,
        background: "#ffffff",
        placements: placements.map((p, i) => ({
          assetId: p.assetId,
          placementId: p.placementId,
          placement: { x: 80 + i * 200, y: 60, scale: 0.8, rotateDeg: 0 },
          order: i,
        })),
        animations: [],
        camera: [],
      },
    ],
  } as unknown as WhiteboardProject;
}

async function main(): Promise<void> {
  const fixtures = buildWb03bsFixtures();
  const upload = tinyUpload();

  // T1 — the resolved-upload scan (positive, pure).
  {
    const lib = loadLibrary([upload]);
    const project = projectWith([{ assetId: upload.id, placementId: "tiny-p1" }]);
    const rows = whiteboardUnresolvedRequiredPlacements(project.scenes, lib.assets);
    if (rows.length !== 0) fail("T1-resolved-scan", `expected 0 unresolved rows, got ${rows.join(" · ")}`);
    const composed = composeScene(project.scenes[1], project, lib.assets, null);
    if (![...composed.pathEls.keys()].some((k) => k.startsWith("tiny-p1::"))) {
      fail("T1-resolved-scan", "the resolved upload produced no ink markup in the compose");
    }
    ok("T1-resolved-scan — supplied upload resolves; compose carries its ink");
  }

  // T2 — the missing-asset scan (negative, pure) + the documented skip seam.
  {
    const lib = loadLibrary([]); // the b014372 shape: no uploads supplied
    const project = projectWith([{ assetId: upload.id, placementId: "tiny-p1" }]);
    const rows = whiteboardUnresolvedRequiredPlacements(project.scenes, lib.assets);
    if (rows.length !== 1 || !rows[0].includes(`"wbs1br-tiny"`)) {
      fail("T2-missing-scan", `expected exactly the unresolved row for wbs1br-tiny, got ${rows.join(" · ")}`);
    }
    const composed = composeScene(project.scenes[1], project, lib.assets, null);
    if (composed.pathEls.size !== 0) {
      fail("T2-missing-scan", "the compose was expected to silently carry NO ink for the missing asset (the seam this battery exists to close)");
    }
    ok("T2-missing-scan — missing upload reported; the compose skip seam documented");
  }

  // T3 — the legitimately empty scene.
  {
    const lib = loadLibrary([]);
    const project = projectWith([]);
    const rows = whiteboardUnresolvedRequiredPlacements(project.scenes, lib.assets);
    if (rows.length !== 0) fail("T3-empty-scene", `zero placements must scan clean, got ${rows.join(" · ")}`);
    ok("T3-empty-scene — a zero-placement intro beat stays legal");
  }

  // T4 — duplicate upload id → the collision refusal.
  {
    await expectThrows("T4-duplicate-id", () => loadLibrary([upload, { ...upload, svg: upload.svg }]), "duplicate whiteboard asset id");
  }

  // T5 — invalid upload → warn-and-exclude, then the placement is unresolved.
  {
    const broken: WhiteboardAsset = {
      id: "wbs1br-broken",
      svg: `<path id="bk-p1" d="M garbage Q ###" fill="none" stroke="#1d3557" stroke-width="3"/>`,
      viewBox: { w: 100, h: 100 },
      tags: ["upload"],
    };
    const report = validateAsset(broken as Parameters<typeof validateAsset>[0]);
    if (report.ok) fail("T5-invalid-upload", "the W3 validator accepted a malformed path — the exclusion seam is broken");
    const lib = loadLibrary([broken]);
    if (lib.assets.has(broken.id)) fail("T5-invalid-upload", "an invalid upload registered into the library — warn-and-exclude is broken");
    if (!lib.warnings.some((w) => w.assetId === broken.id)) {
      fail("T5-invalid-upload", "the invalid upload produced no warnings row — the manifest must show the exclusion");
    }
    const project = projectWith([{ assetId: broken.id, placementId: "broken-p1" }]);
    const rows = whiteboardUnresolvedRequiredPlacements(project.scenes, lib.assets);
    if (rows.length !== 1) fail("T5-invalid-upload", "a placement riding an excluded upload must be unresolved");
    ok("T5-invalid-upload — validator rejects, library excludes with a manifest row, the placement reads unresolved");
  }

  // T6 — the production preflight refusal on the EXACT b014372 shape.
  {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1br-t6-"));
    const project = projectWith([{ assetId: fixtures.solar.asset.id, placementId: "solar-p1" }]);
    const t0 = Date.now();
    await expectThrows(
      "T6-preflight-refusal",
      () => renderWhiteboard(project, { outDir }), // NO uploadedAssets — the defective call shape
      "unresolved required placements"
    );
    const wallMs = Date.now() - t0;
    if (wallMs > 10_000) fail("T6-preflight-refusal", `the refusal took ${wallMs}ms — it must fire BEFORE any launch`);
    // The refusal must name the missing asset id (the operator's diagnostic).
    try {
      await renderWhiteboard(project, { outDir });
      fail("T6-preflight-id", "expected the refusal");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes(fixtures.solar.asset.id)) fail("T6-preflight-id", `refusal does not name ${fixtures.solar.asset.id}: ${msg}`);
      ok("T6-preflight-id — the refusal names the missing asset id");
    }
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  // T7 — the production positive end-to-end (REAL render) + the WP2
  // evidence channel.
  {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "wbs1br-t7-"));
    const project = projectWith([{ assetId: fixtures.circuit.asset.id, placementId: "circuit-p1" }]);
    const result = await renderWhiteboard(project, { outDir, uploadedAssets: [fixtures.circuit.asset] });
    const fileOk = fs.existsSync(result.file);
    if (!fileOk) fail("T7-production-positive", `the render did not deliver ${result.file}`);
    const ev = result.capacityFeasibilityByScene;
    if (!Array.isArray(ev) || ev.length !== 2) fail("T7-production-positive", `capacityFeasibilityByScene must carry both scenes, got ${ev?.length}`);
    const intro = ev.find((e) => e.sceneId === "intro-empty");
    const draw = ev.find((e) => e.sceneId === "draw-beat");
    if (!intro || intro.drawEventCount !== 0) fail("T7-production-positive", "the empty intro scene must carry drawEventCount 0");
    if (!draw || draw.drawEventCount <= 0) {
      fail("T7-production-positive", "the resolved upload produced ZERO draw events — the transport is still broken");
    }
    if (draw.feasibility !== null && typeof draw.feasibility.requiredDrawingTimeMs !== "number") {
      fail("T7-production-positive", "the typed §6 report slot carries a non-report shape");
    }
    if (draw.schedulerExecutionCount !== 0 && draw.schedulerExecutionCount !== 1) {
      fail("T7-production-positive", `schedulerExecutionCount must be 0 or 1 (honest counting), got ${draw.schedulerExecutionCount}`);
    }
    console.log(`  T7: delivered ${path.basename(result.file)} — intro draws 0, draw-beat draws ${draw.drawEventCount} strokes, scheduler execution ${draw.schedulerExecutionCount}, verdict ${draw.feasibility?.verdict ?? "n/a"}`);
    ok("T7-production-positive — real render draws the upload; the per-scene evidence rides the result");
    fs.rmSync(outDir, { recursive: true, force: true });
  }

  console.log(`\nupload-transport battery: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
