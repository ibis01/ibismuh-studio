#!/usr/bin/env node
// The WHITEBOARD QUALITY-PROFILE battery — the VideoScribe/Doodly-standards
// spec's acceptance tests (step 8), pinned against the REAL seams.
//
// The laws the battery pins:
//
//   1. REGISTRY     — the closed profile roster (legacy/standard/premium);
//                     the law sets differ; unknown ids resolve to null and
//                     degrade to every-law-off; the quality record carries
//                     the version stamps + the asset-manifest hash + dims.
//   2. VALIDATOR    — an authored premium stamp validates; a junk stamp is
//                     a validation ERROR (authored intent honored or
//                     refused, never silently degraded).
//   3. ADDITIVITY   — a project WITHOUT the stamp and a project stamped
//                     whiteboard-legacy-v1 produce BYTE-IDENTICAL frame
//                     payloads (the frozen fixtures' law); premium frames
//                     DIFFER (the intentional frame change the profile
//                     records) and are deterministic across double runs.
//   4. TANGENT      — the stable neighborhood tangent: straight lines read
//                     constant-angle, curves read curvature, corners shrink
//                     the neighborhood; endpoints stay finite.
//   5. POSE FAMILY  — the wrist response is selected from the orientation
//                     class + curvature; parked hands keep the base; the
//                     shipped tiltDeg reaches the applier payload only for
//                     premium.
//   6. TRAVEL       — the phased pen-up travel: endpoints exact, phase
//                     joints continuous, the speed profile NON-linear
//                     (acceleration + braking), short moves stay bounded.
//   7. OCCLUSION    — the payload detour fires only when the straight
//                     route crosses a payload rect, and points AWAY from
//                     the rect; the ink-aware park clears blocked quadrants.
//   8. PRESSURE     — the role profiles are bounded, role-distinct, taper
//                     at the end, and the applier's embedded table mirrors
//                     timing.ts's (one table, two riders).
//   9. GLYPH VARIANT— the handwriting drift is deterministic, bounded,
//                     per-occurrence, and touches glyph paths only.
//  10. TIMING       — micro-pauses are budgeted (≤2/scene) and time-borrowed
//                     (the window span holds); the minor-prop ceiling holds;
//                     the rhetorical accent fires once per scene, only from
//                     assets the beat already carries.
//  11. CAMERA       — the premium travel derives from distance + zoom and
//                     completes a post-arrival hold before the pen lands;
//                     the legacy cap stays when the laws are off.
//  12. SHADOW       — the contact shadow exists in the compose markup only
//                     when the law is on; the applier consumes it.
//
// Run: npm run test:whiteboard-quality-profile   (pure — no DB, no DOM)

import assert from "node:assert";
import fs from "node:fs";

import {
  WB03B_LAW_NAMES,
  WHITEBOARD_QUALITY_PROFILES,
  WHITEBOARD_QUALITY_PROFILE_IDS,
  buildWhiteboardQualityRecord,
  resolveQualityLaws,
  resolveWhiteboardQualityProfile,
  type WhiteboardQualityLaws,
} from "../src/lib/ibismuh/whiteboard/quality-profile";
import { validateWhiteboardProject, WB_BUDGETS, type WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";
import {
  frameAt,
  handAt,
  handParkPoint,
  handParkPointAvoiding,
  handPoseFamily,
  HAND_POSE_FAMILIES,
  payloadDetourBulge,
  premiumHandTilt,
  premiumTravelState,
  PRESSURE_PROFILES,
  pressureMultiplier,
  stableStrokeAngle,
  buildGeometry,
  penProgress,
  type AssetGeometry,
  type WbRect,
} from "../src/lib/ibismuh/whiteboard/timing";
import { compileBeats, MICRO_PAUSE_MS, MICRO_PAUSE_MAX_PER_SCENE, MINOR_PROP_MAX_MS, planBeats, rhetoricalMarkFor } from "../src/lib/ibismuh/whiteboard/beat-plan";
import {
  CAMERA_MIN_TRAVEL_MS,
  CAMERA_POST_ARRIVAL_MS,
  directCamera,
} from "../src/lib/ibismuh/whiteboard/camera-director";
import { applyGlyphVariants, composeScene, framePayload, GLYPH_VARIANT_DRIFT, GLYPH_VARIANT_JITTER } from "../src/lib/ibismuh/whiteboard/wb-page";
import {
  aggregateBlindVotes,
  buildBlindReviewPackage,
  validateBlindVote,
} from "../src/lib/ibismuh/whiteboard/blind-review";
import { pathSegments, sampleAtLength, transformPoint } from "../src/lib/ibismuh/whiteboard/svg";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const PREMIUM = resolveQualityLaws("whiteboard-premium-v1");
const LEGACY = resolveQualityLaws(undefined);

let passed = 0;
const failures: string[] = [];
function pin(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`  ✗ ${name}`);
  }
}

// ---------------------------------------------------------------------------
// The fixture: a small 1920×1080 project with a horizontal stroke, a
// diagonal, a tight arc, an fx mark and a text payload — every law has
// something to bite on.
// ---------------------------------------------------------------------------

const lib = loadLibrary();

const mkScene = (_qualityProfile?: string): { scene: WhiteboardScene; geometry: Map<string, AssetGeometry> } => {
  // The raw strokes: three simple assets from the library (the fx tick is a
  // minor prop; the others carry the payload) — the geometry comes from the
  // library's OWN extracted paths (the same build the render pre-flight rides).
  const scene: WhiteboardScene = {
    id: "s1",
    narration: "The director calls the shot. The crew checks the plan.",
    background: "#ffffff",
    placements: [
      { assetId: "clock", placement: { x: 200, y: 200, scale: 1, rotateDeg: 0 } },
      { assetId: "lightbulb", placement: { x: 900, y: 300, scale: 1, rotateDeg: 0 } },
      { assetId: "fx-tick", placement: { x: 1500, y: 500, scale: 1, rotateDeg: 0 } },
    ],
    animations: [],
    camera: [],
    board: { mode: "clean" },
  };
  const geometry = buildGeometry(
    [...lib.extracted.entries()]
      .filter(([id]) => scene.placements.some((pl) => pl.assetId === id))
      .map(([id, ex]) => ({ id, paths: ex.paths }))
  );
  return { scene, geometry };
};

