import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/ibismuh/tenant-db";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError } from "@/lib/ibismuh/authored-slides-source";
import { getAuthoredMusicBytes } from "@/lib/ibismuh/authored-slide-music-service";
type Ctx={params:Promise<{id:string}>};
export async function GET(req:NextRequest,ctx:Ctx){const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();const {id}=await ctx.params,v=await db.video.findUnique({where:{id}});if(!v)return NextResponse.json({error:"Deck not found"},{status:404});try{const bytes=await getAuthoredMusicBytes(v);return new NextResponse(new Uint8Array(bytes),{headers:{"Content-Type":"audio/mp4","Content-Length":String(bytes.length),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});}catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Soundtrack verification failed"},{status:e instanceof AuthoredSlidesError?e.status:409,headers:{"Cache-Control":"private, no-store"}});}}
