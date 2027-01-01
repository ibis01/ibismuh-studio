"use client";
import {useState,type MouseEvent} from "react";
import {Button} from "@/components/ui/button";
import type {AuthoredSlideAssetDTO} from "@/lib/ibismuh/authored-slides-contract";
import {inspectPhotoSignalSource,type PhotoSignalSelection} from "@/lib/ibismuh/authored-photo-signal";
import {classicLocalSentences} from "@/lib/ibismuh/native-classic-contract";
type Point={x:number;y:number};
type Region=PhotoSignalSelection["region"];
export function AuthoredPhotoSignalEditor({asset,narration,selection,disabled,onApply,onClear,index}:{asset:AuthoredSlideAssetDTO;narration:string;selection?:PhotoSignalSelection;disabled?:boolean;onApply:(value:PhotoSignalSelection)=>void;onClear:()=>void;index:number}){
 const matches=selection?.assetSha256===asset.contentHash;
 const [editing,setEditing]=useState(false),[loaded,setLoaded]=useState(false),[first,setFirst]=useState<Point|null>(null);
 const [region,setRegion]=useState<Region|null>(matches?selection.region:null);
 const [label,setLabel]=useState(matches?selection.label:""),[sentenceIndex,setSentenceIndex]=useState(matches?selection.sentenceIndex:0);
 const sentences=classicLocalSentences(narration);
 const proposed=region?{assetSha256:asset.contentHash,label:label.trim(),sentenceIndex,region}:null;
 const review=proposed?inspectPhotoSignalSource(proposed,asset.contentHash,narration):null;
 const existingReview=selection?inspectPhotoSignalSource(selection,asset.contentHash,narration):null;
 const begin=()=>{setRegion(matches?selection.region:null);setLabel(matches?selection.label:"");setSentenceIndex(matches?selection.sentenceIndex:0);setFirst(null);setEditing(true);};
 function choose(event:MouseEvent<HTMLButtonElement>){
  if(!loaded||disabled)return;
  const box=event.currentTarget.getBoundingClientRect(),p={x:Math.max(0,Math.min(1000,Math.round((event.clientX-box.left)*1000/box.width))),y:Math.max(0,Math.min(1000,Math.round((event.clientY-box.top)*1000/box.height)))};
  // Keyboard users can edit the explicit percentage fields. Pointer clicks
  // select opposite corners on the actual displayed bitmap.
  if(event.detail===0)return;
  if(!first){setFirst(p);setRegion(null);return;}
  setRegion({x:Math.min(first.x,p.x),y:Math.min(first.y,p.y),width:Math.abs(first.x-p.x),height:Math.abs(first.y-p.y)});setFirst(null);
 }
 const shown=editing?region:matches?selection.region:null;
 return <div className="space-y-2 rounded-lg border border-primary/30 bg-background/40 p-3 text-xs">
  <p className="font-medium">Director suggestion: point to the evidence</p>
  <p className="text-muted-foreground">Highlight a real part of this photo while a matching sentence explains it. Studio uses the measured narration clock; it does not guess the part or change the image.</p>
  {selection&&<p role={existingReview?.ok?"status":"alert"} className={existingReview?.ok?"text-muted-foreground":"text-amber-700"}>{existingReview?.ok?`Reviewed highlight: ${selection.label}. Timing is checked before narration approval.`:"The photo or spoken label changed. Review this highlight again or remove it."}</p>}
  {!editing?<div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={begin}>{selection?"Review highlight":"Add photo highlight"}</Button>{selection&&<Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={onClear}>Remove highlight</Button>}</div>:
  <>
   <p>Click two opposite corners around the relevant feature. Or enter percentages below.</p>
   <button type="button" aria-label={`Slide ${index} highlight photo region`} className="relative block w-full max-w-lg overflow-hidden rounded border border-border cursor-crosshair" style={{aspectRatio:`${asset.width}/${asset.height}`}} disabled={disabled} onClick={choose}>
    {/* The verified preview route serves exact authenticated asset bytes. */}
    <img src={asset.previewUrl} alt="Selected source photograph for highlight review" className="absolute inset-0 size-full object-fill" onLoad={e=>setLoaded(e.currentTarget.naturalWidth===asset.width&&e.currentTarget.naturalHeight===asset.height)} onError={()=>setLoaded(false)}/>
    {shown&&<span aria-hidden className="pointer-events-none absolute rounded border-2 border-yellow-300 shadow-[0_0_0_2px_#101f38]" style={{left:`${shown.x/10}%`,top:`${shown.y/10}%`,width:`${shown.width/10}%`,height:`${shown.height/10}%`}}/>}
    {first&&<span aria-hidden className="pointer-events-none absolute size-2 rounded-full bg-yellow-300" style={{left:`${first.x/10}%`,top:`${first.y/10}%`}}/>}
   </button>
   {!loaded&&<p role="status">Waiting for the exact source photo to load.</p>}
   <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{(["x","y","width","height"] as const).map(key=><label key={key} className="grid gap-1">{key==="x"?"Left":key==="y"?"Top":key==="width"?"Width":"Height"} %<input type="number" min={0} max={100} step={.1} aria-label={`Slide ${index} highlight ${key} percent`} value={region?region[key]/10:""} disabled={disabled} onChange={e=>setRegion(prior=>({...prior??{x:0,y:0,width:0,height:0},[key]:Math.round(Number(e.target.value)*10)}))} className="w-full rounded border border-border bg-background p-1.5"/></label>)}</div>
   <label className="grid gap-1">Spoken sentence<select value={sentenceIndex} disabled={disabled} onChange={e=>setSentenceIndex(Number(e.target.value))} className="w-full rounded border border-border bg-background p-2">{sentences.map((sentence,i)=><option key={i} value={i}>{sentence}</option>)}</select></label>
   <label className="grid gap-1">Short label from that sentence<input aria-label={`Slide ${index} highlight label`} maxLength={24} value={label} disabled={disabled} onChange={e=>setLabel(e.target.value)} className="w-full rounded border border-border bg-background p-2"/></label>
   {review&&!review.ok&&<p role="alert" className="text-amber-700">{review.reason}</p>}
   <div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={disabled||!loaded||!proposed||!review?.ok} onClick={()=>{if(loaded&&proposed&&review?.ok){onApply(proposed);setEditing(false);}}}>Use reviewed highlight</Button><Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={()=>setEditing(false)}>Cancel</Button></div>
  </>}
 </div>;
}
