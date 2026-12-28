// MUS04A: explicit, reusable, verified stills for opted-in local Classic.
// No provider or gradient fallback. Ordinary Classic and Story stay separate.
import type { MediaAsset, PlanRevision, StudioProject } from "@prisma/client";
import sharp, { type Metadata } from "sharp";
import { sha256HexBytes } from "./canonical";
import { HttpError } from "./dto-mappers";
import { orgId } from "./tenant";
import { isNativeClassicLocal } from "./studio-catalogs";
import { storyVideoAllowedForPolicy } from "./story-asset-catalog";
import { get, stat } from "./storage";
import type { StudioRenderTx } from "./studio-render-queue";
import type { PlannerOutput } from "./planner-types";
import type { VideoPlanEnvelope } from "./plan-envelope";

export const CLASSIC_STILL_MAX_BYTES=24*1024*1024;
const PIXEL_LIMIT=56_000_000;
const RIGHTS=new Set(["approved","provider-licensed","attribution-required"]);
export function isLocalClassicVisualProject(project:Pick<StudioProject,"lane"|"voice">):boolean{
 return isNativeClassicLocal(project.lane,project.voice);
}
function secureUrl(raw:string|null):boolean{
 try {return !!raw&&new URL(raw).protocol==="https:";}catch{return false;}
}
export function verifiedClassicStill(row:MediaAsset,islamicHistory:boolean):boolean {
 return row.kind==="image"&&row.sourceKind==="stock"&&row.verificationStatus==="pass"&&RIGHTS.has(row.rightsStatus)&&
   !!row.storageKey&&/\.(jpe?g|png|webp)$/i.test(row.storageKey)&&!!row.contentHash&&/^[a-f0-9]{64}$/.test(row.contentHash)&&
   Number.isInteger(row.bytes)&&row.bytes>0&&row.bytes<=CLASSIC_STILL_MAX_BYTES&&
   !!row.width&&!!row.height&&Number.isInteger(row.width)&&Number.isInteger(row.height)&&row.width>=1&&row.height>=1&&
   row.width<=8192&&row.height<=8192&&row.width*row.height<=PIXEL_LIMIT&&
   secureUrl(row.sourcePageUrl)&&secureUrl(row.licenseUrl)&&!!row.licenseLabel.trim()&&
   (!(row.attributionRequired||row.rightsStatus==="attribution-required")||!!row.attributionText?.trim())&&
   storyVideoAllowedForPolicy(row,islamicHistory);
}
/** Same stored image bytes used by thumbnail, selected approval and render.
 * The bounded actual metadata check is not inferred from a label or extension. */
export async function readVerifiedClassicStill(row:MediaAsset,islamicHistory:boolean):Promise<Buffer>{
 if(!verifiedClassicStill(row,islamicHistory)||!row.storageKey)throw new HttpError(409,"Classic still rights or verification unavailable");
 const info=await stat(row.storageKey);
 if(!info||info.size!==row.bytes)throw new HttpError(409,"Classic still bytes missing or changed");
 const bytes=await get(row.storageKey);
 if(bytes.length!==row.bytes||sha256HexBytes(bytes)!==row.contentHash)throw new HttpError(409,"Classic still bytes missing or changed");
 let image:Metadata;
 try{image=await sharp(bytes,{limitInputPixels:PIXEL_LIMIT,failOn:"error"}).metadata();}catch{throw new HttpError(409,"Classic still could not be decoded");}
 const format=/\.jpe?g$/i.test(row.storageKey)?"jpeg":/\.png$/i.test(row.storageKey)?"png":"webp";
 if(image.width!==row.width||image.height!==row.height||image.format!==format||(image.pages??1)!==1||
    (image.orientation??1)!==1)throw new HttpError(409,"Classic still actual image geometry is invalid");
 // Decode the complete image, not just the header; bounded by pixel cap.
 try{await sharp(bytes,{limitInputPixels:PIXEL_LIMIT,failOn:"error"}).resize({width:64,height:64,fit:"inside"}).raw().toBuffer();}catch{throw new HttpError(409,"Classic still could not be decoded");}
 return bytes;
}
export function classicContentPolicy(project:Pick<StudioProject,"briefJson">):"standard"|"islamic-history" {
 try{
  const value=JSON.parse(project.briefJson).contentPolicy;
  if(value===undefined||value===null||value==="standard")return "standard";
  if(value==="islamic-history")return value;
 }catch{/* invalid cannot fall open */}
 throw new HttpError(409,"Classic content policy invalid");
}
export interface ClassicApprovedStill {sceneRef:string;library:MediaAsset;}
type Decision={sceneId?:string;assetId?:string;status?:string;mediaKind?:string;approvedContentHash?:string;
 planRevisionId?:string;planRevision?:number;planFingerprint?:string;contentPolicy?:string;actor?:string};
