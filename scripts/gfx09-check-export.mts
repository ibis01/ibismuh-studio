import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";

const dir=resolve(process.argv[2] ?? "gfx07-film");
const file=resolve(dir,"final.mp4");
const film=JSON.parse(readFileSync(resolve(dir,"film.json"),"utf8"));
const {streams:[v,a]}=JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",file],{encoding:"utf8"}));
assert.equal(v.codec_name,"h264");
assert.equal(a.codec_name,"aac");
assert.deepEqual([v.width,v.height,v.r_frame_rate],[film.width,film.height,film.fps+"/1"]);
const count=film.scenes.reduce((n:number,s:{durationMs:number})=>n+Math.round(s.durationMs*film.fps/1000),0);
assert.equal(Number(v.nb_frames),count);
assert.ok(Math.abs(Number(v.start_time)-Number(a.start_time))<1/film.fps);
assert.ok(Math.abs(Number(v.duration)-Number(a.duration))<1/film.fps);
execFileSync("ffmpeg",["-v","error","-xerror","-i",file,"-f","null","-"]);
console.log(count,"frames, video",v.duration,"audio",a.duration);
