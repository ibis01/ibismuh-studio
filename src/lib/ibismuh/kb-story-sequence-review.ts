// KB-DIR04A: read-only engineering review of existing plan cue windows and
// current catalog selections. Not decoded-media, speech, or creative scoring.
export const STORY_SEQUENCE_REVIEW_LIMITS={maxScenes:64,maxCues:512,charactersPerSecond:20,minimumCueMs:800} as const;
export interface SequenceCue {text:string;startMs:number;endMs:number;timingSource:string}
export interface SequenceScene {
  sceneRef:string;narration:string;startMs:number;endMs:number;
  cues:readonly SequenceCue[];
  /** Current eligible, revision-bound catalog selection metadata ONLY. */
  selectedChecksum:string|null;
}
type CaptionFlag={kind:"dense-caption"|"short-caption";sceneRef:string;sceneNumber:number;cueNumber:number;
  characters:number;durationMs:number;charactersPerSecond:number;timingSource:string};
type ReuseFlag={kind:"adjacent-source-reuse";sceneRef:string;sceneNumber:number;previousSceneRef:string;previousSceneNumber:number};
export interface StorySequenceReview {
  version:1;sceneCount:number;captionScenesChecked:number;captionCuesChecked:number;selectedScenesChecked:number;
  flags:(CaptionFlag|ReuseFlag)[];
}
const SHA=/^[a-f0-9]{64}$/;
const TIMING=new Set(["word-timestamps","sentence-timestamps/proportional-words","measured-window/proportional-words"]);
const normalized=(s:string)=>s.trim().replace(/\s+/g," ");
function validCues(scene:SequenceScene):boolean{
  if(!Number.isFinite(scene.startMs)||!Number.isFinite(scene.endMs)||scene.startMs<0||scene.endMs<=scene.startMs||!scene.cues.length)return false;
  let cursor=scene.startMs;
  for(const cue of scene.cues){
    if(typeof cue.text!=="string"||!normalized(cue.text)||!TIMING.has(cue.timingSource)||
       !Number.isFinite(cue.startMs)||!Number.isFinite(cue.endMs)||cue.startMs<cursor||
       cue.endMs<=cue.startMs||cue.endMs>scene.endMs)return false;
    cursor=cue.endMs;
  }
  return normalized(scene.cues.map(c=>c.text).join(" "))===normalized(scene.narration);
}
export function inspectStorySequence(scenes:readonly SequenceScene[],measuredClockVerified:boolean):StorySequenceReview{
  if(!scenes.length||scenes.length>STORY_SEQUENCE_REVIEW_LIMITS.maxScenes||
     scenes.reduce((n,s)=>n+s.cues.length,0)>STORY_SEQUENCE_REVIEW_LIMITS.maxCues)throw Error("Sequence review requires bounded scenes and cues");
  if(scenes.some(s=>!s.sceneRef)||new Set(scenes.map(s=>s.sceneRef)).size!==scenes.length)throw Error("Sequence review requires unique scene references");
  const result:StorySequenceReview={version:1,sceneCount:scenes.length,captionScenesChecked:0,captionCuesChecked:0,selectedScenesChecked:0,flags:[]};
  let previous:SequenceScene|null=null;
  for(const [index,scene] of scenes.entries()){
    if(measuredClockVerified&&validCues(scene)){
      result.captionScenesChecked++;
      for(const [i,cue] of scene.cues.entries()){
        result.captionCuesChecked++;
        const durationMs=cue.endMs-cue.startMs,characters=Array.from(normalized(cue.text)).length,rate=characters*1000/durationMs;
        const details={sceneRef:scene.sceneRef,sceneNumber:index+1,cueNumber:i+1,characters,durationMs,charactersPerSecond:Math.round(rate*100)/100,timingSource:cue.timingSource};
        if(rate>STORY_SEQUENCE_REVIEW_LIMITS.charactersPerSecond)result.flags.push({kind:"dense-caption",...details});
        if(durationMs<STORY_SEQUENCE_REVIEW_LIMITS.minimumCueMs)result.flags.push({kind:"short-caption",...details});
      }
    }
    if(scene.selectedChecksum&&SHA.test(scene.selectedChecksum)){
      result.selectedScenesChecked++;
      if(previous?.selectedChecksum===scene.selectedChecksum)result.flags.push({kind:"adjacent-source-reuse",sceneRef:scene.sceneRef,sceneNumber:index+1,previousSceneRef:previous.sceneRef,previousSceneNumber:index});
      previous=scene;
    }else previous=null;
  }
  return result;
}
