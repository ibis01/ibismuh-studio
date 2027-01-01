import type {CommonCreationInput,StudioBriefInput} from "./common-creation-draft-contract";
import type {PersonalSlideForm} from "./personal-creation-draft-contract";
function equal(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(!a||!b||typeof a!=="object"||typeof b!=="object"||Array.isArray(a)!==Array.isArray(b))return false;
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>;
 return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
}
function record(body:unknown):Record<string,unknown>|null{return body&&typeof body==="object"&&!Array.isArray(body)?body as Record<string,unknown>:null;}
function matchesFields(body:Record<string,unknown>,expected:Record<string,unknown>){return Object.entries(expected).every(([key,value])=>equal(body[key]??null,value??null));}
export function matchesCommonSubmission(raw:unknown,draft:CommonCreationInput,lane:string|null|undefined,batch:boolean){
 const body=record(raw);if(!body)return false;
 const common={topic:draft.topic.trim(),niche:draft.niche.trim(),tone:draft.tone,length:draft.length,voice:draft.voice,ttsSpeed:draft.speed,thumbStyle:draft.thumbStyle,channelId:draft.channelId==="none"?null:draft.channelId,characterId:draft.characterId==="none"?null:draft.characterId,format:draft.format,renderMode:draft.renderMode,lane};
 if(!matchesFields({...body,topic:typeof body.topic==="string"?body.topic.trim():body.topic,niche:typeof body.niche==="string"?body.niche.trim():body.niche},common))return false;
 if(batch)return body.count===draft.batchCount;
 const m=draft.music,p=draft.motion,t=draft.transition;
 const clamp=(n:number|null,min:number,max:number)=>n===null?null:Math.min(max,Math.max(min,n));
 return matchesFields(body,{script:draft.useOwnScript&&draft.customScript.trim()?draft.customScript:null,approved:draft.useOwnScript&&draft.customScript.trim()?true:null,musicEnabled:m.enabled,musicTrackId:m.trackId,musicVolume:clamp(m.volume,0,1),musicFadeIn:clamp(m.fadeIn,.5,8),musicFadeOut:clamp(m.fadeOut,.5,8),musicDucking:m.ducking,musicDuckingIntensity:m.duckingIntensity,musicMood:m.mood?.trim()??null,motionMode:p.mode,motionIntensity:p.intensity,motionCurve:p.curve,motionVary:p.vary,transitionStyle:t.style,transitionDuration:t.durationSec,contentPolicy:null});
}
export function matchesAuthoredSubmission(body:unknown,form:PersonalSlideForm){
 const expected={topic:form.topic.trim(),...(form.voice?{voice:form.voice,captions:form.captions,music:form.pendingMusic,...(form.captionProfile?{captionProfile:form.captionProfile}:{}),...(form.captionAppearance?{captionAppearance:form.captionAppearance}:{})}:{}),...(form.aspect==="16:9"?{aspect:form.aspect}:{}),rows:form.rows.map(row=>({layout:row.layout,durationMs:row.durationMs,headline:row.headline.trim(),...(row.presentation?{presentation:row.presentation}:{}),...(row.photoSignal?{photoSignal:row.photoSignal}:{}),...(form.voice?{narration:row.narration.trim()}:{}),...(row.layout==="steps"?{steps:row.steps.map(t=>t.trim())}:{}),...((row.layout==="photo"||row.layout==="steps")&&row.pendingImage?{image:{assetId:row.pendingImage.assetId,fit:row.fit}}:{}),...(row.layout==="bars"?{bars:row.bars.map(b=>({label:b.label.trim(),value:Number(b.value)})),...(row.source.trim()?{source:row.source.trim()}:{})}:{})}))};
 return equal(body,expected);
}
export function matchesStudioSubmission(body:unknown,draft:StudioBriefInput,laneTitle:string,supportedAspects:readonly string[]){
 const defaultTitle=draft.topic.trim()?`${laneTitle}: ${draft.topic.trim().slice(0,24)}`:"";
 const title=(draft.titleTouched?draft.title:defaultTitle).trim()||defaultTitle;
 const expected={lane:draft.lane,...(title?{title}:{}),topic:draft.topic.trim(),...(draft.script.trim()?{script:draft.script.trim()}:{}),tone:draft.tone,aspect:supportedAspects.includes(draft.aspect)?draft.aspect:supportedAspects[0],voice:draft.voice,...(draft.lane==="character"&&draft.characterName.trim()?{characterName:draft.characterName.trim()}:{}),...(draft.lane==="character"&&draft.characterDescription.trim()?{characterDescription:draft.characterDescription.trim()}:{})};
 return equal(body,expected);
}
