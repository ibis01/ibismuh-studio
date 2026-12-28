// Browser-safe DTO only. Authoring and verification occur on the server.
import type { SlideSpec } from "./slides";
export interface AuthoredSlideInput {
  durationMs: number; layout: "statement"|"steps"|"bars"|"photo"; headline:string;
  steps?:string[]; bars?:{label:string;value:number}[]; source?:string;
  image?:AuthoredSlideImageRequest;
}
export type AuthoredSlideAspect="9:16"|"16:9";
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
type AuthoredSlideRow={sceneRef:string;durationMs:number;spec:SlideSpec;image?:never};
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
export type AuthoredSlidesDeck=AuthoredSlidesDeckV1|AuthoredSlidesDeckV2|AuthoredSlidesDeckV3;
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
