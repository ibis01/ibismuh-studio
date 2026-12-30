import {randomUUID} from "node:crypto";
import {db} from "./tenant-db";
import {assertCtx} from "./tenant";
import {PERSONAL_CREATION_KINDS,PERSONAL_DRAFT_MAX_BYTES,type PersonalCreationKind} from "./personal-creation-draft-kinds";
import {HttpError} from "./dto-mappers";
function scope(kind:PersonalCreationKind){
 const {organizationId,userId,role}=assertCtx("personal creation draft");
 if(!PERSONAL_CREATION_KINDS.includes(kind))throw new HttpError(400,"Unsupported creation draft kind");
 if(!["owner","admin","editor"].includes(role))throw new HttpError(403,"Editor permission required");
 return {organizationId,userId,kind};
}
export function readPersonalDraftSlot(kind:PersonalCreationKind){return db.personalCreationDraft.findFirst({where:scope(kind)});}
export async function writePersonalDraftSlot(kind:PersonalCreationKind,expectedRevision:string|null,payloadJson:string|null){
 const where=scope(kind),revision=randomUUID(),now=new Date();
 if(payloadJson!==null&&Buffer.byteLength(payloadJson,"utf8")>PERSONAL_DRAFT_MAX_BYTES)throw new HttpError(413,"Personal creation draft too large");
 if(expectedRevision===null){
   try{await db.personalCreationDraft.create({data:{...where,revision,payloadJson,updatedAt:now}});}
   catch(e){if((e as {code?:string})?.code==="P2002")throw new HttpError(409,"Draft changed in another tab; reload the saved version");throw e;}
 }else{
   const update=await db.personalCreationDraft.updateMany({where:{...where,revision:expectedRevision},data:{revision,payloadJson,updatedAt:now}});
   if(update.count!==1)throw new HttpError(409,"Draft changed in another tab; reload the saved version");
 }
 return {revision,savedAt:now.toISOString()};
}
