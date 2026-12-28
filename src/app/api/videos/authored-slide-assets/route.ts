import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { AuthoredSlidesError } from "@/lib/ibismuh/authored-slides-source";
import { AUTHORED_UPLOAD_MAX_BYTES,listAuthoredSlideAssets,uploadAuthoredSlideAsset } from "@/lib/ibismuh/authored-slide-assets";
import { enforceRequestContentLength,enforceFileSize,withUploadSlot,UploadTooLargeError,UploadConcurrencyError } from "@/lib/ibismuh/upload-limits";
import { StorageQuotaError } from "@/lib/ibismuh/storage-quota";

export const dynamic="force-dynamic";
export async function GET(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 return NextResponse.json({assets:await listAuthoredSlideAssets()},{headers:{"Cache-Control":"private, no-store"}});
}
// Also cap the actual stream, not just a caller-controlled Content-Length;
// parse multipart only after the body is known to be bounded.
async function boundedForm(req:NextRequest):Promise<FormData>{
 const max=AUTHORED_UPLOAD_MAX_BYTES+64*1024;
 enforceRequestContentLength(req,max,"Photo upload");
 const type=req.headers.get("content-type");
 if(!type?.toLowerCase().startsWith("multipart/form-data;")||!req.body)throw new AuthoredSlidesError(400,"Expected a multipart photo upload");
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];
 let length=0;
 try{
   for(;;){const {value,done}=await reader.read();if(done)break;if(!value)continue;length+=value.byteLength;if(length>max){await reader.cancel().catch(()=>undefined);throw new UploadTooLargeError("Photo upload exceeds 10 MB");}chunks.push(value);}
 }finally{reader.releaseLock();}
 try{return await new Response(new Uint8Array(Buffer.concat(chunks)),{headers:{"Content-Type":type}}).formData();}
 catch{throw new AuthoredSlidesError(400,"Invalid multipart photo upload");}
}
export async function POST(req:NextRequest){
 const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status});auth.enter();
 if(!["owner","admin","editor"].includes(auth.ctx.role))return NextResponse.json({error:"Editor permission required"},{status:403});
 try{return await withUploadSlot(auth.ctx.organizationId,async()=>{
   const form=await boundedForm(req),allowed=["file","rights","attested","creator","sourcePageUrl"];
   const keys=Array.from(form.keys());
   if(keys.some(k=>!allowed.includes(k))||new Set(keys).size!==keys.length)throw new AuthoredSlidesError(400,"Unexpected or repeated photo upload field");
   const file=form.get("file");
   if(!(file instanceof File))throw new AuthoredSlidesError(400,"Attach one photo file");
   enforceFileSize(file,AUTHORED_UPLOAD_MAX_BYTES,"Photo");
   const asset=await uploadAuthoredSlideAsset(Buffer.from(await file.arrayBuffer()),{rights:form.get("rights"),attested:form.get("attested"),creator:form.get("creator"),sourcePageUrl:form.get("sourcePageUrl")});
   return NextResponse.json({asset},{status:201,headers:{"Cache-Control":"private, no-store"}});
 });}catch(err){
   const status=err instanceof AuthoredSlidesError?err.status:err instanceof UploadTooLargeError?413:err instanceof UploadConcurrencyError?429:err instanceof StorageQuotaError?413:500;
   return NextResponse.json({error:status===500?"Photo upload failed":err instanceof Error?err.message:"Photo upload refused"},{status});
 }
}
