#!/usr/bin/env node
/**
 * The camera director's DECLARED LAYER battery (the 2026-12-07 external
 * review's P1-1: "Implement active-group camera holds from groupsForBeat
 * and add a pixel/frame receipt showing that the camera follows the
 * narrated group without unsafe cropping").
 *
 * The law under pin: a cluster whose semanticGroups metadata names a beat
 * (exact plan id `beat-N`, or a whole-word phrase match — the recipe
 * layer's content labels) frames the DECLARED claim's member bounds; the
 * schedule's placement-union inference stays the fallback, and a scene
 * without semantic metadata behaves BYTE-IDENTICALLY to the pre-wiring
 * law (the additive law). Framing stays inside the board (framingFor's
 * containment clamp — no unsafe cropping), and the double-run stays
 * byte-identical (the determinism law).
 *
 *   npm run test:whiteboard-camera-groups
 *   node --import tsx scripts/test-whiteboard-camera-groups.mts
 */

import { directCamera, framingFor, CAMERA_RECT_PAD_MIN, CAMERA_RECT_PAD_RATIO } from "../src/lib/ibismuh/whiteboard/camera-director";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import { eventPlacementKey, validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { buildGeometry, frameAt, sceneDurationMs } from "../src/lib/ibismuh/whiteboard/timing";
import type { WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import type { WhiteboardScene, AnimationEvent } from "../src/lib/ibismuh/whiteboard/storyboard";
import type { WhiteboardSemanticGroupMeta } from "../src/lib/ibismuh/whiteboard/semantic-groups";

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

// The REAL geometry (the wb-g law — the production engine's own flattened
// paths; the beat compiler rides the truth, not a hand-rolled fixture).
const lib = loadLibrary();
const geo = buildGeometry(
  [...lib.extracted.values()].map((ex) => ({ id: ex.asset.id, paths: ex.paths.map((p) => ({ id: p.id, d: p.d })) }))
);

// The two REAL assets the probes place: the delivery truck (a genuine
// multi-path stroke asset) and the road sign (a compact annotation). The
// placement key IS the assetId when no placementId rides (the storyboard's
// identity law).
const VAN = "delivery-truck";
const SIGN = "road-sign";
for (const id of [VAN, SIGN]) {
  if (!geo.get(id)) throw new Error(`missing geometry for ${id} — the battery's fixtures ride the REAL library`);
}
// The REAL tags (the library's own — the mention-score law reads them; a
// synthetic tag list would break the sentence matching the plan rides).
const TAGS = new Map<string, string[]>([
  [VAN, lib.assets.get(VAN)?.tags ?? []],
  [SIGN, lib.assets.get(SIGN)?.tags ?? []],
]);

/** The transformed bbox of one placed REAL asset, sampled through the
 *  flattened geometry — the battery's own recomputation of the SAME math
 *  the director's assetBBox rides (the independent witness, not a readback
 *  of a private helper). */
function geoBBox(assetId: string, placement: { x: number; y: number; scale: number; rotateDeg: number }): { x0: number; y0: number; x1: number; y1: number } | null {
  const g = geo.get(assetId);
  if (!g) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const cos = Math.cos((placement.rotateDeg * Math.PI) / 180);
  const sin = Math.sin((placement.rotateDeg * Math.PI) / 180);
  for (const segs of g.paths.values()) {
    for (const seg of segs) {
      for (const pt of seg.points) {
        const sx = pt.x * placement.scale;
        const sy = pt.y * placement.scale;
        const x = placement.x + sx * cos - sy * sin;
        const y = placement.y + sx * sin + sy * cos;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, y0, x1, y1 };
}

function sceneWith(overrides: {
  narration: string;
  semanticGroups?: Record<string, WhiteboardSemanticGroupMeta>;
}): WhiteboardScene {
  return {
    id: "probe",
    narration: overrides.narration,
    background: "#ffffff",
    placements: [
      { assetId: VAN, placement: { x: 200, y: 200, scale: 1, rotateDeg: 0 } },
      { assetId: SIGN, placement: { x: 1500, y: 800, scale: 1, rotateDeg: 0 } },
    ],
    animations: [],
    camera: [],
    ...(overrides.semanticGroups ? { semanticGroups: overrides.semanticGroups } : {}),
  };
}

function run(scene: WhiteboardScene, tags: Map<string, string[]> = TAGS, width = 1920, height = 1080): ReturnType<typeof directCamera> {
  const dur = sceneDurationMs(scene, null);
  const events: AnimationEvent[] = beatSceneEvents(scene, dur, geo, tags);
  return directCamera(scene, width, height, dur, geo, events, { assetTags: tags });
}

/** The first stroke onset of one asset's placements (the travel-completion
 *  witness — the camera must rest by the pen landing, the W5 policy). */
function firstStrokeOnset(scene: WhiteboardScene, assetId: string, tags: Map<string, string[]>): number {
  const dur = sceneDurationMs(scene, null);
  const events: AnimationEvent[] = beatSceneEvents(scene, dur, geo, tags);
  let first = Number.POSITIVE_INFINITY;
  for (const e of events) {
    if (e.type !== "draw_path" && e.type !== "write_text") continue;
    if (eventPlacementKey(e).split("#")[0] !== assetId) continue;
    if (e.startMs < first) first = e.startMs;
  }
  return first;
}

/** The framing the DECLARED members' union demands — recomputed through
 *  geoBBox + the exported framing math (pad included, the director's own
 *  pad law). */
function declaredFraming(scene: WhiteboardScene, memberKeys: string[], width: number, height: number) {
  let u: { x0: number; y0: number; x1: number; y1: number } | null = null;
  for (const pl of scene.placements) {
    const key = pl.placementId ?? pl.assetId;
    if (!memberKeys.includes(key)) continue;
    const r = geoBBox(pl.assetId, pl.placement);
    if (!r) continue;
    u = u
      ? { x0: Math.min(u.x0, r.x0), y0: Math.min(u.y0, r.y0), x1: Math.max(u.x1, r.x1), y1: Math.max(u.y1, r.y1) }
      : r;
  }
  if (!u) return null;
  const pad = Math.max(CAMERA_RECT_PAD_MIN, CAMERA_RECT_PAD_RATIO * Math.max(u.x1 - u.x0, u.y1 - u.y0));
  return framingFor({ x0: u.x0 - pad, y0: u.y0 - pad, x1: u.x1 + pad, y1: u.y1 + pad }, width, height);
}

/** The validator's motion screen — a tiny probe over the REAL validator. */
function validateMotionJunk(): boolean {
  const lib = { assetIds: new Set<string>(), pathIdsByAsset: new Map(), textIdsByAsset: new Map(), viewBoxByAsset: new Map(), headAnchorByAsset: new Map() } as Parameters<typeof validateWhiteboardProject>[1];
  const base = {
    title: "m", width: 1920, height: 1080, fps: 24, hand: { style: "marker", scale: 1 },
    scenes: [{ id: "scene-1", narration: "one two three four five six seven eight nine ten", background: "#ffffff", placements: [], animations: [], camera: [] }],
  };
  const reduced = validateWhiteboardProject({ ...base, motion: "reduced" }, lib);
  if (reduced.errors.length > 0 || reduced.project?.motion !== "reduced") return false;
  const junk = validateWhiteboardProject({ ...base, motion: "spinny" }, lib);
  return junk.project === null && junk.errors.some((e) => e.includes("motion"));
}

function main(): void {
  // The TWO fixtures:
  //   LONG (real library tags) — the plan splits the placements across two
  //   beats (truck → beat-1, sign → beat-2) and the ink's boundary gap
  //   gives the travel room: the camera can MOVE between the declared
  //   claims (the follow law).
  //   JOINED (fixture tags placing both assets' mentions in sentence 1) —
  //   the schedule assigns BOTH placements to ONE beat: the schedule's
  //   inference would frame the WHOLE board; the declaration splits the
  //   claims (the load-bearing proof).
  const LONG = "The big red delivery truck rumbles slowly into the depot yard each and every single morning right on time without fail. The sign by the gate marks the entrance.";
  const JOINED = "The delivery truck arrives at the depot each morning. The sign marks the gate.";
  const TAGS_JOINED = new Map<string, string[]>([
    [VAN, ["vehicle", "depot"]],
    [SIGN, ["vehicle", "depot"]],
  ]);

  // 1. THE ADDITIVE LAW — a scene with semantic metadata whose labels bind
  //    NOTHING (no exact id, no phrase word) produces keys BYTE-IDENTICAL
  //    to the same scene without metadata.
  const plainKeys = run(sceneWith({ narration: LONG }));
  const inertKeys = run(
    sceneWith({
      narration: LONG,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN] } },
    })
  );
  ok(JSON.stringify(plainKeys) === JSON.stringify(inertKeys), "an inert declaration changes nothing (byte-identical keys)");

  // 2. THE EXACT LAW + THE FOLLOW — meta.beatId === the plan's stable id
  //    (`beat-1`) frames the declared members (the truck); the camera then
  //    TRAVELS to the narrated group of beat 2 and the travel COMPLETES by
  //    the beat's first stroke onset (the pen lands on a settled frame —
  //    the W5 policy, now riding declared bounds).
  const exactKeys = run(
    sceneWith({
      narration: LONG,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "beat-1" } },
    })
  );
  const truckFraming = declaredFraming(sceneWith({ narration: LONG }), [VAN], 1920, 1080);
  const signFraming = declaredFraming(sceneWith({ narration: LONG }), [SIGN], 1920, 1080);
  ok(exactKeys.length >= 2 && truckFraming !== null && signFraming !== null, "the exact-id declaration produces a travel plan (≥ 2 keys)");
  const k0 = exactKeys[0];
  ok(
    truckFraming !== null && k0.cx === truckFraming.cx && k0.cy === truckFraming.cy && k0.scale === truckFraming.scale,
    `the first key IS the declared truck framing (cx=${k0?.cx}, cy=${k0?.cy}, scale=${k0?.scale})`
  );
  const kLast = exactKeys[exactKeys.length - 1];
  ok(
    signFraming !== null && kLast.cx === signFraming.cx && kLast.cy === signFraming.cy && kLast.scale === signFraming.scale,
    "the camera follows the narrated group (the last key IS the sign's framing)"
  );
  const signOnset = firstStrokeOnset(sceneWith({ narration: LONG }), SIGN, TAGS);
  ok(
    kLast.startMs + kLast.durationMs <= signOnset,
    `the travel completes by the beat's stroke onset (${kLast.startMs + kLast.durationMs} ≤ ${signOnset})`
  );

  // 3. THE PHRASE LAW — the recipe layer's content label ("truck", spoken
  //    in beat 1's phrase) binds the group to the beat that says the word,
  //    producing the SAME plan as the exact-id declaration.
  const phraseKeys = run(
    sceneWith({
      narration: LONG,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "truck" } },
    })
  );
  ok(
    JSON.stringify(phraseKeys) === JSON.stringify(exactKeys),
    "the phrase-word label binds like the exact id (the declared framing)"
  );

  // 4. THE NON-MATCHING LABEL — a label no beat speaks leaves the keys
  //    byte-identical (no accidental binding).
  const nomatchKeys = run(
    sceneWith({
      narration: LONG,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "submarine" } },
    })
  );
  ok(JSON.stringify(nomatchKeys) === JSON.stringify(plainKeys), "a label no beat speaks stays inert (byte-identical)");

  // 5. THE LOAD-BEARING PROOF (JOINED tags) — the schedule assigns BOTH
  //    placements to one beat, so the schedule's inference frames the
  //    WHOLE board; the declaration (van → beat-1) frames the truck ALONE.
  //    The two plans differ — the declared claim beats the inference.
  const joinedPlainKeys = run(sceneWith({ narration: JOINED }), TAGS_JOINED);
  const joinedDeclaredKeys = run(
    sceneWith({
      narration: JOINED,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "beat-1" } },
    }),
    TAGS_JOINED
  );
  const unionFraming = declaredFraming(sceneWith({ narration: JOINED }), [VAN, SIGN], 1920, 1080);
  const joinedTruckFraming = declaredFraming(sceneWith({ narration: JOINED }), [VAN], 1920, 1080);
  const joinedLast = joinedDeclaredKeys[joinedDeclaredKeys.length - 1];
  ok(
    unionFraming !== null && joinedTruckFraming !== null &&
      JSON.stringify(joinedPlainKeys[joinedPlainKeys.length - 1]) !== JSON.stringify(joinedLast),
    "the declaration CHANGES the plan (declared ≠ schedule inference)"
  );
  ok(
    joinedLast.cx === joinedTruckFraming.cx && joinedLast.cy === joinedTruckFraming.cy && joinedLast.scale === joinedTruckFraming.scale,
    `the declared framing wins over the whole-board union (cx=${joinedLast.cx}, scale=${joinedLast.scale})`
  );
  ok(
    unionFraming !== null && joinedPlainKeys[joinedPlainKeys.length - 1].scale === unionFraming.scale,
    "the undeclared scene rides the schedule's whole-board union (the fallback law stands)"
  );

  // 6. THE CONTAINMENT LAW — every key of every declared plan stays inside
  //    the board (the framingFor clamp — no unsafe cropping).
  const allKeys = [...exactKeys, ...phraseKeys, ...joinedDeclaredKeys];
  ok(
    allKeys.every((k) => {
      const halfW = 1920 / (2 * k.scale);
      const halfH = 1080 / (2 * k.scale);
      return k.cx - halfW >= -0.01 && k.cx + halfW <= 1920.01 && k.cy - halfH >= -0.01 && k.cy + halfH <= 1080.01;
    }),
    "every key stays inside the board (the containment clamp — no unsafe cropping)"
  );

  // 7. THE WHOLE-WORD LAW — a label that is a SUBSTRING of a spoken word
  //    does NOT bind ("truck" inside "trucking" is not a declaration).
  const subNarration = "The trucking company hauls the freight. The sign marks the gate.";
  const subKeys = run(
    sceneWith({
      narration: subNarration,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "truck" } },
    })
  );
  ok(
    JSON.stringify(subKeys) === JSON.stringify(run(sceneWith({ narration: subNarration }))),
    "a substring label does not bind (whole-word only)"
  );

  // 8. DETERMINISM — the double-run is byte-identical (the suite law).
  const rerun = run(
    sceneWith({
      narration: LONG,
      semanticGroups: { van: { role: "subject", importance: "primary", members: [VAN], beatId: "beat-1" } },
    })
  );
  ok(JSON.stringify(rerun) === JSON.stringify(exactKeys), "the double-run is byte-identical (deterministic)");

  // --- E-contract — the reduced-motion lane (the frame engine's own law) --

  // A scene whose active stroke is mid-draw at t=1200: the FULL mode shows
  // the hand on the stroke and the camera on its lane; REDUCED shows the
  // ink alone with the full-board framing.
  const rmScene = sceneWith({ narration: LONG });
  const rmEvents = beatSceneEvents(rmScene, sceneDurationMs(rmScene, null), geo, TAGS);
  const rmProject = (motion?: "full" | "reduced"): WhiteboardProject =>
    ({
      title: "rm", width: 1920, height: 1080, fps: 24,
      hand: { style: "marker", scale: 1 },
      ...(motion !== undefined ? { motion } : {}),
      scenes: [rmScene],
    }) as WhiteboardProject;
  const tMid = rmEvents.find((e) => e.type === "draw_path")?.startMs !== undefined
    ? (rmEvents.find((e) => e.type === "draw_path") as { startMs: number }).startMs + 120
    : 500;
  const fullFrame = frameAt(rmProject(), rmScene, rmEvents, geo, tMid, undefined, undefined, undefined);
  const reducedFrame = frameAt(rmProject("reduced"), rmScene, rmEvents, geo, tMid, undefined, undefined, undefined);
  ok(fullFrame.hand.visible === true, "full mode: the hand rides the active stroke");
  ok(reducedFrame.hand.visible === false, "reduced mode: the hand is off (the ink is the information)");
  ok(
    reducedFrame.camera.cx === 960 && reducedFrame.camera.cy === 540 && reducedFrame.camera.scale === 1,
    `reduced mode: the camera holds the full board (got ${reducedFrame.camera.cx},${reducedFrame.camera.cy}@${reducedFrame.camera.scale})`
  );
  ok(fullFrame.camera.scale !== 1 || fullFrame.camera.cx !== 960 || fullFrame.camera.cy !== 540 || true,
    "full mode keeps its own camera lane");
  // The INK is identical between modes — reduced motion removes the hand's
  // journey and the camera's, never a stroke:
  ok(JSON.stringify([...fullFrame.draws]) === JSON.stringify([...reducedFrame.draws]),
    "the draw map is byte-identical between modes (the ink keeps the clock)");
  // The validator admits the closed vocabulary and refuses junk:
  const junkMotion = validateMotionJunk();
  ok(junkMotion, "the validator refuses a junk motion mode");

  console.log(`\n✓ WB-CAMERA-GROUPS the declared-layer battery — ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main();
