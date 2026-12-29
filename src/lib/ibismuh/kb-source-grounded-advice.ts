// KB-DIR01: pure, unconnected review observations on the EXISTING match result.
// No retrieval, reranking, approval, rendering, provider or storage operations.
import type { LaneScene } from "./planner-types";
import type { VisualShotBrief } from "./visual-director";
import type { SceneStoryAssetReview, StoryAssetRecord } from "./story-asset-catalog";
import { validStoryVideoDuration } from "./story-asset-catalog";
import type { StoryTransitionClock } from "./story-transition-clock";
import { isStoryTransitionStyle } from "./story-boundary";

type SourceScene = Pick<LaneScene, "id" | "index" | "narration" | "storyMotion">;
export interface MeasuredVisualClock {
  // The future caller must bind this to the current immutable measured receipt,
  // ordered scene references and boundary definition. A string is not proof of
  // receipt provenance. This module only inspects the supplied frame arithmetic.
  basis: "measured-transition-aware";
  boundary: "compatible" | "unknown" | "conflict";
  sceneId: string;
  narration: string;
  sceneRefs: readonly string[];
  clock: StoryTransitionClock;
}
export interface CreatorVisualState {
  renderingActive: boolean;
  choiceLocked: boolean;
  creatorMotion: boolean;
}
export type CandidateObservation = {
  assetId: string;
  kind: "still" | "stock-motion" | "unknown";
  evidence: "still-source-observation" | "stock-motion-observation" | "review-only";
  reasons: string[];
  subjectPhrases: string[];
  actionPhrases: string[];
  sourceFrameCount: number | null;
  requiredDurationMs: number | null;
};
export type SourceGroundedAdvice =
  | { version: 1; status: "preserve-choice" | "review-only" | "no-match"; reason: string; candidates: [] }
  | { version: 1; status: "observed"; candidates: CandidateObservation[] };

/** Only exact contiguous normalized token phrases. No stemming, synonyms, AI
 * or topics. Unknown words and non-ASCII text are not semantically interpreted. */
