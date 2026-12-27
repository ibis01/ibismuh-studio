import assert from "node:assert/strict";
import { formatSrtCues } from "../src/lib/ibismuh/captions";
import { splitReadableCaptions } from "../src/lib/ibismuh/kenburns-quality";

const long = "Measured narration must preserve every word exactly once while captions remain readable and synchronized across adjacent scene windows.";
const chunks = splitReadableCaptions(long, 32);
assert.ok(chunks.length > 2);
assert.equal(chunks.map((c) => c.text.replace(/\n/g, " ")).join(" "), long);
for (const chunk of chunks) assert.ok(chunk.text.split("\n").length <= 2);

const longWord = "A supercalifragilisticexpialidocious word remains intact without truncation.";
const longWordSrt = formatSrtCues([{ start: 0, end: 4, text: longWord }]);
assert.ok(longWordSrt.includes("supercalifragilisticexpialidocious"));
assert.equal((longWordSrt.match(/supercalifragilisticexpialidocious/g) ?? []).length, 1);

const adjacent = formatSrtCues([
  { start: 0, end: 4, text: long },
  { start: 4, end: 7, text: "The next measured cue follows without overlap." },
]);
const windows = [...adjacent.matchAll(/\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}/g)].map((m) => m[0]);
assert.ok(windows.length > 2);
const ms = (value: string) => { const [h, m, s] = value.split(":"); const [sec, milli] = s.split(","); return ((Number(h) * 3600 + Number(m) * 60 + Number(sec)) * 1000) + Number(milli); };
for (let i = 0; i + 1 < windows.length; i++) {
  const [, end] = windows[i].split(/ --> /);
  const next = windows[i + 1].split(/ --> /)[0];
  assert.ok(ms(end) <= ms(next), `caption overlap at ${i}`);
}
console.log("KB-03 caption integrity: long cues, long words and adjacent windows passed");

// KB-04: actual Studio plan exported caption ops, not the unrelated classic
// renderer path. The first scene carries TWO measured sentence spans; no
// proportional count redistribution may move that visual cut or its words.
const { planStory } = await import("../src/lib/ibismuh/planners/story");
const { assembleLane } = await import("../src/lib/ibismuh/assemble");
const { buildAudioReceipt } = await import("../src/lib/ibismuh/audio-receipt");
const sceneA = "A river divides the two banks. The crossing joins them together without losing the words in either sentence.";
const sceneB = "Engineers inspect the bridge carefully and record deterioration to inform future decisions.";
const storyPlan = await planStory({ brief: { topic: "Bridges", scenes: [{ narration: sceneA, visualIntent: "river crossing" }, { narration: sceneB, visualIntent: "bridge inspection" }] }, aspect: "16:9", fps: 30, voice: "tongtong" });
const measured = buildAudioReceipt({sourceHash:"0".repeat(64),durationMs:17000,sampleRate:22050,channels:1,sentenceSpans:[{id:"sent-1",startMs:0,endMs:3000},{id:"sent-2",startMs:3000,endMs:11000},{id:"sent-3",startMs:11000,endMs:17000}]});
const assembled = assembleLane({lane:"story",plannerOutput:storyPlan,audioReceipt:measured,width:1920,height:1080,fps:30});
assert.deepEqual(assembled.beats.map((b)=>b.narrationWindow),[{startMs:0,endMs:11000},{startMs:11000,endMs:17000}]);
const storyCues = assembled.timeline.filter((o)=>o.op==="caption");
assert.equal(storyCues.map((o)=>String(o.params?.text ?? "").replace(/\n/g," ")).join(" "),`${sceneA} ${sceneB}`);
assert.ok(storyCues.every((o)=>String(o.params?.text ?? "").split("\n").length<=2));
for(let i=1;i<storyCues.length;i++)assert.equal(storyCues[i-1].endMs,storyCues[i].startMs);
assert.equal(storyCues.at(-1)?.endMs,17000);
console.log("KB-04 Story measured sentence windows and exact readable caption ops passed");

const {studioGeometryForLane,studioGeometrySupported}=await import("../src/lib/ibismuh/studio-catalogs");
assert.deepEqual(studioGeometryForLane("story","16:9"),{width:1920,height:1080});
assert.equal(studioGeometrySupported("story","16:9",1920,1080),true);
assert.equal(studioGeometrySupported("story","16:9",1280,720),true); // historical envelopes
assert.equal(studioGeometrySupported("story","16:9",1920,720),false);
assert.deepEqual(studioGeometryForLane("classic","16:9"),{width:1280,height:720});
assert.equal(studioGeometrySupported("whiteboard","16:9",1920,1080),false);
console.log("KB-04 shared Story geometry and legacy QC compatibility passed");

