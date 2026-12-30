// INACTIVE authored V7 author/read prototype. Import only in its fixture.
// Parent must be the actual persisted authorized tenant/lineage row. The
// separate verified review authority is server-owned; never trust a client
// supplied object as authority or expose this as a route until integrated.
import {createHash} from "node:crypto";
import {canonicalStringify} from "./canonical";
import {readAuthoredSlidesDeck} from "./authored-slides-source";
import {sanitizeSlideSpec,type SlideSpec} from "./slides";
import {isDeepStrictEqual} from "node:util";
import type {AuthoredSlidesDeckV4,AuthoredSlidesDeckV5} from "./authored-slides-contract";
import {adviseCollection,type CollectionAdvice} from "./authored-slide-collection-advice";
type VerifiedBase = AuthoredSlidesDeckV4|AuthoredSlidesDeckV5;
type Approval = {selection:"reviewed-collection-card-v7";expectedBaseFingerprint:string;sceneRef:string;expectedAdviceFingerprint:string;expectedReviewAuthorityFingerprint:string};
type ReviewStatus = {contentPolicy:"standard"|"sensitive";variant:0|1;manualEdited:boolean;locked:boolean;reviewAuthorityFingerprint:string};
const hex=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const digest=(v:unknown)=>hash(canonicalStringify(v));
function refuse(message:string):never{throw Error(message);}
function exactKeys(value:object,keys:string[]){return Object.keys(value).sort().join("|")===keys.sort().join("|");}
export const V7_LAYOUT_CONTRACT="authored-literal-collection-v7";
export function adviceFingerprint(advice:CollectionAdvice,narration:string){return digest({contract:V7_LAYOUT_CONTRACT,sourceSha256:hash(narration),advice});}
function verifyBase(raw:string,expectedFingerprint:string):VerifiedBase {
 const source=readAuthoredSlidesDeck(raw);
 if(!source||source.version!==4&&source.version!==5||!exactKeys(source,["version","aspect","voice","rows","fingerprint",...(source.version===5?["captionMode"]:[])])||
   source.aspect!=="9:16"&&source.aspect!=="16:9"||source.version===5&&source.captionMode!=="burned"||typeof source.voice!=="string"||
   !hex(source.fingerprint)||source.fingerprint!==expectedFingerprint||!Array.isArray(source.rows)||source.rows.length<8||source.rows.length>10)return refuse("Explicit verified narrated V4/V5 base required");
 const {fingerprint,...body}=source;if(digest(body)!==fingerprint)return refuse("Base fingerprint mismatch"); // belt-and-braces, no projected rehash
 let duration=0;
 for(let i=0;i<source.rows.length;i++){
  const r=source.rows[i];if(!r||r.sceneRef!=="s"+(i+1)||typeof r.narration!=="string"||r.narration.length>250||!r.narration.length||!Number.isInteger(r.durationMs)||r.durationMs%1000!==0||r.durationMs<6000||r.durationMs>12000||!r.spec||!["statement","steps","bars","photo"].includes(String(r.spec.layout)))return refuse("Invalid verified base clock/layout");
  duration+=r.durationMs;
 }
 if(duration<60000||duration>90000)return refuse("Invalid verified program clock");
 return source;
}
function literal(s:string,max:number){
 // Existing sanitizer folds whitespace and truncates: refuse instead of
 // transforming source evidence. Existing footer clamp is 48 chars.
 if(!s||s.length>max||s!==s.replace(/\s+/g," ").trim())return refuse("Literal card content does not fit exact renderer field");
 return s;
}
function specFor(advice:CollectionAdvice):SlideSpec{
 const headline=literal(advice.heading.text,80),footer=advice.qualifier?literal(advice.qualifier.text,48):null;
 const lines=advice.items.map(x=>({big:literal(x.text,44),small:null}));
 const normalized=sanitizeSlideSpec({layout:"card",accent:"blue",headline,footer,cardTitle:null,cardLines:lines,useImage:false});
 if(normalized.layout!=="card"||normalized.headline!==headline||normalized.footer!==footer||!isDeepStrictEqual(normalized.cardLines,lines)||normalized.cardTitle!==null||normalized.useImage)return refuse("Existing sanitizer changed literal card content");
 return normalized;
}
export function authorReviewedCollectionV7(rawBase:string,approval:Approval,status:ReviewStatus){
 if(!approval||!exactKeys(approval,["selection","expectedBaseFingerprint","sceneRef","expectedAdviceFingerprint","expectedReviewAuthorityFingerprint"])||approval.selection!=="reviewed-collection-card-v7"||typeof approval.sceneRef!=="string"||!/^s(?:[1-9]|10)$/.test(approval.sceneRef)||!hex(approval.expectedBaseFingerprint)||!hex(approval.expectedAdviceFingerprint)||!hex(approval.expectedReviewAuthorityFingerprint))return refuse("Explicit exact card review selection required");
 if(!status||!exactKeys(status,["contentPolicy","variant","manualEdited","locked","reviewAuthorityFingerprint"])||!hex(status.reviewAuthorityFingerprint)||status.reviewAuthorityFingerprint!==approval.expectedReviewAuthorityFingerprint)return refuse("Exact server review status required");
 const base=verifyBase(rawBase,approval.expectedBaseFingerprint);
 const ix=base.rows.findIndex(r=>r.sceneRef===approval.sceneRef),row=base.rows[ix];
 if(ix<=0||!row||row.image!==undefined||row.spec.layout!=="statement")return refuse("Only an eligible unbound non-opening statement may become a card");
 const advice=adviseCollection({narration:row.narration,sourceIndex:ix,totalRows:base.rows.length,actualLayout:"statement",contentPolicy:status.contentPolicy,variant:status.variant,manualEdited:status.manualEdited,locked:status.locked});
 if(!advice||adviceFingerprint(advice,row.narration)!==approval.expectedAdviceFingerprint)return refuse("Collection source/review changed");
 const collection={contract:V7_LAYOUT_CONTRACT,sourceSha256:hash(row.narration),reviewFingerprint:approval.expectedAdviceFingerprint,reviewAuthorityFingerprint:status.reviewAuthorityFingerprint,heading:advice.heading,items:advice.items,qualifier:advice.qualifier};
 const rows=base.rows.map((r,i)=>i===ix?{...structuredClone(r),spec:specFor(advice),collection}:structuredClone(r));
 const body={version:7 as const,layoutContract:V7_LAYOUT_CONTRACT,sourceDeckVersion:base.version,sourceDeckFingerprint:base.fingerprint,aspect:base.aspect,voice:base.voice,captionMode:base.version===5?"burned" as const:"clean" as const,rows};
 return {...body,fingerprint:digest(body)};
}
/** Existing V1–6 readAuthoredSlidesDeck remains untouched; this separate
 * prototype reader requires the exact original persisted parent and stored
 * server review authority. Future caller must resolve both under tenant scope.
 */
export function readReviewedCollectionV7(raw:string,rawParent:string,approval:Approval,persistedReview:ReviewStatus){
 if(typeof raw!=="string"||raw.length>128*1024)return refuse("Invalid V7 persisted serialization");
 let supplied:unknown;try{supplied=JSON.parse(raw);}catch{return refuse("Corrupt V7 serialization");}
 const expected=authorReviewedCollectionV7(rawParent,approval,persistedReview);
 if(!isDeepStrictEqual(supplied,expected)||raw!==JSON.stringify(expected))return refuse("V7 serialization or authority changed");
 return expected;
}
export function serializeReviewedCollectionV7(rawParent:string,approval:Approval,verifiedReview:ReviewStatus){
 return JSON.stringify(authorReviewedCollectionV7(rawParent,approval,verifiedReview));
}
