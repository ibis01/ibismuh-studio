import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sanitizeSlideSpec } from "./slides";
import { canonicalStringify } from "./canonical";
import type { AuthoredSlideInput,AuthoredSlidesDeck } from "./authored-slides-contract";
export class AuthoredSlidesError extends Error { constructor(readonly status:number,message:string){super(message);} }
export const refuse=(message:string,status=400):never=>{throw new AuthoredSlidesError(status,message);};
const sha=(s:string)=>createHash("sha256").update(s).digest("hex");
export const obj=(v:unknown):Record<string,unknown>=>{
  if(!v||typeof v!=="object"||Array.isArray(v))return refuse("Expected an authored deck object");
  return v as Record<string,unknown>;
};
export const exact=(r:Record<string,unknown>,keys:string[])=>{if(Object.keys(r).some(k=>!keys.includes(k)))refuse("Unknown authored slide field");};
const txt=(v:unknown,n:number,label:string)=>{
  if(typeof v!=="string"||!v.trim()||v.trim().length>n||/[\u0000-\u001f\u007f]/.test(v))return refuse(label+" is missing, too long or invalid");
  return v.trim().replace(/\s+/g," ");
};
export const hex=/^[a-f0-9]{64}$/;
export function authorSlides(raw:unknown):{topic:string;deck:AuthoredSlidesDeck}{
 const input=obj(raw);exact(input,["topic","rows","aspect"]);
 // Missing/explicit portrait is the historical representation. Only an
 // explicit landscape choice creates a different immutable version.
 if(input.aspect!==undefined&&input.aspect!=="9:16"&&input.aspect!=="16:9")return refuse("Unsupported authored deck aspect");
 const topic=txt(input.topic,180,"Topic"),data=input.rows;
 if(!Array.isArray(data)||data.length<3||data.length>7)return refuse("Author 3–7 slides");
 let total=0;
 const rows=data.map((entry,i)=>{
   const r=obj(entry);exact(r,["durationMs","layout","headline","steps","bars","source"]);
   const durationMs=r.durationMs,layout=r.layout;
   if(typeof durationMs!=="number"||!Number.isInteger(durationMs)||durationMs%1000!==0||durationMs<2000||durationMs>8000)return refuse("Slide duration must be 2–8 whole seconds");
   total+=durationMs;
   if(!["statement","steps","bars"].includes(String(layout))||i===0&&layout!=="statement")return refuse("First slide must be a statement; choose statement, steps or bars");
   const headline=txt(r.headline,80,"Headline");
   const specRaw:Record<string,unknown>={layout,headline,accent:"blue",useImage:false};
   if(layout==="steps"){
     if(r.bars!==undefined||r.source!==undefined)return refuse("Unexpected steps fields");
     if(!Array.isArray(r.steps)||r.steps.length<2||r.steps.length>4)return refuse("Enter 2–4 steps");
     specRaw.steps=r.steps.map((s,k)=>({label:txt(s,32,"Step"),n:String(k+1).padStart(2,"0")}));
   }else if(layout==="bars"){
     if(r.steps!==undefined)return refuse("Unexpected bars fields");
     if(!Array.isArray(r.bars)||r.bars.length<2||r.bars.length>4)return refuse("Enter 2–4 bars");
     const bars=r.bars.map(b=>{const row=obj(b);exact(row,["label","value"]);const v=row.value;if(typeof v!=="number"||!Number.isFinite(v)||v<=0||String(v).length>14||String(v).includes("e"))return refuse("Bar values must be positive bounded decimal numbers");return {label:txt(row.label,28,"Bar label"),value:v};});
     const max=Math.max(...bars.map(b=>b.value));
     if(bars.some(b=>b.value/max<0.04))return refuse("Smallest bar must be at least 4% of maximum (no visually misleading clamping)");
     specRaw.number=String(max);specRaw.subLabel="Maximum entered value";specRaw.bars=bars.map(b=>({label:b.label,valueText:String(b.value),weight:b.value/max,highlight:false}));
     specRaw.source=r.source===undefined?"Creator-entered values (not independently verified)":txt(r.source,80,"Source");
   }else if(r.steps!==undefined||r.bars!==undefined||r.source!==undefined)return refuse("Unexpected statement fields");
   return {sceneRef:"s"+(i+1),durationMs,spec:sanitizeSlideSpec(specRaw)};
 });
 if(total>30_000)return refuse("Deck duration exceeds 30 seconds");
 if(input.aspect==="16:9"){
   const body={version:2 as const,aspect:"16:9" as const,rows};
   return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
 }
 const body={version:1 as const,rows};
 return {topic,deck:{...body,fingerprint:sha(canonicalStringify(body))}};
}
export function readAuthoredSlidesDeck(raw:string):AuthoredSlidesDeck {
 let deck:AuthoredSlidesDeck;try{deck=JSON.parse(raw);}catch{return refuse("Corrupt authored deck",409);}
 if(!deck||(deck.version!==1&&deck.version!==2)||deck.version===2&&deck.aspect!=="16:9"||!Array.isArray(deck.rows)||typeof deck.fingerprint!=="string"||!hex.test(deck.fingerprint))return refuse("Corrupt authored deck",409);
 // Exact version shape: version 1 must never acquire a canvas key.
 if(Object.keys(deck).some(k=>!(deck.version===2?["version","aspect","rows","fingerprint"]:["version","rows","fingerprint"]).includes(k)))return refuse("Unknown authored deck field",409);
 // Reconstruct original author input, revalidate complete normalized spec.
 const rows:AuthoredSlideInput[]=deck.rows.map(r=>{
   const s=r.spec;
   if(!s||!["statement","steps","bars"].includes(s.layout))return refuse("Invalid deck layout",409);
   return {durationMs:r.durationMs,layout:s.layout as AuthoredSlideInput["layout"],headline:s.headline,
    ...(s.layout==="steps"?{steps:s.steps.map(x=>x.label)}:{}),
    ...(s.layout==="bars"?{bars:s.bars.map(x=>({label:x.label,value:Number(x.valueText)})),source:s.source??""}:{})};
 });
 const expected=authorSlides({topic:"Verification",rows,...(deck.version===2?{aspect:deck.aspect}:{})}).deck;
 if(!isDeepStrictEqual(expected,deck))return refuse("Authored deck fingerprint or normalized content changed",409);
 return deck;
}
