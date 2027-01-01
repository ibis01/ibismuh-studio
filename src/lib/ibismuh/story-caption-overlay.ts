// Server-only overlay track, built from the same validated plan cues used by
// canvas preview and SRT. Rasterize only one transparent PNG per cue; the
// concat clock repeats each frame until its measured boundary. No ASS/SVG
// injection from user words, no per-word animation, no external providers.
import path from "node:path";
import { writeFile } from "node:fs/promises";
import sharp, { type OverlayOptions } from "sharp";
import { storyCaptionLayout, type StoryCaptionCue } from "./story-caption-style";
const FONT = path.resolve("public/fonts/liberation/LiberationSans-Bold.ttf");
const escapeMarkup = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** One caption card precisely follows the approved 16:9 style. For unusual
 * long words or wide scripts, proportionally shrink text rather than clip. */
export async function renderStoryCaptionPng(text: string, width: number, height: number, appearance?:"cinema-dark-v1"): Promise<Buffer> {
  if (!text.trim() || text.split("\n").length > 2) throw new Error("Story caption overlay requires one or two nonempty lines");
  const layout = storyCaptionLayout(width, height), lines = text.split("\n");
  const card=appearance==="cinema-dark-v1"?'fill="#29384b" fill-opacity="1"':'fill="#101318" fill-opacity="0.88"';
  const base = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect x="${layout.boxX}" y="${layout.boxY}" width="${layout.boxW}" height="${layout.boxH}" rx="${layout.radius}" ${card}/></svg>`);
  const layers: OverlayOptions[] = [];
  for (let i=0;i<lines.length;i++) {
    const line = lines[i];
    let size = layout.fontPx;
    const render = () => sharp({ text: { text:`<span foreground="#fafbfd">${escapeMarkup(line)}</span>`, font:`Liberation Sans Bold ${size}`, fontfile:FONT, dpi:72, rgba:true } }).png().toBuffer({resolveWithObject:true});
    let img = await render();
    const maxW = Math.floor(layout.boxW * 0.94), maxH = Math.floor(layout.lineHeight * 0.92);
    if (img.info.width > maxW || img.info.height > maxH) {
      size = Math.floor(size * Math.min(maxW / img.info.width, maxH / img.info.height));
      if (size < 8) throw new Error("Story caption is too wide to render legibly");
      img = await render();
    }
    if (img.info.width > maxW || img.info.height > maxH) throw new Error("Story caption exceeds safe area");
    const centerY = layout.boxY + layout.boxH / 2 + (i-(lines.length-1)/2)*layout.lineHeight;
    layers.push({ input:img.data,left:Math.round((width-img.info.width)/2),top:Math.round(centerY-img.info.height/2) });
  }
  return sharp(base).composite(layers).png().toBuffer();
}
/** Produce an ffconcat image track with frame-quantized measured cue changes.
 * Each PNG carries just one complete phrase. The final repeated entry is
 * required for concat's last duration; caller limits output to video length. */
export async function writeStoryCaptionTrack(scratch: string, cues: StoryCaptionCue[], dims:{width:number;height:number}, fps:number, totalMs:number, appearance?:"cinema-dark-v1"):Promise<string> {
  const totalFrames = Math.ceil(totalMs*fps/1000);
  const list: string[] = ["ffconcat version 1.0"];
  const transparent = "story-caption-clear.png";
  const layout=storyCaptionLayout(dims.width,dims.height);
  // Store only the caption card, not a 1920×1080 transparent frame.
  await sharp({create:{width:layout.boxW,height:layout.boxH,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).png().toFile(path.join(scratch,transparent));
  let frame=0, lastFile=transparent;
  const add=(file:string,frames:number)=>{if(frames<=0)return;list.push(`file '${file}'`, `option framerate ${fps}`, `duration ${(frames/fps).toFixed(9)}`);lastFile=file;frame+=frames;};
  for (let i=0;i<cues.length;i++) {
    const cue=cues[i], start=Math.min(totalFrames,Math.round(cue.startMs*fps/1000)), end=Math.min(totalFrames,Math.round(cue.endMs*fps/1000));
    if (start>frame) add(transparent,start-frame);
    if (end<=frame) throw new Error("Story caption shorter than one rendered frame");
    const file=`story-caption-${String(i).padStart(4,"0")}.png`;
    const panel=await sharp(await renderStoryCaptionPng(cue.text,dims.width,dims.height,appearance)).extract({left:layout.boxX,top:layout.boxY,width:layout.boxW,height:layout.boxH}).png().toBuffer();
    await writeFile(path.join(scratch,file),panel);
    add(file,end-frame);
  }
  if (totalFrames>frame) add(transparent,totalFrames-frame);
  list.push(`file '${lastFile}'`,`option framerate ${fps}`);
  const manifest=path.join(scratch,"story-captions.ffconcat");await writeFile(manifest,list.join("\n")+"\n","utf8");return manifest;
}
