// Render an unvoiced opening followed by two independently voiced shots.
// Regression: AAC priming in the intermediates used to move the scene joins.
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { scaffoldWhiteboardProject } from "../src/lib/ibismuh/whiteboard/whiteboard-planner";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const outDir = mkdtempSync(join(tmpdir(), "wb-audio-"));
try {
  const input = scaffoldWhiteboardProject({
    topic: "Motion", width: 640, height: 360, fps: 24,
    scenes: ["Sun", "Water", "Cloud"].map((title,index) => ({index, title, narration: title})),
  });
  input.hand.style = "none";
  const {project, errors} = validateWhiteboardProject(input, loadLibrary().libraryIndex);
  assert.ok(project, errors.join("; "));
  const wav = join(outDir, "tone.wav");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=22050:duration=1", wav]);
  const voFiles = new Map(project.scenes.slice(1).map(scene => [scene.id, wav]));
  const result = await renderWhiteboard(project, {outDir, voFiles});
  const {streams} = JSON.parse(execFileSync("ffprobe", ["-v","error","-show_streams","-of","json",result.file], {encoding:"utf8"}));
  const [video, audio] = streams;
  assert.equal(video.codec_type, "video");
  assert.equal(audio.codec_name, "aac");
  assert.equal(Number(video.nb_frames), result.scenes.reduce((sum,s) => sum+s.frames,0));
  assert.ok(Math.abs(Number(video.start_time) - Number(audio.start_time)) < 1/project.fps);
  assert.ok(Math.abs(Number(video.duration) - Number(audio.duration)) < 1/project.fps);
  const samples = execFileSync("ffmpeg", ["-v","error","-i",result.file,"-map","0:a","-ar","8000","-ac","1","-f","s16le","-"]);
  let cursor = 0;
  for (const [index, scene] of result.scenes.entries()) {
    const start = Math.round(8000*cursor/project.fps);
    let peak = 0;
    for (let i=start+800; i<start+6400; i++) peak = Math.max(peak, Math.abs(samples.readInt16LE(i*2)));
    assert.ok(index === 0 ? peak < 100 : peak > 500, `audio in scene ${index}: peak ${peak}`);
    cursor += scene.frames;
  }
  console.log("WB-R7 passed: silent opener, voiced scenes, frame count, audio and video clock");
} finally {
  rmSync(outDir, {recursive:true, force:true});
}