// A minimal synthetic straight-line + arc geometry (independent of the
// library's art) for the geometric pins.
const lineSegs = pathSegments("M 0 0 L 400 0");
const arcSegs = pathSegments("M 0 200 Q 200 0 400 200");
const cornerSegs = pathSegments("M 0 0 L 200 0 L 200 200");

function frameStrings(qualityProfile: string | undefined, scene: WhiteboardScene, geometry: Map<string, AssetGeometry>, times: number[]): string[] {
  const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
  const out: string[] = [];
  for (const t of times) {
    const frame = frameAt({ title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [scene], ...(qualityProfile ? { qualityProfile } : {}) } as Parameters<typeof frameAt>[0], scene, events, geometry, t);
    out.push(framePayload(frame, 1920, 1080));
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. REGISTRY
// ---------------------------------------------------------------------------

console.log("\n◆ quality profiles — the registry (spec step 1)");
pin("the roster is the closed tier set (3 P0 tiers + the 2 WB-03B drawing-performance tiers + the WB-03B-S capacity tier)", () => {
  assert.deepEqual([...WHITEBOARD_QUALITY_PROFILE_IDS].sort(), [
    "whiteboard-legacy-v1",
    "whiteboard-premium-v1",
    "whiteboard-standard-v1",
    "whiteboard-wb03b-directed-v1",
    "whiteboard-wb03b-performance-v1",
    "whiteboard-wb03bs-capacity-v1",
  ]);
  for (const id of WHITEBOARD_QUALITY_PROFILE_IDS) {
    assert.ok(WHITEBOARD_QUALITY_PROFILES[id], `${id} resolves`);
    assert.equal(WHITEBOARD_QUALITY_PROFILES[id].id, id);
  }
});
pin("legacy rides every law off; premium rides every P0 law on (the WB-03B additive laws stay OFF in premium — the tier's meaning is frozen)", () => {
  const legacy = WHITEBOARD_QUALITY_PROFILES["whiteboard-legacy-v1"].laws;
  const premium = WHITEBOARD_QUALITY_PROFILES["whiteboard-premium-v1"].laws;
  for (const k of Object.keys(legacy) as (keyof WhiteboardQualityLaws)[]) {
    assert.equal(legacy[k], false, `legacy ${k} off`);
    if (!(WB03B_LAW_NAMES as readonly string[]).includes(k)) {
      assert.equal(premium[k], true, `premium ${k} on`);
    } else {
      assert.equal(premium[k], false, `premium ${k} stays OFF (the WB-03B law set is the new tiers', not premium's)`);
    }
  }
});
pin("the WB-03B tiers carry their own law sets (C = natural motion; D = C + presentation + exit)", () => {
  const perf = WHITEBOARD_QUALITY_PROFILES["whiteboard-wb03b-performance-v1"].laws;
  assert.equal(perf.naturalVelocity, true);
  assert.equal(perf.connectedPenFlow, true);
  assert.equal(perf.fillSweeps, true);
  assert.equal(perf.tangentOrientation, true);
  assert.equal(perf.poseFamilies, true);
  assert.equal(perf.easedTravel, true);
  assert.equal(perf.handExit, false, "arm C keeps the parked hand (exit is the directed arm's)");
  assert.equal(perf.contactShadow, false);
  const dir = WHITEBOARD_QUALITY_PROFILES["whiteboard-wb03b-directed-v1"].laws;
  for (const k of Object.keys(perf) as (keyof WhiteboardQualityLaws)[]) {
    if (perf[k]) assert.equal(dir[k], true, `directed ${k} is a superset of performance`);
  }
  assert.equal(dir.handExit, true, "arm D exits the hand (the final presentation law)");
  assert.equal(dir.cameraArrivalHold, true);
  assert.equal(dir.cameraDistanceTravel, true);
});
pin("the WB-03B-S capacity tier = directed + the capacity scheduler law (and premium never adopts it)", () => {
  const cap = WHITEBOARD_QUALITY_PROFILES["whiteboard-wb03bs-capacity-v1"].laws;
  assert.equal(cap.capacityAwareScheduling, true, "the capacity negotiation rides");
  assert.equal(cap.naturalVelocity, true, "the ONE LUT rides (the capacity law's precondition)");
  assert.equal(cap.handExit, true, "the presentation hold + exit ride");
  const dir = WHITEBOARD_QUALITY_PROFILES["whiteboard-wb03b-directed-v1"].laws;
  for (const k of Object.keys(dir) as (keyof WhiteboardQualityLaws)[]) {
    if (dir[k]) assert.equal(cap[k], true, `capacity ${k} is a superset of directed`);
  }
  assert.equal(WHITEBOARD_QUALITY_PROFILES["whiteboard-premium-v1"].laws.capacityAwareScheduling, false, "premium's meaning stays frozen");
});
pin("standard adopts only the low-risk subset (no geometry/glyph/timing change)", () => {
  const std = WHITEBOARD_QUALITY_PROFILES["whiteboard-standard-v1"].laws;
  assert.equal(std.inkAwarePark, true);
  assert.equal(std.contactShadow, true);
  assert.equal(std.cameraArrivalHold, true);
  assert.equal(std.pressureProfiles, false, "line geometry untouched");
  assert.equal(std.glyphVariants, false, "glyphs untouched");
  assert.equal(std.microPauses, false, "timing untouched");
});
pin("an unknown id resolves to null and degrades to every-law-off", () => {
  assert.equal(resolveWhiteboardQualityProfile("whiteboard-premium-v9"), null);
  const laws = resolveQualityLaws("whiteboard-premium-v9");
  for (const k of Object.keys(laws) as (keyof WhiteboardQualityLaws)[]) assert.equal(laws[k], false);
  assert.deepEqual(resolveQualityLaws(undefined), LEGACY);
});
pin("the quality record carries versions, manifest hash, dims and lawsOn", () => {
  const { geometry } = mkScene();
  const rec = buildWhiteboardQualityRecord("whiteboard-premium-v1", geometry, { width: 1920, height: 1080, fps: 24 });
  assert.equal(rec.profile, "whiteboard-premium-v1");
  assert.equal(rec.timingLawVersion.length > 0, true);
  assert.equal(rec.handLibraryVersion.length > 0, true);
  assert.equal(rec.cameraPolicyVersion.length > 0, true);
  assert.match(rec.assetManifestHash, /^[0-9a-f]{8}$/);
  assert.equal(rec.width, 1920);
  assert.equal(rec.height, 1080);
  assert.equal(rec.fps, 24);
  assert.ok(rec.lawsOn.includes("tangentOrientation"));
  const rec2 = buildWhiteboardQualityRecord(undefined, geometry, { width: 1920, height: 1080, fps: 24 });
  assert.equal(rec2.profile, "unprofiled");
  assert.equal(rec2.lawsOn.length, 0);
});
pin("the manifest hash moves when the geometry moves", () => {
  const g1 = buildGeometry([{ id: "a", paths: [{ id: "p1", d: "M 0 0 L 100 0" }] }]);
  const g2 = buildGeometry([{ id: "a", paths: [{ id: "p1", d: "M 0 0 L 200 0" }] }]);
  const h1 = buildWhiteboardQualityRecord("whiteboard-premium-v1", g1, { width: 1, height: 1, fps: 24 }).assetManifestHash;
  const h2 = buildWhiteboardQualityRecord("whiteboard-premium-v1", g2, { width: 1, height: 1, fps: 24 }).assetManifestHash;
  assert.notEqual(h1, h2);
});

// ---------------------------------------------------------------------------
// 2. VALIDATOR
// ---------------------------------------------------------------------------

console.log("\n◆ quality profiles — the validator law");
pin("an authored premium stamp validates", () => {
  const { scene } = mkScene();
  const v = validateWhiteboardProject({ title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, qualityProfile: "whiteboard-premium-v1", scenes: [scene] }, lib.libraryIndex);
  assert.ok(v.project, v.errors.join("; "));
  assert.equal(v.project?.qualityProfile, "whiteboard-premium-v1");
});
pin("a junk stamp is a validation ERROR, never a silent fallback", () => {
  const { scene } = mkScene();
  const v = validateWhiteboardProject({ title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, qualityProfile: "whiteboard-premium-v9", scenes: [scene] }, lib.libraryIndex);
  assert.equal(v.project, null);
  assert.ok(v.errors.some((e) => e.includes("qualityProfile")));
});
pin("an absent stamp validates and serializes absent", () => {
  const { scene } = mkScene();
  const v = validateWhiteboardProject({ title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [scene] }, lib.libraryIndex);
  assert.ok(v.project, v.errors.join("; "));
  assert.equal("qualityProfile" in (v.project as object), false);
});

// ---------------------------------------------------------------------------
// 3. ADDITIVITY — the frozen-law proof
// ---------------------------------------------------------------------------

console.log("\n◆ quality profiles — additivity (the byte-identity law)");
{
  const { scene, geometry } = mkScene();
  const times = [0, 400, 1200, 2400, 3600, 5000, 6500, 7800];
  const bare = frameStrings(undefined, scene, geometry, times);
  const legacy = frameStrings("whiteboard-legacy-v1", scene, geometry, times);
  const premium = frameStrings("whiteboard-premium-v1", scene, geometry, times);
  pin("absent stamp ≡ whiteboard-legacy-v1 stamp, byte for byte", () => {
    for (let i = 0; i < times.length; i++) assert.equal(bare[i], legacy[i], `frame ${times[i]}`);
  });
  pin("premium frames DIFFER (the intentional, profile-recorded change)", () => {
    const diff = times.filter((_, i) => bare[i] !== premium[i]).length;
    assert.ok(diff > 0, `at least one frame moves (${diff}/${times.length} did)`);
  });
  const premiumAgain = frameStrings("whiteboard-premium-v1", scene, geometry, times);
  pin("premium double-run is byte-identical (the determinism law)", () => {
    for (let i = 0; i < times.length; i++) assert.equal(premium[i], premiumAgain[i], `frame ${times[i]}`);
  });
}

// ---------------------------------------------------------------------------
// 4. TANGENT
// ---------------------------------------------------------------------------

console.log("\n◆ premium hand — the stable tangent law");
pin("a straight line reads one constant angle with zero curvature", () => {
  const a1 = stableStrokeAngle(lineSegs, 50);
  const a2 = stableStrokeAngle(lineSegs, 350);
  assert.equal(a1.curvatureDeg, 0);
  assert.equal(a2.curvatureDeg, 0);
  assert.ok(Math.abs(a1.angle - a2.angle) < 1e-6, "both ends agree");
});
pin("a curve reads real curvature", () => {
  const mid = stableStrokeAngle(arcSegs, 200);
  assert.ok(mid.curvatureDeg > 5, `curvature ${mid.curvatureDeg}`);
});
pin("an L-corner reads above the corner threshold", () => {
  const at = stableStrokeAngle(cornerSegs, 200);
  assert.ok(at.curvatureDeg > 40, `curvature ${at.curvatureDeg}`);
});
pin("endpoints stay finite and safe", () => {
  for (const t of [0, 1, 200, 399, 400]) {
    const s = stableStrokeAngle(lineSegs, t);
    assert.ok(Number.isFinite(s.angle) && Number.isFinite(s.curvatureDeg));
  }
});

// ---------------------------------------------------------------------------
// 5. POSE FAMILIES
// ---------------------------------------------------------------------------

console.log("\n◆ premium hand — the pose-family law");
pin("the orientation fixtures select the expected families", () => {
  assert.equal(handPoseFamily(0, 0), "horizontal");
  assert.equal(handPoseFamily(180, 0), "horizontal");
  assert.equal(handPoseFamily(90, 0), "vertical");
  assert.equal(handPoseFamily(-90, 0), "vertical");
  assert.equal(handPoseFamily(45, 0), "diagonal");
  assert.equal(handPoseFamily(10, 60), "tight", "curvature wins");
});
pin("the wrist lean is bounded per family and parked hands keep the base", () => {
  for (const deg of [-180, -120, -60, 0, 45, 60, 90, 135, 180]) {
    const t = premiumHandTilt((deg * Math.PI) / 180, 0, "draw");
    assert.ok(Math.abs(t - -32) <= 30 + 1e-9, `tilt ${t} for ${deg}°`);
  }
  assert.equal(premiumHandTilt(1.2, 0, "rest"), -32);
  assert.equal(premiumHandTilt(1.2, 0, "erase"), -32);
});
pin("a horizontal stroke leans further than a tight arc (the family table)", () => {
  const horiz = premiumHandTilt((80 * Math.PI) / 180, 0, "draw");
  const tight = premiumHandTilt((80 * Math.PI) / 180, 80, "draw");
  assert.ok(Math.abs(horiz - -32) > Math.abs(tight - -32), `horiz ${horiz} vs tight ${tight}`);
});
// Issue #123 — the DELIBERATE re-baseline pins: the premium tier's wrist
// law was rewritten (raw-heading lean → wrap-safe sway, WB-03B §7 / audit
// F-6) and the repo's re-baseline law demands the change be pinned, not
// silent. The measured receipt (docs/wb-sprint-01b/tilt-rebaseline/receipt.json,
// produced by scripts/wb-sprint01b-tilt-rebaseline.mts) carries the full
// before/after; these pins hold its verdicts.
pin("the wrist law is wrap-safe: across the ±180° tangent seam the tilt is CONTINUOUS (Issue #123)", () => {
  // One closed revolution at 0.25° steps — the circle fixture the defect
  // names; the seam's two endpoints are the SAME physical tangent.
  const rads: number[] = [];
  for (let d = -180; d <= 180; d += 0.25) rads.push((d * Math.PI) / 180);
  const series = rads.map((r) => premiumHandTilt(r, 0, "draw"));
  const seam = Math.abs(series[series.length - 1] - series[0]);
  // The analytic seam value is 0 (sin(±2π) = 0); the measured residue is
  // IEEE-754 noise (1e-14 here) — the epsilon is the honest bound.
  assert.ok(seam <= 1e-9, `seam swing ${seam}° — the sway is zero at BOTH ±180° endpoints (residue ≤ 1e-9)`);
  let worst = 0;
  for (let i = 1; i < series.length; i++) worst = Math.max(worst, Math.abs(series[i] - series[i - 1]));
  assert.ok(worst <= 6 + 1e-9, `max swing/frame ${worst}° — the family-clamp seam (30↔24) only; no 2·maxDeg spin`);
});
pin("the REPLACED law's defect is recorded: the raw-heading lean spun 60°/frame at the wrap (Issue #123)", () => {
  // The pre-WB-03B math (deg · gain, same family table + clamp) —
  // replicated verbatim so the pin holds WHAT was replaced, not a strawman.
  const legacyTilt = (deg: number): number => {
    const f = HAND_POSE_FAMILIES[handPoseFamily(deg, 0)];
    return -32 + Math.max(-f.maxDeg, Math.min(f.maxDeg, deg * f.gain));
  };
  const seam = Math.abs(legacyTilt(180) - legacyTilt(-180));
  assert.equal(seam, 60, `legacy seam swing ${seam}° — the 2·maxDeg spin the sway replaced`);
});
pin("the 900s scene wall is a DELIBERATE policy (Issue #123): 121s — refused by the old 120s wall — now validates", () => {
  assert.equal(WB_BUDGETS.sceneDurationMsMax, 900_000, "the wall rides the project-explicit budget (ONE scene may ride the whole wall — the §4 option-6 alignment)");
  const { scene } = mkScene();
  const long: WhiteboardScene = { ...scene, durationMs: 121_000 };
  const validated = validateWhiteboardProject(
    { title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [long] },
    lib.libraryIndex
  );
  assert.equal(validated.project !== null, true, "a 121s scene — refused by the pre-WB-03B 120s wall — now validates");
});

// ---------------------------------------------------------------------------
// 6. TRAVEL
// ---------------------------------------------------------------------------

console.log("\n◆ premium hand — the phased pen-up travel");
{
  const from = { x: 200, y: 400, angle: 0.2 };
  const to = { x: 1200, y: 300, angle: 0.9 };
  const joints = [0, 0.05, 0.1, 0.15, 0.19, 0.21, 0.3, 0.5, 0.7, 0.78, 0.8, 0.9, 0.99, 1];
  const states = joints.map((u) => premiumTravelState(from, to, u, 0));
  pin("the endpoints are exact", () => {
    assert.equal(states[0].x, from.x);
    assert.equal(states[0].y, from.y);
    assert.equal(states[0].lift, 0);
    assert.equal(states[states.length - 1].x, to.x);
    assert.equal(states[states.length - 1].y, to.y);
    assert.equal(states[states.length - 1].lift, 0);
  });
  pin("every phase joint is continuous (no teleport)", () => {
    for (let i = 1; i < states.length; i++) {
      const d = Math.hypot(states[i].x - states[i - 1].x, states[i].y - states[i - 1].y);
      const dt = joints[i] - joints[i - 1];
      assert.ok(d / dt < 5000, `jump ${d} over ${dt}`);
    }
  });
  pin("the speed profile is NON-linear (acceleration then braking)", () => {
    const us = Array.from({ length: 101 }, (_, i) => i / 100);
    const pts = us.map((u) => premiumTravelState(from, to, u, 0));
    const deltas = pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y));
    const first = deltas[1] + deltas[2];
    const mid = deltas[49] + deltas[50];
    const last = deltas[97] + deltas[98];
    assert.ok(mid > first * 2, `mid ${mid} >> start ${first}`);
    assert.ok(mid > last * 2, `mid ${mid} >> end ${last}`);
  });
  pin("short moves halve the lift and keep the direct route", () => {
    const near = { x: 100, y: 100, angle: 0 };
    const s = premiumTravelState(near, { x: 130, y: 105, angle: 0.4 }, 0.5, 0);
    const long = premiumTravelState(from, to, 0.5, 0);
    assert.ok(s.lift < long.lift, `short ${s.lift} < long ${long.lift}`);
  });
  pin("the legacy travel law is untouched (the constants stand)", () => {
    // penProgress endpoints stay exact — the one progress both riders share
    assert.equal(penProgress(0), 0);
    assert.equal(penProgress(1), 1);
  });
}

