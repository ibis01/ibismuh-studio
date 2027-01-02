// Shared source evidence for real stills (Slides and Story).
// Narrow CC0 own-work pilot; no catalog admission, external calls, rights
// attestation, semantic truth or face-status inference in this module.
import {createHash} from "node:crypto";
import sharp from "sharp";
import {sniffImageFormat} from "./image-upload";
const API="https://commons.wikimedia.org/w/api.php";
const CC0="https://creativecommons.org/publicdomain/zero/1.0/" as const;
const MAX_BYTES=24*1024*1024,MAX_PIXELS=24_000_000;
const METADATA="LicenseShortName|LicenseUrl|Copyrighted|AttributionRequired|Artist|Credit|ImageDescription|Restrictions";
type Obj=Record<string,unknown>;
const object=(v:unknown):Obj|null=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Obj:null;
const text=(v:unknown,max:number):string|null=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/u.test(v)?v:null;
const validInt=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
function fail(message:string):never{throw Error(message);}
function plain(s:string):string|null{
 // Accept plain text or one standard anchor/span only, never display HTML.
 const m=s.match(/^<(a|span)\s[^<>]*>([^<>]+)<\/\1>$/u);
 const t=(m?m[2]:s).replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
 return t&&!/[<>]/u.test(t)&&!/[\u0000-\u001f\u007f]/u.test(t)?t:null;
}
function safeHttps(raw:unknown,hostname:string):URL{
 const v=text(raw,2048);if(!v)fail("Missing exact source URL");
 let u:URL;try{u=new URL(v);}catch{fail("Invalid source URL");}
 if(u.protocol!=="https:"||u.hostname!==hostname||u.username||u.password||u.port||u.hash)fail("Source host or URL is not allowed");
 return u;
}
function normalizedCc0(raw:string):boolean{
 try{const u=new URL(raw);return ["https:","http:"].includes(u.protocol)&&u.hostname==="creativecommons.org"&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&/^\/publicdomain\/zero\/1\.0(?:\/|\/deed\.en)?$/.test(u.pathname);}catch{return false;}
}
export interface CommonsStillCandidate {
 source:"wikimedia-commons";pageId:number;title:string;sourcePageUrl:string;originalUrl:string;
 sourceSha1:string;sourceTimestamp:string;sourceBytes:number;width:number;height:number;
 mime:"image/jpeg"|"image/png";licenseLabel:"CC0-1.0";licenseUrl:typeof CC0;creator:string;credit:string;description:string;
 /** Source flags are reported; they are not proof of ownership or no faces. */
 sourceCopyrighted:string;reviewRequired:true;faceStatus:"unknown";
}
/** The caller must supply an explicitly public, creator-approved query, not
 * a private script or model-provided URL. Limit six items, no pagination. */
export function commonsStillSearchUrl(publicQuery:string):URL{
 const q=publicQuery.trim().replace(/\s+/g," ");
 if(q.length<3||q.length>80||!/^[\p{L}\p{N} -]+$/u.test(q)||q.split(" ").length>8)fail("Use a short public subject query");
 const u=new URL(API);u.search=new URLSearchParams({action:"query",format:"json",formatversion:"2",generator:"search",gsrsearch:q,gsrnamespace:"6",gsrlimit:"6",prop:"imageinfo",iiprop:"url|size|sha1|mime|timestamp|extmetadata",iilimit:"1",iiextmetadatafilter:METADATA}).toString();
 return u;
}
export function commonsStillPageUrl(pageId:number):URL{
 if(!validInt(pageId,1,Number.MAX_SAFE_INTEGER))fail("Invalid source page ID");
 const u=new URL(API);u.search=new URLSearchParams({action:"query",format:"json",formatversion:"2",pageids:String(pageId),prop:"imageinfo",iiprop:"url|size|sha1|mime|timestamp|extmetadata",iilimit:"1",iiextmetadatafilter:METADATA}).toString();
 return u;
}
/** Strictly parse one actual file revision from Commons Action API. An
 * ambiguous licence or source restriction is rejected, not reclassified. */
