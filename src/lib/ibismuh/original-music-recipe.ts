// Closed original-composer controls. No prompt/reference-audio surface.
import type { OriginalTrackDef } from "./music-bed-expression";
import { buildOriginalMusicScore, type OriginalMusicScore } from "./original-music-score";
import { buildOriginalMusicScoreV3, type OriginalMusicScoreV3 } from "./original-music-score-v3";

export const ORIGINAL_MUSIC_PROVIDER = "studio-original-composer-v1";
export const ORIGINAL_MUSIC_VERSION = "studio-original-v1";
export const ORIGINAL_MUSIC_VERSION_V2 = "studio-original-v2";
export const ORIGINAL_MUSIC_PROVIDER_V2 = "studio-original-composer-v2";
export const ORIGINAL_MUSIC_VERSION_V3 = "studio-original-v3";
export const ORIGINAL_MUSIC_PROVIDER_V3 = "studio-original-composer-v3";
export function isOriginalMusicProvider(provider:unknown):boolean {
  return provider===ORIGINAL_MUSIC_PROVIDER || provider===ORIGINAL_MUSIC_PROVIDER_V2 || provider===ORIGINAL_MUSIC_PROVIDER_V3;
}
export function originalMusicProviderFor(version:OriginalMusicRecipe["version"]):string {
  if(version===ORIGINAL_MUSIC_VERSION) return ORIGINAL_MUSIC_PROVIDER;
  if(version===ORIGINAL_MUSIC_VERSION_V2) return ORIGINAL_MUSIC_PROVIDER_V2;
  if(version===ORIGINAL_MUSIC_VERSION_V3) return ORIGINAL_MUSIC_PROVIDER_V3;
  throw new Error("Unsupported original music version");
}
export const ORIGINAL_MUSIC_MOODS = [
  {id:"documentary",label:"Documentary"}, {id:"calm-educational",label:"Calm educational"},
  {id:"uplifting-ad",label:"Uplifting advertisement"}, {id:"suspense",label:"Suspense"},
  {id:"emotional",label:"Emotional"}, {id:"reflective",label:"Reflective"}, {id:"energetic",label:"Energetic"},
] as const;
export const ORIGINAL_MUSIC_ENERGIES = ["low", "medium", "high"] as const;
export type OriginalMusicMood = typeof ORIGINAL_MUSIC_MOODS[number]["id"];
export type OriginalMusicEnergy = typeof ORIGINAL_MUSIC_ENERGIES[number];
export interface OriginalMusicControls {
  version?:typeof ORIGINAL_MUSIC_VERSION_V2|typeof ORIGINAL_MUSIC_VERSION_V3;
  mood: OriginalMusicMood;
  energy: OriginalMusicEnergy;
  seed: number;
  durationSec: number;
}
export function defaultOriginalMusicEnergy(mood: OriginalMusicMood): OriginalMusicEnergy {
  return mood === "uplifting-ad" || mood === "energetic" ? "high"
    : mood === "calm-educational" || mood === "reflective" ? "low" : "medium";
}
export function parseOriginalMusicControls(raw: unknown): OriginalMusicControls {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Invalid original music controls");
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some(k => !["mood", "energy", "seed", "durationSec", "version"].includes(k))) throw new Error("Unsupported original music control");
  if (!ORIGINAL_MUSIC_MOODS.some(m=>m.id===r.mood)) throw new Error("Invalid music mood");
  const mood = r.mood as OriginalMusicMood;
  const energy = r.energy === undefined ? defaultOriginalMusicEnergy(mood) : r.energy as OriginalMusicEnergy;
  if (!ORIGINAL_MUSIC_ENERGIES.includes(energy)) throw new Error("Invalid music energy");
  if (typeof r.seed !== "number" || !Number.isInteger(r.seed) || r.seed < 0 || r.seed > 0xffffffff) throw new Error("Invalid music seed");
  if (typeof r.durationSec !== "number" || !Number.isInteger(r.durationSec) || r.durationSec < 15 || r.durationSec > 90) throw new Error("Invalid music duration");
  if(r.version!==undefined&&r.version!==ORIGINAL_MUSIC_VERSION_V2&&r.version!==ORIGINAL_MUSIC_VERSION_V3)throw new Error("Unsupported original music version");
  return { mood, energy, seed:r.seed, durationSec:r.durationSec,
    ...(r.version===ORIGINAL_MUSIC_VERSION_V2?{version:ORIGINAL_MUSIC_VERSION_V2}:r.version===ORIGINAL_MUSIC_VERSION_V3?{version:ORIGINAL_MUSIC_VERSION_V3}:{}) };

}
const PRESETS: Record<OriginalMusicMood, {bpm:number; slots:number; stepsPerBeat:number; keys:number[]; harmony:number[]; move:number; lowpass:number; pattern:number[]; genre:string}> = {
  documentary: {bpm:72,slots:8,stepsPerBeat:1,keys:[43,45,48],harmony:[0,7,12,19],move:4,lowpass:1100,pattern:[0,7,12,9,4,7,12,4],genre:"Cinematic"},
  "calm-educational": {bpm:56,slots:8,stepsPerBeat:1,keys:[48,50,53],harmony:[0,4,7,12],move:2,lowpass:900,pattern:[0,4,7,12,7,4,9,4],genre:"Ambient"},
  "uplifting-ad": {bpm:112,slots:12,stepsPerBeat:2,keys:[48,50,55],harmony:[0,4,7,12],move:5,lowpass:1700,pattern:[0,4,7,12,9,7,4,7,12,14,9,4],genre:"Electronic"},
  suspense: {bpm:64,slots:8,stepsPerBeat:1,keys:[39,41,42],harmony:[0,3,7,13],move:1,lowpass:800,pattern:[0,3,6,7,1,6,12,3],genre:"Cinematic"},
  emotional: {bpm:68,slots:8,stepsPerBeat:1,keys:[45,47,50],harmony:[0,3,7,12],move:5,lowpass:1250,pattern:[0,7,3,10,12,7,5,3],genre:"Ambient"},
  reflective: {bpm:60,slots:8,stepsPerBeat:1,keys:[43,48,50],harmony:[0,5,7,12],move:2,lowpass:1000,pattern:[0,5,12,7,14,12,5,7],genre:"Ambient"},
  energetic: {bpm:132,slots:12,stepsPerBeat:2,keys:[45,48,53],harmony:[0,7,12,16],move:7,lowpass:1900,pattern:[0,7,12,4,9,12,7,14,4,12,7,9],genre:"Electronic"},
};
const MOOD_TAGS:Record<OriginalMusicMood,string[]>={
  documentary:["documentary","cinematic","history"],
  "calm-educational":["education","calm","soft","minimal"],
  "uplifting-ad":["motivation","uplifting","bright","advertisement"],
  suspense:["mysteries","dark","cinematic","suspense"],
  emotional:["emotional","soft","cinematic","psychology"],
  reflective:["reflective","minimal","calm","documentary"],
  energetic:["energetic","motivation","uplifting","technology"],
};
export interface OriginalMusicRecipeV1 {
  version: typeof ORIGINAL_MUSIC_VERSION;
  controls: OriginalMusicControls;
  tempoBpm: number; stepsPerBeat: number; energy: OriginalMusicEnergy; density:number;
  keyMidi:number; harmony:number[]; chordMoveSemitones:number; patternDegrees:number[];
  engine:OriginalTrackDef; fadeInSamples:number; fadeOutSamples:number;
}
export interface OriginalMusicRecipeV2 extends Omit<OriginalMusicRecipeV1,"version"> {
  version:typeof ORIGINAL_MUSIC_VERSION_V2;
  score:OriginalMusicScore;
}
export interface OriginalMusicRecipeV3 extends Omit<OriginalMusicRecipeV1,"version"> {
  version:typeof ORIGINAL_MUSIC_VERSION_V3;
  score:OriginalMusicScoreV3;
}
export type OriginalMusicRecipe=OriginalMusicRecipeV1|OriginalMusicRecipeV2|OriginalMusicRecipeV3;
export function buildOriginalMusicRecipe(raw: OriginalMusicControls): OriginalMusicRecipe {
  const controls=parseOriginalMusicControls(raw);
  if(controls.version===ORIGINAL_MUSIC_VERSION_V3){
    const {version: _version,...legacy}=controls;
    void _version;
    const base=buildOriginalMusicRecipeV1(legacy);
    const score=buildOriginalMusicScoreV3(controls,base.tempoBpm,base.keyMidi);
    return {...base,version:ORIGINAL_MUSIC_VERSION_V3,controls,score,density:score.density,
      fadeInSamples:score.fadeInSamples,fadeOutSamples:score.fadeOutSamples};
  }
  if(controls.version===ORIGINAL_MUSIC_VERSION_V2){
    const {version: _version,...legacy}=controls;
    void _version;
    const base=buildOriginalMusicRecipeV1(legacy);
    const score=buildOriginalMusicScore(controls,base.tempoBpm,base.keyMidi);
    return {...base,version:ORIGINAL_MUSIC_VERSION_V2,controls,score,density:score.density,
      fadeInSamples:score.fadeInSamples,fadeOutSamples:score.fadeOutSamples};
  }
  return buildOriginalMusicRecipeV1(controls);
}
function buildOriginalMusicRecipeV1(raw: OriginalMusicControls):OriginalMusicRecipeV1 {
  const controls = parseOriginalMusicControls(raw);
  const p = PRESETS[controls.mood];
  const level = ORIGINAL_MUSIC_ENERGIES.indexOf(controls.energy);
  let state=controls.seed >>> 0;
  const rand=()=>{ state=(Math.imul(state,1664525)+1013904223)>>>0; return state / 4294967296; };
  const keyMidi=p.keys[Math.floor(rand()*p.keys.length)];
  const tempoBpm=p.bpm+(level-1)*8;
  const count=p.slots===8?3+level*2:7+level*2;
  const slots=Array.from({length:p.slots},(_,i)=>i);
  for(let i=slots.length-1;i>0;i--){const j=Math.floor(rand()*(i+1)); [slots[i],slots[j]]=[slots[j],slots[i]];}
  const active=new Set(slots.slice(0,count));
  const shift=Math.floor(rand()*p.pattern.length);
  const patternDegrees=Array.from({length:p.slots},(_,i)=>active.has(i)?p.pattern[(i+shift)%p.pattern.length]:-1);
  const hz=(m:number)=>440*2**((m-69)/12);
  const engine:OriginalTrackDef={
    slug:`original-${controls.mood}-${controls.energy}-${controls.seed}`, name:`Original ${controls.mood}`,
    moods:[...MOOD_TAGS[controls.mood]],genre:p.genre,
    partials:p.harmony.map((degree,i)=>[hz(keyMidi+degree-12),[.045,.027,.019,.011][i]*(.9+level*.12)]),
    moveRatio:2**(p.move/12),cycleSec:240/tempoBpm*4,lfoCycles60:3+level,
    lowpassHz:p.lowpass+level*100,detuneCents:2+level*.75,
    arp:{stepSec:60/tempoBpm/p.stepsPerBeat,notes:patternDegrees.map(d=>[hz(keyMidi+12+Math.max(0,d)),d<0?0:.012+level*.004])}
  };
  return {version:ORIGINAL_MUSIC_VERSION,controls,tempoBpm,stepsPerBeat:p.stepsPerBeat,energy:controls.energy,
    density:count/p.slots,keyMidi,harmony:[...p.harmony],chordMoveSemitones:p.move,patternDegrees,engine,
    fadeInSamples:24000,fadeOutSamples:48000};
}
