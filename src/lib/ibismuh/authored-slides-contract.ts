// Browser-safe DTO only. Authoring and verification occur on the server.
import type { SlideSpec } from "./slides";
export interface AuthoredSlideInput {
  durationMs: number; layout: "statement"|"steps"|"bars"; headline:string;
  steps?:string[]; bars?:{label:string;value:number}[]; source?:string;
}
export type AuthoredSlideAspect="9:16"|"16:9";
type AuthoredSlideRow={sceneRef:string;durationMs:number;spec:SlideSpec};
export interface AuthoredSlidesDeckV1 {
  version:1; fingerprint:string; rows:AuthoredSlideRow[];
}
export interface AuthoredSlidesDeckV2 {
  version:2; aspect:"16:9"; fingerprint:string; rows:AuthoredSlideRow[];
}
export type AuthoredSlidesDeck=AuthoredSlidesDeckV1|AuthoredSlidesDeckV2;
export function authoredDeckAspect(deck:AuthoredSlidesDeck):AuthoredSlideAspect {
  return deck.version===2?deck.aspect:"9:16";
}
export function authoredDeckDimensions(deck:AuthoredSlidesDeck):{width:1080|1920;height:1080|1920;fps:30}{
  return authoredDeckAspect(deck)==="16:9"?{width:1920,height:1080,fps:30}:{width:1080,height:1920,fps:30};
}
export interface AuthoredSlidesState {
  deck:AuthoredSlidesDeck; previewReadyIndices:number[]; finalReady:boolean;
  job:{status:string;error:string|null;progress:number|null;label:string|null}|null;
}
