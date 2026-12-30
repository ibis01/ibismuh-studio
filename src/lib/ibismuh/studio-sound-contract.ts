// SND01 original, non-musical ambience only. Client-safe explicit catalog.
export const STUDIO_SOUND_CATALOG=[
  {id:"wind",label:"Wind",description:"Original soft gusts for exposed outdoor scenes.",defaultGain:0.1},
  {id:"rain",label:"Rain",description:"Original subtle rain-on-glass texture.",defaultGain:0.1},
] as const;
export type StudioSoundKind=(typeof STUDIO_SOUND_CATALOG)[number]["id"];
export interface StudioSoundCue {sceneRef:string;kind:StudioSoundKind;gain:number}
export interface StudioStorySoundControls {
  mode:"off"|"scenes";
  expectedPlanRevisionId?:string;
  expectedPlanFingerprint?:string;
  cues?:StudioSoundCue[];
}
export type StudioStorySoundSelection={mode:"off"|"scenes";cues:StudioSoundCue[];fingerprint:string|null};
export type StudioStorySoundRegion={sceneRef:string;startSample:number;endSample:number;approved:boolean;label?:string};
export interface StudioStorySoundState {
  selection:StudioStorySoundSelection;
  narrationReady:boolean;
  policyAllowsSound:boolean;
  stale:boolean;
  regions:StudioStorySoundRegion[];
  catalog:typeof STUDIO_SOUND_CATALOG;
}
export interface BoundStudioSoundCue extends StudioSoundCue {
  startSample:number;
  endSample:number;
  sourceStartSample:number;
  sourceSamples:number;
  fadeInSamples:number;
  fadeOutSamples:number;
}
export const STUDIO_SOUND_OFF:StudioStorySoundSelection={mode:"off",cues:[],fingerprint:null};
export const STUDIO_SOUND_RATE=48000;
export const STUDIO_SOUND_SOURCE_SAMPLES=60*STUDIO_SOUND_RATE;
export const STUDIO_SOUND_MAX_GAIN=0.12;
export function isStudioSoundKind(kind:unknown):kind is StudioSoundKind {
  return STUDIO_SOUND_CATALOG.some(c=>c.id===kind);
}
