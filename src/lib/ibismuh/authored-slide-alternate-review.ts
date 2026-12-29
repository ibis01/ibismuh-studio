// Source-bound editorial observations and explicit alternate comparison. No jobs,
// asset reads, providers, persistence or authorization beyond the existing draft.
import { canonicalStringify } from "./canonical";
import { exact, obj, refuse } from "./authored-slides-source";
import { directAuthoredSlides, verifyAuthoredDirectionDraft } from "./authored-slide-direction";
import { inspectEditorialPlan, type EditorialReview } from "./authored-slide-editorial-review";
import type { AuthoredSlideDirectionDraft } from "./authored-slide-direction-contract";
import { estimateNarrationMs } from "./planners";
import { atomizeNarration } from "./planners/story";

export type EditorialObservations = Extract<EditorialReview,{status:"evaluated"}>;
export interface AuthoredAlternateReview {
  version:1;
  draftFingerprint:string;
  observations:EditorialObservations;
  alternate?:{
    sceneRef:string;
    fingerprint:string;
    observations:EditorialObservations;
    losesOrderedSteps:boolean;
    retainedAssetIds:string[];
  };
}
function observations(draft:AuthoredSlideDirectionDraft):EditorialObservations {
  const report=inspectEditorialPlan(draft,draft.rows,{estimateSpeechMs:estimateNarrationMs,atomize:atomizeNarration,allowedCandidateIds:new Set(draft.rows.flatMap(r=>r.candidates.map(c=>c.asset.assetId)))});
  if(report.status!=="evaluated")return refuse("The signed draft no longer satisfies the editorial source contract",409);
  return report;
}
export async function reviewAuthoredAlternate(raw:unknown):Promise<AuthoredAlternateReview>{
  const request=obj(raw);
  if(request.action!=="inspect"&&request.action!=="compare")return refuse("Unsupported editorial review action");
  exact(request,request.action==="inspect"?["action","draft","expectedFingerprint"]:["action","draft","expectedFingerprint","alternate","expectedAlternateFingerprint","sceneRef"]);
  const draft=await verifyAuthoredDirectionDraft(request.draft,request.expectedFingerprint);
  const review=observations(draft);
  const base:AuthoredAlternateReview={version:1,draftFingerprint:draft.draftFingerprint,observations:review};
  if(request.action==="inspect")return base;
  const alternate=await verifyAuthoredDirectionDraft(request.alternate,request.expectedAlternateFingerprint);
  if(typeof request.sceneRef!=="string")return refuse("Select an exact scene reference");
  const target=draft.rows.findIndex(r=>r.sceneRef===request.sceneRef);
  if(target<0||alternate.draftFingerprint===draft.draftFingerprint)return refuse("Alternate does not match the selected scene",409);
  // Recompute the existing deterministic action under current catalog authority.
  // This pins every source field, peer, role, timing and candidate and refuses
  // a different valid signed result even from this same actor.
  const expected=await directAuthoredSlides({action:"regenerate",draft,sceneRef:request.sceneRef,expectedFingerprint:draft.draftFingerprint});
  if(canonicalStringify(expected)!==canonicalStringify(alternate))return refuse("Alternate does not match the current scene and source",409);
  const previous=draft.rows[target],next=alternate.rows[target];
  const retainedAssetIds=previous.candidates.filter(c=>next.candidates.some(n=>canonicalStringify(n.asset)===canonicalStringify(c.asset))).map(c=>c.asset.assetId);
  return {...base,alternate:{sceneRef:request.sceneRef,fingerprint:alternate.draftFingerprint,observations:observations(alternate),losesOrderedSteps:previous.layout==="steps"&&next.layout!=="steps",retainedAssetIds}};
}
