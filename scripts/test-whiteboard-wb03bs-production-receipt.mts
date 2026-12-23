#!/usr/bin/env node
// The WB-03B-S PRODUCTION-RECEIPT battery (WB-SPRINT-01B WP5 — Issue #120's
// acceptance tests). The scheduler battery (test-whiteboard-wb03bs-capacity)
// pins the §6 contract at the compile seams; THIS battery pins the
// production honesty the issue demands:
//
//   1. THE TYPED VERDICT RIDES THE RECEIPT — a REAL renderWhiteboard pass
//      (real Chromium, real ffmpeg, 640×360) whose negotiation conflicts
//      produces a production receipt whose capacityAwareScheduling
//      capability row is NOT "executed" while refused: executionCount 0 and
//      the reason carries the typed MOTION_CEILING_EXCEEDED conflict with
//      the required-vs-available clock numbers.
//   2. THE VERDICT-AWARE ROW (pure) — capabilityEvidenceForScene's four
//      shapes: conflict ⇒ 0 + the typed reason; feasible ⇒ 1; null (the
//      compile took the fallback path) ⇒ 0; undefined (a pre-WP5 caller
//      that never threaded the report) ⇒ the legacy shape with an honest
//      reason.
//   3. THE fps HONESTY (pure) — sceneRequiredClockMs honors
//      capacityOptions.fps: a 30 fps project's required clock rides the
//      30 fps observability floors (never a hardcoded 24).
//
// The battery is async-main structured (the render pin is real Chromium —
// the wb03bs scheduler battery stays pure-sync by design).
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import assert from "node:assert/strict";

import { beatSceneEventsWithReport, sceneRequiredClockMs } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { capabilityEvidenceForScene, resolveWhiteboardProductionConfig } from "../src/lib/ibismuh/whiteboard/production-config";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { validateWhiteboardProject, type WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

let passed = 0;
const failures: string[] = [];
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.log(`  ✗ ${name}`);
  }
}

const LAWS = resolveQualityLaws("whiteboard-wb03bs-capacity-v1");

function houseProject(durationMs: number): WhiteboardProject {
  const fx = buildHouseFixtures();
  return {
    title: "wb03bs production receipt",
    width: 640,
    height: 360,
    fps: 24,
    hand: { style: "photo", scale: 1.5, side: "right" },
    qualityProfile: "whiteboard-wb03bs-capacity-v1",
    scenes: [
      {
        id: "wb03bs-receipt",
        narration: "x",
        durationMs,
        background: "#ffffff",
        placements: [
          {
            assetId: fx.assetRegisteredObject.id,
            placementId: "house-obj",
            placement: { x: 10, y: 8, scale: 0.6, rotateDeg: 0 },
            order: 0,
          },
        ],
        animations: [],
        camera: [],
      },
    ],
  };
}

