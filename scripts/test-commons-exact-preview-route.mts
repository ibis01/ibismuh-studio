// Real authenticated route and bounded hermetic Wikimedia transport.
// The optional exact public fixture is not committed; default CI is synthetic.
import assert from "node:assert/strict";
import {createHash,createHmac,randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {NextRequest} from "next/server";
const mark="commonsexact"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark)),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {POST:source}=await import("../src/app/api/videos/authored-slide-assets/commons/route");
const {readCommonsStillCandidate}=await import("../src/lib/ibismuh/commons-verified-still");
const ids:{org:string;user:string}[]=[];
async function session(org:string,user:string){
 const row=await db.session.create({data:{userId:user,organizationId:org,expiresAt:new Date(Date.now()+3600000)}});
 return {id:row.id,token:await createSignedToken("session",3600,secret,{uid:user,jti:row.id})};
}
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}}),user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fixture",passwordHash:"fixture"}});
 ids.push({org:org.id,user:user.id});await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 return {org:org.id,user:user.id,...await session(org.id,user.id)};
}
const publicDir=process.env.COMMONS_EXACT_FIXTURE_DIR;
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
const bytes=publicDir?await fs.readFile(path.join(publicDir,"image.jpg")):await sharp({create:{width:160,height:120,channels:3,background:"#204769"}}).jpeg().toBuffer();
const filename="Fictional_turbine.jpg",md5=createHash("md5").update(filename).digest("hex"),pageId=14624935;
const page=publicDir?JSON.parse(await fs.readFile(path.join(publicDir,"metadata.json"),"utf8")).query.pages[0]:
 {pageid:pageId,ns:6,title:"File:Fictional turbine.jpg",imagerepository:"local",imageinfo:[{timestamp:"2026-01-01T00:00:00Z",size:bytes.length,width:160,height:120,url:`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${filename}`,descriptionurl:`https://commons.wikimedia.org/wiki/File:${filename}`,sha1:createHash("sha1").update(bytes).digest("hex"),mime:"image/jpeg",extmetadata:Object.fromEntries(Object.entries({LicenseShortName:"CC0",LicenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",AttributionRequired:"false",Restrictions:"",Artist:"Fixture",Credit:"Own work",ImageDescription:"Fictional turbine\r\nNear a field\twith a path.",Copyrighted:"True"}).map(([k,value])=>[k,{source:"commons-desc-page",value}]))}]};
const candidate=readCommonsStillCandidate(page);
assert.equal(candidate.pageId,pageId);
if(publicDir){assert.equal(candidate.sourceSha1,"0c19ca0cbefddaca80a1326874a6eaef62cdd26c");assert.equal(hash(bytes),"c15277d820e018b173cd8779ca793d21bbbc341624f7176d1d329f5d9b1becd8");}
// Standard multiline descriptive prose only. The route fixture itself
// exercises preview/import canonical equality with CR/LF/TAB metadata.
if(!publicDir)assert.equal(candidate.description,"Fictional turbine Near a field with a path.");
const metadataWith=(key:string,value:string)=>{const clone=structuredClone(page);clone.imageinfo[0].extmetadata[key].value=value;return clone;};
assert.equal(readCommonsStillCandidate(metadataWith("ImageDescription","<span class=\"description\">Wind turbine\r\nnear a field\twith a path.</span>")).description,"Wind turbine near a field with a path.");
for(const description of ["Text\u0000bad","\u000bText","Text\u000c","Text\u001b bad","Text\u007f bad","Text\u0085 bad","<em>unknown markup</em>","<span class=\"x\"><b>nested</b></span>"])assert.throws(()=>readCommonsStillCandidate(metadataWith("ImageDescription",description)));
for(const [key,value] of [["Artist","Fixture\nother"],["Credit","Own\twork"],["LicenseShortName","CC BY-SA 4.0"],["LicenseUrl","https://creativecommons.org/licenses/by-sa/4.0/"],["LicenseUrl","https://example.test/publicdomain/zero/1.0/"],["Restrictions","restricted"]])assert.throws(()=>readCommonsStillCandidate(metadataWith(key,value)));
const wrongUrl=structuredClone(page);wrongUrl.imageinfo[0].url="https://example.test/photo.jpg";assert.throws(()=>readCommonsStillCandidate(wrongUrl));
// Optional authentic public metadata-only diagnostic: no image bytes or
// network needed; raw response fingerprint and reviewed source identity exact.
const multilineFile=process.env.COMMONS_MULTILINE_METADATA_FILE;
if(multilineFile){
 const raw=await fs.readFile(multilineFile);assert.equal(hash(raw),"09a191224ee90cc6f6f38d71b6dcd65bd3f89c87012415b8f7e3ec4765646699");
 const data=JSON.parse(raw.toString("utf8"));assert.equal(data.query.pages.length,1);
 const value=data.query.pages[0].imageinfo[0].extmetadata.ImageDescription.value;assert.ok(value.includes("\n"));
 const parsed=readCommonsStillCandidate(data.query.pages[0]);assert.equal(parsed.pageId,46577226);assert.equal(parsed.creator,"Kiwiev");assert.equal(parsed.credit,"Own work");assert.equal(parsed.licenseLabel,"CC0-1.0");assert.equal(parsed.licenseUrl,"https://creativecommons.org/publicdomain/zero/1.0/");assert.equal(parsed.description,value.replace(/[\t\r\n]+/gu," ").trim());
 assert.equal(parsed.sourceSha1,"ec4df2855eecdde98d61dd6a8fc56dc66ca8f094");assert.equal(parsed.sourceBytes,3681280);assert.equal(parsed.sourceTimestamp,"2016-01-24T15:37:24Z");assert.equal(parsed.originalUrl,"https://upload.wikimedia.org/wikipedia/commons/1/1b/Wind_turbine_in_lush_field%2C_Austria_-_CC0_1.0_Universal_Public_Domain_Dedication.jpg");
 assert.equal(hash(raw),"09a191224ee90cc6f6f38d71b6dcd65bd3f89c87012415b8f7e3ec4765646699");
 console.log("PASS exact captured multiline CC0 metadata: raw SHA unchanged, producer/source/rights identity retained, only description whitespace normalized; original photo bytes not acquired.");
}
const calls:{kind:string;path:string}[]=[],timeouts:number[]=[];
let mode:"ok"|"busy"|"rights"|"metadata"|"hash-change"|"bytes"|"wrong-page"|"oversize"|"http"|"redirect"|"timeout"|"nonimage"="busy";
const newPage=()=>structuredClone(page);
const oldTimeout=AbortSignal.timeout;
AbortSignal.timeout=function(ms:number){timeouts.push(ms);return oldTimeout.call(AbortSignal,mode==="timeout"?5:ms);};
const oldFetch=globalThis.fetch;
globalThis.fetch=async()=>{throw Error("Network forbidden in fixture");};
__installTestTransport(async (url,init)=>{
 const u=new URL(String(url));assert.equal(u.protocol,"https:");assert.equal(init?.redirect,"manual");
 const kind=u.hostname==="commons.wikimedia.org"?(u.searchParams.has("generator")?"search":"page"):"bytes";
 calls.push({kind,path:u.pathname});
 if(kind==="search"){assert.equal(u.searchParams.get("generator"),"search");assert.equal(u.searchParams.get("gsrlimit"),"6");}
 if(kind==="page"){assert.equal(u.searchParams.get("pageids"),String(pageId));assert.ok(!u.searchParams.has("generator"));}
 if(mode==="timeout"){const signal=init?.signal;assert.ok(signal);await new Promise<void>((_,reject)=>{const timer=setTimeout(()=>reject(Error("fixture did not receive deadline")),200);signal.addEventListener("abort",()=>{clearTimeout(timer);reject(signal.reason);},{once:true});});throw Error("unreachable");}
 if(mode==="redirect")return new Response(null,{status:302,headers:{location:"http://127.0.0.1/forbidden"}});
 if(mode==="http")return new Response("SECRET_BODY_NOT_FOR_USER",{status:503});
 if(mode==="oversize")return new Response("X".repeat(250001));
 if(kind==="search"&&mode==="busy")return Response.json({error:{code:"cirrussearch-too-busy-error",info:"SECRET_BODY_NOT_FOR_USER"}});
 if(kind==="search"||kind==="page"){
  assert.equal(u.hostname,"commons.wikimedia.org");assert.equal(u.pathname,"/w/api.php");
  const p=newPage();
  if(mode==="rights")p.imageinfo[0].extmetadata.LicenseShortName.value="CC BY-SA 4.0";
  if(mode==="metadata")p.imageinfo[0].timestamp="2026-01-02T00:00:00Z";
  if(mode==="hash-change")p.imageinfo[0].sha1="1".repeat(40);
  if(mode==="wrong-page")p.pageid=pageId+1;
  if(mode==="nonimage")p.imageinfo[0].sha1=createHash("sha1").update(Buffer.alloc(bytes.length)).digest("hex");
  return Response.json({query:{pages:[p]}});
 }
 assert.equal(u.href,candidate.originalUrl);
 const b=Buffer.from(bytes);if(mode==="bytes")b[b.length-12]^=1;if(mode==="nonimage")b.fill(0);
 return new Response(new Uint8Array(b));
});
const request=(token:string,body:unknown,authorization=false)=>new NextRequest("http://localhost/api/videos/authored-slide-assets/commons",{method:"POST",headers:{cookie:SESSION_COOKIE+"="+token,"content-type":"application/json",...(authorization?{authorization:"Bearer invalid"}:{})},body:JSON.stringify(body)});
const preview={action:"preview-source",pageId,confirmedPublicSource:true},search={action:"search",publicQuery:"Wind turbines1",confirmedPublicQuery:true};
const get=async(token:string,body:unknown,status:number,category?:string)=>{const res=await source(request(token,body));assert.equal(res.status,status,await res.clone().text());const data=await res.json();assert.ok(!JSON.stringify(data).includes("SECRET_BODY_NOT_FOR_USER"));if(category)assert.equal(data.sourceCategory,category);return data;};
const review=(reviewToken:string)=>({action:"import",reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["wind turbine"],observedAction:[],faceStatus:"none"});
try{
 const owner=await actor("owner","a"),foreign=await actor("owner","b"),viewer=await actor("viewer","c"),validate=await actor("editor","d"),guard=await actor("editor","e"),compare=await actor("editor","f"),fault=await actor("editor","g"),deadline=await actor("editor","h");
 assert.equal((await source(request("",preview))).status,401);
 assert.equal((await source(request(viewer.token,preview))).status,403);
 assert.equal((await source(request(owner.token,preview,true))).status,403);
 for(const invalid of [{...preview,pageId:"14624935"},{...preview,pageId:0},{...preview,pageId:1.5},{...preview,pageId:Number.MAX_SAFE_INTEGER+1},{...preview,confirmedPublicSource:false},{...preview,url:"https://commons.wikimedia.org"}])await get(validate.token,invalid,400);
 assert.equal(calls.length,0);
 await get(owner.token,search,502,"busy");assert.deepEqual(calls.map(c=>c.kind),["search"]);assert.deepEqual(timeouts.slice(-1),[12000]);
 mode="ok";const direct=await get(owner.token,preview,200);assert.deepEqual(calls.slice(-2).map(c=>c.kind),["page","bytes"]);assert.deepEqual(timeouts.slice(-2),[20000,20000]);
 assert.deepEqual(direct.candidate,candidate);assert.equal(direct.contentHash,hash(bytes));assert.ok(direct.thumbnail.startsWith("data:image/jpeg;base64,"));assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),0);
 const before=calls.length;await get(foreign.token,review(direct.reviewToken),409);assert.equal(calls.length,before);
 mode="rights";await get(owner.token,review(direct.reviewToken),502,"invalid");assert.equal(calls.at(-1)?.kind,"page");assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),0);
 mode="bytes";await get(owner.token,review(direct.reviewToken),502,"invalid");assert.equal(calls.at(-1)?.kind,"bytes");assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),0);
 mode="ok";const first=await get(owner.token,review(direct.reviewToken),201);assert.deepEqual(timeouts.slice(-2),[20000,20000]);assert.equal(first.asset.contentHash,hash(bytes));const stored=await db.mediaAsset.findUniqueOrThrow({where:{id:first.asset.assetId}});assert.equal(stored.organizationId,owner.org);assert.equal(stored.rightsStatus,"approved");assert.equal(stored.verificationStatus,"pass");
 const duplicate=await get(owner.token,review(direct.reviewToken),201);assert.equal(duplicate.asset.assetId,first.asset.assetId);assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),1);
 const after=calls.length;await get(owner.token,preview,429);assert.equal(calls.length,after);
 // The existing candidate-based preview and exact-page preview have identical
 // source identity / thumbnail / byte hash; each grants only session review.
 const found=await get(compare.token,search,200),existing=await get(compare.token,{action:"preview",candidate:found.candidates[0]},200);
 assert.deepEqual(existing.candidate,direct.candidate);assert.equal(existing.thumbnail,direct.thumbnail);assert.equal(existing.contentHash,direct.contentHash);
 const g=await get(guard.token,preview,200),g2=await session(guard.org,guard.user),n=calls.length;
 await get(g2.token,review(g.reviewToken),409);
 const forged=g.reviewToken.slice(0,-1)+(g.reviewToken.endsWith("0")?"1":"0");await get(guard.token,review(forged),409);
 const raw=JSON.parse(Buffer.from(g.reviewToken.split(".")[0],"base64url").toString("utf8"));raw.expiresAt=Date.now()-1000;
 const body=Buffer.from(JSON.stringify(raw)).toString("base64url"),scope=JSON.stringify([guard.org,guard.user,guard.id]);
 const expired=body+"."+createHmac("sha256",secret).update("commons-still-review-v1\0").update(scope).update("\0").update(body).digest("hex");
 await get(guard.token,review(expired),409);assert.equal(calls.length,n);
 mode="metadata";await get(guard.token,review(g.reviewToken),502,"invalid");assert.equal(calls.at(-1)?.kind,"page");
 mode="hash-change";await get(guard.token,review(g.reviewToken),502,"invalid");assert.equal(calls.at(-1)?.kind,"page");
 assert.equal(await db.mediaAsset.count({where:{organizationId:guard.org}}),0);
 for(const refusal of ["rights","wrong-page","oversize","redirect","http","nonimage"] as const){mode=refusal;const i=calls.length;await get(fault.token,preview,502,refusal==="http"?"http":"invalid");assert.equal(calls.length,i+(refusal==="nonimage"?2:1));}
 mode="timeout";const t=calls.length;await get(deadline.token,preview,502,"timeout");assert.equal(calls.length,t+1);assert.equal(timeouts.at(-1),20000);
 assert.equal(await db.mediaAsset.count({where:{organizationId:fault.org}}),0);
 console.log(`PASS exact public Commons page preview (${publicDir?"actual source-pinned photo bytes":"synthetic fixture"}): simulated search busy, no search fallback, one metadata+one image fetch, 12s search/20s direct metadata and import deadline, unchanged candidate/thumbnail/hash and signed review, explicit import, duplicate idempotence, rate-limit, viewer/token/session/foreign/forged/expired/rights/metadata/hash/bytes/nonimage/redirect/oversize/HTTP/timeout refusals, no real network or provider.`);
}finally{
 AbortSignal.timeout=oldTimeout;globalThis.fetch=oldFetch;__installTestTransport(null);
 for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}
 await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