const tokens = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const weak = new Set("a an and are as at by for from in into is it of on or the their this to was were with video still image photo picture visual scene shot subject action footage clip documentary cinematic generic editorial appropriate showing holding moving thing something someone people person object concept idea stock".split(" "));
const negations = new Set("not no never without neither nor cannot cant wont dont doesnt didnt isnt arent wasnt werent avoid avoids avoided lacks lack lacking absent instead rather".split(" "));
function textSafe(text: unknown, max: number): text is string {
  return typeof text === "string" && text.length > 0 && text.length <= max && !!text.trim();
}
function hasNegation(text: string): boolean {
  // A broad ambiguity guard, not a scope/negation parser. Refuse even if
  // uncertainty may be unrelated to the candidate's exact words.
  return /n['’]t\b/i.test(text) || tokens(text).some(word => negations.has(word));
}
interface Hit { phrase: string; words: string[]; firstStart: number; lastStart: number }
function validTags(input: unknown): input is string[] {
  return Array.isArray(input) && input.length <= 64 && input.every(s=>textSafe(s,128));
}
function phraseHits(input: unknown, words: readonly string[]): Hit[] {
  if (!validTags(input)) return [];
  const phrases = new Map<string,string[]>();
  for (const raw of input) {
    // Do not convert accent/non-Latin text into spurious partial tokens.
    if (/[^\x20-\x7e]/.test(raw)) continue;
    const w = tokens(raw);
    if (w.length && w.length <= 8 && w.some(x => !weak.has(x) && /[a-z]/.test(x)) && !hasNegation(raw)) phrases.set(w.join(" "),w);
  }
  const hits: Hit[] = [];
  for (const [phrase,w] of phrases) {
    let firstStart=-1,lastStart=-1;
    for (let i=0;i+w.length<=words.length;i++) if (w.every((word,j)=>word===words[i+j])) {
      if (firstStart===-1) firstStart=i;
      lastStart=i;
    }
    if (firstStart!==-1) hits.push({phrase,words:w,firstStart,lastStart});
  }
  return hits;
}
function independent(subject: readonly Hit[], action: readonly Hit[]): boolean {
  // Same token cannot provide both independent subject AND action evidence.
  // Require nonoverlapping source spans and distinct meaningful words on each.
  return subject.some(s=>action.some(a=>(s.firstStart+s.words.length<=a.lastStart || a.firstStart+a.words.length<=s.lastStart)
    && s.words.some(w=>!weak.has(w)&&!a.words.includes(w)) && a.words.some(w=>!weak.has(w)&&!s.words.includes(w))));
}
const phrases = (hits: readonly Hit[]) => [...new Set(hits.map(h=>h.phrase))];
const whole = (n: unknown): n is number => typeof n==="number" && Number.isSafeInteger(n) && n>=0;
function measuredWindow(source: SourceScene, evidence: MeasuredVisualClock | null): { frames: number; ms: number } | null {
  if (!evidence || evidence.basis !== "measured-transition-aware" || evidence.boundary !== "compatible" ||
      evidence.sceneId !== source.id || evidence.narration !== source.narration ||
      !Array.isArray(evidence.sceneRefs) || evidence.sceneRefs.length>1000 || !evidence.sceneRefs.every(id=>textSafe(id,256)) ||
      new Set(evidence.sceneRefs).size !== evidence.sceneRefs.length) return null;
  const c = evidence.clock;
  if (!c || !whole(c.fps) || c.fps < 1 || c.fps > 60 || !whole(c.totalMs) || c.totalMs <= 0 ||
      !whole(c.totalMs*c.fps) || !whole(c.totalFrames) || c.totalFrames !== Math.round(c.totalMs*c.fps/1000)
      || !Array.isArray(c.scenes) || c.scenes.length !== evidence.sceneRefs.length || !c.scenes.length || c.scenes.length > 1000) return null;
  const idx=evidence.sceneRefs.indexOf(source.id);
  if (idx < 0) return null;
  let cursor=0;
  for (let i=0;i<c.scenes.length;i++) {
    const f=c.scenes[i], previous=c.scenes[i-1], next=c.scenes[i+1];
    if (!f || !isStoryTransitionStyle(f.style) || !whole(f.startFrame) || f.startFrame!==cursor ||
        !whole(f.frameCount) || f.frameCount<1 || !whole(f.fadeFrames) || !whole(f.postRollFrames) ||
        !whole(f.sourceFrameCount) || f.sourceFrameCount!==f.frameCount+f.postRollFrames ||
        f.postRollFrames!==(next?.fadeFrames??0) ||
        (f.style==="cut" ? f.fadeFrames!==0 : !previous || f.fadeFrames<Math.max(2,Math.round(200*c.fps/1000)) || f.fadeFrames>Math.min(Math.round(1500*c.fps/1000),Math.floor(Math.min(previous.frameCount,f.frameCount)*.4)))) return null;
    cursor+=f.frameCount;
    if (!whole(cursor)) return null;
  }
  if (cursor!==c.totalFrames) return null;
  const frames=c.scenes[idx].sourceFrameCount;
  if (!whole(frames*1000)) return null;
  return {frames,ms:Math.ceil(frames*1000/c.fps)};
}

function observeCandidate(source: SourceScene, asset: StoryAssetRecord, window: ReturnType<typeof measuredWindow>): CandidateObservation {
  const words=tokens(source.narration);
  const subject=phraseHits(asset.subject,words);
  const action=phraseHits(asset.action,words);
  const kind=asset.kind==="video"?"stock-motion":asset.kind===undefined||asset.kind==="image"?"still":"unknown";
  const out: CandidateObservation={assetId:asset.id,kind,evidence:"review-only",reasons:[],subjectPhrases:phrases(subject),actionPhrases:phrases(action),sourceFrameCount:window?.frames??null,requiredDurationMs:window?.ms??null};
  if (kind==="unknown") out.reasons.push("unknown-asset-kind");
  if (!subject.length) out.reasons.push("no-literal-subject");
  if (!validTags(asset.subject) || !validTags(asset.action)) out.reasons.push("malformed-metadata");
  else if ([...asset.subject,...asset.action].some(hasNegation)) out.reasons.push("possible-metadata-negation");
  if (hasNegation(source.narration)) out.reasons.push("possible-negation");
  if (!window) out.reasons.push("measured-boundary-clock-unavailable-or-invalid");
  if (kind==="stock-motion") {
    if (!independent(subject,action)) out.reasons.push("no-distinct-literal-action");
    if (asset.provenance!=="stock" || asset.mutedVideoVerified!==true || !validStoryVideoDuration(asset.durationMs)) out.reasons.push("stock-duration-or-silence-unverified");
    if (window && validStoryVideoDuration(asset.durationMs) && asset.durationMs < window.ms) out.reasons.push("insufficient-source-duration");
  }
  if (!out.reasons.length) {
    out.evidence=kind==="stock-motion"?"stock-motion-observation":"still-source-observation";
    out.reasons.push("literal-metadata-only");
  }
  return out;
}

/** Advice on already returned candidates only. The existing match, rights,
 * safety, tenant and selection gates remain authoritative. Never use these
 * observations as admissibility or verification of the actual media. */
export function inspectSourceGroundedVisuals(source: SourceScene, shot: VisualShotBrief, review: SceneStoryAssetReview,
  creator: CreatorVisualState, clock: MeasuredVisualClock | null): SourceGroundedAdvice {
  const refuse=(status:"preserve-choice"|"review-only"|"no-match",reason:string):SourceGroundedAdvice=>({version:1,status,reason,candidates:[]});
  if (!source || !textSafe(source.id,256) || !whole(source.index) || !textSafe(source.narration,20000) ||
      !shot || shot.sceneId!==source.id || shot.sceneIndex!==source.index || shot.narration!==source.narration ||
      !review || review.sceneId!==source.id || review.narration!==source.narration ||
      review.match?.sceneId!==source.id || review.match.narration!==source.narration ||
      review.selection?.sceneId!==source.id || review.selection.narration!==source.narration)
    return refuse("review-only","source-identity-mismatch");
  const selection=review.selection;
  if (source.storyMotion!==undefined || creator?.renderingActive===true || creator?.choiceLocked===true || creator?.creatorMotion===true ||
      ["selected","approved","declined"].includes(selection.status)) return refuse("preserve-choice","creator-choice-or-render-lock");
  if (!creator || creator.renderingActive!==false || creator.choiceLocked!==false || creator.creatorMotion!==false)
    return refuse("review-only","unknown-creator-state");
  if (review.match.status==="no-match" && selection.status==="no-match" && selection.assetId===null && Array.isArray(review.match.candidates) && !review.match.candidates.length)
    return refuse("no-match","existing-retrieval-no-match");
  if (review.match.status!=="matched" || selection.status!=="candidate" || !Array.isArray(review.match.candidates) || !review.match.candidates.length || review.match.candidates.length>3 ||
      review.match.candidates.some(c=>!textSafe(c?.asset?.id,256)) ||
      new Set(review.match.candidates.map(c=>c.asset.id)).size!==review.match.candidates.length ||
      selection.assetId!==review.match.candidates[0].asset.id)
    return refuse("review-only","invalid-or-ambiguous-existing-match");
  const window=measuredWindow(source,clock);
  return {version:1,status:"observed",candidates:review.match.candidates.map(c=>observeCandidate(source,c.asset,window))};
}