async function main(): Promise<void> {
  console.log("WB-03B-S production-receipt battery (WP5 — Issue #120 acceptance)");
  const fx = buildHouseFixtures();
  const lib = loadLibrary([fx.assetRegisteredObject]);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));

  // ---- 2. THE VERDICT-AWARE ROW (pure pins) --------------------------------
  {
    const scene = houseProject(4000).scenes[0];
    const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
    const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
      [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
    );
    const { events, feasibility } = beatSceneEventsWithReport(
      scene, 4000, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 24 }
    );
    const config = resolveWhiteboardProductionConfig(houseProject(4000));

    await pin("the 4 s window TYPES the ceiling conflict at the compile seam", async () => {
      const report = feasibility;
      assert.ok(report, "the capacity law rode — the report exists");
      assert.equal(report.verdict, "conflict");
      assert.ok(report.conflicts.some((c) => c.code === "MOTION_CEILING_EXCEEDED"));
    });

    await pin("the receipt row is NOT executed while the scheduler refuses (the typed conflict rides the reason)", async () => {
      const report = feasibility;
      assert.ok(report, "the report exists");
      const rows = capabilityEvidenceForScene(scene, 4000, events, [], config, report);
      const row = rows.find((r) => r.capabilityId === "capacityAwareScheduling");
      assert.ok(row, "the capacity row exists");
      assert.equal(row.configured, true, "the law is configured");
      assert.equal(row.executionCount, 0, "a refused window is never counted as executed");
      assert.match(row.reason ?? "", /REFUSED/);
      assert.match(row.reason ?? "", /MOTION_CEILING_EXCEEDED/);
      assert.match(row.reason ?? "", /requiredDrawingTimeMs/);
    });

    await pin("a feasible window counts as executed with the verdict in the reason", async () => {
      const req = sceneRequiredClockMs(scene, 4000, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 24 });
      assert.ok(req, "the required clock exists");
      const clock = req.requiredClockMs;
      const feasibleScene = { ...scene, durationMs: clock };
      const { events: fe, feasibility: ff } = beatSceneEventsWithReport(
        feasibleScene, clock, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 24, clockExtensionAuthorized: true }
      );
      assert.ok(ff, "the report exists");
      assert.equal(ff.verdict, "feasible");
      const rows = capabilityEvidenceForScene(feasibleScene, clock, fe, [], config, ff);
      const row = rows.find((r) => r.capabilityId === "capacityAwareScheduling");
      assert.ok(row, "the capacity row exists");
      assert.equal(row.executionCount, 1, "a feasible window executes");
      assert.match(row.reason ?? "", /feasible/);
    });

    await pin("the fallback-path shape (null report) reads NOT executed", async () => {
      const rows = capabilityEvidenceForScene(scene, 4000, events, [], config, null);
      const row = rows.find((r) => r.capabilityId === "capacityAwareScheduling");
      assert.ok(row, "the capacity row exists");
      assert.equal(row.executionCount, 0, "a fallback compile never executed the scheduler");
      assert.match(row.reason ?? "", /fallback/);
    });

    await pin("the pre-WP5 caller shape (undefined report) keeps the legacy count with an honest reason", async () => {
      const rows = capabilityEvidenceForScene(scene, 4000, events, [], config, undefined);
      const row = rows.find((r) => r.capabilityId === "capacityAwareScheduling");
      assert.ok(row, "the capacity row exists");
      assert.equal(row.executionCount, 1, "the legacy shape keeps the legacy count");
      assert.match(row.reason ?? "", /pre-WP5/);
    });
  }

  // ---- 3. THE fps HONESTY (pure pin) ----------------------------------------
  await pin("the required clock rides capacityOptions.fps (30 fps floors, never a hardcoded 24)", async () => {
    const scene = houseProject(4000).scenes[0];
    const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
    const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
      [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
    );
    const at24 = sceneRequiredClockMs(scene, 4000, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 24 });
    const at30 = sceneRequiredClockMs(scene, 4000, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 30 });
    assert.ok(at24 && at30, "both required clocks exist");
    // The 30 fps observability floor (33.3 ms) is LOWER than the 24 fps one
    // (41.7 ms) — the demand can only shrink or hold; it can never grow.
    assert.ok(at30.requiredClockMs <= at24.requiredClockMs, `30 fps clock ${at30.requiredClockMs} ≤ 24 fps clock ${at24.requiredClockMs}`);
    assert.ok(at30.requiredClockMs >= at24.naturalDemandMs, "the 30 fps clock still hosts the natural demand");
    // And the explicit fps rides through — the floors are the caller's, not 24's.
    const at12 = sceneRequiredClockMs(scene, 4000, geometry, assetTags, undefined, assetMeta, LAWS, { fps: 12 });
    assert.ok(at12, "the 12 fps clock exists");
    assert.ok(at12.requiredClockMs >= at24.requiredClockMs, `12 fps clock ${at12.requiredClockMs} ≥ 24 fps clock ${at24.requiredClockMs} (the coarser floor raises the demand)`);
  });

  // ---- 1. THE TYPED VERDICT RIDES THE REAL PRODUCTION RECEIPT ---------------
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "wb03bs-receipt-"));
  await pin("the REAL render's production receipt carries the typed conflict (not executed while refused)", async () => {
    const project = houseProject(4000);
    const { project: valid, errors } = validateWhiteboardProject(project, lib.libraryIndex);
    assert.ok(valid, `the fixture validates: ${errors.join("; ")}`);
    const result = await renderWhiteboard(valid, { outDir, uploadedAssets: [fx.assetRegisteredObject] });
    const rows = result.production.capabilityEvidence;
    const row = rows.find((r) => r.capabilityId === "capacityAwareScheduling");
    assert.ok(row, "the receipt carries the capacity row");
    assert.equal(row.configured, true, "the capacity law is configured");
    assert.equal(row.applicability, "applicable");
    assert.equal(row.executionCount, 0, "the refused window is NOT counted as executed in the PRODUCTION receipt");
    assert.match(row.reason ?? "", /REFUSED/);
    assert.match(row.reason ?? "", /MOTION_CEILING_EXCEEDED/);
    fs.rmSync(outDir, { recursive: true, force: true });
  });

  console.log(`\nwhiteboard-wb03bs-production-receipt: ${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("FAILED CHECKS:");
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
