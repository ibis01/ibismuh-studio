#!/usr/bin/env node
// timeline lanes suite — WB-P2 (the professional multi-track lanes).
//
// The studio's lanes read as TRACKS: one strip per channel the doc actually
// carries, every clip a PROJECTION of the one assembled timeline (the
// single data source — no second model, no copied state). This suite pins
// the projection laws:
//
//   1. THE SHARED WINDOWS — every lane's clip rides the SAME scene windows
//      projectLanes reads; a trim in the video lane is the same trim
//      everywhere (one trim, one truth).
//   2. THE PROJECTIONS — music (doc-level bed, doc-spanning clip, absent
//      when the doc ships true silence), sfx (a chip only where a kind
//      exists), camera (authored keys vs the muted auto), grade (the look's
//      signature vs muted classic), title (the overlay text or nothing).
//   3. THE DTO MIRROR — the client's DTO envelope projects identically to
//      the internal assembled timeline (one projection, two envelopes).
//   4. DETERMINISM — same doc, same projection, byte-for-byte.
//
// Run: npm run test:timeline-lanes   (pure — no DB, no DOM; CI step)

import { projectLanes, projectLanes8 } from "../src/lib/ibismuh/preview-lanes";
import type { AssembledTimeline } from "../src/lib/ibismuh/timeline";
import type { AssembledTimelineDTO } from "../src/lib/ibismuh/types";

let passed = 0;
let failed = 0;
const failures: string[] = [];
let suite = "";

function suiteStart(name: string) {
  suite = name;
  console.log(`\n◆ ${name}`);
}

function ok(cond: unknown, msg?: string) {
  if (cond) return;
  throw new Error(msg ?? `assertion failed in "${suite}"`);
}

function eq(actual: unknown, expected: unknown, msg?: string) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a === b) return;
  throw new Error(msg ?? `expected ${b}, got ${a} (in "${suite}")`);
}

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    failures.push(`${suite} — ${name}: ${err instanceof Error ? err.message : String(err)}`);
    console.log(`  ✗ ${name}`);
  }
}

// --- fixtures -----------------------------------------------------------------

function doc(over: Partial<AssembledTimeline> = {}): AssembledTimeline {
  return {
    schema: 2,
    scenes: [
      {
        index: 1,
        title: "Opening",
        narration: "Growth follows the trend.",
        visual: "v1",
        startSec: 0,
        endSec: 4,
        durationSec: 4,
        transitionIn: null,
        transitionOut: null,
        audio: {
          voice: { enabled: true, level: 0.8 },
          music: { enabled: true, level: 0.3, ducking: true },
          sfx: { enabled: true, level: 0.6, kind: "whoosh" },
          ambient: { enabled: true, level: 0.2, kind: "rain" },
        },
        caption: { text: "Growth follows the trend.", startSec: 0.4, endSec: 3.4 },
        source: "ai",
        stockSource: null,
        stockQuery: null,
        shot: null,
      },
      {
        index: 2,
        title: "The lift",
        narration: "Teams see conversion climb.",
        visual: "v2",
        startSec: 4,
        endSec: 8.5,
        durationSec: 4.5,
        transitionIn: "fade",
        transitionOut: null,
        audio: {
          voice: { enabled: true, level: 0.9, fadeInSec: 0.3 },
          music: { enabled: true, level: 0.3, ducking: true },
          sfx: { enabled: false, level: 0.5, kind: null },
          ambient: { enabled: false, level: 0.2, kind: null },
        },
        caption: null,
        source: "stock",
        stockSource: "pexels",
        stockQuery: "growth",
        shot: null,
        grade: { brightness: 0.05, contrast: -0.1, saturation: 0.15, temperature: 0.2, vignette: 0 },
        titleOverlay: { text: "The lift", style: "bold", anim: "rise", pos: "top", size: 1 },
        cameraKeys: {
          from: { scale: 1, x: 0, y: 0 },
          to: { scale: 1.12, x: 0, y: 0 },
          ease: "smooth",
        },
      },
    ],
    tracks: [],
    sceneCount: 2,
    totalDurationSec: 8.5,
    generatedAt: "2026-12-05T00:00:00.000Z",
    renderPrefs: { music: { mode: "mood", moodId: "uplift" } } as AssembledTimeline["renderPrefs"],
    ...over,
  };
}

// --- 1. the shared windows ----------------------------------------------------

suiteStart("the shared windows — one trim, one truth");

