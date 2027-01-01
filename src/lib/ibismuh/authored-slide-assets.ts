// Explicit creator-owned/CC0 asserted uploads and already-approved CC0/PDM
// stock only. The shared tenant catalog and storage quota remain authoritative.
import { createHash,randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { MediaAsset } from "@prisma/client";
import sharp from "sharp";
import { db } from "./tenant-db";
import { assertCtx,orgId } from "./tenant";
import { canonicalStringify } from "./canonical";
import { sniffImageFormat } from "./image-upload";
import { CLASSIC_STILL_MAX_BYTES,verifiedClassicStill,readVerifiedClassicStill } from "./classic-local-assets";
import { put,get,stat,remove } from "./storage";
import { lockStudioAdmission,type StudioRenderTx } from "./studio-render-queue";
import { refuse,requestedAuthoredImages } from "./authored-slides-source";
import type { AuthoredSlidesDeck,AuthoredSlideImageBinding,AuthoredSlideImageRequest,AuthoredSlideAssetDTO } from "./authored-slides-contract";

export const AUTHORED_UPLOAD_MAX_BYTES=10*1024*1024;
const UPLOAD_PIXELS=24_000_000;
const CC0="https://creativecommons.org/publicdomain/zero/1.0/";
const PDM="https://creativecommons.org/publicdomain/mark/1.0/";
const OWNED_LABEL="Creator-owned (uploader attested)";
const CC0_LABEL="CC0-1.0 (uploader attested)";
const sha=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
const isHash=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
type CatalogReader=Pick<StudioRenderTx,"mediaAsset">;
function validSourceUrl(v:string|null):boolean{
 if(!v||v.length>2000)return false;
 try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}
}
function cleanCreator(value:unknown):string{
 if(typeof value!=="string"||!value.trim()||value.trim().length>160||/[\u0000-\u001f\u007f]/.test(value))return refuse("Enter the actual creator or rights holder");
 return value.trim().replace(/\s+/g," ");
}
function licenseMatches(row:MediaAsset):boolean{
 const url=row.licenseUrl;
 if(row.licenseLabel==="CC0-1.0")return url===CC0||url===CC0.slice(0,-1);
 if(row.licenseLabel==="PDM-1.0")return url===PDM||url===PDM.slice(0,-1);
 return false;
}
function uploadMarker(row:MediaAsset):boolean{
 if(row.sourceKind!=="uploaded"||row.provider!==null||!row.rightsReviewedBy||!row.rightsReviewedAt||row.attributionRequired)return false;
 try{
   const m=JSON.parse(row.requestJson??"null")?.authoredSlideUpload,v=JSON.parse(row.verificationJson??"null"),terms=JSON.parse(row.termsSnapshotJson??"null");
   if(m?.version!==1||m.attested!==true||m.attestedBy!==row.rightsReviewedBy||typeof m.creator!=="string"||m.creator!==row.attributionText||
     (m.rights!=="owned"&&m.rights!=="cc0")||m.sourcePageUrl!==row.sourcePageUrl||!isDeepStrictEqual(terms,{...m,attestedAt:row.rightsReviewedAt.toISOString()})||v?.decodedSingleImage!==true||v.format!=="webp"||v.sha256!==row.contentHash||v.width!==row.width||v.height!==row.height)return false;
   return m.rights==="owned"?row.licenseLabel===OWNED_LABEL&&row.licenseUrl===null&&(row.sourcePageUrl===null||validSourceUrl(row.sourcePageUrl)):
     row.licenseLabel===CC0_LABEL&&row.licenseUrl===CC0&&validSourceUrl(row.sourcePageUrl);
 }catch{return false;}
}
export function authoredSlideAssetEligible(row:MediaAsset):boolean{
 if(row.organizationId!==orgId()||row.videoId!==null||row.kind!=="image"||row.rightsStatus!=="approved"||row.verificationStatus!=="pass"||
  !row.storageKey||!isHash(row.contentHash)||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>CLASSIC_STILL_MAX_BYTES||
  !row.width||!row.height||!Number.isInteger(row.width)||!Number.isInteger(row.height)||row.width<1||row.height<1||row.width>8192||row.height>8192||
  !row.attributionText?.trim()||row.attributionText.length>2000||row.attributionRequired)return false;
 if(row.sourceKind==="stock")return licenseMatches(row)&&verifiedClassicStill(row,false)&&validSourceUrl(row.sourcePageUrl)&&validSourceUrl(row.licenseUrl);
 if(row.sourceKind==="uploaded")return row.width*row.height<=UPLOAD_PIXELS&&row.storageKey.startsWith("authored-slide-assets/"+row.organizationId+"/")&&row.storageKey.endsWith("-"+row.contentHash+".webp")&&uploadMarker(row);
 return false;
}
function rightsHash(row:MediaAsset):string{
 return sha(canonicalStringify({id:row.id,organizationId:row.organizationId,videoId:row.videoId,kind:row.kind,sourceKind:row.sourceKind,
  provider:row.provider,providerAssetId:row.providerAssetId,sourcePageUrl:row.sourcePageUrl,storageKey:row.storageKey,contentHash:row.contentHash,bytes:row.bytes,width:row.width,height:row.height,
  licenseLabel:row.licenseLabel,licenseUrl:row.licenseUrl,licenseVersion:row.licenseVersion,providerTermsVersion:row.providerTermsVersion,termsSnapshotJson:row.termsSnapshotJson,
  attributionRequired:row.attributionRequired,attributionText:row.attributionText,retrievedAt:row.retrievedAt.toISOString(),rightsStatus:row.rightsStatus,rightsReviewedBy:row.rightsReviewedBy,rightsReviewedAt:row.rightsReviewedAt?.toISOString()??null,
  verificationStatus:row.verificationStatus,verificationJson:row.verificationJson,requestJson:row.requestJson,responseJson:row.responseJson}));
}
function bind(row:MediaAsset,fit:AuthoredSlideImageRequest["fit"]):AuthoredSlideImageBinding{
 if(!authoredSlideAssetEligible(row)||!row.contentHash||!row.width||!row.height||!row.attributionText)return refuse("Image rights or verification unavailable",409);
 return {assetId:row.id,fit,contentHash:row.contentHash,width:row.width,height:row.height,bytes:row.bytes,licenseLabel:row.licenseLabel,licenseUrl:row.licenseUrl,sourcePageUrl:row.sourcePageUrl,attributionText:row.attributionText,rightsFingerprint:rightsHash(row)};
}
export function authoredSlideAssetDTO(row:MediaAsset):AuthoredSlideAssetDTO{
 const b=bind(row,"contain");
 return {assetId:b.assetId,contentHash:b.contentHash,width:b.width,height:b.height,bytes:b.bytes,licenseLabel:b.licenseLabel,licenseUrl:b.licenseUrl,sourcePageUrl:b.sourcePageUrl,attributionText:b.attributionText,previewUrl:"/api/media-assets/"+encodeURIComponent(b.assetId)+"?authored=1"};
}
export async function listAuthoredSlideAssets():Promise<AuthoredSlideAssetDTO[]>{
 // Metadata admission is cheap; the actual authenticated thumbnail and the
 // create/admission/worker paths verify stored image bytes. No remote fetch.
 const rows=await db.mediaAsset.findMany({where:{organizationId:orgId(),videoId:null,kind:"image",sourceKind:{in:["stock","uploaded"]},rightsStatus:"approved",verificationStatus:"pass"},orderBy:[{createdAt:"desc"},{id:"desc"}],take:100});
 return rows.filter(authoredSlideAssetEligible).slice(0,40).map(authoredSlideAssetDTO);
}
export async function readAuthoredSlideAsset(row:MediaAsset):Promise<Buffer>{
 if(!authoredSlideAssetEligible(row)||!row.storageKey)return refuse("Image rights or verification unavailable",409);
 if(row.sourceKind==="stock"){
   try{return await readVerifiedClassicStill(row,false);}catch{return refuse("Verified stock image bytes or geometry changed",409);}
 }
 const info=await stat(row.storageKey);
 if(!info||info.size!==row.bytes)return refuse("Uploaded image bytes missing or changed",409);
 const bytes=await get(row.storageKey);
 if(bytes.length!==row.bytes||sha(bytes)!==row.contentHash)return refuse("Uploaded image bytes missing or changed",409);
 try{
   const options={limitInputPixels:UPLOAD_PIXELS,failOn:"error" as const};
   const meta=await sharp(bytes,options).metadata();
   if(meta.format!=="webp"||meta.width!==row.width||meta.height!==row.height||(meta.pages??1)!==1||(meta.orientation??1)!==1)return refuse("Uploaded image actual geometry changed",409);
   await sharp(bytes,options).resize({width:64,height:64,fit:"inside"}).raw().toBuffer();
 }catch{return refuse("Uploaded image cannot be decoded",409);}
 return bytes;
}
export async function uploadAuthoredSlideAsset(bytes:Buffer,input:{rights:unknown;attested:unknown;creator:unknown;sourcePageUrl:unknown}):Promise<AuthoredSlideAssetDTO>{
 const ctx=assertCtx("authored slide upload");
 if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 if(input.rights!=="owned"&&input.rights!=="cc0"||input.attested!=="true")return refuse("Explicit ownership or CC0 rights attestation required");
 const creator=cleanCreator(input.creator);
 if(input.sourcePageUrl!==null&&input.sourcePageUrl!==undefined&&typeof input.sourcePageUrl!=="string")return refuse("Invalid source page URL");
 const sourcePageUrl=typeof input.sourcePageUrl==="string"&&input.sourcePageUrl.trim()?input.sourcePageUrl.trim():null;
 if((input.rights==="cc0"||sourcePageUrl!==null)&&!validSourceUrl(sourcePageUrl))return refuse("A valid HTTPS source page is required for CC0");
 if(bytes.length<1||bytes.length>AUTHORED_UPLOAD_MAX_BYTES)return refuse("Image exceeds upload byte limit",413);
 const format=sniffImageFormat(bytes);
 if(format!=="png"&&format!=="jpeg"&&format!=="webp")return refuse("Only single PNG, JPEG or WebP images are supported",415);
 let normalized:Buffer,width:number,height:number;
 try{
   const options={limitInputPixels:UPLOAD_PIXELS,failOn:"error" as const};
   const meta=await sharp(bytes,options).metadata();
   if(meta.format!==format||!meta.width||!meta.height||meta.width>8192||meta.height>8192||meta.width*meta.height>UPLOAD_PIXELS||(meta.pages??1)!==1)return refuse("Image is not a single bounded raster",415);
   // Full decode, orient and re-encode losslessly; no metadata retention.
   const out=await sharp(bytes,options).rotate().webp({lossless:true}).toBuffer({resolveWithObject:true});
   normalized=out.data;width=out.info.width;height=out.info.height;
   if(normalized.length<1||normalized.length>CLASSIC_STILL_MAX_BYTES)return refuse("Normalized image exceeds storage byte limit",413);
 }catch(err){if(err instanceof Error&&"status" in err)throw err;return refuse("Invalid or undecodable image",415);}
 const contentHash=sha(normalized),storageKey="authored-slide-assets/"+ctx.organizationId+"/"+randomUUID()+"-"+contentHash+".webp";
 const reviewedAt=new Date(),licenseUrl=input.rights==="cc0"?CC0:null,licenseLabel=input.rights==="cc0"?CC0_LABEL:OWNED_LABEL;
 const marker={version:1,rights:input.rights,attested:true,creator,attestedBy:ctx.userId,sourcePageUrl};
 const requestJson=JSON.stringify({authoredSlideUpload:marker});
 // Reserve one real inert catalog row first, under the same per-org
 // serialized lock as admission. No storage call is made while the DB lock
 // is held (the shared quota itself uses a transaction). Exact identical
 // reuploads reuse a valid row instead of creating duplicate objects.
 const allocated=await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const existing=await tx.mediaAsset.findFirst({where:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"uploaded",contentHash,requestJson},orderBy:{createdAt:"asc"}});
   if(existing)return {row:existing,created:false};
   const count=await tx.mediaAsset.count({where:{organizationId:ctx.organizationId,videoId:null,sourceKind:"uploaded",storageKey:{startsWith:"authored-slide-assets/"+ctx.organizationId+"/"}}});
   if(count>=40)return refuse("Authored photo library limit reached (40 uploads)",429);
   const row=await tx.mediaAsset.create({data:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"uploaded",sourcePageUrl,storageKey,contentHash,bytes:normalized.length,width,height,
     licenseLabel,licenseUrl,licenseVersion:input.rights==="cc0"?"1.0":null,termsSnapshotJson:JSON.stringify({...marker,attestedAt:reviewedAt.toISOString()}),attributionRequired:false,attributionText:creator,rightsStatus:"unreviewed",
     rightsReviewedBy:ctx.userId,rightsReviewedAt:reviewedAt,verificationStatus:"unverified",verificationJson:JSON.stringify({decodedSingleImage:true,format:"webp",sha256:contentHash,width,height}),requestJson}});
   return {row,created:true};
 });
 if(!allocated.created){
   if(!authoredSlideAssetEligible(allocated.row))return refuse("Identical image upload is pending or its rights are no longer approved",409);
   await readAuthoredSlideAsset(allocated.row);
   return authoredSlideAssetDTO(allocated.row);
 }
 let committed=false;
 try{
   await put(storageKey,normalized);
   const actual=await get(storageKey);
   if(actual.length!==normalized.length||sha(actual)!==contentHash)return refuse("Stored image verification failed",409);
   const updated=await db.mediaAsset.updateMany({where:{id:allocated.row.id,organizationId:ctx.organizationId,rightsStatus:"unreviewed",verificationStatus:"unverified",requestJson,contentHash,storageKey},data:{rightsStatus:"approved",verificationStatus:"pass"}});
   if(updated.count!==1)return refuse("Image approval changed during upload",409);
   committed=true;
   const row=await db.mediaAsset.findFirst({where:{id:allocated.row.id,organizationId:ctx.organizationId}});
   if(!row)return refuse("Uploaded image no longer exists",409);
   return authoredSlideAssetDTO(row);
 }catch(err){
   if(!committed){
     // UUID-derived key belongs only to this reserved row; never delete
     // an existing approved duplicate. An interrupted process still has
     // a bounded inert catalog row rather than an unreferenced object.
     await remove(storageKey).catch(()=>undefined);
     await db.mediaAsset.deleteMany({where:{id:allocated.row.id,organizationId:ctx.organizationId,rightsStatus:"unreviewed",verificationStatus:"unverified",storageKey}}).catch(()=>undefined);
   }
   throw err;
 }
}
async function lookup(request:AuthoredSlideImageRequest,client:CatalogReader=db):Promise<{row:MediaAsset;binding:AuthoredSlideImageBinding}>{
 const row=await client.mediaAsset.findFirst({where:{id:request.assetId,organizationId:orgId(),videoId:null,kind:"image"}});
 if(!row)return refuse("Image not found in this workspace",404);
 return {row,binding:bind(row,request.fit)};
}
export async function resolveAuthoredSlideBindings(raw:unknown):Promise<Map<string,AuthoredSlideImageBinding>>{
 const result=new Map<string,AuthoredSlideImageBinding>();
 for(const {sceneRef,request} of requestedAuthoredImages(raw)){
   const {row,binding}=await lookup(request);await readAuthoredSlideAsset(row);result.set(sceneRef,binding);
 }
 return result;
}
export interface AuthoredRenderImage {path:string;sha256:string;width:number;height:number;fit:AuthoredSlideImageRequest["fit"];}
/** Revalidate live tenant rights and exact immutable source at the admission,
 * worker, publishing and playback seams. Optional attempt-private copies
 * use generated scene filenames only; raw storage keys never reach Chromium.
 */