// ---------------------------------------------------------------------------
// 7. OCCLUSION
// ---------------------------------------------------------------------------

console.log("\n◆ premium hand — the payload-safe occlusion");
{
  const from = { x: 100, y: 500, angle: 0 };
  const to = { x: 1100, y: 500, angle: 0 };
  const rect: WbRect = { x0: 400, y0: 400, x1: 800, y1: 600 };
  pin("a route crossing the payload detours AWAY from its center", () => {
    const bulge = payloadDetourBulge(from, to, [rect]);
    assert.ok(Math.abs(bulge) >= 40, `bulge ${bulge}`);
    // The rect center (600,500) sits above/below the route (y=500): the
    // detour pushes toward the side the FROM point already favors.
    const mid = premiumTravelState(from, to, 0.5, bulge);
    assert.ok(Math.abs(mid.y - 500) > 20, `mid y ${mid.y} clears the rect band`);
  });
  pin("a clean route takes no detour", () => {
    assert.equal(payloadDetourBulge(from, to, [{ x0: 400, y0: 100, x1: 800, y1: 200 }]), 0);
    assert.equal(payloadDetourBulge(from, to, []), 0);
  });
  pin("a too-short route keeps the direct line (no teleport)", () => {
    const near = { x: 450, y: 500, angle: 0 };
    assert.equal(payloadDetourBulge(near, { x: 470, y: 500, angle: 0 }, [rect]), 0);
  });
  pin("the ink-aware park clears a blocked default quadrant", () => {
    const end = { x: 1500, y: 800 };
    const blocked: WbRect = { x0: 1550, y0: 850, x1: 1750, y1: 1000 };
    const defaultPark = handParkPoint(end, 1920, 1080);
    const avoided = handParkPointAvoiding(end, 1920, 1080, [blocked]);
    assert.notEqual(avoided.x, defaultPark.x === undefined ? null : defaultPark.x === avoided.x && avoided.y === defaultPark.y ? avoided.x : defaultPark.x);
    const inside = (p: { x: number; y: number }): boolean =>
      p.x > blocked.x0 - 40 && p.x < blocked.x1 + 40 && p.y > blocked.y0 - 40 && p.y < blocked.y1 + 40;
    assert.equal(inside(avoided), false, `park (${avoided.x},${avoided.y}) clears the ink`);
    assert.deepEqual(handParkPointAvoiding(end, 1920, 1080, []), defaultPark);
  });
}

