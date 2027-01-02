// Prototype: a bounded, source-covered relation diagram. Printed labels are
// the native write_text reveal; the marker draws only actual diagram paths.
// No inferred script, broad catalog matching, topic whitelist or provider.
import {sha256Hex} from "../canonical";
import {loadLibrary,type WhiteboardAsset} from "./assets";
import {measureHandWidth} from "./text-draw";
import {buildGeometry,estimateNarrationMs} from "./timing";
import {beatSceneEvents} from "./beat-plan";
import {resolveQualityLaws} from "./quality-profile";
import {scaffoldWhiteboardProject} from "./whiteboard-planner";
import {validateWhiteboardProject} from "./storyboard";

type SourceLabel={start:number;end:number;text:string};
type RelationKind="direct"|"directional"|"context"|"paired";
export interface SourceRelationIntent {
 claimId:string;
 narrationHash:string;
 kind:RelationKind;
 labels:SourceLabel[];
 arrowConnector?:SourceLabel;
 annotationMode:"printed-native-reveal";
 pathCount:number;
 textCount:number;
 plannedMs:number;
 drawClockMs:number;
 pauseMs:number;
 budgetMs:number;
 visibleTailMs:number;
}
type Extracted={kind:RelationKind;labels:SourceLabel[];arrowConnector?:SourceLabel};
// Whole-claim grammars, ordered before the direct-relation case. Qualifiers
// (can, later, many, much of, as well, explicit condition) remain literal.
const GRAMMARS: readonly {kind:RelationKind;pattern:RegExp}[]=[
 {kind:"paired",pattern:/^(In [A-Za-z0-9 -]+,) (.+? (?:is|are) (?:split|separated|broken down)) (and .+? (?:is|are) (?:given off|released))$/i},
 {kind:"directional",pattern:/^(.+?) ((?:can )?(?:transform|transforms|convert|converts|change|changes)) (.+?) (into .+)$/i},
 {kind:"directional",pattern:/^(.+?) ((?:can )?(?:store|stores|transfer|transfers|carry|carries|move|moves)) (.+?) ((?:in|into|to|through) .+)$/i},
 {kind:"context",pattern:/^(.+?) ((?:can later |can )?(?:break down|breaks down|absorb|absorbs|release|releases|consume|consumes|transport|transports)) (.+?) (during .+)$/i},
 {kind:"context",pattern:/^(.+?) (provides?) (.+?) (that supports? .+)$/i},
 {kind:"direct",pattern:/^(.+?) ((?:can be |is |are )?stored (?:inside|in)) (.+)$/i},
 {kind:"direct",pattern:/^(.+?) ((?:has|have) the ability to (?:capture|store|absorb|release|transport)) (.+)$/i},
 {kind:"direct",pattern:/^(.+?) (has an important role in maintaining|plays a role in maintaining|helps maintain|(?:can )?(?:captures?|absorbs?|releases?|supports?|maintains?|provides?|transfers?|carries?|connects?|moves?)) (.+)$/i},
];
const refuse=/\b(?:not|never|without|unlike|instead|neither|nor|no|cannot|whereas|compare|compared|avoid|except|if|unless|although|however|versus|more than|less than|rather than|false|alleged|allegedly|reportedly|according to|claims?|believes?|says?|supposes?|hypothetically|might|may|could|should|while|when|because|until|since|whether)\b|n['’]t\b/i;
export function sourceRelation(narration:string):Extracted|null {
 if(narration.length>110||!/^[-A-Za-z0-9 ,]+\.$/.test(narration)||refuse.test(narration))return null;
 const whole=narration.slice(0,-1);
 for(const {kind,pattern} of GRAMMARS){
  const match=pattern.exec(whole);
  if(!match)continue;
  const parts=match.slice(1);
  // No omitted clause or changed term: labels partition every character
  // (except separating spaces and the terminal punctuation).
  if(parts.length>4||parts.join(" ")!==whole)continue;
  // Avoid treating a speaker/reporting frame or an unparsed subordinate
  // subject as the agent of an apparent factual relation.
  if(kind!=="paired"&&/\b(?:that|who|which|can|will|must|said|reported|suggests?)\b/i.test(parts[0]))continue;
  if(kind!=="paired"&&(parts.some(p=>p.includes(","))||parts.some(p=>/\band (?:then|can|will|must|is|are|has|have|causes?|creates?|produces?|converts?|transforms?|releases?)\b/i.test(p))))continue;
  let offset=0;const labels=parts.map(text=>{const start=offset;const end=start+text.length;offset=end+1;return {start,end,text};});
  // "Into" is already conveyed by the directed input→output geometry,
  // but its exact connector span remains in the intent receipt. No other
  // preposition or qualifier is removed from the printed text.
  let arrowConnector:SourceLabel|undefined;
  const last=labels.at(-1);
  if(kind==="directional"&&last?.text.toLowerCase().startsWith("into ")&&/^(?:can )?(?:transform|transforms|convert|converts|change|changes)$/i.test(labels[1].text)){
   arrowConnector={start:last.start,end:last.start+4,text:last.text.slice(0,4)};
   labels[labels.length-1]={start:last.start+5,end:last.end,text:last.text.slice(5)};
  }
  if(labels.some(t=>!t.text||t.text.length>44||t.text.split(" ").length>8))continue;
  const coverage=[...labels,...(arrowConnector?[arrowConnector]:[])].sort((a,b)=>a.start-b.start);
  if(coverage.some(l=>narration.slice(l.start,l.end)!==l.text)||coverage.map(l=>l.text).join(" ")!==whole)continue;
  return {kind,labels,...(arrowConnector?{arrowConnector}:{})};
 }
 return null;
}
const FONT=44, WIDTH=1032;
function wrap(text:string,max:number):string[]|null{
 let line="";const lines:string[]=[];
 for(const word of text.split(" ")){
  const next=line?line+" "+word:word;
  if(measureHandWidth(next,FONT)>max&&line){lines.push(line);line=word;}else line=next;
 }
 if(line)lines.push(line);
 return lines.length<=2&&lines.every(l=>measureHandWidth(l,FONT)<=max)?lines:null;
}
/** Make actual connector ink. The text is deliberately native annotation,
 * no path conversion or claim of marker-written glyphs. All labels are
 * literal, safe source slices; wrapped rows preserve every word. */
export function relationCard(ex:Extracted):{svg:string;viewBox:{w:number;h:number}}|null{
 // A transformation's visual order is actor, input, verb, output. Other
 // relations read in source order. A conditional pair is a bracket, not a
 // causal arrow.
 const order=ex.kind==="directional"?[0,2,1,3]:ex.labels.map((_,i)=>i);
 const rows=new Map<number,{top:number;bottom:number;lines:string[];x:number}>();
 let y=22;
 for(const i of order){
  const relation=i===1&&ex.kind!=="paired";
  const x=relation?154:116;
  const lines=wrap(ex.labels[i].text,WIDTH-x-36);
  if(!lines)return null;
  const top=y;
  y+=lines.length*52+22;
  rows.set(i,{top,bottom:y,lines,x});
  y+=12;
 }
 const h=y+12;
 // Short marks and a connector are the only ink; labels retain their own
 // native reveal events and must not consume hundreds of glyph paths.
 const paths:string[]=[];
 const draw=(d:string,stroke="#193554")=>paths.push(`<path id="r${paths.length}" d="${d}" fill="none" stroke="${stroke}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
 const row=(i:number)=>{const value=rows.get(i);if(!value)throw new Error("Missing relation label row");return value;};
 const mark=(i:number,color:string)=>{const r=row(i);draw(`M 52 ${r.top+12} V ${r.bottom-10} H 91`,color);};
 const connect=(a:number,b:number)=>{const from=row(a).bottom+4,to=row(b).top-5;if(to<=from+12)return false;draw(`M 80 ${from} V ${to}`);draw(`M 67 ${to-14} L 80 ${to} L 93 ${to-14}`);return true;};
 if(ex.kind==="paired"){
  mark(0,"#097c80");const from=row(1).top+10,to=row(2).bottom-10;
  draw(`M 98 ${from} H 66 V ${to} H 98`);
  draw(`M 66 ${row(1).bottom-10} H 98`);
 }else if(ex.kind==="directional"){
  mark(0,"#097c80");mark(2,"#097c80");mark(3,"#c75232");if(!connect(2,3))return null;
 }else{
  mark(0,"#097c80");mark(2,"#c75232");if(!connect(0,2))return null;
  if(ex.kind==="context")mark(3,"#097c80");
 }
 // Source order in the registry; visual positions follow the typed graph.
 for(const [i,label] of ex.labels.entries()){
  const r=row(i);if(r.lines.join(" ")!==label.text)return null;
  for(const [j,line] of r.lines.entries()){
   paths.push(`<text id="label${i}-line${j}" x="${r.x}" y="${r.top+46+j*52}" font-family="DejaVu Sans, sans-serif" font-size="${FONT}" fill="#193554">${line}</text>`);
  }
 }
 return {svg:paths.join(""),viewBox:{w:WIDTH,h}};
}
/** Use the same admitted library, placement, scheduler and clock as the
 * actual renderer. No accelerated/skipped strokes; reject over-budget
 * diagrams instead of hiding a timing problem. */
export function relationBudget(asset:WhiteboardAsset,scene:{index:number;narration:string},claimId:string,ex:Extracted):SourceRelationIntent|null{
 if(!/^[a-f0-9]{64}$/.test(claimId))return null;
 const lib=loadLibrary([asset]), extracted=lib.extracted.get(asset.id);
 if(!extracted||extracted.paths.length<2||!extracted.texts.length||extracted.rejected.length)return null;
 const geometry=buildGeometry([...lib.extracted].map(([id,a])=>({id,paths:a.paths})));
 const project=scaffoldWhiteboardProject({topic:"Source relation",scenes:[{...scene,title:"Reviewed claim"}],fitSceneClockToInk:true,readabilityHold:true,geometry,viewBoxByAsset:lib.libraryIndex.viewBoxByAsset,sourceVisuals:new Map([[scene.index,{assetId:asset.id}]])});
 const checked=validateWhiteboardProject(project,lib.libraryIndex);
 if(!checked.project)return null;
 const board=checked.project.scenes[0],drawClockMs=board.durationMs??0;
 const budgetMs=Math.ceil(estimateNarrationMs(scene.narration)*1.5+1800);
 if(drawClockMs<=0||drawClockMs>budgetMs||extracted.texts.some(t=>t.size*board.placements[0].placement.scale<56))return null;
 const events=beatSceneEvents(board,drawClockMs,geometry,new Map([...lib.assets.values()].map(a=>[a.id,a.tags])),undefined,undefined,resolveQualityLaws(checked.project.qualityProfile),{fps:checked.project.fps});
 const inkEnd=Math.ceil(Math.max(...events.map(e=>e.startMs+e.durationMs)));
 // Each complete logical label gets a conservative 240 words/minute
 // reading allowance, plus a 300ms orientation margin. The existing
 // inter-scene pause extends the held board without rescheduling ink.
 const labelNeeds=ex.labels.map((l,i)=>{const rows=events.filter(e=>e.type==="write_text"&&e.textId.startsWith("label"+i+"-line"));return rows.length?Math.ceil(Math.max(...rows.map(e=>e.startMs+e.durationMs)))+300+250*l.text.split(" ").length:Infinity;});
 const pauseMs=Math.max(0,inkEnd+600-drawClockMs,...labelNeeds.map(n=>n-drawClockMs));
 const plannedMs=drawClockMs+pauseMs,visibleTailMs=plannedMs-inkEnd;
 if(!Number.isFinite(pauseMs)||pauseMs>1800||plannedMs>budgetMs)return null;
 if(events.filter(e=>e.type==="draw_path").length!==extracted.paths.length||
    events.filter(e=>e.type==="write_text").length!==extracted.texts.length||
    visibleTailMs<600)return null;
 return {claimId,narrationHash:sha256Hex(scene.narration),kind:ex.kind,labels:ex.labels,...(ex.arrowConnector?{arrowConnector:ex.arrowConnector}:{}),annotationMode:"printed-native-reveal",pathCount:extracted.paths.length,textCount:extracted.texts.length,plannedMs,drawClockMs,pauseMs,budgetMs,visibleTailMs};
}
