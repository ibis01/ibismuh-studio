// Local-only Whiteboard authored vector adapter: existing GFX authoring
// contract -> original stroke-only typed geometry -> existing native asset
// admission + Drawable/Stroke IR. No arbitrary SVG/code, provider, storage,
// renderer or source/rights authority. Creator visual review remains needed.
import type { AssetDefinition, VectorNode } from "../graphics/authoring/contracts";
import { validateAssetDefinition, planErrors } from "../graphics/authoring/validation";
import { canonicalStringify, sha256Hex } from "../canonical";
import { validateUploadedSvg, WB_UPLOAD_TOTAL_COMMAND_BUDGET } from "./upload";
import { extractAsset } from "./assets";
import { validateAsset } from "./asset-validate";
import { compileDrawableIr } from "./drawable-ir";
import { compileStrokeGeometry } from "./compiled-stroke-ir";
import { fmt2, pathSegments } from "./svg";
import type { ReviewedTopicEvidence } from "../topic-evidence-contract";
type Span={claimId:string;start:number;end:number;text:string};
type Part={partId:string;subject:string;action:string;support:Span;definition:AssetDefinition};
type Label={id:string;support:Span;x:number;y:number;size:number};
const stop=(reason:string):never=>{throw Error("Original art refused: "+reason)};
const check=(condition:unknown,reason:string)=>{if(!condition)stop(reason)};
const validId=(s:unknown):s is string=>typeof s==="string"&&/^[a-zA-Z0-9][a-zA-Z0-9_/-]{0,95}$/.test(s)&&!s.includes("--");
const exactKeys=(value:unknown,keys:string[])=>!!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
const arity:Record<string,number>={M:2,L:2,Q:4,C:6,Z:0};
const palette=new Set(["#142f46","#176b70","#217249","#a96c13","#2866a1","#943d3f"]);
const point=(v:unknown):v is readonly[number,number]=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==="number"&&Number.isFinite(x));
const text=(v:unknown)=>typeof v==="string"&&v.length>0&&v.length<=250&&!/[<>\u0000-\u001f\u007f]/u.test(v);
function sourceSpan(review:ReviewedTopicEvidence,s:Span){
 const c=review.claims.find(c=>c.id===s.claimId);
 check(!!c&&Number.isInteger(s.start)&&Number.isInteger(s.end)&&s.start>=0&&s.end>s.start&&c.text.slice(s.start,s.end)===s.text,"source phrase differs");
}
export function compileAuthoredWhiteboardPart(part:Part,review:ReviewedTopicEvidence,labels:readonly Label[]=[]){
 check(exactKeys(part,["partId","subject","action","support","definition"])&&validId(part.partId)&&text(part.subject)&&text(part.action),"part shape is not bounded");
 sourceSpan(review,part.support);
 const d=part.definition;
 check(exactKeys(d,["id","version","viewBox","semanticTags","root","anchors","provenance"])&&validId(d.id)&&d.version===1&&Array.isArray(d.anchors)&&d.anchors.length<=12&&Array.isArray(d.semanticTags)&&d.semanticTags.length<=12&&d.semanticTags.every(text),"asset envelope invalid");
 const v=d.viewBox;
 check(exactKeys(v,["x","y","width","height"])&&[v.x,v.y,v.width,v.height].every(Number.isFinite)&&v.width>=16&&v.height>=16&&v.width<=1920&&v.height<=1080,"asset viewBox invalid");
 // Provenance from a model is never authority. This is an original vector
 // DRAFT; only the source review signature and exact source spans are bound.
 check(exactKeys(d.provenance,["author","license","note"])&&text(d.provenance.author)&&text(d.provenance.license),"provenance description invalid");
 const inside=(x:number,y:number)=>x>=v.x+2&&x<=v.x+v.width-2&&y>=v.y+2&&y<=v.y+v.height-2;
 const paths:{nodeId:string;pathId:string;groupId:string;d:string;stroke:string;width:number}[]=[];
 const ids=new Set<string>();
 let nodes=0,total=0;
 function visit(node:VectorNode,depth:number,groupId:string){
  check(depth<=4&&++nodes<=80&&validId(node.id)&&!ids.has(node.id),"unknown, duplicate or excessive vector nodes");
  ids.add(node.id);
  if(node.kind==="group"){
   check(exactKeys(node,["kind","id","tags","children"])&&Array.isArray(node.children)&&node.children.length>=1&&node.children.length<=40,"invalid vector group");
   for(const child of node.children)visit(child,depth+1,node.id);
   return;
  }
  check(node.kind==="path"&&exactKeys(node,["kind","id","tags","commands","stroke","strokeWidth"])&&typeof node.stroke==="string"&&palette.has(node.stroke)&&typeof node.strokeWidth==="number"&&Number.isFinite(node.strokeWidth)&&node.strokeWidth>=2&&node.strokeWidth<=8,"stroke-only supported; no fill, arbitrary style or opacity");
  check(Array.isArray(node.commands)&&node.commands.length>=2&&node.commands.length<=64,"path command budget");
  const chunks:string[]=[];
  for(const [i,c]of node.commands.entries()){
   check(exactKeys(c,["cmd","coords"])&&Object.hasOwn(arity,c.cmd)&&Array.isArray(c.coords)&&c.coords.length===arity[c.cmd]&&c.coords.every(Number.isFinite),"invalid typed command");
   check(i===0?c.cmd==="M":c.cmd!=="M","one pen-down subpath only");
   check(c.cmd!=="Z"||i===node.commands.length-1,"closed path must end at Z");
   check((total+=1)<=Math.min(512,WB_UPLOAD_TOTAL_COMMAND_BUDGET),"total command budget");
   for(let j=0;j<c.coords.length;j+=2)check(inside(c.coords[j],c.coords[j+1]),"control point outside authored viewBox");
   const local=c.coords.map((n,j)=>fmt2(n-(j%2?v.y:v.x)));
   chunks.push([c.cmd,...local].join(" "));
  }
  const pathId="p-"+(paths.length+1)+"-"+sha256Hex(node.id).slice(0,10);
  paths.push({nodeId:node.id,pathId,groupId,d:chunks.join(" "),stroke:node.stroke??stop("missing stroke"),width:node.strokeWidth??stop("missing stroke width")});
 }
 visit(d.root,0,d.id);
 check(paths.length>0&&paths.length<=64,"drawable path count");
 for(const a of d.anchors)check(exactKeys(a,["id","position","direction"])&&validId(a.id)&&point(a.position)&&inside(...a.position)&&(!a.direction||point(a.direction)),"invalid or out-of-bounds anchor");
 check(planErrors(validateAssetDefinition(d)).length===0,"existing authoring validator refused the asset");
 const contentHash=sha256Hex(canonicalStringify({receipt:review.signature,claim:part.support,partId:part.partId,definition:d,labels}));
 const id="wb-authored-"+contentHash.slice(0,20);
 const svgPaths=paths.map(p=>`<path id="${p.pathId}" d="${p.d}" fill="none" stroke="${p.stroke}" stroke-width="${p.width}" stroke-linecap="round" stroke-linejoin="round"/>`);
 check(labels.length<=4,"too many labels");
 const labelIds=new Set<string>();
 const svgLabels=labels.map(l=>{
  check(exactKeys(l,["id","support","x","y","size"])&&validId(l.id)&&!labelIds.has(l.id)&&Number.isFinite(l.x)&&Number.isFinite(l.y)&&Number.isFinite(l.size)&&l.size>=34&&l.size<=54&&inside(l.x,l.y),"invalid label");
  labelIds.add(l.id);sourceSpan(review,l.support);
  check(/^[\p{L}\p{N} .,+-]{1,36}$/u.test(l.support.text),"label must be short exact source words");
  return `<text id="label-${sha256Hex(l.id).slice(0,10)}" x="${fmt2(l.x-v.x)}" y="${fmt2(l.y-v.y)}" font-family="Arial" font-size="${l.size}" fill="#142f46">${l.support.text}</text>`;
 });
 const raw=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v.width} ${v.height}">${[...svgPaths,...svgLabels].join("")}</svg>`);
 const admitted=validateUploadedSvg(raw,id+".svg");
 if(!admitted.ok)return stop(admitted.errors.join("; "));
 const asset={...admitted.asset,drawOrder:paths.map(p=>p.pathId),tags:["upload","authored-semantic-draft"]};
 const extracted=extractAsset(asset),validation=validateAsset(asset);
 check(validation.ok&&extracted.rejected.length===0&&extracted.paths.length===paths.length&&extracted.texts.length===labels.length,"native extraction/validation lost content");
 const sourceRef=review.signature+":"+part.support.claimId+":"+part.partId+":"+contentHash;
 const drawable=compileDrawableIr({asset,extracted,validation,sourceKind:"generated",sourceRef});
 const compiled=compileStrokeGeometry({asset,extracted,validation,sourceKind:"generated",sourceRef});
 const anchors=d.anchors.map(a=>{const position=[a.position[0]-v.x,a.position[1]-v.y] as const;
  // Do not trust a detached declared port; it must touch actual flattened ink.
  const segmentDistance=(a:{x:number;y:number},b:{x:number;y:number})=>{
   const dx=b.x-a.x,dy=b.y-a.y,n=dx*dx+dy*dy;
   const t=n===0?0:Math.max(0,Math.min(1,((position[0]-a.x)*dx+(position[1]-a.y)*dy)/n));
   return Math.hypot(position[0]-a.x-t*dx,position[1]-a.y-t*dy);
  };
  const dist=Math.min(...extracted.paths.flatMap(p=>pathSegments(p.d).flatMap(s=>s.points.slice(1).map((q,i)=>segmentDistance(s.points[i],q)))));
  check(dist<=4,"declared port does not touch native ink: "+a.id);
  return {id:a.id,position};
 });
 return {asset,drawable,compiled,partId:part.partId,sourceSpan:part.support,contentHash,anchors,pathIdentity:paths.map(({nodeId,pathId,groupId})=>({nodeId,pathId,groupId})),reviewState:"draft-not-creator-approved" as const};
}
/** A specific relation's line/support needs actual native endpoint geometry,
 * not merely a nearby asset or a textual model claim. Same full-canvas
 * fixture coordinates (production placement transforms must be applied). */
export function assertEndpointConnection(connector:{start:{x:number;y:number};end:{x:number;y:number}},from:readonly[number,number],to:readonly[number,number]){
 check(Math.hypot(connector.start.x-from[0],connector.start.y-from[1])<=3&&Math.hypot(connector.end.x-to[0],connector.end.y-to[1])<=3,"disconnected or reversed relationship endpoints");
}
