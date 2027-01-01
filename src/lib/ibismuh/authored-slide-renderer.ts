// SL01A: strict, silent authored portrait adapter over the existing kinetic
// HTML deck engine. No planner, asset/provider acquisition, audio graph,
// static fallback, shared legacy cache, or second renderer is entered here.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import sharp from "sharp";

import {assertPhotoSignalPlan,photoSignalActive,type PhotoSignalPlan} from "./authored-photo-signal";
import type {PhotoSignalGeometry} from "./authored-photo-signal-dom";
import type {GuidedFlowPlan} from "./authored-guided-flow-plan";
import {canonicalStringify,sha256Hex} from "./canonical";
import { authoredBarWeights, renderKineticSlideClips, type KineticClipItem, type AuthoredRasterReceipt, type DiagramGeometryFrame, type PhotoEditorialGeometryFrame } from "./slides-kinetic";
import { authoredSlideGeometry, sanitizeSlideSpec, sanitizeBrandAccent, type AuthoredSlideAspect, type AuthoredSlideImageFit, type SlideBrand, type SlideSpec, assertDiagramFocusProof, assertPhotoEditorialProof, type PhotoEditorialProof, type DiagramFocusProof } from "./slides";
import { concatSegments } from "./render";
import { runProcess } from "./proc";
import { burnAuthoredSlideCaptions, mergeAuthoredCaptionQc, validateAuthoredSlideCaptions, type AuthoredSlideCaptionQc } from "./authored-slide-captions";
import {diagramFocusEligible,isAuthoredPhotoEditorialRole,isLandscapePhotoSignalRole,photoEditorialEligible,photoEditorialBitmapBounds,SHORT_NARRATED_DURATION_PROFILE,AUTHORED_SHORT_NARRATED_MIN_MS,AUTHORED_NARRATED_MIN_MS,type AuthoredDurationProfile,type AuthoredCaptionAppearance,CINEMATIC_CAPTION_APPEARANCE,type AuthoredSlideCaptionCue} from "./authored-slides-contract";
import { materializeApprovedAuthoredMusic, materializeApprovedAuthoredPicture, validateAuthoredMusicMixBinding, validateAuthoredPictureReuse, verifyAuthoredMusicMuxIdentity, type AuthoredSlideMusicMixInput, type AuthoredSlidePictureReuse, type AuthoredSlideMusicQc } from "./authored-slide-music";
import { prepareAuthoredSlideNarration, materializeAuthoredSlideNarrationSource, muxAuthoredSlideNarration, validateAuthoredSlideNarrationBinding, type AuthoredSlideNarrationInput, type AuthoredSlideNarrationQc } from "./authored-slide-audio";

export const AUTHORED_SLIDE_FPS = 30;
export const AUTHORED_SLIDE_WIDTH = 1080;
export const AUTHORED_SLIDE_HEIGHT = 1920;

