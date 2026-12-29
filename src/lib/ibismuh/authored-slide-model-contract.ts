// Browser-safe advisory model contract. Never creates an approved deck.
import type { AuthoredSlideDirectionDraft, AuthoredSlideDirectionRow } from "./authored-slide-direction-contract";

export type ModelDirectionArc="hook"|"orientation"|"problem"|"explanation"|"demonstration"|"example"|"comparison"|"turning-point"|"conclusion"|"payoff"|"call-to-action"|"reflection";
export const MODEL_DIRECTION_ARCS_BY_ROLE:Readonly<Record<AuthoredSlideDirectionRow["role"],readonly ModelDirectionArc[]>>={
  opening:["hook","orientation","problem"],
  development:["explanation","demonstration","example","comparison","turning-point"],
  closing:["conclusion","payoff","call-to-action","reflection"]
};
export type ModelVisualTreatment="text"|"ordered-steps"|"review-photo";
export interface ModelDirectionIdentity {
  provider:string;model:string;modelDigest:string;execution:"configured-local"|"hermetic-mock";
  usage?:{promptTokens:number;resultTokens:number;deadlineMs:number};
}
export interface ModelDirectionProvenance extends ModelDirectionIdentity {
  requestFingerprint:string;resultFingerprint:string;
}
export interface ModelDirectionEditorial {
  evidenceQuote:string;arc:ModelDirectionArc;visualTreatment:ModelVisualTreatment;
  pacingRationale:string;musicRationale:string;candidateAssetIds:string[];
}
export interface ModelDirectionRow extends AuthoredSlideDirectionRow {
  modelDirection:ModelDirectionEditorial;provenance:ModelDirectionProvenance;
}
export interface ModelDirectionDraft extends Omit<AuthoredSlideDirectionDraft,"version"|"method"|"rows"> {
  version:2;method:"model-assisted";reviewStatus:"unreviewed";baseDraftFingerprint:string;
  rows:ModelDirectionRow[];provenance:ModelDirectionProvenance;
}
export interface ModelPlanningReplyRow extends ModelDirectionEditorial {
  sceneRef:string;headline:string;objective:string;visualBrief:string;motionSuggestion:string;
}
export interface ModelPlanningReply {rows:ModelPlanningReplyRow[]}
export interface ModelPlanningRequest {
  version:1;scope:"full"|"scene";sceneRef?:string;baseDraftFingerprint:string;
  previousDraftFingerprint?:string;
  input:Pick<AuthoredSlideDirectionDraft,"topic"|"aspect"|"audience"|"purpose"|"contentPolicy">&{
    rows:(Pick<AuthoredSlideDirectionRow,"sceneRef"|"role"|"narration"|"durationMs"|"estimatedSpeechMs"|"headline"|"steps"> &
      {candidateOptions:{assetId:string;matchReason:string}[];previousDirection?:Omit<ModelPlanningReplyRow,"sceneRef">})[];
  };
  requestFingerprint:string;
}
