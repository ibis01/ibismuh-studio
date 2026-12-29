import assert from "node:assert/strict";
import { directVisualStory } from "../src/lib/ibismuh/visual-director";

const scenes = [
  { id: "s1", index: 1, narration: "The caravan crosses the desert road.", visualIntent: "caravan crossing desert" },
  { id: "s2", index: 2, narration: "Then the guide maps the valley from a quiet camp.", visualIntent: "guide maps valley" },
  { id: "s3", index: 3, narration: "The discovery gives the travelers hope for the future.", visualIntent: "discovery and hope" },
];

const result = directVisualStory(scenes, {
  topic: "trade routes",
  tone: "documentary",
  characterName: "Amina",
  style: "cinematic natural light",
  palette: ["ochre", "teal"],
});

assert.equal(result.mode, "deterministic-offline");
assert.equal(result.shots.length, 3);
assert.equal(result.sourceSceneCount, 3);
assert.equal(result.narrationCoveredExactly, true);
assert.equal(result.shots[0].narration, scenes[0].narration);
assert.match(result.shots[0].action, /moving/);
assert.match(result.shots[0].setting, /desert/);
assert.deepEqual(result.shots[0].continuity.characters, ["Amina"]);
assert.deepEqual(result.shots[0].continuity.colorPalette, ["ochre", "teal"]);
assert.equal(result.shots[0].assetNeeds.preferredType, "existing");
assert.equal(result.shots[0].assetNeeds.fallbackAllowed, true);
assert.ok(result.shots.every((shot) => shot.assetNeeds.searchTerms.length > 0));
assert.equal(result.shots[1].setting, "a valley");
assert.match(result.shots[2].mood, /hopeful/);

const repeat = directVisualStory(scenes, { topic: "trade routes", tone: "documentary", characterName: "Amina", style: "cinematic natural light", palette: ["ochre", "teal"] });
assert.deepEqual(result, repeat, "same scenes and context must produce the same briefs");
console.log("KB-02 Visual Director: 12 checks passed");

// KB-DIR01: regress the real Director + retrieval path, but never wire the
// additional advisory into production. All records and measured clocks below
// are synthetic metadata fixtures, no media, provider or renderer requests.
import { buildSceneStoryAssetReview, matchStoryAsset, type StoryAssetRecord, type SceneStoryAssetReview } from "../src/lib/ibismuh/story-asset-catalog";
import { inspectSourceGroundedVisuals, type MeasuredVisualClock, type CreatorVisualState } from "../src/lib/ibismuh/kb-source-grounded-advice";
import { storyBoundaryClock } from "../src/lib/ibismuh/story-boundary";
import { allocateStoryTransitionFrames } from "../src/lib/ibismuh/story-transition-clock";
import type { LaneScene } from "../src/lib/ibismuh/planner-types";

const kettle: StoryAssetRecord = {
  id:"fixture-kettle",kind:"video",durationMs:5000,mutedVideoVerified:true,checksum:"a".repeat(64),
  sourceUrl:"https://example.test/synthetic-stock",license:{spdx:"CC0-1.0",approved:true,sourceUrl:"https://creativecommons.org/publicdomain/zero/1.0/"},
  width:1280,height:720,aspectRatio:1280/720,subject:["kettle"],action:["boiling"],palette:[],safetyFlags:[],
  previewKey:"fixture/preview.jpg",storageKey:"fixture/stock.mp4",provenance:"stock",rightsStatus:"approved",faceStatus:"none",
};
const freeCreator: CreatorVisualState={renderingActive:false,choiceLocked:false,creatorMotion:false};
const scene=(narration:string):LaneScene=>({id:"scene-a",index:0,narration,visualIntent:"",estimatedDurationMs:12000});
function fixture(narration:string, assets:readonly StoryAssetRecord[]=[kettle], fadeMs=0) {
  const source=scene(narration);
  const shot=directVisualStory([source],{topic:"tea"}).shots[0];
  const review=buildSceneStoryAssetReview([shot],assets)[0];
  const outgoing=storyBoundaryClock([source,{...scene("Then the next scene unfolds."),id:"scene-b",index:1,
      ...(fadeMs?{storyBoundary:{version:2 as const,style:"fade" as const,requestedMs:fadeMs,fromSceneRef:"scene-a",toSceneRef:"scene-b"}}:{})}],
    [{id:"b1",sceneRef:"scene-a",narrationWindow:{startMs:0,endMs:4000},visualIntent:""},
     {id:"b2",sceneRef:"scene-b",narrationWindow:{startMs:4000,endMs:8000},visualIntent:""}],8000,30,true);
  assert(outgoing);
  const measured:MeasuredVisualClock={basis:"measured-transition-aware",sceneId:source.id,narration,boundary:"compatible",sceneRefs:["scene-a","scene-b"],clock:outgoing.clock};
  return {source,shot,review,measured};
}
function observation(f:ReturnType<typeof fixture>, review:SceneStoryAssetReview=f.review, clock:MeasuredVisualClock|null=f.measured) {
  const a=inspectSourceGroundedVisuals(f.source,f.shot,review,freeCreator,clock);
  assert.equal(a.status,"observed");
  if(a.status!=="observed")throw Error("Expected existing candidate observation");
  return a.candidates[0];
}
const inventory=fixture("A volunteer records inventory labels beside a shelf.");
assert.equal(matchStoryAsset(inventory.shot,[kettle]).candidates[0].score,70,"real legacy retrieval exposes topic-only subject/action false positive");
assert.equal(inventory.review.selection.status,"candidate");
const weak=observation(inventory);
assert.equal(weak.evidence,"review-only");
assert.deepEqual(weak.subjectPhrases,[]);assert.deepEqual(weak.actionPhrases,[]);
assert.ok(weak.reasons.includes("no-literal-subject") && weak.reasons.includes("no-distinct-literal-action"));

