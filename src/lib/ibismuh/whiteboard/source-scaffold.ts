// A source-directed storyboard for the approval-free Whiteboard workflow.
// No topic whitelist, inference provider or new renderer. Explicit ordered
// source wins; a uniquely named library illustration is next; otherwise write
// a complete source sentence. Never assign an unrelated fallback icon.
import { sha256Hex } from "../canonical";
import { splitSentences } from "../render-kernel/text";
import type { WhiteboardAsset } from "./assets";
import { buildProcessAssets } from "./process-diagram";
import { applyHandTextMode, measureHandWidth } from "./text-draw";
import { sourceRelation, relationCard, relationBudget, type SourceRelationIntent } from "./source-relation";

export interface SourceSceneVisual {
  index: number;
  assetId: string;
  kind: "explicit-process" | "named-library" | "source-statement" | "source-relation";
  relation?:SourceRelationIntent;
  relationRefusal?:"no-supported-grammar"|"label-layout"|"semantic-admission";
  evidence: string;
}
export interface SourceSceneInput { index:number; narration:string; claimId?:string }
export interface SourceScenePreparation {
  assets: WhiteboardAsset[];
  visuals: Map<number, SourceSceneVisual>;
}

const normalize = (s:string) => s.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const evidenceWords = (s:string) => normalize(s).split(" ").filter(Boolean);
const ineligible = /^(?:hand-|wb-(?:title|close|kw|digit|flow)-|fx-|char-|title-hero$|close-card$|counter-display|arrow-|ground-line$)/;
const nonLiteral = /\b(?:not|never|without|unlike|versus|instead|neither|nor|no|cannot|whereas|compare|compared|avoid|except|vs)\b|n['’]t\b|\b(?:more|less|rather) than\b/i;

/** Only exact ID/alias phrases, not broad tags or keyword ranking. A tie or
 * negated/comparative context is intentionally a text statement instead of
 * pretending a single icon establishes the claim. */
export function namedLibraryEvidence(narration:string, catalog:readonly WhiteboardAsset[]) {
  if (nonLiteral.test(narration)) return null;
  const raw = normalize(narration);
  const hits: Array<{assetId:string; phrase:string; specificity:number}> = [];
  for (const a of catalog) {
    if(ineligible.test(a.id) || a.role==="arrow" || a.role==="label" || a.role==="emphasis" ||
      a.tags.includes("upload") || a.tags.includes("generic")) continue;
    // Stateful art requires the state itself to be explicit in the source;
    // an unqualified "circuit" does not prove a lit or unlit circuit.
    if(["open","closed"].some(state=>a.tags.includes(state)&&!(" "+raw+" ").includes(" "+state+" ")))continue;
    const names = [a.id.replace(/^wb\d+-/,"").replace(/-wb$/,""), ...(a.alts??[])];
    for (const name of names) {
      const phrase = normalize(name), terms = evidenceWords(phrase);
      if(!phrase || phrase.length<4 || terms.length<2 || terms.every(t=>t.length<4)) continue;
      if(!(" "+raw+" ").includes(" "+phrase+" ")) continue;
      hits.push({assetId:a.id,phrase,specificity:terms.length});
    }
  }
  if(!hits.length)return null;
  hits.sort((a,b)=>b.specificity-a.specificity||b.phrase.length-a.phrase.length||a.assetId.localeCompare(b.assetId));
  const first=hits[0];
  if(hits.some(h=>h.assetId!==first.assetId && h.specificity===first.specificity))return null;
  return first;
}

function statementAsset(scene:SourceSceneInput): {asset:WhiteboardAsset; evidence:string}|null {
  // Exact whole sentence, no generated or clipped headline. Supported
  // characters are checked by the existing hand-stroke compiler, not wiped.
  const sentences=splitSentences(scene.narration);
  const escape=(s:string)=>s.replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]??c));
  for(const sentence of sentences){
    if(!sentence || sentence.length>110 || !/^[\x20-\x7e]+$/.test(sentence))continue;
    // Keep the original 66-unit layout byte-for-byte when it fits.
    // Otherwise take the largest readable size in this bounded family.
    // Whole words, the 920-unit measure, four lines, the 110-character
    // source cap and the existing hand-stroke compiler all stay intact.
    // At the native hero seat even the 56-unit floor is well above the
    // engine's text readability wall; never squeeze into smaller type.
    for(const size of [66,64,62,60,58,56]){
      try {
        const lines:string[]=[];
        let line="";
        for(const word of sentence.split(" ")){
          const next=line?line+" "+word:word;
          if(measureHandWidth(next,size)>920 && line){lines.push(line);line=word;}
          else line=next;
        }
        if(line)lines.push(line);
        if(lines.length>4 || lines.some(l=>measureHandWidth(l,size)>920))continue;
        const h=70+lines.length*90;
        const textSvg=lines.map((l,i)=>`<text id="claim${i}" x="56" y="${92+i*90}" font-size="${size}" fill="#193554">${escape(l)}</text>`).join("");
        const {svg}=applyHandTextMode(textSvg);
        if(!svg.includes("<path") || svg.includes("<text"))continue;
        return {asset:{id:sourceAssetId("wb-kw",scene.index,svg,{w:1032,h}),viewBox:{w:1032,h},tags:["source-statement"],svg},evidence:sentence};
      } catch { /* unsupported glyph: try another readable whole-sentence layout */ }
    }
  }
  return null;
}

