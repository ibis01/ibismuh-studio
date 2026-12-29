import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,refuse } from "@/lib/ibismuh/authored-slides-source";
import { directAuthoredSlides } from "@/lib/ibismuh/authored-slide-direction";
import { hitSharedBucket } from "@/lib/ibismuh/shared-rate-limit";
export const dynamic="force-dynamic";
const maxBytes=128*1024;
async function readBounded(req:NextRequest):Promise<unknown>{
 const declared=req.headers.get("content-length");
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))return refuse("Direction request too large",413);
 if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return refuse("Expected JSON direction request",415);
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(!value)continue;size+=value.byteLength;if(size>maxBytes){await reader.cancel().catch(()=>undefined);return refuse("Direction request too large",413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return refuse("Invalid direction JSON");}
}
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403});
 const limit=await hitSharedBucket("slide-direction:"+auth.ctx.organizationId,40);
 if(!limit.ok)return NextResponse.json({error:"Direction request limit reached; try again shortly"},{status:429,headers:{"Retry-After":String(limit.retryAfterSec),"Cache-Control":"private, no-store"}});
 try{return NextResponse.json({draft:await directAuthoredSlides(await readBounded(req))},{headers:{"Cache-Control":"private, no-store"}});}
 catch(e){return NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Could not direct authored slides"},{status:e instanceof AuthoredSlidesError?e.status:500,headers:{"Cache-Control":"private, no-store"}});}
}
