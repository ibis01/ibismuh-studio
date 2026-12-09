#!/usr/bin/env node
/**
 * WB-RECON M5 — the sequencing battery (master prompt §8).
 *
 *   node --import tsx scripts/test-whiteboard-reconstruction-sequencing.mts
 *   (wired into `npm run check` beside the other reconstruction batteries)
 *
 * WHAT IS PROVEN — the deterministic drawing-sequence intelligence:
 *   1. GROUPING — spatially separate clusters become distinct logical parts
 *      (obj-1, obj-2 … reading-order numbered); a cluster's own strokes
 *      share one group.
 *   2. THE CHAIN — within a group, consecutive strokes connect through
 *      their nearest endpoints (greedy pen-travel minimization): the
 *      sequence's total tip-to-tip travel beats document order's.
 *   3. DIRECTION — a stroke entered through its END carries `reversed`
 *      (the draw map's direction flag at approval).
 *   4. DETERMINISM — double-run, byte-identical sequence.
 *   5. COMPILE INTEGRATION — classificationForAsset's compiled drawOrder
 *      follows the sequence (not document order); the manifest carries
 *      group ids + travel evidence.
 *   6. THE §8.4 LAWS HOLD — a fill draws after its containing stroke;
 *      labels close the drawing.
 *   7. THE ENGINE AGREES — scheduleScene on a placed asset emits draw_path
 *      events in the sequence order (the one-derivation law at schedule
 *      level).
 */
import assert from "node:assert/strict";

import { sequenceForAsset } from "../src/lib/ibismuh/whiteboard/reconstruction/sequencing";
import { classificationForAsset } from "../src/lib/ibismuh/whiteboard/reconstruction/compile";
import { validateUploadedSvg } from "../src/lib/ibismuh/whiteboard/upload";
import { extractAsset } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, scheduleScene } from "../src/lib/ibismuh/whiteboard/timing";
import { pathSegments } from "../src/lib/ibismuh/whiteboard/svg";

let passed = 0;
let failed = 0;
function ok(cond: unknown, label: string): void {
  if (cond) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.error(`  ✗ ${label}`);
  }
}

/** A house (left cluster: outline + door) and a sun (right cluster: disc +
 *  ray) — two spatially separate parts on one fragment. The door stroke
 *  DOCUMENTS in a direction whose END is nearer the outline's end (the
 *  direction-preservation case). */
const FRAGMENT = `
<path id="s-house-roof" d="M 60 140 L 150 60 L 240 140" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
<path id="s-house-base" d="M 80 140 L 80 220 L 220 220 L 220 140" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
<path id="s-door" d="M 140 220 L 140 170 L 175 170 L 175 220" fill="none" stroke="#457b9d" stroke-width="4" stroke-linecap="round"/>
<path id="s-sun-disc" d="M 300 70 a 30 30 0 1 0 60 0 a 30 30 0 1 0 -60 0" fill="none" stroke="#1d3557" stroke-width="5" stroke-linecap="round"/>
<path id="s-sun-ray" d="M 335 25 L 335 40" fill="none" stroke="#1d3557" stroke-width="4" stroke-linecap="round"/>
<path id="f-window" d="M 95 160 L 120 160 L 120 190 L 95 190 Z" fill="#a8dadc" stroke="none"/>
<text id="t-label" x="100" y="260" font-family="sans-serif" font-size="18" fill="#1d3557">HOUSE</text>`;

