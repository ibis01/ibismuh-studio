import { interpolateWristTilt } from "../src/lib/ibismuh/whiteboard/timing";
import { windDiagram } from "../src/lib/ibismuh/whiteboard/wind-diagram";
import { branchDiagram } from "../src/lib/ibismuh/whiteboard/branch-diagram";
// Run through test:whiteboard-visual-gates. No media files or external services required.
import assert from "node:assert/strict";
import { loadLibrary, handAssetIdFor, poseHandAssetIdFor } from "../src/lib/ibismuh/whiteboard/assets";
import { planHeroComposition } from "../src/lib/ibismuh/whiteboard/composition";
import { KEYWORD_PICKS, scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";

const library = loadLibrary();
const examples = [
  ["The switch is open.", "wb6-circuit-open"],
  ["The switch is closed.", "wb6-circuit"],
  ["Sunlight hits a solar panel.", "wb6-panel"],
  ["A photovoltaic cell converts sunlight.", "wb6-cell"],
  ["Water evaporates in sunlight.", "wb6-evaporation"],
  ["Water vapour condenses.", "wb6-cloud"],
  ["Rain falls on the lake.", "wb6-rain"],
  ["The solar inverter supplies power.", "wb6-inverter"],
] as const;
for (const [text, id] of examples) {
  assert.equal(KEYWORD_PICKS.find(p => p.re.test(text))?.assetId, id);
  assert.ok(library.assets.has(id));
}
const project = scaffoldWhiteboardProject({
  topic: "Switches",
  scenes: ["Switches", "The switch is open.", "The switch is closed.", "Summary"]
    .map((narration, index) => ({index, title: narration, narration})),
});
assert.equal(project.scenes[1].placements[0].assetId, "wb6-circuit-open");
assert.equal(project.scenes[2].placements[0].assetId, "wb6-circuit");
for (const side of ["left", "right"] as const) {
  for (const style of ["none", "pen-only", "pen"] as const) {
    const { project: saved, errors } = validateWhiteboardProject(
      JSON.parse(JSON.stringify({...project, hand: {style, scale: 1, side}})), library.libraryIndex);
    assert.ok(saved, errors.join(", "));
    assert.equal(saved.hand.style, style);
    const tool = handAssetIdFor(style, side);
    if (style === "none") assert.equal(tool, "");
    else assert.ok(library.assets.has(tool));
    if (style === "pen") continue;
    for (const pose of ["point", "rest", "erase"] as const) {
      assert.equal(poseHandAssetIdFor(pose, style, side), tool);
    }
  }
}
for (const [id, lit] of [["wb6-circuit", true], ["wb6-circuit-open", false]] as const) {
  const svg = library.assets.get(id)?.svg;
  assert.ok(svg);
  assert.equal(svg.includes("ci-ray-"), lit);
  assert.equal(svg.includes("ci-out"), lit);
  assert.ok(svg.includes(lit ? "M 147 39 L 209 39" : "M 147 39 L 201 9"));
  assert.match(svg, /M 330 152 .*L 50 122/);
  assert.match(svg, /M 50 104 .*L 147 39/);
  assert.match(svg, /M 209 39 .*L 330 78/);
}
for (const [canvasW, canvasH] of [[1920,1080],[1080,1920],[1080,1080]]) {
  for (const asset of library.assets.values()) {
    if (!asset.id.startsWith("wb6-")) continue;
    for (const w of [160, 1400]) {
      const plan = planHeroComposition({canvasW,canvasH,assetW:asset.viewBox.w,
        assetH:asset.viewBox.h,caption:{w,h:80}});
      const c = plan.caption;
      assert.ok(c && c.y > plan.bounds.y1);
      assert.ok(c.x >= canvasW * 0.05 && c.x + w*c.scale <= canvasW * 0.95);
      assert.ok(c.y + 80*c.scale <= canvasH * 0.95);
      assert.ok(plan.bounds.y0 >= canvasH * 0.05);
    }
  }
}
console.log("WB-R7 passed: planner, hand round trip, circuit states and caption bounds");

for (const layout of ["series","parallel"] as const) {
  for (const open of [true,false]) {
    const {customSvg:svg,customViewBox:viewBox} = branchDiagram(layout,open);
    const lib = loadLibrary([{id:"branch-test",tags:["board"],svg,viewBox}]);
    assert.deepEqual(lib.warnings,[]);
    const rays = svg.match(/stroke="#e98523" stroke-width="6"/g)?.length ?? 0;
    assert.equal(rays, open ? (layout === "series" ? 0 : 6) : 12);
    assert.equal(svg.includes("#cd4140"), open);
  }
}
console.log("Series and parallel switch states passed");

for (const stage of ["wind","delivery"] as const) {
  const {customSvg:svg,customViewBox:viewBox}=windDiagram(stage);
  assert.deepEqual(loadLibrary([{id:"wind-test",tags:["board"],svg,viewBox}]).warnings,[]);
}
assert.equal(interpolateWristTilt(-46,-22,0),-46);
assert.equal(interpolateWristTilt(-46,-22,0.5),-34);
assert.equal(interpolateWristTilt(-46,-22,1),-22);
const wrist = Array.from({length:25},(_,i)=>interpolateWristTilt(-22,-46,i/24));
for (let i=1;i<wrist.length;i++) assert.ok(wrist[i]<=wrist[i-1] && wrist[i-1]-wrist[i]<=1.5);
console.log("Whiteboard wind drawings and bounded wrist travel passed");
