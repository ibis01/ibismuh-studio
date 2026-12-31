import assert from "node:assert/strict";
import fs from "node:fs";
import {createHash} from "node:crypto";
import sharp from "sharp";
import {commonsStillSearchUrl,commonsStillPageUrl,readCommonsStillCandidate,verifyCommonsStillBytes} from "../src/lib/ibismuh/commons-verified-still";
const bytes=await sharp({create:{width:160,height:120,channels:3,background:"#204769"}}).jpeg().toBuffer();
const filename="Fictional_heat_pipe.jpg",md5=createHash("md5").update(filename).digest("hex");
const info={timestamp:"2026-01-01T00:00:00Z",size:bytes.length,width:160,height:120,url:`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${filename}?utm_source=commons.wikimedia.org`,descriptionurl:`https://commons.wikimedia.org/wiki/File:${filename}`,sha1:createHash("sha1").update(bytes).digest("hex"),mime:"image/jpeg",extmetadata:Object.fromEntries(Object.entries({LicenseShortName:"CC0",LicenseUrl:"http://creativecommons.org/publicdomain/zero/1.0/deed.en",AttributionRequired:"false",Restrictions:"",Artist:'<a href="/wiki/User:Fixture">Fixture</a>',Credit:'<span lang="en">Own work</span>',ImageDescription:"A fictional heat pipe.",Copyrighted:"True"}).map(([k,value])=>[k,{source:"commons-desc-page",value}]))};
const page={pageid:42,ns:6,title:"File:Fictional heat pipe.jpg",imagerepository:"local",imageinfo:[info]};
const candidate=readCommonsStillCandidate(page);
assert.equal(candidate.reviewRequired,true);assert.equal(candidate.faceStatus,"unknown");assert.equal(candidate.licenseUrl,"https://creativecommons.org/publicdomain/zero/1.0/");assert.ok(!candidate.originalUrl.includes("?"));
const verified=await verifyCommonsStillBytes(candidate,bytes);assert.equal(verified.contentHash,createHash("sha256").update(bytes).digest("hex"));
assert.equal(commonsStillSearchUrl("laptop heat pipe").searchParams.get("gsrlimit"),"6");
assert.equal(commonsStillPageUrl(42).searchParams.get("pageids"),"42");
assert.throws(()=>commonsStillSearchUrl("https://evil.example/"));
for(const edit of [(x:typeof page)=>{x.imageinfo[0].extmetadata.LicenseShortName.value="CC BY-SA 4.0";},x=>{x.imageinfo[0].extmetadata.Restrictions.value="personality rights";},x=>{x.imageinfo[0].url="https://localhost/test.jpg";},x=>{x.imageinfo[0].descriptionurl="https://commons.wikimedia.org/wiki/File:Different.jpg";},x=>{x.imageinfo[0].url+="&action=evil";},x=>{x.imageinfo[0].extmetadata.LicenseUrl.value="https://creativecommons.org.evil.example/publicdomain/zero/1.0/";},x=>{x.imageinfo[0].extmetadata.Credit.value="Transferred from Wikipedia";}]){
 const invalid=structuredClone(page);edit(invalid);assert.throws(()=>readCommonsStillCandidate(invalid));
}
await assert.rejects(verifyCommonsStillBytes(candidate,Buffer.from(bytes).fill(0)));
await assert.rejects(verifyCommonsStillBytes({...candidate,width:161},bytes));
if(process.env.COMMONS_PUBLIC_METADATA&&process.env.COMMONS_PUBLIC_IMAGE){
 const response=JSON.parse(fs.readFileSync(process.env.COMMONS_PUBLIC_METADATA,"utf8"));const real=readCommonsStillCandidate(response.query.pages[0]);const receipt=await verifyCommonsStillBytes(real,fs.readFileSync(process.env.COMMONS_PUBLIC_IMAGE));
 console.log(JSON.stringify({realPublicSource:real,receipt},null,2));
}
console.log("Shared Wikimedia CC0 still candidate validation and decoded-byte proof passed.");

// Actual safeFetch boundary exercised with a hermetic response, never provider
// credentials/internet. Redirect, stale metadata and altered bytes fail closed.
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {searchCommonsVerifiedStills,fetchReviewedCommonsStill}=await import("../src/lib/ibismuh/commons-verified-still");
const requests:string[]=[];
let changed=false,redirect=false;
__installTestTransport(async url=>{
 const u=new URL(String(url));requests.push(u.href);
 if(redirect)return new Response(null,{status:302,headers:{location:"http://127.0.0.1/forbidden"}});
 if(u.hostname==="commons.wikimedia.org"){
  const current=structuredClone(page);
  if(changed)current.imageinfo[0].extmetadata.LicenseShortName.value="CC BY-SA 4.0";
  return Response.json({query:{pages:[current]}});
 }
 assert.equal(u.href,candidate.originalUrl);
 return new Response(new Uint8Array(bytes),{headers:{"content-type":"image/jpeg"}});
});
try{
 const found=await searchCommonsVerifiedStills("laptop heat pipe");
 assert.deepEqual(found.candidates,[candidate]);assert.equal(requests.length,1);
 const acquired=await fetchReviewedCommonsStill(candidate);assert.equal(acquired.receipt.contentHash,verified.contentHash);assert.equal(requests.length,3);
 changed=true;
 await assert.rejects(fetchReviewedCommonsStill(candidate));assert.equal(requests.length,4);
 changed=false;redirect=true;
 await assert.rejects(searchCommonsVerifiedStills("laptop heat pipe"));assert.equal(requests.length,5);
}finally{__installTestTransport(null);}
console.log("Bounded shared fetch, exact source recheck, stale rights and redirect refusal passed.");