// Bounded repeated-token stress: a long source doesn't turn repeated
// occurrences into independent evidence or require a quadratic hit-pair list.
const repeated=fixture("kettle ".repeat(2600).trim(),[{...kettle,subject:["kettle"],action:["kettle"]}]);
assert.equal(observation(repeated).evidence,"review-only");
const positive=fixture("The kettle is boiling water.");
const provenWindow=observation(positive);
assert.equal(provenWindow.evidence,"stock-motion-observation");
assert.deepEqual(provenWindow.subjectPhrases,["kettle"]);assert.deepEqual(provenWindow.actionPhrases,["boiling"]);
assert.equal(provenWindow.sourceFrameCount,120);assert.equal(provenWindow.requiredDurationMs,4000);
assert.deepEqual(positive.measured.clock,allocateStoryTransitionFrames([4000,4000],30),"real measured beat binding and allocator agree with fixture");
const faded=fixture(positive.source.narration,[kettle],1034);
assert.equal(faded.measured.clock.scenes[0].sourceFrameCount,151);
const insufficient=observation(faded);
assert.equal(insufficient.requiredDurationMs,5034);assert.equal(insufficient.evidence,"review-only");assert.ok(insufficient.reasons.includes("insufficient-source-duration"));
assert.ok(observation(fixture(positive.source.narration,[{...kettle,durationMs:3999}])).reasons.includes("insufficient-source-duration"));
assert.equal(observation(fixture(positive.source.narration,[{...kettle,durationMs:4000}])).evidence,"stock-motion-observation");