export function readCommonsStillCandidate(raw:unknown):CommonsStillCandidate{
 const p=object(raw),id=p?.pageid,title=text(p?.title,260);
 if(!p||!validInt(id,1,Number.MAX_SAFE_INTEGER)||p.ns!==6||p.imagerepository!=="local"||p.missing!==undefined||!title?.startsWith("File:")||!Array.isArray(p.imageinfo)||p.imageinfo.length!==1)fail("Not one current Commons file revision");
 const info=object(p.imageinfo[0]);if(!info)fail("Missing current image information");
 const orig=safeHttps(info.url,"upload.wikimedia.org"),page=safeHttps(info.descriptionurl,"commons.wikimedia.org");
 const filename=title.slice(5).replace(/ /g,"_");
 if(!filename||/[\\/]/.test(filename)||filename.includes(".."))fail("Unsupported original filename");
 const fileMd5=createHash("md5").update(filename).digest("hex");
 if(decodeURIComponent(orig.pathname)!==`/wikipedia/commons/${fileMd5[0]}/${fileMd5.slice(0,2)}/${filename}`||decodeURIComponent(page.pathname)!==`/wiki/File:${filename}`||page.search)fail("Original bytes and source page do not identify the same file");
 if([...orig.searchParams.keys()].some(k=>!["utm_source","utm_campaign","utm_content"].includes(k)))fail("Unexpected original URL query");
 orig.search="";
 const meta=object(info.extmetadata);
 const value=(k:string):string|null=>{const item=object(meta?.[k]);return item?.source==="commons-desc-page"&&typeof item.value==="string"&&item.value.length<=4000?item.value:null;};
 const license=value("LicenseUrl"),artist=value("Artist"),credit=value("Credit"),description=value("ImageDescription"),copyrighted=value("Copyrighted");
 const creator=artist&&plain(artist),origin=credit&&plain(credit);
 // Commons descriptions may contain ordinary prose line breaks. Only this
 // display field may normalize CR/LF/TAB; rights, creator, credit and URL
 // checks remain unchanged. Reject every other control before trim/markup.
 const summary=description&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(description)&&plain(description.replace(/[\t\r\n]+/gu," "));
 if(value("LicenseShortName")!=="CC0"||!license||!normalizedCc0(license)||value("AttributionRequired")?.toLowerCase()!=="false"||value("Restrictions")!==""||!creator||!origin||origin.toLowerCase()!=="own work"||!summary||!copyrighted||!["true","false"].includes(copyrighted.toLowerCase()))fail("Not reviewed CC0 own-work metadata or source restrictions unknown");
 const sha1=text(info.sha1,40),timestamp=text(info.timestamp,40),size=info.size,width=info.width,height=info.height,mime=info.mime;
 if(!sha1||!/^([a-f0-9]{40})$/.test(sha1)||!timestamp||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(timestamp)||!Number.isFinite(Date.parse(timestamp))||!validInt(size,1,MAX_BYTES)||!validInt(width,1,8192)||!validInt(height,1,8192)||width*height>MAX_PIXELS||(mime!=="image/jpeg"&&mime!=="image/png"))fail("Original media identity or bounded image format unavailable");
 return {source:"wikimedia-commons",pageId:id,title,sourcePageUrl:page.href,originalUrl:orig.href,sourceSha1:sha1,sourceTimestamp:timestamp,sourceBytes:size,width,height,mime,licenseLabel:"CC0-1.0",licenseUrl:CC0,creator,credit:origin,description:summary,sourceCopyrighted:copyrighted,reviewRequired:true,faceStatus:"unknown"};
}
/** Exact source image identity, fully decode using the existing Sharp path.
 * Byte evidence remains a pending candidate; no tenant storage mutation. */
export async function verifyCommonsStillBytes(candidate:CommonsStillCandidate,bytes:Buffer){
 if(bytes.length!==candidate.sourceBytes||bytes.length>MAX_BYTES||createHash("sha1").update(bytes).digest("hex")!==candidate.sourceSha1)fail("Original bytes changed or hash mismatch");
 const format=candidate.mime==="image/jpeg"?"jpeg":"png";
 if(sniffImageFormat(bytes)!==format)fail("Original MIME differs from actual raster");
 const opts={limitInputPixels:MAX_PIXELS,failOn:"error" as const};
 const info=await sharp(bytes,opts).metadata();
 if(info.format!==format||info.width!==candidate.width||info.height!==candidate.height||(info.orientation??1)!==1||(info.pages??1)!==1)fail("Original decoded dimensions or format differ");
 await sharp(bytes,opts).resize({width:64,height:64,fit:"inside"}).raw().toBuffer();
 return {sourceSha1:candidate.sourceSha1,contentHash:createHash("sha256").update(bytes).digest("hex"),bytes:bytes.length,width:info.width,height:info.height,format,decodedSingleImage:true,reviewRequired:true as const};
}

