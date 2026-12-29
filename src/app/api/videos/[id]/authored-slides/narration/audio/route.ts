import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError } from "@/lib/ibismuh/authored-slides-source";
import { getAuthoredNarrationBytes } from "@/lib/ibismuh/authored-slide-narration";
type Ctx={params:Promise<{id:string}>};
export async function GET(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,video=await db.video.findUnique({where:{id}});if(!video)return NextResponse.json({error:"Deck not found"},{status:404});
 try{const bytes=await getAuthoredNarrationBytes(video);return new NextResponse(new Uint8Array(bytes),{headers:{"Content-Type":"audio/wav","Content-Length":String(bytes.length),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});}
 catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Narration verification failed"},{status:e instanceof AuthoredSlidesError?e.status:409,headers:{"Cache-Control":"private, no-store"}});}
}
