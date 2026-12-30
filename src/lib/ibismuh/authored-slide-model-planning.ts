// Pure local validation of untrusted model suggestions. No provider or persistence.
import {canonicalStringify,sha256Hex} from "./canonical";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import {MODEL_DIRECTION_ARCS_BY_ROLE} from "./authored-slide-model-contract";
import type {ModelDirectionArc,ModelDirectionDraft,ModelDirectionIdentity,ModelDirectionProvenance,ModelDirectionRow,ModelPlanningReplyRow,ModelPlanningRequest,ModelVisualTreatment} from "./authored-slide-model-contract";

const hash=(v:unknown)=>sha256Hex(canonicalStringify(v));
const check=(ok:unknown,reason:string):void=>{if(!ok)throw new Error("Model direction refused: "+reason);};
const hex=(s:unknown):s is string=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const same=(a:unknown,b:unknown)=>canonicalStringify(a)===canonicalStringify(b);
const object=(v:unknown,keys:string[]):Record<string,unknown>=>{
  check(v!==null&&typeof v==="object"&&!Array.isArray(v),"expected object");
  const r=v as Record<string,unknown>;
  check(Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k)),"unexpected or missing keys");
  return r;
};
const string=(v:unknown,max:number,label:string):string=>{
  check(typeof v==="string"&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v),label+" invalid");
  return v as string;
};
// Match literal complete token sequences, not number/word substrings.
const literal=(text:string,source:string)=>(" "+source+" ").includes(" "+text+" ");
// Numeric forms (including signed decimals, grouping, ranges, percentages
// and Unicode decimal digits) must be copied exactly from the selected source.
const numbers=(s:string)=>s.match(/[+−-]?[\p{Nd}]+(?:[.,:/][\p{Nd}]+)*(?:[%‰])?/gu)??[];
function checkNumeric(text:string,source:string){
  const allowed=new Set(numbers(source));
  check(numbers(text).every(n=>allowed.has(n)),"unsupported numerical token");
}
function validateBase(base:AuthoredSlideDirectionDraft):void{
  check(base.version===1&&base.method==="rule-based"&&hex(base.draftFingerprint)&&hex(base.catalogFingerprint),"invalid verified base");
  check(base.musicSuggestion==="off"&&base.rows.length>=8&&base.rows.length<=10,"invalid base bounds");
  check(base.rows.map(r=>r.narration).join(" ")===base.script,"base source coverage changed");
  let total=0;
  for(const [i,row] of base.rows.entries()){
    check(row.sceneRef==="s"+(i+1)&&row.role===(i===0?"opening":i===base.rows.length-1?"closing":"development"),"base scene identity changed");
    check(Number.isInteger(row.durationMs)&&row.durationMs>=6000&&row.durationMs<=12000&&row.durationMs%1000===0&&Number.isFinite(row.estimatedSpeechMs)&&row.estimatedSpeechMs>=0&&row.estimatedSpeechMs<=row.durationMs&&row.timing==="estimated","base clock invalid");
    check(row.narration.length<=250&&row.narration.length>0&&row.candidates.length<=3,"base row bounds");
    check(base.contentPolicy!=="sensitive"||row.candidates.length===0,"sensitive candidates forbidden");
    total+=row.durationMs;
  }
  check(total>=60000&&total<=90000,"base duration invalid");
}
function validatePrevious(base:AuthoredSlideDirectionDraft,prior:ModelDirectionDraft):void{
  check(prior.version===2&&prior.method==="model-assisted"&&prior.reviewStatus==="unreviewed"&&prior.baseDraftFingerprint===base.draftFingerprint&&hex(prior.draftFingerprint),"invalid previous draft");
  check(prior.rows.length===base.rows.length&&prior.catalogFingerprint===base.catalogFingerprint&&prior.script===base.script&&prior.aspect===base.aspect&&prior.topic===base.topic&&prior.audience===base.audience&&prior.purpose===base.purpose&&prior.contentPolicy===base.contentPolicy&&prior.musicSuggestion==="off","previous draft source changed");
  for(const [i,row] of prior.rows.entries()){
    const b=base.rows[i];
    check(row.sceneRef===b.sceneRef&&row.narration===b.narration&&row.durationMs===b.durationMs&&row.estimatedSpeechMs===b.estimatedSpeechMs&&row.role===b.role&&row.timing===b.timing&&row.variant===b.variant&&same(row.candidates,b.candidates)&&row.layout===b.layout&&same(row.steps??null,b.steps??null),"previous immutable row changed");
  }
}
function priorDirection(row:ModelDirectionRow):Omit<ModelPlanningReplyRow,"sceneRef">{
  return {headline:row.headline,objective:row.objective,visualBrief:row.visualBrief,motionSuggestion:row.motionSuggestion,...row.modelDirection};
}
export function buildModelPlanningRequest(base:AuthoredSlideDirectionDraft,options:{sceneRef?:string;previous?:ModelDirectionDraft}={}):ModelPlanningRequest{
  validateBase(base);
  const selected=options.sceneRef===undefined?base.rows:base.rows.filter(r=>r.sceneRef===options.sceneRef);
  check(selected.length>0,"unknown scene");
  check((options.sceneRef===undefined)===(options.previous===undefined),"single-scene regeneration requires previous draft");
  if(options.previous)validatePrevious(base,options.previous);
  const body:Omit<ModelPlanningRequest,"requestFingerprint">={
    version:1,scope:options.sceneRef===undefined?"full":"scene",
    ...(options.sceneRef===undefined?{}:{sceneRef:options.sceneRef,previousDraftFingerprint:options.previous?.draftFingerprint}),
    baseDraftFingerprint:base.draftFingerprint,input:{topic:base.topic,aspect:base.aspect,audience:base.audience,purpose:base.purpose,contentPolicy:base.contentPolicy,
      rows:selected.map(r=>{
        const prior=options.previous?.rows.find(p=>p.sceneRef===r.sceneRef);
        return {sceneRef:r.sceneRef,role:r.role,narration:r.narration,durationMs:r.durationMs,estimatedSpeechMs:r.estimatedSpeechMs,headline:r.headline,...(r.steps?{steps:r.steps}:{}),candidateOptions:r.candidates.map(c=>({assetId:c.asset.assetId,matchReason:c.matchReason})),...(prior?{previousDirection:priorDirection(prior)}:{})};
      })}
  };
  return {...body,requestFingerprint:hash(body)};
}
/** Identity-neutral source checks shared with separately labeled external
 * qualification. No provider or model digest is inferred here. */
