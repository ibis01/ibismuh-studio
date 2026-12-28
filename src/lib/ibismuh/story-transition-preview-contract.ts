// Client-safe DTO: no storage keys, paths, job payloads or tenant credentials.
import type { TransitionStyle } from "./transitions";
export type StoryTransitionPreviewStatus = "queued"|"running"|"ready"|"failed"|"cancelled"|"expired";
export interface StoryTransitionPreviewDTO {
  id:string;
  projectId:string;
  sceneRef:string;
  planRevisionId:string;
  planFingerprint:string;
  previewFingerprint:string;
  sourceHashes:[string,string];
  style:TransitionStyle;
  status:StoryTransitionPreviewStatus;
  startFrame:number|null;
  frameCount:number|null;
  fps:number;
  expiresAt:string;
  artifactUrl:string|null;
  error:string|null;
}
export const STORY_PREVIEW_MAX_BYTES=16*1024*1024;

export function storyPreviewKey(projectId:string,revisionId:string,sceneRef:string):string {
  return `${projectId}:${revisionId}:${sceneRef}`;
}
