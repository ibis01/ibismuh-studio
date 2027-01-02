// Compact wire-only geometry. The server rebuilds the original admitted
// typed proposal; no client/model-provided source hashes, ids, SVG or rights.
import {z} from "zod";
import {sha256Hex} from "../canonical";
import {anchor,circle,ellipse,group,path,polygon,roundRect} from "../graphics/authoring/assets/vector";
import type {PathCommand} from "../graphics/authoring/contracts";
import type {ReviewedIllustrationInputs,ReviewedIllustrationProposal} from "./reviewed-illustration-director";
export const COMPACT_TOKENS_PER_BEAT=768;
const palette=["#142f46","#176b70","#217249","#a96c13","#2866a1","#943d3f"] as const;
const bounded=z.number().int().min(2).max(1598);
const color=z.number().int().min(0).max(palette.length-1);
const index=z.number().int().min(0).max(11);
const i=z.number().int().min(1).max(16);
const n=z.number().int().min(0).max(250);
const span=z.tuple([n,n]);
const point=z.tuple([bounded,bounded]);
const command=z.union([
 z.tuple([z.literal("M"),bounded,bounded]),z.tuple([z.literal("L"),bounded,bounded]),
 z.tuple([z.literal("Q"),bounded,bounded,bounded,bounded]),
 z.tuple([z.literal("C"),bounded,bounded,bounded,bounded,bounded,bounded]),
 z.tuple([z.literal("Z")]),
]);
const primitive=z.union([
 z.tuple([z.literal("L"),color,bounded,bounded,bounded,bounded]),
 z.tuple([z.literal("O"),color,bounded,bounded,bounded]),
 z.tuple([z.literal("E"),color,bounded,bounded,bounded,bounded]),
 z.tuple([z.literal("R"),color,bounded,bounded,bounded,bounded,z.number().int().min(0).max(100)]),
 z.tuple([z.literal("P"),color,z.array(point).min(3).max(12)]),
 z.tuple([z.literal("D"),color,z.array(command).min(2).max(16)]),
]);
const description=z.string().min(1).max(100).regex(/^[^<>\u0000-\u001f\u007f]+$/u);
const beat=z.strictObject({i,subject:description,action:description,s:span,p:z.array(primitive).min(1).max(12),a:z.array(point).max(12),l:z.array(z.tuple([n,n,bounded,bounded])).max(4),r:z.tuple([index,index,index,z.enum(["magnification","flow","connection"]),n,n]).optional()});
const compactSchema=z.strictObject({v:z.literal(2),groups:z.array(z.array(beat).min(1).max(2)).min(1).max(2)});
type Primitive=z.infer<typeof primitive>;
const refuse=(reason:string):never=>{throw Error("Compact illustration refused: "+reason)};
function commands(p:Primitive):PathCommand[]{
 switch(p[0]){
  case "L":return [{cmd:"M",coords:[p[2],p[3]]},{cmd:"L",coords:[p[4],p[5]]}];
  case "O":return circle(p[2],p[3],p[4]);
  case "E":return ellipse(p[2],p[3],p[4],p[5]);
  case "R":return roundRect(p[2],p[3],p[4],p[5],p[6]);
  case "P":return polygon(p[2]);
  case "D":return p[2].map(([cmd,...coords])=>({cmd,coords} as PathCommand));
 }
}
function sourceSpan(claim:{id:string;text:string},pair:readonly[number,number]){
 const [start,end]=pair;
 if(start<0||end<=start||end>claim.text.length) return refuse("source span outside claim");
 const splitsSurrogate=(i:number)=>i>0&&i<claim.text.length&&/[\uD800-\uDBFF]/u.test(claim.text[i-1])&&/[\uDC00-\uDFFF]/u.test(claim.text[i]);
 if(splitsSurrogate(start)||splitsSurrogate(end))return refuse("source span cuts a Unicode character");
 const text=claim.text.slice(start,end);
 if(!text.trim()||text!==text.trim()||
   (/^[\p{L}\p{M}\p{N}]/u.test(text)&&/[\p{L}\p{M}\p{N}]$/u.test(claim.text.slice(0,start)))||
   (/[\p{L}\p{M}\p{N}]$/u.test(text)&&/^[\p{L}\p{M}\p{N}]/u.test(claim.text.slice(end))))
  return refuse("source span cuts a word or has surrounding whitespace");
 return {claimId:claim.id,start,end,text};
}
/** Reconstruct the source-bound V1 shape, then the caller uses its existing
 * native admission. V2 only supports exact selected one/two-beat previews. */
