// Version 2: original, closed, sample-clock arrangements. No input melodies,
// recordings, references, or learned models are used. Browser-safe recipe.
import type { OriginalMusicControls, OriginalMusicMood } from "./original-music-recipe";

export type ScoreTimbre="velvet"|"keys"|"plucked"|"bass"|"pulse";
export interface ScoreNote {
  startSample:number;endSample:number;midi:number;velocity:number;pan:number;
  timbre:ScoreTimbre;attackSamples:number;releaseSamples:number;
}
export interface ScoreChord {
  startSample:number;endSample:number;rootDegree:number;voicing:number[];
}
export interface OriginalMusicScore {
  sampleRate:48000;sampleCount:number;fadeInSamples:number;fadeOutSamples:number;
  density:number;chords:ScoreChord[];notes:ScoreNote[];
  style:{keys:ScoreTimbre;voicing:"major"|"minor"|"modal";delaySamples:number;depth:number};
  maxPolyphony:number;
}
type Chord=[number,number[],number];
type Style={voicing:"major"|"minor"|"modal";progressions:Chord[][];keys:ScoreTimbre;pulse:boolean;register:number};
const M=[0,4,7,11],m=[0,3,7,10],s=[0,5,7,10],a=[0,4,7,9],d=[0,3,6,10];
const STYLES:Record<OriginalMusicMood,Style>={
  documentary:{voicing:"modal",keys:"keys",pulse:false,register:0,progressions:[
    [[0,s,0],[5,a,0],[9,m,0],[7,s,0]],[[0,a,0],[2,m,0],[5,M,0],[7,s,0]]]},
  "calm-educational":{voicing:"major",keys:"keys",pulse:false,register:0,progressions:[
    [[0,M,0],[5,M,0],[2,m,0],[7,s,0]],[[0,a,0],[9,m,0],[5,M,0],[2,m,0]]]},
  "uplifting-ad":{voicing:"major",keys:"plucked",pulse:true,register:0,progressions:[
    [[0,a,0],[2,m,0],[5,M,0],[7,s,0]],[[0,M,0],[4,m,0],[5,a,0],[7,s,0]]]},
  suspense:{voicing:"minor",keys:"plucked",pulse:true,register:-12,progressions:[
    [[0,m,0],[8,M,0],[2,d,0],[7,s,0]],[[0,m,0],[6,d,0],[5,m,0],[7,d,0]]]},
  emotional:{voicing:"minor",keys:"keys",pulse:false,register:0,progressions:[
    [[0,m,0],[3,M,0],[8,M,0],[5,m,0]],[[0,m,0],[5,m,0],[3,M,0],[10,a,0]]]},
  reflective:{voicing:"modal",keys:"keys",pulse:false,register:0,progressions:[
    [[0,s,0],[5,a,0],[2,m,0],[0,M,0]],[[0,a,0],[4,m,0],[2,m,0],[5,M,0]]]},
  energetic:{voicing:"major",keys:"plucked",pulse:true,register:0,progressions:[
    [[0,a,0],[7,s,0],[2,m,0],[5,M,0]],[[0,M,0],[5,a,0],[9,m,0],[7,s,0]]]},
};
const SAMPLE_RATE=48000;
const round6=(n:number)=>Number(n.toFixed(6));
const clip=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
function voiceChord(root:number,intervals:number[],prior:number[],lo:number):number[]{
  // Each chord chooses the lowest-motion ordered inversion. Actual
  // voice-leading, not a transposed sine stack; no inter-voice crossing.
  const pcs=intervals.map(n=>((root+n)%12+12)%12);
  const candidates:number[][]=[];
  for(let inversion=0;inversion<pcs.length;inversion++){
    const out:number[]=[];
    for(let i=0;i<pcs.length;i++){
      let n=lo+(pcs[(i+inversion)%pcs.length]-lo%12+12)%12;
      while(i&&n<=out[i-1])n+=12;
      out.push(n);
    }
    if(out[out.length-1]<=lo+24)candidates.push(out);
  }
  return candidates.sort((x,y)=>x.reduce((sum,n,i)=>sum+Math.abs(n-(prior[i]??(lo+3+i*4))),0)-y.reduce((sum,n,i)=>sum+Math.abs(n-(prior[i]??(lo+3+i*4))),0))[0]??[];
}
export function buildOriginalMusicScore(controls:OriginalMusicControls,tempoBpm:number,keyMidi:number):OriginalMusicScore{
  const sampleCount=controls.durationSec*SAMPLE_RATE;
  const style=STYLES[controls.mood];
  const energy=["low","medium","high"].indexOf(controls.energy);
  let state=(controls.seed^0x9e3779b9)>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const progression=style.progressions[Math.floor(random()*style.progressions.length)];
  const beat=(n:number)=>Math.round(n*60*SAMPLE_RATE/tempoBpm);
  const totalBeats=sampleCount/(60*SAMPLE_RATE/tempoBpm);
  const spacing=4;
  const totalBars=Math.ceil(totalBeats/spacing);
  const notes:ScoreNote[]=[],chords:ScoreChord[]=[];
  function add(start:number,end:number,midi:number,timbre:ScoreTimbre,velocity:number,pan:number,attack:number,release:number){
    start=clip(start,0,sampleCount);end=clip(end,0,sampleCount);
    if(end-start<256)return;
    const length=end-start;
    const attackSamples=Math.min(Math.round(attack*SAMPLE_RATE),Math.floor(length/3));
    const releaseSamples=Math.min(Math.round(release*SAMPLE_RATE),Math.floor(length/2));
    notes.push({startSample:start,endSample:end,midi:clip(midi,28,88),timbre,velocity:round6(velocity),pan:round6(pan),attackSamples,releaseSamples});
  }
  let prior:number[]=[];
  const root=keyMidi+(keyMidi<48?12:0);
  const leadLo=controls.mood==="suspense"?48:55;
  const patterns=[[0,2,1,3,1,2,0,3],[2,0,1,2,3,1,0,2],[0,1,3,2,1,0,2,3]];
  const motif=patterns[Math.floor(random()*patterns.length)];
  for(let bar=0;bar<totalBars;bar++){
    const first=bar===0,last=bar===totalBars-1,opening=bar===0,closing=last;
    const phase=bar/Math.max(1,totalBars-1);
    const intensity=opening?.68:closing?.70:phase<.4?.93:1.0;
    const ch=last?[0,style.voicing==="minor"?m:style.voicing==="modal"?s:a,0] as Chord:progression[bar%progression.length];
    const start=beat(bar*spacing),end=clip(beat((bar+1)*spacing),0,sampleCount);
    const pitches=voiceChord(root+ch[0],ch[1],prior,leadLo+style.register);
    prior=pitches;
    chords.push({startSample:start,endSample:end,rootDegree:ch[0],voicing:pitches});
    // Pads overlap at harmonic hand-offs only; stagger attacks slightly.
    for(let j=0;j<pitches.length;j++){
      const padGain=(j===0?.050:j===1?.037:j===2?.030:.020)*(1+energy*.12)*intensity;
      add(start+Math.round(j*.023*SAMPLE_RATE),end+(closing?0:beat(.16)),pitches[j],"velvet",padGain,[-.30,.24,-.15,.33][j],.28+j*.055,.40);
    }
    // Bass supports roots, no busy run under narration.
    if(!first||controls.mood==="suspense"||style.pulse){
      let bass=root+ch[0]-24;
      while(bass<31)bass+=12;
      add(start,end,bass,"bass",.052*(1+energy*.11)*intensity,0,.06,.24);
    }
    // Motivic cell with rests, register changes and cadential ending.
    const available=Math.min(8,Math.ceil((end-start)/Math.max(1,beat(.5))));
    const slots=style.pulse?8:4;
    const count=style.pulse?3+energy*2:2+energy;
    const rotation=(bar+Math.floor(random()*3))%motif.length;
    for(let j=0;j<Math.min(slots,available);j++){
      if(j>=count&&j!==slots-1)continue;
      if(closing&&j>Math.max(1,slots-3))continue;
      const pitchIndex=motif[(j+rotation)%motif.length]%pitches.length;
      let pitch=pitches[pitchIndex]+12;
      if(pitch>80)pitch-=12;
      if(closing&&j===Math.max(1,Math.min(slots-3,count-1)))pitch=pitches[0]+12;
      const b=bar*spacing+j*spacing/slots;
      const micro= Math.round((random()-.5)*.016*SAMPLE_RATE);
      const st=clip(beat(b)+micro,start,end);
      const decay=style.keys==="keys"?.72:.48;
      const en=Math.min(end,st+Math.round(beat(spacing/slots)*1.22));
      add(st,en,pitch,style.keys,(style.keys==="keys"?.075:.064)*intensity*(.8+energy*.13)*(0.85+random()*.24),j%2===0?-.24:.22,.011,decay*.24);
    }
    // Soft muted low pulse, no transient-heavy drums or external samples.
    if(style.pulse&&energy>0&&!closing&&!opening){
      for(let j=0;j<4;j+=energy===2?1:2){
        const s0=beat(bar*spacing+j);
        add(s0,Math.min(end,s0+beat(.45)),Math.max(31,root+ch[0]-24),"pulse",(.028+energy*.011)*intensity,-.04,.007,.10);
      }
    }
  }
  notes.sort((x,y)=>x.startSample-y.startSample||x.midi-y.midi||x.timbre.localeCompare(y.timbre));
  const edges=notes.flatMap(n=>[[n.startSample,1],[n.endSample,-1]]);
  edges.sort((x,y)=>x[0]-y[0]||x[1]-y[1]);
  let poly=0,maxPolyphony=0;
  for(const [,delta] of edges){poly+=delta;maxPolyphony=Math.max(maxPolyphony,poly);}
  if(notes.length>1500||maxPolyphony>14||notes.some(n=>n.endSample>sampleCount))throw new Error("Original music score bounds exceeded");
  return {sampleRate:SAMPLE_RATE,sampleCount,fadeInSamples:36000,fadeOutSamples:72000,density:round6((style.pulse?3+energy*2:2+energy)/(style.pulse?8:4)),chords,notes,
    style:{keys:style.keys,voicing:style.voicing,delaySamples:style.pulse?4800:6600,depth:style.pulse?.075:.11},maxPolyphony};
}