export interface AuthoredSlideRenderImage {
  path:string;
  sha256:string;
  width:number;
  height:number;
  fit:AuthoredSlideImageFit;
}
export interface AuthoredSlideRenderRow {
  sceneRef: string;
  spec: SlideSpec;
  frames: number;
  image?:AuthoredSlideRenderImage;
}
export interface AuthoredSlideRenderInput {
  videoId: string;
  slides: readonly AuthoredSlideRenderRow[];
  brand: SlideBrand | null;
  outputDir: string;
  aspect?: AuthoredSlideAspect;
  imageContract?:"authored-slide-image-v3";
  narrationContract?:"authored-slide-narration-v4";
  /** Server-derived immutable duration profile; never an unchecked route field. */
  durationProfile?:AuthoredDurationProfile;
  narration?:AuthoredSlideNarrationInput;
  captionContract?:"authored-slide-captions-v5";
  captions?:AuthoredSlideCaptionCue[];
  /** Explicit immutable appearance, not a timing or audio setting. */
  captionAppearance?:AuthoredCaptionAppearance;
  musicContract?:"authored-slide-music-v6";
  musicMix?:AuthoredSlideMusicMixInput;
  reusePicture?:AuthoredSlidePictureReuse;
  selectedSceneRef?: string;
  checkCancelled?: () => Promise<void>;
  /** Internal fixture diagnostics only (never persisted or exposed by route). */
  rasterDiagnostics?:{disableExactReuse?:boolean;onReceipt?:(receipt:AuthoredRasterReceipt)=>void;onQc?:(elapsedMs:number)=>void;onDiagramGeometry?:(receipt:DiagramGeometryFrame)=>void;onPhotoEditorialGeometry?:(receipt:PhotoEditorialGeometryFrame)=>void};
  /** Explicit private renderer proof only; not accepted by persisted routes. */
  diagramFocusProof?:{sceneRef:string;recipe:DiagramFocusProof};
  /** Server-derived from the immutable V8 deck, never a route payload. */
  diagramFocusScenes?:readonly string[];
  /** Private six-scene photographic proof only; not a persisted authoring contract. */
  photoEditorialProof?:Readonly<Record<string,PhotoEditorialProof>>;
  /** Server-derived exact immutable V9 row roles; never accepted from a route body. */
  photoEditorialScenes?:Readonly<Record<string,PhotoEditorialProof>>;
  /** Only server-derived immutable V10 selections and approved clocks. */
  guidedFlowScenes?:Readonly<Record<string,GuidedFlowPlan>>;
  /** Private selected preview only. No persisted caller or public API. */
  photoSignalProof?:{sceneRef:string;plan:PhotoSignalPlan};
  /** Server-derived V11 immutable source selections and approved clocks. */
  photoSignalScenes?:Readonly<Record<string,PhotoSignalPlan>>;
  onProgress?: (done: number,total: number,label: string) => void;
}
export interface AuthoredDiagramQc {sceneRef:string;recipe:"diagram-focus-v1";checkedFrames:number;minBitmapArea:number;minTitleGap:number;settledOpacity:1;}
export interface AuthoredPhotoEditorialQc {sceneRef:string;role:PhotoEditorialProof;checkedFrames:number;minBitmapArea:number;maxBitmapArea:number;minTitleGap:number;minContrast:number;maxContentBottom:number|null;settledOpacity:1;}
export interface AuthoredGuidedFlowQc {sceneRef:string;recipe:"guided-flow-v1";checkedFrames:number;planHash:string;}
export interface AuthoredPhotoSignalQc {sceneRef:string;recipe:"photo-signal-v1";checkedFrames:number;activeFrames:number;planHash:string;}
export interface AuthoredSlideRenderResult {
  outputPath: string;
  frames: number;
  width: 1080|1920;
  height: 1080|1920;
  fps: 30;
  sha256: string;
  sceneRefs: string[];
  audioStreams: 0|1;
  narrationQc?:AuthoredSlideNarrationQc;
  captionQc?:AuthoredSlideCaptionQc;
  musicQc?:AuthoredSlideMusicQc;
  blackFrames: 0;
  diagramFocusQc?:AuthoredDiagramQc[];
  photoEditorialQc?:AuthoredPhotoEditorialQc[];
  guidedFlowQc?:AuthoredGuidedFlowQc[];
  photoSignalQc?:AuthoredPhotoSignalQc;
  photoSignalQcs?:AuthoredPhotoSignalQc[];
}

const MAX_IMAGE_BYTES=24*1024*1024;
const MAX_IMAGE_PIXELS=56_000_000;
function validateImageBinding(image:AuthoredSlideRenderImage):void {
  if (!path.isAbsolute(image.path) || !/^[a-f0-9]{64}$/.test(image.sha256) || !Number.isInteger(image.width) || !Number.isInteger(image.height) || image.width<1 || image.height<1 || image.width>8192 || image.height>8192 || image.width*image.height>MAX_IMAGE_PIXELS || !["contain","cover"].includes(image.fit)) throw new Error("Invalid authored image binding");
}
/** Copy only the exact verified bytes to a new private render filename.
 * No extension inference from untrusted input, symlink, remote access, fallback,
 * or unchecked second read from the original source. */
export async function materializeAuthoredSlideImage(image:AuthoredSlideRenderImage,dir:string,index:number):Promise<string> {
  validateImageBinding(image);
  if(!Number.isInteger(index)||index<1||index>10)throw new Error("Invalid authored image index");
  let bytes:Buffer;
  const fd=fs.openSync(/*turbopackIgnore: true*/ image.path,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK);
  try {
    const info=fs.fstatSync(fd);
    if(!info.isFile()||info.size<1||info.size>MAX_IMAGE_BYTES)throw new Error("Authored image bytes outside safe bounds");
    bytes=Buffer.alloc(info.size);
    let offset=0;
    while(offset<bytes.length){const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);if(!n)throw new Error("Authored image bytes changed");offset+=n;}
    if(fs.fstatSync(fd).size!==bytes.length||crypto.createHash("sha256").update(bytes).digest("hex")!==image.sha256)throw new Error("Authored image bytes changed");
  } finally {fs.closeSync(fd);}
  const decoded=sharp(bytes,{limitInputPixels:MAX_IMAGE_PIXELS,failOn:"error"});
  const meta=await decoded.metadata();
  if(!meta.format||!["jpeg","png","webp"].includes(meta.format)||meta.width!==image.width||meta.height!==image.height||(meta.pages??1)!==1||(meta.orientation??1)!==1)throw new Error("Authored image format or dimensions changed");
  await decoded.stats(); // verify the full bounded raster, not just header metadata
  const ext=meta.format==="jpeg"?"jpg":meta.format;
  const target=path.join(/*turbopackIgnore: true*/ dir,`authored-image-${index}.${ext}`);
  fs.writeFileSync(/*turbopackIgnore: true*/ target,bytes,{flag:"wx",mode:0o600});
  return target;
}