await test("every lane's clips ride the SAME scene windows projectLanes reads", () => {
  const t = doc();
  const base = projectLanes(t);
  const eight = projectLanes8(t);
  eq(eight.video, base.video, "the video lane is the SAME projection");
  eq(eight.voice, base.voice, "the voice lane is the SAME projection");
  eq(eight.captions, base.captions, "the captions lane is the SAME projection");
  eq(eight.totalSec, base.totalSec, "the clock is shared");
  for (const c of eight.camera) {
    const v = base.video.find((x) => x.sceneIndex === c.sceneIndex);
    if (!v) throw new Error(`the camera clip's scene ${c.sceneIndex} has no video clip`);
    eq([c.startSec, c.durationSec], [v.startSec, v.durationSec], `scene ${c.sceneIndex}: the camera clip rides the video window`);
  }
});

// --- 2. the projections -------------------------------------------------------

suiteStart("the projections — each strip reads its own doc truth");

await test("music: the doc-level bed projects as ONE doc-spanning clip; 'off' ships true silence", () => {
  const withBed = projectLanes8(doc());
  eq(withBed.music.length, 1, "the bed clip exists");
  eq([withBed.music[0].startSec, withBed.music[0].endSec], [0, 8.5], "the bed spans the doc");
  eq(withBed.music[0].pick, "mood:uplift", "the pick carries its target id");
  const silent = projectLanes8(doc({ renderPrefs: { music: { mode: "off" } } as AssembledTimeline["renderPrefs"] }));
  eq(silent.music.length, 0, "'off' ships NO bed clip (true silence, honestly)");
  const unpicked = projectLanes8(doc({ renderPrefs: null }));
  eq(unpicked.music.length, 0, "no pick → no clip (the projection never invents a bed)");
});

await test("sfx: a chip only where a kind exists; the ambience rides along", () => {
  const lanes = projectLanes8(doc());
  eq(lanes.sfx.length, 1, "one chip (scene 2's sfx is off)");
  eq(lanes.sfx[0].sceneIndex, 1, "scene 1 carries the pick");
  eq(lanes.sfx[0].kind, "whoosh", "the kind rides");
  eq(lanes.sfx[0].ambience, "rain", "the ambience rides");
});

await test("camera: authored keys read 'authored'; the auto camera reads muted", () => {
  const lanes = projectLanes8(doc());
  eq(lanes.camera.length, 2, "every scene projects (the auto camera is a truth too)");
  eq(lanes.camera[0].mode, "auto", "scene 1 rides the auto camera");
  eq(lanes.camera[1].mode, "authored", "scene 2 carries authored keys");
  eq(lanes.camera[1].ease, "smooth", "the ease rides");
});

await test("grade: the look's signature vs the muted classic", () => {
  const lanes = projectLanes8(doc());
  eq(lanes.grade[0].look, "classic", "scene 1 rides the classic look");
  eq(lanes.grade[0].summary, "classic", "the summary says so honestly");
  eq(lanes.grade[1].look, "graded", "scene 2 carries the grade");
  ok(lanes.grade[1].summary.includes("b+0.05"), "the signature carries the numbers");
});

await test("title: the overlay text or nothing", () => {
  const lanes = projectLanes8(doc());
  eq(lanes.title.length, 1, "one title chip (scene 2 only)");
  eq(lanes.title[0].text, "The lift", "the text rides");
  eq(lanes.title[0].style, "bold", "the style rides");
});

// --- 3. the DTO mirror ---------------------------------------------------------

suiteStart("the DTO mirror — one projection, two envelopes");

await test("the client's DTO envelope projects identically to the internal timeline", () => {
  const internal = doc();
  const dto = JSON.parse(JSON.stringify(internal)) as unknown as AssembledTimelineDTO;
  dto.schema = 2;
  eq(projectLanes8(dto), projectLanes8(internal), "the envelope never changes the truth");
});

// --- 4. determinism ------------------------------------------------------------

suiteStart("determinism — same doc, same projection");

await test("the projection is pure and byte-stable", () => {
  const t = doc();
  eq(JSON.stringify(projectLanes8(t)), JSON.stringify(projectLanes8(t)), "same doc → same lanes");
  // And the ORIGINAL three-lane projection is untouched (the additive law).
  eq(JSON.stringify(projectLanes(t)), JSON.stringify(projectLanes(JSON.parse(JSON.stringify(t)))), "projectLanes stays byte-stable");
});

// --- report -------------------------------------------------------------------

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exit(1);
}
