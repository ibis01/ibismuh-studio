// The V2 native oscillator renderer. No files/samples enter the synth.
// A score is generated from the closed recipe; stream bounded PCM blocks.
import fs from "node:fs/promises";
import type { OriginalMusicScore, ScoreNote, ScoreTimbre } from "./original-music-score";

const RATE=48000,BLOCK=4096;
const TABLE_SIZE=16384,TABLE_MASK=TABLE_SIZE-1;
const sine=Float64Array.from({length:TABLE_SIZE},(_,i)=>Math.sin(i*2*Math.PI/TABLE_SIZE));
function osc(t:number):number {
  const n=t|0,f=t-n;
  return sine[n&TABLE_MASK]+f*(sine[(n+1)&TABLE_MASK]-sine[n&TABLE_MASK]);
}
const PARTIALS:Record<ScoreTimbre, readonly [number,number,number][]> = {
  // ratio, sustained body gain, attack-colour gain. Finite harmonic
  // series, deliberately mellow for use behind spoken narration.
  velvet:[[1, .70, .02],[2,.16,.04],[3,.075,.025],[4,.035,.010],[5,.012,.008]],
  keys:[[1,.64,.15],[2,.21,.17],[3,.09,.09],[4,.045,.045],[6.005,.015,.025]],
  plucked:[[1,.69,.20],[2,.15,.17],[3,.075,.09],[4,.032,.057],[5,.014,.032]],
  bass:[[1,.87,.03],[2,.10,.06],[3,.025,.025]],
  pulse:[[1,.78,.04],[1.5,.075,.07],[2,.07,.07],[3,.025,.025]],
};
function smooth(x:number){const a=Math.max(0,Math.min(1,x));return a*a*(3-2*a);}
type Voice={note:ScoreNote;harmonics:{phase:number;step:number;body:number;attack:number}[];
  l:number;r:number;age:number;decay:number;colourDecay:number;bodyEnvelope:number;colourEnvelope:number};
