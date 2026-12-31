// Candidate pure measured-sentence caption partition. No runtime caller yet.
// Existing caption fingerprints remain unchanged. DCMP educational text guidance:
// https://dcmp.org/learn/captioningkey/597 and /601.
export const BALANCED_CAPTION_PROFILE = "balanced-readable-v1" as const;
export const CAPTION_LINE_CHARS = 42;
export const CAPTION_MIN_VISIBLE_FRAMES = 40;
const FPS = 30;
const MIN_MS = Math.ceil(CAPTION_MIN_VISIBLE_FRAMES * 1000 / FPS);
export interface MeasuredCaptionWindow { text: string; startMs: number; endMs: number }
export type BalancedCaptionPartition =
  | { ok: true; cues: MeasuredCaptionWindow[] }
  | { ok: false; reason: "unreadable-measured-sentence"; message: string };
const dangling = new Set(["a","an","the","of","to","in","on","at","for","from","with","by","and","or","but","is","are","was","were","be","been","being","as","that","this","these","those"]);
const normalizedWord = (w: string) => w.toLowerCase().replace(/[^a-z']/g,"");
function boundaryCost(left: string, right: string): number {
  if (/[.!?…]$/.test(left)) return 0;
  if (/[,;:]$/.test(left)) return 2;
  if (dangling.has(normalizedWord(left))) return 26;
  if (/^(and|or|but|then|because|while|when|which|that)$/i.test(right)) return 4;
  return 10;
}
function fitLines(words: readonly string[]): {text:string;cost:number}|null {
  const one=words.join(" ");
  if(one.length<=CAPTION_LINE_CHARS)return {text:one,cost:0};
  let best:{text:string;cost:number}|null=null;
  for(let k=1;k<words.length;k++){
    const a=words.slice(0,k).join(" "),b=words.slice(k).join(" ");
    if(a.length>CAPTION_LINE_CHARS||b.length>CAPTION_LINE_CHARS)continue;
    const cost=Math.abs(a.length-b.length)+boundaryCost(words[k-1],words[k])+(k===1||words.length-k===1?24:0);
    if(!best||cost<best.cost)best={text:a+"\n"+b,cost};
  }
  return best;
}
/** Partition only within one measured sentence. Timing remains proportional
 * to source words, never described as ASR or measured word timing. If the
 * exact span cannot support accessible captions, refuse the recipe so the
 * creator can revise narration rather than silently inventing timing. */
export function balancedMeasuredCaptionWindows(text:string,startMs:number,endMs:number):BalancedCaptionPartition {
  const words=text.trim().split(/\s+/).filter(Boolean);
  if(!words.length||text.length>1000||words.length>180||!Number.isSafeInteger(startMs)||!Number.isSafeInteger(endMs)||startMs<0||endMs<=startMs)throw Error("Invalid measured sentence");
  const fail=():BalancedCaptionPartition=>({ok:false,reason:"unreadable-measured-sentence",message:"Narration is too dense for readable captions in this measured window. Shorten or retime the sentence."});
  if(words.some(w=>w.length>CAPTION_LINE_CHARS))return fail();
  const n=words.length,at=(i:number)=>i===n?endMs:startMs+Math.round((endMs-startMs)*i/n);
  const dp:({cost:number;cues:MeasuredCaptionWindow[]}|null)[]=Array(n+1).fill(null);
  dp[n]={cost:0,cues:[]};
  for(let i=n-1;i>=0;i--){
    for(let j=i+1;j<=n;j++){
      if(words.slice(i,j).join(" ").length>CAPTION_LINE_CHARS*2+1)break;
      const fit=fitLines(words.slice(i,j)),tail=dp[j];
      if(!fit||!tail||j-i===1&&n>1)continue;
      const start=at(i),end=at(j);
      if(end-start<MIN_MS||Math.round(end*FPS/1000)-Math.round(start*FPS/1000)<CAPTION_MIN_VISIBLE_FRAMES)continue;
      const boundary=j===n?0:boundaryCost(words[j-1],words[j]);
      // Fewer cues first; then prefer clause-aligned, visually balanced chunks.
      const cost=10000+(j-i)*(j-i)+fit.cost+boundary+tail.cost;
      const previous=dp[i];if(!previous||cost<previous.cost)dp[i]={cost,cues:[{text:fit.text,startMs:start,endMs:end},...tail.cues]};
    }
  }
  return dp[0]?{ok:true,cues:dp[0].cues}:fail();
}
