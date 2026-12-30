import {createHmac,timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {requireUser,withCtx} from "@/lib/ibismuh/tenant";
import {db} from "@/lib/ibismuh/tenant-db";
import {getAuthSecret,pickSessionCookie,verifyToken} from "@/lib/ibismuh/auth-token";
import {PERSONAL_DRAFT_MAX_BYTES,type PersonalCreationKind} from "./personal-creation-draft-kinds";
import {HttpError} from "@/lib/ibismuh/dto-mappers";
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function authenticateDraftScope(req:NextRequest,kind:PersonalCreationKind){
 if(req.headers.has("authorization"))throw new HttpError(403,"Browser session required");
 const secret=getAuthSecret(),token=pickSessionCookie(n=>req.cookies.get(n)?.value);
 const session=await verifyToken(token,secret);
 if(session?.s!=="session"||!secret)throw new HttpError(401,"Browser session required");
 const result=await requireUser(req);
 if(!result.ok)throw new HttpError(result.status,result.error);
 const membership=await withCtx(result.ctx,()=>db.membership.findFirst({where:{userId:result.ctx.userId,organizationId:result.ctx.organizationId},select:{role:true}}));
 if(!membership||!["owner","admin","editor"].includes(membership.role))throw new HttpError(403,"Editor permission required");
 const ctx={...result.ctx,role:membership.role};
 const scopeToken=createHmac("sha256",secret).update(JSON.stringify([kind,ctx.organizationId,ctx.userId,session.jti])).digest("hex");
 return {run:<T>(fn:()=>Promise<T>)=>withCtx(ctx,fn),scopeToken};
}
function fail(e:unknown){return e instanceof HttpError?json({error:e.message},e.status):json({error:"Personal creation draft unavailable; keep your unsaved input and retry"},500);}
async function boundedJson(req:NextRequest):Promise<unknown>{
 if(!req.body||Number(req.headers.get("content-length")??0)>PERSONAL_DRAFT_MAX_BYTES)throw new HttpError(413,"Personal creation draft too large");
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>PERSONAL_DRAFT_MAX_BYTES){await reader.cancel();throw new HttpError(413,"Personal creation draft too large");}chunks.push(value);}}
 finally{reader.releaseLock();}
 try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{throw new HttpError(400,"Invalid personal creation draft");}
}
export function personalDraftHandlers(kind:PersonalCreationKind,read:()=>Promise<object>,save:(revision:string|null,draft:unknown,discard:boolean)=>Promise<object>){
async function GET(req:NextRequest){
 try{const scope=await authenticateDraftScope(req,kind),q=req.nextUrl.searchParams;
   if([...q.keys()].length){if([...q.keys()].length!==1||q.get("scope")!=="1")throw new HttpError(400,"Invalid draft query");return json({scopeToken:scope.scopeToken});}
   return json({...await scope.run(read),scopeToken:scope.scopeToken});}catch(e){return fail(e);}
}
async function PUT(req:NextRequest){
 try{
   const scope=await authenticateDraftScope(req,kind);
   const value=await boundedJson(req);
   if(!value||typeof value!=="object"||Array.isArray(value))throw new HttpError(400,"Invalid personal creation draft");
   const v=value as Record<string,unknown>;
   if(!["save","discard"].includes(String(v.action))||Object.keys(v).length!==4||!["action","scopeToken","expectedRevision","draft"].every(k=>k in v)||
     (v.expectedRevision!==null&&(typeof v.expectedRevision!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v.expectedRevision)))||
     (v.action==="discard"&&v.draft!==null))throw new HttpError(400,"Invalid personal creation draft");
   if(typeof v.scopeToken!=="string"||!/^[a-f0-9]{64}$/.test(v.scopeToken)||!timingSafeEqual(Buffer.from(v.scopeToken,"hex"),Buffer.from(scope.scopeToken,"hex")))throw new HttpError(409,"Account or session changed; reload before saving");
   return json({...await scope.run(()=>save(v.expectedRevision as string|null,v.draft,v.action==="discard")),scopeToken:scope.scopeToken});
 }catch(e){return fail(e);}
}
return {GET,PUT};
}