export function validateModelEditorialRows(base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest,raw:unknown,previous?:ModelDirectionDraft){
  const expected=buildModelPlanningRequest(base,{sceneRef:request.sceneRef,previous});
  check(same(expected,request),"request binding changed");
  let parsed:unknown=raw;
  if(typeof raw==="string"){
    check(Buffer.byteLength(raw)<=40000,"response too large");
    try{parsed=JSON.parse(raw);}catch{throw new Error("Model direction refused: invalid JSON");}
  }
  const response=object(parsed,["rows"]);
  check(Array.isArray(response.rows)&&response.rows.length===request.input.rows.length,"response row count mismatch");
  const rawRows=response.rows as unknown[];
  const checked:Omit<ModelDirectionRow,"provenance">[]=rawRows.map((rawRow,i)=>{
    const r=object(rawRow,["sceneRef","headline","objective","visualBrief","motionSuggestion","evidenceQuote","arc","visualTreatment","pacingRationale","musicRationale","candidateAssetIds"]);
    const target=request.input.rows[i],source=base.rows.find(row=>row.sceneRef===target.sceneRef);
    if(!source)throw new Error("Model direction refused: missing source row");
    check(r.sceneRef===source.sceneRef,"scene order or identity changed");
    const evidenceQuote=string(r.evidenceQuote,250,"evidence quote"),headline=string(r.headline,80,"headline");
    check(literal(evidenceQuote,source.narration)&&literal(headline,evidenceQuote),"headline/evidence not literal grounded source");
    const objective=string(r.objective,250,"objective"),visualBrief=string(r.visualBrief,300,"visual brief"),motionSuggestion=string(r.motionSuggestion,220,"motion suggestion");
    const pacingRationale=string(r.pacingRationale,220,"pacing rationale"),musicRationale=string(r.musicRationale,220,"music rationale");
    for(const suggestion of [objective,visualBrief,motionSuggestion,pacingRationale,musicRationale])checkNumeric(suggestion,source.narration);
    check(typeof r.arc==="string"&&MODEL_DIRECTION_ARCS_BY_ROLE[source.role].includes(r.arc as ModelDirectionArc),"arc inconsistent with source role");
    const editorialArc=r.arc as ModelDirectionArc;
    check(base.contentPolicy!=="sensitive"||musicRationale==="Keep music off for sensitive content.","sensitive content must keep music off");
    check(r.visualTreatment==="text"||r.visualTreatment==="ordered-steps"||r.visualTreatment==="review-photo","unsupported visual treatment");
    const visualTreatment=r.visualTreatment as ModelVisualTreatment;
    check(visualTreatment!=="ordered-steps"||source.layout==="steps"&&!!source.steps?.length,"no explicit ordered source");
    check(Array.isArray(r.candidateAssetIds)&&r.candidateAssetIds.length<=3,"candidate count invalid");
    const ids=(r.candidateAssetIds as unknown[]).map(v=>string(v,128,"candidate ID"));
    const allowed=new Set(source.candidates.map(c=>c.asset.assetId));
    check(ids.every(id=>allowed.has(id))&&new Set(ids).size===ids.length,"unauthorized or duplicate candidate");
    check(visualTreatment==="review-photo"?ids.length>0&&base.contentPolicy==="standard":ids.length===0,"candidate treatment mismatch");
    check(base.contentPolicy!=="sensitive"||visualTreatment==="text"||visualTreatment==="ordered-steps","sensitive image suggestion forbidden");
    const reply:ModelPlanningReplyRow={sceneRef:source.sceneRef,headline,objective,visualBrief,motionSuggestion,evidenceQuote,arc:editorialArc,visualTreatment,pacingRationale,musicRationale,candidateAssetIds:ids};
    const {sceneRef,...editorial}=reply;
    check(sceneRef===source.sceneRef,"reply scene mismatch");
    if(target.previousDirection)check(!same(editorial,target.previousDirection),"selected editorial direction is unchanged; propose a different treatment");
    // No model-provided executable data, changed clocks, assets, source narration,
    // or step lists. Only editorial suggestions leave this validator.
    return {...source,headline:reply.headline,objective:reply.objective,visualBrief:reply.visualBrief,motionSuggestion:reply.motionSuggestion,
      modelDirection:{evidenceQuote,arc:reply.arc,visualTreatment,pacingRationale,musicRationale,candidateAssetIds:ids}};
  });
  return {checked,resultFingerprint:typeof raw==="string"?sha256Hex(raw):hash(parsed)};
}