function validate(input: AuthoredSlideRenderInput): void {
  authoredSlideGeometry(input.aspect);
  const narrated=input.narrationContract==="authored-slide-narration-v4";
  if((input.narrationContract!==undefined&&!narrated)||!!input.narration!==(narrated&&input.selectedSceneRef===undefined))throw new Error("Invalid authored narration contract; selected previews are visual-only");
  if (!input.videoId || input.slides.length < (narrated?8:3) || input.slides.length > (narrated?10:7)) throw new Error(narrated?"Narrated authored deck requires 8–10 slides":"Authored deck requires 3–7 slides");
  if (input.brand && (input.brand.logoUrl !== null || sanitizeBrandAccent(input.brand.accentHex) !== input.brand.accentHex)) throw new Error("Authored deck requires a local logo-free brand snapshot");
  const imageV3=input.imageContract==="authored-slide-image-v3";
  if(input.imageContract!==undefined&&!imageV3)throw new Error("Unsupported authored image contract");
  const refs = new Set<string>();
  for (const [index,row] of input.slides.entries()) {
    if (typeof row.sceneRef !== "string" || !row.sceneRef.trim() || refs.has(row.sceneRef)) throw new Error("Invalid authored scene identity");
    refs.add(row.sceneRef);
    if(narrated&&row.sceneRef!==`s${index+1}`)throw new Error("Narrated authored scene identity changed");
    if (!Number.isInteger(row.frames) || row.frames < (narrated?180:60) || row.frames > (narrated?360:240) || narrated&&row.frames%30!==0) throw new Error(narrated?"Narrated authored slide duration is outside 6–12 whole seconds":"Authored slide duration is outside 2–8 seconds");
    const spec = row.spec;
    if (!isDeepStrictEqual(spec,sanitizeSlideSpec(spec)) || !["statement","steps","bars",...(imageV3?["photo"]:[])].includes(spec.layout) || index === 0 && spec.layout !== "statement" && !(imageV3&&spec.layout==="photo")) throw new Error("Unsupported or noncanonical authored slide spec");
    if (row.image) {
      if(!imageV3||!spec.useImage||!["photo","steps"].includes(spec.layout))throw new Error("Unsupported authored slide image binding");
      validateImageBinding(row.image);
    } else if(spec.useImage||spec.layout==="photo")throw new Error("Authored slide image is missing");
    if (spec.layout === "steps" && spec.steps.length < 2 || spec.layout === "bars" && (!spec.number || spec.bars.length < 2 || spec.bars.some(b => !b.valueText))) throw new Error("Authored slide missing its actual focal content");
    if (spec.layout === "bars") authoredBarWeights(spec);
  }
  const totalFrames=input.slides.reduce((sum,row)=>sum+row.frames,0);
  if(input.durationProfile!==undefined&&(input.durationProfile!==SHORT_NARRATED_DURATION_PROFILE||!narrated||input.aspect!=="16:9"||input.captionContract!=="authored-slide-captions-v5"||input.musicContract!==undefined))throw new Error("Invalid short narrated timing profile");
  const minimumSeconds=(input.durationProfile?AUTHORED_SHORT_NARRATED_MIN_MS:AUTHORED_NARRATED_MIN_MS)/1000;
  if(narrated?(totalFrames<minimumSeconds*AUTHORED_SLIDE_FPS||totalFrames>90*AUTHORED_SLIDE_FPS):totalFrames>30*AUTHORED_SLIDE_FPS)throw new Error(narrated?`Narrated authored deck duration outside ${minimumSeconds}–90 seconds`:"Authored deck exceeds 30 seconds");
  if (input.selectedSceneRef !== undefined && !refs.has(input.selectedSceneRef)) throw new Error("Selected authored scene is absent");
  if(input.narration){
    validateAuthoredSlideNarrationBinding(input.narration,totalFrames);
  }
  const captioned=input.captionContract==="authored-slide-captions-v5";
  if(input.captionContract!==undefined&&!captioned||captioned!==!!input.captions||captioned&&!narrated)throw new Error("Invalid authored caption contract");
  if(input.captionAppearance!==undefined&&(input.captionAppearance!==CINEMATIC_CAPTION_APPEARANCE||!captioned||input.aspect!=="16:9"||input.musicContract!==undefined))throw new Error("Invalid cinematic caption appearance");
  if(input.captions)validateAuthoredSlideCaptions(input.captions,input.slides);
  const scored=input.musicContract==="authored-slide-music-v6";
  if(input.musicContract!==undefined&&!scored||scored&&!narrated||!!input.musicMix!==(scored&&input.selectedSceneRef===undefined)||input.reusePicture&&!input.musicMix)throw new Error("Invalid authored music contract; selected previews remain silent");
  if(input.musicMix)validateAuthoredMusicMixBinding(input.musicMix,totalFrames);
  if(input.diagramFocusProof){
    const row=input.slides.find(row=>row.sceneRef===input.diagramFocusProof?.sceneRef);
    if(narrated||captioned||scored||!imageV3||input.reusePicture||!row?.image||input.selectedSceneRef!==undefined&&input.selectedSceneRef!==row.sceneRef)throw Error("Diagram focus proof requires an unscored V3 visual deck");
    assertDiagramFocusProof(input.diagramFocusProof.recipe,row.spec,input.aspect??"9:16",row.image,false,input.brand);
  }
  if(input.diagramFocusScenes!==undefined){
    if(input.diagramFocusProof||narrated||captioned||scored||!imageV3||input.reusePicture||input.brand||input.aspect!=="16:9"||!input.diagramFocusScenes.length||new Set(input.diagramFocusScenes).size!==input.diagramFocusScenes.length)throw Error("Invalid V8 diagram focus scene map");
    for(const ref of input.diagramFocusScenes){const row=input.slides.find(r=>r.sceneRef===ref);if(!row?.image||!diagramFocusEligible({aspect:input.aspect,narrated:false,layout:row.spec.layout,headline:row.spec.headline,fit:row.image.fit,image:row.image}))throw Error("Ineligible V8 diagram focus scene");assertDiagramFocusProof("diagram-focus-v1",row.spec,input.aspect,row.image);}
  }
  if(input.photoEditorialScenes!==undefined){
    const roles=input.photoEditorialScenes,entries=Object.entries(roles);
    if(input.photoEditorialProof||input.diagramFocusProof||input.diagramFocusScenes||scored||narrated!==captioned||!imageV3||input.reusePicture||input.brand||input.aspect!=="16:9"||!entries.length)throw Error("Invalid V9 photo editorial scene map");
    for(const [ref,role] of entries){const row=input.slides.find(r=>r.sceneRef===ref);if(!isAuthoredPhotoEditorialRole(role)||!row?.image||!photoEditorialEligible(role,{aspect:input.aspect,narrated,captions:captioned,music:false,layout:row.spec.layout,headline:row.spec.headline,fit:row.image.fit,image:row.image}))throw Error("Ineligible V9 photo editorial scene");assertPhotoEditorialProof(role,row.spec,input.aspect,row.image,captioned);}
  }
  if(input.photoEditorialProof!==undefined){
    const roles=input.photoEditorialProof;
    if(input.diagramFocusProof||input.diagramFocusScenes||scored||!imageV3||input.reusePicture||input.brand||input.aspect!=="16:9")throw Error("Unknown private photo editorial proof");
    if(captioned){
      // Focused public fictional caption geometry fixture only; no actual
      // narration source, full export, persisted V9, or caller-supplied map.
      if(!narrated||input.narration||!input.selectedSceneRef||!["s2","s3"].includes(input.selectedSceneRef)||input.slides.length!==8||input.slides.some((r,i)=>r.sceneRef!=="s"+(i+1)||r.frames!==(i<4?240:210))||Object.keys(roles).sort().join(",")!=="s2,s3"||roles.s2!=="portrait-detail-v1"||roles.s3!=="landscape-detail-v1")throw Error("Unknown private captioned photo editorial proof");
    }else if(narrated||input.slides.length!==6||input.slides.some((r,i)=>r.sceneRef!=="s"+(i+1)||r.frames!==150)||Object.keys(roles).sort().join(",")!=="s2,s3,s4,s5"||roles.s2!=="portrait-detail-v1"||roles.s3!=="landscape-detail-v1"||roles.s4!=="landscape-detail-v1"||roles.s5!=="portrait-detail-v1")throw Error("Unknown private photo editorial proof");
    for(const row of input.slides){const role=roles[row.sceneRef];if(role)assertPhotoEditorialProof(role,row.spec,input.aspect,row.image,captioned);}
  }
  if(input.guidedFlowScenes!==undefined){
    const entries=Object.entries(input.guidedFlowScenes);
    if(input.diagramFocusProof||input.diagramFocusScenes||input.photoEditorialProof||!narrated||!captioned||scored||input.reusePicture||input.brand||input.aspect!=="16:9"||!entries.length)throw Error("Invalid V10 guided process selection");
    for(const [ref,plan] of entries){
      const row=input.slides.find(r=>r.sceneRef===ref);
      if(!row||row.image||row.spec.layout!=="steps"||row.frames*1000/AUTHORED_SLIDE_FPS!==plan.durationMs||input.photoEditorialScenes?.[ref])throw Error("Invalid V10 guided scene");
    }
  }
  if(input.photoSignalScenes){
    if(input.photoSignalProof||input.photoEditorialProof||input.diagramFocusProof||input.diagramFocusScenes||!narrated||!captioned||scored||input.brand||input.reusePicture||input.aspect!=="16:9"||!Object.keys(input.photoSignalScenes).length)throw Error("Invalid V11 source photo signal map");
    for(const [sceneRef,plan] of Object.entries(input.photoSignalScenes)){
      const row=input.slides.find(r=>r.sceneRef===sceneRef);
      if(!row?.image||!isLandscapePhotoSignalRole(input.photoEditorialScenes?.[sceneRef])||input.guidedFlowScenes?.[sceneRef])throw Error("Invalid V11 source photo signal scene");
      assertPhotoSignalPlan(plan,row.image.sha256,row.frames*1000/AUTHORED_SLIDE_FPS);
    }
  }
  if(input.photoSignalProof){
    const {sceneRef,plan}=input.photoSignalProof,row=input.slides.find(r=>r.sceneRef===sceneRef);
    if(!narrated||!captioned||scored||input.narration||input.brand||input.reusePicture||input.aspect!=="16:9"||input.selectedSceneRef!==sceneRef||!row?.image||input.photoEditorialScenes?.[sceneRef]!=="landscape-detail-v1"||input.guidedFlowScenes?.[sceneRef])throw Error("Photo signal proof requires one selected captioned editorial preview");
    assertPhotoSignalPlan(plan,row.image.sha256,row.frames*1000/AUTHORED_SLIDE_FPS);
  }
  if(input.reusePicture)validateAuthoredPictureReuse(input.reusePicture,totalFrames,input.captions?.length??0);
}

