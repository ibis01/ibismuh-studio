// KB-DIR02: read-only binding for the existing source-grounded advisor.
// No media reads, provider calls, or approval authority.
import { createHash } from "node:crypto";
import type { ProjectState } from "./api-dto";
import { canonicalStringify } from "./canonical-json";
import { audioReceiptHash, parseAudioReceipt } from "./audio-receipt";
import { localNarrationTextHash, narrationReceiptMatchesVoice } from "./providers/story-local-tts";
import { db } from "./tenant-db";
import { orgId } from "./tenant";
import { HttpError, loadProjectRow, requireCurrentRevisionRow, mapPlanRevision, mapAsset, parseBriefRow } from "./dto-mappers";
import { storyBoundaryClock, assertStoryBoundaryTimeline } from "./story-boundary";
import type { MeasuredVisualClock } from "./kb-source-grounded-advice";

type ReviewState = Pick<ProjectState,"brief"|"planRevision"|"assets"|"audioReceipt"|"narrationAssetId">;
export function adviceDigest(value: unknown): string {
  return createHash("sha256").update(canonicalStringify(value)).digest("hex");
}
export async function readOnlyStoryReviewState(id:string):Promise<ReviewState> {
  const project=await loadProjectRow(id);
  if(project.lane!=="story")throw new HttpError(400,"Visual advice requires Scene Story");
  const row=await requireCurrentRevisionRow(project);
  const planRevision=mapPlanRevision(row);
  const brief=parseBriefRow(project.briefJson);
  if(planRevision.fingerprint!==planRevision.plan.fingerprint||planRevision.briefHash!==planRevision.plan.briefHash||
    adviceDigest(brief)!==planRevision.briefHash)throw new HttpError(409,"Current brief or plan changed; compile and reload");
  const assets=(await db.assetRecord.findMany({where:{projectId:id,organizationId:orgId()},orderBy:{createdAt:"asc"}})).map(mapAsset);
  const receipt=await db.audioReceiptRecord.findFirst({where:{projectId:id,organizationId:orgId()},orderBy:[{createdAt:"desc"},{id:"desc"}]});
  let audioReceipt:ReviewState["audioReceipt"]=null;
  try {
    if(receipt) {
      const parsed=parseAudioReceipt(receipt.receiptJson);
      if(parsed.sourceHash===receipt.sourceHash&&parsed.durationMs===receipt.durationMs&&
        narrationReceiptMatchesVoice(parsed,project.voice,planRevision.plan.narration.text))audioReceipt=parsed;
    }
  } catch{/* absent/corrupt receipt has no positive clock authority */}
  return {brief,planRevision,assets,audioReceipt,narrationAssetId:audioReceipt?receipt?.narrationAssetId??null:null};
}
export function measuredAdviceClock(state:ReviewState,sceneId:string,stockPeers:ReadonlySet<string>):MeasuredVisualClock|null {
  try {
    const revision=state.planRevision, receipt=state.audioReceipt;
    if(!revision||!receipt)return null;
    const {plan,laneScenes:scenes}=revision;
    const asset=state.assets.find(a=>a.id===state.narrationAssetId&&a.kind==="audio");
    if(!asset||asset.contentHash!==receipt.sourceHash||asset.durationMs!==receipt.durationMs||!plan.audioReceipt||
      audioReceiptHash(plan.audioReceipt)!==audioReceiptHash(receipt)||
      typeof plan.narration.text!=="string"||receipt.narrationTextHash!==localNarrationTextHash(plan.narration.text)||
      plan.narration.source!=="sentence-timestamps"||plan.narration.text!==scenes.map(s=>s.narration).join("\n\n"))return null;
    let cursor=0;
    for(let i=0;i<scenes.length;i++){
      const s=scenes[i], beat=plan.beats[i];
      const count=s.narration.trim().replace(/\s+/g," ").split(/(?<=[.!?…])\s+/).filter(Boolean).length;
      const spans=receipt.sentenceSpans.slice(cursor,cursor+count);
      if(!beat||beat.sceneRef!==s.id||spans.length!==count||!count||
        spans[0].startMs!==beat.narrationWindow.startMs||spans[count-1].endMs!==beat.narrationWindow.endMs)return null;
      cursor+=count;
    }
    if(cursor!==receipt.sentenceSpans.length)return null;
    const explicit=storyBoundaryClock(scenes,plan.beats,receipt.durationMs,plan.fps);
    const binding=explicit??storyBoundaryClock(scenes,plan.beats,receipt.durationMs,plan.fps,true);
    if(!binding)return null;
    if(explicit) {
      assertStoryBoundaryTimeline(scenes,plan.timeline.ops,explicit);
      // Existing worker rejects adjacent stock clips across authored overlap.
      if(scenes.some(s=>{const b=s.storyBoundary;return b&&b.style!=="cut"&&
        ((b.fromSceneRef===sceneId&&stockPeers.has(s.id))||(s.id===sceneId&&stockPeers.has(b.fromSceneRef)));}))return null;
    } else {
      // Legacy compositor rounds individual cuts. Do not pretend the newer
      // cumulative clock applies if a gap or rounding difference exists.
      if(plan.beats.some((b,i)=>b.narrationWindow.startMs!==(i?plan.beats[i-1].narrationWindow.endMs:0)||
        Math.max(1,Math.round((b.narrationWindow.endMs-b.narrationWindow.startMs)*plan.fps/1000))!==binding.clock.scenes[i].frameCount)||
        plan.beats.at(-1)?.narrationWindow.endMs!==receipt.durationMs)return null;
    }
    const scene=scenes.find(s=>s.id===sceneId);
    return scene?{basis:"measured-transition-aware",boundary:"compatible",sceneId,narration:scene.narration,sceneRefs:scenes.map(s=>s.id),clock:binding.clock}:null;
  }catch{return null;}
}
