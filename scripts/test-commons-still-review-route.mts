import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {NextRequest} from "next/server";
const mark="commonsroute"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark)),secret=randomBytes(32).toString("hex");
process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"),db=createPrisma();
const {createSignedToken,SESSION_COOKIE}=await import("../src/lib/ibismuh/auth-token");
const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
const {POST:source}=await import("../src/app/api/videos/authored-slide-assets/commons/route");
const {GET:list}=await import("../src/app/api/videos/authored-slide-assets/route");
const {GET:image}=await import("../src/app/api/media-assets/[id]/route");
const {verifiedClassicStill}=await import("../src/lib/ibismuh/classic-local-assets");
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
const owner=await actor("owner","a"),foreign=await actor("owner","b"),viewer=await actor("viewer","c"),second=await session(owner.org,owner.user);
const bytes=await sharp({create:{width:160,height:120,channels:3,background:"#204769"}}).jpeg().toBuffer(),filename="Fictional_heat_pipe.jpg",md5=createHash("md5").update(filename).digest("hex");
const page={pageid:42,ns:6,title:"File:Fictional heat pipe.jpg",imagerepository:"local",imageinfo:[{timestamp:"2026-01-01T00:00:00Z",size:bytes.length,width:160,height:120,url:`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${filename}`,descriptionurl:`https://commons.wikimedia.org/wiki/File:${filename}`,sha1:createHash("sha1").update(bytes).digest("hex"),mime:"image/jpeg",extmetadata:Object.fromEntries(Object.entries({LicenseShortName:"CC0",LicenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",AttributionRequired:"false",Restrictions:"",Artist:"Fixture",Credit:"Own work",ImageDescription:"Fictional heat pipe",Copyrighted:"True"}).map(([k,value])=>[k,{source:"commons-desc-page",value}]))}]};
let network=0;
__installTestTransport(async url=>{network++;const u=new URL(String(url));if(u.hostname==="commons.wikimedia.org")return Response.json({query:{pages:[page]}});assert.equal(u.href,page.imageinfo[0].url);return new Response(new Uint8Array(bytes));});
const request=(token:string,body?:unknown,url="/api/videos/authored-slide-assets/commons")=>new NextRequest("http://localhost"+url,{method:body===undefined?"GET":"POST",headers:{cookie:SESSION_COOKIE+"="+token,"content-type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
const search={action:"search",publicQuery:"laptop heat pipe",confirmedPublicQuery:true};
try{
 assert.equal((await source(request("",search))).status,401);
 assert.equal((await source(request(viewer.token,search))).status,403);
 assert.equal((await source(request(owner.token,{...search,confirmedPublicQuery:false}))).status,400);assert.equal(network,0);
 const found=await source(request(owner.token,search));assert.equal(found.status,200,await found.clone().text());const {candidates}=await found.json();assert.equal(candidates.length,1);assert.equal(network,1);
 const preview=await source(request(owner.token,{action:"preview",candidate:candidates[0]}));assert.equal(preview.status,200,await preview.clone().text());const receipt=await preview.json();assert.equal(network,3);
 assert.equal(receipt.contentHash,createHash("sha256").update(bytes).digest("hex"));assert.ok(receipt.thumbnail.startsWith("data:image/jpeg;base64,"));
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.org}}),0);
 const review={action:"import",reviewToken:receipt.reviewToken,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["heat pipe"],observedAction:["cooling"],faceStatus:"unknown"};
 assert.equal((await source(request(foreign.token,review))).status,409);
 assert.equal((await source(request(second.token,review))).status,409);
 assert.equal((await source(request(owner.token,{...review,confirmedNoRestrictedContent:false}))).status,400);
 assert.equal(network,3);
 const imported=await source(request(owner.token,review));assert.equal(imported.status,201,await imported.clone().text());const {asset}=await imported.json();assert.equal(network,5);
 const row=await db.mediaAsset.findUniqueOrThrow({where:{id:asset.assetId}});
 assert.equal(row.organizationId,owner.org);assert.equal(row.rightsReviewedBy,owner.user);assert.equal(row.contentHash,receipt.contentHash);assert.equal(verifiedClassicStill(row,false),true);assert.equal(verifiedClassicStill(row,true),false);
 const listed=await list(request(owner.token,undefined,"/api/videos/authored-slide-assets"));assert.equal((await listed.json()).assets[0].assetId,asset.assetId);
 const thumb=await image(request(owner.token,undefined,`/api/media-assets/${asset.assetId}?authored=1`),{params:Promise.resolve({id:asset.assetId})});assert.equal(thumb.status,200);assert.deepEqual(Buffer.from(await thumb.arrayBuffer()),bytes);
 const forbidden=await image(request(foreign.token,undefined,`/api/media-assets/${asset.assetId}?authored=1`),{params:Promise.resolve({id:asset.assetId})});assert.equal(forbidden.status,404);
 await db.session.delete({where:{id:owner.id}});
 assert.equal((await source(request(owner.token,review))).status,401);assert.equal(network,5);
 console.log("PASS authenticated search, hash-bound actual thumbnail, explicit import, foreign/session/role refusal, shared native asset read, revoked session; hermetic Wikimedia transport");
}finally{
 __installTestTransport(null);
 for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}
 await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
