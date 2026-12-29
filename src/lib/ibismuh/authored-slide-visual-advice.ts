// Server-only bridge to the exact, committed SL02E adviser. The original
// source and frozen tuning receipt stay untouched (one pure implementation).
import { decideDirectionTreatment, directionMetadataTerms, VisualTreatmentRefused, type VisualMetadataEvidence } from "../../../scripts/lib/sl02e-visual-treatment";
import { explicitDirectionSteps, verifyAuthoredDirectionDraft } from "./authored-slide-direction";
import { authoredSlideAssetDTO, authoredSlideAssetEligible } from "./authored-slide-assets";
import { assertCtx } from "./tenant";
import { db } from "./tenant-db";
import { canonicalStringify } from "./canonical";
import { exact, obj, refuse } from "./authored-slides-source";
import type { AuthoredSlideVisualAdvice } from "./authored-slide-visual-advice-contract";

export async function reviewAuthoredVisualTreatment(raw:unknown):Promise<AuthoredSlideVisualAdvice>{
  const ctx=assertCtx("authored visual advice");
  if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
  const request=obj(raw);exact(request,["draft","expectedFingerprint"]);
  try{canonicalStringify(request);}catch{return refuse("Malformed visual advice request");}
  // Validate the original actor/tenant-bound signature AND fresh complete
  // admitted catalog before considering any candidate ID from the draft.
  const draft=await verifyAuthoredDirectionDraft(request.draft,request.expectedFingerprint);
  const ids=[...new Set(draft.rows.flatMap(r=>r.candidates.map(c=>c.asset.assetId)))];
  if(ids.length>30||(draft.contentPolicy==="sensitive"&&ids.length))return refuse("Visual candidate perimeter changed; direct a fresh draft",409);
  const assets=ids.length?await db.mediaAsset.findMany({where:{id:{in:ids},organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",rightsStatus:"approved",verificationStatus:"pass"}}):[];
  if(assets.length!==ids.length||assets.some(a=>!authoredSlideAssetEligible(a)))return refuse("Image catalog changed; direct a fresh draft",409);
  const admitted=new Map(assets.map(a=>[a.id,a]));
  // No media reads or generated assets. Only raw admitted metadata; avoid
  // interpreting display text/matchReason as reliable evidence.
  const evidence=new Map<string,VisualMetadataEvidence>();
  for(const row of assets){
    let m;
    try{m=JSON.parse(row.requestJson??"null");}catch{return refuse("Image metadata changed; direct a fresh draft",409);}
    if(!m||m.faceStatus!=="none"||!Array.isArray(m.safetyFlags)||m.safetyFlags.some((v:unknown)=>typeof v!=="string"||/restricted|nsfw|unsafe|religious|prominent/i.test(v)))return refuse("Image safety metadata changed; direct a fresh draft",409);
    const terms=directionMetadataTerms([m.subject,m.action,m.tags].flatMap(v=>Array.isArray(v)?v.filter((x:unknown)=>typeof x==="string").slice(0,20):[]).join(" ").slice(0,1000));
    evidence.set(row.id,{scope:ctx.organizationId,assetId:row.id,kind:"image",sourceKind:"stock",rightsStatus:"approved",verificationStatus:"pass",faceStatus:"none",safetyFlags:m.safetyFlags,terms});
  }
  let rows:AuthoredSlideVisualAdvice["rows"];
  try{
    rows=draft.rows.map((row,index)=>{
      const candidateIds=row.candidates.map(c=>{
        const current=admitted.get(c.asset.assetId);
        if(!current||canonicalStringify(authoredSlideAssetDTO(current))!==canonicalStringify(c.asset))return refuse("Image catalog changed; direct a fresh draft",409);
        return current.id;
      });
      const decision=decideDirectionTreatment({scope:ctx.organizationId,sceneRef:row.sceneRef,sourceIndex:index,totalRows:draft.rows.length,narration:row.narration,policy:draft.contentPolicy,variant:row.variant,actualLayout:row.layout,explicitSteps:explicitDirectionSteps(row.narration),actualSteps:row.steps,candidateIds},candidateIds.map(id=>{
        const entry=evidence.get(id);if(!entry)return refuse("Image candidate unavailable",409);return entry;
      }));
      return {sceneRef:row.sceneRef,...decision};
    });
  }catch(error){
    if(error instanceof VisualTreatmentRefused)return refuse("Visual evidence changed; direct a fresh draft",409);
    throw error;
  }
  // Detect rights/catalog mutations during overlay construction. This is
  // advisory only; actual image selection/create/playback still verify bytes
  // and current rights under their existing authority.
  await verifyAuthoredDirectionDraft(request.draft,request.expectedFingerprint);
  return {version:1,method:"metadata-only",draftFingerprint:draft.draftFingerprint,validForMs:60000,rows};
}
