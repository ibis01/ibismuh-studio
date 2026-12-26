import { windShot } from "./gfx09-wind";
import { windTurbine } from "../src/lib/ibismuh/graphics/wind-turbine";
import { valley } from "./gfx08-rain";
import { depthPan } from "../src/lib/ibismuh/graphics/layer-motion";
import { narratedShot } from "../src/lib/ibismuh/graphics/narrated-shot";
import { validateGraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import assert from "node:assert/strict";
import { frameAt } from "../src/lib/ibismuh/graphics/frame";
import { compileVisualProduction } from "../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { waterCycleRegistry, waterCyclePlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/water-cycle";
import { batteryLampRegistry, batteryLampPlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/battery-lamp";
import { cameraAt, PREVIEW_DEFAULTS, resolveFrame } from "../src/lib/ibismuh/preview-lanes";
import { cameraAtKeys, type SceneCameraKeys } from "../src/lib/ibismuh/studio-doc";
import { planSceneMovements, sampleMotionPlan, studioCameraPlan, type MotionScenePlan } from "../src/lib/ibismuh/motion";
import type { Scene } from "../src/lib/ibismuh/types";

function compile(registry: ReturnType<typeof waterCycleRegistry>, plan: typeof waterCyclePlan) {
  const {doc, qualityReport} = compileVisualProduction(plan(registry), defaultArtDirection(), registry);
  assert.ok(doc);
  assert.deepEqual(qualityReport.docWarnings, []);
  assert.deepEqual(qualityReport.compileIssues, []);
  assert.deepEqual(qualityReport.qaFindings.filter(f => f.severity === "error"), []);
  return doc;
}

const rain = compile(waterCycleRegistry(), waterCyclePlan);
function pose(doc: typeof rain, prefix: string, time: number) {
  const el = frameAt(doc, time).elements.find(e => e.id.startsWith(prefix + "."));
  assert.ok(el);
  return el;
}

// The placement represents the cloud's destination, but the puddle's
// initial size. Both start and end values must survive the frame fold.
assert.equal(pose(rain, "cloud", 0).x, 1300);
assert.equal(pose(rain, "cloud", 1300).x, 1150);
assert.equal(pose(rain, "puddle", 4200).scale, 0.5);
assert.equal(pose(rain, "puddle", 5900).scale, 3.4);
const circuit = compile(batteryLampRegistry(), batteryLampPlan);
for (const [wire, particle, terminalX, socketX] of [
  ["wire-a", "pellet-1", 516, 1424],
  ["wire-b", "pellet-2", 384, 1456],
] as const) {
  const path = circuit.scenes[0].elements.find(e => e.id.startsWith(wire + "."))?.shape?.commands;
  assert.ok(path);
  assert.deepEqual(path[0].coords, [terminalX, 604]);
  assert.deepEqual(path.at(-1)?.coords, [socketX, 544]);
  const moving = pose(circuit, particle, 2850);
  assert.ok(moving.opacity > 0);
  assert.equal(moving.y, path[3].coords[1]);
  assert.ok(moving.x > terminalX && moving.x < socketX);
}
console.log("GFX-06 motion endpoints and both electrical paths passed");

// A narrated version must preserve the same poses on its stretched timeline.
for (const doc of [rain,circuit]) {
  const original = doc.scenes[0];
  assert.ok(original.durationMs);
  const before = JSON.stringify(original);
  const timed = narratedShot(original, 10.2, doc.fps);
  assert.equal(JSON.stringify(original), before);
  assert.ok(timed.durationMs && timed.durationMs >= 10650);
  const rendered = validateGraphicsDoc({...doc,scenes:[timed]});
  assert.deepEqual(rendered.errors, []);
  assert.deepEqual(rendered.warnings, []);
  assert.ok(rendered.doc);
  for (const el of frameAt(doc, original.durationMs - 1).elements) {
    const end = frameAt(rendered.doc, timed.durationMs - 1).elements.find(e => e.id === el.id);
    assert.ok(end);
    assert.deepEqual([end.x,end.y,end.scale],[el.x,el.y,el.scale]);
  }
  assert.throws(() => narratedShot(original, NaN, 24));
}
console.log("Narration timing and source immutability passed");

const landscape = valley();
const checked = validateGraphicsDoc({...rain,scenes:[landscape]});
assert.ok(checked.doc);
assert.deepEqual(checked.warnings, []);
const start = frameAt(checked.doc, 500).elements;
const finish = frameAt(checked.doc, 8400).elements;
function travel(id:string) {
  const a=start.find(e => e.id===id), b=finish.find(e=>e.id===id);
  assert.ok(a && b);
  return b.x-a.x;
}
assert.ok(travel("near") < travel("mountains") && travel("mountains") < 0);
assert.equal(travel("roof"),travel("cottage"));
assert.ok(travel("cloud-1") > 0);
assert.throws(()=>depthPan(1000,100,1.2));
console.log("Layered scene, depth ordering and attached artwork passed");

for (const delivery of [false,true]) {
  const parsed = validateGraphicsDoc({...rain,scenes:[windShot(delivery)]});
  assert.deepEqual(parsed.errors,[]);
  assert.deepEqual(parsed.warnings,[]);
  assert.ok(parsed.doc);
  for (let t=0;t<9500;t+=125) {
    const parts=frameAt(parsed.doc,t).elements;
    const rotor=parts.find(e=>e.id==="main-rotor");
    const hub=parts.find(e=>e.id==="main-hub");
    assert.ok(rotor && hub);
    assert.deepEqual([rotor.x,rotor.y],[hub.x,hub.y]);
    assert.ok(Math.abs(rotor.rotateDeg-(16+540*t/9500))<0.01);
    if (delivery) {
      const light=parts.find(e=>e.id==="lamp-1332");
      assert.ok(light);
      if (t<6500) assert.equal(light.opacity,0);
      if (t>=7100) assert.equal(light.opacity,1);
    }
  }
}
assert.throws(()=>windTurbine({id:"test",x:0,y:0,scale:1,durationMs:9000,turns:5}));
console.log("Rotor alignment and lamp timing passed");

// KB-01 Smart Motion parity: the preview camera and the export's authored
// studio shot must agree at the endpoints and midpoint. The same assertions
// cover zooms, pans, both easing curves, and the first/middle/last timeline
// frames without invoking a provider or an encoder.
const auto = PREVIEW_DEFAULTS;
const zoomInStart = cameraAt(1, 0, 4, auto);
const zoomInMid = cameraAt(1, 2, 4, auto);
const panRightStart = cameraAt(2, 0, 4, auto);
const panRightEnd = cameraAt(2, 4, 4, auto);
assert.equal(zoomInStart.scale, 1);
assert.ok(zoomInMid.scale > 1 && zoomInMid.scale < 1 + auto.motionIntensity / 100);
assert.equal(panRightStart.dx, -auto.motionIntensity / 400);
assert.equal(panRightEnd.dx, auto.motionIntensity / 400);
assert.equal(cameraAt(3, 0, 4, auto).scale, 1 + auto.motionIntensity / 100);
assert.equal(cameraAt(3, 4, 4, auto).scale, 1);

const motionScene: Scene = {
  index: 1,
  title: "A moving landscape",
  narration: "The landscape opens.",
  visual: "wide mountain landscape",
  camera: "zoom-in",
  mood: "calm",
  caption: "The landscape opens",
  hostInScene: false,
  rehook: false,
  sfx: "none",
};
const sharedPlan = planSceneMovements([motionScene], {
  mode: "smart",
  intensity: auto.motionIntensity,
  curve: auto.motionCurve,
  vary: auto.motionVary,
}, { aspect: auto.aspectRatio, durationsSec: [4] })[0];
for (const t of [0, 2, 3.999]) {
  const preview = cameraAt(1, t, 4, auto, null, sharedPlan);
  const sampled = sampleMotionPlan(sharedPlan, {
    mode: "smart",
    intensity: auto.motionIntensity,
    curve: auto.motionCurve,
    vary: auto.motionVary,
  }, t, 4, auto.frameRate, auto.aspectRatio);
  assert.deepEqual(preview, {
    scale: sampled.scale,
    dx: (0.5 - sampled.cx) * sampled.scale,
    dy: (0.5 - sampled.cy) * sampled.scale,
  });
}

for (const ease of ["smooth", "linear", "pop"] as const) {
  const keys: SceneCameraKeys = {
    from: { scale: 1.04, x: 0.22, y: 0.38 },
    to: { scale: 1.42, x: 0.74, y: 0.62 },
    ease,
  };
  const exported = studioCameraPlan(
    { from: { scale: keys.from.scale, x: keys.from.x, y: keys.from.y }, to: { scale: keys.to.scale, x: keys.to.x, y: keys.to.y }, ease },
    4,
  );
  assert.equal(exported.shots[0].kind, "studio");
  assert.deepEqual(exported.shots[0].from, keys.from);
  assert.deepEqual(exported.shots[0].to, keys.to);
  assert.equal(exported.shots[0].ease, ease);
  for (const p of [0, 0.5, 1]) {
    const preview = cameraAt(1, p * 4, 4, auto, keys);
    const core = cameraAtKeys(keys, p);
    assert.deepEqual(preview, {
      scale: core.scale,
      dx: (0.5 - core.cx) * core.scale,
      dy: (0.5 - core.cy) * core.scale,
    });
  }
}

const parityTimeline = {
  totalDurationSec: 6,
  scenes: [
    { index: 1, startSec: 0, endSec: 2, durationSec: 2, transitionIn: "cut", cameraKeys: null, caption: null },
    { index: 2, startSec: 2, endSec: 4, durationSec: 2, transitionIn: "cut", cameraKeys: null, caption: null },
    { index: 3, startSec: 4, endSec: 6, durationSec: 2, transitionIn: "cut", cameraKeys: null, caption: null },
  ],
} as Parameters<typeof resolveFrame>[1];
for (const t of [0, 3, 5.999]) {
  const plans = new Map<number, MotionScenePlan>([[1, sharedPlan], [2, sharedPlan], [3, sharedPlan]]);
  const frame = resolveFrame(t, parityTimeline, auto, plans);
  assert.ok(frame, `preview resolves frame at ${t}s`);
  assert.ok(frame.layers.some((layer) => layer.sceneIndex === frame.activeIndex));
  assert.ok(Number.isFinite(frame.layers[0].camera.scale));
}
console.log("Preview/export Smart Motion parity passed (zooms, pans, easing, authored keyframes, first/middle/last frames)");
