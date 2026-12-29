import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,obj,exact } from "@/lib/ibismuh/authored-slides-source";
import { authoredNarrationState,enqueueAuthoredNarration,approveAuthoredNarration } from "@/lib/ibismuh/authored-slide-narration";
type Ctx={params:Promise<{id:string}>};
function failure(e:unknown){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Authored narration operation failed"},{status:e instanceof AuthoredSlidesError?e.status:400});}
export async function GET(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,video=await db.video.findUnique({where:{id}});if(!video)return NextResponse.json({error:"Deck not found"},{status:404});
 try{return NextResponse.json(await authoredNarrationState(video),{headers:{"Cache-Control":"private, no-store"}});}catch(e){return failure(e);}
}
export async function POST(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,video=await db.video.findUnique({where:{id}});if(!video)return NextResponse.json({error:"Deck not found"},{status:404});
 try{const p=obj(await req.json());
  if(p.action==="generate"){exact(p,["action","expectedFingerprint"]);return NextResponse.json(await enqueueAuthoredNarration(video,p.expectedFingerprint),{status:202});}
  if(p.action==="approve"){exact(p,["action","expectedFingerprint","expectedNarrationFingerprint"]);return NextResponse.json(await approveAuthoredNarration(video,p.expectedFingerprint,p.expectedNarrationFingerprint));}
  throw new AuthoredSlidesError(400,"Explicit generate or approve action required");
 }catch(e){return failure(e);}
}