export async function resolveClassicApprovedStills(tx:StudioRenderTx,project:StudioProject,revision:PlanRevision,doc:PlannerOutput,verifyBytes:boolean):Promise<ClassicApprovedStill[]>{
 if(!isLocalClassicVisualProject(project)||project.organizationId!==orgId()||revision.projectId!==project.id||revision.organizationId!==project.organizationId||
    project.currentPlanRevisionId!==revision.id||revision.lane!=="classic"||doc.lane!=="classic"||!doc.scenes.length)
   throw new HttpError(409,"Classic still approval requires the current local Classic revision");
 const policy=classicContentPolicy(project);
 const events=await tx.studioEvent.findMany({where:{projectId:project.id,organizationId:project.organizationId,stage:"story-asset-decision"},
   orderBy:[{createdAt:"desc"},{id:"desc"}],select:{sceneRef:true,message:true}});
 const latest=new Map<string,Decision|null>();
 for(const e of events){
  if(!e.sceneRef||latest.has(e.sceneRef))continue;
  let row:Decision|null=null;try{row=JSON.parse(e.message) as Decision;}catch{/* reject newest invalid entry */}
  latest.set(e.sceneRef,row);
 }
 const out:ClassicApprovedStill[]=[];
 for(const scene of doc.scenes){
  const d=latest.get(scene.id);
  if(!d||d.sceneId!==scene.id||d.status!=="approved"||d.mediaKind!=="image"||!d.assetId||!d.actor||
    d.planRevisionId!==revision.id||d.planRevision!==revision.revision||d.planFingerprint!==revision.fingerprint||
    d.contentPolicy!==policy||!d.approvedContentHash)
    throw new HttpError(409,`Approve the current Classic still for ${scene.id}; stale or missing approval`);
  const library=await tx.mediaAsset.findFirst({where:{id:d.assetId,organizationId:project.organizationId,kind:"image",
    OR:[{videoId:null},{videoId:project.id}]}});
  if(!library||!verifiedClassicStill(library,policy==="islamic-history")||library.contentHash!==d.approvedContentHash)
    throw new HttpError(409,`Classic still ${scene.id} rights/content changed; review again`);
  if(verifyBytes)await readVerifiedClassicStill(library,policy==="islamic-history");
  out.push({sceneRef:scene.id,library});
 }
 return out;
}
/** Admission/export must prove the materialized plan actually uses exactly
 * the approved bytes; a changed selection cannot relabel an earlier image. */
export async function validateClassicApprovedAssets(tx:StudioRenderTx,project:StudioProject,revision:PlanRevision,doc:PlannerOutput,plan:VideoPlanEnvelope,verifyBytes:boolean):Promise<void>{
 if(plan.fingerprint!==revision.fingerprint)throw new HttpError(409,"Classic still plan fingerprint changed");
 const approvals=await resolveClassicApprovedStills(tx,project,revision,doc,verifyBytes);
 const assets=await tx.assetRecord.findMany({where:{projectId:project.id,organizationId:project.organizationId,kind:{in:["image","video"]}}});
 if(assets.length!==approvals.length)throw new HttpError(409,"Classic still manifest is incomplete or contains other visuals");
 for(const {sceneRef,library} of approvals){
  const id=`img-${sceneRef}`,a=assets.find(x=>x.assetId===id),manifest=plan.assets.find(x=>x.assetId===id);
  if(!a||a.sceneRef!==sceneRef||a.kind!=="image"||a.sourceKind!=="reused"||
    a.storageKey!==library.storageKey||a.contentHash!==library.contentHash||a.width!==library.width||
    a.height!==library.height||a.bytes!==library.bytes||a.license!==library.licenseLabel||
    !manifest||manifest.sourceKind!=="reused"||manifest.mediaKind!==undefined||manifest.tenantId!==project.organizationId||
    manifest.storageKey!==a.storageKey||manifest.contentHash!==a.contentHash||manifest.width!==a.width||manifest.height!==a.height||manifest.license!==a.license)
   throw new HttpError(409,`Classic still ${sceneRef} no longer matches the approved plan; generate assets and reapprove`);
 }
}
