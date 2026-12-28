import {NextRequest,NextResponse} from "next/server";
import {requireUser} from "@/lib/ibismuh/tenant";
import {errorResponse} from "@/lib/ibismuh/dto-mappers";
import {getStudioStorySound,approveStudioSound} from "@/lib/ibismuh/studio-story-sound";
export const dynamic="force-dynamic";
type Context={params:Promise<{id:string}>};
export async function GET(req:NextRequest,{params}:Context){
  const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  auth.enter();try{return NextResponse.json(await getStudioStorySound((await params).id),{headers:{"Cache-Control":"private, no-store"}});}catch(e){return errorResponse(e);}
}
export async function POST(req:NextRequest,{params}:Context){
  const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});
  auth.enter();try{return NextResponse.json(await approveStudioSound((await params).id,await req.json().catch(()=>null)),{headers:{"Cache-Control":"private, no-store"}});}catch(e){return errorResponse(e);}
}
