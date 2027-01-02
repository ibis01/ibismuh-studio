// Whiteboard's delivered frame clock is authoritative for narration slots.
// Never allow ffmpeg's atrim to erase a measured voiceover by accident.
import {estimateProjectFrames,frameCount,type AssetGeometry} from "./timing";
import {WB_BUDGETS,type WhiteboardProject} from "./storyboard";
import {PermanentJobError} from "../permanent-failure";
export class WhiteboardAudioClockError extends PermanentJobError {
 constructor(readonly sceneId:string,readonly measuredMs:number,readonly slotMs:number){
  super(`Scene ${sceneId} has ${(measuredMs/1000).toFixed(2)}s of narration but only ${(slotMs/1000).toFixed(2)}s of video. Extend the scene's timing or shorten its narration, then save before rendering. No audio was cut.`);
  this.name="WhiteboardAudioClockError";
 }
 readonly code="wb_scene_audio_exceeds_clock";
}
export function measuredAudioSlots(project:WhiteboardProject,vo:Map<string,number>,geometry?:Map<string,AssetGeometry>){
 const p=estimateProjectFrames(project,vo,geometry);
 return project.scenes.flatMap((scene,i)=>{
  const measuredMs=vo.get(scene.id);
  if(measuredMs===undefined)return [];
  if(!Number.isFinite(measuredMs)||measuredMs<=0)throw Error("Missing measurable scene narration: "+scene.id);
  const drawMs=p.sceneMs[i],pauseMs=p.scenePauseMs[i];
  const deliveredMs=frameCount(drawMs+pauseMs,project.fps)*1000/project.fps;
  return [{sceneId:scene.id,measuredMs,drawMs,pauseMs,deliveredMs}];
 });
}
export function assertWhiteboardAudioFits(project:WhiteboardProject,vo:Map<string,number>,geometry?:Map<string,AssetGeometry>){
 for(const r of measuredAudioSlots(project,vo,geometry))
  if(r.measuredMs>r.deliveredMs+0.001)throw new WhiteboardAudioClockError(r.sceneId,r.measuredMs,r.deliveredMs);
}
export function extendReviewedAudioSlots(project:WhiteboardProject,vo:Map<string,number>,autoSceneIds:ReadonlySet<string>,geometry?:Map<string,AssetGeometry>){
 const changes: {sceneId:string;measuredMs:number;previousPauseMs:number;pauseMs:number;previousSlotMs:number;deliveredMs:number}[]=[];
 const source=measuredAudioSlots(project,vo,geometry);
 const scenes=project.scenes.map(s=>{
  const r=source.find(r=>r.sceneId===s.id);
  if(!r||r.measuredMs<=r.deliveredMs+0.001)return s;
  const margin=Math.ceil(1000/project.fps);
  if(!autoSceneIds.has(s.id)||s.durationMs!==r.drawMs)throw new WhiteboardAudioClockError(s.id,r.measuredMs,r.deliveredMs);
  // Preserve the authored draw/reading clock and every existing pause;
  // only add a held-board slot, never stretch or rewrite ink.
  const pauseMs=Math.max(r.pauseMs,Math.ceil(r.measuredMs+2*margin-r.drawMs));
  const deliveredMs=frameCount(r.drawMs+pauseMs,project.fps)*1000/project.fps;
  if(pauseMs>WB_BUDGETS.scenePauseBeforeNextMsMax||r.drawMs+pauseMs>1.5*r.measuredMs+1800||deliveredMs<r.measuredMs+margin)
   throw new WhiteboardAudioClockError(s.id,r.measuredMs,r.deliveredMs);
  changes.push({sceneId:s.id,measuredMs:r.measuredMs,previousPauseMs:r.pauseMs,pauseMs,previousSlotMs:r.deliveredMs,deliveredMs});
  return {...s,pauseBeforeNextMs:pauseMs};
 });
 const next={...project,scenes};
 assertWhiteboardAudioFits(next,vo,geometry);
 return {project:next,changes};
}
