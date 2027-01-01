// Store only creator inputs and compact deterministic rule-variant evidence.
// Never persist provider/model output, URL-bearing catalog DTOs, grant tokens,
// approvals, or private object-store paths. Rebuild a fresh signed advisory
// draft only when the exact original source/catalog fingerprint still agrees.
import {verifyReviewedTopicEvidence} from "./topic-evidence";
import {db} from "./tenant-db";
import {assertCtx} from "./tenant";
import {HttpError} from "./dto-mappers";
import {AuthoredSlidesError} from "./authored-slides-source";
import {authoredSlideAssetEligible} from "./authored-slide-assets";
import {directAuthoredSlides,parseDirectionInput,verifyAuthoredDirectionDraft} from "./authored-slide-direction";
import type {AuthoredSlideDirectionDraft} from "./authored-slide-direction-contract";
import {ORIGINAL_MUSIC_PROVIDER_V3} from "./original-music-recipe";
import {parsePersonalCreationInput,type PersonalCreationInput} from "./personal-creation-draft-contract";
import {PERSONAL_CREATION_KIND} from "./personal-creation-draft-kinds";
import {readPersonalDraftSlot,writePersonalDraftSlot} from "./personal-creation-draft-store";
type Rule={fingerprint:string;variants:(0|1)[]};
type Stored=Omit<PersonalCreationInput,"director">&{director:Omit<PersonalCreationInput["director"],"ruleDraft">&{rule:Rule|null}};
const STALE="Saved source text remains available. The storyboard suggestion is stale; direct a fresh draft before applying.";
const EVIDENCE_STALE="Reviewed source evidence no longer matches this script or creator. The narration is retained as unverified text; review sources again before claiming evidence support.";
const MEDIA="Some previous media references are no longer available. Review them again before choosing.";
function normalize(input:PersonalCreationInput){const d=input.director;return parseDirectionInput({topic:input.form.topic,aspect:input.form.aspect,script:d.script,audience:d.audience,purpose:d.purposePreset==="Other"?(d.customPurpose.trim()||"Other"):d.purposePreset,contentPolicy:d.policy});}
const inputMatches=(input:PersonalCreationInput,draft:AuthoredSlideDirectionDraft)=>Object.entries(normalize(input)).every(([k,v])=>draft[k as keyof AuthoredSlideDirectionDraft]===v);
const expected=(e:unknown)=>e instanceof AuthoredSlidesError&&[400,409].includes(e.status);
function parse(raw:unknown){try{return parsePersonalCreationInput(raw);}catch{throw new HttpError(400,"Invalid personal creation draft");}}
function reviewEvidence(input:PersonalCreationInput){
 const review=input.director.reviewedEvidence;if(!review)return false;
 try{input.director.reviewedEvidence=verifyReviewedTopicEvidence(review,input.form.topic,input.director.script);return false;}
 catch{input.director.reviewedEvidence=null;return true;}
}
async function cleanPending(input:PersonalCreationInput){
 const {organizationId}=assertCtx("personal creation media");let changed=false;
 for(const row of input.form.rows){if(!row.pendingImage)continue;const p=row.pendingImage;const a=await db.mediaAsset.findFirst({where:{id:p.assetId,kind:"image",contentHash:p.contentHash,organizationId}});if(!a||!authoredSlideAssetEligible(a)){row.pendingImage=null;changed=true;}}
 const p=input.form.pendingMusic;if(p){const m=await db.musicTrack.findFirst({where:{id:p.trackId,organizationId,sourceProvider:ORIGINAL_MUSIC_PROVIDER_V3,isActive:true}});if(!m?.storageFingerprint||!/^[a-f0-9]{64}$/.test(m.storageFingerprint)){input.form.pendingMusic=null;changed=true;}}
 return changed;
}
export async function readPersonalCreation(){
 const slot=await readPersonalDraftSlot(PERSONAL_CREATION_KIND);if(!slot||slot.payloadJson===null)return {revision:slot?.revision??null,savedAt:slot?.updatedAt.toISOString()??null,draft:null,warning:null};
 let stored:Stored;try{stored=JSON.parse(slot.payloadJson);}catch{throw new HttpError(409,"Saved draft cannot be read safely; keep your unsaved text and retry");}
 const {rule,...fields}=stored.director,input=parse({...stored,director:{...fields,ruleDraft:null}});let warning:string|null=null;
 if(reviewEvidence(input))warning=EVIDENCE_STALE;
 if(rule){try{
   if(!/^[a-f0-9]{64}$/.test(rule.fingerprint)||!Array.isArray(rule.variants)||rule.variants.some(x=>x!==0&&x!==1))throw new AuthoredSlidesError(409,"Invalid retained rule");
   let draft=await directAuthoredSlides({action:"direct",...normalize(input)});
   if(draft.rows.length!==rule.variants.length)throw new AuthoredSlidesError(409,"Draft source changed");
   for(let i=0;i<rule.variants.length;i++){if(rule.variants[i]===1)draft=await directAuthoredSlides({action:"regenerate",draft,sceneRef:draft.rows[i].sceneRef,expectedFingerprint:draft.draftFingerprint});}
   if(draft.draftFingerprint!==rule.fingerprint)throw new AuthoredSlidesError(409,"Draft catalog changed");
   input.director.ruleDraft=draft;input.director.lockedScenes=input.director.lockedScenes.filter(id=>draft.rows.some(r=>r.sceneRef===id));
 }catch(e){if(!expected(e))throw e;input.director.ruleDraft=null;input.director.lockedScenes=[];warning=STALE;}}
 else input.director.lockedScenes=[];
 if(await cleanPending(input))warning??=MEDIA;
 return{revision:slot.revision,savedAt:slot.updatedAt.toISOString(),draft:input,warning};
}
export async function savePersonalCreation(expectedRevision:string|null,raw:unknown,discard=false){
 const current=await readPersonalDraftSlot(PERSONAL_CREATION_KIND);
 if((current?.revision??null)!==expectedRevision)throw new HttpError(409,"Draft changed in another tab; reload the saved version");
 let input:PersonalCreationInput|null=null,payloadJson:string|null=null,warning:string|null=null;
 if(!discard){input=parse(raw);if(reviewEvidence(input))warning=EVIDENCE_STALE;const d=input.director;let rule:Rule|null=null;
   if(d.ruleDraft){try{const verified=await verifyAuthoredDirectionDraft(d.ruleDraft,d.ruleDraft.draftFingerprint);if(!inputMatches(input,verified))throw new AuthoredSlidesError(409,"Draft source changed");rule={fingerprint:verified.draftFingerprint,variants:verified.rows.map(r=>r.variant)};d.ruleDraft=verified;d.lockedScenes=d.lockedScenes.filter(id=>verified.rows.some(r=>r.sceneRef===id));}catch(e){if(!expected(e))throw e;d.ruleDraft=null;d.lockedScenes=[];warning=STALE;}}
   else d.lockedScenes=[];
   if(await cleanPending(input))warning??=MEDIA;
   const {ruleDraft:ignored,...fields}=d;void ignored;payloadJson=JSON.stringify({...input,director:{...fields,rule}} satisfies Stored);
 }
 const slot=await writePersonalDraftSlot(PERSONAL_CREATION_KIND,expectedRevision,payloadJson);
 return {...slot,draft:input,warning};
}
