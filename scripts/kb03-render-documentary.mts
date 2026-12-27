// KB-03 offline production proof. It uses the Studio Story compositor, local
// repo-owned stills and ffmpeg/libflite only; no paid provider is contacted.
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { purposefulCameraPose, readableCaption } from "../src/lib/ibismuh/kenburns-quality";
import { finalizeStudioArtifact, mixStudioAudio, prepareCompose, renderStudioScenes, type ComposeSceneInput } from "../src/lib/ibismuh/studio-compositor";

const exec = promisify(execFile);
const outDir = path.resolve("docs/quality/kb03");
const fixtureDir = path.resolve("scripts/golden/story/thumbs");
const scenes = [
  ["A visual story begins with a clear subject and a reason to look.", "opening wide reveal"],
  ["The first frame establishes the setting before the detail arrives.", "setting and reveal"],
  ["A deliberate push brings the viewer closer to the evidence.", "detail push-in"],
  ["A measured pan follows the action instead of circling the same object.", "action pan"],
  ["The focal subject stays inside the safe crop, even at the edge of the frame.", "edge subject"],
  ["A quieter hold gives the narration room to land.", "quiet hold"],
  ["The next composition changes angle while preserving continuity and palette.", "continuity transition"],
  ["The final image resolves the idea and leaves the viewer with a clean close.", "closing hold"],
] as const;
const files = ["story-01.png", "story-02.png", "story-03.png", "story-04.png", "story-05.png", "story-06.png", "story-03.png", "story-06.png"];
const durationMs = 8_000;

function srtTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1_000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms % 1_000).padStart(3, "0")}`;
}

await mkdir(outDir, { recursive: true });
const narration = scenes.map(([text]) => text).join(" ");
const narrationText = path.join(outDir, "kb03-documentary-narration.txt");
const narrationWorkDir = path.join("/tmp", `ibismuh-kb03-narration-${Date.now()}`);
const narrationWav = path.join(narrationWorkDir, "narration.wav");
await mkdir(narrationWorkDir, { recursive: true });
await writeFile(narrationText, narration, "utf8");
const narrationParts: string[] = [];
for (const [index, [text]] of scenes.entries()) {
  const partText = path.join(narrationWorkDir, `part-${index + 1}.txt`);
  const partWav = path.join(narrationWorkDir, `part-${index + 1}.wav`);
  await writeFile(partText, text, "utf8");
  await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `flite=textfile=${partText}`, "-af", "apad", "-t", "8", "-ar", "48000", "-ac", "1", partWav]);
  narrationParts.push(partWav);
}
const narrationList = path.join(narrationWorkDir, "concat.txt");
await writeFile(narrationList, narrationParts.map((file) => `file '${file.replaceAll("'", "'\\''")}'`).join("\n") + "\n", "utf8");
await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", narrationList, "-c", "copy", narrationWav]);

const composeScenes: ComposeSceneInput[] = scenes.map(([text], index) => {
  const pose = purposefulCameraPose({ shotBrief: text, index, sourceWidth: 1920, sourceHeight: 1080, outputAspect: 16 / 9 });
  return { sceneRef: `s${index + 1}`, durationMs, imagePath: path.join(fixtureDir, files[index]), camera: { start: pose.start, end: pose.end, easing: pose.easing } };
});
const ctx = { jobId: `kb03-${Date.now()}`, width: 1920, height: 1080, fps: 24, scenes: composeScenes, narrationPath: narrationWav, checkCancelled: async () => undefined, onSceneDone: async () => undefined };
const prepared = prepareCompose(ctx);
await renderStudioScenes(ctx, prepared.scratch, prepared.dims, prepared.fps);
const audioPath = await mixStudioAudio(ctx, prepared.scratch, prepared.totalMs);
const result = await finalizeStudioArtifact(ctx, prepared.scratch, prepared.dims, prepared.fps, prepared.totalMs, audioPath);
const cleanMp4 = path.join(outDir, "kb03-documentary-production.mp4");
await exec("cp", [result.finalPath, cleanMp4]);

const srt = scenes.map(([text], i) => `${i + 1}\n${srtTime(i * 8)} --> ${srtTime((i + 1) * 8 - 0.12)}\n${readableCaption(text).text.replaceAll("\\N", "\n")}\n`).join("\n");
const srtPath = path.join(outDir, "kb03-documentary-production.srt");
await writeFile(srtPath, srt, "utf8");
const burned = path.join(outDir, "kb03-documentary-production-burned.mp4");
await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", cleanMp4, "-vf", `subtitles=${srtPath}:force_style='FontName=DejaVu Sans,FontSize=24,Outline=2,Shadow=1,MarginV=48,Alignment=2'`, "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-c:a", "copy", burned]);
const contact = path.join(outDir, "kb03-documentary-contact-sheet.jpg");
await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", burned, "-vf", "fps=1/8,scale=480:-1,tile=4x2:padding=8:margin=8", "-frames:v", "1", contact]);
const manifest = { workflow: "Studio Story compositor (offline/local proof)", providerCalls: 0, narration: "local libflite", sourceLicense: "repository-owned golden Story fixtures", durationMs: prepared.totalMs, scenes: composeScenes.map((s, i) => ({ sceneId: s.sceneRef, image: files[i], narration: scenes[i][0], camera: s.camera })), outputs: { mp4: path.basename(cleanMp4), burnedCaptions: path.basename(burned), srt: path.basename(srtPath), contactSheet: path.basename(contact) } };
await writeFile(path.join(outDir, "kb03-documentary-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
await writeFile(path.join(outDir, "kb03-documentary-receipt.json"), JSON.stringify({ ...result, output: cleanMp4, burnedOutput: burned, generatedAt: new Date().toISOString(), baseline: "docs/quality/kb02/tea-story-production.mp4" }, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ output: cleanMp4, burned, durationMs: prepared.totalMs, sha256: result.sha256, contact }, null, 2));
