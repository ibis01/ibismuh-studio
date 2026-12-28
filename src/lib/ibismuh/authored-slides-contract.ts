// Browser-safe DTO only. Authoring and verification occur on the server.
import type { SlideSpec } from "./slides";
export interface AuthoredSlideInput {
  durationMs: number; layout: "statement"|"steps"|"bars"; headline:string;
  steps?:string[]; bars?:{label:string;value:number}[]; source?:string;
}
export interface AuthoredSlidesDeck {
  version:1; fingerprint:string; rows:{sceneRef:string;durationMs:number;spec:SlideSpec}[];
}
export interface AuthoredSlidesState {
  deck:AuthoredSlidesDeck; previewReadyIndices:number[]; finalReady:boolean;
  job:{status:string;error:string|null;progress:number|null;label:string|null}|null;
}
