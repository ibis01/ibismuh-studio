import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError,exact,obj,refuse } from "@/lib/ibismuh/authored-slides-source";
import { hitSharedBucket } from "@/lib/ibismuh/shared-rate-limit";
import { cancelSlideModelDirection,enqueueSlideModelDirection,getSlideModelCapability,getSlideModelDirection,listSlideModelDirections } from "@/lib/ibismuh/authored-slide-model-jobs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const maxBytes=192*1024;
async function bounded(req:NextRequest):Promise<unknown>{
 const declared=req.headers.get("content-length");if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))return refuse("Model direction request too large",413);
 if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return refuse("Expected JSON model direction request",415);
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(!value)continue;size+=value.byteLength;if(size>maxBytes){await reader.cancel().catch(()=>undefined);return refuse("Model direction request too large",413);}chunks.push(value);}}finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{return refuse("Invalid model direction JSON");}
}
const failure=(e:unknown)=>NextResponse.json({error:e instanceof AuthoredSlidesError?e.message:"Local model direction unavailable"},{status:e instanceof AuthoredSlidesError?e.status:500,headers});
const validId=(v:unknown):v is string=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
export async function GET(req:NextRequest){const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status,headers});auth.enter();if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403,headers});try{const url=req.nextUrl,id=url.searchParams.get("jobId"),qual=url.searchParams.get("qualification");
 if(qual!==null&&(qual!=="1"||url.searchParams.getAll("qualification").length!==1))return refuse("Invalid qualification view");
 const qualification=qual==="1";if(qualification&&auth.ctx.role!=="owner")return refuse("Owner permission required",403);
 if(id!==null){if(!validId(id))return refuse("Unknown model direction request",404);return NextResponse.json(await getSlideModelDirection(id),{headers});}
 if(url.searchParams.get("recent")==="1")return NextResponse.json({requests:await listSlideModelDirections(qualification)},{headers});return NextResponse.json(await getSlideModelCapability(qualification),{headers});}catch(e){return failure(e);}}
export async function POST(req:NextRequest){const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status,headers});auth.enter();if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403,headers});try{const limit=await hitSharedBucket("slide-model-direction:"+auth.ctx.organizationId,20);if(!limit.ok)return NextResponse.json({error:"Model direction request limit reached"},{status:429,headers:{...headers,"Retry-After":String(limit.retryAfterSec)}});const raw=obj(await bounded(req));if(raw.action==="cancel"){exact(raw,["action","jobId"]);if(!validId(raw.jobId))return refuse("Unknown model direction request",404);return NextResponse.json(await cancelSlideModelDirection(raw.jobId),{headers});}return NextResponse.json(await enqueueSlideModelDirection(raw),{status:202,headers});}catch(e){return failure(e);}}
