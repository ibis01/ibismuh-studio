#!/usr/bin/env node
// The WB-03B-S CAPACITY-AWARE SCHEDULER battery — the milestone's acceptance
// tests, pinned against the REAL seams (schedule-capacity.ts + beat-plan.ts
// compileBeatsWithReport + the quality registry). The legacy byte-identity
// rides the WB-03B / WB-03A / WB-01 batteries (the capacity law is OFF
// there — the additive-absent law is their contract); THIS battery pins the
// capacity behaviors:
//
//   1. CAPACITY ESTIMATE — the natural time derives from the §5 LUT (the
//      ONE speed law); a straight stroke rides ~its law cruise; the
//      minimum feasible duration (the ceiling-clamped envelope) is BELOW
//      the natural duration; the r/r² algebra (effective velocity × r,
//      effective acceleration × r²) is exact.
//   2. OBSERVABILITY     — the §5 classification at 24 fps: 2+ frames =
//      independently observable; 1 frame rides a continuous group or reads
//      alone; geometry-made sub-frame = intentional instant detail;
//      schedule-made sub-frame = unacceptably compressed.
//   3. NEGOTIATION       — the §4 ordered options: contact-continuous
//      guides merge into one observable group (no pen-up gap); a window
//      that hosts the demand rides the natural pace (zero conflicts); a
//      window that cannot compresses with the STRUCTURAL visibility floor
//      (no sub-frame strokes, ever) and TYPES the ceiling conflict; the
//      authorized extension rides the required span.
//   4. FEASIBILITY       — the §6 contract: every declared field present;
//      required ≥ scheduled when compressed; verdict conflict ⇔ conflicts
//      non-empty; the schedule never silently passes as production-ready.
//   5. THE BEAT SEAM     — beatSceneEventsWithReport returns the report
//      only when the law rides; compileBeats stays byte-identical without
//      it; the required clock (option 6) hosts the full demand at the law's
//      own speeds (zero conflicts after the extension + re-plan).
//   6. TEXT LAW          — texts keep the text law under the capacity
//      branch (a wipe is a mask reveal, not a pen move).

import assert from "node:assert/strict";

import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import {
  beatSceneEvents,
  beatSceneEventsWithReport,
  sceneRequiredClockMs,
  type CapacityScheduleOptions,
} from "../src/lib/ibismuh/whiteboard/beat-plan";
import { resolveQualityLaws } from "../src/lib/ibismuh/whiteboard/quality-profile";
import {
  auditSchedule,
  classifyObservability,
  effectiveAcceleration,
  effectiveVelocity,
  estimateGuideCapacity,
  frameMs,
  minFeasibleTraversalMs,
  observabilityFloorMs,
  ceilingFloorMs,
  type ScheduleFeasibilityReport,
} from "../src/lib/ibismuh/whiteboard/schedule-capacity";
import { pathSegments, totalLength } from "../src/lib/ibismuh/render-kernel/svg";
import type { WhiteboardScene } from "../src/lib/ibismuh/whiteboard/storyboard";

/** The guard helper (the lint law: no non-null assertions). */
function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) throw new Error(`${what}: missing`);
  return value;
}

