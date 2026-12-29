// SL02E offline candidate policy only. No production imports or side effects.
// Input is an already-validated existing authored row and its exact admitted
// catalog evidence. This is NOT an image rights/semantic suitability verifier.
export interface VisualTreatmentInput {
  readonly scope: string;
  readonly sourceIndex: number;
  readonly totalRows: number;
  readonly sceneRef: string;
  readonly narration: string;
  readonly policy: "standard" | "sensitive";
  readonly variant: 0 | 1;
  readonly actualLayout: "statement" | "steps";
  readonly explicitSteps: readonly string[] | undefined; // existing authoritative parser result
  readonly actualSteps: readonly string[] | undefined;
  readonly candidateIds: readonly string[];
}
export interface VisualMetadataEvidence {
  readonly scope: string; // same admitted catalog scope, never inferred from metadata
  readonly assetId: string;
  readonly kind: "image";
  readonly sourceKind: "stock";
  readonly rightsStatus: "approved";
  readonly verificationStatus: "pass";
  readonly faceStatus: "none";
  readonly safetyFlags: readonly string[];
  readonly terms: readonly string[]; // raw catalog subject/action/tags tokens, NOT matchReason
}
type Treatment="statement"|"ordered-steps"|"review-photo";
type Reason="existing-literal-steps"|"sensitive-text"|"no-candidate"|"lexical-negation"|"weak-overlap"|"two-or-more-meaningful-terms";
export interface VisualTreatmentDecision {
  readonly recommendation: Treatment;
  readonly reason: Reason;
  readonly maxDistinctMeaningfulOverlap: number;
}
export class VisualTreatmentRefused extends Error {
  constructor(public readonly code:string){super("Visual treatment input refused: "+code);}
}
const stop=new Set("about after again also another because before being between could every first from have into more most other over should some such than that their them then there these they this those through under using very what when where which while will with would your".split(" "));
const generic=new Set("fictional supplied creator example story concept illustration design model scene described classroom visual source view shows shown actual separate same".split(" "));
// Same lexical vocabulary as the current candidate matcher, intentionally
// separate in this offline experiment; frozen source hash and count parity
// detect drift. The second stop set ONLY reduces photo-review suggestions.
export function directionMetadataTerms(s:string):string[]{
  return [...new Set((s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]).filter(w=>w.length>=4&&!stop.has(w)))];
}
const validString=(s:unknown,max:number):s is string=>typeof s==="string"&&s.length>0&&s.length<=max&&s===s.trim().replace(/\s+/g," ")&&!/[\u0000-\u001f\u007f]/.test(s);
const fail=(code:string):never=>{throw new VisualTreatmentRefused(code);};
const badFlag=/restricted|nsfw|unsafe|religious|prominent/i;
const negation=/\b(no|not|never|without|neither|nor)\b|n't\b/i;
function validOrder(fragments:readonly string[]):boolean {
  // Defensive consistency with the trusted existing parser's literal markers.
  if(!/^(first|step 1)\b/i.test(fragments[0]))return false;
  return fragments.slice(1).every((step,index)=>{
    const i=index+1;
    if(!/^(next|then|second|third|fourth|finally|last|step [2-4])\b/i.test(step))return false;
    if(/^(finally|last)\b/i.test(step)&&i!==fragments.length-1)return false;
    const explicit=step.match(/^step ([2-4])\b/i);
    const ordinal=step.match(/^(second|third|fourth)\b/i)?.[1].toLowerCase();
    return (!explicit||Number(explicit[1])===i+1)&&(!ordinal||["second","third","fourth"].indexOf(ordinal)===i-1);
  });
}

export function decideDirectionTreatment(input:VisualTreatmentInput,evidence:readonly VisualMetadataEvidence[]):VisualTreatmentDecision {
  if(!input||!validString(input.scope,200)||!Number.isInteger(input.totalRows)||input.totalRows<8||input.totalRows>10||
    !Number.isInteger(input.sourceIndex)||input.sourceIndex<0||input.sourceIndex>=input.totalRows||
    input.sceneRef!=="s"+(input.sourceIndex+1)||!validString(input.narration,250)||
    !["standard","sensitive"].includes(input.policy)||![0,1].includes(input.variant)||
    !["statement","steps"].includes(input.actualLayout)) return fail("source-shape");
  const ids=input.candidateIds;
  if(!Array.isArray(ids)||ids.length>3||ids.some(id=>!validString(id,200))||new Set(ids).size!==ids.length||
    !Array.isArray(evidence)||evidence.length!==ids.length) return fail("candidate-identity");
  const seen=new Set<string>();
  const sourceTerms=new Set(directionMetadataTerms(input.narration));
  let overlapMax=0;
  for(const e of evidence){
    if(!e||!ids.includes(e.assetId)||seen.has(e.assetId)||e.scope!==input.scope) return fail("candidate-identity");
    seen.add(e.assetId);
    if(e.kind!=="image"||e.sourceKind!=="stock"||e.rightsStatus!=="approved"||e.verificationStatus!=="pass"||
      e.faceStatus!=="none"||!Array.isArray(e.safetyFlags)||e.safetyFlags.some(flag=>typeof flag!=="string"||badFlag.test(flag)))
      return fail("candidate-admission");
    if(!Array.isArray(e.terms)||e.terms.length===0||e.terms.length>250||
      e.terms.some(term=>typeof term!=="string"||term.length>250||directionMetadataTerms(term).length!==1||directionMetadataTerms(term)[0]!==term))
      return fail("candidate-terms");
    const overlap=[...new Set<string>(e.terms)].filter(term=>sourceTerms.has(term));
    if(overlap.length===0)return fail("candidate-unmatched"); // impossible under the frozen current matcher
    overlapMax=Math.max(overlapMax,overlap.filter(term=>!generic.has(term)).length);
  }
  if(input.policy==="sensitive"&&ids.length)return fail("sensitive-candidate");
  const parsed=input.explicitSteps;
  if(parsed!==undefined){
    const literal=input.narration.split(/;\s*/).map(x=>x.trim());
    if(!Array.isArray(parsed)||parsed.length<2||parsed.length>4||parsed.length!==literal.length||
      parsed.some((s,i)=>!validString(s,32)||s!==literal[i])||!validOrder(parsed))return fail("step-source");
  }
  const eligibleSteps=input.sourceIndex>0&&input.variant===0&&parsed!==undefined;
  if(input.actualLayout==="steps"){
    if(!eligibleSteps||!Array.isArray(input.actualSteps)||input.actualSteps.length!==parsed.length||
      input.actualSteps.some((s,i)=>s!==parsed[i]))return fail("step-source");
    return {recommendation:"ordered-steps",reason:"existing-literal-steps",maxDistinctMeaningfulOverlap:overlapMax};
  }
  if(input.actualSteps!==undefined||eligibleSteps)return fail("step-source");
  if(input.policy==="sensitive")return {recommendation:"statement",reason:"sensitive-text",maxDistinctMeaningfulOverlap:overlapMax};
  if(ids.length===0)return {recommendation:"statement",reason:"no-candidate",maxDistinctMeaningfulOverlap:0};
  // A conservative lexical guard, not semantic negation analysis.
  if(negation.test(input.narration))return {recommendation:"statement",reason:"lexical-negation",maxDistinctMeaningfulOverlap:overlapMax};
  return overlapMax>=2
    ? {recommendation:"review-photo",reason:"two-or-more-meaningful-terms",maxDistinctMeaningfulOverlap:overlapMax}
    : {recommendation:"statement",reason:"weak-overlap",maxDistinctMeaningfulOverlap:overlapMax};
}
