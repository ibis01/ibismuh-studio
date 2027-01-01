"use client";

// Explicit local image selection/author-attested upload. The browser sends
// only asset identity + fit when the deck is created; it does not grant rights
// or upload URLs to the renderer. Native video preview remains separate.
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CommonsPhotoReview } from "./commons-photo-review";
import type { AuthoredSlideAssetDTO } from "@/lib/ibismuh/authored-slides-contract";

type Fit = "contain" | "cover";
type Orientation = "all" | "landscape" | "portrait" | "square";
const orientationOf = (a: AuthoredSlideAssetDTO): Exclude<Orientation, "all"> =>
  a.width > a.height ? "landscape" : a.width < a.height ? "portrait" : "square";
const field="w-full min-w-0 max-w-full rounded-lg border border-border bg-background/70 px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-primary";

export function AuthoredSlidesImagePicker({index,asset,fit,disabled,onSelect,onFit,onBusy}:{index:number;asset:AuthoredSlideAssetDTO|null;fit:Fit;disabled?:boolean;onSelect:(asset:AuthoredSlideAssetDTO|null)=>void;onFit:(fit:Fit)=>void;onBusy:(busy:boolean)=>void}){
  const [open,setOpen]=useState(false),[assets,setAssets]=useState<AuthoredSlideAssetDTO[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
  const [file,setFile]=useState<File|null>(null),[rights,setRights]=useState<"owned"|"cc0">("owned"),[creator,setCreator]=useState(""),[sourcePageUrl,setSourcePageUrl]=useState(""),[attested,setAttested]=useState(false);
  const [query,setQuery]=useState(""),[orientation,setOrientation]=useState<Orientation>("all"),[loadStatus,setLoadStatus]=useState<"idle"|"loading"|"ready"|"error">("idle");
  const fileInput=useRef<HTMLInputElement>(null);
  const normalizedQuery=query.trim().toLocaleLowerCase();
  const visibleAssets=assets.filter(a=>(orientation==="all"||orientationOf(a)===orientation)&&
    (!normalizedQuery||[a.attributionText,a.licenseLabel].some(value=>value?.toLocaleLowerCase().includes(normalizedQuery))));
  async function load(){setLoadStatus("loading");setBusy(true);onBusy(true);setError(null);try{const res=await fetch("/api/videos/authored-slide-assets",{cache:"no-store"});const data=await res.json();if(!res.ok)throw new Error(data.error??"Image library unavailable");if(!Array.isArray(data.assets))throw new Error("Invalid image library response");setAssets(data.assets);setLoadStatus("ready");}catch(e){setLoadStatus("error");setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);onBusy(false);}}
  async function upload(){if(!file||!attested||!creator.trim()||rights==="cc0"&&!sourcePageUrl.trim())return;setBusy(true);onBusy(true);setError(null);try{
    const body=new FormData();body.set("file",file);body.set("rights",rights);body.set("attested","true");body.set("creator",creator.trim());if(rights==="cc0")body.set("sourcePageUrl",sourcePageUrl.trim());
    const res=await fetch("/api/videos/authored-slide-assets",{method:"POST",body});const data=await res.json();if(!res.ok)throw new Error(data.error??"Image upload failed");const next:AuthoredSlideAssetDTO=data.asset;setAssets(current=>[next,...current.filter(a=>a.assetId!==next.assetId)].slice(0,40));onSelect(next);setFile(null);setAttested(false);if(fileInput.current)fileInput.current.value="";
  }catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);onBusy(false);}}
  return <div className="@container min-w-0 rounded-lg border border-border/80 bg-background/30 p-3 space-y-3" aria-label={`Slide ${index} image selection`} aria-busy={busy}>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-medium">Image</p><p className="text-xs text-muted-foreground">Select a verified photo or upload one you have rights to use.</p></div><Button className="h-auto min-h-8 max-w-full whitespace-normal break-words text-center" variant="outline" type="button" size="sm" aria-label={`Choose image for slide ${index}`} aria-expanded={open} disabled={disabled||busy} onClick={()=>{if(!open){setOpen(true);setQuery("");setOrientation("all");void load();}else setOpen(false);}}>{open?"Close library":asset?"Change photo":"Choose image"}</Button></div>
    {asset&&<div className="grid min-w-0 gap-3 @[360px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"><div className="min-w-0 aspect-video overflow-hidden rounded-lg bg-muted/50 border border-border"><img src={asset.previewUrl} alt={`Selected image for slide ${index}`} className={`h-full w-full ${fit==="contain"?"object-contain":"object-cover"}`} /></div><div className="min-w-0 space-y-2"><p className="break-words text-xs text-muted-foreground">{asset.width} × {asset.height} · {orientationOf(asset)} · {asset.licenseLabel}{asset.attributionText?` · ${asset.attributionText}`:""}</p><label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Image framing<select aria-label={`Slide ${index} image fit`} className={field} value={fit} onChange={e=>onFit(e.target.value==="cover"?"cover":"contain")} disabled={disabled||busy}><option value="contain">Fit whole photo (recommended)</option><option value="cover">Fill frame · crop center</option></select></label><p className="text-xs text-muted-foreground">Illustrative source-photo framing only. Fit keeps the full photo; fill crops the centre. Only the native animated preview shows the final layout.</p><Button className="h-auto min-h-8 max-w-full whitespace-normal break-words text-center" variant="ghost" type="button" size="sm" aria-label={`Remove image from slide ${index}`} disabled={disabled||busy} onClick={()=>onSelect(null)}>Remove photo</Button></div></div>}
    {open&&<div className="space-y-3">
      <div className="rounded-lg border border-border/80 bg-background/50 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold">Approved image library</h4>
          <Button className="h-auto min-h-8 max-w-full whitespace-normal break-words text-center" type="button" size="sm" variant="outline" disabled={disabled||busy} aria-label={`Refresh images for slide ${index}`} onClick={()=>void load()}>Refresh library</Button>
        </div>
        <div className="grid min-w-0 gap-2 @[360px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Search credits or license
            <input type="search" className={field} aria-label={`Search approved images for slide ${index}`} value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} disabled={disabled||busy||loadStatus!=="ready"} placeholder="Creator or license"/>
          </label>
          <label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Photo orientation
            <select className={field} aria-label={`Image orientation for slide ${index}`} value={orientation} onChange={e=>setOrientation(e.target.value as Orientation)} disabled={disabled||busy||loadStatus!=="ready"}>
              <option value="all">All photos</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option><option value="square">Square</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="min-w-0 text-xs text-muted-foreground">
            {loadStatus==="loading"?"Loading approved images…":loadStatus==="error"?"Library unavailable. Refresh to try again.":loadStatus==="ready"?`${visibleAssets.length} of ${assets.length} loaded approved images`:"Open library to load approved images."}
          </p>
          {(query||orientation!=="all")&&<Button className="h-auto min-h-8 max-w-full whitespace-normal break-words text-center" type="button" size="sm" variant="ghost" disabled={disabled||busy} onClick={()=>{setQuery("");setOrientation("all");}}>Clear filters</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Search the loaded library (up to 40 recent eligible records), not the web. Selection stays in this draft until you save it.</p>
      </div>
      {loadStatus==="ready"&&<div className="grid max-h-72 min-w-0 gap-2 overflow-y-auto rounded-lg @[360px]:grid-cols-[repeat(2,minmax(0,1fr))]" aria-label={`Slide ${index} approved image library`}>
        {visibleAssets.length?visibleAssets.map(a=><button type="button" key={a.assetId} disabled={disabled||busy} aria-pressed={asset?.assetId===a.assetId} aria-label={`Select image ${a.assetId} for slide ${index}`} onClick={()=>onSelect(a)} className={`grid min-w-0 gap-1 rounded-lg border p-2 text-left focus-visible:outline-2 focus-visible:outline-primary ${asset?.assetId===a.assetId?"border-primary bg-primary/10":"border-border bg-background/50 hover:border-primary/70"}`}>
          <img src={a.previewUrl} alt="Verified library image" className="h-28 w-full rounded bg-muted/50 object-contain"/>
          <span className="flex min-w-0 items-start justify-between gap-2"><span className="min-w-0 break-words text-xs">{a.attributionText||a.licenseLabel}</span>{asset?.assetId===a.assetId&&<span className="shrink-0 text-xs font-medium text-primary">Selected</span>}</span>
          <span className="break-words text-xs text-muted-foreground">{a.width} × {a.height} · {orientationOf(a)} · {a.licenseLabel}</span>
        </button>):<p className="col-span-full rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">{assets.length?"No loaded photos match these filters. Clear filters or refresh the library.":"No approved images loaded yet. Upload one below."}</p>}
      </div>}
      <CommonsPhotoReview disabled={disabled||busy} onBusy={value=>{setBusy(value);onBusy(value);}} onSelect={next=>{setAssets(current=>[next,...current.filter(a=>a.assetId!==next.assetId)].slice(0,40));onSelect(next);}}/>
      <fieldset className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border border-border p-3" disabled={disabled||busy}><legend className="max-w-full break-words px-1 text-sm font-medium">Upload a photo</legend><label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Photo file<input aria-label={`Slide ${index} photo file`} ref={fileInput} className={field} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{setFile(e.target.files?.[0]??null);setAttested(false);}} /></label><label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Rights<select aria-label={`Slide ${index} photo rights`} className={field} value={rights} onChange={e=>{setRights(e.target.value==="cc0"?"cc0":"owned");setAttested(false);}}><option value="owned">I own this photo</option><option value="cc0">Documented CC0 public-domain photo</option></select></label><label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Creator or credit<input aria-label={`Slide ${index} photo creator`} className={field} maxLength={120} value={creator} onChange={e=>{setCreator(e.target.value);setAttested(false);}}/></label>{rights==="cc0"&&<label className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1 text-xs">Public source page<input aria-label={`Slide ${index} photo source`} type="url" className={field} maxLength={500} value={sourcePageUrl} onChange={e=>{setSourcePageUrl(e.target.value);setAttested(false);}}/></label>}<label className="flex min-w-0 items-start gap-2 text-xs"><input type="checkbox" className="mt-0.5 shrink-0" aria-label={`Slide ${index} photo rights attestation`} checked={attested} onChange={e=>setAttested(e.target.checked)}/><span className="min-w-0 break-words">{rights==="owned"?"I own this photo and authorize its use in this video.":"I verified the source photo is CC0 and can be used in this video."} The source is recorded; no remote image is fetched.</span></label><Button className="h-auto min-h-9 w-full min-w-0 max-w-full whitespace-normal break-words text-center" type="button" aria-label={`Upload photo for slide ${index}`} disabled={disabled||busy||!file||!creator.trim()||!attested||rights==="cc0"&&!sourcePageUrl.trim()} onClick={()=>void upload()}>{busy?"Working…":"Upload and select photo"}</Button></fieldset>
      {error&&<p role="alert" className="break-words text-sm text-red-300">{error}</p>}
    </div>}
  </div>;
}
