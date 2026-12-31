// Private synthetic clock proof; actual provider timing and persisted workflow are separate.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {createRequire} from "node:module";
import vm from "node:vm";
import {planGuidedFlow} from "../src/lib/ibismuh/authored-guided-flow-plan";
const scratch=fs.mkdtempSync(path.join(os.tmpdir(),"guided-flow-native-"));
process.env.DATABASE_URL=`file:${path.join(scratch,"fixture.db")}`;
process.env.IBISMUH_STUDIO_STORAGE_DRIVER="local";
process.env.IBISMUH_STUDIO_UPLOAD_ROOT=scratch;
const require=createRequire(import.meta.url);const Sqlite=require("better-sqlite3");const sqlite=new Sqlite(path.join(scratch,"fixture.db"));sqlite.exec("CREATE TABLE fixture(id INTEGER PRIMARY KEY)");sqlite.close();
const {slideHtml,sanitizeSlideSpec}=await import("../src/lib/ibismuh/slides");
const {kineticClipHash,guidedFlowGeometryExpression}=await import("../src/lib/ibismuh/slides-kinetic");
const {renderAuthoredSlides}=await import("../src/lib/ibismuh/authored-slide-renderer");
const {runProcess}=await import("../src/lib/ibismuh/proc");
const {chromium}=await import("playwright");
const labels=["Chip gets hot","Metal plate carries heat","Cooling system releases heat"];
const sentences=["The chip gets hot.","A metal plate carries heat.","The cooling system releases heat."];
const spans=[{startMs:0,endMs:2000},{startMs:2000,endMs:4200},{startMs:4200,endMs:6500}];
const plan=planGuidedFlow({labels,sentences,spans,narration:sentences.join(" "),durationMs:8000});assert.ok(plan.ok);
const spec=sanitizeSlideSpec({layout:"steps",headline:"Heat travels through the laptop",steps:labels.map((label,i)=>({label,n:String(i+1)}))});
const item={scene:{index:1},spec,durationMs:8000};
const opts={outDir:scratch,motion:null,fps:30,strictAuthored:true,aspect:"16:9" as const,authoredCaptions:true,force:true};
const html=slideHtml(spec,null,null,true,"16:9",undefined,true,undefined,undefined,true);
assert.match(html,/data-guided-flow="guided-flow-v1"/);assert.equal((html.match(/data-flow-node data-state/g)||[]).length,3);
assert.notEqual(kineticClipHash(item,opts),kineticClipHash({...item,guidedFlow:plan.plan},opts));
assert.throws(()=>kineticClipHash({...item,guidedFlow:plan.plan},{...opts,authoredCaptions:false}));
assert.throws(()=>kineticClipHash({...item,guidedFlow:{...plan.plan,beats:[...plan.plan.beats].reverse()}},opts));
const hash=(s:string)=>crypto.createHash("sha256").update(s).digest("hex");
const bars=sanitizeSlideSpec({layout:"bars",headline:"Compare support structures",number:"6",bars:[{label:"Supports",valueText:"3",weight:.5},{label:"Members",valueText:"6",weight:1}],source:"Illustrative example"});
assert.equal(hash(slideHtml(bars,null,null,true,"16:9")),"09495230b24dc9c9ae0d98ce5148a81733fa0dd9b912a13c20eedfa225cee1f3");
// The browser expression must be self-contained; tsx's keepNames helper is
// intentionally absent in this sandbox, just as it is in Chromium.
const rect=(left:number,top:number,width:number,height:number)=>({left,top,width,height,right:left+width,bottom:top+height});
const el=(r:ReturnType<typeof rect>)=>({getBoundingClientRect:()=>r,clientWidth:r.width,scrollWidth:r.width,clientHeight:r.height,scrollHeight:r.height});
const title=el(rect(100,60,1720,90));
const states=["active","upcoming","upcoming"] as const;
const nodes=states.map((state,i)=>{
 const left=100+i*590;
 const label=el(rect(left+20,350,430,70)),number=el(rect(left+20,250,120,60)),status={...el(rect(left+20,560,180,40)),textContent:state==="active"?"Now":"Next"};
 return {...el(rect(left,210,500,440)),dataset:{state},querySelector:(q:string)=>q===".guided-flow-label"?label:q===".guided-flow-number"?number:status};
});
const arrows=[el(rect(620,390,40,40)),el(rect(1210,390,40,40))];
const context={document:{querySelector:()=>title,querySelectorAll:(q:string)=>q==="[data-flow-node]"?nodes:arrows},getComputedStyle:()=>({fontSize:"48px"})};
const expression=guidedFlowGeometryExpression({bandTop:804,states:[...states]});
assert.equal(vm.runInNewContext(expression,context),true);
assert.equal(vm.runInNewContext(guidedFlowGeometryExpression({bandTop:640,states:[...states]}),context),false);
assert.equal(vm.runInNewContext(guidedFlowGeometryExpression({bandTop:804,states:["complete","active","upcoming"]}),context),false);
console.log("Legacy HTML hash, explicit recipe, browser-realm serialization and refusal checks passed.");
if(!fs.existsSync(chromium.executablePath()))throw Error("Exact locked Chromium missing; native proof not executed.");
try{
 const rows=Array.from({length:8},(_,i)=>({sceneRef:`s${i+1}`,spec:i===1?spec:sanitizeSlideSpec({layout:"statement",headline:"A fictional source"}),frames:240}));
 const contract="authored-slide-captions-v5" as const,timingSource="sentence-timestamps/proportional-words" as const;
 const captions=rows.flatMap((r,i)=>i===1?sentences.map((text,j)=>({sceneRef:r.sceneRef,text,startMs:i*8000+spans[j].startMs,endMs:i*8000+spans[j].endMs,contract,timingSource})):[{sceneRef:r.sceneRef,text:"A fictional source.",startMs:i*8000,endMs:i*8000+4000,contract,timingSource}]);
 const result=await renderAuthoredSlides({videoId:"fictional-guided-flow",slides:rows,brand:null,outputDir:scratch,aspect:"16:9",narrationContract:"authored-slide-narration-v4",captionContract:contract,captions,selectedSceneRef:"s2",guidedFlowProof:{sceneRef:"s2",plan:plan.plan}});
 assert.ok(result.captionQc);assert.equal(result.frames,240);assert.equal(result.audioStreams,0);
 const probe=await runProcess("ffprobe",["-v","error","-count_frames","-select_streams","v:0","-show_entries","stream=width,height,nb_read_frames","-of","json",result.outputPath],{timeoutMs:30_000,label:"guided flow frame count"});assert.equal(probe.code,0);
 const stream=JSON.parse(probe.stdout).streams[0];assert.equal(stream.width,1920);assert.equal(stream.height,1080);assert.equal(Number(stream.nb_read_frames),240);
 const receipt={nativeProof:true,syntheticClock:true,frames:240,geometryCheckedEveryFrame:true,captionQc:result.captionQc,sha256:crypto.createHash("sha256").update(fs.readFileSync(result.outputPath)).digest("hex")};
 console.log(JSON.stringify(receipt));
 const out=process.env.STUDIO_GUIDED_FLOW_PROOF_DIR;
 if(out){
   assert.ok(path.isAbsolute(out));fs.mkdirSync(out,{recursive:true});
   fs.copyFileSync(result.outputPath,path.join(out,"guided-flow-preview.mp4"));
   const decodedHashes:string[]=[];
   for(const [i,t] of [0.5,2.5,4.5,7].entries()){
     const png=path.join(out,`frame-${i+1}.png`);
     await runProcess("ffmpeg",["-v","error","-ss",String(t),"-i",result.outputPath,"-frames:v","1","-y",png],{timeoutMs:30_000,label:"guided flow frame extraction"});
     decodedHashes.push(crypto.createHash("sha256").update(fs.readFileSync(png)).digest("hex"));
   }
   assert.equal(new Set(decodedHashes).size,4);
   fs.writeFileSync(path.join(out,"receipt.json"),JSON.stringify({...receipt,decodedHashes,sampleTimesSeconds:[0.5,2.5,4.5,7]},null,2));
 }
}finally{fs.rmSync(scratch,{recursive:true,force:true});}