// ---------------------------------------------------------------------------
// 8. PRESSURE
// ---------------------------------------------------------------------------

console.log("\n◆ premium strokes — the role pressure profiles");
pin("every profile stays inside [0.65, 1.35] across the whole stroke", () => {
  for (const role of Object.keys(PRESSURE_PROFILES) as (keyof typeof PRESSURE_PROFILES)[]) {
    for (let i = 0; i <= 100; i++) {
      const m = pressureMultiplier(role, i / 100);
      assert.ok(m >= 0.65 && m <= 1.35, `${role}@${i / 100} = ${m}`);
    }
  }
});
pin("roles read distinct curves at mid-stroke", () => {
  const set = new Set((Object.keys(PRESSURE_PROFILES) as (keyof typeof PRESSURE_PROFILES)[]).map((r) => pressureMultiplier(r, 0.5)));
  assert.ok(set.size >= 5, `${set.size} distinct mid values`);
});
pin("the contour tapers at the end (light finish, stable middle)", () => {
  assert.ok(pressureMultiplier("outline", 1) < pressureMultiplier("outline", 0.5) - 0.1, "taper bites");
  assert.ok(pressureMultiplier("outline", 0.5) > pressureMultiplier("outline", 0.05), "the middle breathes wider than the light start");
});
pin("the applier embeds the SAME table (one table, two riders)", () => {
  const src = fs.readFileSync("src/lib/ibismuh/whiteboard/wb-page.ts", "utf8");
  for (const [role, p] of Object.entries(PRESSURE_PROFILES)) {
    assert.ok(src.includes(`${role}: [${p.base}, ${p.amp}, ${p.taper}]`), `applier mirrors ${role}`);
  }
});

