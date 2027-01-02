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
