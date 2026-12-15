// WB-03B-S probe — the capacity-aware scheduler over the house fixture:
// the defect numbers (natural demand vs window), the negotiation's outcome,
// and the required clock (option 6's number).
import { buildHouseFixtures } from "./wb03a-house-fixture.mts";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { totalLength } from "../src/lib/ibismuh/render-kernel/svg";
import { guideMetaFromAsset } from "../src/lib/ibismuh/whiteboard/registered-ink";
import {
  beatSceneEventsWithReport,
  sceneRequiredClockMs,
} from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";

const fx = buildHouseFixtures();
const lib = loadLibrary([fx.assetRegisteredObject]);
const geometry = buildGeometry(
  [...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths, guides: guideMetaFromAsset(ex.asset) }))
);
const assetTags = new Map<string, string[]>([...lib.assets.values()].map((a) => [a.id, a.tags]));
const assetMeta = new Map<string, { role?: string }>([...lib.assets.values()].map((a) => [a.id, { role: a.role }]));

function sceneFor(durationMs: number) {
  return {
    id: "wb03b-house",
    narration:
      "Every great building begins as a drawing. Watch the outline rise first, then the roof and its shingles. The door and windows follow, each frame drawn line by line. Brick courses and landscaping textures fill the scene, while soft shading settles under the eaves. Registered ink reveals the finished illustration exactly as it was authored.",
    durationMs,
    background: "#ffffff",
    placements: [{ assetId: fx.assetRegisteredObject.id, placementId: "house-obj", placement: { x: 140, y: 40, scale: 1.02, rotateDeg: 0 }, order: 0 }],
    animations: [],
    camera: [],
  };
}

const laws = resolveQualityLaws("whiteboard-wb03bs-capacity-v1");

// 1. The required clock (option 6's number).
const req = sceneRequiredClockMs(sceneFor(30000), 30000, geometry, assetTags, undefined, assetMeta, laws);
console.log("required clock:", req);

// 2. Arm B — the 30s duration-matched schedule (typed compression).
{
  const scene = sceneFor(30000);
  const { events, feasibility } = beatSceneEventsWithReport(scene, 30000, geometry, assetTags, undefined, assetMeta, laws, { fps: 24 });
  const pen = events.filter((e) => e.type === "draw_path") as Array<{ pathId: string; startMs: number; durationMs: number }>;
  pen.sort((a, b) => a.startMs - b.startMs);
  console.log("\nARM B (30s):", pen.length, "strokes;", "last end:", pen.length ? pen[pen.length - 1].startMs + pen[pen.length - 1].durationMs : 0);
  console.log("  verdict:", feasibility?.verdict, "conflicts:", feasibility?.conflicts.map((c) => `${c.code}(${c.affectedGuides.length})`));
  console.log("  required:", feasibility?.requiredDrawingTimeMs, "scheduled:", feasibility?.scheduledDrawingTimeMs, "travel:", feasibility?.penUpTravelTimeMs);
  console.log("  maxEffV:", feasibility?.maxEffectiveVelocity, "maxEffA:", feasibility?.maxEffectiveAcceleration, "overCeiling:", feasibility?.overCapacityStrokeCount, "unobsEssential:", feasibility?.unobservableEssentialStrokeCount);
  const durDist = pen.map((e) => e.durationMs).sort((a, b) => a - b);
  const q = (p: number) => durDist[Math.min(durDist.length - 1, Math.floor(p * durDist.length))];
  console.log("  scheduled duration p10/p50/p90/max:", q(0.1), q(0.5), q(0.9), durDist[durDist.length - 1]);
  const groups = new Map<number, number>();
  for (const g of feasibility?.guides ?? []) groups.set(g.groupId, (groups.get(g.groupId) ?? 0) + 1);
  console.log("  contact groups:", groups.size, "singleton:", [...groups.values()].filter((v) => v === 1).length);
  const obs = new Map<string, number>();
  for (const g of feasibility?.guides ?? []) obs.set(g.observability, (obs.get(g.observability) ?? 0) + 1);
  console.log("  observability:", Object.fromEntries(obs));
  // the anchored windows
  console.log("  anchors:", feasibility?.semanticAnchors.map((a) => `s${a.sentence}@${a.windowStartMs}→${a.firstStrokeStartMs}`));
}

// 3. Arm C — the natural-duration schedule at the required clock (authorized).
{
  const clock = req?.requiredClockMs ?? 0;
  const scene = sceneFor(clock);
  const { events, feasibility } = beatSceneEventsWithReport(scene, clock, geometry, assetTags, undefined, assetMeta, laws, { fps: 24, clockExtensionAuthorized: true });
  const pen = events.filter((e) => e.type === "draw_path") as Array<{ pathId: string; startMs: number; durationMs: number }>;
  pen.sort((a, b) => a.startMs - b.startMs);
  console.log("\nARM C (natural", clock, "ms):", pen.length, "strokes; last end:", pen.length ? pen[pen.length - 1].startMs + pen[pen.length - 1].durationMs : 0);
  console.log("  verdict:", feasibility?.verdict, "conflicts:", feasibility?.conflicts.map((c) => `${c.code}(${c.affectedGuides.length})`));
  console.log("  required:", feasibility?.requiredDrawingTimeMs, "scheduled:", feasibility?.scheduledDrawingTimeMs, "travel:", feasibility?.penUpTravelTimeMs);
  console.log("  maxEffV:", feasibility?.maxEffectiveVelocity, "maxEffA:", feasibility?.maxEffectiveAcceleration, "overCeiling:", feasibility?.overCapacityStrokeCount, "unobsEssential:", feasibility?.unobservableEssentialStrokeCount);
  const durDist = pen.map((e) => e.durationMs).sort((a, b) => a - b);
  const q = (p: number) => durDist[Math.min(durDist.length - 1, Math.floor(p * durDist.length))];
  console.log("  scheduled duration p10/p50/p90/max:", q(0.1), q(0.5), q(0.9), durDist[durDist.length - 1]);
  const obs = new Map<string, number>();
  for (const g of feasibility?.guides ?? []) obs.set(g.observability, (obs.get(g.observability) ?? 0) + 1);
  console.log("  observability:", Object.fromEntries(obs));
  // total ink length
  let ink = 0;
  for (const [, geo] of geometry) for (const [, segs] of geo.paths) ink += totalLength(segs);
  console.log("  total ink units:", Math.round(ink));
}
