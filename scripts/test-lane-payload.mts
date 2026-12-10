// test-lane-payload.mts — THE LANE PAYLOAD ADMISSION BATTERY (Slice B).
//
// Pins every law in lane-payload.ts: the per-lane planner-payload gates
// (whiteboard ink, graphics components, slides beats, character pose or
// declared fallback, ad copy/counter honesty, podcast speaker turns + the
// honest missing-waveform declaration), the render gate for the shared
// GraphicsDoc substrate, the typed refusal shape, and the closed
// rejection vocabulary.
//
// Run: npm run test:lane-payload   (pure — CI step)

import assert from "node:assert/strict";
import {
  LANE_PAYLOAD_REJECTION_CODES,
  LanePayloadRefusal,
  validateGraphicsDocForLane,
  validateLaneScenes,
  type LaneScene,
} from "../src/lib/ibismuh/lane-payload";
import type { GraphicsDoc } from "../src/lib/ibismuh/graphics/types";

let passed = 0;
let failed = 0;
async function test(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.log(`  ✗ ${name}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}

const shell = (id: string, narration = "A sentence."): LaneScene => ({
  id,
  index: 0,
  narration,
  visualIntent: "test",
  estimatedDurationMs: 1200,
});

// ---------- the closed vocabulary ----------

await test("the rejection vocabulary is closed and pinned", () => {
  assert.deepEqual(LANE_PAYLOAD_REJECTION_CODES, [
    "empty-scenes",
    "whiteboard-no-valid-paths",
    "graphics-no-valid-components",
    "slides-no-slide-payload",
    "character-no-pose-or-declared-fallback",
    "advertisement-copy-law-violation",
    "advertisement-counter-law-violation",
    "podcast-no-speaker-turn-structure",
  ]);
});

// ---------- whiteboard ----------

await test("whiteboard: a scene with no paths is refused", () => {
  const v = validateLaneScenes("whiteboard", [{ ...shell("s1") }]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "whiteboard-no-valid-paths");
});

await test("whiteboard: a garbage-d path is refused (the kernel parser is the law)", () => {
  const v = validateLaneScenes("whiteboard", [{ ...shell("s1"), paths: [{ id: "p1", d: "not a path", role: "shape", semanticGroup: "g", strokeMs: 500, order: 0 } as never] }]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "whiteboard-no-valid-paths");
});

await test("whiteboard: a real path passes", () => {
  const v = validateLaneScenes("whiteboard", [{ ...shell("s1"), paths: [{ id: "p1", d: "M10 10 L90 90", role: "shape", semanticGroup: "g", strokeMs: 500, order: 0 } as never] }]);
  assert.equal(v.ok, true);
});

// ---------- graphics2d ----------

await test("graphics: a scene with no components is refused", () => {
  const v = validateLaneScenes("graphics2d", [shell("s1")]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "graphics-no-valid-components");
});

await test("graphics: an out-of-bounds layout is refused", () => {
  const v = validateLaneScenes("graphics2d", [{
    ...shell("s1"),
    components: [{ id: "c1", kind: "headline", props: { text: "Hi" }, layout: { x: 0.9, y: 0.9, w: 0.5, h: 0.5 } }],
  }]);
  assert.equal(v.ok, false);
});

await test("graphics: a legal component passes", () => {
  const v = validateLaneScenes("graphics2d", [{
    ...shell("s1"),
    components: [{ id: "c1", kind: "headline", props: { text: "Hi" }, layout: { x: 0.1, y: 0.1, w: 0.5, h: 0.2 } }],
  }]);
  assert.equal(v.ok, true);
});

// ---------- slides ----------

await test("slides: a scene without its beat is refused", () => {
  const v = validateLaneScenes("slides", [shell("s1")]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "slides-no-slide-payload");
});

await test("slides: an unknown template is refused", () => {
  const v = validateLaneScenes("slides", [{ ...shell("s1"), slide: { template: "grid-of-nine" as never, title: "T" } }]);
  assert.equal(v.ok, false);
});

await test("slides: a real beat passes", () => {
  const v = validateLaneScenes("slides", [{ ...shell("s1"), slide: { template: "title", title: "The Title" } }]);
  assert.equal(v.ok, true);
});

// ---------- character ----------

await test("character: neither pose nor declared mode is refused", () => {
  const v = validateLaneScenes("character", [shell("s1")]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "character-no-pose-or-declared-fallback");
});

await test("character: a declared storyboard-fallback mode passes (the registry's degradation)", () => {
  const v = validateLaneScenes("character", [{ ...shell("s1"), mode: "storyboard-fallback" }]);
  assert.equal(v.ok, true);
});

await test("character: a pose plan passes", () => {
  const v = validateLaneScenes("character", [{
    ...shell("s1"),
    pose: { rigMode: "vector" as never, poses: [{ id: "p", at: 0, pose: "neutral" }], lipSync: "disabled", identityAnchor: "a" },
  }]);
  assert.equal(v.ok, true);
});

// ---------- advertisement ----------

await test("advertisement: a scene without headline copy violates the copy law", () => {
  const v = validateLaneScenes("advertisement", [{
    ...shell("s1"),
    components: [{ id: "c1", kind: "cta", props: { text: "Try it" }, layout: { x: 0.2, y: 0.7, w: 0.6, h: 0.1 } }],
  }]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "advertisement-copy-law-violation");
});

await test("advertisement: an unsourced statistic violates the counter law", () => {
  const v = validateLaneScenes("advertisement", [{
    ...shell("s1"),
    components: [
      { id: "h", kind: "headline", props: { text: "Meet the Thing." }, layout: { x: 0.1, y: 0.1, w: 0.6, h: 0.2 } },
      { id: "s", kind: "statistic", props: { value: "3x", label: "faster" }, layout: { x: 0.1, y: 0.4, w: 0.4, h: 0.2 } },
    ],
  }]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "advertisement-counter-law-violation");
});

await test("advertisement: a cited statistic passes (the honest counter)", () => {
  const v = validateLaneScenes("advertisement", [{
    ...shell("s1"),
    components: [
      { id: "h", kind: "headline", props: { text: "Meet the Thing." }, layout: { x: 0.1, y: 0.1, w: 0.6, h: 0.2 } },
      { id: "s", kind: "statistic", props: { value: "3x", label: "faster" }, layout: { x: 0.1, y: 0.4, w: 0.4, h: 0.2 }, citation: "creator brief" },
    ],
  }]);
  assert.equal(v.ok, true);
});

// ---------- podcast ----------

await test("podcast: a scene without the speaker-turn structure is refused", () => {
  const v = validateLaneScenes("podcast", [{
    ...shell("s1"),
    components: [{ id: "c1", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 } }],
  }]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "podcast-no-speaker-turn-structure");
});

await test("podcast: a real speaker turn passes", () => {
  const v = validateLaneScenes("podcast", [{
    ...shell("s1"),
    components: [
      { id: "h", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 } },
      { id: "q", kind: "quote", props: { text: "Welcome back.", attribution: "Host" }, layout: { x: 0.1, y: 0.4, w: 0.8, h: 0.3 } },
    ],
  }]);
  assert.equal(v.ok, true);
});

await test("podcast: the MISSING WAVEFORM is a declaration, never a rejection", () => {
  const v = validateLaneScenes("podcast", [{
    ...shell("s1"),
    components: [
      { id: "h", kind: "headline", props: { text: "Host" }, layout: { x: 0.1, y: 0.1, w: 0.4, h: 0.2 } },
      { id: "q", kind: "quote", props: { text: "Welcome back.", attribution: "Host" }, layout: { x: 0.1, y: 0.4, w: 0.8, h: 0.3 } },
    ],
  }]);
  assert.equal(v.ok, true);
  if (!v.ok) return;
  assert.equal(v.declarations.length, 1);
  assert.match(v.declarations[0], /waveform not yet compiled/);
  assert.match(v.declarations[0], /never invented/);
});

// ---------- the typed refusal ----------

await test("the refusal names the lane, the scene and the law", () => {
  const v = validateLaneScenes("whiteboard", [shell("s1"), shell("s2")]);
  assert.equal(v.ok, false);
  if (v.ok) return;
  const refusal = new LanePayloadRefusal(v.lane, v.rejections);
  assert.equal(refusal.name, "LanePayloadRefusal");
  assert.equal(refusal.lane, "whiteboard");
  assert.match(refusal.message, /whiteboard lane \(2 violations\)/);
  assert.match(refusal.message, /s1: no valid drawable paths/);
});

await test("an empty plan is refused with the empty-scenes code", () => {
  const v = validateLaneScenes("graphics2d", []);
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "empty-scenes");
});

// ---------- the render gate (GraphicsDoc substrate) ----------

function docWith(scenes: Array<Record<string, unknown>>): GraphicsDoc {
  return {
    version: 1,
    title: "t",
    width: 1920,
    height: 1080,
    fps: 30,
    scenes: scenes as never,
  } as GraphicsDoc;
}

await test("render gate: an empty graphics doc scene is refused", () => {
  const v = validateGraphicsDocForLane("graphics2d", docWith([{ id: "g1", narration: "n", background: "#ffffff", elements: [] }]));
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "graphics-no-valid-components");
});

await test("render gate: an ad counter without source violates the counter law", () => {
  const v = validateGraphicsDocForLane("advertisement", docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [
        { id: "e1", kind: "counter", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, counter: { from: 0, to: 42 } },
      ],
    },
  ]));
  assert.equal(v.ok, false);
  if (v.ok) return;
  assert.equal(v.rejections[0].code, "advertisement-counter-law-violation");
});

await test("render gate: an ad counter WITH source passes", () => {
  const v = validateGraphicsDocForLane("advertisement", docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [
        { id: "e1", kind: "counter", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, counter: { from: 0, to: 42, source: "creator brief" } },
      ],
    },
  ]));
  assert.equal(v.ok, true);
});

await test("render gate: a graphics2d counter WITHOUT source still passes (the wall is the AD lane's)", () => {
  const v = validateGraphicsDocForLane("graphics2d", docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [
        { id: "e1", kind: "counter", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, counter: { from: 0, to: 42 } },
      ],
    },
  ]));
  assert.equal(v.ok, true);
});

await test("render gate: the podcast missing-waveform rides as a declaration", () => {
  const v = validateGraphicsDocForLane("podcast", docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [{ id: "e1", kind: "headline", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 }, text: "Host" }],
    },
  ]));
  assert.equal(v.ok, true);
  if (!v.ok) return;
  assert.equal(v.declarations.length, 1);
  assert.match(v.declarations[0], /g1: waveform bars not yet compiled/);
});

await test("render gate: a podcast scene WITH wave bars carries no declaration", () => {
  const v = validateGraphicsDocForLane("podcast", docWith([
    {
      id: "g1", narration: "n", background: "#ffffff",
      elements: [
        { id: "e1", kind: "bar", at: { x: 0, y: 0, scale: 1, rotateDeg: 0 } },
      ],
    },
  ]));
  assert.equal(v.ok, true);
  if (!v.ok) return;
  assert.equal(v.declarations.length, 0);
});

console.log(`\nlane-payload: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
