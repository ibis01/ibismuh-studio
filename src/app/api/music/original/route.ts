import { NextRequest,NextResponse } from "next/server";
import { requireUser } from "@/lib/ibismuh/tenant";
import { HttpError } from "@/lib/ibismuh/dto-mappers";
import { listOriginalMusic,requestOriginalMusic,cancelOriginalMusic,approveOriginalMusic } from "@/lib/ibismuh/studio-original-music";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
function failure(err:unknown){return reply({error:err instanceof HttpError?err.message:"Original music request failed"},err instanceof HttpError?err.status:500);}
export async function GET(req:NextRequest){const auth=await requireUser(req);if(!auth.ok)return reply({error:auth.error},auth.status);auth.enter();try{return reply({requests:await listOriginalMusic()});}catch(err){return failure(err);}}
async function readBoundedBody(req:NextRequest):Promise<Record<string,unknown>|null>{
  if(Number(req.headers.get("content-length")??0)>4096)throw new HttpError(413,"Original music request too large");
  const reader=req.body?.getReader();if(!reader)return null;
  const decoder=new TextDecoder();let bytes=0,text="";
  try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>4096){await reader.cancel();throw new HttpError(413,"Original music request too large");}text+=decoder.decode(value,{stream:true});}text+=decoder.decode();const body=JSON.parse(text);return body&&typeof body==="object"&&!Array.isArray(body)?body:null;}
  catch(err){if(err instanceof HttpError)throw err;return null;}finally{reader.releaseLock();}
}
export async function POST(req:NextRequest){const auth=await requireUser(req);if(!auth.ok)return reply({error:auth.error},auth.status);auth.enter();try{const body=await readBoundedBody(req);if(body?.action==="generate")return reply({request:await requestOriginalMusic(body.controls)},202);if(typeof body?.jobId==="string"&&body.jobId.length<=128){if(body.action==="cancel")return reply({request:await cancelOriginalMusic(body.jobId)});if(body.action==="approve")return reply({request:await approveOriginalMusic(body.jobId)});}return reply({error:"Invalid original music action"},400);}catch(err){return failure(err);}}
