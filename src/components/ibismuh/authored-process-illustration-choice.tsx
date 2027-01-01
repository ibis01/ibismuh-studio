"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {PROCESS_ILLUSTRATION_SIZE,type ProcessIllustration} from "@/lib/ibismuh/authored-process-illustration";

/** The actual PNG is drawn from the previewed original vector artwork.
 * SVG never enters the upload API; no remote references are allowed. */
export async function rasterizeProcessIllustration(svg:string):Promise<Blob>{
 const img=new Image();
 img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
 await img.decode();
 const {width,height}=PROCESS_ILLUSTRATION_SIZE;
 if(img.naturalWidth!==width||img.naturalHeight!==height)throw Error("Illustration dimensions differ");
 const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
 const context=canvas.getContext("2d");if(!context)throw Error("Illustration canvas unavailable");
 context.drawImage(img,0,0);
 return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error("Illustration could not be encoded")),"image/png"));
}
export function AuthoredProcessIllustrationChoice({illustration,index,disabled,onApply}:{illustration:ProcessIllustration;index:number;disabled:boolean;onApply:(creator:string,focus:number)=>void}){
 const [credit,setCredit]=useState(""),[attested,setAttested]=useState(false),[focus,setFocus]=useState(0);
 return <fieldset className="min-w-0 space-y-2 rounded-lg border border-primary/30 p-3 text-xs" disabled={disabled}>
  <legend className="font-medium">Director suggestion: {illustration.topology==="cycle"?"source-stated cycle":illustration.topology==="sequence"?"source-stated sequence":"original illustrated process"}</legend>
  <p className="text-muted-foreground">{illustration.topology?"The labels and arrows show the order explicitly stated in your narration, not an inferred cause. Review the source and meaning. Choose one step to highlight during its measured sentence; the other steps remain visible.":"The symbols represent objects explicitly named in your ordered narration. Review the schematic for accuracy. Choose one object to highlight during its measured sentence; other steps remain visible. No new narration or external images."}</p>
  <img className="w-full rounded border border-border object-contain" src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(illustration.svg)} alt={illustration.steps.map(s=>s.label).join(" then ")+(illustration.topology==="cycle"?"; then repeats":"")}/>
  <label className="grid gap-1">Narration focus<select className="min-w-0 rounded border border-border bg-background p-2" aria-label={`Slide ${index} illustration focus`} value={focus} onChange={e=>{setFocus(Number(e.target.value));setAttested(false);}}>{illustration.steps.map((s,j)=><option key={`${s.symbol}-${j}`} value={j}>{s.focusLabel} · sentence {j+1}</option>)}</select></label>
  <label className="grid gap-1">Creator or rights holder<input className="min-w-0 rounded border border-border bg-background p-2" aria-label={`Slide ${index} illustration credit`} value={credit} maxLength={120} onChange={e=>{setCredit(e.target.value);setAttested(false);}}/></label>
  <label className="flex items-start gap-2"><input type="checkbox" aria-label={`Slide ${index} illustration approval`} checked={attested} onChange={e=>setAttested(e.target.checked)}/><span>I reviewed the schematic, own or control its rights and authorize saving it to my image library.</span></label>
  <Button type="button" size="sm" variant="outline" disabled={!attested||!credit.trim()||disabled} aria-label={`Use illustrated process for slide ${index}`} onClick={()=>onApply(credit.trim(),focus)}>Save illustration and use</Button>
 </fieldset>;
}
