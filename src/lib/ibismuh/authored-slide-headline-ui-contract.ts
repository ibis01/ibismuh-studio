// Browser-only response verification. The server freshly verifies the signed
// draft and current catalog; local equality is not server authorization.
import {reviewVerifiedHeadlineDraft,type HeadlineChoice,type HeadlineReviewResponse} from "./authored-slide-headline-contract";
type RuleDraft={draftFingerprint:string;contentPolicy:"standard"|"sensitive";rows:readonly {sceneRef:string;headline:string;narration:string}[]};
type Inspection=Extract<HeadlineReviewResponse,{action:"headline-inspect"}>;
export function exactHeadlineInspection(value:unknown,draft:RuleDraft,sceneRef:string):Inspection|null{
  try{
    const expected=reviewVerifiedHeadlineDraft({action:"headline-inspect",draft,expectedFingerprint:draft.draftFingerprint,sceneRef},draft);
    return expected.action==="headline-inspect"&&JSON.stringify(value)===JSON.stringify(expected)?expected:null;
  }catch{return null;}
}
export function exactHeadlineConfirmation(value:unknown,fingerprint:string,choices:readonly HeadlineChoice[]):boolean{
  return choices.length>0&&JSON.stringify(value)===JSON.stringify({version:1,method:"source-literal",draftFingerprint:fingerprint,action:"headline-confirm",choices});
}
