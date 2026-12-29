import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError } from "@/lib/ibismuh/authored-slides-source";
import { authoredNarrationState } from "@/lib/ibismuh/authored-slide-narration";
import { formatAuthoredSlideSrt } from "@/lib/ibismuh/authored-slide-caption-contract";
type Ctx={params:Promise<{id:string}>};
export async function GET(req:NextRequest,ctx:Ctx){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 const {id}=await ctx.params,video=await db.video.findUnique({where:{id}});if(!video)return NextResponse.json({error:"Deck not found"},{status:404});
 try{const {captions}=await authoredNarrationState(video);if(!captions)return NextResponse.json({error:"No approved captioned narration"},{status:409});
  const srt=formatAuthoredSlideSrt(captions.cues);
  return new NextResponse(srt,{headers:{"Content-Type":"application/x-subrip; charset=utf-8","Content-Disposition":"attachment; filename=authored-slides.srt","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Caption verification failed"},{status:e instanceof AuthoredSlidesError?e.status:409,headers:{"Cache-Control":"private, no-store"}});}
}
