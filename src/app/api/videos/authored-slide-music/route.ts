import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { listAuthoredSlideTracks } from "@/lib/ibismuh/authored-slide-music-service";
export async function GET(req:NextRequest){const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();return NextResponse.json({tracks:await listAuthoredSlideTracks()},{headers:{"Cache-Control":"private, no-store"}});}
