import {draftCreationRefusal} from "@/lib/ibismuh/personal-creation-draft-submission";
import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,createAuthoredSlides } from "@/lib/ibismuh/authored-slides";
import { serializeVideo } from "@/lib/ibismuh/serialize";
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 try{const body=await req.json();const draftRefusal=await draftCreationRefusal(req,"authored",body);if(draftRefusal)return draftRefusal;const row=await createAuthoredSlides(body);return NextResponse.json({video:await serializeVideo(row)},{status:201});}
 catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Could not create authored deck"},{status:e instanceof AuthoredSlidesError?e.status:400});}
}