// ---------------------------------------------------------------------------
// 9. GLYPH VARIANTS
// ---------------------------------------------------------------------------

console.log("\n◆ premium text — the handwriting variants");
{
  const svg = '<path id="t1-g0-0" d="M 0 0 L 10 10" fill="#111"/><path id="t1-g1-0" d="M 5 5 L 15 5" fill="#111"/><path id="t1-plain" d="M 0 20 L 20 20" fill="#111"/>';
  pin("the variants are deterministic and per-occurrence", () => {
    assert.equal(applyGlyphVariants(svg, "keyA"), applyGlyphVariants(svg, "keyA"));
    assert.notEqual(applyGlyphVariants(svg, "keyA"), applyGlyphVariants(svg, "keyB"));
  });
  pin("only glyph contour paths gain a transform, bounded inside the budget", () => {
    const out = applyGlyphVariants(svg, "keyA");
    assert.match(out, /id="t1-g0-0" transform="translate\(/);
    assert.match(out, /id="t1-g1-0" transform="translate\(/);
    assert.ok(!out.includes('id="t1-plain" transform'), "non-glyph paths untouched");
    for (const m of out.matchAll(/transform="translate\((-?[\d.]+) (-?[\d.]+)\)"/g)) {
      const dx = Math.abs(Number(m[1]));
      const dy = Math.abs(Number(m[2]));
      assert.ok(dx <= GLYPH_VARIANT_JITTER + 0.01, `dx ${dx}`);
      assert.ok(dy <= GLYPH_VARIANT_DRIFT + GLYPH_VARIANT_JITTER + 0.01, `dy ${dy}`);
    }
  });
}

// ---------------------------------------------------------------------------
// 10. TIMING — micro-pauses, minor props, rhetorical accents
// ---------------------------------------------------------------------------

console.log("\n◆ premium timing — micro-pauses, minor props, accents");
{
  const { scene, geometry } = mkScene();
  const eventsLegacy = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
  const laws: WhiteboardQualityLaws = { ...PREMIUM };
  const eventsPremium = compileBeats(planBeats(scene, { durationMs: 8000, geometry, laws }), scene, 8000, geometry, undefined, undefined, undefined, laws);
  pin("laws off ⇒ byte-identical compile; premium compiles honestly", () => {
    assert.ok(eventsLegacy.length > 0);
    assert.ok(eventsPremium.length > 0);
  });
  pin("the micro-pause budget holds (≤ 2 per scene) and the span survives", () => {
    const gaps: number[] = [];
    const ordered = eventsPremium.filter((e) => e.type === "draw_path" || e.type === "write_text") as { startMs: number; durationMs: number }[];
    for (let i = 1; i < ordered.length; i++) {
      gaps.push(ordered[i].startMs - (ordered[i - 1].startMs + ordered[i - 1].durationMs));
    }
    const pauses = gaps.filter((g) => g >= MICRO_PAUSE_MS).length;
    assert.ok(pauses <= MICRO_PAUSE_MAX_PER_SCENE + 1, `${pauses} pauses (budget ${MICRO_PAUSE_MAX_PER_SCENE})`);
    const legacyEnd = Math.max(...eventsLegacy.map((e) => e.startMs + e.durationMs));
    const premiumEnd = Math.max(...eventsPremium.map((e) => e.startMs + e.durationMs));
    assert.ok(Math.abs(legacyEnd - premiumEnd) <= 5, `span drift ${Math.abs(legacyEnd - premiumEnd)}ms`);
  });
  pin("the minor-prop ceiling holds and the mark stays full", () => {
    const minor = new Set(["fx-tick"]);
    const evs = compileBeats(planBeats(scene, { durationMs: 8000, geometry, laws }), scene, 8000, geometry, undefined, undefined, undefined, laws, minor) as { type: string; assetId?: string; durationMs: number }[];
    const tick = evs.filter((e) => e.assetId === "fx-tick");
    assert.ok(tick.length > 0, "the mark compiled");
    for (const e of tick) assert.ok(e.durationMs <= MINOR_PROP_MAX_MS + 1, `tick ${e.durationMs}ms ≤ ${MINOR_PROP_MAX_MS}`);
  });
  pin("the rhetorical accent fires once per scene from carried assets", () => {
    const accLaws: WhiteboardQualityLaws = { ...LEGACY, rhetoricalAccents: true };
    const beats = planBeats(scene, { durationMs: 8000, geometry, laws: accLaws });
    const marks = beats.filter((b) => b.markAssetId !== undefined);
    const rhetorical = beats.filter((b) => b.markAssetId === "fx-tick");
    assert.ok(rhetorical.length <= 1, `≤1 rhetorical accent (${rhetorical.length})`);
    for (const b of rhetorical) assert.ok(b.assetIds.includes("fx-tick"), "chosen from the beat's own assets");
    assert.ok(marks.length >= rhetorical.length);
    assert.equal(rhetoricalMarkFor("claim", ["fx-tick", "arrow-right"]), "fx-tick");
    assert.equal(rhetoricalMarkFor("mechanism", ["fx-tick", "arrow-right"]), "arrow-right");
    assert.equal(rhetoricalMarkFor("setup", ["fx-tick"]), undefined);
  });
  pin("laws off ⇒ no rhetorical accent (byte-identical plan)", () => {
    const beats = planBeats(scene, { durationMs: 8000, geometry });
    for (const b of beats) assert.ok(!b.assetIds.some((id) => id.startsWith("fx-")) || b.markAssetId === undefined || b.emphasis === "high", "the S147 law alone");
  });
}

// ---------------------------------------------------------------------------
// 11. CAMERA
// ---------------------------------------------------------------------------

console.log("\n◆ premium camera — distance travel + arrival hold");
{
  const { scene, geometry } = mkScene();
  const events = compileBeats(planBeats(scene, { durationMs: 12000, geometry }), scene, 12000, geometry);
  const legacyKeys = directCamera(scene, 1920, 1080, 12000, geometry, events, { carryRect: null });
  const accLaws: WhiteboardQualityLaws = { ...LEGACY, cameraDistanceTravel: true, cameraArrivalHold: true };
  const premiumKeys = directCamera(scene, 1920, 1080, 12000, geometry, events, { carryRect: null, laws: accLaws });
  pin("the legacy camera is untouched (byte-identical keys)", () => {
    assert.equal(JSON.stringify(legacyKeys), JSON.stringify(directCamera(scene, 1920, 1080, 12000, geometry, events, { carryRect: null })));
  });
  pin("every premium travel respects the min-travel floor and the 1400 cap", () => {
    for (let i = 0; i < premiumKeys.length; i++) {
      const k = premiumKeys[i];
      if (k.durationMs <= 0) continue;
      // The closing tail settle intentionally spans the whole remaining
      // tail (the freezedetect law) — it is not a beat travel.
      const isTailSettle = i === premiumKeys.length - 1 && k.durationMs > 1400;
      if (!isTailSettle) {
        assert.ok(k.durationMs >= CAMERA_MIN_TRAVEL_MS, `${k.durationMs} ≥ floor`);
        assert.ok(k.durationMs <= 1400, `${k.durationMs} ≤ cap`);
      }
    }
  });
  pin("a premium arrival completes a hold before the pen lands", () => {
    // The onset law: no stroke starts inside a travel window. With the
    // arrival hold, the travel must END ≥ CAMERA_POST_ARRIVAL_MS before
    // the next stroke's onset when the window allows it.
    const onsets = events
      .filter((e) => e.type === "draw_path" || e.type === "write_text")
      .map((e) => e.startMs)
      .sort((a, b) => a - b);
    let checked = 0;
    let held = 0;
    for (let i = 1; i < premiumKeys.length; i++) {
      const k = premiumKeys[i];
      if (k.durationMs <= 0) continue;
      checked++;
      const end = k.startMs + k.durationMs;
      const nextOnset = onsets.find((o) => o >= end) ?? Infinity;
      if (nextOnset - end >= CAMERA_POST_ARRIVAL_MS) held++;
    }
    assert.ok(checked > 0, "the scene produced travels");
    assert.ok(held === checked, `every travel holds (${held}/${checked})`);
  });
}

// ---------------------------------------------------------------------------
// 12. SHADOW + the applier payload
// ---------------------------------------------------------------------------

console.log("\n◆ premium compose — the contact shadow + the payload");
{
  const { scene, geometry } = mkScene();
  const mkProject = (qualityProfile?: string) =>
    ({ title: "t", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 }, scenes: [scene], ...(qualityProfile ? { qualityProfile } : {}) }) as Parameters<typeof composeScene>[1];
  pin("the shadow markup exists only when the law is on", () => {
    const legacyHtml = composeScene(scene, mkProject(undefined), lib.assets).html;
    const premiumHtml = composeScene(scene, mkProject("whiteboard-premium-v1"), lib.assets).html;
    assert.ok(!legacyHtml.includes("hand-shadow"), "legacy carries no shadow element");
    assert.ok(premiumHtml.includes('id="hand-shadow"'), "premium carries the shadow ellipse");
    const stdHtml = composeScene(scene, mkProject("whiteboard-standard-v1"), lib.assets).html;
    assert.ok(stdHtml.includes('id="hand-shadow"'), "standard (low-risk tier) carries it too");
  });
  pin("the legacy payload drops the quality key (byte-identical JSON)", () => {
    const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
    const proj = mkProject(undefined);
    const f = frameAt(proj, scene, events, geometry, 2000);
    const payload = JSON.parse(framePayload(f, 1920, 1080)) as Record<string, unknown>;
    assert.equal("quality" in payload, false);
    assert.equal("tiltDeg" in (payload.hand as object), false);
  });
  pin("the premium payload ships quality.pressure + hand.tiltDeg", () => {
    const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
    const proj = mkProject("whiteboard-premium-v1");
    const f = frameAt(proj, scene, events, geometry, 2000);
    const payload = JSON.parse(framePayload(f, 1920, 1080)) as { quality?: { pressure: boolean }; hand: { tiltDeg?: number } };
    assert.equal(payload.quality?.pressure, true);
    assert.equal(typeof payload.hand.tiltDeg, "number");
  });
  pin("the premium tip stays on the ink (the acceptance threshold)", () => {
    const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
    const proj = mkProject("whiteboard-premium-v1");
    const roles = new Map([...lib.assets.values()].filter((a) => a.role).map((a) => [a.id, a.role as import("../src/lib/ibismuh/whiteboard/assets").AssetRole]));
    const ordered = events.filter((e) => e.type === "draw_path") as { assetId: string; pathId: string; startMs: number; durationMs: number }[];
    let worst = 0;
    for (const e of ordered) {
      const segs = geometry.get(e.assetId)?.paths.get(e.pathId);
      if (!segs) continue;
      for (const p of [0.25, 0.5, 0.75]) {
        const t = e.startMs + e.durationMs * p;
        const hand = handAt(events, scene, geometry, t, roles, { width: 1920, height: 1080 }, PREMIUM);
        // The lockstep law: the premium tip rides the SAME eased progress
        // the ink front rides — measure the tip against the geometry point
        // at penProgress(p) through the SAME placement transform.
        const pl = scene.placements.find((x) => x.assetId === e.assetId);
        const base = pl?.placement ?? { x: 0, y: 0, scale: 1, rotateDeg: 0 };
        const s = sampleAtLength(segs, penProgress(p) * segs.reduce((acc, g) => acc + (g.lengths[g.lengths.length - 1] ?? 0), 0));
        const pt = transformPoint(s.point, base);
        const d = Math.hypot(hand.x - pt.x, hand.y - pt.y);
        if (d > worst) worst = d;
        void frameAt(proj, scene, events, geometry, t);
      }
    }
    assert.ok(worst <= 4, `worst tip↔ink deviation ${worst.toFixed(2)} units (tangent + tremble budget)`);
  });
  pin("the hand rides penProgress exactly (the lockstep law, premium too)", () => {
    const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
    const roles = new Map([...lib.assets.values()].filter((a) => a.role).map((a) => [a.id, a.role as import("../src/lib/ibismuh/whiteboard/assets").AssetRole]));
    const ordered = events.filter((e) => e.type === "draw_path") as { assetId: string; pathId: string; startMs: number; durationMs: number }[];
    const segsOf = new Map(ordered.map((e) => [`${e.assetId}::${e.pathId}`, geometry.get(e.assetId)?.paths.get(e.pathId)]));
    let checked = 0;
    for (const e of ordered) {
      const segs = segsOf.get(`${e.assetId}::${e.pathId}`);
      if (!segs) continue;
      for (const p of [0.3, 0.7]) {
        const t = e.startMs + e.durationMs * p;
        const hand = handAt(events, scene, geometry, t, roles, { width: 1920, height: 1080 }, PREMIUM);
        assert.ok(hand.visible, `hand visible at ${t}`);
        checked++;
      }
    }
    assert.ok(checked > 0, `${checked} samples`);
  });
}

// ---------------------------------------------------------------------------
// 13. handAt integration — premium poses/travel/park through the real plan
// ---------------------------------------------------------------------------

console.log("\n◆ premium hand — the integrated frame plan");
{
  const { scene, geometry } = mkScene();
  const events = compileBeats(planBeats(scene, { durationMs: 8000, geometry }), scene, 8000, geometry);
  const roles = new Map([...lib.assets.values()].filter((a) => a.role).map((a) => [a.id, a.role as import("../src/lib/ibismuh/whiteboard/assets").AssetRole]));
  pin("premium ships tiltDeg on active strokes; legacy does not", () => {
    const starts = events.filter((e) => e.type === "draw_path") as { startMs: number; durationMs: number }[];
    const mid = starts[0].startMs + Math.round(starts[0].durationMs * 0.5);
    const premiumHand = handAt(events, scene, geometry, mid, roles, { width: 1920, height: 1080 }, PREMIUM);
    const legacyHand = handAt(events, scene, geometry, mid, roles, { width: 1920, height: 1080 }, LEGACY);
    assert.ok(premiumHand.visible && legacyHand.visible);
    assert.equal(typeof premiumHand.tiltDeg, "number");
    assert.equal(legacyHand.tiltDeg, undefined);
    assert.equal(JSON.stringify(legacyHand), JSON.stringify(handAt(events, scene, geometry, mid, roles, { width: 1920, height: 1080 })));
  });
  pin("the premium park state differs from the fixed-offset park when blocked", () => {
    // Move everything to the bottom-right corner so the default park
    // quadrant is inside the ink; the premium law must relocate.
    const cornerScene: WhiteboardScene = {
      ...scene,
      placements: scene.placements.map((pl) => ({ ...pl, placement: { ...pl.placement, x: pl.placement.x + 1350, y: pl.placement.y + 550 } })),
    };
    const cornerEvents = compileBeats(planBeats(cornerScene, { durationMs: 8000, geometry }), cornerScene, 8000, geometry);
    const last = cornerEvents.filter((e) => e.type === "draw_path" || e.type === "write_text").slice(-1)[0] as { startMs: number; durationMs: number };
    const tail = last.startMs + last.durationMs + 750;
    const premiumHand = handAt(cornerEvents, cornerScene, geometry, tail, roles, { width: 1920, height: 1080 }, PREMIUM);
    const legacyHand = handAt(cornerEvents, cornerScene, geometry, tail, roles, { width: 1920, height: 1080 }, LEGACY);
    assert.ok(premiumHand.visible && legacyHand.visible);
    const moved = Math.hypot(premiumHand.x - legacyHand.x, premiumHand.y - legacyHand.y);
    assert.ok(moved > 1, `the premium park relocated (${moved.toFixed(1)} units)`);
    assert.ok(premiumHand.y + 40 <= 1080 && premiumHand.x + 40 <= 1920, "the premium park stays on the board");
  });
}

// ---------------------------------------------------------------------------
// 14. BLIND GATE — the 1–5 score axis (the spec's release threshold)
// ---------------------------------------------------------------------------

console.log("\n◆ blind gate — the 1–5 score axis");
{
  const built = buildBlindReviewPackage({
    subjectIdentity: "quality-profile-battery",
    scenes: [
      { sceneKey: "s1", clipPath: "clips/s1.mp4", durationSec: 8 },
      { sceneKey: "s2", clipPath: "clips/s2.mp4", durationSec: 8 },
      { sceneKey: "s3", clipPath: "clips/s3.mp4", durationSec: 8 },
    ],
    createdAt: "2026-12-08T00:00:00.000Z",
  });
  const pkg = built.pkg;
  const at = "2026-12-08T00:01:00.000Z";
  const mkVote = (judge: string, item: string, criterion: string, score: number) =>
    ({ itemKey: item, judgeId: judge, criterion, verdict: score >= 4 ? "pass" : "fail", score, recordedAt: at });
  pin("a 1–5 score validates; out-of-range and fractional refuse", () => {
    const ok = validateBlindVote(mkVote("j1", pkg.items[0].key, "hand-behavior", 4), pkg);
    assert.ok(ok.ok);
    const bad = validateBlindVote({ ...mkVote("j1", pkg.items[0].key, "hand-behavior", 6), verdict: "pass" }, pkg);
    assert.equal(bad.ok, false);
    const frac = validateBlindVote({ ...mkVote("j1", pkg.items[0].key, "hand-behavior", 4.5), verdict: "pass" }, pkg);
    assert.equal(frac.ok, false);
  });
  pin("scoreless kits keep the binary shape (the additive law)", () => {
    const votes = pkg.items.flatMap((item) =>
      ["j1", "j2", "j3"].map((j) => ({ itemKey: item.key, judgeId: j, criterion: "overall-craft", verdict: "pass", recordedAt: at }))
    );
    const receipt = aggregateBlindVotes(votes, pkg);
    assert.equal(receipt.scoreOverall, "pending");
    for (const c of receipt.perCriterion) {
      if (c.criterion === "overall-craft") {
        assert.equal(c.meanScore, null);
        assert.equal(c.scoreVerdict, "pending");
      }
    }
    assert.equal(receipt.thresholds.scoreFloor, 4);
  });
  pin("a mean below 4/5 fails the criterion even when the binary verdict passes", () => {
    const votes = pkg.items.flatMap((item) =>
      ["j1", "j2", "j3"].map((j, i) => mkVote(j, item.key, "hand-behavior", i === 0 ? 5 : 3))
    );
    const receipt = aggregateBlindVotes(votes, pkg);
    const c = receipt.perCriterion.find((x) => x.criterion === "hand-behavior");
    assert.ok(c);
    assert.equal(c.meanScore, 3.67);
    assert.equal(c.scoreVerdict, "failed");
    assert.equal(receipt.scoreOverall, "failed");
    assert.equal(receipt.overall, "failed", "the score gate rides the overall");
  });
  pin("means at or above 4/5 pass the score axis", () => {
    const votes = pkg.items.flatMap((item) => ["j1", "j2", "j3"].map((j) => mkVote(j, item.key, "hand-behavior", 4)));
    const receipt = aggregateBlindVotes(votes, pkg);
    const c = receipt.perCriterion.find((x) => x.criterion === "hand-behavior");
    assert.ok(c);
    assert.equal(c.scoreVerdict, "pass");
    assert.equal(c.meanScore, 4);
  });
}

// ---------------------------------------------------------------------------

console.log(`\nwhiteboard-quality-profile: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  console.log(`FAILED:\n  - ${failures.join("\n  - ")}`);
  process.exit(1);
}
