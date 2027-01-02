// Proposal only. These are creator-review inputs, not an injected narration or scene fixture.
// Require an actual signed retrieved snapshot from normal Studio endpoint.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
export const topic = "Photosynthesis";
export const reviewedLead = {
 pageId:24544, revisionId:1393658225,
 excerptSha256:"b55efe50143e0118d7b43022ed16f1f79a4e27ac734f53256c6d5816ba6433c0",
};
export const candidateClaims = [
 [0,"Plants transform incoming sunlight into a form of energy their cells can use."],
 [0,"Algae and many cyanobacteria have the ability to capture light energy as well."],
 [1,"In the oxygen producing form, water is split and oxygen is given off."],
 [2,"The captured energy can be stored inside the chemical bonds of sugar molecules."],
 [2,"Plants and other photosynthetic organisms can store this energy in carbohydrates."],
 [3,"Cells can later break down these stored compounds during cellular respiration."],
 [4,"Oxygen producing photosynthesis has an important role in maintaining oxygen in our air."],
 [4,"Photosynthetic organisms provide much of the chemical energy that supports complex life."],
];
export function creatorReviewInput(snapshot, completedEvidenceSpans) {
 assert.equal(process.env.STUDIO_PROOF_CREATOR_REVIEW_APPROVED,"1","explicit owner approval required for these exact reviewed claims");
 assert.equal(snapshot.topic,topic);
 assert.equal(snapshot.kind,"retrieved-encyclopedia-excerpt");
 const src=snapshot.sources.find(s=>s.pageId===reviewedLead.pageId&&s.revisionId===reviewedLead.revisionId&&s.excerptSha256===reviewedLead.excerptSha256);
 assert.ok(src,"reviewed source revision/digest drift; stop");
 assert.equal(createHash("sha256").update(src.excerpt).digest("hex"),reviewedLead.excerptSha256);
 const spans=completedEvidenceSpans(src.excerpt);
 return {action:"review",topic,snapshot,reviewed:true,claims:candidateClaims.map(([i,text])=>{
  assert.ok(spans[i]); assert.ok(text.length<=110&&/^[\x20-\x7e]+$/.test(text));
  return {sourceId:src.id,start:spans[i].start,end:spans[i].end,text};
 })};
}

// Pure proof preflight. The passed clock functions are Studio's own native
// estimateProjectFrames/framePlanClock. Authored clocks stand senior over VO;
// one frame of safety avoids truncating a measured WAV after quantization.
export function measuredProofClock(project, voMs, estimateProjectFrames, framePlanClock) {
 assert.equal(Object.keys(voMs).length,project.scenes.length);
 const voice=new Map(project.scenes.map(scene=>{
  const ms=voMs[scene.id];assert.ok(typeof ms==="number"&&Number.isFinite(ms)&&ms>0,"missing actual scene audio");
  assert.ok(Number.isFinite(scene.durationMs)&&scene.durationMs>0,"expected explicit source relation clock");
  return [scene.id,ms];
 }));
 const plan=estimateProjectFrames(project,voice);
 const frameClock=framePlanClock(plan.sceneMs.map((ms,i)=>ms+plan.scenePauseMs[i]),project.fps);
 const marginMs=Math.ceil(1000/project.fps);
 const rows=project.scenes.map((scene,i)=>{
  const measuredMs=voice.get(scene.id),drawMs=plan.sceneMs[i],pauseMs=plan.scenePauseMs[i],deliveredMs=frameClock.scenes[i].deliveredSec*1000;
  const safe=deliveredMs+0.001>=measuredMs;
  const pacing=drawMs+pauseMs<=1.5*measuredMs+1800;
  return {sceneId:scene.id,measuredMs,drawMs,pauseMs,deliveredMs,marginMs,safe,pacing};
 });
 return {rows,allSafe:rows.every(r=>r.safe),pacingPass:rows.every(r=>r.pacing),totalSec:frameClock.totalSec};
}


