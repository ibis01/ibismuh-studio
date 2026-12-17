#!/usr/bin/env node
// WB-05a — the collision-gate battery: the F-8 failure class is pinned shut.
//
// The demonstrated defect (WB-INTEGRATION-02, phase4-defect-replay.json):
// five 200×200 library assets placed at scale 5 — five 1000×1000 boxes on a
// 1920×1080 board, 241% area oversubscription — shipped unflagged because the
// tree had NO vocabulary for "two placements collide". The engine's compose
// seam was exonerated (it honored the placements exactly); the gate that was
// missing now lives in storyboard.ts validation through board-geometry.ts.
//
// Pins:
//   P1  the EXACT 241% replay layout on draft intent → refused, naming all
//       ten colliding pairs (the offending-pair table, as the spec demands);
//   P2  the corrected v2 3+2 grid (140px gutters) on draft intent → accepted;
//   P3  two rotated boxes that overlap → caught (rotation-aware corners);
//   P4  a rotated-diamond vs axis-aligned box pair whose AABBs overlap but
//       whose OBBs sit ~113px apart → NOT flagged (an AABB gate would false-
//       positive exactly here — the pin holds what makes the gate OBB);
//   P5  a 30px near-miss pair → passes the 24px floor;
//   P6  a placement outside the 20px safe area → refused (draft);
//   P7  legacy/absent intent with the SAME colliding layout → untouched
//       (byte-identical law: no new refusal on released tiers);
//   P8  professional intent + premium profile with the colliding layout →
//       accepted, ADVISORY warnings carry the pairs (the human collage);
//   P9  two members of ONE compound instance colliding → exempt (their
//       relative geometry is the registry's own authored intent);
//   P10 geometry absent (no viewBoxByAsset) → no refusal, no crash (the
//       documented degrade — unknown geometry is unjudgeable, never guessed).

import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import type { Placement } from "../src/lib/ibismuh/whiteboard/svg";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail?: string): void {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

const EDU_IDS = ["open-book", "lightbulb", "gear", "arrow-growth", "graduation-cap"] as const;
const BAR_ID = "wide-bar";

function stubLibrary(withGeometry: boolean) {
  const ids = [...EDU_IDS, BAR_ID];
  const viewBoxByAsset = new Map(ids.map((id) => [id, { w: id === BAR_ID ? 400 : 200, h: id === BAR_ID ? 100 : 200 }]));
  return {
    assetIds: new Set<string>(ids),
    pathIdsByAsset: new Map<string, Set<string>>(ids.map((id) => [id, new Set(["p1"])])),
    textIdsByAsset: new Map<string, Set<string>>(ids.map((id) => [id, new Set<string>()])),
    ...(withGeometry ? { viewBoxByAsset } : {}),
  };
}

const pl = (assetId: string, placement: Placement, order = 0, extra: Record<string, unknown> = {}) => ({
  assetId,
  placement,
  order,
  ...extra,
});

function projectOf(opts: {
  intent?: string;
  qualityProfile?: string;
  placements: ReturnType<typeof pl>[];
  width?: number;
  height?: number;
}) {
  return {
    width: opts.width ?? 1920,
    height: opts.height ?? 1080,
    ...(opts.intent !== undefined ? { productionIntent: opts.intent } : {}),
    ...(opts.qualityProfile !== undefined ? { qualityProfile: opts.qualityProfile } : {}),
    scenes: [
      {
        narration: "the collision-gate fixture scene",
        durationMs: 8000,
        placements: opts.placements,
      },
    ],
  };
}

// P1 — the exact phase4 replay layout: five scale-5 boxes (1000×1000 each),
// the coordinates the defective driver's silent clamp produced.
const REPLAY: [string, number, number][] = [
  ["open-book", 20, 60],
  ["lightbulb", 200, 20],
  ["gear", 640, 60],
  ["arrow-growth", 900, 20],
  ["graduation-cap", 460, 60],
];
const replayPlacements = REPLAY.map(([id, x, y], i) => pl(id, { x, y, scale: 5, rotateDeg: 0 }, i));

{
  const r = validateWhiteboardProject(projectOf({ intent: "draft", placements: replayPlacements }), stubLibrary(true));
  const collide = r.errors.filter((e) => e.includes("collide"));
  check("P1a the 241% replay on draft intent is refused", r.project === null && r.errors.length > 0);
  check("P1b every one of the 10 pairs is named", collide.length === 10, `got ${collide.length}`);
  check(
    "P1c the refusal names the gutter floor",
    r.errors.every((e) => e.includes("24px gutter floor")),
  );
}

// P2 — the corrected v2 grid (the pass side): scale 2, the verified centers,
// 140px gutters.
const GRID: [string, number, number][] = [
  ["open-book", 220, 200],
  ["lightbulb", 760, 200],
  ["gear", 1300, 200],
  ["arrow-growth", 490, 630],
  ["graduation-cap", 1030, 630],
];
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: GRID.map(([id, x, y], i) => pl(id, { x, y, scale: 2, rotateDeg: 0 }, i)),
    }),
    stubLibrary(true),
  );
  check("P2 the corrected grid on draft intent is accepted", r.project !== null && r.errors.length === 0, r.errors.join(" | "));
}

