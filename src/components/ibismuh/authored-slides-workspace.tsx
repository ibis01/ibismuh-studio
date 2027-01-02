"use client";
import {draftSubmissionHeaders} from "@/lib/ibismuh/personal-creation-draft-submission-proof";

// Explicitly authored local Slides entry point. A creator is never sent
// through the legacy script/voice/autopilot stages by this surface.
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DIRECT_VOICES } from "@/lib/ibismuh/providers/direct-voice-contract";
import { Card } from "@/components/ui/card";
import { Presentation, Plus, Trash2, Play, Download, Loader2, ArrowLeft, ArrowUp, ArrowDown, Pencil, History, X } from "lucide-react";
import type { VideoDTO } from "@/lib/ibismuh/types";
import {diagramFocusEligible,isAuthoredPhotoEditorialRole,isPhotoFeatureRole,isLandscapePhotoSignalRole,photoEditorialEligible,isAuthoredNarratedDeck,isAuthoredCaptionedDeck,authoredDurationProfile,authoredCaptionAppearance,CINEMATIC_CAPTION_APPEARANCE,shortDurationEligible,SHORT_NARRATED_DURATION_PROFILE} from "@/lib/ibismuh/authored-slides-contract";
import type { AuthoredSlideAssetDTO, AuthoredSlideInput, AuthoredSlidesState, AuthoredSlidesDeck, AuthoredSlidesLineageState, AuthoredSlidesNarrationState, AuthoredSlideVoice, AuthoredSlideMusicControls, AuthoredSlideMusicTrackDTO, AuthoredSlideMusicState, AuthoredSlidePresentation, AuthoredDurationProfile, AuthoredCaptionAppearance } from "@/lib/ibismuh/authored-slides-contract";

import {AuthoredBookendChoice} from "./authored-bookend-choice";
import {AuthoredProcessIllustrationChoice,rasterizeProcessIllustration} from "./authored-process-illustration-choice";
import {suggestProcessIllustration,suggestSourceTopologyIllustration,processIllustrationSignal,PROCESS_ILLUSTRATION_SIZE,type ProcessIllustration} from "@/lib/ibismuh/authored-process-illustration";
import {proposeMeasuredPacing,type MeasuredPacingProposal} from "@/lib/ibismuh/authored-slide-pacing";
import {suggestBookends,applyBookendChoice} from "@/lib/ibismuh/authored-slide-bookends";
import {composeReviewedPhotoSequence} from "@/lib/ibismuh/authored-slide-editorial-sequence";
import {AuthoredPhotoSignalEditor} from "./authored-photo-signal-editor";
import {inspectPhotoSignalSource,type PhotoSignalSelection} from "@/lib/ibismuh/authored-photo-signal";
import { AuthoredSlidesImagePicker } from "./authored-slides-image-picker";
import { AuthoredSlidesSequence } from "./authored-slides-sequence";
import { duplicateSequenceRow } from "@/lib/ibismuh/authored-slide-sequence";
import {inspectGuidedFlowSource,suggestExplicitGuidedSteps} from "@/lib/ibismuh/authored-guided-flow-plan";
import {classicLocalSentences} from "@/lib/ibismuh/native-classic-contract";
import { reviewDraftSlides, reviewDraftEdits, type DraftNarrationSnapshot, type DraftReviewField } from "@/lib/ibismuh/authored-slide-draft-review";
import {useDraftField,usePersonalCreationDraft} from "./personal-creation-draft-provider";
import type {PersonalSlideForm,PersonalSlideRow} from "@/lib/ibismuh/personal-creation-draft-contract";
import { AuthoredSlidesDirection } from "./authored-slides-direction";
import type { ModelDirectionDraft } from "@/lib/ibismuh/authored-slide-model-contract";
import type { HeadlineChoice } from "@/lib/ibismuh/authored-slide-headline-contract";
import type { AuthoredSlideDirectionDraft } from "@/lib/ibismuh/authored-slide-direction-contract";

type Layout = "statement" | "steps" | "bars" | "photo";
interface DraftRow {
  key: number;
  layout: Layout;
  durationMs: number;
  headline: string;
  narration: string;
  source: string;
  steps: string[];
  bars: { label: string; value: string }[];
  image: AuthoredSlideAssetDTO|null;
  imageBusy:boolean;
  pendingImage?:PersonalSlideRow["pendingImage"];
  fit:"contain"|"cover";
  presentation?:AuthoredSlidePresentation;
  photoSignal?:PhotoSignalSelection;
}
const layoutNames: Record<Layout, string> = {statement:"Title / statement",steps:"Process / steps",bars:"Comparison bars",photo:"Photo hero"};
const newRow=(key:number,layout:Layout):DraftRow=>({key,layout,durationMs:3000,headline:"",narration:"",source:"",steps:["","",""],bars:[{label:"",value:""},{label:"",value:""}],image:null,fit:"contain",imageBusy:false});
const inputClass="w-full min-w-0 rounded-lg border border-border bg-background/70 px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";
async function requestJson<T>(url:string,init?:RequestInit):Promise<T>{
  const response=await fetch(url,{...init,cache:"no-store",headers:{"Content-Type":"application/json",...init?.headers}});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(typeof payload.error==="string"?payload.error:`Request failed (${response.status})`);
  return payload as T;
}

