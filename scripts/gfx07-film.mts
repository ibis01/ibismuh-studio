import { windShot } from "./gfx09-wind";
import { valley } from "./gfx08-rain";
// Run with FFmpeg including flite and Playwright Chromium installed.
// node --import tsx scripts/gfx07-film.mts /path/to/new-output-directory
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { renderGraphics } from "../src/lib/ibismuh/graphics/render";
import { narratedShot } from "../src/lib/ibismuh/graphics/narrated-shot";
import { validateGraphicsDoc, type GraphicsElement, type GraphicsScene } from "../src/lib/ibismuh/graphics/types";
import { compileVisualProduction } from "../src/lib/ibismuh/graphics/authoring/document-compiler";
import { defaultArtDirection } from "../src/lib/ibismuh/graphics/authoring/style-bible";
import { waterCycleRegistry, waterCyclePlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/water-cycle";
import { batteryLampRegistry, batteryLampPlan } from "../src/lib/ibismuh/graphics/authoring/fixtures/battery-lamp";

const outDir = resolve(process.argv[2] ?? "gfx07-film");
if (existsSync(outDir)) throw new Error("Choose a fresh output directory");
mkdirSync(outDir,{recursive:true});
const voFiles = new Map<string,string>();
function card(id:string, heading:string, sub:string, narration:string):GraphicsScene {
  const elements:GraphicsElement[]=[];
  const at=(x:number,y:number)=>({x,y,scale:1,rotateDeg:0});
  const fade=(delayMs:number)=>({kind:"fade" as const,delayMs,durationMs:540,ease:"measured-out" as const});
  for(let i=0;i<5;i++){
    elements.push({id:"orbit-"+i,kind:"shape",at:at(1480,540),
      shape:{kind:"circle",r:320-i*60,fill:["#12354d","#18526b","#207a86","#3ab4b4","#ffcc65"][i]},
      enter:{...fade(i*170),kind:"grow"}});
  }
  function label(key:string,text:string,y:number,sizePx:number,color:string,delay:number){
    elements.push({id:key,kind:"headline",at:at(136,y),text:{text,sizePx,color,align:"left",space:"screen"},enter:fade(delay)});
  }
  label("mark","IBISMUH STUDIO    /    SCIENCE",306,30,"#66ddd0",0);
  label("headline",heading,520,90,"#ffffff",290);
  label("deck",sub,628,42,"#b9d8ea",670);
  return {id,narration,durationMs:5000,background:"#091f34",elements};
}
function example(registry:ReturnType<typeof waterCycleRegistry>,plan:typeof waterCyclePlan,narration:string) {
  const {doc,qualityReport:q}=compileVisualProduction(plan(registry),defaultArtDirection(),registry);
  if(!doc || q.compileIssues.length || q.qaFindings.some(f=>f.severity==="error")) throw new Error(JSON.stringify(q));
  return {...doc.scenes[0],narration};
}
const wind=process.argv.includes("--wind");
const shots=wind ? [
  card("opening","From wind to light","Inside a wind turbine","How can a breeze on a hillside light a room miles away?"),
  windShot(false),windShot(true),
  card("ending","Energy changes form","Wind, rotation and electricity","The turbine converts energy from moving air into rotation. The generator converts that rotation into electricity."),
] : [
  card("opening","What drives flow?","Rainfall and electric current","A falling raindrop and a glowing lamp have something in common. Both tell a story about energy."),
  process.argv.includes("--valley") ? valley() : example(waterCycleRegistry(),waterCyclePlan,"Tiny drops of water join together in a cloud. When they grow heavy enough, gravity pulls them down as rain. The water gathers in a puddle."),
  example(batteryLampRegistry(),batteryLampPlan,"A battery creates a voltage. A closed path lets current flow through the lamp. The lamp converts electrical energy into light and heat."),
  card("ending","Follow the path","Gravity pulls. Voltage drives.","Rain falls toward the ground. Electric charge moves around a closed circuit. Different forces, different paths.")
];
const scenes=shots.map(shot=>{
  const wav=resolve(outDir,shot.id+".wav");
  writeFileSync(wav+".txt",shot.narration);
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","flite=textfile="+shot.id+".wav.txt:voice=slt","-ar","48000",wav],{cwd:outDir});
  const seconds=Number(execFileSync("ffprobe",["-v","error","-show_entries","format=duration","-of","csv=p=0",wav]));
  voFiles.set(shot.id,wav);
  const scene=narratedShot(shot,seconds,24);
  if (!scene.durationMs) throw new Error("Missing shot duration");
  scene.camera=[{tMs:0,zoom:1,tx:0,ty:0},{tMs:scene.durationMs,zoom:1.045,tx:0,ty:0,ease:"glide"}];
  return scene;
});
const result=validateGraphicsDoc({version:1,title:wind?"From wind to light":"What drives flow?",width:1920,height:1080,fps:24,scenes,
  nativeTransitions:[{type:"iris",frames:12},{type:"crossfade",frames:12},{type:"iris",frames:12}]});
if(!result.doc || result.warnings.length) throw new Error(JSON.stringify([result.errors,result.warnings]));
writeFileSync(resolve(outDir,"film.json"),JSON.stringify(result.doc,null,2));
console.log((await renderGraphics(result.doc,{outDir,voFiles})).file);
