// Fixed, bounded Wikimedia public-source discovery via existing SSRF guard.
// Search+lead is an observed excerpt, not immutable revision content or a
// primary authority. All source text is data only: no model/tools execute it.
import {createHmac,timingSafeEqual} from "node:crypto";
import {canonicalStringify,sha256Hex,sha256HexBytes} from "./canonical";
import {safeFetchBuffer} from "./net-guard";
import {getAuthSecret} from "./auth-token";
import {assertCtx} from "./tenant";
import {normalizeEvidenceText,evidenceWords,completedEvidenceSpans,EVIDENCE_WORDS_MIN,EVIDENCE_WORDS_MAX,type TopicEvidenceSnapshot,type TopicEvidenceSource,type ReviewedTopicEvidence,type TopicEvidenceClaim} from "./topic-evidence-contract";
const API="https://en.wikipedia.org/w/api.php";
const UA="IbismuhStudioResearch/1.0 (https://github.com/ibis01/ibismuh-studio)";
const LICENSE="https://creativecommons.org/licenses/by-sa/4.0/";
export class TopicEvidenceError extends Error {constructor(message:string,readonly status=400,readonly sourceCategory?:"busy"|"timeout"|"http"|"transport"|"invalid"){super(message);}}
const fail=(message:string,status=400):never=>{throw new TopicEvidenceError(message,status);};
const object=(x:unknown):Record<string,unknown>=>x!==null&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:fail("Expected evidence object");
function exact(x:Record<string,unknown>,fields:readonly string[]){if(Object.keys(x).length!==fields.length||fields.some(k=>!Object.hasOwn(x,k)))fail("Unexpected evidence fields");}
const text=(x:unknown,max:number,min=1):string=>typeof x==="string"&&x.length<=max&&x.trim().length>=min&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(x)?x:fail("Invalid evidence text");
const int=(x:unknown,min:number,max:number):number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=min&&x<=max?x:fail("Invalid evidence index");
const digest=(x:unknown)=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)?x:fail("Invalid evidence digest");
function iso(x:unknown){const s=text(x,30);if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)||!Number.isFinite(Date.parse(s)))fail("Invalid source date");return s;}
export function publicEvidenceQuery(raw:unknown){const q=normalizeEvidenceText(text(raw,120,3));if(q.length<3||q.length>100||q.split(" ").length>12||!/^[\p{L}\p{N} -]+$/u.test(q))fail("Use a short public topic, not private text or a URL");return q;}
// MediaWiki API:Revisions mode 1 returns the latest revision for each page;
// explicit rvlimit is for single-page mode (https://www.mediawiki.org/wiki/API:Revisions).
export function topicEvidenceUrl(topic:string){const u=new URL(API);u.search=new URLSearchParams({action:"query",format:"json",formatversion:"2",generator:"search",gsrsearch:publicEvidenceQuery(topic),gsrnamespace:"0",gsrlimit:"2",prop:"revisions|extracts|pageprops",rvprop:"ids|timestamp",exintro:"1",explaintext:"1",exchars:"1200",ppprop:"disambiguation"}).toString();return u;}
// Exact creator-selected public pages, not search or a historical excerpt lookup.
export function publicEvidencePageIds(raw:unknown):number[]{
 if(!Array.isArray(raw)||raw.length<1||raw.length>2)fail("Choose one or two positive Wikipedia page IDs");
 const ids=(raw as unknown[]).map(x=>int(x,1,Number.MAX_SAFE_INTEGER));
 if(new Set(ids).size!==ids.length)fail("Choose distinct Wikipedia page IDs");
 return ids;
}
export function topicEvidencePagesUrl(pageIds:unknown){
 const u=new URL(API);u.search=new URLSearchParams({action:"query",format:"json",formatversion:"2",pageids:publicEvidencePageIds(pageIds).join("|"),prop:"revisions|extracts|pageprops",rvprop:"ids|timestamp",exintro:"1",explaintext:"1",exchars:"1200",exlimit:"2",ppprop:"disambiguation"}).toString();return u;
}
export function parseTopicEvidenceResponse(raw:unknown):TopicEvidenceSource[]{
 const root=object(raw);if(root.error)fail("Public evidence search refused or unavailable",503);
 const pages=root.query===undefined?[]:object(root.query).pages;
 if(!Array.isArray(pages)||pages.length>2)return fail("Invalid public source response",503);
 const sources:TopicEvidenceSource[]=[];
 for(const entry of pages){
  try{
   const p=object(entry);if(p.ns!==0||p.missing!==undefined||p.pageprops&&Object.hasOwn(object(p.pageprops),"disambiguation"))continue;
   const pageId=int(p.pageid,1,Number.MAX_SAFE_INTEGER),title=text(p.title,160);
   if(!Array.isArray(p.revisions)||p.revisions.length!==1)continue;
   const r=object(p.revisions[0]),revisionId=int(r.revid,1,Number.MAX_SAFE_INTEGER),observedRevisionAt=iso(r.timestamp);
   const excerpt=text(p.extract,1250,100);if(/[<>]/u.test(excerpt)||excerpt.trim()!==excerpt)continue;
   const excerptSha256=sha256Hex(excerpt);
   if(sources.some(s=>s.pageId===pageId))continue;
   sources.push({id:"wiki-"+pageId+"-"+revisionId,pageId,revisionId,observedRevisionAt,title,permalink:"https://en.wikipedia.org/w/index.php?oldid="+revisionId,licenseUrl:LICENSE,excerpt,excerptSha256});
  }catch(e){if(!(e instanceof TopicEvidenceError))throw e;}
 }
 if(!sources.length)fail("No bounded source excerpt retrieved; supply reviewed evidence or change the topic",422);
 return sources;
}
type Scope={organizationId:string;userId:string};
function authority(){const ctx=assertCtx("topic evidence");if(!["owner","editor","admin"].includes(ctx.role))fail("Editor permission required",403);const secret=getAuthSecret();if(!secret)return fail("Evidence signing unavailable",503);return {ctx,secret};}
function signature(kind:string,body:unknown,scope:Scope,secret:string){return createHmac("sha256",secret).update("topic-evidence-"+kind+"-v1\0").update(canonicalStringify({organizationId:scope.organizationId,userId:scope.userId,body})).digest("hex");}
function checkSignature(expected:string,actual:unknown){const received=digest(actual);if(!timingSafeEqual(Buffer.from(expected,"hex"),Buffer.from(received,"hex")))fail("Evidence was changed or belongs to another creator",409);}
export function makeTopicSnapshot(topic:string,bytes:Uint8Array,scope:Scope,secret:string,now=new Date(),expectedPageIds?:readonly number[]):TopicEvidenceSnapshot{
 const decoded:unknown=JSON.parse(Buffer.from(bytes).toString("utf8"));
 if(expectedPageIds){
  const r=object(decoded),query=object(r.query),pages=query.pages;
  if(r.continue!==undefined||query.redirects!==undefined||!Array.isArray(pages)||pages.length!==expectedPageIds.length||pages.some(p=>Object.hasOwn(object(p),"redirect")))fail("Exact public page response incomplete or redirected",503);
 }
 const sources=parseTopicEvidenceResponse(decoded);
 if(expectedPageIds&&(sources.length!==expectedPageIds.length||expectedPageIds.some(id=>!sources.some(s=>s.pageId===id))))fail("Exact public pages could not all be verified",503);
 const body={version:1 as const,kind:"retrieved-encyclopedia-excerpt" as const,topic:publicEvidenceQuery(topic),retrievedAt:now.toISOString(),sources,responseSha256:sha256HexBytes(bytes)};
 return {...body,signature:signature("snapshot",body,scope,secret)};
}
export async function retrieveTopicEvidence(topic:unknown,approved:unknown){
 if(approved!==true)fail("Confirm the topic is public before searching",422);
 const {ctx,secret}=authority(),q=publicEvidenceQuery(topic);
 let bytes:Buffer;try{bytes=await safeFetchBuffer(topicEvidenceUrl(q),{timeoutMs:15_000,maxBytes:40_000,maxRedirects:0,allowPrivateHosts:false,headers:{"User-Agent":UA,Accept:"application/json"}});}
 catch{ return fail("Public source search unavailable; no automatic retry",503); }
 return makeTopicSnapshot(q,bytes,ctx,secret);
}
export async function retrieveTopicEvidencePages(topic:unknown,pageIds:unknown,approved:unknown){
 if(approved!==true)fail("Confirm these public source pages before retrieving",422);
 const {ctx,secret}=authority(),q=publicEvidenceQuery(topic),ids=publicEvidencePageIds(pageIds);
 let bytes:Buffer;
 try{bytes=await safeFetchBuffer(topicEvidencePagesUrl(ids),{timeoutMs:15_000,maxBytes:40_000,maxRedirects:0,allowPrivateHosts:false,headers:{"User-Agent":UA,Accept:"application/json"}});}
 catch(e){
  const name=e instanceof Error?e.name:"",message=e instanceof Error?e.message:"";
  throw new TopicEvidenceError("Exact public source retrieval unavailable; no automatic retry",503,name==="TimeoutError"||name==="AbortError"?"timeout":/^The site answered [45]\d\d\b/u.test(message)?"http":"transport");
 }
 try{
  const root=object(JSON.parse(Buffer.from(bytes).toString("utf8")));
  if(root.error){
   const code=object(root.error).code;
   throw new TopicEvidenceError("Exact public source retrieval refused; no automatic retry",503,typeof code==="string"&&["maxlag","readonly","ratelimited","cirrussearch-too-busy-error"].includes(code)?"busy":"invalid");
  }
  return makeTopicSnapshot(q,bytes,ctx,secret,new Date(),ids);
 }catch(e){
  if(e instanceof TopicEvidenceError&&e.sourceCategory)throw e;
  throw new TopicEvidenceError("Exact public pages could not all be verified; no automatic retry",503,"invalid");
 }
}
function verifiedSnapshot(raw:unknown,topic:string,scope:Scope,secret:string):TopicEvidenceSnapshot{
 const s=object(raw);exact(s,["version","kind","topic","retrievedAt","sources","responseSha256","signature"]);
 const {signature:proof,...body}=s;checkSignature(signature("snapshot",body,scope,secret),proof);
 if(s.version!==1||s.kind!=="retrieved-encyclopedia-excerpt"||s.topic!==publicEvidenceQuery(topic))fail("Evidence scope differs from the current topic",409);
 const snapshot=s as unknown as TopicEvidenceSnapshot;
 if(!snapshot.sources.length||snapshot.sources.some(x=>sha256Hex(x.excerpt)!==x.excerptSha256))fail("Evidence text digest changed",409);
 return snapshot;
}
function copiedLongPassage(claim:string,excerpt:string){
 const words=(x:string)=>x.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[],a=words(claim),b=words(excerpt).join(" ");
 return a.some((_,i)=>i+11<=a.length&&(" "+b+" ").includes(" "+a.slice(i,i+11).join(" ")+" "));
}
export function compileTopicEvidence(raw:unknown,scope:Scope,secret:string):ReviewedTopicEvidence{
 const r=object(raw);exact(r,["topic","snapshot","claims","reviewed"]);
 if(r.reviewed!==true)fail("Review each factual claim against the cited evidence first",422);
 const topic=publicEvidenceQuery(r.topic),snapshot=verifiedSnapshot(r.snapshot,topic,scope,secret);
 if(!Array.isArray(r.claims)||r.claims.length<3||r.claims.length>16)return fail("Provide 3–16 concise reviewed claims");
 const claims:TopicEvidenceClaim[]=[];let offset=0;const seen=new Set<string>();
 for(const rawClaim of r.claims){
  const c=object(rawClaim);exact(c,["sourceId","start","end","text"]);
  const source=snapshot.sources.find(s=>s.id===c.sourceId);if(!source)return fail("Claim cites an unavailable source",409);
  const start=int(c.start,0,source.excerpt.length-1),end=int(c.end,start+24,source.excerpt.length);
  if(!completedEvidenceSpans(source.excerpt).some(x=>x.start===start&&x.end===end))fail("Claim requires an exact completed evidence excerpt");
  const narration=normalizeEvidenceText(text(c.text,250)),count=evidenceWords(narration).length;
  if(count<5||count>40||!/[.!?]$/u.test(narration)||/[<>]/u.test(narration))fail("Use a concise complete narration sentence");
  if(copiedLongPassage(narration,source.excerpt))fail("Paraphrase the source in your own words rather than copying a long passage");
  const key=narration.toLocaleLowerCase("en");if(seen.has(key))fail("Duplicate reviewed claim");seen.add(key);
  const part={sourceId:source.id,start,end,text:narration};
  claims.push({...part,id:sha256Hex(canonicalStringify(part)),wordStart:offset,wordEnd:offset+count});offset+=count;
 }
 if(offset<EVIDENCE_WORDS_MIN||offset>EVIDENCE_WORDS_MAX)fail("Reviewed claims together must contain 80–220 words");
 const body={version:1 as const,kind:"creator-reviewed-claims-not-fact-verified" as const,snapshot,claims,script:claims.map(c=>c.text).join(" ")};
 return {...body,signature:signature("review",body,scope,secret)};
}
export function reviewTopicEvidence(raw:unknown){const {ctx,secret}=authority();return compileTopicEvidence(raw,ctx,secret);}
export function verifyReviewedTopicEvidence(raw:unknown,topic:string,script:string){
 const {ctx,secret}=authority(),r=object(raw);exact(r,["version","kind","snapshot","claims","script","signature"]);
 const {signature:proof,...body}=r;checkSignature(signature("review",body,ctx,secret),proof);
 const p=r as unknown as ReviewedTopicEvidence;
 if(p.version!==1||p.kind!=="creator-reviewed-claims-not-fact-verified"||p.script!==normalizeEvidenceText(script))fail("Reviewed evidence no longer matches the source script",409);
 verifiedSnapshot(p.snapshot,topic,ctx,secret);
 return p;
}