function sourceAssetId(prefix:string,index:number,svg:string,viewBox:{w:number;h:number}):string {
  // IDs are video-library scoped; content addressing protects an existing
  // manually chosen / interrupted upload from replacement during retry.
  return `${prefix}-source-${index}-${sha256Hex(JSON.stringify({svg,viewBox})).slice(0,24)}`;
}

export function prepareSourceSceneVisuals(input:{videoId:string;scenes:readonly SourceSceneInput[];catalog:readonly WhiteboardAsset[];portrait?:boolean}): SourceScenePreparation {
  const assets:WhiteboardAsset[]=[];
  const visuals=new Map<number,SourceSceneVisual>();
  for(const scene of input.scenes){
    if(!Number.isSafeInteger(scene.index)||scene.index<0||visuals.has(scene.index))throw new Error("Invalid or duplicate source scene index; regenerate the storyboard.");
    const [diagram]=buildProcessAssets({videoId:input.videoId,scenes:[scene],portrait:input.portrait});
    if(diagram){
      const asset={...diagram,id:sourceAssetId("wb-flow",scene.index,diagram.svg,diagram.viewBox)};
      assets.push(asset);
      visuals.set(scene.index,{index:scene.index,assetId:asset.id,kind:"explicit-process",evidence:scene.narration});
      continue;
    }
    const named=namedLibraryEvidence(scene.narration,input.catalog);
    if(named){
      visuals.set(scene.index,{index:scene.index,assetId:named.assetId,kind:"named-library",evidence:named.phrase});
      continue;
    }
    // Only an already verified creator-reviewed claim may get a semantic
    // diagram. Existing ordered process and exact named illustrations stay
    // senior; unreviewed callers keep their previous visual choices.
    let relationRefusal:SourceSceneVisual["relationRefusal"];
    if(scene.claimId){
      const extracted=sourceRelation(scene.narration);
      const card=extracted?relationCard(extracted):null;
      relationRefusal=extracted?"label-layout":"no-supported-grammar";
      if(extracted&&card){
        try{
          const asset:WhiteboardAsset={...card,id:sourceAssetId("wb-flow",scene.index,card.svg,card.viewBox),tags:["source-relation"]};
          const relation=relationBudget(asset,scene,scene.claimId,extracted);
          if(relation){
            assets.push(asset);
            visuals.set(scene.index,{index:scene.index,assetId:asset.id,kind:"source-relation",evidence:scene.narration,relation});
            continue;
          }
        }catch{ /* explicit semantic refusal; prior source-statement law still applies */ }
        relationRefusal="semantic-admission";
      }
    }
    const statement=statementAsset(scene);
    if(!statement)throw new Error(`Scene ${scene.index}: no unambiguous drawable process, named illustration, or complete supported source sentence. Edit the source or create the board manually.`);
    assets.push(statement.asset);
    visuals.set(scene.index,{index:scene.index,assetId:statement.asset.id,kind:"source-statement",evidence:statement.evidence,...(relationRefusal?{relationRefusal}:{})});
  }
  return {assets,visuals};
}
