import {NextRequest,NextResponse} from "next/server";
import {requireUser} from "@/lib/ibismuh/tenant";
import {hitSharedBucket} from "@/lib/ibismuh/shared-rate-limit";
import {retrieveTopicEvidence,retrieveTopicEvidencePages,reviewTopicEvidence,verifyReviewedTopicEvidence,TopicEvidenceError} from "@/lib/ibismuh/topic-evidence";
import {directAuthoredSlides} from "@/lib/ibismuh/authored-slide-direction";
import {claimSceneMap} from "@/lib/ibismuh/topic-evidence-contract";
import {AuthoredSlidesError} from "@/lib/ibismuh/authored-slides-source";
export const dynamic="force-dynamic";
function response(body:unknown,status=200){return NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});}
async function bounded(req:NextRequest){
 if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))throw new TopicEvidenceError("Expected JSON",415);
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(!value)continue;size+=value.byteLength;if(size>24_000){await reader.cancel();throw new TopicEvidenceError("Evidence request too large",413);}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return JSON.parse(Buffer.concat(chunks).toString("utf8"));}catch{throw new TopicEvidenceError("Invalid JSON");}
}
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return response({error:auth.error},auth.status);auth.enter();
 if(!["owner","editor","admin"].includes(auth.ctx.role))return response({error:"Editor permission required"},403);
 try{
  const raw=await bounded(req);if(!raw||typeof raw!=="object"||Array.isArray(raw))throw new TopicEvidenceError("Invalid request");
  const {action,...body}=raw;
  if(action==="retrieve"||action==="retrieve-pages"){
   const fields=action==="retrieve"?["topic","approved"]:["topic","pageIds","approved"];
   if(Object.keys(body).length!==fields.length||!fields.every(k=>Object.hasOwn(body,k)))throw new TopicEvidenceError("Invalid retrieval fields");
   const limit=await hitSharedBucket("topic-evidence:"+auth.ctx.organizationId,4);if(!limit.ok)return response({error:"Public evidence rate limit; try later"},429);
   return response({snapshot:action==="retrieve"?await retrieveTopicEvidence(body.topic,body.approved):await retrieveTopicEvidencePages(body.topic,body.pageIds,body.approved)});
  }
  if(action==="review"){
   const limit=await hitSharedBucket("topic-evidence-review:"+auth.ctx.organizationId,20);if(!limit.ok)return response({error:"Evidence review rate limit; try later"},429);
   return response({review:reviewTopicEvidence(body)});
  }
  if(action==="direct"){
   const {review,...input}=body;
   if(Object.keys(input).length!==6||!["topic","script","aspect","audience","purpose","contentPolicy"].every(k=>Object.hasOwn(input,k)))throw new TopicEvidenceError("Invalid evidence direction fields");
   const verified=verifyReviewedTopicEvidence(review,input.topic,input.script);
   const limit=await hitSharedBucket("slide-direction:"+auth.ctx.organizationId,40);if(!limit.ok)return response({error:"Direction request limit reached; try later"},429);
   const draft=await directAuthoredSlides({action:"direct",...input,script:verified.script});
   return response({draft,sceneClaims:claimSceneMap(verified,draft.rows)});
  }
  throw new TopicEvidenceError("Unknown evidence action");
 }catch(e){return response({error:e instanceof TopicEvidenceError||e instanceof AuthoredSlidesError?e.message:"Evidence operation failed safely",...(e instanceof TopicEvidenceError&&e.sourceCategory?{sourceCategory:e.sourceCategory}:{})},e instanceof TopicEvidenceError||e instanceof AuthoredSlidesError?e.status:503);}
}
