import {createHmac,timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import sharp from "sharp";
import {getAuthSecret} from "@/lib/ibismuh/auth-token";
import {requireUser,sessionIdFromRequest} from "@/lib/ibismuh/tenant";
import {hitSharedBucket} from "@/lib/ibismuh/shared-rate-limit";
import {withUploadSlot,UploadConcurrencyError} from "@/lib/ibismuh/upload-limits";
import {HttpError} from "@/lib/ibismuh/dto-mappers";
import {StorageQuotaError} from "@/lib/ibismuh/storage-quota";
import {AuthoredSlidesError} from "@/lib/ibismuh/authored-slides-source";
import {commonsStillSearchUrl,searchCommonsVerifiedStills,fetchReviewedCommonsStill,fetchCommonsStillByPageId,CommonsSourceError,type CommonsStillCandidate} from "@/lib/ibismuh/commons-verified-still";
import {importReviewedCommonsStill,type CommonsStillReview} from "@/lib/ibismuh/commons-still-catalog";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store"};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const fail=(status:number,message:string):never=>{throw new HttpError(status,message);};
const obj=(value:unknown):Record<string,unknown>=>{
 if(!value||typeof value!=="object"||Array.isArray(value))return fail(400,"Invalid photo review request");
 return value as Record<string,unknown>;
};
function exact(value:Record<string,unknown>,keys:string[]){
 if(Object.keys(value).length!==keys.length||!keys.every(key=>Object.hasOwn(value,key)))fail(400,"Unexpected photo review fields");
}
async function bounded(req:NextRequest){
 if(!req.body||!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return fail(400,"Expected JSON photo review");
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>32768){await reader.cancel();return fail(413,"Photo review request too large");}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return obj(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks))));}catch{return fail(400,"Invalid photo review request");}
}
type Receipt={candidate:CommonsStillCandidate;contentHash:string;expiresAt:number};
function sign(scope:string,body:string){
 const secret=getAuthSecret();if(!secret)return fail(503,"Photo review temporarily unavailable");
 return createHmac("sha256",secret).update("commons-still-review-v1\0").update(scope).update("\0").update(body).digest("hex");
}
function seal(scope:string,value:Receipt){const body=Buffer.from(JSON.stringify(value)).toString("base64url");return body+"."+sign(scope,body);}
function open(scope:string,token:unknown):Receipt{
 if(typeof token!=="string"||token.length>24576||!(/^[A-Za-z0-9_-]+\.[a-f0-9]{64}$/.test(token)))return fail(409,"Review the current photo again");
 const [body,sig]=token.split(".");
 if(!timingSafeEqual(Buffer.from(sig,"hex"),Buffer.from(sign(scope,body),"hex")))return fail(409,"Review expired or belongs to another session");
 const parsed=JSON.parse(Buffer.from(body,"base64url").toString("utf8")) as Receipt;
 if(!Number.isSafeInteger(parsed.expiresAt)||parsed.expiresAt<=Date.now()||!(/^[a-f0-9]{64}$/.test(parsed.contentHash)))return fail(409,"Review expired; preview the photo again");
 return parsed;
}
export async function POST(req:NextRequest){
 try{
  if(req.headers.has("authorization"))return fail(403,"Browser session required");
  const auth=await requireUser(req);if(!auth.ok)return json({error:auth.error},auth.status);auth.enter();
  const ctx=auth.ctx,sessionId=await sessionIdFromRequest(req);
  if(!sessionId)return fail(401,"Browser session required");
  if(!["owner","admin","editor"].includes(ctx.role))return fail(403,"Editor permission required");
  const scope=JSON.stringify([ctx.organizationId,ctx.userId,sessionId]),value=await bounded(req);
   const rate=await hitSharedBucket("commons-stills:"+ctx.organizationId,6);
   if(!rate.ok)return fail(429,"Too many source requests; try again in a minute");
   return await withUploadSlot(ctx.organizationId,async()=>{
    if(value.action==="search"){
     exact(value,["action","publicQuery","confirmedPublicQuery"]);
     if(value.confirmedPublicQuery!==true||typeof value.publicQuery!=="string")return fail(400,"Confirm that this short subject can be sent to Wikimedia");
     try{commonsStillSearchUrl(value.publicQuery);}catch{return fail(400,"Enter a short public subject, not a script or URL");}
     return json(await searchCommonsVerifiedStills(value.publicQuery));
    }
    if(value.action==="preview"||value.action==="preview-source"){
     let actual:Awaited<ReturnType<typeof fetchReviewedCommonsStill>>;
     if(value.action==="preview-source"){
      exact(value,["action","pageId","confirmedPublicSource"]);
      if(value.confirmedPublicSource!==true||typeof value.pageId!=="number"||!Number.isSafeInteger(value.pageId)||value.pageId<1)return fail(400,"Confirm a positive numeric public Commons page ID");
      actual=await fetchCommonsStillByPageId(value.pageId);
     }else{
      exact(value,["action","candidate"]);
      const candidate=obj(value.candidate);
      if(typeof candidate.pageId!=="number"||!Number.isSafeInteger(candidate.pageId)||candidate.pageId<1)return fail(400,"Invalid candidate");
      actual=await fetchReviewedCommonsStill(candidate as unknown as CommonsStillCandidate);
     }
     const thumbnail=await sharp(actual.bytes,{limitInputPixels:24_000_000,failOn:"error"}).resize({width:1000,height:1000,fit:"inside",withoutEnlargement:true}).jpeg({quality:86}).toBuffer();
     return json({candidate:actual.candidate,thumbnail:"data:image/jpeg;base64,"+thumbnail.toString("base64"),contentHash:actual.receipt.contentHash,reviewToken:seal(scope,{candidate:actual.candidate,contentHash:actual.receipt.contentHash,expiresAt:Date.now()+10*60*1000})});
    }
    if(value.action==="import"){
     exact(value,["action","reviewToken","confirmedRightsAndVisual","confirmedNoRestrictedContent","subject","observedAction","faceStatus"]);
     const receipt=open(scope,value.reviewToken);
     if(value.confirmedRightsAndVisual!==true||value.confirmedNoRestrictedContent!==true||!Array.isArray(value.subject)||!Array.isArray(value.observedAction)||typeof value.faceStatus!=="string")return fail(400,"Complete the photo review first");
     const review:CommonsStillReview={candidate:receipt.candidate,reviewedContentHash:receipt.contentHash,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:value.subject,action:value.observedAction,faceStatus:value.faceStatus as CommonsStillReview["faceStatus"]};
     return json({asset:await importReviewedCommonsStill(review)},201);
    }
    return fail(400,"Unknown source action");
   });
 }catch(e){
  if(e instanceof HttpError||e instanceof AuthoredSlidesError)return json({error:e.message},e.status);
  if(e instanceof CommonsSourceError)return json({error:e.message,sourceCategory:e.category},502);
  if(e instanceof UploadConcurrencyError)return json({error:"Too many source requests in flight"},429);
  if(e instanceof StorageQuotaError)return json({error:"Workspace storage quota reached"},413);
  return json({error:"Wikimedia source unavailable or changed. No unverified photo was imported.",sourceCategory:"invalid"},502);
 }
}
