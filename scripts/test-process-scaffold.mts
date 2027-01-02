import { prepareSourceSceneVisuals, namedLibraryEvidence } from "../src/lib/ibismuh/whiteboard/source-scaffold";
import { ASSETS } from "../src/lib/ibismuh/whiteboard/assets";
import { SUBJECTS, rebuildBoard, rebuildGraphics } from "../src/lib/ibismuh/scene-illustration";
import { handPoseSvgFor } from "../src/lib/ibismuh/whiteboard/wrist-hand";
import { writingSequence } from "../src/lib/ibismuh/graphics/writing-art";
import { beatSceneEvents } from "../src/lib/ibismuh/whiteboard/beat-plan";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { applyHandTextMode, measureHandWidth } from "../src/lib/ibismuh/whiteboard/text-draw";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { scaffoldGraphicsDoc } from "../src/lib/ibismuh/graphics/planner";
import { validateGraphicsDoc, writeGraphicsDoc } from "../src/lib/ibismuh/graphics/types";
import {
  buildGeneratedCards,
  buildKeywordChips,
  scaffoldWhiteboardProject,
} from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { buildGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { processSteps } from "../src/lib/ibismuh/process-steps";
import { buildProcessAssets } from "../src/lib/ibismuh/whiteboard/process-diagram";
import { frameAt, graphicsSceneDurationsMs } from "../src/lib/ibismuh/graphics/frame";

assert.equal(handPoseSvgFor({ id: "pen", tags: [] }, "original"), "original");
for (const id of ["hand", "hand-l"]) {
  const pose = handPoseSvgFor({ id, tags: ["photo"] }, "");
  assert.ok(pose.includes('data-wrist="true"'));
  assert.ok(pose.includes("clip-path:polygon(") && !pose.includes("<path"));
  assert.ok(pose.includes("translate(70 150) scale(" + (id.endsWith("-l") ? "-" : "") + "0.571429"));
}
assert.equal(writingSequence(["Plan the trip", "Draft the route", "Review the map"]), false);
const topic = "The writing process",
  videoId = "writing";
const narration = "First, plan the story. Then draft the text. Finally, edit the draft.";
assert.deepEqual(processSteps(narration), ["plan the story", "draft the text", "edit the draft"]);
assert.deepEqual(processSteps("Plan → Draft → Review → Publish"), [
  "Plan",
  "Draft",
  "Review",
  "Publish",
]);
for (const absent of [
  "First prize goes to Pat.",
  "x -> y",
  "A → B → C → D → E → F",
  "First, mix. Finally, stop.",
  "Mix → <script> → Wait",
  "First open. Then close.",
  "DNA → 23 → Result",
  "First, start. Finally, stop. Then finish.",
])
  assert.equal(processSteps(absent), null);
for (const [width, height] of [
  [1920, 1080],
  [1080, 1920],
  [1080, 1080],
]) {
  for (const script of [narration, "Sow -> Water -> Grow -> Harvest", "A → B → C → D → E"]) {
    const scenes = [{ index: 0, title: topic, narration: script }];
    const input = { width, height, topic, scenes, fps: 24 };
    const assets = buildProcessAssets({ videoId, scenes, portrait: width <= height });
    assert.equal(assets.length, 1);
    assert.ok(!assets[0].svg.includes("<text"));
    const generatedAssets = [
      ...buildGeneratedCards({ videoId, topic }),
      ...buildKeywordChips({ videoId, scenes }),
      ...assets,
    ];
    const lib = loadLibrary(generatedAssets);
    assert.deepEqual(lib.warnings, []);
    const geometry = buildGeometry([...lib.extracted].map(([id, ex]) => ({ id, paths: ex.paths })));
    const wb = scaffoldWhiteboardProject({
      ...input,
      generatedAssets,
      geometry,
      fitSceneClockToInk: true,
    });
    const checked = validateWhiteboardProject(JSON.parse(JSON.stringify(wb)), lib.libraryIndex);
    assert.ok(checked.project, checked.errors.join("; "));
    assert.equal(checked.project.scenes[0].placements[0].assetId, assets[0].id);
    const board = checked.project.scenes[0];
    const duration = board.durationMs;
    assert.ok(duration);
    const events = beatSceneEvents(board, duration, geometry, new Map(generatedAssets.map(a => [a.id, a.tags])));
    const lastMark = Math.max(...events.map(e => e.startMs + e.durationMs));
    assert.ok(lastMark <= duration && duration - lastMark < 2000, "unexpected clipping or long idle tail");
    const gfx = validateGraphicsDoc(JSON.parse(writeGraphicsDoc(scaffoldGraphicsDoc(input))));
    assert.ok(gfx.doc, JSON.stringify(gfx.errors));
    assert.deepEqual(gfx.warnings, []);
    const illustrations = gfx.doc.scenes[0].elements.filter(el => el.id.startsWith("writing-"));
    if (script === narration) {
      for (const feature of ["0-bulb", "1-pencil", "2-check"]) {
        assert.ok(illustrations.some(el => el.id === "writing-" + feature));
      }
      for (const el of illustrations) {
        const size = el.icon?.sizePx ?? 0;
        assert.ok(size > 0 && el.at.x >= 0 && el.at.y >= 0);
        assert.ok(el.at.x + size <= width && el.at.y + size <= height);
      }
    } else assert.equal(illustrations.length, 0);
    const labels = gfx.doc.scenes[0].elements.filter((el) => el.id.startsWith("flow-label-"));
    assert.deepEqual(
      labels.map((e) => e.text?.text),
      processSteps(script),
    );
    assert.equal(gfx.doc.scenes[0].narration, script);
    for (const [i, label] of labels.entries()) {
      assert.ok(i === 0 || label.enter.delayMs > labels[i - 1].enter.delayMs);
      const last = frameAt(gfx.doc, 30000).elements.find((e) => e.id === label.id);
      assert.ok(last && last.opacity > 0.99);
    }
    const library = Array.from(lib.assets, ([id, asset]) => ({ id, ...asset.viewBox }));
    const graphics = gfx.doc.scenes[0];
    const pair = ["lightbulb", "rocket"];
    const draw = (subjects: string[]) => rebuildBoard(board, width, height, library, subjects);
    const clock = graphicsSceneDurationsMs(gfx.doc)[0];
    const animate = (subjects: string[]) => rebuildGraphics(graphics, width, height, subjects, clock);
    if (script === narration) {
      const before = JSON.stringify([board, graphics]);
      for (const subjects of [["airplane","bicycle"], ["clock","target"], ["credit-card","money-bag"]]) {
        const detailed = rebuildBoard({ ...board, durationMs: 8000 }, width, height, library, subjects);
        assert.equal(detailed.placements.length, 5);
        const short = rebuildBoard({ ...board, durationMs: 2000 }, width, height, library, subjects);
        assert.equal(short.placements.length, 3);
        const rich = animate(subjects);
        assert.ok(rich.elements.filter(e => e.id.startsWith("art-")).length >= 8);
        const parsed = validateGraphicsDoc(JSON.parse(writeGraphicsDoc({ ...gfx.doc, scenes: [rich] })));
        assert.ok(parsed.doc, JSON.stringify(parsed.errors));
        assert.deepEqual(parsed.warnings, []);
      }
      for (const subjects of [pair, ...SUBJECTS.map(id => [id])]) {
        const w = validateWhiteboardProject(JSON.parse(JSON.stringify({
          ...checked.project, scenes: [draw(subjects), { ...board, id: "original" }],
        })), lib.libraryIndex);
        assert.ok(w.project, w.errors.join("; "));
        const g = validateGraphicsDoc(JSON.parse(writeGraphicsDoc({
          ...gfx.doc, scenes: [animate(subjects), { ...graphics, id: "original" }],
        })));
        assert.ok(g.doc, JSON.stringify(g.errors));
        assert.deepEqual(g.warnings, []);
        for (const [doc, original] of [[w.project, board], [g.doc, graphics]] as const) {
          assert.equal(doc.scenes[0].id, original.id);
          assert.equal(doc.scenes[0].durationMs, original.durationMs);
          assert.equal(doc.scenes[0].narration, original.narration);
          assert.deepEqual(doc.scenes[1], { ...original, id: "original" });
        }
      }
      for (const direction of ["sequence", "compare"] as const) {
        const comparison = direction === "compare";
        const drawing = rebuildBoard(board, width, height, library, pair, undefined, direction);
        assert.deepEqual(drawing.camera, [{ startMs: 0, durationMs: 0, cx: width / 2, cy: height / 2, scale: 1 }]);
        assert.equal(drawing.placements[1].assetId, comparison ? "ground-line" : "arrow-curve");
        if (comparison) assert.equal(drawing.placements[1].placement.rotateDeg, height > width ? 0 : 90);
        const motion = rebuildGraphics(graphics, width, height, pair, clock, direction);
        assert.equal(motion.elements.some(e => e.id === "arrow"), !comparison);
        assert.equal(motion.elements.some(e => e.id === "divider"), comparison);
        assert.deepEqual(motion.elements.filter(e => e.text).map(e => e.text?.text), ["Lightbulb", "Rocket"]);
        for (const el of motion.elements) {
          assert.ok(el.enter.delayMs + el.enter.durationMs <= clock);
          if (el.text) assert.ok(el.at.y + el.text.sizePx <= height);
        }
        const parsed = validateGraphicsDoc(JSON.parse(writeGraphicsDoc({ ...gfx.doc, scenes: [motion] })));
        assert.ok(parsed.doc, JSON.stringify(parsed.errors));
        assert.deepEqual(parsed.warnings, []);
        const parsedBoard = validateWhiteboardProject({ ...checked.project, scenes: [drawing] }, lib.libraryIndex);
        assert.ok(parsedBoard.project, parsedBoard.errors.join("; "));
      }
      assert.equal(JSON.stringify([board, graphics]), before);
      assert.throws(() => draw(["unknown"]));
      assert.throws(() => animate(["gear", "gear"]));
      assert.throws(() => rebuildBoard({ ...board, groupLocks: ["a"] }, width, height, library, pair));
      assert.throws(() => rebuildBoard(board, width, height, library, pair,
        { ...board, board: { mode: "continuous" } }));
    }
    if (process.argv.includes("--illustrate")) {
      checked.project.qualityProfile = "whiteboard-wb03b-directed-v1";
      checked.project.scenes[0] = draw(pair);
      gfx.doc.scenes[0] = animate(pair);
    }
    if (width === 1920 && script === narration && process.argv.includes("--render")) {
      const { renderWhiteboard } = await import("../src/lib/ibismuh/whiteboard/render");
      const { renderGraphics } = await import("../src/lib/ibismuh/graphics/render");
      const dir = resolve(process.argv[process.argv.indexOf("--render") + 1]);
      mkdirSync(dir);
      await renderWhiteboard(checked.project, {
        outDir: dir + "/board",
        uploadedAssets: generatedAssets,
      });
      await renderGraphics(gfx.doc, { outDir: dir + "/graphics" });
    }
  }
}
console.log("Process selection, document round trip and three aspect ratios passed");


// Source-directed normal coordinator: the same prepared generated paths and
// admitted library drive the ordinary whiteboard planner and timing kernels.
{
  const input={
    videoId:"source-directed",
    scenes:[
      {index:1,title:"Writing",narration:"First, plan the story. Then draft the text. Finally, edit the draft."},
      {index:2,title:"Botany",narration:"Sow -> Water -> Grow -> Harvest"},
      {index:3,title:"Workshop",narration:"Inspect -> Record -> Repair -> Verify"},
      {index:4,title:"Unknown",narration:"Quizzical material can change color."},
    ],
    catalog:ASSETS,
  };
  const prepared=prepareSourceSceneVisuals(input);
  assert.deepEqual([...prepared.visuals.values()].map(x=>x.kind),["explicit-process","explicit-process","explicit-process","source-statement"]);
  assert.equal(prepared.visuals.get(4)?.evidence,input.scenes[3].narration);
  assert.ok(prepared.assets.every(a=>a.svg.includes("<path") && !a.svg.includes("<text")));
  assert.deepEqual(prepareSourceSceneVisuals(input),prepared);
  const lib=loadLibrary(prepared.assets);
  const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
  const options={...input,topic:"Unrelated source topics",fitSceneClockToInk:true,readabilityHold:true,geometry,viewBoxByAsset:lib.libraryIndex.viewBoxByAsset,sourceVisuals:prepared.visuals};
  const project=scaffoldWhiteboardProject(options);
  assert.ok(validateWhiteboardProject(project,lib.libraryIndex).project);
  for(const [i,scene] of project.scenes.entries()){
    assert.equal(scene.narration,input.scenes[i].narration);
    assert.deepEqual(scene.placements.map(p=>p.assetId),[prepared.visuals.get(input.scenes[i].index)?.assetId]);
    assert.ok(scene.durationMs&&scene.durationMs>0);
    assert.ok(beatSceneEvents(scene,scene.durationMs,geometry).length>0);
    assert.equal(scene.camera.length,0);
  }
  assert.throws(()=>scaffoldWhiteboardProject({...options,sourceVisuals:new Map()}),/missing from the admitted library/);
  assert.throws(()=>prepareSourceSceneVisuals({...input,scenes:[{index:1,narration:"漢字だけ"}]}),/no unambiguous drawable/);
  const sample={id:"lunar-observatory",svg:'<path id="p" d="M0 0 L1 1"/>',tags:["science"],viewBox:{w:100,h:100}};
  assert.equal(namedLibraryEvidence("The lunar observatory opens.",[sample])?.assetId,sample.id);
  assert.equal(namedLibraryEvidence("A solar panel captures sunlight.",ASSETS)?.assetId,"wb6-panel");
  assert.equal(namedLibraryEvidence("A simple electrical circuit.",ASSETS),null);
  assert.equal(namedLibraryEvidence("The solar panel does not work.",ASSETS),null);
  assert.equal(namedLibraryEvidence("The lunar observatory is not open.",[sample]),null);
  assert.equal(namedLibraryEvidence("The lunar observatory opens.",[sample,{...sample,id:"other-observatory",alts:["lunar observatory"]}]),null);
  console.log("Source-directed scaffold: explicit source, unrelated topics, actual path and clock validation passed");
}


// Bounded source handwriting layout: the real reviewed proof exposed a
// complete draw-capable sentence that needed five lines at the former fixed
// font. Exercise unrelated subjects and the explicit minimum font as well.
{
  const old=prepareSourceSceneVisuals({videoId:"source-directed",scenes:[{index:4,narration:"Quizzical material can change color."}],catalog:ASSETS});
  assert.equal(old.assets[0].id,"wb-kw-source-4-6ddf1bba1a5da244b3f02759");
  assert.equal(createHash("sha256").update(old.assets[0].svg).digest("hex"),"5c8af5db7c7cd193cd9b5313da1119a7a250c35deb4d161fd63cd0a922ed99c8","the original 66-unit statement must retain exact bytes");
  const fixture=[
    {size:58,lines:["Oxygen producing","photosynthesis has an","important role in maintaining","oxygen in our air."]},
    {size:60,lines:["Long atmospheric circulation","patterns redistribute heat","between distant regions of","the planet."]},
    {size:64,lines:["International transportation","infrastructure requires","coordination between","independent operators."]},
    {size:56,lines:["Environmental researchers","document atmospheric","circulation through systematic","meteorological observations."]},
  ];
  const scenes=fixture.map((f,i)=>({index:i+1,title:"Source claim",narration:f.lines.join(" ")}));
  const prepared=prepareSourceSceneVisuals({videoId:"bounded-wrap",scenes,catalog:[]});
  for(const [i,f] of fixture.entries()){
    const scene=scenes[i],asset=prepared.assets[i];
    assert.equal(prepared.visuals.get(scene.index)?.kind,"source-statement");
    assert.equal(prepared.visuals.get(scene.index)?.evidence,scene.narration);
    assert.equal(f.lines.length,4);
    assert.ok(f.lines.every(line=>measureHandWidth(line,f.size)<=920));
    assert.deepEqual(asset.viewBox,{w:1032,h:430});
    const expected=f.lines.map((line,j)=>`<text id="claim${j}" x="56" y="${92+j*90}" font-size="${f.size}" fill="#193554">${line}</text>`).join("");
    assert.equal(asset.svg,applyHandTextMode(expected).svg,"all original line glyphs must compile exactly");
  }
  const lib=loadLibrary(prepared.assets);
  const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
  const project=scaffoldWhiteboardProject({videoId:"bounded-wrap",topic:"Unrelated source topics",scenes,fitSceneClockToInk:true,readabilityHold:true,geometry,viewBoxByAsset:lib.libraryIndex.viewBoxByAsset,sourceVisuals:prepared.visuals});
  assert.ok(validateWhiteboardProject(project,lib.libraryIndex).project);
  assert.equal(project.width,1920);assert.equal(project.height,1080);
  for(const [i,scene] of project.scenes.entries()){
    const asset=prepared.assets[i];const extracted=lib.extracted.get(asset.id);
    assert.ok(extracted&&extracted.paths.length>0&&extracted.texts.length===0&&extracted.rejected.length===0);
    const {placement}=scene.placements[0];
    assert.ok(fixture[i].size*placement.scale>=56,"nominal native 1080p font must not shrink below 56px");
    assert.equal(scene.narration,scenes[i].narration);
    for(const p of extracted.paths){
      // The native Hershey line compiler yields only M/L paths. Confirm
      // actual stroke envelope fits the asset and its native hero placement.
      assert.ok(/^[ML0-9. ,+-]+$/u.test(p.d));
      const xy=p.d.match(/-?\d+(?:\.\d+)?/gu)?.map(Number)??[];
      assert.ok(xy.length>=4&&xy.length%2===0);
      const radius=p.strokeWidth/2;
      for(let j=0;j<xy.length;j+=2){
        const x=xy[j],y=xy[j+1];
        assert.ok(x-radius>=0&&x+radius<=asset.viewBox.w&&y-radius>=0&&y+radius<=asset.viewBox.h,"ink clipped in source asset");
        assert.ok(placement.x+(x-radius)*placement.scale>=0&&placement.x+(x+radius)*placement.scale<=project.width);
        assert.ok(placement.y+(y-radius)*placement.scale>=0&&placement.y+(y+radius)*placement.scale<=project.height);
      }
    }
    assert.ok(scene.durationMs&&scene.durationMs>0);
    assert.ok(beatSceneEvents(scene,scene.durationMs,geometry).length>0);
  }
  for(const narration of [
    "Computer technicians investigate intermittent faults through systematic documentation and measurement.",
    "An exceptionallylongunbrokenwordidentificationtokenrequiresmorethanonewholelinewidth.",
    "This is a long sentence that is deliberately constructed so that it exceeds the one hundred and ten characters limit by enough.",
    "Unsupported typography uses 漢字 in a complete statement.",
  ]){
    assert.throws(()=>prepareSourceSceneVisuals({videoId:"refused-wrap",scenes:[{index:1,narration}],catalog:[]}),/no unambiguous drawable/);
  }
  console.log("Bounded source handwriting: exact legacy bytes, complete 58/60/64/56-unit statements, native 1080p ink geometry and refusal guards passed");
}

// The reviewed-only relation treatment must preserve the exact claim, not
// just a keyword match. Its native ink / printed text and clock are bounded.
{
  const {sourceRelation}=await import("../src/lib/ibismuh/whiteboard/source-relation");
  const {resolveQualityLaws}=await import("../src/lib/ibismuh/whiteboard/quality-profile");
  const claims=[
    "Oxygen producing photosynthesis has an important role in maintaining oxygen in our air.",
    "A plant can transform light energy into chemical energy.",
    "The loaded carts carry their parcels to the designated loading area.",
    "The technician can later break down the reported faults during diagnosis.",
    "In this process, water is split and oxygen is released.",
  ];
  const scenes=claims.map((narration,i)=>({index:i+1,narration,claimId:createHash("sha256").update(narration).digest("hex")}));
  const prepared=prepareSourceSceneVisuals({videoId:"reviewed-relation",scenes,catalog:[]});
  const lib=loadLibrary(prepared.assets);
  const geometry=buildGeometry([...lib.extracted].map(([id,ex])=>({id,paths:ex.paths})));
  const project=scaffoldWhiteboardProject({topic:"Reviewed relations",scenes:scenes.map(s=>({...s,title:"Reviewed claim"})),fitSceneClockToInk:true,readabilityHold:true,geometry,viewBoxByAsset:lib.libraryIndex.viewBoxByAsset,sourceVisuals:prepared.visuals});
  assert.ok(validateWhiteboardProject(project,lib.libraryIndex).project);
  for(const [i,scene] of scenes.entries()){
    const visual=prepared.visuals.get(scene.index);assert.equal(visual?.kind,"source-relation");const intent=visual?.relation;assert.ok(intent);
    assert.equal(intent.claimId,scene.claimId);assert.equal(intent.narrationHash,scene.claimId);
    const spans=[...intent.labels,...(intent.arrowConnector?[intent.arrowConnector]:[])].sort((a,b)=>a.start-b.start);
    assert.ok(intent.labels.length<=4);assert.equal(spans.map(s=>s.text).join(" ")+".",scene.narration);
    for(const s of spans)assert.equal(scene.narration.slice(s.start,s.end),s.text);
    assert.ok(visual);const asset=lib.assets.get(visual.assetId);assert.ok(asset);const ex=lib.extracted.get(asset.id);assert.ok(ex);
    const native=project.scenes[i];assert.equal(native.narration,scene.narration);assert.equal(native.durationMs,intent.drawClockMs);
    assert.ok(intent.plannedMs<=intent.budgetMs);
    assert.equal(intent.annotationMode,"printed-native-reveal");
    assert.ok(ex.texts.every(t=>t.size*native.placements[0].placement.scale>=56));
    const seat=native.placements[0].placement;
    const g=geometry.get(asset.id);assert.ok(g);
    for(const path of ex.paths){
      const segments=g.paths.get(path.id);assert.ok(segments);
      for(const segment of segments)for(const point of segment.points){
        const r=path.strokeWidth/2;
        assert.ok(point.x-r>=0&&point.y-r>=0&&point.x+r<=asset.viewBox.w&&point.y+r<=asset.viewBox.h);
        assert.ok(seat.x+(point.x-r)*seat.scale>=0&&seat.y+(point.y-r)*seat.scale>=0);
        assert.ok(seat.x+(point.x+r)*seat.scale<=project.width&&seat.y+(point.y+r)*seat.scale<=project.height);
      }
    }
    for(const t of ex.texts){
      assert.ok(t.x>=0&&t.y-t.size>=0&&t.x+measureHandWidth(t.content,t.size)<=asset.viewBox.w&&t.y+t.size/4<=asset.viewBox.h);
    }
    const events=beatSceneEvents(native,intent.drawClockMs,geometry,new Map([...lib.assets.values()].map(a=>[a.id,a.tags])),undefined,undefined,resolveQualityLaws(project.qualityProfile),{fps:project.fps});
    assert.equal(events.filter(e=>e.type==="draw_path").length,intent.pathCount);
    assert.equal(events.filter(e=>e.type==="write_text").length,intent.textCount);
    assert.equal(intent.visibleTailMs,intent.plannedMs-Math.ceil(Math.max(...events.map(e=>e.startMs+e.durationMs))));assert.ok(intent.visibleTailMs>=600);
    for(const [j,l] of intent.labels.entries()){const rows=events.filter(e=>e.type==="write_text"&&e.textId.startsWith("label"+j+"-line"));assert.ok(rows.length);assert.ok(intent.plannedMs-Math.ceil(Math.max(...rows.map(e=>e.startMs+e.durationMs)))>=300+250*l.text.split(" ").length);}
    if(i===1){
      assert.equal(intent.arrowConnector?.text,"into");
      assert.ok(asset.svg.includes("L 80 ") && asset.svg.includes("L 93 "));
      assert.ok(!intent.labels.some(s=>s.text==="into"));
    }else assert.equal(intent.arrowConnector,undefined);
    const old=prepareSourceSceneVisuals({videoId:"reviewed-relation",scenes:[{index:scene.index,narration:scene.narration}],catalog:[]});
    assert.notEqual(old.visuals.get(scene.index)?.kind,"source-relation","unreviewed input must remain on the prior path");
  }
  for(const narration of [
    "Plants do not transform light into energy.",
    "It is false that plants transform light into energy.",
    "A person says plants transform light into energy.",
    "A plant might transform light into energy.",
    "A plant transforms light into energy while growing.",
    "A plant transforms light into energy and produces sugar.",
    "A plant that captures light transforms it into energy.",
    "A plant can transform light into energy if conditions change.",
    "Plants transform light into energy, unlike animals.",
    "Plants transform light into energy 漢字.",
  ]) assert.equal(sourceRelation(narration),null,narration);
  console.log("Reviewed relation: exact claim spans/connector, native completing path/text schedule, readable labels, old/unreviewed and unsupported semantic refusals passed");
}
