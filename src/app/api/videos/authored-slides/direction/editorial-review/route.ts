import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,refuse } from "@/lib/ibismuh/authored-slides-source";
import { reviewAuthoredAlternate } from "@/lib/ibismuh/authored-slide-alternate-review";
import { isHeadlineReviewAction } from "@/lib/ibismuh/authored-slide-headline-contract";
import { reviewAuthoredHeadlines } from "@/lib/ibismuh/authored-slide-headline-review-service";
import { hitSharedBucket } from "@/lib/ibismuh/shared-rate-limit";
export const dynamic="force-dynamic";
const privateHeaders={"Cache-Control":"private, no-store"},maxBytes=256*1024;
async function readBounded(req:NextRequest):Promise<unknown>{
  const declared=req.headers.get("content-length");
  if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))return refuse("Editorial review request too large",413);
  if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return refuse("Expected JSON editorial review request",415);
  const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;if(!value)continue;size+=value.byteLength;if(size>maxBytes){await reader.cancel().catch(()=>undefined);return refuse("Editorial review request too large",413);}chunks.push(value);}}
  finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return refuse("Invalid editorial review JSON");}
}
export async function POST(req:NextRequest){
  const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status,headers:privateHeaders});auth.enter();
  if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403,headers:privateHeaders});
  const limit=await hitSharedBucket("slide-editorial-review:"+auth.ctx.organizationId,20);
  if(!limit.ok)return NextResponse.json({error:"Editorial review request limit reached; try again shortly"},{status:429,headers:{...privateHeaders,"Retry-After":String(limit.retryAfterSec)}});
  try{const raw=await readBounded(req);return NextResponse.json({review:isHeadlineReviewAction(raw)?await reviewAuthoredHeadlines(raw):await reviewAuthoredAlternate(raw)},{headers:privateHeaders});}
  catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Could not review the editorial alternate"},{status:e instanceof AuthoredSlidesError?e.status:500,headers:privateHeaders});}
}
