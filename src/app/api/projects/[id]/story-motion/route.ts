// Dedicated Story-only motion authoring. A generic repair vocabulary change
// would invalidate unrelated lanes' already stamped plans.
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse } from "@/lib/ibismuh/dto-mappers";
import { getProjectState } from "@/lib/ibismuh/repo";
import { setStoryMotion, type StoryMotionEditInput } from "@/lib/ibismuh/pipeline";
import { validateStoryMotionSettings } from "@/lib/ibismuh/story-motion-binding";
import type { MotionSettings } from "@/lib/ibismuh/motion";
export const dynamic="force-dynamic";
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}):Promise<Response>{
  const auth=await requireUser(req);
  if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  auth.enter();
  try{
    const body:unknown=await req.json().catch(()=>null);
    if(!body||typeof body!=="object"||Array.isArray(body))return NextResponse.json({error:"typed Story motion request required"},{status:400});
    const b=body as Record<string,unknown>;
    if(typeof b.sceneRef!=="string"||!b.sceneRef||typeof b.expectedPlanRevisionId!=="string"||!b.expectedPlanRevisionId||typeof b.expectedPlanFingerprint!=="string"||!/^[a-f0-9]{64}$/.test(b.expectedPlanFingerprint))
      return NextResponse.json({error:"scene and expected plan revision/fingerprint required"},{status:400});
    const base={sceneRef:b.sceneRef,expectedPlanRevisionId:b.expectedPlanRevisionId,expectedPlanFingerprint:b.expectedPlanFingerprint};
    let input:StoryMotionEditInput;
    if(b.action==="reset"){if(b.settings!==undefined)return NextResponse.json({error:"Reset does not accept movement settings"},{status:400});input={...base,action:"reset"};}
    else if(b.action==="set"){
      try{validateStoryMotionSettings(b.settings as MotionSettings);}catch{return NextResponse.json({error:"Invalid Story Smart Motion settings"},{status:400});}
      const settings=b.settings as MotionSettings;input={...base,action:"set",settings:{mode:settings.mode,intensity:settings.intensity,curve:settings.curve,vary:settings.vary}};
    } else return NextResponse.json({error:"Story motion action must be set or reset"},{status:400});
    const {id}=await params;
    const result=await setStoryMotion(id,input);
    return NextResponse.json({...result,state:await getProjectState(id)});
  }catch(err){return errorResponse(err);}
}
