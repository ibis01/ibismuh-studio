// V3 procedural instruments: finite partial banks, a damped plucked-string
// resonator, and bounded generated-signal ambience. No recordings or models.
import fs from "node:fs/promises";
import type { NoteV3, TimbreV3, OriginalMusicScoreV3 } from "./original-music-score-v3";
const RATE=48000,BLOCK=4096,SIZE=16384,MASK=SIZE-1;
const lut=Float64Array.from({length:SIZE},(_,i)=>Math.sin(i*2*Math.PI/SIZE));
function osc(phase:number){const i=phase|0,x=phase-i;return lut[i&MASK]+(lut[(i+1)&MASK]-lut[i&MASK])*x;}
function smooth(x:number){const p=Math.max(0,Math.min(1,x));return p*p*(3-2*p);}
const BANK:Record<TimbreV3,readonly [number,number,number,number][]> = {
 // ratio, settled gain, initial colour, partial decay seconds
 felt:[[1,.64,.11,1.35],[2.001,.23,.14,.78],[3.006,.105,.16,.45],[4.014,.039,.10,.26],[5.028,.016,.055,.17]],
 string:[[1,.57,.12,.78],[2,.18,.16,.42],[3,.098,.13,.29],[4,.042,.069,.20],[5,.018,.04,.13]],
 wood:[[1,.71,.10,.48],[3.91,.095,.13,.13],[9.12,.018,.061,.045],[2,.055,.04,.22]],
 bow:[[1,.64,.035,20],[2,.15,.022,20],[3,.096,.018,20],[4,.046,.014,20],[5,.026,.010,20],[6,.013,.009,20]],
 bass:[[1,.80,.015,20],[2,.13,.045,20],[3,.035,.018,20]],
 pulse:[[1,.78,.045,.10],[2,.092,.07,.065],[3,.035,.05,.04]],
};
interface Harmonic {phase:number;step:number;body:number;colour:number;decay:number;envelope:number;}
interface Voice {
 note:NoteV3;age:number;harmonics:Harmonic[];l:number;r:number;
 transient:number;transientDecay:number;lfo:number;lfoStep:number;rng:number;
 pluck:Float64Array|null;pluckIndex:number;pluckLast:number;pluckEnvelope:number;
}
function voice(note:NoteV3):Voice{
 const f=440*2**((note.midi-69)/12);
 let rng=note.seed>>>0;
 const rand=()=>{rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng/4294967296;};
 const detune=(rand()-.5)*2.8;
 const freq=f*2**(detune/1200);
 const sustained=note.timbre==="bow"||note.timbre==="bass";
 const pluck=note.timbre==="string"?new Float64Array(Math.max(8,Math.round(RATE/freq-.5))):null;
 // Excite a damped resonator with deterministic mathematical noise,
 // filtered and shaped; this is not an external audio sample.
 if(pluck){let low=0;for(let i=0;i<pluck.length;i++){low=.68*low+.32*(rand()*2-1);pluck[i]=low*Math.sin(Math.PI*(i+.5)/pluck.length);}}
 return {note,age:0,l:Math.cos((note.pan+1)*Math.PI/4),r:Math.sin((note.pan+1)*Math.PI/4),
  harmonics:BANK[note.timbre].filter(([ratio])=>freq*ratio<6400).map(([ratio,body,colour,decay])=>({phase:rand()*SIZE,step:freq*ratio/RATE*SIZE,
    body,colour,envelope:1,decay:sustained?1:Math.exp(-1/(RATE*decay*note.expression))})),
  transient:1,transientDecay:Math.exp(-1/(RATE*(note.timbre==="wood"?.022:note.timbre==="felt"?.037:.060)*note.expression)),
  lfo:rand()*SIZE,lfoStep:(4.4+rand()*1.1)*SIZE/RATE,rng,pluck,pluckIndex:0,pluckLast:0,pluckEnvelope:1};
}
function header(samples:number){
 const b=Buffer.alloc(44),len=samples*6;b.write("RIFF",0);b.writeUInt32LE(len+36,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(RATE,24);b.writeUInt32LE(RATE*6,28);b.writeUInt16LE(6,32);b.writeUInt16LE(24,34);b.write("data",36);b.writeUInt32LE(len,40);return b;
}
function verify(score:OriginalMusicScoreV3){
 if(score.sampleRate!==RATE||!Number.isInteger(score.sampleCount)||score.sampleCount<15*RATE||score.sampleCount>90*RATE||
    score.notes.length>1800||score.maxPolyphony>16||!Number.isFinite(score.style.space)||score.style.space<0||score.style.space>.15||
    !Number.isInteger(score.fadeInSamples)||!Number.isInteger(score.fadeOutSamples)||score.fadeInSamples<1||score.fadeOutSamples<1||
    score.fadeInSamples+score.fadeOutSamples>score.sampleCount)throw new Error("V3 score outside bounds");
 let prev=-1;
 for(const n of score.notes){
  if(!Number.isInteger(n.startSample)||!Number.isInteger(n.endSample)||n.startSample<prev||n.startSample<0||n.endSample<=n.startSample||n.endSample>score.sampleCount||
    !Number.isInteger(n.midi)||n.midi<28||n.midi>88||!Number.isFinite(n.velocity)||n.velocity<0||n.velocity>.18||
    !Number.isFinite(n.pan)||Math.abs(n.pan)>1||!Number.isInteger(n.attackSamples)||!Number.isInteger(n.releaseSamples)||n.attackSamples<0||n.releaseSamples<0||
    n.attackSamples+n.releaseSamples>n.endSample-n.startSample||!Number.isFinite(n.expression)||n.expression<.8||n.expression>1.2||
    !Number.isInteger(n.seed)||n.seed<0||n.seed>0xffffffff||!Object.hasOwn(BANK,n.timbre))throw new Error("Invalid V3 note");
  prev=n.startSample;
 }
}
type Tap={l:Float64Array;r:Float64Array;gain:number;dampL:number;dampR:number};
export async function renderOriginalMusicV3Raw(score:OriginalMusicScoreV3,file:string,checkCancelled?:()=>Promise<void>):Promise<void>{
 verify(score);await checkCancelled?.();
 const handle=await fs.open(/*turbopackIgnore: true*/ file,"wx");
 try{
  await handle.writeFile(header(score.sampleCount));
  const active:Voice[]=[];
  // Three inharmonically spaced stereo early reflections, all originating
  // from our rendered signal. Small damped feedback only, no sampled IR.
  const taps:Tap[]=[{l:new Float64Array(1319),r:new Float64Array(1597),gain:.42,dampL:0,dampR:0},
    {l:new Float64Array(3163),r:new Float64Array(2819),gain:.33,dampL:0,dampR:0},
    {l:new Float64Array(5279),r:new Float64Array(6143),gain:.25,dampL:0,dampR:0}];
  let cursor=0,index=0;const buf=Buffer.alloc(BLOCK*6);
  while(cursor<score.sampleCount){
    const frames=Math.min(BLOCK,score.sampleCount-cursor);
    for(let j=0;j<frames;j++){
      const t=cursor+j;
      for(let k=active.length-1;k>=0;k--)if(active[k].note.endSample<=t)active.splice(k,1);
      while(index<score.notes.length&&score.notes[index].startSample===t)active.push(voice(score.notes[index++]));
      if(active.length>16)throw new Error("V3 polyphony exceeds bound");
      let left=0,right=0;
      for(const v of active){
        const a=v.note;
        const envelope=smooth(v.age/Math.max(1,a.attackSamples))*smooth((a.endSample-t)/Math.max(1,a.releaseSamples));
        const isBow=a.timbre==="bow";
        const lfo=osc(v.lfo),vibrato=isBow?1+lfo*.0028*smooth(v.age/(RATE*.32)):1;
        const bend=a.timbre==="pulse"?1+.17*v.transient:1;
        let level=0;
        for(const h of v.harmonics){
          level+=osc(h.phase)*(h.body*h.envelope+h.colour*v.transient);
          h.phase+=h.step*vibrato*bend;
          if(h.phase>=SIZE)h.phase-=SIZE;
          h.envelope*=h.decay;
        }
        v.lfo+=v.lfoStep;if(v.lfo>=SIZE)v.lfo-=SIZE;
        if(isBow)level*=1+.055*lfo;
        // Damped-delay model adds a short organic plucked-string body.
        // Separate additive partials sustain pitch when the excitation
        // decays; no imported instrument sound.
        if(v.pluck){
          const p=v.pluckIndex,next=(p+1)%v.pluck.length;
          const pl=v.pluck[p],averaged=.5*(pl+v.pluck[next]);
          v.pluck[p]=averaged*.992;
          v.pluckIndex=next;
          const body=.72*v.pluckLast+.28*pl;v.pluckLast=body;
          level=.70*level+.30*body*v.pluckEnvelope;
          v.pluckEnvelope*=.99997;
        }
        // Very short excitation at a felt/wood attack; filtered through
        // body envelope and deliberately subtle for dialogue beds.
        if(a.timbre==="felt"||a.timbre==="wood"){
          v.rng=(Math.imul(v.rng,1664525)+1013904223)>>>0;
          level+=(v.rng/4294967296*2-1)*v.transient*.012;
        }
        v.transient*=v.transientDecay;
        const sample=level*a.velocity*envelope;
        left+=sample*v.l;right+=sample*v.r;v.age++;
      }
      let reflectL=0,reflectR=0;
      for(const tap of taps){
        const p=t%tap.l.length,q=t%tap.r.length;
        tap.dampL=.64*tap.dampL+.36*tap.l[p];tap.dampR=.64*tap.dampR+.36*tap.r[q];
        tap.l[p]=left+.18*tap.dampR;tap.r[q]=right+.18*tap.dampL;
        reflectL+=tap.dampR*tap.gain;reflectR+=tap.dampL*tap.gain;
      }
      const master=smooth(t/score.fadeInSamples)*smooth((score.sampleCount-1-t)/score.fadeOutSamples);
      const l=(left+reflectL*score.style.space)*master,r=(right+reflectR*score.style.space)*master;
      if(!Number.isFinite(l)||!Number.isFinite(r)||Math.max(Math.abs(l),Math.abs(r))>=1)throw new Error("V3 raw synth clipped");
      buf.writeIntLE(Math.round(l*8388607),j*6,3);buf.writeIntLE(Math.round(r*8388607),j*6+3,3);
    }
    let done=0;while(done<frames*6){const w=await handle.write(buf,done,frames*6-done,null);if(!w.bytesWritten)throw new Error("V3 PCM write stalled");done+=w.bytesWritten;}
    cursor+=frames;if(cursor%(BLOCK*12)===0)await checkCancelled?.();
  }
  await checkCancelled?.();
 }finally{await handle.close();}
}
