// V3 original score: seed-derived musical phrases and coherent sections,
// not a reference melody or recording. Pure browser-safe sample clock.
import type { OriginalMusicControls, OriginalMusicMood } from "./original-music-recipe";
export type TimbreV3="felt"|"string"|"wood"|"bow"|"bass"|"pulse";
export type SectionV3="opening"|"build"|"space"|"return"|"resolution";
export interface NoteV3 {
  startSample:number;endSample:number;midi:number;velocity:number;pan:number;timbre:TimbreV3;
  attackSamples:number;releaseSamples:number;expression:number;seed:number;
  role:"lead"|"answer"|"harmony"|"bass"|"pulse";
}
export interface SectionMarkV3 {kind:SectionV3;startSample:number;endSample:number;}
export interface ChordV3 {startSample:number;endSample:number;root:number;notes:number[];section:SectionV3;}
export interface OriginalMusicScoreV3 {
  sampleRate:48000;sampleCount:number;fadeInSamples:number;fadeOutSamples:number;
  density:number;sections:SectionMarkV3[];chords:ChordV3[];notes:NoteV3[];
  motifs:{call:number[];answer:number[]};maxPolyphony:number;
  style:{lead:TimbreV3;answer:TimbreV3;harmonicMode:"warm"|"minor"|"open";space:number};
}
const RATE=48000;
type Chord=readonly [number,readonly number[]];
const MAJ=[0,4,7,11],MIN=[0,3,7,10],SUS=[0,5,7,10],ADD=[0,4,7,9],DIM=[0,3,6,10],OPEN=[0,7,12,14];
type Style={mode:"warm"|"minor"|"open";lead:TimbreV3;answer:TimbreV3;chords:readonly Chord[];lift:readonly Chord[];register:number;pulse:boolean;space:number;scale:readonly number[]};
const STYLES:Record<OriginalMusicMood,Style>={
  documentary:{mode:"open",lead:"felt",answer:"string",chords:[[0,SUS],[5,ADD],[9,MIN],[7,SUS]],lift:[[2,MIN],[5,MAJ],[7,SUS],[0,ADD]],register:0,pulse:false,space:.10,scale:[0,2,4,5,7,9,11]},
  "calm-educational":{mode:"warm",lead:"felt",answer:"wood",chords:[[0,ADD],[2,MIN],[5,MAJ],[7,SUS]],lift:[[9,MIN],[4,MIN],[5,ADD],[0,MAJ]],register:0,pulse:false,space:.12,scale:[0,2,4,5,7,9,11]},
  "uplifting-ad":{mode:"warm",lead:"string",answer:"wood",chords:[[0,ADD],[4,MIN],[5,MAJ],[7,SUS]],lift:[[2,MIN],[5,ADD],[9,MIN],[7,SUS]],register:0,pulse:true,space:.08,scale:[0,2,4,5,7,9,11]},
  suspense:{mode:"minor",lead:"wood",answer:"string",chords:[[0,MIN],[8,MAJ],[2,DIM],[7,SUS]],lift:[[5,MIN],[6,DIM],[8,MAJ],[7,DIM]],register:-12,pulse:true,space:.11,scale:[0,2,3,5,6,8,10]},
  emotional:{mode:"minor",lead:"felt",answer:"bow",chords:[[0,MIN],[3,MAJ],[8,MAJ],[5,MIN]],lift:[[10,ADD],[3,MAJ],[5,MIN],[7,SUS]],register:0,pulse:false,space:.13,scale:[0,2,3,5,7,8,10]},
  reflective:{mode:"open",lead:"felt",answer:"string",chords:[[0,OPEN],[5,ADD],[2,MIN],[0,MAJ]],lift:[[9,MIN],[4,MIN],[5,ADD],[7,SUS]],register:0,pulse:false,space:.13,scale:[0,2,4,5,7,9,11]},
  energetic:{mode:"warm",lead:"string",answer:"wood",chords:[[0,ADD],[7,SUS],[2,MIN],[5,MAJ]],lift:[[4,MIN],[9,MIN],[5,ADD],[7,SUS]],register:0,pulse:true,space:.07,scale:[0,2,4,5,7,9,11]},
};
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
const r6=(n:number)=>Number(n.toFixed(6));
function voice(root:number,intervals:readonly number[],prior:number[],low:number):number[]{
 const pcs=[...new Set(intervals.map(n=>((root+n)%12+12)%12))];
 const candidates:number[][]=[];
 for(let i=0;i<pcs.length;i++){
   const notes:number[]=[];
   for(let j=0;j<pcs.length;j++){
     let n=low+(pcs[(i+j)%pcs.length]-low%12+12)%12;
     while(j&&n<=notes[j-1])n+=12;
     notes.push(n);
   }
   if(notes[notes.length-1]<=low+22)candidates.push(notes);
 }
 return candidates.sort((a,b)=>a.reduce((s,n,i)=>s+Math.abs(n-(prior[i]??low+i*4)),0)-b.reduce((s,n,i)=>s+Math.abs(n-(prior[i]??low+i*4)),0))[0]??[];
}
export function buildOriginalMusicScoreV3(controls:OriginalMusicControls,bpm:number,keyMidi:number):OriginalMusicScoreV3 {
 const n=controls.durationSec*RATE,style=STYLES[controls.mood];
 const energy=["low","medium","high"].indexOf(controls.energy);
 let state=(controls.seed^0xa3c59ac3)>>>0;
 const rnd=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const beat=(b:number)=>Math.round(b*60*RATE/bpm);
 const totalBeats=n/(60*RATE/bpm),bars=Math.ceil(totalBeats/4);
 const root=keyMidi+(keyMidi<48?12:0);
 const scale=style.scale;
 const startDegree=Math.floor(rnd()*3);
 // The seed chooses a short interval contour; answer alters the contour,
 // rhythm and register rather than repeating an ostinato in every bar.
 const call=[startDegree,clamp(startDegree+1+Math.floor(rnd()*2),0,6),clamp(startDegree+3+Math.floor(rnd()*2),0,6),clamp(startDegree+1,0,6)];
 const answer=[call[3],clamp(call[2]-1,0,6),call[1],0];
 const notes:NoteV3[]=[],chords:ChordV3[]=[],sections:SectionMarkV3[]=[];
 const sectionFor=(bar:number):SectionV3=>{
   if(bar===0)return "opening";
   if(bar===bars-1)return "resolution";
   const phase=bar/(bars-1);
   return phase<.34?"build":phase<.60?"space":"return";
 };
 function add(st:number,en:number,midi:number,timbre:TimbreV3,velocity:number,pan:number,atk:number,rel:number,role:NoteV3["role"]){
   const startSample=clamp(Math.round(st),0,n),endSample=clamp(Math.round(en),0,n),length=endSample-startSample;
   if(length<384)return;
   notes.push({startSample,endSample,midi:clamp(midi,28,88),velocity:r6(velocity),pan:r6(pan),
     timbre,role,attackSamples:Math.min(Math.round(atk*RATE),Math.floor(length/3)),releaseSamples:Math.min(Math.round(rel*RATE),Math.floor(length/2)),
     expression:r6(.84+rnd()*.30),seed:Math.floor(rnd()*4294967296)});
 }
 let prior:number[]=[];
 for(let bar=0;bar<bars;bar++){
   const section=sectionFor(bar),start=beat(bar*4),end=Math.min(n,beat((bar+1)*4)),last=section==="resolution";
   const previous=sections[sections.length-1];if(previous?.kind===section)previous.endSample=end;else sections.push({kind:section,startSample:start,endSample:end});
   const accent=section==="opening"?.65:section==="space"?.63:section==="build"?.93:section==="return"?1.10:.74;
   const ch=last?[0,style.mode==="minor"?MIN:style.mode==="open"?OPEN:ADD] as Chord:(section==="return"?style.lift:style.chords)[bar%4];
   const voicing=voice(root+ch[0],ch[1],prior,(controls.mood==="suspense"?55:57)+style.register);
   prior=voicing;chords.push({startSample:start,endSample:end,root:ch[0],notes:voicing,section});
   // Warm bowed layers: space drops upper voices. Distinct entrance
   // offsets and long releases make the handoff feel breathed, not gated.
   const voicingCount=section==="space"?Math.min(2,voicing.length):voicing.length;
   for(let i=0;i<voicingCount;i++){
     const velocity=(i===0?.048:i===1?.033:i===2?.026:.019)*accent*(1+.08*energy);
     add(start+i*RATE*.038,end+(last?0:beat(.23)),voicing[i],"bow",velocity,[-.27,.26,-.18,.32][i],.33+i*.07,.48,"harmony");
   }
   if(section!=="opening"&&section!=="space" || style.pulse&&section==="opening"){
     let bass=root+ch[0]-24;while(bass<31)bass+=12;
     add(start,end,bass,"bass",.060*accent*(1+.10*energy),0,.045,.28,"bass");
   }
   // Real call/response in adjacent bars. Notes choose the nearest given
   // chord pitch to seed-derived scale targets to maintain harmonic fit.
   // During space the response is deliberately sparse, with longest room.
   const isAnswer=bar%2===1||last;
   const motif=isAnswer?answer:call;
   const onsets=isAnswer?[.4,1.65,2.65,3.3]:[.1,.95,1.9,2.95];
   const durations=isAnswer?[.94,.70,1.05,.58]:[.64,.82,.91,.73];
   const maxLead=last?2:section==="space"?2:energy===0?2:energy===1?3:4;
   const timbre=isAnswer?style.answer:style.lead;
   for(let i=0;i<maxLead;i++){
     const target=root+12+scale[motif[i]]+(isAnswer?-5:0)+(controls.mood==="suspense"?-12:0);
     const pc=voicing.map(p=>p%12);
     let pitch=target;
     if(last){pitch=root+12+(controls.mood==="suspense"?-12:0);}
     else if(i===0||i===maxLead-1){
       const nearby=Array.from({length:13},(_,j)=>target-6+j).filter(p=>pc.includes((p+120)%12));
       pitch=nearby.sort((x,y)=>Math.abs(x-target)-Math.abs(y-target))[0]??target;
     }
     const st=beat(bar*4+onsets[i])+Math.round((rnd()-.5)*.020*RATE);
     const en=Math.min(end,st+beat(durations[i]+(section==="space"?.50:0)));
     add(st,en,pitch,timbre,.090*accent*(.8+energy*.10)*(0.91+rnd()*.17),isAnswer?.19:-.16,.008,timbre==="bow"?.4:.22,isAnswer?"answer":"lead");
   }
   // Quiet second register punctuation only during the stronger phrases.
   if(section==="return"&&energy>=1){
     add(beat(bar*4+2.45),Math.min(end,beat(bar*4+3.85)),voicing[0]+12,"wood",.030*accent,.31,.005,.21,"answer");
   }
   if(style.pulse&&energy>0&&(section==="build"||section==="return")){
     let bass=root+ch[0]-24;while(bass<31)bass+=12;
     for(let i=0;i<4;i+=energy===2?1:2){
       const st=beat(bar*4+i);add(st,Math.min(end,st+beat(.34)),bass,"pulse",(.023+.009*energy)*accent,0,.004,.12,"pulse");
     }
   }
 }
 notes.sort((a,b)=>a.startSample-b.startSample||a.midi-b.midi||(a.timbre<b.timbre?-1:a.timbre>b.timbre?1:0));
 const edges=notes.flatMap(x=>[[x.startSample,1],[x.endSample,-1]]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 let active=0,maxPolyphony=0;for(const [,delta]of edges){active+=delta;maxPolyphony=Math.max(maxPolyphony,active);}
 if(notes.length>1800||maxPolyphony>16||!notes.length)throw new Error("V3 score exceeds bounds");
 return {sampleRate:RATE,sampleCount:n,fadeInSamples:36000,fadeOutSamples:Math.min(96000,Math.round(n*.10)),density:r6((2+energy)/4),sections,chords,notes,
   motifs:{call,answer},maxPolyphony,style:{lead:style.lead,answer:style.answer,harmonicMode:style.mode,space:style.space}};
}
