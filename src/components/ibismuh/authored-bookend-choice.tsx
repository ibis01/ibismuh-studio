"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import type {BookendChoice} from "@/lib/ibismuh/authored-slide-bookends";

export function AuthoredBookendChoice({choice,index,disabled,onApply}:{choice:BookendChoice;index:number;disabled?:boolean;onApply:()=>void}){
 const [loaded,setLoaded]=useState(false);
 if(choice.kind==="recap")return <div className="space-y-2 rounded border border-border p-3">
  <p className="font-medium">Visual recap: {choice.headline}</p>
  <div className="flex flex-wrap items-center gap-1" aria-label="Suggested recap steps">{choice.steps.map((step,i)=><span key={i} className="rounded bg-muted px-2 py-1">{i>0?"→ ":""}{step}</span>)}</div>
  <p className="text-muted-foreground">The labels occur in the spoken answer in this order. Use a concise steps diagram; this is not a timed quiz. Your spoken text and duration stay the same.</p>
  <Button type="button" size="sm" variant="outline" disabled={disabled} aria-label={`Use source recap for slide ${index}`} onClick={onApply}>Use this recap</Button>
 </div>;
 return <div className="grid gap-2 rounded border border-border p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
  {/* Match the existing authenticated source-photo picker; no external fetch. */}
  <img className="h-28 w-full rounded bg-muted object-contain" src={choice.asset.previewUrl} alt={`Source photo from slide ${choice.sourceIndex+1}`} onLoad={e=>setLoaded(e.currentTarget.naturalWidth===choice.asset.width&&e.currentTarget.naturalHeight===choice.asset.height)} onError={()=>setLoaded(false)}/>
  <div className="min-w-0 space-y-2">
   <p className="font-medium">Slide {choice.sourceIndex+1}: {choice.sourceHeadline}</p>
   <p className="text-muted-foreground">Shared source words: {choice.terms.join(", ")}. Review whether the photo supports this {index===1?"opening":"conclusion"}; word overlap does not establish relevance. The original photo is kept whole.</p>
   <p className="text-muted-foreground">{choice.asset.licenseLabel} · {choice.asset.attributionText}</p>
   <Button type="button" size="sm" variant="outline" disabled={disabled||!loaded} aria-label={`Use photo from slide ${choice.sourceIndex+1} for slide ${index}`} onClick={onApply}>Use reviewed photo</Button>
  </div>
 </div>;
}