export function validateModelPlanningResult(base:AuthoredSlideDirectionDraft,request:ModelPlanningRequest,raw:unknown,identity:ModelDirectionIdentity,previous?:ModelDirectionDraft):ModelDirectionDraft{
  const expected=buildModelPlanningRequest(base,{sceneRef:request.sceneRef,previous});
  check(same(expected,request),"request binding changed");
  check(identity.execution==="configured-local"||identity.execution==="hermetic-mock","invalid provider execution identity");
  const provider=string(identity.provider,80,"provider");
  check(/^[a-z0-9][a-z0-9._-]{0,79}$/i.test(provider),"invalid provider identifier");
  const model=string(identity.model,160,"model"),modelDigest=string(identity.modelDigest,71,"model digest");
  check(/^(?:sha256:)?[0-9a-f]{64}$/.test(modelDigest),"invalid model digest");
  if(identity.usage)check([identity.usage.promptTokens,identity.usage.resultTokens,identity.usage.deadlineMs].every(n=>Number.isSafeInteger(n)&&n>=0)&&identity.usage.deadlineMs>0,"invalid measured usage");
  const {checked,resultFingerprint}=validateModelEditorialRows(base,request,raw,previous);
  const provenance:ModelDirectionProvenance={provider,model,modelDigest,execution:identity.execution,
    ...(identity.usage?{usage:{promptTokens:identity.usage.promptTokens,resultTokens:identity.usage.resultTokens,deadlineMs:identity.usage.deadlineMs}}:{}),
    requestFingerprint:request.requestFingerprint,resultFingerprint};
  const updated:ModelDirectionRow[]=checked.map(row=>({...row,provenance}));
  const rows=previous?previous.rows.map(r=>updated.find(u=>u.sceneRef===r.sceneRef)??r):updated;
  check(rows.map(r=>r.narration).join(" ")===base.script,"result source coverage changed");
  const {draftFingerprint:baseDraftFingerprint,...baseBody}=base;
  const body:Omit<ModelDirectionDraft,"draftFingerprint">={...baseBody,version:2,method:"model-assisted",reviewStatus:"unreviewed",baseDraftFingerprint,rows,provenance,
    musicSuggestion:"off",warnings:[...base.warnings,"Model editorial suggestions are unreviewed, not independently verified factual claims. No image or music is automatically selected. Narration and estimated slots are unchanged."]};
  return {...body,draftFingerprint:hash(body)};
}

// Exact model output shape supplied to Ollama's structured JSON format.
// Semantic and source-specific constraints are always enforced locally.
const boundedText=(maxLength:number)=>({type:"string",minLength:1,maxLength});
const replyProperties={
  sceneRef:boundedText(3),headline:boundedText(80),objective:boundedText(250),visualBrief:boundedText(300),motionSuggestion:boundedText(220),
  evidenceQuote:boundedText(250),arc:{enum:Object.values(MODEL_DIRECTION_ARCS_BY_ROLE).flat()},
  visualTreatment:{enum:["text","ordered-steps","review-photo"]},pacingRationale:boundedText(220),musicRationale:boundedText(220),
  candidateAssetIds:{type:"array",maxItems:3,uniqueItems:true,items:boundedText(128)}
};
export const MODEL_DIRECTION_RESPONSE_SCHEMA={type:"object",additionalProperties:false,required:["rows"],properties:{
  rows:{type:"array",minItems:1,maxItems:10,items:{type:"object",additionalProperties:false,required:Object.keys(replyProperties),properties:replyProperties}}
}} as const;
