import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,createAuthoredSlides } from "@/lib/ibismuh/authored-slides";
import { serializeVideo } from "@/lib/ibismuh/serialize";
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 try{const row=await createAuthoredSlides(await req.json());return NextResponse.json({video:await serializeVideo(row)},{status:201});}
 catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Could not create authored deck"},{status:e instanceof AuthoredSlidesError?e.status:400});}
}
