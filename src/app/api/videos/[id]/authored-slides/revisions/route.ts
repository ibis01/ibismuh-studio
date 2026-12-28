import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,getAuthoredSlideHistory,saveAuthoredSlideRevision } from "@/lib/ibismuh/authored-slides";
import { serializeVideo } from "@/lib/ibismuh/serialize";
type Ctx={params:Promise<{id:string}>};
const failure=(err:unknown)=>NextResponse.json({error:err instanceof AuthoredSlidesError?err.message:"Authored revision operation failed"},{status:err instanceof AuthoredSlidesError?err.status:400});
export async function GET(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,row=await db.video.findUnique({where:{id}});
 if(!row)return NextResponse.json({error:"Deck not found"},{status:404});
 try{return NextResponse.json(await getAuthoredSlideHistory(row),{headers:{"Cache-Control":"private, no-store"}});}catch(err){return failure(err);}
}
export async function POST(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,row=await db.video.findUnique({where:{id}});
 if(!row)return NextResponse.json({error:"Deck not found"},{status:404});
 try{const next=await saveAuthoredSlideRevision(row,await req.json());return NextResponse.json({video:await serializeVideo(next)},{status:201,headers:{"Cache-Control":"private, no-store"}});}catch(err){return failure(err);}
}