type EditSeed={videoId:string;topic:string;deck:AuthoredSlidesDeck;pacing?:MeasuredPacingProposal};
function draftFromDeck(deck:AuthoredSlidesDeck):DraftRow[]{
  return deck.rows.map((row,i)=>{
    const layout=row.spec.layout as Layout;
    const image="image" in row?row.image:undefined;
    // Server verifies current rights and actual source bytes again on save.
    const selected=image?{assetId:image.assetId,contentHash:image.contentHash,width:image.width,height:image.height,bytes:image.bytes,licenseLabel:image.licenseLabel,licenseUrl:image.licenseUrl,sourcePageUrl:image.sourcePageUrl,attributionText:image.attributionText,previewUrl:`/api/media-assets/${encodeURIComponent(image.assetId)}?authored=1`}:null;
    return {...newRow(i+1,layout),durationMs:row.durationMs,headline:row.spec.headline,narration:"narration" in row?String(row.narration):"",source:row.spec.source??"",steps:layout==="steps"?row.spec.steps.map(s=>s.label):["","",""],bars:layout==="bars"?row.spec.bars.map(b=>({label:b.label,value:b.valueText})):[{label:"",value:""},{label:"",value:""}],image:selected,fit:image?.fit??"contain",...(row.presentation?{presentation:row.presentation}:{}),...(row.photoSignal?{photoSignal:row.photoSignal}:{})};
  });
}
type LocalVoice=AuthoredSlideVoice;
function musicFromDeck(deck?:AuthoredSlidesDeck):AuthoredSlideMusicControls|null{
 if(deck?.version!==6)return null;
 const {trackId,gain,fadeInSec,fadeOutSec,duckIntensity}=deck.music;return{trackId,gain,fadeInSec,fadeOutSec,duckIntensity};
}
function authorPayload(topic:string,aspect:"9:16"|"16:9",rows:DraftRow[],voice:LocalVoice|"",captions=false,music:AuthoredSlideMusicControls|null=null,captionProfile:"balanced-readable-v1"|null=null,durationProfile:AuthoredDurationProfile|null=null,captionAppearance:AuthoredCaptionAppearance|null=null){
  const payload:{topic:string;rows:AuthoredSlideInput[];aspect?:"16:9";voice?:LocalVoice;captions?:boolean;music?:AuthoredSlideMusicControls|null;captionProfile?:"balanced-readable-v1";durationProfile?:AuthoredDurationProfile;captionAppearance?:AuthoredCaptionAppearance}={topic:topic.trim(),...(voice?{voice,captions,music,...(captionProfile?{captionProfile}:{}),...(durationProfile?{durationProfile}:{}),...(captionAppearance?{captionAppearance}:{})}:{}),...(aspect==="16:9"?{aspect}:{}),rows:rows.map(row=>({layout:row.layout,durationMs:row.durationMs,headline:row.headline.trim(),...(row.presentation?{presentation:row.presentation}:{}),...(row.photoSignal?{photoSignal:row.photoSignal}:{}),...(voice?{narration:row.narration.trim()}:{}),...(row.layout==="steps"?{steps:row.steps.map(t=>t.trim())}:{}),...((row.layout==="photo"||row.layout==="steps")&&row.image?{image:{assetId:row.image.assetId,fit:row.fit}}:{}),...(row.layout==="bars"?{bars:row.bars.map(b=>({label:b.label.trim(),value:Number(b.value)})),...(row.source.trim()?{source:row.source.trim()}:{})}:{})}))};
  return payload;
}
export function AuthoredSlidesCreate({onCreated,disabled,edit,onCancel}:{onCreated:(video:VideoDTO)=>void;disabled?:boolean;edit?:EditSeed;onCancel?:()=>void}){
  const ctx=usePersonalCreationDraft(),personal=edit?null:ctx,restored=personal?.hasDraft?personal.draft.form:null;
  // All editable form fields (including async image updates) call persist,
  // even when editing a saved version without a private autosave controller.
  // Advance synchronously before a deferred Director response can overwrite
  // a newer edit; an old React callback retains access to this same ref.
  const formEditEpoch=useRef(0);
  const persist=<K extends keyof PersonalSlideForm>(key:K,value:PersonalSlideForm[K])=>{formEditEpoch.current++;personal?.change(old=>({...old,form:{...old.form,[key]:value}}));};
  const captureFormEpoch=()=>formEditEpoch.current;
  const [expanded,setExpanded]=useDraftField(restored?.expanded??!!edit,v=>persist("expanded",v));
  const [directorInitiallyOpen,setDirectorInitiallyOpen]=useState(false);
  const [topic,setTopic]=useDraftField(edit?.topic??restored?.topic??"",v=>persist("topic",v));
  const [aspect,setAspect]=useDraftField<"9:16"|"16:9">(edit&&edit.deck.version!==1?edit.deck.aspect:restored?.aspect??"9:16",v=>persist("aspect",v));
  const [voice,setVoice]=useDraftField<LocalVoice|"">(edit&&isAuthoredNarratedDeck(edit.deck)?edit.deck.voice:restored?.voice??"",v=>persist("voice",v));
  const narrated=voice!=="";
  const [captions,setCaptions]=useDraftField(restored?.captions??(!!edit&&isAuthoredCaptionedDeck(edit.deck)),v=>persist("captions",v));
  const [captionProfile,setCaptionProfile]=useDraftField<"balanced-readable-v1"|null>((edit?.deck.version===9||edit?.deck.version===10||edit?.deck.version===11)&&edit.deck.audioMode==="narrated-captioned"?edit.deck.captionProfile??null:restored?.captionProfile??null,v=>persist("captionProfile",v));
  const [captionAppearance,setCaptionAppearance]=useDraftField<AuthoredCaptionAppearance|null>(edit?authoredCaptionAppearance(edit.deck)??null:restored?.captionAppearance??null,v=>persist("captionAppearance",v));
  const [durationProfile,setDurationProfile]=useState<AuthoredDurationProfile|null>(edit?.pacing?.durationProfile??(edit?authoredDurationProfile(edit.deck):undefined)??null);
  const [music,setMusic]=useDraftField<AuthoredSlideMusicControls|null>(musicFromDeck(edit?.deck),v=>persist("pendingMusic",v));
  const [pendingMusic,setPendingMusic]=useState<AuthoredSlideMusicControls|null>(restored?.pendingMusic??null);
  const [tracks,setTracks]=useState<AuthoredSlideMusicTrackDTO[]>([]);
  const [tracksLoading,setTracksLoading]=useState(false);
  const [tracksError,setTracksError]=useState<string|null>(null);
  const [musicExpanded,setMusicExpanded]=useState(false);
  const initialRows=edit?draftFromDeck(edit.deck).map((row,i)=>edit.pacing?.deckFingerprint===edit.deck.fingerprint&&edit.pacing.rows[i]?.sceneRef===edit.deck.rows[i].sceneRef&&edit.pacing.rows[i].originalMs===row.durationMs?{...row,durationMs:edit.pacing.rows[i].proposedMs}:row):restored?restored.rows.map(r=>({...r,image:null,imageBusy:false})): [newRow(1,"statement"),newRow(2,"steps"),newRow(3,"bars")];
  const [rows,setRows]=useDraftField<DraftRow[]>(initialRows,v=>persist("rows",v.map(({image,imageBusy,pendingImage,...r})=>{void imageBusy;return {...r,pendingImage:image?{assetId:image.assetId,contentHash:image.contentHash}:pendingImage??null};})));
  const [nextKey,setNextKey]=useState(Math.max(0,...initialRows.map(r=>r.key))+1);
  // Comparison only; unsaved reference is not persisted or promoted to server authority.
  // A saved version can be compared on each edit; a resumed unsaved draft needs a new Apply.
  const [narrationReference,setNarrationReference]=useState<DraftNarrationSnapshot|undefined>(()=>edit&&isAuthoredNarratedDeck(edit.deck)?{revision:edit.deck.fingerprint,rows:initialRows.map(({key,narration})=>({key,narration}))}:undefined);
  const [sequenceNotice,setSequenceNotice]=useState("");
  const headlineInputs=useRef(new Map<number,HTMLInputElement>());
  const rowEditors=useRef(new Map<number,HTMLDivElement>());
  const deckTitleInput=useRef<HTMLInputElement>(null);
  const pendingSequenceFocus=useRef<number|null>(null);
  const [saving,setSaving]=useState(false);
  const creationAlive=useRef(true);useEffect(()=>{creationAlive.current=true;return()=>{creationAlive.current=false;};},[]);
  const warningNeedsReview=!!personal?.warning;
  const draftBlocked=!!personal&&(personal.phase!=="saved"||warningNeedsReview);
  const [error,setError]=useState<string|null>(null);
  const totalMs=rows.reduce((sum,row)=>sum+row.durationMs,0);
  const update=(key:number,patch:Partial<DraftRow>)=>{setSequenceNotice("");setRows(current=>current.map(row=>row.key===key?{...row,...patch}:row));};
  async function loadTracks(){setTracksLoading(true);setTracksError(null);try{const result=await requestJson<{tracks:AuthoredSlideMusicTrackDTO[]}>("/api/videos/authored-slide-music");setTracks(result.tracks);}catch(e){setTracksError(e instanceof Error?e.message:String(e));}finally{setTracksLoading(false);}}
  async function create(){
    if(anyImageBusy)return;
    if(focusInvalid||captionProfileInvalid||durationProfileInvalid||captionAppearanceInvalid){setError("Review or turn off unavailable visual treatment, duration profile, caption appearance or balanced caption pacing before saving.");return;}
    formEditEpoch.current++;
    const proof=personal&&!draftBlocked?await personal.verifyCurrent():null;
    if(personal&&!proof){setError("Review and save your private draft before creating.");return;}
    if(!creationAlive.current||personal&&!personal.isCurrent())return;
    setSaving(true);setError(null);
    try{
      const payload=authorPayload(topic,aspect,rows,voice,captions,music,captionProfile,durationProfile,captionAppearance);
      const url=edit?`/api/videos/${edit.videoId}/authored-slides/revisions`:"/api/videos/authored-slides";
      const {video}=await requestJson<{video:VideoDTO}>(url,{method:"POST",headers:draftSubmissionHeaders(proof),body:JSON.stringify(edit?{...payload,aspect,captionProfile,durationProfile,captionAppearance,expectedFingerprint:edit.deck.fingerprint}:payload)});
      if(!creationAlive.current||personal&&!personal.isCurrent())return;
      persist("created",true);
      onCreated(video);
    }catch(err){setError(err instanceof Error?err.message:String(err));}finally{setSaving(false);}
  }
  function applyDirection(draft:AuthoredSlideDirectionDraft|ModelDirectionDraft,selectedAssets:Record<string,AuthoredSlideAssetDTO>,headlineChoices?:Readonly<Record<string,HeadlineChoice>>,expectedFormEpoch?:number,cinematic=false):boolean{
    if(!creationAlive.current||!narrated||saving||rows.some(r=>r.imageBusy||r.presentation||r.photoSignal)||ctx&&!ctx.isCurrent()||
       expectedFormEpoch!==undefined&&expectedFormEpoch!==formEditEpoch.current)return false;
    const nextRows=draft.rows.map((row,i)=>{const image=selectedAssets[row.sceneRef]??null;const layout:Layout=image?(row.layout==="steps"?"steps":"photo"):row.layout==="steps"?"steps":"statement";return {...newRow(nextKey+i,layout),durationMs:row.durationMs,headline:headlineChoices?.[row.sceneRef]?.text??row.headline,narration:row.narration,steps:row.steps??["","",""],image,fit:"contain" as const};});
    const composed=cinematic?composeReviewedPhotoSequence(nextRows,{aspect,narrated,captions:true,music:false}):null;
    if(cinematic&&!composed)return false;
    const applied=composed?.rows??nextRows;
    setTopic(draft.topic);setRows(applied);setNarrationReference({revision:draft.draftFingerprint,rows:applied.map(({key,narration})=>({key,narration}))});setNextKey(k=>k+draft.rows.length);setMusic(null);
    if(composed){setPendingMusic(null);setCaptions(true);setCaptionAppearance(composed.captionAppearance);setCaptionProfile("balanced-readable-v1");}
    setError(null);setSequenceNotice(composed?`Cinematic composition applied to ${composed.changed} reviewed photos. Review the remaining scenes before saving.`:"");return true;
  }
  const anyImageBusy=rows.some(row=>row.imageBusy);
  const pendingMedia=rows.some(r=>r.pendingImage&&(r.layout==="photo"||r.layout==="steps")&&!r.image)||!!pendingMusic;
  const removedRowKeys=warningNeedsReview&&personal?.phase==="saved"?rows.filter(r=>{const selected=r.image??r.pendingImage;if(!selected)return false;const saved=personal.draft.form.rows.find(x=>x.key===r.key)?.pendingImage;return !saved||saved.assetId!==selected.assetId||saved.contentHash!==selected.contentHash;}).map(r=>r.key):[];
  const removedMusic=warningNeedsReview&&personal?.phase==="saved"&&!!(music??pendingMusic)&&personal.draft.form.pendingMusic?.trackId!==(music??pendingMusic)?.trackId;
  const reviewRemoved=()=>{if(!personal||!personal.isCurrent())return;if(removedRowKeys.length)setRows(current=>current.map(row=>removedRowKeys.includes(row.key)?{...row,image:null,pendingImage:null}:row));if(removedMusic){setPendingMusic(null);setMusic(null);persist("pendingMusic",null);}if(!removedRowKeys.length&&!removedMusic)personal.acknowledgeWarning();};
  function focusSequenceRow(key:number){
    const input=headlineInputs.current.get(key);
    if(input){input.scrollIntoView({block:"center"});input.focus({preventScroll:true});}
  }
  function focusReviewField(key:number,field:DraftReviewField){
    if(field==="headline"){focusSequenceRow(key);return;}
    const target=rowEditors.current.get(key)?.querySelector<HTMLElement>(`[data-review-focus="${field}"]`);
    const control=field==="image"?target?.querySelector<HTMLElement>("button:not([disabled])"):target;
    if(control){control.scrollIntoView({block:"center"});control.focus({preventScroll:true});}
  }
  function focusDeckTitle(){
    deckTitleInput.current?.scrollIntoView({block:"center"});
    deckTitleInput.current?.focus({preventScroll:true});
  }
  function duplicateSlide(key:number){
    const next=duplicateSequenceRow(rows,key,nextKey,narrated,saving||disabled);
    if(!next)return;
    const index=rows.findIndex(row=>row.key===key);
    pendingSequenceFocus.current=nextKey;
    setRows(next);setNextKey(k=>k+1);
    setSequenceNotice(`Slide ${index+1} copied to slide ${index+2}; ${rows[index].durationMs/1000}s added. Review its text and media before saving.`);
  }
  const unchanged=!!edit&&JSON.stringify(authorPayload(topic,aspect,rows,voice,captions,music,captionProfile,durationProfile,captionAppearance))===JSON.stringify(authorPayload(edit.topic,edit.deck.version===1?"9:16":edit.deck.aspect,draftFromDeck(edit.deck),isAuthoredNarratedDeck(edit.deck)?edit.deck.voice:"",isAuthoredCaptionedDeck(edit.deck),musicFromDeck(edit.deck),(edit.deck.version===9||edit.deck.version===10||edit.deck.version===11)&&edit.deck.audioMode==="narrated-captioned"?edit.deck.captionProfile??null:null,authoredDurationProfile(edit.deck)??null,authoredCaptionAppearance(edit.deck)??null));
  function canMove(i:number,delta:number){
    const to=i+delta;
    if(to<0||to>=rows.length||saving||anyImageBusy)return false;
    const first=to===0?rows[i]:i===0?rows[to]:rows[0];
    return first.layout==="statement"||first.layout==="photo";
  }
  function move(i:number,delta:number){
    if(!canMove(i,delta))return;
    setRows(current=>{const next=[...current];[next[i],next[i+delta]]=[next[i+delta],next[i]];return next;});
    setSequenceNotice(`Slide ${i+1} moved to slide ${i+delta+1}; duration unchanged.`);
  }
  function removeSlide(key:number){
    const index=rows.findIndex(row=>row.key===key);
    if(index<=0||rows.length<=(narrated?8:3)||saving||anyImageBusy||disabled)return;
    const duration=rows[index].durationMs;
    pendingSequenceFocus.current=(rows[index+1]??rows[index-1]).key;
    setRows(current=>current.filter(row=>row.key!==key));
    setSequenceNotice(`Slide ${index+1} removed; ${duration/1000}s removed from the draft.`);
  }
  const draftReview=reviewDraftSlides(topic,rows,narrated,!!durationProfile);
  const focusEligible=(row:DraftRow)=>diagramFocusEligible({aspect,narrated,layout:row.layout,headline:row.headline,fit:row.fit,image:row.image});
  const hasDiagramFocus=rows.some(row=>row.presentation==="diagram-focus-v1"),hasEditorial=rows.some(row=>isAuthoredPhotoEditorialRole(row.presentation)),hasGuided=rows.some(row=>row.presentation==="guided-flow-v1");
  const hasFocus=hasDiagramFocus||hasEditorial||hasGuided;
  const guidedSource=(row:DraftRow)=>inspectGuidedFlowSource({labels:row.steps,narration:row.narration,sentences:classicLocalSentences(row.narration),durationMs:row.durationMs});
  const guidedEligible=(row:DraftRow)=>!hasDiagramFocus&&aspect==="16:9"&&narrated&&captions&&!music&&!pendingMusic&&row.layout==="steps"&&!row.image&&!row.pendingImage&&row.headline.trim().length>0&&row.headline.trim().length<=44&&guidedSource(row).ok;
  const presentationEligible=(row:DraftRow,role:AuthoredSlidePresentation)=>role==="guided-flow-v1"?guidedEligible(row):role==="diagram-focus-v1"?(!hasEditorial&&!hasGuided&&focusEligible(row)):(!hasDiagramFocus&&photoEditorialEligible(role,{aspect,narrated,captions,music:!!music||!!pendingMusic,layout:row.layout,headline:row.headline,fit:row.fit,image:row.image}));
  const signalEligible=(row:DraftRow)=>narrated&&captions&&aspect==="16:9"&&!music&&!pendingMusic&&row.layout==="photo"&&isLandscapePhotoSignalRole(row.presentation)&&row.fit==="contain"&&!!row.image&&!!row.presentation&&presentationEligible(row,row.presentation);
  const bookendContext={aspect,narrated,captions,music:!!music||!!pendingMusic};
  const bookendChoices=suggestBookends(rows,bookendContext);
  const chooseBookend=(id:string)=>{if(saving||disabled)return;setSequenceNotice("");setRows(current=>applyBookendChoice(current,bookendContext,id)??current);};
  // Authoring-only suggestion: reuse the approved image and V11 timed
  // region contracts; never modify historical render recipes.
  const illustrationFor=(row:DraftRow)=>!hasDiagramFocus&&aspect==="16:9"&&narrated&&captions&&!music&&!pendingMusic&&
    (row.layout==="statement"&&!row.presentation||row.layout==="steps"&&(!row.presentation||row.presentation==="guided-flow-v1"))&&
    !row.image&&!row.pendingImage&&!row.photoSignal&&!row.imageBusy&&row.headline.trim().length>0&&row.headline.trim().length<=44
    ?suggestProcessIllustration(row.narration,row.durationMs)??suggestSourceTopologyIllustration(row.narration,row.durationMs):null;
  async function applyIllustration(key:number,illustration:ProcessIllustration,creator:string,focus:number){
    if(saving||disabled||anyImageBusy||!creationAlive.current||ctx&&!ctx.isCurrent())return;
    const row=rows.find(r=>r.key===key),fresh=row&&illustrationFor(row);
    if(!fresh||JSON.stringify(fresh)!==JSON.stringify(illustration)||!processIllustrationSignal(fresh,"0".repeat(64),focus))return;
    update(key,{imageBusy:true});
    const epoch=formEditEpoch.current;
    setError(null);
    try{
      const png=await rasterizeProcessIllustration(illustration.svg);
      if(!creationAlive.current||formEditEpoch.current!==epoch||ctx&&!ctx.isCurrent())throw Error("Draft changed; review the illustration again before uploading.");
      const form=new FormData();form.set("file",png,"original-process-illustration.png");form.set("rights","owned");form.set("creator",creator);form.set("attested","true");
      const res=await fetch("/api/videos/authored-slide-assets",{method:"POST",body:form});
      const data=await res.json();if(!res.ok)throw Error(data.error??"Illustration upload failed");
      const asset:AuthoredSlideAssetDTO=data.asset;
      if(!asset||typeof asset.assetId!=="string"||!asset.assetId||asset.previewUrl!==`/api/media-assets/${encodeURIComponent(asset.assetId)}?authored=1`||
        asset.width!==PROCESS_ILLUSTRATION_SIZE.width||asset.height!==PROCESS_ILLUSTRATION_SIZE.height)throw Error("Verified illustration geometry differs. Review it in the library.");
      const photoSignal=processIllustrationSignal(illustration,asset.contentHash,focus);
      if(!photoSignal)throw Error("Illustration focus could not be bound to the verified image.");
      if(!creationAlive.current||formEditEpoch.current!==epoch||ctx&&!ctx.isCurrent())throw Error("Draft changed. The reviewed illustration is in the image library, but was not applied.");
      update(key,{layout:"photo",image:asset,fit:"contain",pendingImage:null,presentation:illustration.topology&&photoEditorialEligible("landscape-feature-v2",{aspect,narrated,captions,music:!!music||!!pendingMusic,layout:"photo",headline:row.headline,fit:"contain",image:asset})?"landscape-feature-v2":"landscape-detail-v1",photoSignal,imageBusy:false});
    }catch(err){if(creationAlive.current&&(!ctx||ctx.isCurrent()))setError(err instanceof Error?err.message:"Illustration upload failed");}
    finally{if(creationAlive.current&&(!ctx||ctx.isCurrent()))update(key,{imageBusy:false});}
  }
  const focusInvalid=rows.some(row=>!!row.presentation&&!presentationEligible(row,row.presentation)||!!row.photoSignal&&(!signalEligible(row)||!row.image||!inspectPhotoSignalSource(row.photoSignal,row.image.contentHash,row.narration.trim().replace(/\s+/g," ")).ok));
  const captionProfileEligible=(hasEditorial||hasGuided)&&narrated&&captions&&aspect==="16:9"&&!music&&!pendingMusic;
  const captionAppearanceInvalid=!!captionAppearance&&!captionProfileEligible;
  const captionProfileInvalid=!!captionProfile&&!captionProfileEligible;
  const durationProfileEligible=!!edit&&narrated&&captions&&aspect==="16:9"&&!music&&!pendingMusic;
  const durationProfileInvalid=!!durationProfile&&!durationProfileEligible;
  // Exact current review input identity, local only (not an authority or persisted fingerprint).
  // No deferred finding or mutation is possible: this is recomputed from current fields.
  const editReview=reviewDraftEdits(topic,rows,narrated,JSON.stringify([topic,voice,aspect,captions,captionProfile,durationProfile,captionAppearance,rows.map(r=>[r.key,r.layout,r.headline,r.narration,r.durationMs,r.source,r.steps,r.bars,r.image?.assetId,r.image?.contentHash,r.imageBusy,r.fit,r.presentation,r.photoSignal])]),narrationReference,!!durationProfile);
  return <Card className="min-w-0 border-primary/25 bg-card/80 p-4 sm:p-5 gap-3">
    <div className="flex min-w-0 items-start gap-3">
      <Presentation className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden/>
      <div className="min-w-0 flex-1"><h3 className="font-semibold">{edit?"Edit a new version":"Authored local Slides"}</h3><p className="text-sm text-muted-foreground">{edit?"Change the content below, then save a new version. Your previous deck and its rendered video stay available.":"Create a portrait or landscape deck by hand, or start with rule-based Creative Director. Use your verified photos, process steps and supplied comparison values, optional measured local narration and original native score. $0 provider calls."}</p></div>
    </div>
    {!expanded?<div className="flex flex-wrap gap-2"><Button type="button" disabled={disabled} onClick={()=>{setDirectorInitiallyOpen(true);personal?.change(old=>({...old,director:{...old.director,open:true}}));setExpanded(true);}} aria-label="Open Creative Director">Direct my video</Button><Button type="button" variant="outline" disabled={disabled} onClick={()=>setExpanded(true)} aria-label="Build authored silent deck">Build authored silent deck</Button></div>:<>
      <p className="text-xs text-muted-foreground">{edit?"Changes are a draft until you save. Saving does not start a render. Review the new version with the native preview before approving export.":"Review your content before creating. Each slide is a single idea; preview the real moving slide before export. You can edit a new version later without losing previous exports."}</p>
      <label className="grid gap-1.5 text-sm">Deck title<input aria-label="Authored deck title" ref={deckTitleInput} className={inputClass} maxLength={120} value={topic} onChange={e=>setTopic(e.target.value)} disabled={saving}/></label>
      <label className="grid gap-1.5 text-sm">Canvas format<select aria-label="Authored deck aspect ratio" className={inputClass} value={aspect} disabled={saving||hasFocus} onChange={e=>setAspect(e.target.value==="16:9"?"16:9":"9:16")}><option value="9:16">Portrait · 9:16 · 1080 × 1920</option><option value="16:9">Landscape · 16:9 · 1920 × 1080</option></select><span className="text-xs text-muted-foreground">Layouts reflow to the selected canvas. The format is fixed for this saved version.{hasFocus?" Turn off selected visual treatments before changing canvas or narration.":""}</span></label>
      <label className="grid gap-1.5 text-sm">Narration<select aria-label="Authored deck voice" className={inputClass} value={voice} disabled={saving||hasFocus||!!edit&&!isAuthoredNarratedDeck(edit.deck)} onChange={e=>{const next=e.target.value as LocalVoice|"";setVoice(next);if(edit)return;if(!next)setMusic(null);setRows(current=>{if(!next){return current.map(row=>({...row,durationMs:Math.min(8000,row.durationMs)}));}const expanded=[...current];while(expanded.length<8)expanded.push(newRow(nextKey+expanded.length,"statement"));return expanded.map(row=>({...row,durationMs:Math.max(8000,row.durationMs)}));});setNextKey(k=>k+20);}}>{(!edit||!isAuthoredNarratedDeck(edit.deck))&&<option value="">Silent visual deck</option>}<option value="piper:en_US-joe-medium">Joe · local Piper</option>{DIRECT_VOICES.filter(v=>v.provider==="kokoro").map(v=><option key={v.voiceId} value={v.voiceId}>{v.name} · local Kokoro{v.voiceId!=="kokoro:am_michael"?` · ${v.locale}`:""}</option>)}{DIRECT_VOICES.filter(v=>v.provider==="piper"&&!v.classicNarration).map(v=><option key={v.voiceId} value={v.voiceId}>{v.name} · local Piper · {v.locale}{v.locale==="ar-JO"?" · general speech":""}</option>)}</select><span className="text-xs text-muted-foreground">{narrated?`8–10 slides, ${durationProfile?48:60}–90 seconds. Narration is generated locally after saving with the selected installed model; missing models refuse. Listen and approve before full export; speech must fit each slide.`:"3–7 slides, up to 30 seconds. Silent by default."}</span></label>
      {(durationProfileEligible||durationProfile)&&<label className="flex items-start gap-3 rounded-lg border border-border bg-background/50 p-3 text-sm"><input type="checkbox" aria-label="Short narrated timing" className="mt-1 accent-primary" disabled={saving||!durationProfileEligible&&!durationProfile} checked={!!durationProfile} onChange={e=>{formEditEpoch.current++;setDurationProfile(e.target.checked?SHORT_NARRATED_DURATION_PROFILE:null);}}/><span><strong className="block">Short narrated timing</strong><span className="block text-xs text-muted-foreground">Allow 48–90 seconds, preserving 6–12s per slide. Applies to this new captioned landscape version without music. {durationProfileInvalid?"Turn off short timing or restore landscape, captions and no music before saving.":"Use measured speech to decide how much time each slide needs."}</span></span></label>}
      {narrated&&<label className="flex items-start gap-3 rounded-lg border border-border bg-background/50 p-3 text-sm"><input type="checkbox" aria-label="Burn measured captions" className="mt-1 accent-primary" disabled={saving} checked={captions} onChange={e=>setCaptions(e.target.checked)}/><span><strong className="block">Burn measured captions</strong><span className="block text-xs text-muted-foreground">Use the exact spoken script and measured sentence timing. The words are proportionally split into readable cues; they are not word-level timestamps. The layout reserves a caption-safe band. Saving creates a new version; unchanged approved narration can be reused.</span></span></label>}
      {(captionProfileEligible||captionAppearance)&&<label className="flex items-start gap-3 rounded-lg border border-border bg-background/50 p-3 text-sm"><input type="checkbox" aria-label="Cinematic dark captions" className="mt-1 accent-primary" disabled={saving} checked={!!captionAppearance} onChange={e=>setCaptionAppearance(e.target.checked?CINEMATIC_CAPTION_APPEARANCE:null)}/><span><strong className="block">Cinematic dark captions</strong><span className="block text-xs text-muted-foreground">A dark, unobtrusive caption band with the same measured words and timing. {captionAppearanceInvalid?"Turn off this appearance or restore captioned landscape editorial or guided Slides without music.":""}</span></span></label>}
      {(captionProfileEligible||captionProfile)&&<label className="flex items-start gap-3 rounded-lg border border-border bg-background/50 p-3 text-sm"><input type="checkbox" aria-label="Balanced caption pacing" className="mt-1 accent-primary" disabled={saving} checked={!!captionProfile} onChange={e=>setCaptionProfile(e.target.checked?"balanced-readable-v1":null)}/><span><strong className="block">Balanced caption pacing (recommended)</strong><span className="block text-xs text-muted-foreground">Keeps every spoken word, avoids flashing fragments and preserves measured sentence timing. If speech is too dense, revise it before approval. {captionProfileInvalid?"Turn off this profile or restore captioned editorial or guided Slides without music.":""}</span></span></label>}
      {warningNeedsReview&&personal?.phase==="saved"&&<div className="rounded-lg border border-amber-400/30 p-3 text-sm"><p>Review changed draft references. Unavailable images must be chosen again and unavailable music stays off.</p><Button type="button" size="sm" variant="outline" onClick={reviewRemoved}>{removedRowKeys.length||removedMusic?"Clear unavailable choices":"Use these reviewed choices"}</Button></div>}
      {pendingMusic&&<div className="text-sm text-muted-foreground">A previous soundtrack was saved. Choose a current approved track again, or <Button type="button" size="sm" variant="outline" onClick={()=>{setPendingMusic(null);setMusic(null);persist("pendingMusic",null);}}>Keep music off</Button>.</div>}
      {narrated&&<div className="min-w-0 rounded-xl border border-border bg-background/40 p-3 space-y-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-semibold">Original background music</p><p className="text-xs text-muted-foreground">Off unless you choose it. Use an approved native original V3 track; audition the actual voice-and-score mix after saving.</p></div><Button type="button" variant="outline" size="sm" onClick={()=>{if(!musicExpanded)void loadTracks();setMusicExpanded(v=>!v);}}>{musicExpanded?"Hide music options":"Choose music"}</Button></div>{musicExpanded&&<><div className="flex gap-2 flex-wrap"><Button type="button" variant="outline" size="sm" disabled={tracksLoading} onClick={()=>void loadTracks()}>Refresh approved tracks</Button><a className="text-xs text-primary underline self-center" href="/#/music" target="_blank" rel="noreferrer">Open Music Workshop</a></div>{tracksError&&<p role="alert" className="text-xs text-red-300">{tracksError}</p>}<label className="grid gap-1 text-xs">Original score<select aria-label="Authored original music track" className={inputClass} disabled={saving||tracksLoading} value={music?.trackId??""} onChange={e=>{setPendingMusic(null);const trackId=e.target.value;setMusic(trackId?{trackId,gain:.12,fadeInSec:2,fadeOutSec:3,duckIntensity:"standard"}:null);}}><option value="">Off · narration only</option>{music&&!tracks.some(t=>t.id===music.trackId)&&<option value={music.trackId}>Previously selected · verify availability</option>}{tracks.map(t=><option key={t.id} value={t.id} disabled={t.durationSec*1000<totalMs}>{t.name} · {t.durationSec}s{t.durationSec*1000<totalMs?" (too short)":""}</option>)}</select></label>{music&&<>{tracks.find(t=>t.id===music.trackId)&&<audio controls preload="none" aria-label="Original score audition" src={tracks.find(t=>t.id===music.trackId)?.previewUrl} className="w-full"/>}<div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs">Bed gain · {Math.round(music.gain*100)}%<input className="w-full accent-primary" type="range" aria-label="Authored music gain" min=".01" max=".30" step=".01" value={music.gain} disabled={saving} onChange={e=>setMusic({...music,gain:Number(e.target.value)})}/></label><label className="grid gap-1 text-xs">Voice ducking<select aria-label="Authored music ducking" className={inputClass} disabled={saving} value={music.duckIntensity} onChange={e=>setMusic({...music,duckIntensity:e.target.value as AuthoredSlideMusicControls["duckIntensity"]})}>{["off","subtle","standard","strong"].map(v=><option key={v}>{v}</option>)}</select></label><label className="grid gap-1 text-xs">Fade in (seconds)<input type="number" aria-label="Authored music fade in" className={inputClass} min="0" max="10" step="1" value={music.fadeInSec} onChange={e=>setMusic({...music,fadeInSec:Number(e.target.value)})}/></label><label className="grid gap-1 text-xs">Fade out (seconds)<input type="number" aria-label="Authored music fade out" className={inputClass} min="0" max="10" step="1" value={music.fadeOutSec} onChange={e=>setMusic({...music,fadeOutSec:Number(e.target.value)})}/></label></div></>}</>}</div>}
      {(!edit||narrated)&&<AuthoredSlidesDirection revision={edit?{videoId:edit.videoId,expectedFingerprint:edit.deck.fingerprint}:null} initialOpen={directorInitiallyOpen} topic={topic} aspect={aspect} narrated={narrated} disabled={saving||anyImageBusy||hasFocus||disabled} initialScript={edit?draftFromDeck(edit.deck).map(r=>r.narration).filter(Boolean).join(" "):""} captureFormEpoch={captureFormEpoch} onApply={applyDirection}/>}
      <AuthoredSlidesSequence rows={rows} narrated={narrated} shortDuration={!!durationProfile} disabled={saving||anyImageBusy||disabled} onJump={focusSequenceRow} onDuplicate={duplicateSlide} notice={sequenceNotice} review={draftReview} editReview={editReview} onCorrect={focusReviewField} onTitle={focusDeckTitle}/>
      <div className="grid gap-3" aria-label="Authored slide rows">
        {rows.map((row,i)=>{const illustration=illustrationFor(row);return <div key={row.key} ref={node=>{if(node)rowEditors.current.set(row.key,node);else rowEditors.current.delete(row.key);}} className="min-w-0 rounded-xl border border-border bg-background/40 p-3 sm:p-4 space-y-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><p className="font-medium text-sm">Slide {i+1} · {layoutNames[row.layout]}</p><div className="flex flex-wrap gap-1"><Button type="button" variant="outline" size="icon" aria-label={`Move slide ${i+1} up`} disabled={!canMove(i,-1)} onClick={()=>move(i,-1)}><ArrowUp className="h-4 w-4" aria-hidden/></Button><Button type="button" variant="outline" size="icon" aria-label={`Move slide ${i+1} down`} disabled={!canMove(i,1)} onClick={()=>move(i,1)}><ArrowDown className="h-4 w-4" aria-hidden/></Button>{i>0&&rows.length>(narrated?8:3)&&<Button type="button" variant="ghost" size="sm" disabled={saving||anyImageBusy} aria-label={`Remove slide ${i+1}`} onClick={()=>removeSlide(row.key)}><Trash2 className="h-4 w-4" aria-hidden/>Remove</Button>}</div></div>
          <div className="grid gap-3 sm:grid-cols-2"><label className="grid gap-1 text-xs">Slide design<select className={inputClass} aria-label={`Slide ${i+1} design`} data-review-focus="layout" disabled={saving||row.imageBusy} value={row.layout} onChange={e=>{const layout=e.target.value as Layout;update(row.key,{layout,...(layout!=="photo"&&layout!=="steps"?{image:null,fit:"contain" as const}:{})});}}>{Object.entries(layoutNames).filter(([id])=>i!==0||id==="statement"||id==="photo").map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
          <label className="grid gap-1 text-xs">On-screen duration<select className={inputClass} aria-label={`Slide ${i+1} duration seconds`} data-review-focus="duration" disabled={saving} value={row.durationMs/1000} onChange={e=>update(row.key,{durationMs:Number(e.target.value)*1000})}>{(narrated?[6,7,8,9,10,11,12]:[2,3,4,5,6,7,8]).map(n=><option key={n} value={n}>{n} seconds</option>)}</select></label></div>
          <label className="grid gap-1 text-xs">Headline<input ref={node=>{if(!node){headlineInputs.current.delete(row.key);return;}headlineInputs.current.set(row.key,node);if(pendingSequenceFocus.current===row.key){pendingSequenceFocus.current=null;focusSequenceRow(row.key);}}} aria-label={`Slide ${i+1} headline`} className={inputClass} maxLength={80} value={row.headline} onChange={e=>update(row.key,{headline:e.target.value})} disabled={saving} /></label>
          {narrated&&<label className="grid gap-1 text-xs">Spoken narration<textarea aria-label={`Slide ${i+1} narration`} data-review-focus="narration" className={inputClass} rows={3} maxLength={250} value={row.narration} disabled={saving} onChange={e=>update(row.key,{narration:e.target.value})}/><span className="text-xs text-muted-foreground">Write what the narrator should say in {row.durationMs/1000} seconds.</span></label>}
          {row.layout==="steps"&&<div className="grid gap-2"><p className="text-xs text-muted-foreground">Numbered diagram steps in reading order.</p>{row.steps.map((step,j)=><div key={j} className="flex min-w-0 items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs">Step {j+1}<input aria-label={`Slide ${i+1} step ${j+1}`} data-review-focus={`step:${j}`} className={inputClass} maxLength={32} value={step} disabled={saving} onChange={e=>update(row.key,{steps:row.steps.map((x,k)=>k===j?e.target.value:x)})}/></label><Button type="button" size="icon" variant="ghost" aria-label={`Slide ${i+1} remove step ${j+1}`} disabled={saving||row.steps.length<=2} onClick={()=>update(row.key,{steps:row.steps.filter((_,k)=>k!==j)})}><Trash2 className="h-4 w-4"/></Button></div>)}<Button type="button" variant="outline" size="sm" aria-label={`Slide ${i+1} add step`} disabled={saving||row.steps.length>=4} onClick={()=>update(row.key,{steps:[...row.steps,""]})}>Add step</Button></div>}
          {bookendChoices.some(choice=>choice.targetKey===row.key)&&<div className="space-y-2 rounded-lg border border-primary/30 p-3 text-xs" aria-label={`Slide ${i+1} visual bookend suggestions`}>
            <p className="font-medium">Director suggestion: {i===0?"open with concrete evidence":"end with a visual takeaway"}</p>
            <p className="text-muted-foreground">Review an existing source photo or a source-literal recap. No words, timing or image rights are approved by this suggestion.</p>
            {bookendChoices.filter(choice=>choice.targetKey===row.key).map(choice=><AuthoredBookendChoice key={choice.id} choice={choice} index={i+1} disabled={saving||disabled} onApply={()=>chooseBookend(choice.id)}/>)}
          </div>}
          {i>0&&row.layout==="statement"&&!row.presentation&&!row.image&&!row.pendingImage&&!hasDiagramFocus&&narrated&&captions&&aspect==="16:9"&&!music&&!pendingMusic&&row.headline.trim().length>0&&row.headline.trim().length<=44&&(()=>{const suggestion=suggestExplicitGuidedSteps(row.narration,row.durationMs);return suggestion&&<div className="space-y-2 rounded-lg border border-primary/30 p-3 text-xs"><p className="font-medium">Director suggestion: explain the ordered process visually</p><p className="text-muted-foreground">Your source explicitly describes these steps: {suggestion.join(" → ")}. Keep the spoken text unchanged; the animation will use its measured sentence timing.</p><Button type="button" variant="outline" size="sm" disabled={saving||disabled||row.imageBusy} aria-label={`Use guided process suggestion for slide ${i+1}`} onClick={()=>update(row.key,{layout:"steps",steps:suggestion,presentation:"guided-flow-v1"})}>Use source steps</Button></div>;})()}
          {i>0&&illustration&&<AuthoredProcessIllustrationChoice key={JSON.stringify([row.key,row.headline,illustration.source,illustration.durationMs])} illustration={illustration} index={i+1} disabled={saving||!!disabled||anyImageBusy} onApply={(creator,focus)=>void applyIllustration(row.key,illustration,creator,focus)}/>}
          {(row.layout==="steps"&&!row.image&&!row.pendingImage&&narrated&&aspect==="16:9"&&captions||row.presentation==="guided-flow-v1")&&<div className="rounded-lg border border-border p-3 space-y-2 text-xs">
            <p className="font-medium">Guided process animation</p>
            <p className="text-muted-foreground">Highlight each step as its own measured narration sentence plays. The preview and final export use the same approved audio clock, never estimated word timing.</p>
            <label className="flex gap-2 items-start"><input type="checkbox" aria-label={`Slide ${i+1} guided process`} checked={row.presentation==="guided-flow-v1"} disabled={saving||row.imageBusy||!guidedEligible(row)&&row.presentation!=="guided-flow-v1"} onChange={e=>update(row.key,{presentation:e.target.checked?"guided-flow-v1":undefined})}/><span>Use guided process</span></label>
            {!guidedEligible(row)&&<p className="text-amber-700 dark:text-amber-300">{(()=>{const review=guidedSource(row);return review.ok?"Use captioned landscape narration without music or slide image, and a concise title.":review.reason;})()}</p>}
            {row.presentation==="guided-flow-v1"&&guidedEligible(row)&&<p className="text-muted-foreground">Source matches; measured timing is checked after narration is generated, before approval.</p>}
          </div>}
          {(row.layout==="photo"||row.presentation)&&row.presentation!=="guided-flow-v1"&&<label className="grid gap-1 text-xs">Photo presentation<select className={inputClass} aria-label={`Slide ${i+1} photo presentation`} disabled={saving||row.imageBusy} value={row.presentation??"standard"} onChange={e=>{const role=e.target.value;update(row.key,{presentation:role==="diagram-focus-v1"||isAuthoredPhotoEditorialRole(role)?role:undefined});}}><option value="standard">Standard split</option><option value="portrait-feature-v2" disabled={!presentationEligible(row,"portrait-feature-v2")&&row.presentation!=="portrait-feature-v2"}>Premium feature · portrait evidence</option><option value="landscape-feature-v2" disabled={!presentationEligible(row,"landscape-feature-v2")&&row.presentation!=="landscape-feature-v2"}>Premium feature · landscape evidence</option><option value="diagram-focus-v1" disabled={!presentationEligible(row,"diagram-focus-v1")&&row.presentation!=="diagram-focus-v1"}>Diagram focus · larger contained image</option><option value="portrait-detail-v1" disabled={!presentationEligible(row,"portrait-detail-v1")&&row.presentation!=="portrait-detail-v1"}>Portrait detail · tall image left</option><option value="landscape-detail-v1" disabled={!presentationEligible(row,"landscape-detail-v1")&&row.presentation!=="landscape-detail-v1"}>Landscape detail · larger image below title</option></select><span className="text-muted-foreground">Premium features use a dark visual stage and large left-aligned headline, only with measured captions. Diagram focus is silent-only. Editorial photo roles use contain fit, verified portrait or landscape image, concise title (44 characters), landscape output, and silent or captioned local narration without music. Actual render preview is available after saving.</span>{isAuthoredPhotoEditorialRole(row.presentation)&&<span aria-label="Editorial layout sketch" className={`grid gap-1 rounded border border-border bg-background/40 p-2 ${row.presentation==="portrait-detail-v1"||isPhotoFeatureRole(row.presentation)?"grid-cols-[1fr_1fr]":"grid-cols-1"}`}>{isPhotoFeatureRole(row.presentation)?<><span className="self-center text-center">Title</span><span className="grid min-h-12 place-items-center rounded bg-muted text-muted-foreground">Evidence</span></>:row.presentation==="portrait-detail-v1"?<><span className="grid min-h-12 place-items-center rounded bg-muted text-muted-foreground">Tall image</span><span className="self-center text-center">Title</span></>:<><span className="text-center">Title</span><span className="grid min-h-10 place-items-center rounded bg-muted text-muted-foreground">Large image</span></>}</span>}{row.presentation&&!presentationEligible(row,row.presentation)&&<span role="alert" className="text-amber-700">{row.presentation==="diagram-focus-v1"?"Review the current image and title or explicitly turn off diagram focus before saving.":"Review image, aspect, captions and music or explicitly turn off editorial photo presentation before saving."}</span>}</label>}
          {row.layout==="photo"&&!row.presentation&&row.image&&!row.pendingImage&&!row.imageBusy&&(()=>{const role=(["portrait-feature-v2","landscape-feature-v2","portrait-detail-v1","landscape-detail-v1"] as const).find(r=>presentationEligible(row,r));if(!role)return null;return <div className="space-y-2 rounded-lg border border-primary/30 p-3 text-xs"><p className="font-medium">Director suggestion: make the photo the visual evidence</p><p className="text-muted-foreground">{role==="portrait-feature-v2"||role==="landscape-feature-v2"?"Use a premium dark evidence-led composition with a strong left-aligned headline.":role==="portrait-detail-v1"?"Use the tall photo beside the headline.":"Use a larger contained photo below the headline."} Based on the selected image dimensions and current format; the creator still judges relevance. No crop, narration change or new image search.</p><Button type="button" variant="outline" size="sm" disabled={saving||disabled} aria-label={`Use recommended photo layout for slide ${i+1}`} onClick={()=>update(row.key,{presentation:role})}>Use recommended photo layout</Button></div>;})()}
          {(row.layout==="photo"||row.layout==="steps")&&row.presentation!=="guided-flow-v1"&&<div data-review-focus="image" className="min-w-0">{row.pendingImage&&!row.image&&<p className="text-xs text-muted-foreground">Previous image choice requires review. Select it again or <Button type="button" size="sm" variant="outline" onClick={()=>update(row.key,{pendingImage:null})}>Clear previous image</Button>.</p>}<AuthoredSlidesImagePicker index={i+1} asset={row.image} fit={row.fit} disabled={saving} onSelect={image=>update(row.key,{image,fit:"contain",pendingImage:null})} onFit={fit=>update(row.key,{fit})} onBusy={imageBusy=>update(row.key,{imageBusy})} /></div>}
          {signalEligible(row)&&row.image?<AuthoredPhotoSignalEditor key={row.image.contentHash} asset={row.image} narration={row.narration.trim().replace(/\s+/g," ")} selection={row.photoSignal} disabled={saving||!!disabled||row.imageBusy} index={i+1} onApply={photoSignal=>update(row.key,{photoSignal})} onClear={()=>update(row.key,{photoSignal:undefined})}/>:row.photoSignal&&<div role="alert" className="rounded border border-amber-400/30 p-2 text-xs">Restore the original captioned editorial photo or remove its highlight before saving.<Button type="button" size="sm" variant="ghost" disabled={saving||row.imageBusy} onClick={()=>update(row.key,{photoSignal:undefined})}>Remove highlight</Button></div>}
          {row.layout==="bars"&&<div className="grid gap-2"><p className="text-xs text-muted-foreground">Use your own positive numeric values on the same scale. These are creator-entered, not verified measurements.</p>{row.bars.map((bar,j)=><div key={j} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,.65fr)_auto] items-end gap-2"><label className="grid min-w-0 gap-1 text-xs">Label {j+1}<input aria-label={`Slide ${i+1} bar ${j+1} label`} data-review-focus={`bar-label:${j}`} className={inputClass} maxLength={28} disabled={saving} value={bar.label} onChange={e=>update(row.key,{bars:row.bars.map((b,k)=>k===j?{...b,label:e.target.value}:b)})}/></label><label className="grid min-w-0 gap-1 text-xs">Value {j+1}<input type="number" min="0.01" step="any" aria-label={`Slide ${i+1} bar ${j+1} value`} data-review-focus={`bar-value:${j}`} className={inputClass} disabled={saving} value={bar.value} onChange={e=>update(row.key,{bars:row.bars.map((b,k)=>k===j?{...b,value:e.target.value}:b)})}/></label><Button type="button" size="icon" variant="ghost" aria-label={`Slide ${i+1} remove bar ${j+1}`} disabled={saving||row.bars.length<=2} onClick={()=>update(row.key,{bars:row.bars.filter((_,k)=>k!==j)})}><Trash2 className="h-4 w-4"/></Button></div>)}<Button type="button" size="sm" variant="outline" aria-label={`Slide ${i+1} add bar`} disabled={saving||row.bars.length>=4} onClick={()=>update(row.key,{bars:[...row.bars,{label:"",value:""}]})}>Add value</Button><label className="grid gap-1 text-xs">Source note (optional)<input aria-label={`Slide ${i+1} comparison source note`} data-review-focus="source" maxLength={80} className={inputClass} value={row.source} disabled={saving} onChange={e=>update(row.key,{source:e.target.value})}/></label></div>}
        </div>;})}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{rows.length} slides · {totalMs/1000}s total · {aspect==="16:9"?"1920 × 1080":"1080 × 1920"} · 30 fps</p><Button type="button" size="sm" variant="outline" aria-label="Add authored slide" disabled={saving||anyImageBusy||rows.length>=(narrated?10:7)} onClick={()=>{setRows(current=>[...current,{...newRow(nextKey,"statement"),durationMs:narrated?8000:3000}]);setNextKey(k=>k+1);setSequenceNotice("Blank slide added. Review its content before saving.");}}><Plus className="h-4 w-4" aria-hidden/>Add slide</Button></div>
      {error&&<p role="alert" className="rounded-lg border border-red-500/25 bg-red-500/5 p-2 text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2 items-center">{draftReview.blocked&&<p className="w-full text-xs text-amber-800 dark:text-amber-300">Resolve draft checks in Sequence &amp; timing before saving.</p>}{edit&&unchanged&&<p className="w-full text-xs text-muted-foreground">Make a change before saving a new version.</p>}<Button type="button" className="bg-brand-gradient" disabled={saving||disabled||anyImageBusy||draftReview.blocked||focusInvalid||captionProfileInvalid||durationProfileInvalid||captionAppearanceInvalid||unchanged||pendingMedia||draftBlocked} aria-label={edit?"Save new deck version":narrated?"Create authored narrated deck":"Create authored silent deck"} onClick={()=>void create()}>{saving?<Loader2 className="h-4 w-4 animate-spin" aria-hidden/>:<Presentation className="h-4 w-4" aria-hidden/>}{edit?"Save new version":narrated?"Create narrated deck":"Create authored silent deck"}</Button>{edit&&<Button type="button" variant="outline" disabled={saving||anyImageBusy} onClick={onCancel}>Discard draft</Button>}</div>
    </>}
  </Card>;
}

export function AuthoredSlidesWorkspace({video,onClose,onChanged,onOpenVersion}:{video:VideoDTO;onClose:()=>void;onChanged:(video:VideoDTO)=>void;onOpenVersion:(id:string)=>void}){
  const [review,setReview]=useState<AuthoredSlidesState|null>(null);
  const [reviewSettled,setReviewSettled]=useState(false);
  const [lineage,setLineage]=useState<AuthoredSlidesLineageState|null>(null);
  const [editing,setEditing]=useState(false);
  const [pacingEdit,setPacingEdit]=useState<MeasuredPacingProposal|undefined>();
  const [historyError,setHistoryError]=useState<string|null>(null);
  // The detail DTO already identifies the saved version. Do not make an
  // extra history-route cold start block the ordinary review/export controls.
  // The server independently checks current lineage on every mutation.
  const current=lineage?lineage.currentId===video.id:video.authoredSlideLineage?.current===true;
  const version=lineage?.versions.find(v=>v.videoId===video.id)??video.authoredSlideLineage;
  const [selected,setSelected]=useState(0);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [mode,setMode]=useState<"preview"|"final">(video.hasVideo?"final":"preview");
  const [cancelRequested,setCancelRequested]=useState(false);
  const deck=review?.deck??video.authoredSlideDeck;
  const narrated=!!deck&&isAuthoredNarratedDeck(deck);
  const scored=deck?.version===6;
  const captioned=!!deck&&isAuthoredCaptionedDeck(deck);
  const [narrationState,setNarrationState]=useState<AuthoredSlidesNarrationState|null>(null);
  const narrationActive=Boolean(narrationState?.job&&["pending","queued","running","leased"].includes(narrationState.job.status));
  const [musicState,setMusicState]=useState<AuthoredSlideMusicState|null>(null);
  const musicActive=Boolean(musicState?.job&&["pending","queued","running","leased"].includes(musicState.job.status));
  const active=musicActive||narrationActive||Boolean(review?.job&&["pending","queued","running","leased"].includes(review.job.status));
  const busy=pending||active;
  useEffect(()=>{
    let alive=true;
    const refresh=()=>{void requestJson<AuthoredSlidesState>(`/api/videos/${video.id}/authored-slides`).then(value=>{if(alive){setReview(value);setReviewSettled(true);}}).catch(err=>{if(alive){setError(err instanceof Error?err.message:String(err));setReviewSettled(true);}});};
    refresh();const timer=busy?setInterval(refresh,1800):null;return()=>{alive=false;if(timer!==null)clearInterval(timer);};
  },[video.id,busy]);
  useEffect(()=>{
    // Prioritize the actual selected media status before loading version
    // history; avoid two cold route compiles competing on slow local boxes.
    if(!reviewSettled||busy)return;
    let alive=true;
    function refreshHistory(){void requestJson<AuthoredSlidesLineageState>(`/api/videos/${video.id}/authored-slides/revisions`).then(value=>{if(alive){setLineage(value);setHistoryError(null);}}).catch(e=>{if(alive)setHistoryError(e instanceof Error?e.message:String(e));});}
    refreshHistory();window.addEventListener("focus",refreshHistory);
    return()=>{alive=false;window.removeEventListener("focus",refreshHistory);};
  },[video.id,busy,reviewSettled]);
  useEffect(()=>{
    if(!narrated)return;
    let alive=true;
    const refresh=()=>{void requestJson<AuthoredSlidesNarrationState>(`/api/videos/${video.id}/authored-slides/narration`).then(value=>{if(alive)setNarrationState(value);}).catch(err=>{if(alive)setError(err instanceof Error?err.message:String(err));});};
    refresh();const timer=narrationActive?setInterval(refresh,1800):null;return()=>{alive=false;if(timer!==null)clearInterval(timer);};
  },[video.id,narrated,narrationActive]);
  async function handleNarration(action:"generate"|"approve"|"retime"){
    if(!deck||!current||editing||busy)return;
    setPending(true);setError(null);setCancelRequested(false);
    try{
      const result=await requestJson<{video?:VideoDTO}>(`/api/videos/${video.id}/authored-slides/narration`,{method:"POST",body:JSON.stringify({action,expectedFingerprint:deck.fingerprint,...(action==="approve"?{expectedNarrationFingerprint:narrationState?.narration?.fingerprint}:action==="retime"?{expectedTakeFingerprint:narrationState?.retimeRequired?.fingerprint}:{})})});
      if(action==="retime"&&result.video){onChanged(result.video);onOpenVersion(result.video.id);return;}
      setNarrationState(await requestJson(`/api/videos/${video.id}/authored-slides/narration`));
    }catch(err){setError(err instanceof Error?err.message:String(err));}finally{setPending(false);}
  }
  useEffect(()=>{
    if(!scored)return;let alive=true;
    const refresh=()=>{void requestJson<AuthoredSlideMusicState>(`/api/videos/${video.id}/authored-slides/music`).then(value=>{if(alive)setMusicState(value);}).catch(err=>{if(alive)setError(err instanceof Error?err.message:String(err));});};
    refresh();const timer=musicActive?setInterval(refresh,1800):null;return()=>{alive=false;if(timer!==null)clearInterval(timer);};
  },[video.id,scored,musicActive]);
  async function handleMusic(action:"prepare"|"approve"){
    if(!deck||!current||editing||busy)return;setPending(true);setError(null);setCancelRequested(false);
    try{await requestJson(`/api/videos/${video.id}/authored-slides/music`,{method:"POST",body:JSON.stringify({action,expectedFingerprint:deck.fingerprint,...(action==="approve"?{expectedMixFingerprint:musicState?.mix?.fingerprint}:{})})});setMusicState(await requestJson<AuthoredSlideMusicState>(`/api/videos/${video.id}/authored-slides/music`));}
    catch(err){setError(err instanceof Error?err.message:String(err));}finally{setPending(false);}
  }
  async function start(action:"preview"|"final"){
    if(!deck||!review||!current||editing||((action==="final"&&narrated||captioned)&&!narrationState?.narration?.approved)||(action==="final"&&scored&&!musicState?.mix?.approved))return;
    setPending(true);setError(null);setMode(action);setCancelRequested(false);
    try{
      if(action==="preview")await requestJson(`/api/videos/${video.id}/authored-slides`,{method:"POST",body:JSON.stringify({action:"preview",sceneRef:deck.rows[selected].sceneRef,expectedFingerprint:deck.fingerprint})});
      else await requestJson(`/api/videos/${video.id}/render`,{method:"POST",body:JSON.stringify({mode:"slides",expectedFingerprint:deck.fingerprint,music:scored,subtitles:captioned})});
      setReview(await requestJson<AuthoredSlidesState>(`/api/videos/${video.id}/authored-slides`));
    }catch(err){setError(err instanceof Error?err.message:String(err));}finally{setPending(false);}
  }
  async function cancel(){
    setPending(true);setError(null);
    try{await requestJson(`/api/videos/${video.id}/cancel`,{method:"POST",body:"{}"});setCancelRequested(true);setReview(await requestJson<AuthoredSlidesState>(`/api/videos/${video.id}/authored-slides`));if(narrationActive)setNarrationState(await requestJson<AuthoredSlidesNarrationState>(`/api/videos/${video.id}/authored-slides/narration`));if(musicActive)setMusicState(await requestJson<AuthoredSlideMusicState>(`/api/videos/${video.id}/authored-slides/music`));}
    catch(err){setError(err instanceof Error?err.message:String(err));}finally{setPending(false);}
  }
  if(!deck)return <div className="p-5 text-sm text-muted-foreground">Authored deck is unavailable.</div>;
  const pacingReady=reviewSettled&&current&&!busy&&!editing&&review?.deck.fingerprint===video.authoredSlideDeck?.fingerprint&&narrationState?.narration&&isAuthoredNarratedDeck(deck);
  const pacing=pacingReady&&narrationState?.narration&&isAuthoredNarratedDeck(deck)?proposeMeasuredPacing(deck,narrationState.narration,video.id):null;
  const shortPacing=pacingReady&&narrationState?.narration&&isAuthoredNarratedDeck(deck)&&shortDurationEligible(deck)&&!authoredDurationProfile(deck)?proposeMeasuredPacing(deck,narrationState.narration,video.id,true):null;
  const landscape=deck.version!==1&&deck.aspect==="16:9";
  const row=deck.rows[selected]??deck.rows[0];
  const boundImage="image" in row?row.image:null;
  const previewReady=review?.previewReadyIndices.includes(selected+1)??false;
  const mediaUrl=mode==="final"&&review?.finalReady?`/api/videos/${video.id}/mp4`:mode==="preview"&&previewReady?`/api/videos/${video.id}/mp4?variant=scene-preview&n=${selected+1}`:null;
  return <section aria-label="Authored local Slides workspace" className="mx-auto grid w-full min-w-0 max-w-6xl gap-4 p-3 sm:p-5">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-xs uppercase text-primary">Local Slides · {captioned?"Measured narration and captions":narrated?"Measured narration":"Silent visual deck"}</p><h2 className="break-words text-xl font-semibold">{video.title??video.topic}</h2><p className="text-xs text-muted-foreground">{deck.rows.length} authored slides · {deck.rows.reduce((sum,r)=>sum+r.durationMs,0)/1000}s · {landscape?"landscape 1920 × 1080":"portrait 1080 × 1920"} · 30 fps</p></div><Button variant="outline" type="button" onClick={onClose} disabled={editing}><ArrowLeft className="h-4 w-4" aria-hidden/>Projects</Button></div>
    <Card className="min-w-0 flex flex-row flex-wrap items-center justify-between gap-3 p-3 sm:p-4 border-primary/20">
      <div className="min-w-0 flex items-center gap-3"><div className="rounded-lg p-2 bg-primary/10 text-primary"><History className="h-5 w-5" aria-hidden/></div><div className="min-w-0"><p className="text-sm font-semibold">{version?`Version ${version.revision}`:"Version history"} {version&&<span className="ml-1 text-xs font-normal text-muted-foreground">{current?"· Current version":"· Previous version"}</span>}</p><p className="text-xs text-muted-foreground">{editing?"Editing a draft · saved output is unchanged":current?"Make changes without losing this version.":"Previous versions are read-only; choose the current version to edit."}</p></div></div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">{lineage&&<label className="grid min-w-0 max-w-full gap-1 text-xs">Versions<select aria-label="Deck version" className={inputClass} value={video.id} disabled={editing} onChange={e=>onOpenVersion(e.target.value)}>{lineage.versions.map(v=><option value={v.videoId} key={v.videoId}>Version {v.revision}{v.current?" · current":""}{v.hasVideo?" · rendered":""}</option>)}</select></label>}{current&&!editing&&<Button aria-label="Edit current deck" type="button" disabled={busy||!reviewSettled} onClick={()=>{setPacingEdit(undefined);setEditing(true);}}><Pencil className="h-4 w-4" aria-hidden/>Edit deck</Button>}</div>
      {historyError&&<p role="alert" className="w-full text-xs text-red-300">{historyError}</p>}
    </Card>
    {error&&<p role="alert" className="rounded-lg border border-red-500/25 bg-red-500/5 p-3 text-sm text-red-300">{error}</p>}
    {review?.job?.error&&<p role="alert" className="rounded-lg border border-red-500/25 p-3 text-sm text-red-300">{review.job.error}</p>}
    {narrated&&<Card className="min-w-0 gap-3 border-primary/25 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-semibold">Narration review</h3><p className="text-xs text-muted-foreground">Local voice · {DIRECT_VOICES.find(v=>v.voiceId===deck.voice)?.name??deck.voice} · measured speech with deliberate pauses. {scored?"Original music mix reviewed separately.":captioned?"Measured burned captions · no music.":"No music or burned captions in this version."}</p></div><span className="text-xs text-primary">{narrationState?.narration?.approved?(narrationState.narration.inheritedFromVideoId?"Approved · reused":"Approved"):narrationActive?"Generating…":"Approval required"}</span></div>{narrationState?.job?.error&&<p role="alert" className="text-sm text-red-300">{narrationState.job.error}</p>}{narrationState?.narration&&<><audio aria-label="Measured narration audition" controls preload="metadata" src={narrationState.narration.audioUrl} className="w-full min-w-0"/><div className="grid gap-1 sm:grid-cols-2">{narrationState.narration.rows.map((r,i)=><div key={r.sceneRef} className="rounded bg-background/50 p-2 text-xs text-muted-foreground">Slide {i+1}: {(r.speechSamples/48000).toFixed(2)}s speech · {(r.paddedSamples/48000).toFixed(2)}s padding</div>)}</div></>}<div className="flex flex-wrap gap-2"><Button type="button" aria-label="Generate local narration" disabled={busy||editing||!current||!narrationState||!!narrationState.narration||!!narrationState.retimeRequired} onClick={()=>void handleNarration("generate")}>Generate narration</Button>{narrationState?.narration&&!narrationState.narration.approved&&<Button type="button" variant="outline" aria-label="Approve measured narration" disabled={busy||editing||!current} onClick={()=>void handleNarration("approve")}>Approve listened narration</Button>}</div>{narrationState?.retimeRequired&&<div className="rounded border border-primary/35 p-3 space-y-2"><p className="text-sm">Your measured voice is preserved. Some slides need a longer clock before approval.</p>{narrationState.retimeRequired.rows.filter(r=>r.nextMs!==r.oldMs).map(r=><p key={r.sceneRef} className="text-xs">{r.sceneRef}: {r.oldMs/1000}s → {r.nextMs/1000}s (speech {(r.measuredMs/1000).toFixed(2)}s)</p>)}<Button type="button" disabled={busy||!current||editing} onClick={()=>void handleNarration("retime")}>Accept longer slots and reuse voice</Button></div>}<p className="text-xs text-muted-foreground">If speech does not fit its slide, edit the text or duration in a new version. No words will be cut or stretched.</p></Card>}
    {pacing&&<Card className="min-w-0 gap-3 border-primary/25 p-4" aria-label="Measured pacing recommendation">
      <h3 className="text-sm font-semibold">Director suggestion: tighten pacing</h3>
      <p className="text-xs text-muted-foreground">The measured take has {(pacing.originalPaddingSamples/48000).toFixed(1)}s of appended silence. Shorten only the scene holds: {pacing.originalMs/1000}s → {pacing.proposedMs/1000}s. The {Math.round(pacing.speechSamples/48000*10)/10}s of measured speech stays in the plan. The {pacing.durationProfile?48:60}s minimum remains.</p>
      <div className="grid gap-1 sm:grid-cols-2">{pacing.rows.filter(r=>r.originalMs!==r.proposedMs).map(r=><p key={r.sceneRef} className="text-xs text-muted-foreground">Slide {Number(r.sceneRef.slice(1))}: {r.originalMs/1000}s → {r.proposedMs/1000}s</p>)}</div>
      <p className="text-xs text-muted-foreground">This is a draft recommendation, not an edited audio take. Review and save the new version, then generate, listen to and approve its new narration. Nothing is cut or sped up; the original version stays available.</p>
      <Button type="button" variant="outline" aria-label="Review tighter measured pacing" onClick={()=>{setPacingEdit(pacing);setEditing(true);}}>Review tighter pacing</Button>
    </Card>}
    {shortPacing&&shortPacing.proposedMs<60000&&<Card className="min-w-0 gap-3 border-primary/25 p-4" aria-label="Short narrated pacing recommendation">
      <h3 className="text-sm font-semibold">Director suggestion: shorter format</h3>
      <p className="text-xs text-muted-foreground">Allow the new captioned landscape format without music. Measured speech fits the proposed {shortPacing.originalMs/1000}s → {shortPacing.proposedMs/1000}s scene sequence; appended silence falls from {(shortPacing.originalPaddingSamples/48000).toFixed(1)}s to {(shortPacing.proposedPaddingSamples/48000).toFixed(1)}s.</p>
      <div className="grid gap-1 sm:grid-cols-2">{shortPacing.rows.map(r=><p key={r.sceneRef} className="text-xs text-muted-foreground">Slide {Number(r.sceneRef.slice(1))}: {r.originalMs/1000}s → {r.proposedMs/1000}s</p>)}</div>
      <p className="text-xs text-muted-foreground">Review this new version before saving. The existing voice and video stay available; changed timing needs a new measured take and approval, not a silent audio edit.</p>
      <Button type="button" aria-label="Review shorter measured format" onClick={()=>{setPacingEdit(shortPacing);setEditing(true);}}>Review shorter format</Button>
    </Card>}
    {scored&&<Card className="min-w-0 gap-3 border-primary/25 p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-sm font-semibold">Original music mix review</h3><p className="text-xs text-muted-foreground">{deck.music.serverBoundTrack.name} · {Math.round(deck.music.gain*100)}% bed · {deck.music.duckIntensity} ducking · fades {deck.music.fadeInSec}s / {deck.music.fadeOutSec}s</p></div><span className="text-xs text-primary">{musicState?.mix?.approved?"Approved":musicActive?"Preparing…":"Approval required"}</span></div>{musicState?.job?.error&&<p role="alert" className="text-sm text-red-300">{musicState.job.error}</p>}{musicState?.mix&&<><audio aria-label="Exact mixed soundtrack audition" controls preload="metadata" src={musicState.mix.audioUrl} className="w-full min-w-0"/><p className="text-xs text-muted-foreground">Measured {musicState.mix.qc.integratedLUFS.toFixed(1)} LUFS · {musicState.mix.qc.truePeakDBTP.toFixed(1)} dBTP · {musicState.mix.qc.audioSamples/48000}s exact audio clock</p></>}<div className="flex flex-wrap gap-2"><Button type="button" aria-label="Prepare original music mix" disabled={busy||editing||!current||!narrationState?.narration?.approved||!musicState||!!musicState.mix} onClick={()=>void handleMusic("prepare")}>Prepare voice + music</Button>{musicState?.mix&&!musicState.mix.approved&&<Button type="button" variant="outline" aria-label="Approve original music mix" disabled={busy||editing||!current} onClick={()=>void handleMusic("approve")}>Approve listened mix</Button>}</div><p className="text-xs text-muted-foreground">The complete measured mix is auditioned before export. To change score, gain, fades or ducking, edit a new version. Previous exports remain available.</p></Card>}
    {captioned&&narrationState?.captions&&<Card className="min-w-0 gap-2 border-primary/20 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-sm">Measured caption review</h3><Button asChild variant="outline" size="sm"><a href={narrationState.captions.srtUrl} download="measured-captions.srt">Download SRT</a></Button></div><p className="text-xs text-muted-foreground">Measured sentence boundaries and proportional word timing. To correct words, edit the spoken script in a new version, then approve updated narration.</p><div className="max-h-60 overflow-y-auto rounded-lg border border-border divide-y divide-border">{narrationState.captions.cues.map((cue,i)=><div key={i} className="grid grid-cols-[minmax(0,6rem)_minmax(0,1fr)] gap-2 p-2 text-xs"><span className="text-muted-foreground">{(cue.startMs/1000).toFixed(2)}–{(cue.endMs/1000).toFixed(2)}s</span><span className="whitespace-pre-line break-words">{cue.text}</span></div>)}</div></Card>}
    <div className={landscape?"grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]":"grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"}>
      <Card className="grid min-w-0 self-start place-items-center gap-4 p-4 lg:sticky lg:top-4"><div className="flex w-full flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-sm">{editing?"Saved version preview":captioned?"Measured caption preview":narrated?"Visual-only slide preview":"Native slide preview"}</h3><span className="text-xs text-muted-foreground">{editing?"Draft changes aren't rendered yet":narrated&&mode==="preview"?(captioned?"Silent captioned preview · audition above":"Silent preview · listen to narration above"):"Actual renderer · no canvas approximation"}</span></div>
        {mediaUrl?<video aria-label={mode==="final"?"Completed authored deck video":"Actual selected slide preview"} key={mediaUrl} src={mediaUrl} controls playsInline muted={!narrated||mode==="preview"} preload="metadata" className={landscape?"aspect-video max-h-[65vh] lg:max-h-[52vh] w-full max-w-full rounded-lg bg-black object-contain":"max-h-[65vh] lg:max-h-[52vh] w-auto max-w-full rounded-lg bg-black"}/>:<div className="grid min-h-64 w-full place-items-center rounded-lg border border-dashed border-border p-5 text-center text-sm text-muted-foreground">{busy?"The native renderer is preparing the selected artifact.":"Render a slide preview to see the actual animated design."}</div>}
        <div className="flex flex-wrap justify-center gap-2"><Button variant="outline" type="button" disabled={busy||!review||!current||editing||(captioned&&!narrationState?.narration?.approved)} aria-label="Preview selected authored slide" onClick={()=>void start("preview")}>{busy&&mode==="preview"?<Loader2 className="h-4 w-4 animate-spin" aria-hidden/>:<Play className="h-4 w-4" aria-hidden/>}Preview slide {selected+1}</Button>{previewReady&&<Button variant="ghost" type="button" onClick={()=>setMode("preview")}>Watch slide</Button>}{review?.finalReady&&<Button variant="ghost" type="button" onClick={()=>setMode("final")}>Watch full deck</Button>}</div>
      </Card>
      {editing?<div className="min-w-0 order-first lg:order-none"><AuthoredSlidesCreate edit={{videoId:video.id,topic:video.topic,deck,pacing:pacingEdit}} disabled={!current||busy} onCancel={()=>{setPacingEdit(undefined);setEditing(false);}} onCreated={onChanged}/></div>:<Card className="min-w-0 gap-3 p-4"><h3 className="font-semibold text-sm">Authored deck</h3><p className="text-xs text-muted-foreground">Review the exact titles, structures and approved photo placements. Save edits as a new version; the current saved deck is unchanged.</p>
        <div className="grid gap-2" aria-label="Authored deck slide list">{deck.rows.map((r,i)=><button type="button" key={r.sceneRef} aria-pressed={selected===i} aria-label={`Select authored slide ${i+1}`} onClick={()=>{setSelected(i);setMode("preview");}} className={`min-h-12 min-w-0 rounded-lg border p-3 text-left ${selected===i?"border-primary bg-primary/10":"border-border bg-background/50 hover:border-primary/70"}`}><span className="block text-xs text-muted-foreground">{i+1} · {r.spec.layout} · {r.durationMs/1000}s{review?.previewReadyIndices.includes(i+1)?" · preview ready":""}</span><span className="block break-words font-medium text-sm">{r.spec.headline}</span></button>)}</div>
        {row&&<div className="min-w-0 rounded-lg bg-background/60 p-3 text-sm"><p className="font-medium break-words">{row.spec.headline}</p>{boundImage&&<div className="mt-2 space-y-1"><img src={`/api/media-assets/${encodeURIComponent(boundImage.assetId)}?authored=1`} alt="Approved source photo" className="max-h-36 w-full rounded bg-muted/50 object-contain"/><p className="break-words text-xs text-muted-foreground">{boundImage.fit==="contain"?"Fit whole photo":"Fill frame · center crop"} · {boundImage.width} × {boundImage.height} · {boundImage.licenseLabel}{boundImage.attributionText?` · ${boundImage.attributionText}`:""}</p>{boundImage.sourcePageUrl&&<a href={boundImage.sourcePageUrl} target="_blank" rel="noreferrer" className="break-all text-xs text-primary underline">Photo source</a>}</div>}{row.spec.layout==="steps"&&<ol className="mt-2 list-decimal pl-5 text-muted-foreground">{row.spec.steps.map(s=><li key={s.n} className="break-words">{s.label}</li>)}</ol>}{row.spec.layout==="bars"&&<ul className="mt-2 space-y-1 text-muted-foreground">{row.spec.bars.map((b,i)=><li key={i} className="flex min-w-0 justify-between gap-2"><span className="break-words">{b.label}</span><span>{b.valueText}</span></li>)}</ul>}{row.spec.layout==="bars"&&row.spec.source&&<p className="mt-2 break-words text-xs text-muted-foreground">{row.spec.source}</p>}</div>}
        <div className="rounded-lg border border-border/80 p-3 space-y-2"><p role="status" className="text-xs text-muted-foreground">{busy?(cancelRequested?"Cancellation requested — waiting for the worker.":review?.job?.label??"Rendering locally in the background…"):review?.finalReady?(narrated?"Full deck ready — measured local narration.":"Full deck ready — silent visual-only output."):(narrated?"Approve the measured narration before rendering the full deck.":"No external generation, voice, music or SFX; export the exact authored deck.")}</p><div className="flex flex-wrap gap-2"><Button type="button" aria-label={narrated?"Render authored narrated deck":"Render authored silent deck"} disabled={busy||!review||!current||review.finalReady||(narrated&&!narrationState?.narration?.approved)||(scored&&!musicState?.mix?.approved)} onClick={()=>void start("final")}>{busy&&mode==="final"?<Loader2 className="h-4 w-4 animate-spin" aria-hidden/>:<Presentation className="h-4 w-4" aria-hidden/>}Approve &amp; render</Button>{active&&<Button type="button" variant="outline" aria-label={musicActive?"Cancel original music mix":narrationActive?"Cancel local narration":"Cancel authored slide render"} disabled={pending||cancelRequested} onClick={()=>void cancel()}><X className="h-4 w-4" aria-hidden/>Cancel</Button>}{review?.finalReady&&<Button asChild variant="outline"><a href={`/api/videos/${video.id}/mp4`} download="authored-slides.mp4" aria-label="Download authored slide deck MP4"><Download className="h-4 w-4" aria-hidden/>Download MP4</a></Button>}</div></div>
      </Card>}
    </div>
  </section>;
}
