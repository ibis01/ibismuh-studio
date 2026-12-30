// Read-only, opt-in source-excerpt advice. No semantic/factual or quality guarantee.
// The caller must verify the signed draft and current catalog before showing or
// applying advice. This helper never modifies a signed draft or editable row.
export interface HeadlineReviewInput {
  narration: string;
  headline: string;
  contentPolicy: "standard" | "sensitive";
}
export interface HeadlineCue {
  text: string;
  /** Half-open UTF-16 source offsets, not an independent rewritten sentence. */
  start: number;
  end: number;
  /** Zero-based half-open lexical token interval. */
  firstToken: number;
  pastLastToken: number;
  contextBefore: string;
  contextAfter: string;
}
export type HeadlineReview =
  | { status: "review-only"; reason: "sensitive-source" | "qualified-source" | "unsupported-source" | "no-safe-excerpt"; cues: [] }
  | { status: "advisory"; cues: HeadlineCue[] };

const links = new Set(("a an the and or but nor so yet as at by for from in into of on onto to with without over under through between during before after about against among around along per via than then if when where while because since until unless is am are was were be been being do does did doing has have had having that this these those which who whom whose what how why it its he she his her they their them we our us you your i me my mine there here also just like").split(" "));
const qualifiers = /(?:[\p{N}%<>=±~]|\b(?:no|not|never|none|neither|nor|without|cannot|only|except|unless|if|whether|when|while|before|after|rather|instead|versus|compared|compare|comparison|than|more|less|fewer|higher|lower|greater|least|most|minimum|maximum|every|each|all|any|some|many|few|several|both|either|always|sometimes|often|usually|may|might|could|can|should|must|required|require|requires|need|needs|necessary|provided|otherwise|however|although|despite|approximately|about|around|roughly|likely|possibly|potential|potentially|estimated|estimate|according|allegedly|reportedly|claimed|claims|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|half|double|twice|single|percent|percentage|fraction|number|equal|unequal|same|different|exactly|non|first|second|third|last|finally)\b|n['’]t\b)/iu;
// Narrow topic-cue heuristic, intentionally not a general syntax parser.
const clauseWords = new Set(("show shows shown showing connect connects connected connecting use uses used using make makes made making put puts placing place places placed placing create creates created creating become becomes became hold holds held holding help helps helped helping keep keeps kept keeping give gives given giving need needs tell tells told telling explain explains explained explaining describe describes described describing move moves moved moving work works worked working open opens opened opening close closes closed closing turn turns turned turning sort sorts sorted sorting group groups grouped grouping check checks checked checking remove removes removed removing add adds added adding send sends sent sending take takes taken taking leave leaves left leaving see sees saw seeing feel feels felt feeling look looks looked looking mean means meant meaning carry carries carried carrying flow flows flowed flowing enter enters entered entering pass passes passed passing begin begins began beginning end ends ended ending change changes changed changing choose chooses chose choosing compare compares compared form forms formed forming break breaks broke breaking go goes gone going trace traces traced tracing reach reaches reached reaching label labels labeled labelling contain contains contained containing remain remains remained remaining matter matters mattered mattering ask asks asked asking light lights lit lighting brighten brightens brightened brightening rest rests rested resting turn turns turned turning drift drifts drifted drifting mark marks marked marking name names named naming draw draws drew drawing count counts counted counting finish finishes finished finishing build builds built building prepare prepares prepared preparing record records recorded recording invite invites invited inviting note notes noted noting").split(" "));
const modifierEnds = new Set(("small large simple complex basic different similar same good bad new old next previous right wrong main common useful important clear local public private safe direct separate exact actual practical quick slow short long clean bright dark warm cool visible normal strong weak light heavy compact matte rectangular narrow wide wooden metal ceramic fictional separate removable supplied").split(" "));
type Token = { value: string; start: number; end: number };
const wordPattern = /[\p{L}\p{M}]+(?:[-'’][\p{L}\p{M}]+)*/gu;
function tokenize(source: string): Token[] {
  return Array.from(source.matchAll(wordPattern), (m) => ({ value: m[0], start: m.index, end: m.index + m[0].length }));
}
function norm(word: string): string {
  return word.toLocaleLowerCase("en-US");
}
function refuse(reason: Extract<HeadlineReview, {status:"review-only"}>["reason"]):HeadlineReview{
  return {status:"review-only",reason,cues:[]};
}
function completeBoundary(source:string, start:number, end:number):boolean{
  // Word-like compounds, slash labels, currency/numeric values, and URLs
  // are not partial headline tokens. Only ordinary whitespace/punctuation
  // delimiters may surround an excerpt.
  return (start===0 || /[\s,;:.!?()“”"]/u.test(source[start-1])) &&
    (end===source.length || /[\s,;:.!?()“”"]/u.test(source[end]));
}

export function reviewAuthoredSlideHeadline(input:HeadlineReviewInput):HeadlineReview{
  if(input.contentPolicy==="sensitive")return refuse("sensitive-source");
  const source=input.narration;
  // Contract requires bounded creator-supplied text. Latin-script word cues
  // are intentionally unsupported for words containing other scripts,
  // URLs, unusual delimiters, control bytes or unrecognized token seams.
  if(input.contentPolicy!=="standard"||typeof source!=="string"||typeof input.headline!=="string"||
    source.length<1||source.length>3000||input.headline.length>120||
    source.trim()!==source||/[^\p{Script=Latin}\p{M}\p{N}\s.,:;!?()'"“”’\-–—%<>=±~/]/u.test(source)||
    /[\r\n\t\u0000-\u001f\u007f]|https?:|www\.|\//iu.test(source))
    return refuse("unsupported-source");
  // Whole row is deliberately conservative: an omitted qualifier anywhere
  // in the scene may make a short standalone phrase misleading.
  if(qualifiers.test(source))return refuse("qualified-source");
  const tokens=tokenize(source);
  const current=tokenize(input.headline).map(t=>norm(t.value));
  const options:{cue:HeadlineCue;score:number}[]=[];
  for(let first=0;first<tokens.length;first++){
    for(let count=2;count<=5&&first+count<=tokens.length;count++){
      const selected=tokens.slice(first,first+count);
      const values=selected.map(t=>norm(t.value));
      const head=values[0],tail=values.at(-1),last=selected.at(-1);
      if(!head||!tail||!last)continue;
      if(links.has(head)||links.has(tail)||modifierEnds.has(tail)||tail.endsWith("ly"))continue;
      if(values.some(v=>clauseWords.has(v))||head.endsWith("ing")||tail.match(/(?:ed|ing)$/u))continue;
      // Prefer an unbroken lexical topic fragment. Function words may not
      // manufacture a clipped clause (e.g. 'battery connected to a small').
      if(values.some(v=>links.has(v)&&v!=="of"))continue;
      const start=selected[0].start,end=last.end;
      const text=source.slice(start,end);
      if(text.length>40||!completeBoundary(source,start,end)||text!==selected.map(t=>t.value).join(" "))continue;
      if(values.join(" ")===current.join(" "))continue;
      // Count exact context words and prefer concise cues with content words
      // that overlap the existing headline; not a semantic-relevance score.
      const content=values.filter(v=>!links.has(v));
      if(content.length<2||new Set(content).size<2)continue;
      const score=content.filter(v=>current.includes(v)).length*2+Math.min(content.length,3)*2-Math.abs(count-3)*2-first/100;
      const beforeStart=tokens[Math.max(0,first-3)].start;
      const afterEnd=tokens[Math.min(tokens.length-1,first+count+2)].end;
      options.push({score,cue:{text,start,end,firstToken:first,pastLastToken:first+count,contextBefore:source.slice(beforeStart,start),contextAfter:source.slice(end,afterEnd)}});
    }
  }
  options.sort((a,b)=>b.score-a.score||a.cue.start-b.cue.start||a.cue.end-b.cue.end);
  const cues:HeadlineCue[]=[];
  const seen=new Set<string>();
  for(const {cue} of options){
    const key=norm(cue.text);
    if(seen.has(key))continue;
    // Do not flood review with nested variants of the same exact phrase.
    if(cues.some(other=>Math.max(cue.start,other.start)<Math.min(cue.end,other.end)))continue;
    seen.add(key);cues.push(cue);if(cues.length===3)break;
  }
  return cues.length?{status:"advisory",cues}:refuse("no-safe-excerpt");
}