for(const clock of [null,{...positive.measured,boundary:"unknown" as const},{...positive.measured,boundary:"conflict" as const},
  {...positive.measured,sceneId:"other"},{...positive.measured,narration:"wrong"},
  {...positive.measured,sceneRefs:["scene-a","scene-a"]},
  {...positive.measured,clock:{...positive.measured.clock,fps:0}},
  {...positive.measured,clock:{...positive.measured.clock,totalFrames:121}},
  {...positive.measured,clock:{...positive.measured.clock,scenes:positive.measured.clock.scenes.map((w,i)=>i===0?{...w,sourceFrameCount:119}:w)}}]) {
  const o=observation(positive,positive.review,clock);
  assert.equal(o.evidence,"review-only");assert.ok(o.reasons.includes("measured-boundary-clock-unavailable-or-invalid"));
}
assert.equal(observation(fixture("The kettle is not boiling water.")).evidence,"review-only");
assert.equal(observation(fixture("The kettle isn't boiling water.")).evidence,"review-only");
assert.equal(observation(fixture("The kettle remains idle.",[{...kettle,subject:["kettle"],action:["kettle"]}])).evidence,"review-only","same literal word cannot double as independent evidence");
assert.equal(observation(fixture("The kettle is boiling water.",[{...kettle,subject:["kettle"],action:["boiling water tea"]}])).evidence,"review-only","partial phrase cannot stand in for the full metadata");
assert.equal(observation(fixture(positive.source.narration,[{...kettle,subject:["kettle","not kettle"]}])).evidence,"review-only","conflicting negated metadata is not positive evidence");
const still=fixture(positive.source.narration,[{...kettle,id:"still",kind:"image",action:[]}]);
assert.equal(observation(still).evidence,"still-source-observation");
assert.equal(observation(still,still.review,null).evidence,"review-only");
const malformedStill={...still.review,match:{...still.review.match,candidates:still.review.match.candidates.map(c=>({...c,asset:{...c.asset,action:undefined as unknown as string[]}}))}};
assert.ok(observation(still,malformedStill).reasons.includes("malformed-metadata"));
assert.equal(observation(fixture("The kettle is boiling water.",[{...kettle,kind:"garbage" as "image"}])).evidence,"review-only");
const generic=fixture("A documentary image shows the visual scene.",[{...kettle,kind:"image",subject:["image","scene"],action:[]}]);
// Legacy retrieval itself may correctly refuse generic terms. Never resurrect them.
assert.equal(generic.review.match.status,"no-match");
assert.equal(inspectSourceGroundedVisuals(generic.source,generic.shot,generic.review,freeCreator,generic.measured).status,"no-match");
for(const asset of [{...kettle,mutedVideoVerified:false},{...kettle,provenance:"upload" as const},{...kettle,rightsStatus:"restricted" as const},{...kettle,safetyFlags:["unsafe"]}]) {
  const f=fixture(positive.source.narration,[asset]);
  assert.equal(f.review.match.status,"no-match");
  assert.equal(inspectSourceGroundedVisuals(f.source,f.shot,f.review,freeCreator,f.measured).status,"no-match","existing eligibility never resurrected");
}
const islamic=buildSceneStoryAssetReview([positive.shot],[{...kettle,faceStatus:"prominent"}],{islamicHistory:true})[0];
assert.equal(islamic.match.status,"no-match");assert.equal(inspectSourceGroundedVisuals(positive.source,positive.shot,islamic,freeCreator,positive.measured).status,"no-match");
// Malformed future caller cannot obtain a stock observation merely by
// presenting a valid-looking match with stale silence/provenance metadata.
for(const patch of [{mutedVideoVerified:false},{provenance:"upload" as const},{durationMs:NaN}]) {
  const review={...positive.review,match:{...positive.review.match,candidates:positive.review.match.candidates.map(c=>({...c,asset:{...c.asset,...patch}}))}};
  assert.ok(observation(positive,review).reasons.includes("stock-duration-or-silence-unverified"));
}
for(const status of ["selected","approved","declined"] as const) {
  const review={...positive.review,selection:{...positive.review.selection,status,assetId:status==="declined"?null:kettle.id}};
  assert.equal(inspectSourceGroundedVisuals(positive.source,positive.shot,review,freeCreator,positive.measured).status,"preserve-choice");
}
for(const creator of [{...freeCreator,renderingActive:true},{...freeCreator,choiceLocked:true},{...freeCreator,creatorMotion:true}]) {
  assert.equal(inspectSourceGroundedVisuals(positive.source,positive.shot,positive.review,creator,positive.measured).status,"preserve-choice");
}
assert.equal(inspectSourceGroundedVisuals(positive.source,positive.shot,positive.review,{...freeCreator,choiceLocked:undefined as unknown as boolean},positive.measured).status,"review-only");
assert.equal(inspectSourceGroundedVisuals({...positive.source,storyMotion:{} as NonNullable<LaneScene["storyMotion"]>},positive.shot,positive.review,freeCreator,positive.measured).status,"preserve-choice");
for(const review of [{...positive.review,narration:"tampered"},{...positive.review,sceneId:"different"},{...positive.review,match:{...positive.review.match,narration:"old"}},
  {...positive.review,selection:{...positive.review.selection,status:"unknown" as "candidate"}},
  {...positive.review,selection:{...positive.review.selection,assetId:"different"}},
  {...positive.review,match:{...positive.review.match,candidates:[positive.review.match.candidates[0],positive.review.match.candidates[0]]}}]) {
  assert.equal(inspectSourceGroundedVisuals(positive.source,positive.shot,review,freeCreator,positive.measured).status,"review-only");
}
assert.equal(inspectSourceGroundedVisuals(positive.source,{...positive.shot,sceneId:"wrong"},positive.review,freeCreator,positive.measured).status,"review-only");
const two=fixture(positive.source.narration,[{...kettle,id:"b"},{...kettle,id:"a",kind:"image"}]);
function deepFreeze<T>(v:T):T {if(v!==null&&typeof v==="object"){for(const x of Object.values(v))deepFreeze(x);Object.freeze(v);}return v;}
deepFreeze(two);const before=JSON.stringify(two);
const advice=inspectSourceGroundedVisuals(two.source,two.shot,two.review,deepFreeze({...freeCreator}),two.measured);
assert.equal(advice.status,"observed");
if(advice.status==="observed")assert.deepEqual(advice.candidates.map(c=>c.assetId),two.review.match.candidates.map(c=>c.asset.id),"preserve existing order, never rerank");
assert.equal(JSON.stringify(two),before);assert.deepEqual(advice,inspectSourceGroundedVisuals(two.source,two.shot,two.review,freeCreator,two.measured));
console.log("KB-DIR01: actual retrieval regression (legacy score 70), exact source evidence, transition post-roll, preserve/no-match and immutable advisory checks passed");
