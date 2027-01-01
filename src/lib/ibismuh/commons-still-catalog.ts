// Shared tenant catalog admission for a specifically reviewed Commons still.
// Call only from an authenticated creator review. Never a Director side effect.
import {createHash,randomUUID} from "node:crypto";
import {canonicalStringify} from "./canonical";
import {db} from "./tenant-db";
import {assertCtx} from "./tenant";
import {lockStudioAdmission} from "./studio-render-queue";
import {get,put,remove} from "./storage";
import {authoredSlideAssetDTO,authoredSlideAssetEligible,readAuthoredSlideAsset} from "./authored-slide-assets";
import {fetchReviewedCommonsStill,type CommonsStillCandidate} from "./commons-verified-still";
import {refuse} from "./authored-slides-source";
const hash=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");
export interface CommonsStillReview {
 candidate:CommonsStillCandidate;
 reviewedContentHash:string;
 confirmedRightsAndVisual:boolean;
 confirmedNoRestrictedContent:boolean;
 subject:readonly string[];
 action:readonly string[];
 faceStatus:"none"|"non-prominent"|"prominent"|"unknown";
}
function reviewedTerms(raw:readonly string[],required:boolean){
 if(!Array.isArray(raw)||raw.length>8||required&&!raw.length||raw.some(t=>typeof t!=="string"||t.trim().length<2||t.trim().length>64||/[\u0000-\u001f\u007f]/.test(t)))return refuse("Enter concise observed subject/action terms",400);
 return [...new Set(raw.map(t=>t.trim()))];
}
export async function importReviewedCommonsStill(review:CommonsStillReview){
 const ctx=assertCtx("reviewed Wikimedia still import");
 if(!["owner","admin","editor"].includes(ctx.role))return refuse("Editor permission required",403);
 if(review.confirmedRightsAndVisual!==true||review.confirmedNoRestrictedContent!==true||!(/^[a-f0-9]{64}$/.test(review.reviewedContentHash))||!["none","non-prominent","prominent","unknown"].includes(review.faceStatus))return refuse("Review the actual source photo, rights and safety before importing",400);
 const subject=reviewedTerms(review.subject,true),action=reviewedTerms(review.action,false);
 // A real freshly verified candidate, not a client-supplied URL or asserted hash.
 const acquired=await fetchReviewedCommonsStill(review.candidate),{candidate,bytes,receipt}=acquired;
 if(receipt.contentHash!==review.reviewedContentHash)return refuse("The reviewed photo bytes changed",409);
 const providerAssetId=String(candidate.pageId)+":"+candidate.sourceSha1,reviewedAt=new Date();
 const requestJson=canonicalStringify({source:"Wikimedia Commons",sourcePageId:candidate.pageId,subject,action,tags:[],faceStatus:review.faceStatus,safetyFlags:[],creatorVisualAttested:true});
 const termsSnapshotJson=canonicalStringify(candidate);
 const storageKey=`commons-stills/${ctx.organizationId}/${randomUUID()}-${receipt.contentHash}.${receipt.format==="jpeg"?"jpg":"png"}`;
 const reserved=await db.$transaction(async tx=>{
   await lockStudioAdmission(tx,ctx.organizationId);
   const prior=await tx.mediaAsset.findFirst({where:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",provider:"wikimedia",OR:[{providerAssetId},{contentHash:receipt.contentHash}]},orderBy:{createdAt:"asc"}});
   if(prior){
     // Never revive a revoked row or silently alter another person's review.
     if(!authoredSlideAssetEligible(prior)||prior.contentHash!==receipt.contentHash||prior.providerAssetId!==providerAssetId||prior.requestJson!==requestJson||prior.termsSnapshotJson!==termsSnapshotJson)return refuse("Existing source has different or revoked review; inspect the catalog instead",409);
     return {row:prior,created:false};
   }
   const count=await tx.mediaAsset.count({where:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",storageKey:{startsWith:"commons-stills/"+ctx.organizationId+"/"}}});
   if(count>=40)return refuse("Reviewed Commons pilot catalog limit reached (40 images)",429);
   const row=await tx.mediaAsset.create({data:{organizationId:ctx.organizationId,videoId:null,kind:"image",sourceKind:"stock",provider:"wikimedia",providerAssetId,sourcePageUrl:candidate.sourcePageUrl,storageKey,contentHash:receipt.contentHash,bytes:receipt.bytes,width:receipt.width,height:receipt.height,licenseLabel:candidate.licenseLabel,licenseUrl:candidate.licenseUrl,licenseVersion:"1.0",providerTermsVersion:"commons-cc0-reviewed-v1",attributionRequired:false,attributionText:candidate.creator,rightsStatus:"unreviewed",rightsReviewedBy:ctx.userId,rightsReviewedAt:reviewedAt,verificationStatus:"unverified",verificationJson:canonicalStringify(receipt),termsSnapshotJson,requestJson}});
   return {row,created:true};
 });
 if(!reserved.created){await readAuthoredSlideAsset(reserved.row);return authoredSlideAssetDTO(reserved.row);}
 let committed=false;
 try{
   await put(storageKey,bytes);
   const stored=await get(storageKey);
   if(stored.length!==receipt.bytes||hash(stored)!==receipt.contentHash)return refuse("Stored source bytes failed verification",409);
   const updated=await db.mediaAsset.updateMany({where:{id:reserved.row.id,organizationId:ctx.organizationId,storageKey,contentHash:receipt.contentHash,rightsStatus:"unreviewed",verificationStatus:"unverified",requestJson,termsSnapshotJson},data:{rightsStatus:"approved",verificationStatus:"pass"}});
   if(updated.count!==1)return refuse("Source approval changed during import",409);
   committed=true;
   const row=await db.mediaAsset.findFirst({where:{id:reserved.row.id,organizationId:ctx.organizationId}});
   if(!row)return refuse("Reviewed source is unavailable",409);
   return authoredSlideAssetDTO(row);
 }catch(err){
   if(!committed){
     await remove(storageKey).catch(()=>undefined);
     await db.mediaAsset.deleteMany({where:{id:reserved.row.id,organizationId:ctx.organizationId,storageKey,rightsStatus:"unreviewed",verificationStatus:"unverified"}}).catch(()=>undefined);
   }
   throw err;
 }
}
