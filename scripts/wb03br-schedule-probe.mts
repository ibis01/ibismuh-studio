#!/usr/bin/env node
// WB-03B-R investigation: the actual scheduled stroke timeline of each arm —
// when does the last stroke END, how long is the inactive tail, what are the
// per-stroke scheduled vs natural durations (the WP4/WP5 facts).
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { buildGeometry, naturalVelocityTrace } from "../src/lib/ibismuh/whiteboard/timing";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { totalLength } from "../src/lib/ibismuh/render-kernel/svg";
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";

const fx = buildHouseFixtures();

function derive(qualityProfile?: string) {
  const lib = loadLibrary([fx.assetRegisteredObject]);
  const geometry = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
  const scene = {
    id: "wb03b-house",
    narration: "Every great building begins as a drawing. Watch the outline rise first, then the roof and its shingles. The door and windows follow, each frame drawn line by line. Brick courses and landscaping textures fill the scene, while soft shading settles under the eaves. Registered ink reveals the finished illustration exactly as it was authored.",
    durationMs: 30000,
    background: "#ffffff",
    placements: [{ assetId: fx.assetRegisteredObject.id, placementId: "house-obj", placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, order: 0 }],
    animations: [],
    camera: [] as never[],
  };
  const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
  const assetMeta = new Map<string, { alts?: string[]; role?: string; durWeight?: number }>(
    [...lib.assets.values()].map((a) => [a.id, { alts: a.alts, role: a.role, durWeight: a.durWeight }])
  );
  const events = beatSceneEvents(scene, 30000, geometry, assetTags, undefined, assetMeta, resolveQualityLaws(qualityProfile));
  return { events, geometry, lib };
}

for (const arm of [["a", undefined], ["c", "whiteboard-wb03b-performance-v1"], ["d", "whiteboard-wb03b-directed-v1"]] as const) {
  const { events, geometry } = derive(arm[1] as string | undefined);
  const pen = events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number }>;
  pen.sort((x, y) => x.startMs - y.startMs);
  const last = pen[pen.length - 1];
  const lastEnd = last.startMs + last.durationMs;
  const gaps = pen.slice(1).map((e, i) => e.startMs - (pen[i].startMs + pen[i].durationMs));
  const naturalOf = (e: { pathId: string }): number => {
    const segs = geometry.get("wb03a-house-registered")?.paths.get(e.pathId);
    if (!segs) return 0;
    const trace = naturalVelocityTrace(segs, "outline");
    return trace.length ? (trace[trace.length - 1].u * 1000) : 0;
  };
  const compressions = pen.map((e) => {
    const nat = naturalOf(e);
    return nat > 0 ? e.durationMs / nat : 0;
  }).filter((c) => c > 0);
  console.log(`arm ${arm[0]}: ${pen.length} strokes; first start ${pen[0].startMs}ms, LAST END ${lastEnd}ms (${((30000 - lastEnd) / 1000).toFixed(1)}s inactive tail = ${(((30000 - lastEnd) / 30000) * 100).toFixed(0)}% of the scene)`);
  console.log(`  gaps: max ${Math.max(...gaps)}ms, mean ${Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)}ms`);
  console.log(`  scheduled/natural compression: min ${Math.min(...compressions).toFixed(2)}, mean ${(compressions.reduce((a, b) => a + b, 0) / compressions.length).toFixed(2)}, max ${Math.max(...compressions).toFixed(2)}`);
  const strokeLens = pen.slice(0, 5).map((e) => {
    const segs = geometry.get("wb03a-house-registered")?.paths.get(e.pathId);
    return segs ? Math.round(totalLength(segs as never)) : 0;
  });
  console.log(`  first-5 stroke lengths (scene units): ${strokeLens.join(", ")}`);
  console.log(`  durations: min ${Math.min(...pen.map((e) => e.durationMs))}ms, mean ${Math.round(pen.reduce((a, e) => a + e.durationMs, 0) / pen.length)}ms, max ${Math.max(...pen.map((e) => e.durationMs))}ms`);
}
