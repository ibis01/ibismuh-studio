// Authenticated, current-revision-only bounded visual preview media.
// Never presign: each seek rechecks current plan/rights/expiry.
import { NextRequest, NextResponse } from "next/server";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import { requireUser } from "@/lib/ibismuh/tenant";
import { errorResponse, HttpError } from "@/lib/ibismuh/dto-mappers";
import { getStoryTransitionPreviewArtifact } from "@/lib/ibismuh/story-transition-preview";
export const dynamic="force-dynamic";
type Ctx={params:Promise<{id:string;previewId:string}>};
const headers:Record<string,string>={"Content-Type":"video/mp4","Accept-Ranges":"bytes","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
/** Parse only one valid byte range, including suffix/empty end. */
function byteRange(raw:string,total:number):{start:number;end:number}|null {
  const m=/^bytes=(\d*)-(\d*)$/.exec(raw);
  if(!m||(!m[1]&&!m[2])) return null;
  if(!m[1]){
    const count=Number(m[2]);if(!Number.isSafeInteger(count)||count<=0)return null;
    return{start:Math.max(0,total-count),end:total-1};
  }
  const start=Number(m[1]),end=m[2]?Math.min(Number(m[2]),total-1):total-1;
  return Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start>=0&&start<=end&&start<total?{start,end}:null;
}
export async function GET(req:NextRequest,ctx:Ctx){
  const auth=await requireUser(req);if(!auth.ok)return NextResponse.json({error:auth.error},{status:auth.status,headers:{"Cache-Control":"private, no-store"}});
  auth.enter();
  try{
    const{id,previewId}=await ctx.params;
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(previewId))throw new HttpError(404,"Preview not found");
    const a=await getStoryTransitionPreviewArtifact(id,previewId);
    const info=await stat(a.filePath);
    const total=info.size;
    if(!info.isFile()||total!==a.bytes||total<=0||total>16*1024*1024)throw new HttpError(410,"Verified preview file unavailable");
    const raw=req.headers.get("range");
    const range=raw?byteRange(raw,total):{start:0,end:total-1};
    if(!range)return new NextResponse(null,{status:416,headers:{...headers,"Content-Range":`bytes */${total}`}});
    const body=Readable.toWeb(createReadStream(a.filePath,range)) as unknown as ReadableStream<Uint8Array>;
    return new NextResponse(body,{status:raw?206:200,headers:{...headers,"Content-Length":String(range.end-range.start+1),...(raw?{"Content-Range":`bytes ${range.start}-${range.end}/${total}`}:{})}});
  }catch(e){return errorResponse(e);}
}
