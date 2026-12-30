import {timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {authenticateDraftScope} from "./personal-creation-draft-http";
import {parseDraftSubmissionHeaders} from "./personal-creation-draft-submission-proof";
import {COMMON_CREATION_KIND,PERSONAL_CREATION_KIND,STUDIO_BRIEF_KIND} from "./personal-creation-draft-kinds";
import {commonCreation,studioBrief} from "./common-creation-draft";
import {readPersonalCreation} from "./personal-creation-draft";
import {matchesCommonSubmission,matchesStudioSubmission,matchesAuthoredSubmission} from "./personal-creation-draft-submission-contract";
import {compatibleLane,generationLane} from "./generation-flow";
import {LANE_REGISTRY,LANE_UI_META} from "./studio-lanes";
type Operation="video"|"batch"|"authored"|"studio";
const refusal=()=>NextResponse.json({error:"Saved creation draft changed. Review and save it again before creating."},{status:409,headers:{"Cache-Control":"private, no-store"}});
/** Called after normal route authentication, before creation or any provider/job admission. */
export async function draftCreationRefusal(req:NextRequest,operation:Operation,body:unknown):Promise<NextResponse|null>{
 try{
  const proof=parseDraftSubmissionHeaders(req.headers);if(!proof)return null; // historic callers unchanged
  const kind=operation==="authored"?PERSONAL_CREATION_KIND:operation==="studio"?STUDIO_BRIEF_KIND:COMMON_CREATION_KIND;
  const scope=await authenticateDraftScope(req,kind);
  if(!timingSafeEqual(Buffer.from(proof.scopeToken,"hex"),Buffer.from(scope.scopeToken,"hex")))return refusal();
  const current=(r:{revision:string|null;draft:unknown;warning:string|null})=>r.revision===proof.revision&&r.draft!==null&&r.warning===null;
  const allowed=await scope.run(async()=>{
    if(operation==="authored"){const r=await readPersonalCreation();return current(r)&&!!r.draft&&matchesAuthoredSubmission(body,r.draft.form);}
    if(operation==="studio"){const r=await studioBrief.read();return current(r)&&!!r.draft&&matchesStudioSubmission(body,r.draft,LANE_UI_META[r.draft.lane].title,LANE_REGISTRY[r.draft.lane].supportedAspects);}
    const r=await commonCreation.read();if(!current(r)||!r.draft)return false;
    const d=r.draft,lane=compatibleLane(generationLane(d.pickedType,d.format,d.renderMode,d.characterId!=="none"),d.format,d.renderMode);
    return matchesCommonSubmission(body,d,lane,operation==="batch");
  });
  return allowed?null:refusal();
 }catch{return refusal();}
}