// Probe every presented frame, not just container-declared nb_frames. Integer
// PTS in the stream timescale catches concat rounding / duplicate frames.
export async function verifyAuthoredSlideArtifact(file: string,frames: number,aspect:AuthoredSlideAspect="9:16",narrated=false): Promise<void> {
  const {width,height}=authoredSlideGeometry(aspect);
  const result = await runProcess("ffprobe",["-v","error","-show_streams","-show_frames","-show_entries","stream=codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,time_base:frame=media_type,best_effort_timestamp","-of","json",file],{timeoutMs:120_000,label:"authored-slide artifact frame QC"});
  const probe = JSON.parse(result.stdout) as {streams?:{codec_type:string;codec_name:string;width:number;height:number;pix_fmt:string;avg_frame_rate:string;time_base:string}[];frames?:{media_type:string;best_effort_timestamp:number}[]};
  const stream = probe.streams?.[0];
  const pictureFrames=narrated?probe.frames?.filter(f=>f.media_type==="video"):probe.frames;
  if (probe.streams?.length !== (narrated?2:1) || narrated&&probe.streams?.[1]?.codec_type!=="audio" || !stream || stream.codec_type !== "video" || stream.codec_name !== "h264" || stream.width !== width || stream.height !== height || stream.pix_fmt !== "yuv420p" || stream.avg_frame_rate !== "30/1" || pictureFrames?.length !== frames) throw new Error(`Authored slide output has invalid media shape or frame count: ${JSON.stringify({streams:probe.streams,actualFrames:pictureFrames?.length,expectedFrames:frames})}`);
  const [num,den] = stream.time_base.split("/").map(Number);
  if (!Number.isInteger(num) || !Number.isInteger(den) || num<=0 || den<=0 || pictureFrames.some((frame,i) => frame.media_type!=="video" || !Number.isInteger(frame.best_effort_timestamp) || frame.best_effort_timestamp * num * 30 !== i * den)) throw new Error("Authored slide output has noncanonical frame PTS");
  const black = await runProcess("ffmpeg",["-nostdin","-hide_banner","-loglevel","info","-nostats","-threads","2","-i",file,"-map","0:v:0","-vf","scale=in_range=auto:out_range=tv,format=yuv420p,blackframe=amount=98:threshold=38","-an","-sn","-dn","-fps_mode","passthrough","-f","null","-","-progress","pipe:1"],{timeoutMs:120_000,label:"authored-slide full-frame black QC"});
  const counters=[...black.stdout.matchAll(/^frame=(\d+)\s*$/gm)];
  if (!/^progress=end\s*$/m.test(black.stdout) || Number(counters.at(-1)?.[1])!==frames || /blackframe[^\]]*\].*pblack:/.test(black.stderr)) throw new Error("Authored slide black-frame QC failed or incomplete");
}