// P3 — rotated boxes that genuinely overlap are caught.
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: [
        pl(BAR_ID, { x: 100, y: 500, scale: 1, rotateDeg: 0 }, 0, { placementId: "bar-horizontal" }),
        pl(BAR_ID, { x: 240, y: 240, scale: 1, rotateDeg: 90 }, 1, { placementId: "bar-vertical" }),
      ],
    }),
    stubLibrary(true),
  );
  check(
    "P3 two rotated bars crossing like a plus are refused",
    r.project === null && r.errors.some((e) => e.includes("collide") && e.includes("separation 0px")),
    r.errors.join(" | "),
  );
}

// P4 — the OBB discriminator: a 45° diamond (200×200 at scale 2, rotated) vs
// a small axis-aligned box sitting inside the diamond's AABB but ≈57px
// outside the diamond itself (beyond its x−y=200 edge). An AABB gate would
// false-positive HERE — the pin holds what makes the gate OBB, not AABB.
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: [
        pl(EDU_IDS[0], { x: 600, y: 400, scale: 2, rotateDeg: 45 }, 0),
        pl(EDU_IDS[1], { x: 780, y: 300, scale: 1, rotateDeg: 0 }, 1),
      ],
    }),
    stubLibrary(true),
  );
  check(
    "P4 the rotated-diamond discriminator passes (OBB, not AABB)",
    r.project !== null && r.errors.length === 0,
    r.errors.join(" | "),
  );
}

// P5 — a 30px near-miss passes the 24px floor.
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: [
        pl(EDU_IDS[0], { x: 300, y: 300, scale: 2, rotateDeg: 0 }, 0),
        pl(EDU_IDS[1], { x: 730, y: 300, scale: 1, rotateDeg: 0 }, 1),
      ],
    }),
    stubLibrary(true),
  );
  check("P5 a 30px near-miss is not flagged", r.project !== null && r.errors.length === 0, r.errors.join(" | "));
}

// P6 — the safe-area law: a box corner outside the 20px band is refused.
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: [pl(EDU_IDS[0], { x: 5, y: 5, scale: 1, rotateDeg: 0 }, 0)],
    }),
    stubLibrary(true),
  );
  check(
    "P6 a placement outside the safe area is refused (draft)",
    r.project === null && r.errors.some((e) => e.includes("leaves the 20px safe area")),
    r.errors.join(" | "),
  );
}

// P7 — byte-identical law: the SAME colliding layout on legacy/absent intent
// is untouched.
{
  const legacy = validateWhiteboardProject(projectOf({ intent: "legacy", placements: replayPlacements }), stubLibrary(true));
  const absent = validateWhiteboardProject(projectOf({ placements: replayPlacements }), stubLibrary(true));
  check(
    "P7 legacy/absent intent carries no gate (byte-identical)",
    legacy.project !== null &&
      legacy.errors.length === 0 &&
      legacy.warnings === undefined &&
      absent.project !== null &&
      absent.errors.length === 0,
    `${legacy.errors.join(" | ")} / ${absent.errors.join(" | ")}`,
  );
}

// P8 — professional intent: the collage is honored, flagged as advisory.
{
  const r = validateWhiteboardProject(
    projectOf({ intent: "professional", qualityProfile: "whiteboard-premium-v1", placements: replayPlacements }),
    stubLibrary(true),
  );
  const warned = (r.warnings ?? []).filter((w) => w.includes("collide"));
  check(
    "P8 professional intent accepts with ADVISORY collision warnings",
    r.project !== null && r.errors.length === 0 && warned.length === 10,
    `errors: ${r.errors.join(" | ")}; warnings: ${(r.warnings ?? []).length}`,
  );
}

// P9 — one compound instance's members are exempt from each other; a THIRD
// placement colliding with a member across the group boundary is flagged.
{
  const r = validateWhiteboardProject(
    projectOf({
      intent: "draft",
      placements: [
        pl(EDU_IDS[0], { x: 300, y: 300, scale: 2, rotateDeg: 0 }, 0, { groupId: "edu-pair" }),
        pl(EDU_IDS[1], { x: 500, y: 300, scale: 2, rotateDeg: 0 }, 1, { groupId: "edu-pair" }),
        pl(EDU_IDS[2], { x: 300, y: 300, scale: 2, rotateDeg: 0 }, 2),
      ],
    }),
    stubLibrary(true),
  );
  const collide = r.errors.filter((e) => e.includes("collide"));
  check(
    "P9 same-group overlap exempt; cross-group overlap flagged",
    collide.length === 2 && collide.every((e) => e.includes('"gear"')),
    r.errors.join(" | "),
  );
}

// P10 — geometry absent: no refusal, no crash (the documented degrade).
{
  const r = validateWhiteboardProject(projectOf({ intent: "draft", placements: replayPlacements }), stubLibrary(false));
  check(
    "P10 geometry-absent degrade: no collision refusal, no crash",
    r.errors.every((e) => !e.includes("collide")),
    r.errors.join(" | "),
  );
}

console.log(`\n=== WB-05a collision-gate battery: ${passed} passed, ${failed} failed ===`);
process.exit(failed > 0 ? 1 : 0);
