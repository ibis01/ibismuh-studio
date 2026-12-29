// Advisory, rule-based draft only. Never a rendered/approved deck.
import type { AuthoredSlideAspect, AuthoredSlideAssetDTO } from "./authored-slides-contract";
export interface AuthoredSlideDirectionInput {
  topic:string; script:string; aspect:AuthoredSlideAspect; audience:string; purpose:string;
  contentPolicy:"standard"|"sensitive";
}
export interface AuthoredSlideDirectionRow {
  sceneRef:string; role:"opening"|"development"|"closing"; objective:string;
  headline:string; layout:"statement"|"steps"; durationMs:number; narration:string; steps?:string[];
  visualBrief:string; candidates:{asset:AuthoredSlideAssetDTO;matchReason:string}[];
  timing:"estimated"; estimatedSpeechMs:number; motionSuggestion:string; variant:0|1;
}
export interface AuthoredSlideDirectionDraft extends AuthoredSlideDirectionInput {
  version:1; method:"rule-based"; draftFingerprint:string; catalogFingerprint:string;
  rows:AuthoredSlideDirectionRow[]; musicSuggestion:"off"; warnings:string[];
}
export type AuthoredSlideDirectionRequest =
  ({action:"direct"} & AuthoredSlideDirectionInput) |
  {action:"regenerate";draft:AuthoredSlideDirectionDraft;sceneRef:string;expectedFingerprint:string};
