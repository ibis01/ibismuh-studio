// Objective plan inspection only. No browser/server/DB/provider dependencies,
// creative score, factual verification, persistence or mutation. The caller
// supplies the existing pure timing and atomization functions explicitly.
import type { AuthoredSlideDirectionInput, AuthoredSlideDirectionRow } from "./authored-slide-direction-contract";

export interface EditorialSourceContract {
  estimateSpeechMs: (text: string) => number;
  atomize: (script: string) => readonly { text: string }[];
  allowedCandidateIds: ReadonlySet<string>;
}
export interface EditorialFinding {
  code: string;
  sceneRef: string | null;
  message: string;
}
export interface EditorialSceneObservation {
  sceneRef: string;
  role: AuthoredSlideDirectionRow["role"];
  layout: AuthoredSlideDirectionRow["layout"];
  narrationWords: number;
  headlineWords: number;
  headlineChars: number;
  literalHeadline: true;
  estimatedSpeechMs: number;
  slotMs: number;
  estimatedSlackMs: number;
  candidateCount: number;
  boundaryAfter: "source-atom" | "inside-atom" | "unknown" | "end";
}
export type EditorialReview =
  | { version: 1; status: "refused"; violations: EditorialFinding[] }
  | {
    version: 1; status: "evaluated";
    metrics: {
      sourceWords: number;
      sceneCount: number;
      exactOrderedSource: true;
      literalHeadlineRows: number;
      headlineWordRange: [number, number];
      uniqueNormalizedHeadlines: number;
      repeatedHeadlineRows: number;
      statementRows: number;
      stepsRows: number;
      layoutChanges: number;
      longestSameLayoutRun: number;
      knownAtomSeams: boolean;
      cutsInsideSourceAtoms: number | null;
      totalSlotMs: number;
      totalEstimatedSpeechMs: number;
      estimatedSlackRangeMs: [number, number];
      candidateBearingRows: number;
      candidateSuggestions: number;
      uniqueCandidateIds: number;
    };
    scenes: EditorialSceneObservation[];
    advisory: EditorialFinding[];
  };

const normalized = (value: string) => value.trim().replace(/\s+/g, " ");
const countWords = (value: string) => value.split(/\s+/).filter(Boolean).length;
const literal = (text: string, source: string) => (" " + source + " ").includes(" " + text + " ");
function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max && value === normalized(value)
    && !Array.from(value).some(ch => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
}
const range = (values: number[]): [number, number] => [Math.min(...values), Math.max(...values)];

/** Only call on a trusted creator source and already-authorized plan
 * projection. These are additional, bounded structural diagnostics, not a
 * substitute for the production draft, model or asset-rights validators. */