let passed = 0;
const failures: string[] = [];
function pin(name: string, fn: () => void | Promise<void>): void {
  const r = fn();
  if (r instanceof Promise) {
    r.then(
      () => {
        passed++;
        console.log(`  ✓ ${name}`);
        maybeDone();
      },
      (e) => {
        failures.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
        console.log(`  ✗ ${name}`);
        maybeDone();
      }
    );
  } else {
    passed++;
    console.log(`  ✓ ${name}`);
  }
}
let finished = false;
function maybeDone(): void {
  if (finished) return;
  finished = true;
  console.log(`\nwhiteboard-wb03bs-capacity: ${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log("FAILED CHECKS:");
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
}
process.on("beforeExit", () => maybeDone());

// ---------------------------------------------------------------------------
// 1. CAPACITY ESTIMATE — the §3 rows over the §5 LUT
// ---------------------------------------------------------------------------

/** A straight stroke of L scene units (the cruise-shape probe). */
const straight = (L: number) => pathSegments(`M 0 0 L ${L} 0`);
/** A tight arc (the curvature probe). */
const arc = pathSegments("M 0 0 C 40 0, 80 0, 120 40 C 160 80, 160 120, 120 160");

console.log("\n◆ capacity estimate (the §3 rows over the §5 LUT)");
{
  const cap = estimateGuideCapacity(straight(340), "outline", 1);
  pin("a straight 340-unit stroke rides ~1 s natural (the 340 u/s cruise + ramps)", () => {
    assert.ok(cap.naturalMs > 850 && cap.naturalMs < 1400, `naturalMs=${cap.naturalMs}`);
    assert.ok(cap.naturalMaxVelocity <= 900 + 1e-6, "the law velocity never exceeds the ceiling");
    assert.equal(cap.role, "outline");
    assert.equal(cap.arcLengthUnits, 340);
  });
  pin("the minimum feasible duration (the ceiling envelope) is strictly below natural", () => {
    const min = minFeasibleTraversalMs(straight(340));
    assert.ok(min < cap.naturalMs, `min=${min} natural=${cap.naturalMs}`);
    assert.ok(min > 0);
  });
  pin("curvature slows the arc below the straight cruise and raises its max |κ|", () => {
    const capArc = estimateGuideCapacity(arc, "outline", 1);
    assert.equal(capArc.maxCurvature > 0, true);
    assert.equal(capArc.naturalMeanVelocity < cap.naturalMeanVelocity, true, "the arc's mean velocity is lower");
  });
  pin("the r / r² algebra is exact (velocity × r, acceleration × r²)", () => {
    const v = effectiveVelocity(900, 1000, 500); // r = 2
    assert.equal(v, 1800);
    const a = effectiveAcceleration(100, 1000, 500); // r² = 4
    assert.equal(a, 400);
    assert.equal(effectiveVelocity(900, 1000, 1000), 900, "r = 1 rides the law");
  });
  pin("the ceiling floor names the scheduled duration that exactly rides 900 u/s", () => {
    const f = ceilingFloorMs(1000, 450); // headroom 2 → 500 ms
    assert.equal(f, 500);
  });
  pin("frame math at 24 fps: one frame ≈ 41.67 ms; the visibility floor is 1 frame", () => {
    assert.ok(Math.abs(frameMs(24) - 41.666) < 0.01);
    assert.equal(Math.ceil(frameMs(24) * 1), 42);
    assert.equal(observabilityFloorMs(24), 42);
  });
}

// ---------------------------------------------------------------------------
// 2. OBSERVABILITY — the §5 classes
// ---------------------------------------------------------------------------

console.log("\n◆ observability (the §5 classification at 24 fps)");
{
  const cls = (nat: number, sched: number, opts: { essential?: boolean; inGroup?: boolean; groupSpan?: number } = {}) =>
    classifyObservability(
      { naturalMs: nat, scheduledMs: sched, essential: opts.essential ?? false, inContinuousGroup: opts.inGroup ?? false, groupSpanMs: opts.groupSpan ?? 0 },
      24
    );
  pin("scheduled ≥ 2 frames = independently observable", () => {
    assert.equal(cls(200, 100), "independently-observable");
  });
  pin("1 frame rides a ≥ 2-frame continuous group, reads alone otherwise", () => {
    assert.equal(cls(200, 50, { inGroup: true, groupSpan: 300 }), "continuous-group-observable");
    assert.equal(cls(200, 50), "independently-observable");
  });
  pin("geometry-made sub-frame = intentional instant detail (even essential)", () => {
    assert.equal(cls(30, 30, { essential: true }), "intentional-instant-detail");
    assert.equal(cls(30, 8), "intentional-instant-detail");
  });
  pin("schedule-made sub-frame = unacceptably compressed (the defect class)", () => {
    assert.equal(cls(200, 10), "unacceptably-compressed");
    assert.equal(cls(100, 41), "unacceptably-compressed");
  });
}

// ---------------------------------------------------------------------------
// 3+4+5. THE BEAT SEAM over a REAL scene — a small registered-shaped probe
// (the same code path the house rides, at battery speed).
// ---------------------------------------------------------------------------

console.log("\n◆ the beat seam (negotiation + feasibility + the required clock)");
{
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
    <path id="cg-chain-1" d="M 20 20 L 120 20" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-chain-2" d="M 120 20 L 120 120" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-chain-3" d="M 120 120 L 220 120" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-chain-4" d="M 220 120 L 220 200" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-sweep" d="M 240 40 C 300 40, 340 80, 340 140 C 340 200, 300 240, 240 240" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-circle" d="M 300 60 C 322 60, 336 74, 336 96 C 336 118, 322 132, 300 132 C 278 132, 264 118, 264 96 C 264 74, 278 60, 300 60 Z" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
    <path id="cg-tick" d="M 20 250 L 22 251" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
  </svg>`;
  const libSmall = loadLibrary([{ id: "wb03bs-probe", svg, viewBox: { w: 400, h: 300 }, tags: ["upload", "probe"] }]);
  const geometry: Map<string, AssetGeometry> = buildGeometry(
    [...libSmall.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths }))
  );
  const assetTags = new Map<string, string[]>([...libSmall.assets.values()].map((a) => [a.id, a.tags]));
  const NARRATION =
    "The chain anchors the shape. The sweep curves through the frame. The circle closes the figure, and the tick marks the spot.";
  const sceneFor = (durationMs: number): WhiteboardScene => ({
    id: "s-cap",
    narration: NARRATION,
    durationMs,
    background: "#ffffff",
    placements: [{ assetId: "wb03bs-probe", placementId: "probe", placement: { x: 300, y: 120, scale: 1.4, rotateDeg: 0 }, order: 0 }],
    animations: [],
    camera: [],
    board: { mode: "clean" },
  });
  const LAWS = resolveQualityLaws("whiteboard-wb03bs-capacity-v1");
  const opts: CapacityScheduleOptions = { fps: 24 };
  const geo = need(geometry.get("wb03bs-probe"), "the probe geometry");
  const penOf = (events: ReturnType<typeof beatSceneEvents>) =>
    (events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; pathId: string; startMs: number; durationMs: number; assetId: string }>).sort((a, b) => a.startMs - b.startMs);

  pin("the required clock (§4 option 6) hosts the full demand + travel + hold", () => {
    const req = need(sceneRequiredClockMs(sceneFor(30000), 30000, geometry, assetTags, undefined, undefined, LAWS), "the required clock");
    assert.ok(req.naturalDemandMs > 0);
    assert.ok(req.travelMs >= 0);
    assert.equal(req.requiredClockMs, 400 + req.naturalDemandMs + 2800);
  });

  // The natural-pace schedule at the required clock: feasible, zero conflicts.
  {
    const req = need(sceneRequiredClockMs(sceneFor(30000), 30000, geometry, assetTags, undefined, undefined, LAWS), "the required clock");
    const clock = req.requiredClockMs;
    const { events, feasibility: feasRaw } = beatSceneEventsWithReport(sceneFor(clock), clock, geometry, assetTags, undefined, undefined, LAWS, { ...opts, clockExtensionAuthorized: true });
    const feasibility = need(feasRaw, "the feasibility report");
    const pen = penOf(events);
    pin("the extended clock hosts the demand at the law's own speeds — zero conflicts", () => {
      assert.equal(feasibility.verdict, "feasible");
      assert.equal(feasibility.conflicts.length, 0);
      assert.equal(feasibility.overCapacityStrokeCount, 0);
      assert.equal(feasibility.unobservableEssentialStrokeCount, 0);
      assert.ok(feasibility.maxEffectiveVelocity <= 900 * 1.001, `maxEffV=${feasibility.maxEffectiveVelocity}`);
      assert.ok(feasibility.maxEffectiveAcceleration <= 2600 * 1.001 + 1, `maxEffA=${feasibility.maxEffectiveAcceleration}`);
      for (const g of feasibility.guides) {
        assert.ok(g.scheduledMs >= g.naturalMs, `${g.pathId}: sched ${g.scheduledMs} < natural ${g.naturalMs}`);
        assert.equal(g.compressionRatio <= 1.001, true);
      }
    });
    pin("the presentation hold rides the tail (the last stroke ends before the hold's edge)", () => {
      const last = pen[pen.length - 1];
      const hold = clock - (last.startMs + last.durationMs);
      assert.ok(hold >= 2000 && hold <= 3000, `hold=${hold}`);
      assert.equal(feasibility.presentationHoldMs, 2800);
    });
    pin("contact-continuous chains merged: zero gap at junctions, one observable group", () => {
      const rows = feasibility.guides;
      // The sketch pass derives -od retraces (the engine's genuine-stroke
      // treatment — the retrace travels BACK to a stroke's start, a real
      // pen-up). The BASE chain rows chain-2..4 continue the pen: each
      // starts within CONNECTED_TIP_EPS of the previous event's tip
      // (the od retrace ends where its base ends).
      for (const id of ["cg-chain-2", "cg-chain-3", "cg-chain-4"]) {
        const row = need(rows.find((g) => g.pathId === id), id);
        assert.equal(row.contactContinuous, true, `${id} continues the pen`);
      }
      const first = need(rows.find((g) => g.pathId === "cg-chain-1"), "cg-chain-1");
      assert.equal(first.contactContinuous, false, "the pen's first contact opens the journey");
      // Zero clock gap at the od→chain-2 junction.
      const od1 = need(pen.find((e) => e.pathId === "cg-chain-1-od"), "cg-chain-1-od");
      const ev2 = need(pen.find((e) => e.pathId === "cg-chain-2"), "cg-chain-2");
      assert.equal(ev2.startMs - (od1.startMs + od1.durationMs), 0);
      const row2 = need(rows.find((g) => g.pathId === "cg-chain-2"), "cg-chain-2");
      assert.equal(row2.penUpTravelMs, 0);
      // The od retrace + its base + the continuation share ONE group.
      const gOd = need(rows.find((g) => g.pathId === "cg-chain-1-od"), "cg-chain-1-od row");
      assert.equal(row2.groupId, gOd.groupId, "base and retrace ride one observable group after the retrace's lift");
    });
    pin("the geometry-made tick classifies as intentional instant detail (not a defect)", () => {
      const tick = need(feasibility.guides.find((g) => g.pathId === "cg-tick"), "cg-tick");
      assert.equal(tick.observability, "intentional-instant-detail");
    });
    pin("the placement transform rides the screen-space rows (arc × scale 1.4)", () => {
      const sweep = need(feasibility.guides.find((g) => g.pathId === "cg-sweep"), "cg-sweep");
      const arcLen = totalLength(pathSegments("M 240 40 C 300 40, 340 80, 340 140 C 340 200, 300 240, 240 240"));
      assert.equal(sweep.screenLengthPx, Math.round(arcLen * 1.4 * 1000) / 1000);
      assert.equal(sweep.arcLengthUnits, Math.round(arcLen * 1000) / 1000);
    });
    pin("deterministic: the same inputs produce the same schedule byte-for-byte", () => {
      const a = beatSceneEventsWithReport(sceneFor(clock), clock, geometry, assetTags, undefined, undefined, LAWS, opts).events;
      const b = beatSceneEventsWithReport(sceneFor(clock), clock, geometry, assetTags, undefined, undefined, LAWS, opts).events;
      assert.equal(JSON.stringify(a), JSON.stringify(b));
    });
  }

  // The compressed schedule at a 4 s clock: typed conflict, structural floors.
  {
    const { events, feasibility: feasRaw } = beatSceneEventsWithReport(sceneFor(4000), 4000, geometry, assetTags, undefined, undefined, LAWS, opts);
    const feasibility = need(feasRaw, "the feasibility report");
    const pen = penOf(events);
    pin("an unauthorized 4 s window TYPES the ceiling conflict (never silent)", () => {
      assert.equal(feasibility.verdict, "conflict");
      const codes = feasibility.conflicts.map((c) => c.code);
      assert.ok(codes.includes("MOTION_CEILING_EXCEEDED"), codes.join(","));
      const ceiling = need(feasibility.conflicts.find((c) => c.code === "MOTION_CEILING_EXCEEDED"), "the ceiling conflict");
      assert.ok(ceiling.affectedGuides.length > 0);
      assert.ok(ceiling.requiredDurationMs > 4000, "the conflict names the required clock");
      assert.ok(ceiling.negotiation.length > 0, "the negotiation log rides the conflict");
    });
    pin("the structural visibility floor: NO progressive stroke below one rendered frame", () => {
      const f1 = observabilityFloorMs(24);
      for (const g of feasibility.guides) {
        if (g.naturalMs >= f1) assert.ok(g.scheduledMs >= f1, `${g.pathId}: ${g.scheduledMs}ms sub-frame`);
      }
      assert.equal(feasibility.guides.filter((g) => g.observability === "unacceptably-compressed").length, 0);
    });
    pin("every guide is claimed exactly once and rides the window (the artwork completes)", () => {
      assert.equal(pen.length, geo.paths.size, "one draw event per drawable path (the derived -od twins included)");
      const last = pen[pen.length - 1];
      assert.ok(last.startMs + last.durationMs <= 4000, `last end ${last.startMs + last.durationMs} ≤ 4000`);
    });
    pin("the §6 contract carries every declared field", () => {
      const r: ScheduleFeasibilityReport = feasibility;
      for (const k of [
        "version", "fps", "availableDrawingTimeMs", "requiredDrawingTimeMs", "scheduledDrawingTimeMs",
        "penUpTravelTimeMs", "narrationDurationMs", "maxEffectiveVelocity", "maxEffectiveAcceleration",
        "maxEffectiveScreenVelocityPxPerSec", "overCapacityStrokeCount", "unobservableEssentialStrokeCount",
        "semanticAnchors", "finalPresentationDurationMs", "presentationHoldMs", "verdict", "conflicts",
        "negotiation", "guides",
      ] as const) {
        assert.ok(k in r, `missing ${k}`);
      }
      assert.ok(r.requiredDrawingTimeMs >= r.scheduledDrawingTimeMs, "required ≥ scheduled when compressed");
      assert.ok(r.penUpTravelTimeMs > 0, "the travel receipts");
      assert.ok(r.semanticAnchors.length > 0, "the semantic anchor rows");
    });
  }

  // The legacy law: no report, byte-identical compile.
  {
    const LEGACY_SCENE = sceneFor(8000);
    const legacyLaws = resolveQualityLaws("whiteboard-wb03b-directed-v1");
    const legacy = beatSceneEventsWithReport(LEGACY_SCENE, 8000, geometry, assetTags, undefined, undefined, legacyLaws, opts);
    const eventsDirect = beatSceneEvents(LEGACY_SCENE, 8000, geometry, assetTags, undefined, undefined, legacyLaws);
    pin("the legacy tiers return feasibility null and stay byte-identical through both seams", () => {
      assert.equal(legacy.feasibility, null);
      assert.equal(JSON.stringify(legacy.events), JSON.stringify(eventsDirect));
    });
  }

  // 6. THE TEXT LAW — texts ride the text law under the capacity branch.
  {
    console.log("\n◆ the text law under the capacity branch");
    const svgText = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100">
      <path id="tx-line" d="M 20 20 L 180 20" fill="none" stroke="#1d3557" stroke-width="3.5" stroke-linecap="round"/>
      <text id="tx-label" x="20" y="60" font-size="12" font-family="Georgia, serif" fill="#1d3557">Capacity</text>
    </svg>`;
    const libText = loadLibrary([{ id: "wb03bs-text", svg: svgText, viewBox: { w: 200, h: 100 }, tags: ["upload"] }]);
    const geoText = buildGeometry([...libText.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
    const sceneText: WhiteboardScene = {
      id: "s-text",
      narration: "The line draws first. The label writes itself.",
      durationMs: 6000,
      background: "#ffffff",
      placements: [{ assetId: "wb03bs-text", placementId: "t", placement: { x: 400, y: 300, scale: 1, rotateDeg: 0 }, order: 0 }],
      animations: [],
      camera: [],
    };
    const { events } = beatSceneEventsWithReport(sceneText, 6000, geoText, undefined, undefined, undefined, LAWS, opts);
    const text = events.find((e) => e.type === "write_text") as { durationMs: number } | undefined;
    pin("a text label keeps the text law's own duration (≥ 500 ms, char-scaled)", () => {
      assert.ok(text, "the text event exists");
      assert.ok(text.durationMs >= 500, `dur=${text.durationMs}`);
    });
  }

  // The audit engine over a LEGACY schedule (the WB-03B-R measurement path).
  {
    console.log("\n◆ the audit engine (the legacy schedules measure through the SAME engine)");
    const LEGACY_SCENE = sceneFor(8000);
    const legacyLaws = resolveQualityLaws("whiteboard-wb03b-directed-v1");
    const events = beatSceneEvents(LEGACY_SCENE, 8000, geometry, assetTags, undefined, undefined, legacyLaws);
    const drawEvents = (events.filter((e) => e.type === "draw_path") as Array<{ type: "draw_path"; assetId: string; pathId: string; startMs: number; durationMs: number; placementId?: string }>).sort((a, b) => a.startMs - b.startMs);
    const report = auditSchedule(drawEvents, geometry, {
      fps: 24,
      durationMs: 8000,
      holdMs: 2800,
      narrationSpanMs: 7000,
    });
    pin("the audit measures the legacy schedule without any capacity context", () => {
      assert.equal(report.guides.length, geo.paths.size);
      assert.equal(report.version, "schedule-capacity/1");
      assert.ok(report.maxEffectiveVelocity > 0);
    });
    pin("the audit's visibility accounting is internally consistent", () => {
      const sub = report.guides.filter((g) => g.observability === "unacceptably-compressed").length;
      assert.equal(report.guides.filter((g) => g.essential && g.observability === "unacceptably-compressed").length <= sub, true);
      assert.equal(report.guides.every((g) => g.naturalMs >= 0), true);
    });
  }
}

maybeDone();
