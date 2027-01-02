// Local production-shaped bridge. A strict proposal from the existing
// Director's provider-neutral aiCallJson interface becomes a source-bound,
// native editable preview. It is not an approval, export, or persisted board.
import { z } from "zod";
import { canonicalStringify,sha256Hex } from "../canonical";
import type { ReviewedTopicEvidence } from "../topic-evidence-contract";
import type { Scene } from "../types";
import { reviewedWhiteboardBinding } from "./reviewed-topic-plan";
import { compileAuthoredWhiteboardPart,assertEndpointConnection } from "./authoring-vector-adapter";
import type { AssetDefinition } from "../graphics/authoring/contracts";
import { loadLibrary } from "./assets";
import { validateWhiteboardProject,type WhiteboardProject,type WhiteboardScene } from "./storyboard";
import { buildGeometry,estimateNarrationMs,estimateSceneInkWindowMs,frameCount,frameAt,resolveCarriedInk } from "./timing";
import { beatSceneEvents } from "./beat-plan";
import { effectiveCameraKeys,carryRectFor } from "./camera-director";
import { resolveQualityLaws } from "./quality-profile";
import { serializeWhiteboardDoc } from "./whiteboard-planner";
import {COMPACT_ILLUSTRATION_PROMPT,COMPACT_TOKENS_PER_BEAT,expandCompactIllustration} from "./compact-illustration";
const hash=z.string().regex(/^[a-f0-9]{64}$/u);
const id=z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_/-]{0,95}$/u);
const words=z.string().min(1).max(250);
const span=z.strictObject({claimId:hash,start:z.number().int().min(0).max(250),end:z.number().int().min(1).max(250),text:words});
const part=z.strictObject({partId:id,subject:words,action:words,support:span,definition:z.unknown()});
const label=z.strictObject({id,support:span,x:z.number().finite(),y:z.number().finite(),size:z.number().finite()});
const relation=z.strictObject({fromAnchor:id,toAnchor:id,connectorNodeId:id,support:span,meaning:z.enum(["magnification","flow","connection"])});
const beat=z.strictObject({claimId:hash,narrationHash:hash,part,labels:z.array(label).max(4),relation:relation.optional()});
const schema=z.strictObject({version:z.literal("reviewed-illustration-director/v1"),sourceBindingHash:hash,scope:z.discriminatedUnion("kind",[z.strictObject({kind:z.literal("full")}),z.strictObject({kind:z.literal("preview"),startIndex:z.number().int().min(1).max(16),count:z.number().int().min(1).max(2)})]),groups:z.array(z.strictObject({beats:z.array(beat).min(1).max(2)})).min(1).max(16)});
export type ReviewedIllustrationProposal=z.infer<typeof schema>;
export type ReviewedIllustrationInputs={review:ReviewedTopicEvidence;scenes:readonly Scene[];heads:readonly {sceneId:string;version:number}[];storedBindingHash:string;storedSceneClaims:string;scope:ReviewedIllustrationProposal["scope"]};
const refuse=(reason:string):never=>{throw Error("Reviewed illustration refused: "+reason);};
const check=(v:unknown,reason:string)=>{if(!v)refuse(reason);};
/** Untrusted response validation, called inside existing aiCallJson validator
 * or normal creator preview action. The caller supplies verified review from
 * reviewedWhiteboardPlan and exact current persisted scene-head authority. */
