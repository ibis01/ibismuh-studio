// Original, source-literal schematic artwork. No remote assets, AI calls,
// inferred chronology, renderer version changes, or right to upload.
import {classicLocalSentences} from "./native-classic-contract";
import {suggestExplicitGuidedSteps} from "./authored-guided-flow-plan";
import {inspectPhotoSignalSource,type PhotoSignalSelection} from "./authored-photo-signal";

const WIDTH=1600, HEIGHT=1000;
export const PROCESS_ILLUSTRATION_SIZE={width:WIDTH,height:HEIGHT} as const;
// Small curated symbol vocabulary: not a simulator, stock-art search or
// semantic understanding. Every symbol's literal noun must occur exactly once.
const symbols=[
 {id:"chip",words:["chip","processor"],art:'<rect x="-67" y="-67" width="134" height="134" rx="14" fill="#183e56"/><rect x="-39" y="-39" width="78" height="78" rx="7" fill="#58b6bd"/><path d="M-88 -44H-67 M-88 0H-67 M-88 44H-67 M67 -44H88 M67 0H88 M67 44H88 M-44 -88V-67 M0 -88V-67 M44 -88V-67 M-44 67V88 M0 67V88 M44 67V88" stroke="#183e56" stroke-width="13" stroke-linecap="round"/>'},
 {id:"plate",words:["plate"],art:'<path d="M-105 25L-42 -52H105L42 25Z" fill="#e9ad75" stroke="#935734" stroke-width="8" stroke-linejoin="round"/><path d="M-105 25V45L42 45L105 -30V-52L42 25Z" fill="#bd784b" stroke="#935734" stroke-width="8" stroke-linejoin="round"/>'},
 {id:"fan",words:["fan"],art:'<circle r="91" fill="#dbecef" stroke="#183e56" stroke-width="9"/><g fill="#387e96"><path d="M0 -14Q-69 -103 -79 -34Q-77 0 -14 0Z"/><path d="M0 -14Q-69 -103 -79 -34Q-77 0 -14 0Z" transform="rotate(90)"/><path d="M0 -14Q-69 -103 -79 -34Q-77 0 -14 0Z" transform="rotate(180)"/><path d="M0 -14Q-69 -103 -79 -34Q-77 0 -14 0Z" transform="rotate(270)"/></g><circle r="21" fill="#183e56"/>'},
 {id:"seed",words:["seed"],art:'<ellipse rx="68" ry="91" transform="rotate(36)" fill="#c19059" stroke="#825535" stroke-width="9"/><path d="M-28 55Q10 0 33 -56" fill="none" stroke="#f9e0a9" stroke-width="8" stroke-linecap="round"/>'},
 {id:"sprout",words:["sprout","seedling"],art:'<path d="M0 75V-24 M0 22Q-12 -15 -63 -40 M0 -5Q15 -53 70 -64" fill="none" stroke="#347653" stroke-width="12" stroke-linecap="round"/><path d="M-56 -36Q-95 -94 -22 -69Q5 -55 0 -24Q-33 -16 -56 -36 M65 -61Q106 -104 80 -40Q68 -13 13 -30Q16 -53 65 -61" fill="#66a96d"/><path d="M-82 78H82" stroke="#a66f42" stroke-width="15" stroke-linecap="round"/>'},
 {id:"plant",words:["plant"],art:'<path d="M0 74V-48" stroke="#347653" stroke-width="12" stroke-linecap="round"/><path d="M0 17Q-95 12 -85 -59Q-22 -77 0 17 M0 -10Q88 -9 69 -80Q11 -72 0 -10" fill="#59a668"/><path d="M-64 46H64L42 96H-42Z" fill="#b67a54"/>'},
 {id:"cloud",words:["cloud"],art:'<path d="M-90 28Q-121 -8 -83 -34Q-87 -80 -28 -78Q3 -112 39 -67Q77 -74 91 -33Q127 -13 92 29Z" fill="#d8e8ed" stroke="#387e96" stroke-width="9" stroke-linejoin="round"/>'},
 {id:"rain",words:["rain"],art:'<path d="M-90 -18Q-116 -54 -78 -68Q-69 -107 -14 -89Q31 -124 66 -72Q112 -75 100 -20Z" fill="#d8e8ed" stroke="#387e96" stroke-width="9"/><path d="M-54 10L-76 56 M6 10L-16 70 M66 10L44 56" fill="none" stroke="#2793be" stroke-width="15" stroke-linecap="round"/>'},
 {id:"sun",words:["sun"],art:'<circle r="54" fill="#f4c55e" stroke="#bf8733" stroke-width="8"/><path d="M0 -105V-77 M0 77V105 M-105 0H-77 M77 0H105 M-74 -74L-55 -55 M74 74L55 55 M-74 74L-55 55 M74 -74L55 -55" stroke="#bf8733" stroke-width="11" stroke-linecap="round"/>'},
] as const;
type SymbolId=typeof symbols[number]["id"];
export interface ProcessIllustrationStep{label:string;focusLabel:string;symbol:SymbolId|"source-node";region:PhotoSignalSelection["region"];}
export interface ProcessIllustration{source:string;durationMs:number;steps:ProcessIllustrationStep[];svg:string;topology?:"sequence"|"cycle";}
const tokens=(s:string):string[]=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)??[];
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]??c));
const prohibited=/\b(?:no|not|never|without|neither|nor|cannot|incorrect|false|unlike)\b|n['’]t\b/i;
function lines(label:string):string[]{
 const words=label.split(/\s+/),out:string[]=[];let line="";
 for(const word of words){if(line&&(line+" "+word).length>15){out.push(line);line=word;}else line=line?line+" "+word:word;}
 if(line)out.push(line);return out;
}
/** Only literal ordered sentences with distinct recognized nouns. Unknown or
 * ambiguous objects deliberately fall back to the existing guided steps. */
export function suggestProcessIllustration(narration:string,durationMs:number):ProcessIllustration|null{
 const source=narration.trim().replace(/\s+/g," ");
 if(!source||source.length>250||prohibited.test(source)||/[?]/.test(source))return null;
 const labels=suggestExplicitGuidedSteps(source,durationMs);
 if(!labels||labels.length!==3||labels.some(l=>lines(l).length>3||tokens(l).some(w=>w.length>15)))return null;
 const steps:ProcessIllustrationStep[]=[];
 for(const [i,label] of labels.entries()){
  const words=tokens(label),matches=symbols.flatMap(s=>s.words.filter(w=>words.includes(w)).map(w=>({symbol:s.id,word:w})));
  if(matches.length!==1||steps.some(s=>s.symbol===matches[0].symbol))return null;
  const {symbol,word}=matches[0],center=300+500*i;
  const region={x:Math.round((center-155)*1000/WIDTH),y:290,width:194,height:380};
  const selection={assetSha256:"0".repeat(64),label:word,sentenceIndex:i,region};
  if(!inspectPhotoSignalSource(selection,selection.assetSha256,source).ok)return null;
  steps.push({label,focusLabel:word,symbol,region});
 }
 const cells=steps.map((step,i)=>{
  const x=300+500*i,art=symbols.find(s=>s.id===step.symbol)?.art;
  if(!art)throw Error("Unknown illustration symbol");
  return `<g transform="translate(${x} 0)"><circle cy="470" r="152" fill="#e5f1f4"/><g transform="translate(0 470) scale(1.22)">${art}</g><text y="730" font-size="45" font-weight="700" text-anchor="middle" fill="#183e56">${lines(step.label).map((l,j)=>`<tspan x="0" dy="${j?54:0}">${escape(l)}</tspan>`).join("")}</text></g>`;
 }).join("");
 const arrows=[550,1050].map(x=>`<path d="M${x-72} 470H${x+72}M${x+40} 438L${x+72} 470L${x+40} 502" fill="none" stroke="#387e96" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`).join("");
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="#f7fbfc"/><g font-family="Arial,sans-serif"><text x="800" y="105" fill="#387e96" text-anchor="middle" font-size="34" font-weight="700" letter-spacing="4">ILLUSTRATED PROCESS</text>${arrows}${cells}</g></svg>`;
 return {source,durationMs,steps,svg};
}
/** An original semantic-free diagram: the narration must explicitly state
 * the order, and a cycle must explicitly state repetition. Never infer
 * physical causality or choose a subject-specific illustration by keywords.
 * Labels are source-literal; a creator reviews meaning before admission. */
export function suggestSourceTopologyIllustration(narration:string,durationMs:number):ProcessIllustration|null{
 const source=narration.trim().replace(/\s+/g," ");
 if(!source||source.length>250||prohibited.test(source)||source.includes("?"))return null;
 const sentences=classicLocalSentences(source);
 const closure=/^(?:the|this) (?:cycle|process) (?:repeats|starts again)\.?$/i.test(sentences.at(-1)??"");
 const topology=closure?"cycle":"sequence";
 const body=closure?sentences.slice(0,-1).join(" "):source;
 const labels=suggestExplicitGuidedSteps(body,durationMs);
 if(!labels||closure&&labels.length<3)return null;
 // Without an explicitly supported closure, never accidentally imply a loop.
 const wrap=(label:string):string[]=>{
   const output:string[]=[];let line="";
   for(const word of label.split(/\s+/)){
     if(word.length>14)return [];
     if(line&&(line+" "+word).length>13){output.push(line);line=word;}else line=line?line+" "+word:word;
   }
   if(line)output.push(line);return output;
 };
 const wrapped=labels.map(wrap);
 if(wrapped.some(l=>l.length<1||l.length>3))return null;
 const size={w:680,h:336};
 const positions=labels.length===2?[{x:56,y:332},{x:864,y:332}]:labels.length===3?[{x:56,y:80},{x:864,y:80},{x:460,y:584}]:[{x:56,y:80},{x:864,y:80},{x:864,y:584},{x:56,y:584}];
 const steps:ProcessIllustrationStep[]=[];
 for(const [i,label] of labels.entries()){
   const {x,y}=positions[i],region={x:Math.round(x*1000/WIDTH),y,width:Math.round(size.w*1000/WIDTH),height:size.h};
   // Prefer the longest exact contiguous literal phrase that fits the
   // existing source-bound focus contract. Each chosen phrase is verified
   // against the full narration, not only against the selected label.
   const words=tokens(label);let focusLabel="";
   for(let count=words.length;count>0&&!focusLabel;count--){
     for(let start=0;start+count<=words.length;start++){
       const candidate=words.slice(start,start+count).join(" ");
       if(candidate.length<3||candidate.length>24||/\b(?:a|an|the|of|to|into|in|on|and|or|with|by|from)$/i.test(candidate))continue;
       if(inspectPhotoSignalSource({assetSha256:"0".repeat(64),label:candidate,sentenceIndex:i,region},"0".repeat(64),source).ok){focusLabel=candidate;break;}
     }
   }
   if(!focusLabel)return null;
   steps.push({label,focusLabel,symbol:"source-node",region});
 }
 const center=(i:number)=>({x:positions[i].x+size.w/2,y:positions[i].y+size.h/2});
 const edges=Array.from({length:labels.length-(closure?0:1)},(_,i)=>{
   const from=center(i),to=center((i+1)%labels.length),dx=to.x-from.x,dy=to.y-from.y,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length;
   const clip=Math.min(Math.abs(dx)>0?size.w/2/Math.abs(ux):Infinity,Math.abs(dy)>0?size.h/2/Math.abs(uy):Infinity);
   const start={x:from.x+ux*(clip+14),y:from.y+uy*(clip+14)},end={x:to.x-ux*(clip+14),y:to.y-uy*(clip+14)};
   const stroke=closure&&i===labels.length-1?"#ffb15b":"#62d6d0",base={x:end.x-ux*32,y:end.y-uy*32};
   const n=(v:number)=>v.toFixed(2);
   return `<g data-relationship="${closure&&i===labels.length-1?"explicit-repeat":"explicit-order"}"><path d="M${n(start.x)} ${n(start.y)}L${n(end.x)} ${n(end.y)}" fill="none" stroke="${stroke}" stroke-width="15" stroke-linecap="round"/><path d="M${n(base.x-uy*23)} ${n(base.y+ux*23)}L${n(end.x)} ${n(end.y)}L${n(base.x+uy*23)} ${n(base.y-ux*23)}" fill="none" stroke="${stroke}" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/></g>`;
 }).join("");
 const nodes=steps.map((step,i)=>{
   const {x,y}=positions[i],lines=wrapped[i],font=Math.max(62,Math.min(84,Math.floor(590/(.66*Math.max(...lines.map(l=>l.length))))));
   const lineHeight=font*1.06,first=y+208-(lines.length-1)*lineHeight/2;
   return `<g data-step="${i+1}"><rect x="${x}" y="${y}" width="${size.w}" height="${size.h}" rx="32" fill="#1a3148" stroke="#4c718a" stroke-width="4"/><rect x="${x+26}" y="${y+22}" width="94" height="60" rx="30" fill="#62d6d0"/><text x="${x+73}" y="${y+66}" fill="#0d1a2d" font-size="40" font-weight="700" text-anchor="middle">${i+1}</text><text x="${x+size.w/2}" y="${first}" fill="#f3f8ff" font-size="${font}" font-weight="700" text-anchor="middle">${lines.map((line,j)=>`<tspan x="${x+size.w/2}" dy="${j?lineHeight:0}">${escape(line)}</tspan>`).join("")}</text></g>`;
 }).join("");
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><rect width="${WIDTH}" height="${HEIGHT}" fill="#0d1a2d"/><g font-family="Arial,sans-serif">${edges}${nodes}</g></svg>`;
 return {source,durationMs,steps,svg,topology};
}
export function processIllustrationSignal(illustration:ProcessIllustration,assetSha256:string,index:number):PhotoSignalSelection|null{
 const step=illustration.steps[index];
 if(!step)return null;
 const selection={assetSha256,label:step.focusLabel,sentenceIndex:index,region:{...step.region}};
 return inspectPhotoSignalSource(selection,assetSha256,illustration.source).ok?selection:null;
}