export async function renderAuthoredSlides(input: AuthoredSlideRenderInput): Promise<AuthoredSlideRenderResult> {
  validate(input);
  const geometry=authoredSlideGeometry(input.aspect);
  await input.checkCancelled?.();
  const root = path.resolve(input.outputDir);
  // concat list entries use the existing native quote syntax. These paths
  // are server-owned, and we refuse any ambiguous syntax rather than parse it.
  if (/[\r\n']/u.test(root)) throw new Error("Invalid authored slide output directory");
  fs.mkdirSync(root,{recursive:true});
  const dir = fs.mkdtempSync(path.join(root,"authored-slides-"));
  const outputPath = path.join(dir,"visual.mp4");
  let complete=false;
  try {
    const selected=input.selectedSceneRef===undefined ? input.slides.map((_,i)=>i) : [input.slides.findIndex(row=>row.sceneRef===input.selectedSceneRef)];
    const rows=selected.map(i=>input.slides[i]);
    const frames=rows.reduce((sum,row)=>sum+row.frames,0);
    // V6 consumes the exact previously auditioned normalized AAC. Prove
    // the raw narration independently, but do not normalize it or the mix
    // again. V1–5 continue their original narration/silent path.
    if(input.musicMix&&input.narration)await materializeAuthoredSlideNarrationSource(input.narration,frames,dir,input.checkCancelled);
    const preparedMusic=input.musicMix?await materializeApprovedAuthoredMusic(input.musicMix,frames,dir,input.checkCancelled):null;
    const audio=preparedMusic?preparedMusic.audioPath:input.narration?await prepareAuthoredSlideNarration(input.narration,frames,dir,input.checkCancelled):null;
    let qcStart=performance.now();
    const diagramGeometry=new Map<number,DiagramGeometryFrame[]>(),editorialGeometry=new Map<number,PhotoEditorialGeometryFrame[]>(),guidedGeometry=new Map<number,number[]>(),signalGeometry=new Map<number,Map<number,PhotoSignalGeometry>>();
    const signalPlans=input.photoSignalScenes??(input.photoSignalProof?{[input.photoSignalProof.sceneRef]:input.photoSignalProof.plan}:undefined);
    const editorialRoles=input.photoEditorialScenes??input.photoEditorialProof;
    let photoEditorialQc:AuthoredPhotoEditorialQc[]|undefined;
    let guidedFlowQc:AuthoredGuidedFlowQc[]|undefined;
    let photoSignalQc:AuthoredPhotoSignalQc|undefined;
    let photoSignalQcs:AuthoredPhotoSignalQc[]|undefined;
    let diagramFocusQc:AuthoredDiagramQc[]|undefined;
    let captionQc:AuthoredSlideCaptionQc|undefined;
    if(input.reusePicture){
      // The backend owns exact source lineage/approval/policy and supplied
      // the previously verified full narrated picture bytes. Revalidate the
      // actual private snapshot, and retain only its video during the mux.
      const reused=await materializeApprovedAuthoredPicture(input.reusePicture,frames,input.captions?.length??0,dir,input.checkCancelled);
      await verifyAuthoredSlideArtifact(reused,frames,input.aspect,true);
      fs.renameSync(reused,outputPath);
      captionQc=input.reusePicture.captionQc;
    }else{
      const items:KineticClipItem[]=[];
      for(const i of selected){
        await input.checkCancelled?.();
        const row=input.slides[i];
        const imageUrl=row.image?await materializeAuthoredSlideImage(row.image,dir,i+1):null;
        items.push({scene:{index:i+1,rehook:false},spec:row.spec,durationMs:row.frames*1000/AUTHORED_SLIDE_FPS,imageUrl,...(row.image?{authoredImage:{sha256:row.image.sha256,width:row.image.width,height:row.image.height,fit:row.image.fit}}:{}),...(input.diagramFocusProof?.sceneRef===row.sceneRef?{diagramFocus:input.diagramFocusProof.recipe}:input.diagramFocusScenes?.includes(row.sceneRef)?{diagramFocus:"diagram-focus-v1" as const}:{}),...(editorialRoles?.[row.sceneRef]?{photoEditorial:editorialRoles[row.sceneRef]}:{}),...(input.guidedFlowScenes?.[row.sceneRef]?{guidedFlow:input.guidedFlowScenes[row.sceneRef]}:{}),...(signalPlans?.[row.sceneRef]?{photoSignal:signalPlans[row.sceneRef]}:{})});
      }
      const clips=await renderKineticSlideClips(dir,items,{
        outDir:dir,brand:input.brand,motion:null,fps:AUTHORED_SLIDE_FPS,force:true,strictAuthored:true,aspect:input.aspect,authoredCaptions:!!input.captions,disableExactAuthoredRasterReuse:input.rasterDiagnostics?.disableExactReuse,onAuthoredRasterReceipt:input.rasterDiagnostics?.onReceipt,onDiagramGeometry:input.diagramFocusScenes?g=>{if(input.diagramFocusScenes?.includes(input.slides[g.sceneIndex-1]?.sceneRef)){const prior=diagramGeometry.get(g.sceneIndex)??[];prior.push(g);diagramGeometry.set(g.sceneIndex,prior);}input.rasterDiagnostics?.onDiagramGeometry?.(g);}:input.rasterDiagnostics?.onDiagramGeometry,onPhotoEditorialGeometry:input.photoEditorialScenes?g=>{const prior=editorialGeometry.get(g.sceneIndex)??[];prior.push(g);editorialGeometry.set(g.sceneIndex,prior);input.rasterDiagnostics?.onPhotoEditorialGeometry?.(g);}:input.rasterDiagnostics?.onPhotoEditorialGeometry,onGuidedFlowGeometry:input.guidedFlowScenes?(sceneIndex,frame)=>{const prior=guidedGeometry.get(sceneIndex)??[];prior.push(frame);guidedGeometry.set(sceneIndex,prior);}:undefined,onPhotoSignalGeometry:signalPlans?(scene,frame,g)=>{const perScene=signalGeometry.get(scene)??new Map<number,PhotoSignalGeometry>();if(perScene.has(frame))throw Error("Duplicate photo signal geometry");perScene.set(frame,g);signalGeometry.set(scene,perScene);}:undefined,checkCancelled:input.checkCancelled,onProgress:input.onProgress,
      });
      if(signalPlans){
        const checked=selected.filter(i=>!!signalPlans[input.slides[i].sceneRef]).map(i=>{
          const row=input.slides[i],plan=signalPlans[row.sceneRef],geometry=signalGeometry.get(i+1);
          if(!geometry||geometry.size!==row.frames)throw Error("Incomplete photo signal frame coverage");
          let activeFrames=0;
          for(let f=0;f<row.frames;f++){const g=geometry.get(f),active=photoSignalActive(plan,f*1000/AUTHORED_SLIDE_FPS);if(!g?.contained||g.active!==active)throw Error("Photo signal timing or geometry differs");if(active)activeFrames++;}
          return {sceneRef:row.sceneRef,recipe:"photo-signal-v1" as const,checkedFrames:row.frames,activeFrames,planHash:sha256Hex(canonicalStringify(plan))};
        });
        if(input.photoSignalProof)photoSignalQc=checked[0];else photoSignalQcs=checked;
      }
      if(input.guidedFlowScenes)guidedFlowQc=selected.filter(i=>!!input.guidedFlowScenes?.[input.slides[i].sceneRef]).map(i=>{
        const row=input.slides[i],plan=input.guidedFlowScenes?.[row.sceneRef],frames=guidedGeometry.get(i+1)??[];
        if(!plan||frames.length!==row.frames||frames.some((frame,f)=>frame!==f))throw Error("V10 guided-flow geometry coverage failed");
        return {sceneRef:row.sceneRef,recipe:"guided-flow-v1" as const,checkedFrames:frames.length,planHash:sha256Hex(canonicalStringify(plan))};
      });
      if(input.diagramFocusScenes)diagramFocusQc=selected.filter(i=>input.diagramFocusScenes?.includes(input.slides[i].sceneRef)).map(i=>{
        const row=input.slides[i],frames=diagramGeometry.get(i+1)??[];
        if(frames.length!==row.frames||frames.some((g,f)=>g.frame!==f||!g.focusRecipeApplied||!g.contained||g.titleGap<12||g.bitmapArea<1920*1080*.45)||frames.at(-1)?.opacity!==1)throw Error("V8 diagram geometry proof failed");
        return {sceneRef:row.sceneRef,recipe:"diagram-focus-v1" as const,checkedFrames:frames.length,minBitmapArea:Math.min(...frames.map(f=>f.bitmapArea)),minTitleGap:Math.min(...frames.map(f=>f.titleGap)),settledOpacity:1 as const};
      });
      if(input.photoEditorialScenes)photoEditorialQc=selected.filter(i=>!!input.photoEditorialScenes?.[input.slides[i].sceneRef]).map(i=>{
        const row=input.slides[i],role=input.photoEditorialScenes?.[row.sceneRef],frames=editorialGeometry.get(i+1)??[],captioned=!!input.captions;
        if(!role||!row.image||frames.length!==row.frames)throw Error("V9 photo editorial frame coverage failed");
        const bounds=photoEditorialBitmapBounds(role,captioned,row.image),first=frames[0],last=frames[frames.length-1];
        if(frames.some((g,f)=>g.frame!==f||g.role!==role||!g.contained||g.opacity!==1||g.titleGap<12||g.contrast<4.5||!Number.isFinite(g.bitmapArea)||g.bitmapArea<bounds.minArea*.99||g.bitmapArea>bounds.maxArea*1.01||g.scale<.9399||g.scale>1.0001||f>0&&g.scale+.000001<frames[f-1].scale||JSON.stringify(g.titleRect)!==JSON.stringify(first.titleRect)||captioned&&(g.captionBandTop!==804||g.maxContentBottom===undefined||!Number.isFinite(g.maxContentBottom)||g.maxContentBottom>792))||first.scale>=.95||last.scale!==1||last.bitmapArea<=first.bitmapArea)throw Error("V9 photo editorial geometry failed");
        return {sceneRef:row.sceneRef,role,checkedFrames:frames.length,minBitmapArea:Math.min(...frames.map(g=>g.bitmapArea)),maxBitmapArea:Math.max(...frames.map(g=>g.bitmapArea)),minTitleGap:Math.min(...frames.map(g=>g.titleGap)),minContrast:Math.min(...frames.map(g=>g.contrast)),maxContentBottom:captioned?Math.max(...frames.map(g=>{if(typeof g.maxContentBottom!=="number"||!Number.isFinite(g.maxContentBottom))throw Error("Missing caption content bounds");return g.maxContentBottom;})):null,settledOpacity:1 as const};
      });
      let paths=clips.map(file=>{ if (!file || !fs.existsSync(/*turbopackIgnore: true*/ file)) throw new Error("Authored slide renderer did not produce every clip"); return file; });
      await input.checkCancelled?.();
      qcStart=performance.now();
      for (const [i,file] of paths.entries()) await verifyAuthoredSlideArtifact(file,rows[i].frames,input.aspect);
      if(input.captions){
        const captionedPaths:string[]=[],receipts:AuthoredSlideCaptionQc[]=[];
        const totalFrames=input.slides.reduce((sum,row)=>sum+row.frames,0);
        for(const [i,file] of paths.entries()){
          const startFrame=input.slides.slice(0,selected[i]).reduce((sum,row)=>sum+row.frames,0);
          const output=path.join(dir,`authored-captioned-${selected[i]+1}.mp4`);
          receipts.push(await burnAuthoredSlideCaptions({picture:file,output,scratch:path.join(dir,`authored-caption-track-${selected[i]+1}`),cues:input.captions,startFrame,frames:rows[i].frames,totalFrames,dims:geometry,appearance:input.captionAppearance,checkCancelled:input.checkCancelled}));
          await verifyAuthoredSlideArtifact(output,rows[i].frames,input.aspect);
          captionedPaths.push(output);
        }
        captionQc=mergeAuthoredCaptionQc(receipts);if(captionQc.frameCount!==frames)throw new Error("Authored caption QC frame coverage changed");
        paths=captionedPaths;
      }
      if (paths.length===1) fs.renameSync(paths[0],outputPath);
      else await concatSegments(paths,outputPath,rows.map(row=>row.frames/AUTHORED_SLIDE_FPS));
      await input.checkCancelled?.();
      if (paths.length>1) await verifyAuthoredSlideArtifact(outputPath,frames,input.aspect);
    }
    let narrationQc:AuthoredSlideNarrationQc|undefined;
    let musicQc:AuthoredSlideMusicQc|undefined;
    if(audio&&input.narration){
      const narratedPath=path.join(dir,"narrated.mp4");
      narrationQc=await muxAuthoredSlideNarration(outputPath,audio,narratedPath,input.narration,input.checkCancelled);
      await verifyAuthoredSlideArtifact(narratedPath,frames,input.aspect,true);
      if(input.musicMix&&preparedMusic)musicQc=await verifyAuthoredMusicMuxIdentity({picture:outputPath,final:narratedPath,music:input.musicMix,prepared:preparedMusic,frames,pictureReused:!!input.reusePicture,priorPictureSha256:input.reusePicture?.sha256,checkCancelled:input.checkCancelled});
      await input.checkCancelled?.();
      fs.renameSync(narratedPath,outputPath);
    }
    input.rasterDiagnostics?.onQc?.(performance.now()-qcStart);
    const sha256=crypto.createHash("sha256").update(fs.readFileSync(/*turbopackIgnore: true*/ outputPath)).digest("hex");
    await input.checkCancelled?.();
    // The unique private render directory retains only its verified artifact.
    for (const entry of fs.readdirSync(/*turbopackIgnore: true*/ dir)) if (entry!=="visual.mp4") fs.rmSync(path.join(dir,entry),{recursive:true,force:true});
    complete=true;
    return {outputPath,frames,...geometry,fps:30,sha256,sceneRefs:rows.map(row=>row.sceneRef),audioStreams:narrationQc?1:0,...(narrationQc?{narrationQc}:{}),...(captionQc?{captionQc}:{}),...(musicQc?{musicQc}:{}),...(diagramFocusQc?{diagramFocusQc}:{}),...(photoEditorialQc?{photoEditorialQc}:{}),...(guidedFlowQc?{guidedFlowQc}:{}),...(photoSignalQc?{photoSignalQc}:{}),...(photoSignalQcs?{photoSignalQcs}:{}),blackFrames:0};
  } finally {
    if (!complete) fs.rmSync(/*turbopackIgnore: true*/ dir,{recursive:true,force:true});
  }
}