export function compileReviewedIllustrationProposal(raw:unknown,inputs:ReviewedIllustrationInputs){
 const fresh=reviewedWhiteboardBinding(inputs.review,inputs.scenes,inputs.heads);
 check(fresh.reviewedBindingHash===inputs.storedBindingHash&&fresh.reviewedSceneClaims===inputs.storedSceneClaims,"reviewed scene genesis changed");
 check(raw&&typeof raw==="object"&&JSON.stringify(raw).length<=180_000,"proposal byte budget");
 const p=schema.safeParse(raw);
 if(!p.success)return refuse("strict proposal schema failed");
 const proposal=p.data;
 check(proposal.sourceBindingHash===fresh.reviewedBindingHash&&canonicalStringify(proposal.scope)===canonicalStringify(inputs.scope),"source or requested scope changed");
 const start=proposal.scope.kind==="full"?0:proposal.scope.startIndex-1;
 const count=proposal.scope.kind==="full"?inputs.review.claims.length:proposal.scope.count;
 check(start+count<=inputs.review.claims.length&&proposal.groups.flatMap(g=>g.beats).length===count,"claim coverage or scope differs");
 // A partial preview NEVER becomes eligible for recording a full visuals
 // stage. Full proposal groups cover EVERY reviewed claim in immutable order.
 const receipts:ReturnType<typeof compileAuthoredWhiteboardPart>[]=[];
 const native:WhiteboardScene[]=[];
 const ids=new Set<string>();
 let i=start;
 for(const group of proposal.groups){
  for(const [j,b] of group.beats.entries()){
   const claim=inputs.review.claims[i],scene=inputs.scenes[i];
   check(b.claimId===claim.id&&b.narrationHash===sha256Hex(claim.text)&&scene.narration===claim.text&&scene.index===i+1,"claim order, narration or scene changed");
   check(!ids.has(b.part.partId)&&b.part.support.claimId===claim.id&&b.labels.every(l=>l.support.claimId===claim.id),"part/label belongs to another claim or repeats");
   ids.add(b.part.partId);
   // Initial bounded full-canvas native contract. Allows one semantic asset
   // per beat, nested authored components within it, two-beat continuity.
   const definition=b.part.definition as AssetDefinition;
   check(definition?.viewBox?.x===0&&definition.viewBox.y===0&&definition.viewBox.width===1600&&definition.viewBox.height===820,"typed art canvas must be 1600x820");
   const part=compileAuthoredWhiteboardPart({...b.part,definition},inputs.review,b.labels);
   if(j){
    const previous=receipts[receipts.length-1],rel=b.relation;
    if(!rel)return refuse("continued beat lacks reviewed relationship");
    check(rel.support.claimId===claim.id&&claim.text.slice(rel.support.start,rel.support.end)===rel.support.text,"relationship source span changed");
    const from=previous.anchors.find(a=>a.id===rel.fromAnchor),to=part.anchors.find(a=>a.id===rel.toAnchor),pathId=part.pathIdentity.find(n=>n.nodeId===rel.connectorNodeId)?.pathId;
    const connector=part.drawable.paths.find(n=>n.id===pathId);
    if(!from||!to||!connector)return refuse("missing actual relation ports or native connector");
    assertEndpointConnection(connector,from.position,to.position);
   }else check(b.relation===undefined,"first beat cannot relate to nonexistent carried ink");
   native.push({id:"scene-"+scene.index,narration:claim.text,background:"#ffffff",placements:[{assetId:part.asset.id,placementId:part.partId,placement:{x:160,y:130,scale:1,rotateDeg:0},order:0}],animations:[],holdMs:1200,camera:[{cx:960,cy:540,scale:1,startMs:0,durationMs:0}],...(j?{board:{mode:"continuous" as const,exit:"keep" as const,carryPlacements:[receipts[receipts.length-1].partId]}}:{})});
   receipts.push(part);i++;
  }
 }
 const lib=loadLibrary(receipts.map(r=>r.asset)),geometry=buildGeometry([...lib.extracted].map(([id,x])=>({id,paths:x.paths})));
 const estimates=native.map(s=>{const speech=estimateNarrationMs(s.narration),ink=estimateSceneInkWindowMs(s,geometry);s.durationMs=Math.round(Math.max(speech+1200,ink)+300);const withinPacingBudget=s.durationMs<=1.5*speech+1800;if(proposal.scope.kind==="full")check(withinPacingBudget,"estimated ink/read timing exceeds narration; restructure before review");return {sceneId:s.id,speechMs:speech,inkMs:ink,durationMs:s.durationMs,withinPacingBudget};});
 const rawDoc:WhiteboardProject={title:inputs.review.snapshot.topic,width:1920,height:1080,fps:24,qualityProfile:"whiteboard-wb03b-directed-v1",hand:{style:"photo",scale:1.8},scenes:native};
 const validated=validateWhiteboardProject(rawDoc,lib.libraryIndex);
 if(!validated.project)return refuse(validated.errors.join(";"));
 const project=validated.project,laws=resolveQualityLaws(project.qualityProfile),tags=new Map([...lib.assets].map(([id,a])=>[id,a.tags]));
 for(const [index,s] of project.scenes.entries()){
  const duration=s.durationMs??0,prev=index?project.scenes[index-1]:null,carry=s.board&&prev?resolveCarriedInk(prev,prev.durationMs??0,s.board):null;
  const ev=beatSceneEvents(s,duration,geometry,tags,undefined,undefined,laws,{fps:project.fps}),camera=effectiveCameraKeys(s,project.width,project.height,duration,geometry,ev,{assetTags:tags,carryRect:carryRectFor(s,prev,geometry),laws});
  check(ev.length>0&&Math.max(...ev.map(e=>e.startMs+e.durationMs))<=duration-600,"native drawing or reading hold incomplete");
  if(s.board)check(carry?.placements.size===1&&ev.every(e=>e.assetId!==prev?.placements[0].assetId),"prior completed part not carried exactly");
  const final=frameAt(project,s,ev,geometry,(frameCount(duration,project.fps)-1)*1000/project.fps,carry,undefined,camera);
  check([...final.draws.values()].every(x=>x===1)&&[...final.texts.values()].every(x=>x===1)&&!final.hand.visible,"final native frame not complete");
 }
 const doc=serializeWhiteboardDoc({rev:1,project});
 const sourceBindingHash=fresh.reviewedBindingHash;
 const assetBinding=receipts.map(r=>({assetId:r.asset.id,assetHash:sha256Hex(r.asset.svg),sourceSpan:r.sourceSpan,drawableHash:r.drawable.fingerprint,strokeHash:r.compiled.fingerprint,partId:r.partId}));
 const reviewReceipt={version:1,kind:"creator-review-required-native-preview",sourceBindingHash,scope:proposal.scope,docHash:sha256Hex(doc),proposalHash:sha256Hex(canonicalStringify(proposal)),assets:assetBinding};
 return {project,assets:receipts.map(r=>r.asset),estimates,receipt:reviewReceipt,previewFingerprint:sha256Hex(canonicalStringify(reviewReceipt)),approvalState:"unapproved-native-preview" as const,pacingBlocked:estimates.some(e=>!e.withinPacingBudget),renderAuthority:false as const};
}
export function authoredIllustrationResponseValidator(inputs:ReviewedIllustrationInputs){
 return (response:Record<string,unknown>)=>compileReviewedIllustrationProposal(response,inputs);
}