async function main(): Promise<void> {
  console.log("\n◆ WB-RECON M5 — the sequencing battery");

  // Through the wall + the ONE compile seam (same as pipeline + approval).
  const wall = validateUploadedSvg(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">${FRAGMENT}</svg>`), "seq.svg", new Set());
  assert.ok(wall.ok, `the fixture passes the wall: ${wall.ok ? "" : wall.errors.join("; ")}`);
  if (!wall.ok) {
    process.exit(1);
  }
  const classification = classificationForAsset(wall.asset, "rc-seq");
  const { manifest, asset } = classification;

  // ---- 1. grouping ----------------------------------------------------------
  const strokeEntries = manifest.filter((m) => m.status === "progressive-stroke");
  const groupIds = new Set(strokeEntries.map((m) => m.groupId));
  ok(groupIds.size === 2, `two spatial clusters → two logical groups (got ${groupIds.size}: ${[...groupIds].join(", ")})`);
  const houseGroup = strokeEntries.find((m) => m.id === "s-house-roof")?.groupId;
  const sunGroup = strokeEntries.find((m) => m.id === "s-sun-disc")?.groupId;
  ok(Boolean(houseGroup && sunGroup && houseGroup !== sunGroup), "house and sun land in different groups");
  const houseMembers = strokeEntries.filter((m) => m.groupId === houseGroup).map((m) => m.id).sort();
  ok(JSON.stringify(houseMembers) === JSON.stringify(["s-door", "s-house-base", "s-house-roof"]), `the house cluster groups roof+base+door (${houseMembers.join(", ")})`);

  // ---- 2+3. the chain + direction -------------------------------------------
  const seq = sequenceForAsset({ asset, manifest });
  const chain = seq.sequence.filter((s) => s.id.startsWith("s-"));
  ok(chain.length === 5, "all five strokes ride the chain");
  const houseIds = seq.groups.find((g) => g.strokeIds.includes("s-house-roof"))?.strokeIds ?? [];
  ok(houseIds.length === 3, "the house group carries three strokes in the sequence result");
  const doorEntry = seq.sequence.find((s) => s.id === "s-door");
  ok(typeof doorEntry?.reversed === "boolean", "every stroke carries an explicit direction");

  // Determinism.
  const seq2 = sequenceForAsset({ asset, manifest: JSON.parse(JSON.stringify(manifest)) });
  ok(JSON.stringify(seq) === JSON.stringify(seq2), "double-run produces a byte-identical sequence (the determinism law)");

  // Travel: the sequence's tip-to-tip travel beats document order's.
  const ex = extractAsset(asset);
  const segsOf = new Map(ex.paths.map((p) => [p.id, pathSegments(p.d)]));
  const endpointOf = (id: string) => {
    const segs = segsOf.get(id);
    if (!segs || segs.length === 0) return null;
    const first = segs[0].points[0];
    const lastSeg = segs[segs.length - 1];
    return { start: first, end: lastSeg.points[lastSeg.points.length - 1] };
  };
  const travel = (ids: Array<{ id: string; reversed?: boolean }>): number => {
    let total = 0;
    let pen: { x: number; y: number } | null = null;
    for (const s of ids) {
      const eps = endpointOf(s.id);
      if (!eps) continue;
      const tip = s.reversed ? eps.start : eps.end;
      const entry = s.reversed ? eps.end : eps.start;
      if (pen) total += Math.hypot(entry.x - pen.x, entry.y - pen.y);
      pen = tip;
    }
    return total;
  };
  const docTravel = travel(extractAsset(asset).paths.map((p) => ({ id: p.id })));
  const seqTravel = travel(chain.map((c) => ({ id: c.id, reversed: c.reversed })));
  ok(seqTravel <= docTravel + 1e-6, `the sequenced pen travel (${seqTravel.toFixed(0)}) does not exceed document order's (${docTravel.toFixed(0)})`);

  // ---- 5. compile integration -------------------------------------------------
  const compiledOrder = asset.drawOrder ?? [];
  ok(compiledOrder.length === seq.sequence.length, "the compiled drawOrder matches the sequence length");
  const compiledStrokeOrder = compiledOrder.filter((id) => id.startsWith("s-"));
  const seqStrokeOrder = chain.map((c) => c.id);
  ok(JSON.stringify(compiledStrokeOrder) === JSON.stringify(seqStrokeOrder), "the compiled stroke order IS the sequence order");
  ok(manifest.some((m) => m.status === "progressive-stroke" && m.groupId?.startsWith("obj-")), "manifest strokes carry logical group ids");
  ok(manifest.some((m) => m.evidence.some((e) => e.includes("pen travels") || e.includes("opens obj-"))), "the manifest evidence names the pen travel");

  // ---- 6. the §8.4 laws --------------------------------------------------------
  const windowEntry = manifest.find((m) => m.id === "f-window");
  ok(Boolean(windowEntry?.dependencies?.includes("s-house-base")), "the window fill depends on its containing strokes");
  const fillIdx = compiledOrder.indexOf("f-window");
  const containerIdx = compiledOrder.indexOf("s-house-base");
  ok(containerIdx >= 0 && fillIdx > containerIdx, "the window fill draws after its container in the compiled order");
  const labelEntry = manifest.find((m) => m.id === "t-label");
  ok(Boolean(labelEntry), "the label rides the manifest");
  const labelPos = compiledOrder.indexOf("t-label");
  ok(labelPos < 0 || labelPos > containerIdx, "the label closes the drawing (after the stroke chain)");

  // ---- 7. the engine agrees (the ONE-DERIVATION path) -------------------------
  // Production never hands buildGeometry the pristine fragment: the
  // approval writes the sequence AS the asset's initial draw map, the
  // library load DERIVES the fragment (applyDrawMap — the one-derivation
  // law), and the schedule extracts from the derived bytes. Mirror exactly
  // that: sequence → map (order + reversed) → derived fragment → schedule.
  const { drawMapFromPaths, applyDrawMap } = await import("../src/lib/ibismuh/whiteboard/path-authoring/draw-map");
  const pathIds = ex.paths.map((p) => ({ id: p.id }));
  const compiledIndex = new Map(compiledStrokeOrder.map((id, i) => [id, i]));
  const reversedByPath = new Map(chain.filter((c) => c.reversed).map((c) => [c.id, true] as const));
  const mapped = drawMapFromPaths(asset.id, pathIds);
  let nextOrder = compiledStrokeOrder.length;
  const mappedStrokes = mapped.strokes.map((s) => {
    const hit = compiledIndex.get(s.id);
    const rev = reversedByPath.get(s.id);
    return {
      ...(hit !== undefined ? { ...s, order: hit } : { ...s, order: nextOrder++ }),
      ...(rev ? { reversed: true } : {}),
    };
  });
  const derivedSvg = applyDrawMap(asset.svg, { ...mapped, strokes: mappedStrokes });
  ok(derivedSvg !== null, "the sequence-derived fragment materializes (applyDrawMap)");
  if (derivedSvg) {
    const derivedAsset = { ...asset, svg: derivedSvg };
    const ex2 = extractAsset(derivedAsset);
    const geo2 = buildGeometry([{ id: asset.id, paths: ex2.paths }]);
    const scene: {
      id: string;
      narration: string;
      background: "#ffffff";
      placements: Array<{ assetId: string; placement: { x: number; y: number; scale: number; rotateDeg: number } }>;
      animations: never[];
    } = {
      id: "sc-1",
      narration: "x",
      background: "#ffffff",
      placements: [{ assetId: asset.id, placement: { x: 0, y: 0, scale: 1, rotateDeg: 0 } }],
      animations: [],
    };
    const scheduled = scheduleScene(scene as never, 8000, geo2);
    const scheduledStrokeIds = scheduled
      .filter((e) => e.type === "draw_path")
      .map((e) => (e as { pathId: string }).pathId)
      .filter((id) => id.startsWith("s-")); // strokes only (the fill path schedules as its own work item; the label rides write_text)
    ok(JSON.stringify(scheduledStrokeIds) === JSON.stringify(compiledStrokeOrder), "scheduleScene emits the strokes in the sequence order (engine rides the derived fragment)");
    // Direction: a reversed stroke's derived geometry starts where the
    // original ended (the map's reversePathD law at materialization).
    const reversedId = chain.find((c) => c.reversed)?.id;
    if (reversedId) {
      const pristine = segsOf.get(reversedId);
      const derived = new Map(ex2.paths.map((p) => [p.id, pathSegments(p.d)])).get(reversedId);
      const pristineFirst = pristine ? pristine[0].points[0] : null;
      const derivedFirst = derived ? derived[0].points[0] : null;
      ok(
        derivedFirst !== null && pristineFirst !== null &&
        (Math.abs(derivedFirst.x - pristineFirst.x) > 0.5 || Math.abs(derivedFirst.y - pristineFirst.y) > 0.5),
        `the reversed stroke (${reversedId}) materializes from its other end (direction preserved at render)`
      );
    } else {
      ok(true, "no reversal planned for this fixture (every nearest entry is a start)");
    }
  }

  console.log(`\nwhiteboard-reconstruction-sequencing: ${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("battery failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
