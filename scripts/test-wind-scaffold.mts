import assert from "node:assert/strict";
import {resolve} from "node:path";
import {mkdirSync} from "node:fs";
import {scaffoldGraphicsDoc} from "../src/lib/ibismuh/graphics/planner";
import {validateGraphicsDoc,writeGraphicsDoc} from "../src/lib/ibismuh/graphics/types";
import {buildGeneratedCards,buildKeywordChips,scaffoldWhiteboardProject} from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import {loadLibrary} from "../src/lib/ibismuh/whiteboard/assets";
import {buildGeometry} from "../src/lib/ibismuh/whiteboard/timing";
import {validateWhiteboardProject} from "../src/lib/ibismuh/whiteboard/storyboard";

const topic="Wind turbines",videoId="windproof";
const scenes=[{index:0,title:"Wind turbines",narration:"Air moving across the curved blades of a wind turbine creates lift. The turning shaft drives a generator."}];
const generatedAssets=[...buildGeneratedCards({videoId,topic}),...buildKeywordChips({videoId,scenes})];
const lib=loadLibrary(generatedAssets);
assert.deepEqual(lib.warnings,[]);
const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
for(const [width,height] of [[1920,1080],[1080,1920],[1080,1080]]) {
  const input={width,height,topic,scenes,fps:24};
  const wb=scaffoldWhiteboardProject({...input,generatedAssets,geometry,fitSceneClockToInk:true});
  const checked=validateWhiteboardProject(JSON.parse(JSON.stringify(wb)),lib.libraryIndex);
  assert.ok(checked.project,checked.errors.join("; "));
  const scene=checked.project.scenes[0];
  assert.equal(scene.placements[0].assetId,"wind-rotor");
  for(const pl of scene.placements){
    const box=lib.assets.get(pl.assetId)?.viewBox;
    assert.ok(box);
    const {x,y,scale}=pl.placement;
    assert.ok(x>=0 && y>=0 && x+scale*box.w<=width && y+scale*box.h<=height);
  }
  const gfx=scaffoldGraphicsDoc(input);
  const validated=validateGraphicsDoc(JSON.parse(writeGraphicsDoc(gfx)));
  assert.ok(validated.doc,JSON.stringify(validated.errors));
  assert.deepEqual(validated.warnings,[]);
  assert.equal(validated.doc.scenes[0].narration,scenes[0].narration);
  assert.ok(validated.doc.scenes[0].elements.find(e=>e.id==="wind-rotor")?.tweens?.length);
  console.log(width,height,scene.placements.map(e=>e.assetId),scene.durationMs);
  if(width===1920 && process.argv.includes("--render")){
    const {renderWhiteboard}=await import("../src/lib/ibismuh/whiteboard/render");
    const {renderGraphics}=await import("../src/lib/ibismuh/graphics/render");
    const dir=resolve(process.argv[process.argv.indexOf("--render")+1]);
    mkdirSync(dir);
    await renderWhiteboard(checked.project,{outDir:dir+"/board",uploadedAssets:generatedAssets});
    await renderGraphics(validated.doc,{outDir:dir+"/graphics"});
  }
}
const extended=["The power network","A wind turbine supplies homes.","Summary"].map((title,index)=>({index,title,narration:title}));
assert.equal(scaffoldWhiteboardProject({topic,scenes:extended,generatedAssets}).scenes[1].placements[0].assetId,"wind-delivery");
for(const narration of ["A wind instrument plays.","The turbine in the engine spins.","A wind turbine makes 3 megawatts."]){
  const doc=scaffoldGraphicsDoc({topic,scenes:[{index:0,title:"Overview",narration}]});
  assert.ok(!doc.scenes[0].elements.some(el=>el.id==="wind-rotor"));
}
console.log("Native script selection and geometry passed");