export function inspectEditorialPlan(source: Pick<AuthoredSlideDirectionInput, "script" | "contentPolicy">,
  rows: readonly AuthoredSlideDirectionRow[], contract: EditorialSourceContract): EditorialReview {
  const violations: EditorialFinding[] = [];
  const refuse = (code: string, sceneRef: string | null, message: string) => violations.push({code, sceneRef, message});
  if (!validText(source.script, 3000) || countWords(source.script) < 80 || countWords(source.script) > 220
      || !["standard","sensitive"].includes(source.contentPolicy))
    refuse("source-shape", null, "Expected the exact normalized 80–220-word creator source and known content policy.");
  if (!Array.isArray(rows) || rows.length < 8 || rows.length > 10)
    refuse("row-count", null, "Expected 8–10 ordered scenes.");
  if (violations.length) return {version:1,status:"refused",violations};

  if (rows.some(row => !row || !validText(row.narration,250)) || rows.map(row => row.narration).join(" ") !== source.script)
    refuse("source-coverage", null, "Narration no longer reproduces the supplied source exactly once in order.");

  const estimates: number[] = [];
  const candidateIds: string[] = [];
  rows.forEach((row, index) => {
    const ref = "s" + (index + 1);
    const role = index === 0 ? "opening" : index === rows.length - 1 ? "closing" : "development";
    if (!row || row.sceneRef !== ref || row.role !== role)
      refuse("scene-identity", ref, "Scene ID or opening/development/closing order is invalid.");
    if (!row) return;
    if (!validText(row.narration, 250)) refuse("narration-shape",ref,"Narration is missing, invalid or exceeds its row bound.");
    if (!validText(row.headline, 80) || typeof row.narration !== "string" || !literal(row.headline, row.narration))
      refuse("headline-literal",ref,"Headline is not an exact complete-token excerpt from this source row.");
    if (row.timing !== "estimated" || !Number.isSafeInteger(row.durationMs) || row.durationMs % 1000 !== 0 || row.durationMs < 6000 || row.durationMs > 12000)
      refuse("slot-clock",ref,"Expected a 6–12 whole-second estimated slot.");
    const estimate = validText(row.narration,250) ? contract.estimateSpeechMs(row.narration) : NaN;
    estimates.push(estimate);
    if (!Number.isSafeInteger(estimate) || estimate <= 0 || row.estimatedSpeechMs !== estimate || estimate > row.durationMs)
      refuse("estimate-clock",ref,"Declared estimate differs from the shared estimator or exceeds the slot.");
    if (!["statement","steps"].includes(row.layout) || index === 0 && row.layout !== "statement")
      refuse("layout",ref,"Expected a supported source-based statement or ordered-steps layout with statement opener.");
    if (row.layout === "steps") {
      // Lexical parity only. The authoritative direction validator decides
      // which literal fragments actually qualify as explicit ordered steps.
      const expected = typeof row.narration === "string" ? row.narration.split(/;\s*/).map(s => s.trim()) : [];
      if (!Array.isArray(row.steps) || row.steps.length < 2 || row.steps.length > 4
          || row.steps.length !== expected.length || row.steps.some((s,i) => !validText(s,32) || s !== expected[i]))
        refuse("step-source",ref,"Ordered step text does not reproduce the supplied row fragments.");
    } else if (row.steps !== undefined) refuse("step-source",ref,"Statement carries unexpected step content.");
    if (!Array.isArray(row.candidates) || row.candidates.length > 3) {
      refuse("candidate-shape",ref,"Candidate list is missing or out of bounds.");
    } else {
      const ids = row.candidates.map(c => c?.asset?.assetId);
      if (ids.some(id => typeof id !== "string" || !contract.allowedCandidateIds.has(id))
          || new Set(ids).size !== ids.length || source.contentPolicy === "sensitive" && ids.length > 0)
        refuse("candidate-identity",ref,"Unknown, duplicate or sensitive-policy candidate identity.");
      else candidateIds.push(...ids);
    }
  });
  const totalSlotMs = rows.reduce((total,row) => total + (row?.durationMs ?? NaN), 0);
  if (!Number.isSafeInteger(totalSlotMs) || totalSlotMs < 60000 || totalSlotMs > 90000)
    refuse("program-clock",null,"Total estimated duration must be 60–90 seconds.");
  if (violations.length) return {version:1,status:"refused",violations};

  const atoms = contract.atomize(source.script);
  const knownAtomSeams = atoms.length > 0 && atoms.map(a => a.text).join(" ") === source.script;
  const seams = new Set<number>();
  if (knownAtomSeams) {
    let end = 0;
    for (const atom of atoms) {end += countWords(atom.text);seams.add(end);}
  }
  const advisory: EditorialFinding[] = [];
  const advise = (code: string, sceneRef: string | null, message: string) => advisory.push({code,sceneRef,message});
  if (!knownAtomSeams) advise("unknown-source-seams",null,"Source atomizer could not reproduce the source exactly; sentence/atom cut locations are unknown.");
  let cursor = 0, cuts = 0, repeats = 0, layoutChanges = 0, longestSameLayoutRun = 0, run = 0;
  const headlines = new Set<string>();
  const scenes: EditorialSceneObservation[] = rows.map((row,index) => {
    const narrationWords = countWords(row.narration),headlineWords=countWords(row.headline);
    cursor += narrationWords;
    const boundaryAfter = index === rows.length - 1 ? "end" : !knownAtomSeams ? "unknown" : seams.has(cursor) ? "source-atom" : "inside-atom";
    if (boundaryAfter === "inside-atom") {
      cuts++;
      advise("source-atom-cut",row.sceneRef,"This cut is inside a recognized source atom; review the sentence boundary without changing the supplied narration.");
    }
    const headlineKey = normalized(row.headline).toLowerCase();
    if (headlines.has(headlineKey)) {
      repeats++;
      advise("repeated-headline",row.sceneRef,"The normalized headline repeats an earlier scene; check whether repetition is intentional.");
    }
    headlines.add(headlineKey);
    if (headlineWords < 3 || headlineWords > 9)
      advise("headline-length",row.sceneRef,"Headline falls outside the existing rule-based 3–9-word editorial convention; review readability and context.");
    if (index === 0 || row.layout !== rows[index-1].layout) {
      if (index > 0) layoutChanges++;
      run=1;
    } else run++;
    longestSameLayoutRun=Math.max(longestSameLayoutRun,run);
    if (run === 3) advise("layout-run",rows[index-2].sceneRef,"Three or more consecutive scenes use the same declared layout; review variety where the source supports another composition.");
    if (estimates[index] * 2 < row.durationMs)
      advise("estimate-slack",row.sceneRef,"Estimated speech occupies under half the slot; review pacing using actual measured narration later.");
    return {
      sceneRef:row.sceneRef,role:row.role,layout:row.layout,narrationWords,headlineWords,headlineChars:row.headline.length,literalHeadline:true,
      estimatedSpeechMs:estimates[index],slotMs:row.durationMs,estimatedSlackMs:row.durationMs-estimates[index],candidateCount:row.candidates.length,boundaryAfter,
    };
  });
  return {
    version:1,status:"evaluated",
    metrics:{
      sourceWords:countWords(source.script),sceneCount:rows.length,exactOrderedSource:true,literalHeadlineRows:rows.length,
      headlineWordRange:range(scenes.map(s=>s.headlineWords)),uniqueNormalizedHeadlines:headlines.size,repeatedHeadlineRows:repeats,
      statementRows:rows.filter(r=>r.layout==="statement").length,stepsRows:rows.filter(r=>r.layout==="steps").length,
      layoutChanges,longestSameLayoutRun,knownAtomSeams,cutsInsideSourceAtoms:knownAtomSeams?cuts:null,
      totalSlotMs,totalEstimatedSpeechMs:estimates.reduce((n,v)=>n+v,0),estimatedSlackRangeMs:range(scenes.map(s=>s.estimatedSlackMs)),
      candidateBearingRows:rows.filter(r=>r.candidates.length>0).length,candidateSuggestions:candidateIds.length,uniqueCandidateIds:new Set(candidateIds).size,
    },scenes,advisory,
  };
}
