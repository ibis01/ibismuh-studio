import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import {readCommonsStillCandidate,verifyCommonsStillBytes} from "../src/lib/ibismuh/commons-verified-still";
import {__installTestTransport} from "../src/lib/ibismuh/net-guard";
const mark="commons"+randomBytes(5).toString("hex"),root=await fs.mkdtemp(path.join(os.tmpdir(),mark));
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=root;process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs");
const db=createPrisma();
const {withCtx}=await import("../src/lib/ibismuh/tenant");
const {importReviewedCommonsStill}=await import("../src/lib/ibismuh/commons-still-catalog");
const {listAuthoredSlideAssets,readAuthoredSlideAsset}=await import("../src/lib/ibismuh/authored-slide-assets");
const {verifiedClassicStill}=await import("../src/lib/ibismuh/classic-local-assets");
const ids:{org:string;user:string}[]=[];
async function actor(role:string,suffix:string){
 const org=await db.organization.create({data:{name:mark+suffix,slug:mark+suffix}}),user=await db.user.create({data:{email:mark+suffix+"@fixture.test",name:"Fixture",passwordHash:"fixture"}});
 ids.push({org:org.id,user:user.id});await db.membership.create({data:{userId:user.id,organizationId:org.id,role}});
 return {userId:user.id,organizationId:org.id,role};
}
const owner=await actor("owner","a"),foreign=await actor("owner","b"),viewer=await actor("viewer","c");
const bytes=process.env.COMMONS_PUBLIC_IMAGE?await fs.readFile(process.env.COMMONS_PUBLIC_IMAGE):await sharp({create:{width:160,height:120,channels:3,background:"#204769"}}).jpeg().toBuffer();
const filename="Fictional_heat_pipe.jpg",md5=createHash("md5").update(filename).digest("hex");
const page=process.env.COMMONS_PUBLIC_METADATA?JSON.parse(await fs.readFile(process.env.COMMONS_PUBLIC_METADATA,"utf8")).query.pages[0]:{pageid:42,ns:6,title:"File:Fictional heat pipe.jpg",imagerepository:"local",imageinfo:[{timestamp:"2026-01-01T00:00:00Z",size:bytes.length,width:160,height:120,url:`https://upload.wikimedia.org/wikipedia/commons/${md5[0]}/${md5.slice(0,2)}/${filename}`,descriptionurl:`https://commons.wikimedia.org/wiki/File:${filename}`,sha1:createHash("sha1").update(bytes).digest("hex"),mime:"image/jpeg",extmetadata:Object.fromEntries(Object.entries({LicenseShortName:"CC0",LicenseUrl:"https://creativecommons.org/publicdomain/zero/1.0/",AttributionRequired:"false",Restrictions:"",Artist:"Fixture",Credit:"Own work",ImageDescription:"Fictional heat pipe",Copyrighted:"True"}).map(([k,value])=>[k,{source:"commons-desc-page",value}]))}]};
const candidate=readCommonsStillCandidate(page),receipt=await verifyCommonsStillBytes(candidate,bytes);
let network=0;
__installTestTransport(async url=>{network++;const u=new URL(String(url));if(u.hostname==="commons.wikimedia.org")return Response.json({query:{pages:[page]}});assert.equal(u.href,candidate.originalUrl);return new Response(new Uint8Array(bytes));});
const review={candidate,reviewedContentHash:receipt.contentHash,confirmedRightsAndVisual:true,confirmedNoRestrictedContent:true,subject:["laptop heat pipe"],action:["cooling"],faceStatus:"unknown" as const};
try{
 await assert.rejects(withCtx(viewer,()=>importReviewedCommonsStill(review)));assert.equal(network,0);
 await assert.rejects(withCtx(owner,()=>importReviewedCommonsStill({...review,confirmedRightsAndVisual:false})));assert.equal(network,0);
 const first=await withCtx(owner,()=>importReviewedCommonsStill(review));assert.equal(network,2);
 const row=await db.mediaAsset.findUniqueOrThrow({where:{id:first.assetId}});
 assert.equal(row.organizationId,owner.organizationId);assert.equal(row.sourceKind,"stock");assert.equal(row.rightsStatus,"approved");assert.equal(row.verificationStatus,"pass");assert.equal(row.contentHash,receipt.contentHash);assert.equal(row.rightsReviewedBy,owner.userId);assert.equal(JSON.parse(row.requestJson??"null").faceStatus,"unknown");
 assert.equal(verifiedClassicStill(row,false),true);assert.equal(verifiedClassicStill(row,true),false);
 assert.deepEqual(await withCtx(owner,()=>readAuthoredSlideAsset(row)),bytes);
 assert.equal((await withCtx(owner,()=>listAuthoredSlideAssets()))[0].assetId,first.assetId);
 assert.deepEqual(await withCtx(foreign,()=>listAuthoredSlideAssets()),[]);
 assert.equal((await withCtx(owner,()=>importReviewedCommonsStill(review))).assetId,first.assetId);assert.equal(await db.mediaAsset.count({where:{organizationId:owner.organizationId}}),1);
 await assert.rejects(withCtx(owner,()=>importReviewedCommonsStill({...review,reviewedContentHash:"c".repeat(64)})));
 await db.mediaAsset.update({where:{id:first.assetId},data:{rightsStatus:"rejected"}});
 await assert.rejects(withCtx(owner,()=>importReviewedCommonsStill(review)));
 assert.equal(await db.mediaAsset.count({where:{organizationId:owner.organizationId}}),1);
 console.log(JSON.stringify({actualCatalog:true,realPublicBytes:!!process.env.COMMONS_PUBLIC_IMAGE,hermeticTransport:true,sameTenant:true,existingStockRead:true,duplicateRefusedMutation:true,revokedNotRevived:true,unknownFacePreserved:true,contentHash:row.contentHash}));
}finally{
 __installTestTransport(null);
 for(const {org,user} of ids){await db.organization.delete({where:{id:org}});await db.user.delete({where:{id:user}});}
 await db.$disconnect();await fs.rm(root,{recursive:true,force:true});
}
