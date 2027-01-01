// Prefer an exact complete message where the source and supported canvas allow
// it. A source-topic cue is advisory, never a rewritten claim or permission to
// choose an image. Keep the existing bounded literal excerpt as a clearly
// review-required fallback when a complete message cannot safely be extracted.
import { reviewAuthoredSlideHeadline } from "./authored-slide-headline-review";

const editorialPhotoHeadlineLimit=44; // Existing caption-safe photo presentation contract.
const maxHeadlineLength=80;
export const COMPLETE_HEADLINE_REVIEW_PREFIX="Review incomplete headline excerpts in ";
export type DirectionHeadline={text:string;kind:"complete-source"|"topic-cue"|"review-fragment"};

function boundedExcerpt(narration:string,variant:0|1):string|null{
  const words=narration.split(" "),limit=Math.min(9,Math.max(3,Math.ceil(words.length*.6)));
  const selected=variant===0?words:[...words].reverse(),group:string[]=[];
  for(const word of selected){
    if([...group,word].join(" ").length>maxHeadlineLength)break;
    group.push(word);if(group.length>=limit)break;
  }
  return group.length?(variant===0?group:group.reverse()).join(" "):null;
}

const terminal=/[.!?]+["”')\]]*$/u;
/** The caller supplies the *whole source's* exact atom seams, not a
 * re-tokenization of the row (which can mistake a mid-sentence cut for a
 * complete sentence). The terminal check excludes clause-fallback seams. */
export function completeDirectionSourceRows(source:string,rows:readonly {narration:string}[],atoms:readonly {text:string}[]):boolean[]{
  if(atoms.map(a=>a.text).join(" ")!==source||rows.map(r=>r.narration).join(" ")!==source)return rows.map(()=>false);
  const seams=new Set<number>([0]);let position=0;
  for(const atom of atoms){position+=atom.text.length;if(terminal.test(atom.text))seams.add(position);position++;}
  let start=0;
  return rows.map(row=>{const end=start+row.narration.length,complete=seams.has(start===0?0:start-1)&&seams.has(end);start=end+1;return complete;});
}

export function selectDirectionHeadline(input:{narration:string;variant:0|1;contentPolicy:"standard"|"sensitive";completeSource:boolean;photoCandidate:boolean}):DirectionHeadline|null{
  const {narration,variant,contentPolicy,completeSource,photoCandidate}=input;
  const excerpt=boundedExcerpt(narration,variant);
  if(!excerpt)return null;
  const whole=completeSource&&terminal.test(narration)&&narration.length<=maxHeadlineLength;
  // Preserve complete source messages within the existing photo limit, including
  // their qualifiers and punctuation. Do not invent a sentence from a fragment.
  if(whole&&narration.length<=editorialPhotoHeadlineLimit)return {text:narration,kind:"complete-source"};
  // A short topic cue is useful when a reviewed-photo candidate could otherwise
  // be ineligible due to a long headline, or when a creator requests another
  // treatment. The existing conservative review rejects sensitive, qualified,
  // numeric or unsupported sources; do not weaken that policy. Also require the
  // exact whitespace-token boundary used by signed model/editorial validation.
  if(completeSource&&(variant===1||photoCandidate&&excerpt.length>editorialPhotoHeadlineLimit)){
    const review=reviewAuthoredSlideHeadline({narration,headline:excerpt,contentPolicy});
    const cue=review.cues.find(c=>(" "+narration+" ").includes(" "+c.text+" "));
    if(cue)return {text:cue.text,kind:"topic-cue"};
  }
  // A whole, longer message is worth preferring only when it cannot disqualify
  // an already compact headline from the existing photo treatment. This is an
  // extractive editorial preference, not a factual/semantic quality guarantee.
  if(whole&&excerpt.length>editorialPhotoHeadlineLimit)return {text:narration,kind:"complete-source"};
  return {text:excerpt,kind:"review-fragment"};
}