/** Same V1 native compiler, source binding and safety laws after expanding
 * only declarative compact wire geometry. Retain the exact compact digest. */
export function compileCompactReviewedIllustration(raw:unknown,inputs:ReviewedIllustrationInputs){
 const admitted=compileReviewedIllustrationProposal(expandCompactIllustration(raw,inputs),inputs);
 const receipt={...admitted.receipt,wireEncoding:"compact-illustration/v2",wireProposalHash:sha256Hex(canonicalStringify(raw))};
 return {...admitted,receipt,previewFingerprint:sha256Hex(canonicalStringify(receipt))};
}

/** Explicit local-only Director action, one bounded request. Current local
 * adapter selection is not a negotiated structured-output capability; use
 * the ordinary compatible JSON transport, exact strict parser, no repair. */
export async function generateReviewedIllustrationPreview(inputs:ReviewedIllustrationInputs){
  if(inputs.scope.kind!=="preview")return refuse("only one/two-beat local preview is available");
  const {aiCall}=await import("../budget");
  const {llmChat,explicitLocalPreviewSettings}=await import("../llm");
  const expectedLocalPreview=await explicitLocalPreviewSettings();
  const {DATA_FENCE_RULE,fenceUntrusted}=await import("../prompt-fence");
  const start=inputs.scope.startIndex-1,count=inputs.scope.count;
  if(start+count>inputs.review.claims.length)return refuse("requested scene scope outside reviewed claims");
  const claims=inputs.review.claims.slice(start,start+count).map((c,j)=>({i:start+j+1,text:c.text}));
  const system=COMPACT_ILLUSTRATION_PROMPT+"\n"+DATA_FENCE_RULE;
  const user=fenceUntrusted("verified-current-reviewed-claims",JSON.stringify({claims}));
  return aiCall("llm","whiteboard compact reviewed illustration preview",async()=>{
    const tokenCap=count===1?COMPACT_TOKENS_PER_BEAT:1536;
    const completion=await llmChat({messages:[{role:"system",content:system},{role:"user",content:user}],temperature:0.3},{localPreviewOnly:true,expectedLocalPreview,localPreviewOutputTokens:tokenCap});
    if(completion.usage && completion.usage.outputTokens>tokenCap)return refuse("provider exceeded compact token budget");
    if(completion.choices?.length!==1)return refuse("expected one compact response");
    const choice=completion.choices[0];
    if(choice?.finish_reason!=="stop")return refuse("compact response did not finish normally");
    const raw=choice.message?.content;
    if(typeof raw!=="string"||Buffer.byteLength(raw,"utf8")>8_000*count)return refuse("compact response byte budget");
    let parsed:unknown;
    try{parsed=JSON.parse(raw);}catch{return refuse("compact response must be complete JSON");}
    return compileCompactReviewedIllustration(parsed,inputs);
  },{attempts:1});
}
