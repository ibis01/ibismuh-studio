// Post-export verification for the narrated whiteboard examples. No re-encoding.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { analyzeGrayFrames, runVisualGates } from "./test-whiteboard-visual-gates.mts";

const profile = process.argv[2];
const dir = process.argv[3];
const count = new Map([["solar",6],["water",4],["circuit",3],["branches",3],["wind",2]]).get(profile);
if (!dir || !count) throw new Error("Expected solar|water|circuit|branches|wind and its render output directory");
function probe(file: string) {
  return JSON.parse(execFileSync("ffprobe", ["-v","error","-show_streams","-of","json",file], { encoding: "utf8" })).streams;
}
const scenes = Array.from({length:count}, (_,i) => {
  const [v] = probe(join(dir, `scene-${i+1}.mp4`));
  return {sceneId:String(i+1),frames:Number(v.nb_frames),drawEventCount:1,placementCount:2};
});
const file = join(dir,"final.mp4");
const [v,a] = probe(file);
assert.equal(v.codec_name,"h264");
assert.equal(a.codec_name,"aac");
assert.equal(v.width,1920);
assert.equal(v.height,1080);
const fps = 24;
assert.equal(v.r_frame_rate,"24/1");
const frames = scenes.reduce((n,s)=>n+s.frames,0);
assert.equal(Number(v.nb_frames),frames);
for (const stream of [v,a]) {
  assert.ok(Math.abs(Number(stream.start_time)) < 1/fps);
  assert.ok(Math.abs(Number(stream.duration)-frames/fps) < 1/fps);
}
const gray = execFileSync("ffmpeg", ["-v","error","-i",file,"-vf","scale=320:180","-pix_fmt","gray","-fps_mode","passthrough","-f","rawvideo","-"],{maxBuffer:frames*320*180+1024});
const rows = analyzeGrayFrames(gray,320,180);
assert.equal(rows.length,frames);
const verdicts = runVisualGates({rows,scenes,inkFloor:0.01,revealShare:0.6});
const samples = execFileSync("ffmpeg", ["-v","error","-i",file,"-map","0:a","-ar","8000","-ac","1","-f","s16le","-"], {maxBuffer:Math.ceil(frames/fps+1)*16000});
let cursor = 0;
for (const scene of scenes) {
  let active = 0;
  const end = Math.floor((cursor+scene.frames)*8000/fps);
  for (let i=Math.floor(cursor*8000/fps); i<end && i*2+1<samples.length; i++) {
    if (Math.abs(samples.readInt16LE(i*2)) > 500) active++;
  }
  assert.ok(active > 800, `missing narration in ${scene.sceneId}`);
  cursor += scene.frames;
}
console.log(JSON.stringify({profile,frames,video:v.duration,audio:a.duration,verdicts},null,2));
assert.ok(verdicts.every(x=>x.pass), "failed visual checks");
