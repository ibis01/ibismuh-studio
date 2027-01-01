// Original, source-literal schematic artwork. No remote assets, AI calls,
// inferred chronology, renderer version changes, or right to upload.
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
export interface ProcessIllustrationStep{label:string;focusLabel:string;symbol:SymbolId;region:PhotoSignalSelection["region"];}
export interface ProcessIllustration{source:string;durationMs:number;steps:ProcessIllustrationStep[];svg:string;}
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
export function processIllustrationSignal(illustration:ProcessIllustration,assetSha256:string,index:number):PhotoSignalSelection|null{
 const step=illustration.steps[index];
 if(!step)return null;
 const selection={assetSha256,label:step.focusLabel,sentenceIndex:index,region:{...step.region}};
 return inspectPhotoSignalSource(selection,assetSha256,illustration.source).ok?selection:null;
}
