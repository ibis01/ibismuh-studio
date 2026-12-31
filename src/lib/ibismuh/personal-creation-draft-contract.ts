import type { AuthoredSlideDirectionDraft } from "./authored-slide-direction-contract";
import type { AuthoredSlideMusicControls, AuthoredSlideVoice } from "./authored-slides-contract";
import { DIRECT_VOICES } from "./providers/direct-voice-contract";
export {PERSONAL_CREATION_KIND,PERSONAL_DRAFT_MAX_BYTES} from "./personal-creation-draft-kinds";
export const DRAFT_PURPOSES=["Explain a concept","Educate an audience","Demonstrate a product","Tell a factual story","Other"] as const;
export interface PersonalSlideRow { key:number;layout:"statement"|"steps"|"bars"|"photo";durationMs:number;headline:string;narration:string;source:string;steps:string[];bars:{label:string;value:string}[];fit:"contain"|"cover";presentation?:"diagram-focus-v1"|"portrait-detail-v1"|"landscape-detail-v1";pendingImage:{assetId:string;contentHash:string}|null; }
export interface PersonalSlideForm { expanded:boolean;topic:string;aspect:"9:16"|"16:9";voice:AuthoredSlideVoice|"";captions:boolean;captionProfile?:"balanced-readable-v1"|null;rows:PersonalSlideRow[];pendingMusic:AuthoredSlideMusicControls|null;created:boolean; }
export interface PersonalSlideDirector {open:boolean;audience:string;purposePreset:string;customPurpose:string;script:string;policy:"standard"|"sensitive";ruleDraft:AuthoredSlideDirectionDraft|null;lockedScenes:string[];}
export interface PersonalCreationInput {version:1;form:PersonalSlideForm;director:PersonalSlideDirector}
export interface PersonalCreationReceipt {revision:string|null;scopeToken:string;draft:PersonalCreationInput|null;savedAt:string|null;warning:string|null;}
export const blankPersonalRow=(key:number,layout:PersonalSlideRow["layout"]):PersonalSlideRow=>({key,layout,durationMs:3000,headline:"",narration:"",source:"",steps:["","",""],bars:[{label:"",value:""},{label:"",value:""}],fit:"contain",pendingImage:null});
export function blankPersonalCreation():PersonalCreationInput{return {version:1,form:{expanded:false,topic:"",aspect:"9:16",voice:"",captions:false,rows:[blankPersonalRow(1,"statement"),blankPersonalRow(2,"steps"),blankPersonalRow(3,"bars")],pendingMusic:null,created:false},director:{open:false,audience:"",purposePreset:DRAFT_PURPOSES[0],customPurpose:"",script:"",policy:"standard",ruleDraft:null,lockedScenes:[]}};}
const invalid=():never=>{throw new Error("Invalid personal creation draft")};
function object(value:unknown,keys:string[]):Record<string,unknown>{if(!value||typeof value!=="object"||Array.isArray(value))return invalid();const v=value as Record<string,unknown>;if(Object.keys(v).length!==keys.length||keys.some(k=>!(k in v)))return invalid();return v;}
const text=(v:unknown,max:number):string=>typeof v==="string"&&v.length<=max?v:invalid();
const boolean=(v:unknown):boolean=>typeof v==="boolean"?v:invalid();
const bounded=(v:unknown,min:number,max:number):number=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max?v:invalid();
const one=<T extends string>(v:unknown,options:readonly T[]):T=>typeof v==="string"&&options.includes(v as T)?v as T:invalid();
const array=(v:unknown,min:number,max:number):unknown[]=>Array.isArray(v)&&v.length>=min&&v.length<=max?v:invalid();
const id=(v:unknown):string=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v)?v:invalid();
const hash=(v:unknown):string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v)?v:invalid();
export function parsePersonalCreationInput(raw:unknown):PersonalCreationInput{
 const root=object(raw,["version","form","director"]);if(root.version!==1)return invalid();
 const hasProfile=root.form!==null&&typeof root.form==="object"&&Object.hasOwn(root.form,"captionProfile");
 const fields=["expanded","topic","aspect","voice","captions","rows","pendingMusic","created"];
 const f=object(root.form,hasProfile?[...fields,"captionProfile"]:fields),d=object(root.director,["open","audience","purposePreset","customPurpose","script","policy","ruleDraft","lockedScenes"]);
 const rows=array(f.rows,3,10).map(item=>{const required=["key","layout","durationMs","headline","narration","source","steps","bars","fit","pendingImage"],hasPresentation=item!==null&&typeof item==="object"&&Object.prototype.hasOwnProperty.call(item,"presentation");const r=object(item,hasPresentation?[...required,"presentation"]:required),key=bounded(r.key,1,1000000000),durationMs=bounded(r.durationMs,2000,12000);if(!Number.isInteger(key)||!Number.isInteger(durationMs)||durationMs%1000!==0)return invalid();const pending=r.pendingImage===null?null:object(r.pendingImage,["assetId","contentHash"]);return {key,layout:one(r.layout,["statement","steps","bars","photo"] as const),durationMs,headline:text(r.headline,80),narration:text(r.narration,250),source:text(r.source,80),steps:array(r.steps,2,4).map(v=>text(v,32)),bars:array(r.bars,2,4).map(v=>{const b=object(v,["label","value"]);return {label:text(b.label,28),value:text(b.value,64)}}),fit:one(r.fit,["contain","cover"] as const),...(hasPresentation?{presentation:one(r.presentation,["diagram-focus-v1","portrait-detail-v1","landscape-detail-v1"] as const)}:{}),pendingImage:pending?{assetId:id(pending.assetId),contentHash:hash(pending.contentHash)}:null};});
 if(new Set(rows.map(r=>r.key)).size!==rows.length)return invalid();
 const music=f.pendingMusic===null?null:object(f.pendingMusic,["trackId","gain","fadeInSec","fadeOutSec","duckIntensity"]),rule=d.ruleDraft;
 if(rule!==null&&(!rule||typeof rule!=="object"||Array.isArray(rule)||(rule as Record<string,unknown>).version!==1||(rule as Record<string,unknown>).method!=="rule-based"))return invalid();
 const lockedScenes=array(d.lockedScenes,0,10).map(id);if(new Set(lockedScenes).size!==lockedScenes.length)return invalid();
 return {version:1,form:{expanded:boolean(f.expanded),topic:text(f.topic,120),aspect:one(f.aspect,["9:16","16:9"] as const),voice:one(f.voice,["",...DIRECT_VOICES.map(v=>v.voiceId)] as const),captions:boolean(f.captions),...(hasProfile?{captionProfile:f.captionProfile===null?null:one(f.captionProfile,["balanced-readable-v1"] as const)}:{}),rows,created:boolean(f.created),pendingMusic:music?{trackId:id(music.trackId),gain:bounded(music.gain,0,1),fadeInSec:bounded(music.fadeInSec,0,30),fadeOutSec:bounded(music.fadeOutSec,0,30),duckIntensity:one(music.duckIntensity,["off","subtle","standard","strong"] as const)}:null},director:{open:boolean(d.open),audience:text(d.audience,120),purposePreset:one(d.purposePreset,DRAFT_PURPOSES),customPurpose:text(d.customPurpose,120),script:text(d.script,3000),policy:one(d.policy,["standard","sensitive"] as const),ruleDraft:rule as AuthoredSlideDirectionDraft|null,lockedScenes}};
}