// KB-04 delivery option: actual decoded MP4 pixels differ only when the
// visible mode was requested; cue text is authoritative and never executable.
const { validatedStoryCaptionCues } = await import("../src/lib/ibismuh/story-caption-style");
const testCues = validatedStoryCaptionCues([
  { op: "caption", startMs:0,endMs:1000,params:{text:"A <literal> & brace {test}"} },
  { op: "caption", startMs:1000,endMs:2000,params:{text:"Visible captions continue."} },
],"A <literal> & brace {test} Visible captions continue.",2000);
assert.throws(()=>validatedStoryCaptionCues([{op:"caption",startMs:0,endMs:1000,params:{text:"Missing words"}}],"Missing words fail",1000),/coverage mismatch/);
assert.throws(()=>validatedStoryCaptionCues([{op:"caption",startMs:0,endMs:1000,params:{text:"One\nTwo\nThree"}}],"One Two Three",1000),/invalid/);
const { renderStoryCaptionPng } = await import("../src/lib/ibismuh/story-caption-overlay");
const overlay = await renderStoryCaptionPng(testCues[0].text,320,180);
const sharp = (await import("sharp")).default;
const overlayMeta = await sharp(overlay).metadata();assert.equal(overlayMeta.width,320);assert.equal(overlayMeta.height,180);assert.equal(overlayMeta.hasAlpha,true);
const { prepareCompose,renderStudioScenes,mixStudioAudio,finalizeStudioArtifact } = await import("../src/lib/ibismuh/studio-compositor");
const { runProcess } = await import("../src/lib/ibismuh/proc");
const fs = await import("node:fs/promises");
const os = await import("node:os");
const path = await import("node:path");
const tmp = await fs.mkdtemp(path.join(os.tmpdir(),"kb04-visible-captions-"));
const narrationPath = path.join(tmp,"tone.wav");
await runProcess("ffmpeg",["-y","-f","lavfi","-i","sine=frequency=440:duration=2","-c:a","pcm_s16le",narrationPath],{timeoutMs:30_000});
const ctx = {jobId:`kb04-caption-test-${Date.now()}`,width:320,height:180,fps:30,scenes:[{sceneRef:"s1",durationMs:2000,imagePath:null,camera:null}],narrationPath,checkCancelled:async()=>{},onSceneDone:async()=>{}};
const prep=prepareCompose(ctx);
try {
 await renderStudioScenes(ctx,prep.scratch,prep.dims,prep.fps);
 const audio=await mixStudioAudio(ctx,prep.scratch,prep.totalMs);
 const clean=await finalizeStudioArtifact(ctx,prep.scratch,prep.dims,prep.fps,prep.totalMs,audio);
 const cleanPath=path.join(tmp,"clean.mp4");await fs.copyFile(clean.finalPath,cleanPath);
 const burned=await finalizeStudioArtifact({...ctx,storyCaptions:testCues},prep.scratch,prep.dims,prep.fps,prep.totalMs,audio);
 assert.equal(burned.validation.passed,true); assert.notEqual(clean.sha256,burned.sha256);
 const frame=async(file:string,t:string)=>(await runProcess("ffmpeg",["-v","error","-ss",t,"-i",file,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-"],{timeoutMs:30_000})).stdoutBuf;
 const cleanFrame=await frame(cleanPath,"0.5"), first=await frame(burned.finalPath,"0.5"), second=await frame(burned.finalPath,"1.5");
 const brightness=(buf:Buffer,x0:number,y0:number,x1:number,y1:number)=>{let bright=0;for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const i=(y*320+x)*3;if(buf[i]>190&&buf[i+1]>190&&buf[i+2]>190)bright++;}return bright;};
 assert.equal(brightness(cleanFrame,30,130,290,170),0); assert.ok(brightness(first,30,130,290,170)>10,"visible text must be present in decoded first MP4 cue"); assert.ok(brightness(second,30,130,290,170)>10,"visible text must be present in decoded second MP4 cue");assert.notDeepEqual(first,second,"two different captions must switch at measured boundary");
 assert.equal(brightness(first,0,0,320,100),0,"caption card stays in the bottom safe area");
 console.log("KB-04 visible Story captions: clean export unchanged; decoded burned-in cue frames and safe-area validation passed");
} finally { await fs.rm(prep.scratch,{recursive:true,force:true});await fs.rm(tmp,{recursive:true,force:true}); }

// The long pilot exposed the memory cost of densifying a full-frame alpha
// stream. Secondary captions must remain small, sparse timestamped cards.
const sparseDir=await fs.mkdtemp(path.join(os.tmpdir(),"story-sparse-captions-"));
try {
 const {writeStoryCaptionTrack}=await import("../src/lib/ibismuh/story-caption-overlay");
 const longCues=Array.from({length:19},(_,i)=>({text:"Readable caption "+String(i+1),startMs:i*4400,endMs:(i+1)*4400}));
 const track=await writeStoryCaptionTrack(sparseDir,longCues,{width:1920,height:1080},30,83600);
 const meta=await sharp(path.join(sparseDir,"story-caption-0000.png")).metadata();
 assert.equal(meta.width,1460);assert.equal(meta.height,196);assert.equal(meta.hasAlpha,true);
 const packets=JSON.parse((await runProcess("ffprobe",["-v","error","-f","concat","-safe","0","-show_entries","packet=pts_time","-of","json",track],{timeoutMs:30000})).stdout).packets;
 assert.equal(packets.length,20,"19 sparse cue cards + final marker, not 2,508 dense frames");
 assert.equal(Number(packets[1].pts_time),4.4);assert.equal(Number(packets.at(-1).pts_time),83.6);
 console.log("KB-04 long caption track retains sparse small cards and the exact 83.6s clock");
} finally {await fs.rm(sparseDir,{recursive:true,force:true});}
