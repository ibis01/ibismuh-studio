// Browser-safe DTO only. Authoring and verification occur on the server.
import type { StudioDuckIntensity } from "./studio-music-contract";
import type {PhotoSignalSelection} from "./authored-photo-signal";
import type { AudioReceipt } from "./audio-receipt";
import type { SlideSpec } from "./slides";
import type { DirectStockVoiceId } from "./providers/direct-voice-contract";
export interface AuthoredSlideInput {
  durationMs: number; layout: "statement"|"steps"|"bars"|"photo"; headline:string;
  steps?:string[]; bars?:{label:string;value:number}[]; source?:string;
  image?:AuthoredSlideImageRequest;
  presentation?:AuthoredSlidePresentation;
  photoSignal?:PhotoSignalSelection;
  narration?:string;
}
export type AuthoredSlideAspect="9:16"|"16:9";
export type AuthoredPhotoEditorialRole="portrait-detail-v1"|"landscape-detail-v1"|"portrait-feature-v2"|"landscape-feature-v2";
export type AuthoredSlidePresentation="diagram-focus-v1"|"guided-flow-v1"|AuthoredPhotoEditorialRole;
export function isAuthoredPhotoEditorialRole(v:unknown):v is AuthoredPhotoEditorialRole{return v==="portrait-detail-v1"||v==="landscape-detail-v1"||v==="portrait-feature-v2"||v==="landscape-feature-v2";}
export function isPhotoFeatureRole(v:unknown):v is "portrait-feature-v2"|"landscape-feature-v2"{return v==="portrait-feature-v2"||v==="landscape-feature-v2";}
export function isLandscapePhotoSignalRole(v:unknown):boolean{return v==="landscape-detail-v1"||v==="landscape-feature-v2";}
export function photoEditorialEligible(role:AuthoredPhotoEditorialRole,input:{aspect:AuthoredSlideAspect;narrated:boolean;captions:boolean;music:boolean;layout:string;headline:string;fit:AuthoredSlideImageFit;image?:{width:number;height:number}|null}):boolean {
 const ratio=input.image?input.image.width/input.image.height:0;
 return isAuthoredPhotoEditorialRole(role)&&input.aspect==="16:9"&&(!input.narrated||input.captions)&&!input.music&&input.layout==="photo"&&input.fit==="contain"&&input.headline.trim().length>0&&input.headline.trim().length<=44&&Number.isFinite(ratio)&&(!isPhotoFeatureRole(role)||(input.narrated&&input.captions&&input.headline.trim().split(/\s+/).every(word=>word.length<=12)))&&((role==="portrait-detail-v1"||role==="portrait-feature-v2")?ratio>=.70&&ratio<=.80:ratio>=1.4&&ratio<=1.8);
}
/** Initial explicit recipe is limited to near-landscape educational images. */
export function diagramFocusEligible(input:{aspect:AuthoredSlideAspect;narrated:boolean;layout:string;headline:string;fit:AuthoredSlideImageFit;image?:{width:number;height:number}|null}):boolean {
 const ratio=input.image?input.image.width/input.image.height:0;
 return input.aspect==="16:9"&&!input.narrated&&input.layout==="photo"&&input.fit==="contain"&&input.headline.trim().length>0&&input.headline.trim().length<=44&&Number.isFinite(ratio)&&ratio>=1.4&&ratio<=1.8;
}
/** Exact 16:9 photo-only canvas bounds; renderer verifies actual per-frame geometry. */
export function photoEditorialBitmapBounds(role:AuthoredPhotoEditorialRole,captioned:boolean,image:{width:number;height:number}){
 const portrait=role==="portrait-detail-v1",ratio=image.width/image.height;
 const boxW=isPhotoFeatureRole(role)?(role==="portrait-feature-v2"?640:1216):portrait?(captioned?600:710):(captioned?1200:1360),boxH=isPhotoFeatureRole(role)?720:portrait?(captioned?700:924):(captioned?640:864);
 const w=Math.min(boxW,boxH*ratio),area=w*w/ratio;
 return {minArea:area*.94*.94,maxArea:area};
}
export type AuthoredSlideImageFit="contain"|"cover";
export interface AuthoredSlideImageRequest {assetId:string;fit:AuthoredSlideImageFit;}
export interface AuthoredSlideImageBinding extends AuthoredSlideImageRequest {
  contentHash:string;width:number;height:number;bytes:number;
  licenseLabel:string;licenseUrl:string|null;sourcePageUrl:string|null;
  attributionText:string;rightsFingerprint:string;
}
export interface AuthoredSlideAssetDTO extends Omit<AuthoredSlideImageBinding,"fit"|"rightsFingerprint"> {
  previewUrl:string;
}
type AuthoredSlideRow={sceneRef:string;durationMs:number;spec:SlideSpec;image?:never;presentation?:never;photoSignal?:never};
export type AuthoredSlideImageRow=Omit<AuthoredSlideRow,"image">&{image?:AuthoredSlideImageBinding};
export interface AuthoredSlidesDeckV1 {
  version:1; fingerprint:string; rows:AuthoredSlideRow[];
}
export interface AuthoredSlidesDeckV2 {
  version:2; aspect:"16:9"; fingerprint:string; rows:AuthoredSlideRow[];
}
export interface AuthoredSlidesDeckV3 {
  version:3;aspect:AuthoredSlideAspect;fingerprint:string;rows:AuthoredSlideImageRow[];
}
export type AuthoredSlideFocusRow=Omit<AuthoredSlideImageRow,"presentation">&{presentation?:"diagram-focus-v1"};
/** Explicit silent focus recipe; V7 reserved for the separately reviewed collection contract. */
export interface AuthoredSlidesDeckV8 {version:8;aspect:"16:9";fingerprint:string;rows:AuthoredSlideFocusRow[];}
export type AuthoredSlideVoice=DirectStockVoiceId;
export type AuthoredSlideEditorialRow=Omit<AuthoredSlideImageRow,"presentation">&{presentation?:AuthoredPhotoEditorialRole};
export interface AuthoredSilentDeckV9 {version:9;audioMode:"silent";aspect:"16:9";fingerprint:string;rows:AuthoredSlideEditorialRow[];}
export type AuthoredCaptionProfile="balanced-readable-v1";
export const CINEMATIC_CAPTION_APPEARANCE="cinema-dark-v1" as const;
export type AuthoredCaptionAppearance=typeof CINEMATIC_CAPTION_APPEARANCE;
export const SHORT_NARRATED_DURATION_PROFILE="short-narrated-v1" as const;
export type AuthoredDurationProfile=typeof SHORT_NARRATED_DURATION_PROFILE;
export const AUTHORED_NARRATED_MIN_MS=60_000, AUTHORED_SHORT_NARRATED_MIN_MS=48_000;
export interface AuthoredCaptionedDeckV9 {version:9;audioMode:"narrated-captioned";aspect:"16:9";voice:AuthoredSlideVoice;captionMode:"burned";captionProfile?:AuthoredCaptionProfile;captionAppearance?:AuthoredCaptionAppearance;durationProfile?:AuthoredDurationProfile;fingerprint:string;rows:(AuthoredSlideEditorialRow&{narration:string})[];}
export interface AuthoredSlidesDeckV4 {
  version:4;aspect:AuthoredSlideAspect;voice:AuthoredSlideVoice;fingerprint:string;rows:(AuthoredSlideImageRow&{narration:string})[];
}
export interface AuthoredSlidesDeckV5 extends Omit<AuthoredSlidesDeckV4,"version"> {
  version:5;captionMode:"burned";durationProfile?:AuthoredDurationProfile;
}
export interface AuthoredSlideMusicControls {trackId:string;gain:number;fadeInSec:number;fadeOutSec:number;duckIntensity:StudioDuckIntensity;}
export interface AuthoredSlideMusicTrackBinding {trackId:string;trackHash:string;rightsFingerprint:string;name:string;licenseType:string;licenseUrl:string|null;attributionText:string|null;sourceSamples:number;}
export interface AuthoredSlideMusicBinding extends AuthoredSlideMusicControls {serverBoundTrack:AuthoredSlideMusicTrackBinding;}
export interface AuthoredSlidesDeckV6 extends Omit<AuthoredSlidesDeckV4,"version"> {version:6;captionMode:"clean"|"burned";music:AuthoredSlideMusicBinding;}
export type AuthoredGuidedRow=Omit<AuthoredSlideEditorialRow,"presentation">&{presentation?:"guided-flow-v1"|AuthoredPhotoEditorialRole;narration:string};
/** Explicit guided process recipe with preserved captioned editorial photo support. */
export interface AuthoredCaptionedDeckV10 {version:10;audioMode:"narrated-captioned";aspect:"16:9";voice:AuthoredSlideVoice;captionMode:"burned";captionProfile?:AuthoredCaptionProfile;captionAppearance?:AuthoredCaptionAppearance;durationProfile?:AuthoredDurationProfile;fingerprint:string;rows:AuthoredGuidedRow[];}
export type AuthoredSignalRow=Omit<AuthoredGuidedRow,"photoSignal">&{photoSignal?:PhotoSignalSelection};
export interface AuthoredCaptionedDeckV11 extends Omit<AuthoredCaptionedDeckV10,"version"|"rows">{version:11;rows:AuthoredSignalRow[];}
export type AuthoredCaptionedDeck=AuthoredSlidesDeckV5|(AuthoredSlidesDeckV6&{captionMode:"burned"})|AuthoredCaptionedDeckV9|AuthoredCaptionedDeckV10|AuthoredCaptionedDeckV11;
export type AuthoredNarratedDeck=AuthoredSlidesDeckV4|AuthoredSlidesDeckV5|AuthoredSlidesDeckV6|AuthoredCaptionedDeckV9|AuthoredCaptionedDeckV10|AuthoredCaptionedDeckV11;
export interface AuthoredSlideMusicTrackDTO {id:string;name:string;durationSec:number;licenseType:string;attributionText:string|null;previewUrl:string;}
export interface AuthoredSlideMusicState {mix:{fingerprint:string;approved:boolean;audioUrl:string;trackName:string;qc:{integratedLUFS:number;truePeakDBTP:number;sourceSamples:number;audioSamples:number;decodedSamples:number;primingSamples:number;paddingSamples:number;sourceSha256:string}}|null;job:{status:string;error:string|null;progress:number|null;label:string|null}|null;}
export type AuthoredSlidesDeck=AuthoredSlidesDeckV1|AuthoredSlidesDeckV2|AuthoredSlidesDeckV3|AuthoredNarratedDeck|AuthoredSlidesDeckV8|AuthoredSilentDeckV9;
export function isAuthoredNarratedDeck(deck:AuthoredSlidesDeck):deck is AuthoredNarratedDeck{return deck.version===4||deck.version===5||deck.version===6||(deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode==="narrated-captioned";}
export function isAuthoredCaptionedDeck(deck:AuthoredSlidesDeck):deck is AuthoredCaptionedDeck{return deck.version===5||deck.version===6&&deck.captionMode==="burned"||(deck.version===9||deck.version===10||deck.version===11)&&deck.audioMode==="narrated-captioned";}
export function authoredCaptionAppearance(deck:AuthoredSlidesDeck):AuthoredCaptionAppearance|undefined {
 return "captionAppearance" in deck&&deck.captionAppearance===CINEMATIC_CAPTION_APPEARANCE?deck.captionAppearance:undefined;
}
export function authoredDurationProfile(deck:AuthoredSlidesDeck):AuthoredDurationProfile|undefined {
 return "durationProfile" in deck&&deck.durationProfile===SHORT_NARRATED_DURATION_PROFILE?deck.durationProfile:undefined;
}
export function shortDurationEligible(deck:AuthoredSlidesDeck):boolean {
 return isAuthoredCaptionedDeck(deck)&&deck.version!==6&&deck.aspect==="16:9";
}
export interface AuthoredSlideCaptionCue {sceneRef:string;text:string;startMs:number;endMs:number;contract:"authored-slide-captions-v5";timingSource:"sentence-timestamps/proportional-words";}
export interface AuthoredSlideCaptionDTO {fingerprint:string;timingSource:"sentence-timestamps/proportional-words";cues:AuthoredSlideCaptionCue[];srtUrl:string;}
export interface AuthoredNarrationRow {sceneRef:string;startSample:number;speechSamples:number;paddedSamples:number;endSample:number;sentenceSamples:{sourceSamples:number;sampleCount:number}[];}
export interface AuthoredSlidesNarrationState {
  narration:{fingerprint:string;receipt:AudioReceipt;approved:boolean;voice:AuthoredSlideVoice;rows:AuthoredNarrationRow[];audioUrl:string;inheritedFromVideoId?:string}|null;
  captions?:AuthoredSlideCaptionDTO|null;
  retimeRequired?:{fingerprint:string;rows:{sceneRef:string;oldMs:number;nextMs:number;measuredMs:number}[]};
  job:{status:string;error:string|null;progress:number|null;label:string|null}|null;
}
export function authoredDeckAspect(deck:AuthoredSlidesDeck):AuthoredSlideAspect {
  return deck.version===1?"9:16":deck.aspect;
}
export function authoredDeckDimensions(deck:AuthoredSlidesDeck):{width:1080|1920;height:1080|1920;fps:30}{
  return authoredDeckAspect(deck)==="16:9"?{width:1920,height:1080,fps:30}:{width:1080,height:1920,fps:30};
}
export interface AuthoredSlidesState {
  deck:AuthoredSlidesDeck; previewReadyIndices:number[]; finalReady:boolean;
  job:{status:string;error:string|null;progress:number|null;label:string|null}|null;
}


/** Same logical deck, immutable per-version Video identity. */
export interface AuthoredSlideLineage {
  rootId:string;parentId:string|null;revision:number;current:boolean;
}
export interface AuthoredSlideRevisionDTO {
  videoId:string;revision:number;parentId:string|null;current:boolean;
  topic:string;fingerprint:string;createdAt:string;
  /** Stored flag only; selected status/playback reverify rights and bytes. */
  hasVideo:boolean;
}
export interface AuthoredSlidesLineageState {
  rootId:string;currentId:string;versions:AuthoredSlideRevisionDTO[];
}
export type AuthoredSlideRevisionHistory=AuthoredSlidesLineageState;
