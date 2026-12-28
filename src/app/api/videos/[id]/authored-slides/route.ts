import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,authoredSlidesState,enqueueAuthoredSlides,parseAuthoredSlidesPayload } from "@/lib/ibismuh/authored-slides";
type Ctx={params:Promise<{id:string}>};
function failure(e:unknown){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Authored deck operation failed"},{status:e instanceof AuthoredSlidesError?e.status:400});}
export async function GET(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,row=await db.video.findUnique({where:{id}});
 if(!row)return NextResponse.json({error:"Deck not found"},{status:404});
 try{return NextResponse.json(await authoredSlidesState(row),{headers:{"Cache-Control":"private, no-store"}});}catch(e){return failure(e);}
}
export async function POST(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,row=await db.video.findUnique({where:{id}});
 if(!row)return NextResponse.json({error:"Deck not found"},{status:404});
 try{
   const body=await req.json();
   if(!body||typeof body!=="object"||body.action!=="preview"||Object.keys(body).some(k=>!["action","sceneRef","expectedFingerprint"].includes(k))||typeof body.sceneRef!=="string")throw new AuthoredSlidesError(400,"Explicit authored scene preview required");
   const result=await enqueueAuthoredSlides(row,parseAuthoredSlidesPayload({fingerprint:body.expectedFingerprint,sceneRef:body.sceneRef}));
   return NextResponse.json(result,{status:result.accepted?202:200});
 }catch(e){return failure(e);}
}