export function expandCompactIllustration(raw:unknown,inputs:ReviewedIllustrationInputs):ReviewedIllustrationProposal{
 if(inputs.scope.kind!=="preview")return refuse("preview scope only");
 if(!raw||typeof raw!=="object"||Buffer.byteLength(JSON.stringify(raw),"utf8")>8_000*inputs.scope.count)return refuse("wire byte budget");
 const result=compactSchema.safeParse(raw);
 if(!result.success)return refuse("strict compact schema failed");
 const start=inputs.scope.startIndex,count=inputs.scope.count;
 if(start-1+count>inputs.review.claims.length||result.data.groups.flat().length!==count)return refuse("claim coverage differs");
 let expected=start;
 const groups=result.data.groups.map((g)=>({beats:g.map((b,j)=>{
  if(b.i!==expected)return refuse("claim order differs");
  const claim=inputs.review.claims[expected-1],scene=inputs.scenes[expected-1];
  if(!claim||!scene||scene.index!==expected||scene.narration!==claim.text)return refuse("reviewed claim or scene changed");
  const id="compact-scene-"+expected;
  const support=sourceSpan(claim,b.s);
  const children=b.p.map((p,k)=>path("path-"+k,commands(p),{stroke:palette[p[1]],strokeWidth:4}));
  const total=b.p.reduce((sum,p)=>sum+commands(p).length,0);
  if(total>128)return refuse("expanded command budget");
  const anchors=b.a.map((pt,k)=>anchor("port-"+k,pt));
  const labels=b.l.map(([s,e,x,y],k)=>({id:"label-"+k,support:sourceSpan(claim,[s,e]),x,y,size:38}));
  if(j===0&&b.r!==undefined)return refuse("first beat cannot refer to carried ink");
  if(j>0&&!b.r)return refuse("continued beat needs a supported connection");
  const rel=b.r;
  if(rel&&(rel[0]>=g[j-1].a.length||rel[1]>=b.a.length||rel[2]>=b.p.length))return refuse("relation indices out of range");
  expected++;
  return {claimId:claim.id,narrationHash:sha256Hex(claim.text),part:{partId:id,subject:b.subject,action:b.action,support,definition:{id,version:1 as const,viewBox:{x:0,y:0,width:1600,height:820},semanticTags:[],root:group("root",children),anchors,provenance:{author:"Original illustration draft",license:"Unreviewed original draft"}}},labels,...(rel?{relation:{fromAnchor:"port-"+rel[0],toAnchor:"port-"+rel[1],connectorNodeId:"path-"+rel[2],meaning:rel[3],support:sourceSpan(claim,[rel[4],rel[5]])}}:{})};
 })}));
 return {version:"reviewed-illustration-director/v1",sourceBindingHash:inputs.storedBindingHash,scope:inputs.scope,groups};
}
export const COMPACT_ILLUSTRATION_PROMPT=[
 "Draw recognizable educational subjects and factual relationships from the exact reviewed claims, never generic boxes or invented facts. Return only JSON, or {} if not supported.",
 "Object {v:2,groups:[[beat]]}. 1 or 2 groups; cover each supplied scene i once, in order. Each beat {i,subject,action,s:[start,end],p:[],a:[],l:[],r?}. s is an exact supporting claim text span (zero-based JS character offsets, end exclusive, whole words). subject/action concise. No claim hash or copied metadata.",
 "Canvas 1600x820. p contains up to 12 ordered meaningful stroke shapes. Each array starts with code and color 0..5 (navy,teal,green,gold,blue,red): [L,c,x1,y1,x2,y2], [O,c,cx,cy,radius], [E,c,cx,cy,rx,ry], [R,c,x,y,width,height,cornerRadius], [P,c,[[x,y],...]], [D,c,[[M,x,y],[L,x,y],[Q,x1,y1,x,y],[C,x1,y1,x2,y2,x,y],[Z]]]. Codes are JSON strings; D only one M first, optional Z last; max16 commands. All coordinates/control points safely inside canvas, no arbitrary SVG, code, fill or style. Show real components and connecting geometry, not decorative marks.",
 "a=[ [x,y], ... ] required ports array (empty if none), each touches visible ink. l=[ [start,end,x,y], ... ] up to4 exact short source labels, separate from strokes. Related adjacent beats may share a group; second beat's r=[priorPortIndex,thisPortIndex,connectorPathIndex,meaning,start,end] (indices zero-based, meaning magnification/flow/connection); connector endpoints must touch ports. Otherwise separate groups, no r on first beat.",
].join("\n");