export async function verifyAuthoredDeckImages(deck:AuthoredSlidesDeck,verifyBytes:boolean,client:CatalogReader=db,scratch?:string):Promise<Map<string,AuthoredRenderImage>>{
 const result=new Map<string,AuthoredRenderImage>();
 if(deck.version!==3&&deck.version!==4&&deck.version!==5&&deck.version!==6&&deck.version!==8&&deck.version!==9&&deck.version!==10&&deck.version!==11)return result;
 const rows=new Map<string,MediaAsset>(),verified=new Set<string>(),copies=new Map<string,Buffer>(),remaining=new Map<string,number>();
 if(scratch)for(const scene of deck.rows){if(scene.image)remaining.set(scene.image.assetId,(remaining.get(scene.image.assetId)??0)+1);}
 for(const scene of deck.rows){
   if(!scene.image)continue;
   const assetId=scene.image.assetId;
   let row=rows.get(assetId);
   if(!row){row=(await lookup(scene.image,client)).row;rows.set(assetId,row);}
   const binding=bind(row,scene.image.fit);
   if(!isDeepStrictEqual(binding,scene.image))return refuse("Authored image rights, geometry or source changed; create a new deck",409);
   if(scratch){
     let bytes=copies.get(assetId);
     if(!bytes)bytes=await readAuthoredSlideAsset(row);
     const count=(remaining.get(assetId)??1)-1;
     remaining.set(assetId,count);
     if(count>0)copies.set(assetId,bytes);else copies.delete(assetId);
     const format=sniffImageFormat(bytes);
     if(format!=="png"&&format!=="jpeg"&&format!=="webp")return refuse("Unexpected verified image format",409);
     const file=path.join(scratch,scene.sceneRef+"-source."+format);
     await writeFile(file,bytes,{flag:"wx"});
     result.set(scene.sceneRef,{path:file,sha256:binding.contentHash,width:binding.width,height:binding.height,fit:binding.fit});
   }else if(verifyBytes&&!verified.has(assetId)){
     await readAuthoredSlideAsset(row);verified.add(assetId);
   }
 }
 return result;
}