// Shared, bounded network boundary. Only the fixed API origin and validated
// original upload URL can be used. The UI/route must separately enforce tenant
// authority, explicit public query authorization and human visual review.
import {safeFetch} from "./net-guard";
import {canonicalStringify} from "./canonical";
const UA="IbismuhStudioResearch/1.0 (https://github.com/ibis01/ibismuh-studio)";
// Sanitized categories only. The Action API can return HTTP 200 with an
// overloaded search backend error; distinguish that from an invalid image.
type CommonsSourceCategory="busy"|"timeout"|"http"|"invalid";
const SOURCE_MESSAGES:Record<CommonsSourceCategory,string>={
 busy:"Wikimedia is busy. Choose a known public Commons page ID or try again later.",
 timeout:"Wikimedia did not respond within the bounded source request. No unverified photo was imported.",
 http:"Wikimedia could not serve the source. No unverified photo was imported.",
 invalid:"Wikimedia source unavailable or changed. No unverified photo was imported.",
};
export class CommonsSourceError extends Error{
 constructor(public readonly category:CommonsSourceCategory){super(SOURCE_MESSAGES[category]);this.name="CommonsSourceError";}
}
async function commonsBuffer(url:URL|string,timeoutMs:number,maxBytes:number,accept:string){
 try{
  const res=await safeFetch(url,{timeoutMs,maxBytes,maxRedirects:0,allowPrivateHosts:false,headers:{"User-Agent":UA,"Accept":accept}});
  if(!res.ok)throw new CommonsSourceError("http");
  return Buffer.from(await res.arrayBuffer());
 }catch(e){
  if(e instanceof CommonsSourceError)throw e;
  if(e instanceof Error&&(e.name==="TimeoutError"||e.name==="AbortError"))throw new CommonsSourceError("timeout");
  // DNS/redirect/size/refused transport details are not safe user output.
  throw new CommonsSourceError("invalid");
 }
}
async function commonsJson(url:URL,exactPage=false){
 // The direct one-page metadata request measured 12.34s in a read-only
 // check. It does not depend on CirrusSearch, and receives a bounded 20s.
 // Preserve the existing stricter 12s search, 250KB and no retries.
 const raw=await commonsBuffer(url,exactPage?20_000:12_000,250_000,"application/json");
 let data:Obj|null;try{data=object(JSON.parse(raw.toString("utf8")));}catch{throw new CommonsSourceError("invalid");}
 if(!data)throw new CommonsSourceError("invalid");
 if(data.error){
  const code=object(data.error)?.code;
  throw new CommonsSourceError(code==="cirrussearch-too-busy-error"||code==="ratelimited"||code==="maxlag"?"busy":"invalid");
 }
 const pages=object(data.query)?.pages;
 if(!Array.isArray(pages)||pages.length>(exactPage?1:6))throw new CommonsSourceError("invalid");
 return pages;
}
export async function searchCommonsVerifiedStills(publicQuery:string){
 const pages=await commonsJson(commonsStillSearchUrl(publicQuery)),candidates:CommonsStillCandidate[]=[];
 const rejected:{title:string;reason:string}[]=[];
 const seen=new Set<number>();
 for(const page of pages){
  try{
   const c=readCommonsStillCandidate(page);
   if(seen.has(c.pageId))continue;
   seen.add(c.pageId);candidates.push(c);
  }catch(err){rejected.push({title:text(object(page)?.title,260)??"Unknown file",reason:err instanceof Error?err.message:"Unverified file"});}
 }
 return {candidates,rejected};
}
/** Resolve only a creator-selected numeric page ID at the fixed API origin.
 * This is an unapproved candidate: source rights and decoded bytes are still
 * required before preview, and creator/HMAC review before catalog admission.
 */
async function currentCommonsStill(pageId:number):Promise<CommonsStillCandidate>{
 const pages=await commonsJson(commonsStillPageUrl(pageId),true);
 if(pages.length!==1)throw new CommonsSourceError("invalid");
 let current:CommonsStillCandidate;try{current=readCommonsStillCandidate(pages[0]);}catch{throw new CommonsSourceError("invalid");}
 if(current.pageId!==pageId)throw new CommonsSourceError("invalid");
 return current;
}
async function acquireCurrentStill(current:CommonsStillCandidate){
 const bytes=await commonsBuffer(current.originalUrl,20_000,current.sourceBytes,current.mime);
 let receipt:Awaited<ReturnType<typeof verifyCommonsStillBytes>>;
 try{receipt=await verifyCommonsStillBytes(current,bytes);}catch{throw new CommonsSourceError("invalid");}
 return {candidate:current,bytes,receipt};
}
export async function fetchCommonsStillByPageId(pageId:number){
 return acquireCurrentStill(await currentCommonsStill(pageId));
}
/** The exact creator-reviewed metadata is refreshed before retrieval. This
 * does not itself grant import approval or change catalogue/storage. */
export async function fetchReviewedCommonsStill(reviewed:CommonsStillCandidate){
 const current=await currentCommonsStill(reviewed.pageId);
 if(canonicalStringify(current)!==canonicalStringify(reviewed))throw new CommonsSourceError("invalid");
 return acquireCurrentStill(current);
}
