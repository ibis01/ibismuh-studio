// Inactive source-only advisory. Caller must provide a validated current
// authored direction row; this does not change any deck/layout/approval.
export interface CollectionAdviceInput {
 narration:string;
 sourceIndex:number;
 totalRows:number;
 contentPolicy:"standard"|"sensitive";
 actualLayout:"statement"|"steps"|"bars"|"photo";
 variant:0|1;
 manualEdited:boolean;
 locked:boolean;
}
export interface LiteralSpan {start:number;end:number;text:string}
export interface CollectionAdvice {
 contract:"collection-review-v1";
 treatment:"review-collection-card";
 heading:LiteralSpan;
 items:LiteralSpan[];
 qualifier:LiteralSpan|null;
 // Candidate for human review only. Existing authored deck rejects card.
 renderable:false;
}
const excluded=/\b(?:no|not|never|without|rather|instead|or|only|except|may|might|could|would|should|if|unless|whether)\b/i;
const itemQualifier=/\b(?:in|on|at|under|over|above|below|near|beside|inside|outside|across|around|within|before|after|during|behind|against|from|to|with|using|that|which|whose)\b/i;
export function adviseCollection(i:CollectionAdviceInput):CollectionAdvice|null {
 if(i.contentPolicy!=="standard"||i.actualLayout!=="statement"||i.variant!==0||i.manualEdited!==false||i.locked!==false||
    !Number.isSafeInteger(i.sourceIndex)||!Number.isSafeInteger(i.totalRows)||i.sourceIndex<1||i.sourceIndex>=i.totalRows||i.totalRows>10)return null;
 const n=i.narration;
 if(typeof n!=="string"||n.length>250||!/^[^.!?;:]+\.$/.test(n)||excluded.test(n))return null;
 const m=n.match(/^((?:The|A|An) [\p{L}\p{N} '\u2019-]{1,100}?) (contains|has separate spaces for|labels|has) (.+)\.$/u);
 if(!m)return null;
 const heading=m[1]+" "+m[2];
 if(heading.length>80||!n.startsWith(heading+" "))return null;
 const bodyStart=heading.length+1;
 let list=m[3],qualifier:LiteralSpan|null=null;
 // One explicit measured label-convention suffix, not a generic qualifier
 // erasure. Preserve its exact source span for review; the source stays whole.
 if(m[2]==="labels"){
  const suffix=list.match(/ using arrows(?: that [\p{L} '\u2019-]{1,80})?$/u);
  if(suffix&&suffix.index!==undefined){const start=bodyStart+suffix.index+1;qualifier={start,end:n.length-1,text:n.slice(start,-1)};list=list.slice(0,suffix.index);}
 }
 if((list.match(/\band\b/g)??[]).length!==1)return null;
 const items=list.split(/,?\s+and\s+/);
 if(items.length!==2||!items[0].includes(","))return null;
 const labels=[...items[0].split(/,\s*/),items[1]];
 if(labels.length<3||labels.length>4||new Set(labels.map(x=>x.toLowerCase())).size!==labels.length||
    !labels.every(x=>x.length<=44&&/^(?:a|an|the|one) [\p{L}\p{N} '\u2019-]+$/u.test(x)&&!itemQualifier.test(x)))return null;
 let cursor=bodyStart;const spans:LiteralSpan[]=[];
 for(const text of labels){const start=n.indexOf(text,cursor);if(start<0||start+text.length>bodyStart+list.length)return null;spans.push({start,end:start+text.length,text});cursor=start+text.length;}
 if(spans[0].start!==bodyStart||spans.at(-1)?.end!==bodyStart+list.length)return null;
 return {contract:"collection-review-v1",treatment:"review-collection-card",heading:{start:0,end:heading.length,text:heading},items:spans,qualifier,renderable:false};
}
