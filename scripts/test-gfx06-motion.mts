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
