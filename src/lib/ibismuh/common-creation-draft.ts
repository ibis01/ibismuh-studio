import {assertCtx} from "./tenant";
import {db} from "./tenant-db";
import {isCommercialEligible} from "./music-rights";
import {HttpError} from "./dto-mappers";
import {COMMON_CREATION_KIND,STUDIO_BRIEF_KIND,type PersonalCreationKind} from "./personal-creation-draft-kinds";
import {readPersonalDraftSlot,writePersonalDraftSlot} from "./personal-creation-draft-store";
import {parseCommonCreation,parseStudioBrief,type CommonCreationInput,type StudioBriefInput} from "./common-creation-draft-contract";
async function revalidateCommon(input:CommonCreationInput){const {organizationId}=assertCtx("common creation references");let dirty=false;
 if(input.channelId!=="none"&&!await db.channel.findFirst({where:{id:input.channelId,organizationId},select:{id:true}})){input.channelId="none";dirty=true;}
 if(input.characterId!=="none"&&!await db.character.findFirst({where:{id:input.characterId,organizationId},select:{id:true}})){input.characterId="none";dirty=true;}
 if(input.music.trackId!==null){const track=await db.musicTrack.findFirst({where:{id:input.music.trackId,organizationId,isActive:true}});if(!track||!isCommercialEligible(track)){input.music={...input.music,trackId:null,enabled:false};dirty=true;}}
 return dirty?"A previously selected library reference is no longer available. Review current choices before creating.":null;
}
function adapter<T extends CommonCreationInput|StudioBriefInput>(kind:PersonalCreationKind,parse:(v:unknown)=>T,review:(v:T)=>Promise<string|null>){
 const validated=(v:unknown)=>{try{return parse(v);}catch{throw new HttpError(400,"Invalid personal creation draft");}};
 async function read(){const row=await readPersonalDraftSlot(kind);if(!row||row.payloadJson===null)return {revision:row?.revision??null,savedAt:row?.updatedAt.toISOString()??null,draft:null,warning:null};const draft=validated(JSON.parse(row.payloadJson));return {revision:row.revision,savedAt:row.updatedAt.toISOString(),draft,warning:await review(draft)};}
 async function save(revision:string|null,value:unknown,discard:boolean){const row=await readPersonalDraftSlot(kind);if((row?.revision??null)!==revision)throw new HttpError(409,"Draft changed in another tab; reload the saved version");const draft=discard?null:validated(value),warning=draft?await review(draft):null;return {...await writePersonalDraftSlot(kind,revision,draft?JSON.stringify(draft):null),draft,warning};}
 return {read,save};
}
export const commonCreation=adapter(COMMON_CREATION_KIND,parseCommonCreation,revalidateCommon);
export const studioBrief=adapter(STUDIO_BRIEF_KIND,parseStudioBrief,async()=>null);
