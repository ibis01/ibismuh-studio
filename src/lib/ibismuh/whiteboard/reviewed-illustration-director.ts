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

/** Explicit local-only Director action. No retry, fallback or provider override;
 * input is only the signed current reviewed claims. */
export async function generateReviewedIllustrationPreview(inputs:ReviewedIllustrationInputs){
  if(inputs.scope.kind!=="preview")return refuse("only one/two-beat local preview is available");
  const {aiCallJson}=await import("../ai");
  const {llmChat,explicitLocalPreviewSettings}=await import("../llm");
  const expectedLocalPreview=await explicitLocalPreviewSettings();
  const {DATA_FENCE_RULE,fenceUntrusted}=await import("../prompt-fence");
  const start=inputs.scope.startIndex-1,count=inputs.scope.count;
  if(start+count>inputs.review.claims.length)return refuse("requested scene scope outside reviewed claims");
  const claims=inputs.review.claims.slice(start,start+count).map(c=>({id:c.id,text:c.text,narrationHash:sha256Hex(c.text)}));
  const system=[
    "Design a legible continuous educational whiteboard illustration of supplied exact reviewed claims. Show recognizable subjects and factual relationships, not generic nodes or text cards. Never invent details; if no supported drawing is possible return {}.",
    "Return only JSON object version reviewed-illustration-director/v1; sourceBindingHash and scope exactly as supplied; groups array with 1 or 2 adjacent ordered beats (every requested claim exactly once).",
    "Each beat {claimId,narrationHash,part:{partId,subject,action,support,definition},labels:[],relation?}. Every support is {claimId,start,end,text}, exact JS string offsets and verbatim substring. Label object {id,support,x,y,size} short source words, 34–54 px, separated from strokes, maximum 4.",
    "definition {id,version:1,viewBox:{x:0,y:0,width:1600,height:820},semanticTags:[],root,anchors:[],provenance:{author:'Original illustration draft',license:'Unreviewed original draft'}}. root is a group {kind:'group',id,children:[...]}; paths {kind:'path',id,commands:[{cmd:'M',coords:[x,y]},{cmd:'L',coords:[x,y]}],stroke:'#142f46',strokeWidth:4}. Allowed M,L,Q,C,Z commands (coords arity 2,2,4,6,0); one M at start per path. Stroke palette #142f46,#176b70,#217249,#a96c13,#2866a1,#943d3f. 64 paths total, 512 total commands, coordinates inside canvas. No fill, images, URLs, SVG, code or arbitrary CSS. Anchor {id,position:[x,y]} must touch real ink.",
    "Second beat in group must draw a real connector path joining prior anchor to current anchor, preserving carried ink; relation {fromAnchor,toAnchor,connectorNodeId,support,meaning:'magnification'|'flow'|'connection'}. If no source-supported connection use separate groups.",
    DATA_FENCE_RULE
  ].join("\n");
  const user=fenceUntrusted("verified-current-reviewed-claims",JSON.stringify({sourceBindingHash:inputs.storedBindingHash,scope:inputs.scope,claims}));
  return aiCallJson("llm","whiteboard reviewed illustration preview",async()=>{
    const completion=await llmChat({messages:[{role:"system",content:system},{role:"user",content:user}],temperature:0.3},{localPreviewOnly:true,expectedLocalPreview});
    return completion.choices?.[0]?.message?.content??"";
  },{validate:authoredIllustrationResponseValidator(inputs),retry:{attempts:1}});
}
