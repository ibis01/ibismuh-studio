// Pure request/selection validation. This is NOT draft authorization: the
// server must first reverify its existing signed draft and current catalog.
import {reviewAuthoredSlideHeadline,type HeadlineReview} from "./authored-slide-headline-review";

export interface HeadlineChoice {
  sceneRef:string;
  start:number;
  end:number;
  text:string;
}
export type HeadlineReviewRequest=
 | {action:"headline-inspect";draft:unknown;expectedFingerprint:string;sceneRef:string}
 | {action:"headline-confirm";draft:unknown;expectedFingerprint:string;choices:HeadlineChoice[]};
export type HeadlineReviewResponse=
 | {version:1;action:"headline-inspect";method:"source-literal";draftFingerprint:string;sceneRef:string;review:HeadlineReview}
 | {version:1;action:"headline-confirm";method:"source-literal";draftFingerprint:string;choices:HeadlineChoice[]};

export class HeadlineReviewRefusal extends Error {
  constructor(message:string,public readonly status:400|409=400){super(message);this.name="HeadlineReviewRefusal";}
}
const fail=(message:string,status:400|409=400):never=>{throw new HeadlineReviewRefusal(message,status);};
function obj(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))return fail("Expected an exact headline review object");
  return value as Record<string,unknown>;
}
function exact(value:Record<string,unknown>,keys:readonly string[]){
  if(Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))return fail("Unexpected headline review fields");
}
const scene=(raw:unknown):string=>{
  if(typeof raw!=="string"||!/^s(?:[1-9]|10)$/.test(raw))return fail("Select an exact scene reference");
  return raw;
};
function choice(raw:unknown):HeadlineChoice{
  const r=obj(raw);exact(r,["sceneRef","start","end","text"]);
  const start=r.start,end=r.end,text=r.text;
  if(typeof start!=="number"||typeof end!=="number"||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||
     start<0||end<=start||end>3000||typeof text!=="string"||text.length<1||text.length>40||text.length!==end-start)
    return fail("Provide an exact headline excerpt and source span");
  return {sceneRef:scene(r.sceneRef),start,end,text};
}
export function isHeadlineReviewAction(raw:unknown):boolean{
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return false;
  const action=(raw as {action?:unknown}).action;
  return action==="headline-inspect"||action==="headline-confirm";
}
export function parseHeadlineReview(raw:unknown):HeadlineReviewRequest{
  const r=obj(raw);
  if(r.action!=="headline-inspect"&&r.action!=="headline-confirm")return fail("Unsupported headline review action");
  exact(r,r.action==="headline-inspect"?["action","draft","expectedFingerprint","sceneRef"]:["action","draft","expectedFingerprint","choices"]);
  if(typeof r.expectedFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(r.expectedFingerprint))return fail("Draft fingerprint changed",409);
  const base={draft:r.draft,expectedFingerprint:r.expectedFingerprint};
  if(r.action==="headline-inspect")return {action:r.action,...base,sceneRef:scene(r.sceneRef)};
  if(!Array.isArray(r.choices)||r.choices.length<1||r.choices.length>10)return fail("Choose one to ten reviewed headline excerpts");
  const choices=r.choices.map(choice);
  if(new Set(choices.map(c=>c.sceneRef)).size!==choices.length)return fail("Choose only one headline per scene");
  return {action:r.action,...base,choices};
}
interface VerifiedHeadlineDraft {
  draftFingerprint:string;
  contentPolicy:"standard"|"sensitive";
  rows:readonly {sceneRef:string;headline:string;narration:string}[];
}
/** Compute advice only from the caller's already verified draft. No side effects. */
export function reviewVerifiedHeadlineDraft(request:HeadlineReviewRequest,draft:VerifiedHeadlineDraft):HeadlineReviewResponse{
  if(draft.draftFingerprint!==request.expectedFingerprint)return fail("Draft fingerprint changed",409);
  if(draft.rows.length<8||draft.rows.length>10||new Set(draft.rows.map(r=>r.sceneRef)).size!==draft.rows.length)
    return fail("Headline review draft scene references changed",409);
  const base={version:1 as const,method:"source-literal" as const,draftFingerprint:draft.draftFingerprint};
  function review(sceneRef:string){
    const row=draft.rows.find(r=>r.sceneRef===sceneRef);
    if(!row)return fail("Unknown scene in the verified draft",409);
    return reviewAuthoredSlideHeadline({narration:row.narration,headline:row.headline,contentPolicy:draft.contentPolicy});
  }
  if(request.action==="headline-inspect")return {...base,action:request.action,sceneRef:request.sceneRef,review:review(request.sceneRef)};
  // Transaction-free, all-or-nothing validation: no selections are accepted
  // unless every exact requested span still matches the freshly derived cues.
  const choices=request.choices.map(selected=>{
    const result=review(selected.sceneRef);
    const cue=result.cues.find(c=>c.start===selected.start&&c.end===selected.end&&c.text===selected.text);
    if(!cue)return fail("Headline excerpt is no longer an available reviewed choice",409);
    return {sceneRef:selected.sceneRef,start:cue.start,end:cue.end,text:cue.text};
  });
  return {...base,action:request.action,choices};
}