function newVoice(note:ScoreNote):Voice{
  const f=440*2**((note.midi-69)/12);
  const left=Math.cos((note.pan+1)*Math.PI/4),right=Math.sin((note.pan+1)*Math.PI/4);
  const sustain=note.timbre==="velvet"||note.timbre==="bass";
  const decaySeconds=note.timbre==="keys"?.75:note.timbre==="plucked"?.36:note.timbre==="pulse"?.13:8;
  const colourSeconds=note.timbre==="keys"?.075:note.timbre==="plucked"?.037:.11;
  return {note,harmonics:PARTIALS[note.timbre].filter(([r])=>f*r<3500).map(([ratio,body,attack],i)=>({
    // Distinct deterministic partial phase, no hard reset inside a note.
    phase:((note.midi*131+note.startSample*17+i*7919)&TABLE_MASK),
    step:f*ratio/RATE*TABLE_SIZE,body,attack
  })),l:left,r:right,age:0,decay:sustain?1:Math.exp(-1/(RATE*decaySeconds)),colourDecay:Math.exp(-1/(RATE*colourSeconds)),bodyEnvelope:1,colourEnvelope:1};
}
function wavHeader(samples:number):Buffer{
  const b=Buffer.alloc(44),len=samples*6;
  b.write("RIFF",0);b.writeUInt32LE(len+36,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*6,28);
  b.writeUInt16LE(6,32);b.writeUInt16LE(24,34);b.write("data",36);b.writeUInt32LE(len,40);
  return b;
}
function assertScore(score:OriginalMusicScore):void{
  if(score.sampleRate!==RATE||!Number.isInteger(score.sampleCount)||score.sampleCount<15*RATE||score.sampleCount>90*RATE||
    score.notes.length>1500||score.maxPolyphony>14||!Number.isInteger(score.style.delaySamples)||score.style.delaySamples<0||score.style.delaySamples>RATE/3||
    !Number.isFinite(score.style.depth)||score.style.depth<0||score.style.depth>.15)throw new Error("Original music score is outside native bounds");
  let prior=-1;
  for(const n of score.notes){
    if(!Number.isInteger(n.startSample)||!Number.isInteger(n.endSample)||n.startSample<0||n.startSample<prior||
      n.endSample<=n.startSample||n.endSample>score.sampleCount||!Number.isInteger(n.midi)||n.midi<28||n.midi>88||
      !Number.isFinite(n.velocity)||n.velocity<0||n.velocity>.15||!Number.isFinite(n.pan)||Math.abs(n.pan)>1||
      !Number.isInteger(n.attackSamples)||n.attackSamples<0||!Number.isInteger(n.releaseSamples)||n.releaseSamples<0||
      n.attackSamples+n.releaseSamples>n.endSample-n.startSample||!Object.hasOwn(PARTIALS,n.timbre))throw new Error("Invalid original music note");
    prior=n.startSample;
  }
}
export async function renderOriginalMusicV2Raw(score:OriginalMusicScore,file:string,checkCancelled?:()=>Promise<void>):Promise<void>{
  assertScore(score);
  await checkCancelled?.();
  const handle=await fs.open(/*turbopackIgnore: true*/ file,"wx");
  try{
    await handle.writeFile(wavHeader(score.sampleCount));
    let index=0,cursor=0;
    const active:Voice[]=[];
    const delayL=new Float64Array(Math.max(1,score.style.delaySamples));
    const delayR=new Float64Array(delayL.length);
    const decay=score.style.depth;
    let tailL=0,tailR=0;
    const raw=Buffer.alloc(BLOCK*6);
    while(cursor<score.sampleCount){
      const frames=Math.min(BLOCK,score.sampleCount-cursor);
      for(let n=0;n<frames;n++){
        const t=cursor+n;
        for(let i=active.length-1;i>=0;i--)if(active[i].note.endSample<=t)active.splice(i,1);
        while(index<score.notes.length&&score.notes[index].startSample===t)active.push(newVoice(score.notes[index++]));
        if(active.length>14)throw new Error("Original music polyphony exceeded");
        let left=0,right=0;
        for(const v of active){
          const a=v.note;
          const env=smooth(v.age/Math.max(1,a.attackSamples))*smooth((a.endSample-t)/Math.max(1,a.releaseSamples));
          let level=0;
          for(const h of v.harmonics){
            level+=osc(h.phase)*(h.body*v.bodyEnvelope+h.attack*v.colourEnvelope);
            h.phase+=h.step;
            if(h.phase>=TABLE_SIZE)h.phase-=TABLE_SIZE;
          }
          level*=a.velocity*env;
          left+=level*v.l;right+=level*v.r;
          v.bodyEnvelope*=v.decay;v.colourEnvelope*=v.colourDecay;v.age++;
        }
        // Subtle cross-channel early reflection, low-pass damped feedback.
        // Small bounded ring: no convolution sample or outside recording.
        const p=t%delayL.length;
        tailL=.70*tailL+.30*delayL[p];tailR=.70*tailR+.30*delayR[p];
        delayL[p]=left+tailL*.23;delayR[p]=right+tailR*.23;
        left+=tailR*decay;right+=tailL*decay;
        const master=smooth(t/Math.max(1,score.fadeInSamples))*smooth((score.sampleCount-1-t)/Math.max(1,score.fadeOutSamples));
        const l=left*master,r=right*master;
        if(!Number.isFinite(l)||!Number.isFinite(r)||Math.max(Math.abs(l),Math.abs(r))>=1)throw new Error("Original music raw synthesis clipped");
        raw.writeIntLE(Math.round(l*8388607),n*6,3);
        raw.writeIntLE(Math.round(r*8388607),n*6+3,3);
      }
      let written=0;
      while(written<frames*6){
        const w=await handle.write(raw,written,frames*6-written,null);
        if(!w.bytesWritten)throw new Error("Original music PCM write did not progress");
        written+=w.bytesWritten;
      }
      cursor+=frames;
      if(cursor%(BLOCK*12)===0)await checkCancelled?.();
    }
    await checkCancelled?.();
  }finally{await handle.close();}
}
