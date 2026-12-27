// KB-03 factual production proof: reuse the existing KB-02 rights-cleared
// Wikimedia catalog entries, validate current metadata, then render locally
// through the Studio compositor. No provider or paid generation is used.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { cameraForResolvedStoryAsset, splitReadableCaptions } from "../src/lib/ibismuh/kenburns-quality";
import { finalizeStudioArtifact, mixStudioAudio, prepareCompose, renderStudioScenes, type ComposeSceneInput } from "../src/lib/ibismuh/studio-compositor";

const exec = promisify(execFile);
const outDir = path.resolve("docs/quality/kb03");
const workDir = path.join("/tmp", `ibismuh-kb03-wikimedia-${Date.now()}`);
await mkdir(outDir, { recursive: true });
await mkdir(workDir, { recursive: true });

const rows = [
  { file: "Tea01.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Tea01.jpg", attribution: "Wikimedia Commons uploader", subject: "tea leaves and cup", action: "opening detail", focalRegion: "center", narration: "Tea begins with leaves chosen for aroma, color, and the character they will bring to the cup." },
  { file: "Tea pot in northern Nigeria.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Tea_pot_in_northern_Nigeria.jpg", attribution: "Wikimedia Commons uploader", subject: "tea pot", action: "pouring", focalRegion: "center", narration: "A pot holds the first stage of the process: hot water draws flavor from the leaves and carries it forward." },
  { file: "Tea juice.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Tea_juice.jpg", attribution: "Wikimedia Commons uploader", subject: "tea drink", action: "pouring", focalRegion: "right", narration: "As the liquid pours, color becomes visible evidence that the infusion is changing." },
  { file: "Tea made in cold water and hot water.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Tea_made_in_cold_water_and_hot_water.jpg", attribution: "Mvolz", subject: "tea and water", action: "brewing comparison", focalRegion: "center", narration: "Temperature matters: hot water extracts the drink faster, while cooler water changes the pace of brewing." },
  { file: "Turkish tea -WA0001.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Turkish_tea_-WA0001.jpg", attribution: "Wikimedia Commons uploader", subject: "tea glass", action: "serving", focalRegion: "center", narration: "The finished tea is served in a glass, where clarity, warmth, and proportion become part of the experience." },
  { file: "Herbal tea for relaxation.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Herbal_tea_for_relaxation.jpg", attribution: "Wikimedia Commons uploader", subject: "herbal tea", action: "resting", focalRegion: "center", narration: "Herbal infusions add another tradition, using leaves and flowers for a slower, quieter ritual." },
  { file: "Herbal Tea 01.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:Herbal_Tea_01.jpg", attribution: "Wikimedia Commons uploader", subject: "herbal tea glass", action: "brewing", focalRegion: "right", narration: "The same basic method remains: water, plant material, time, and attention produce a drink with a distinct identity." },
  { file: "A cup of warm tea.jpg", sourcePage: "https://commons.wikimedia.org/wiki/File:A_cup_of_warm_tea.jpg", attribution: "Wikimedia Commons uploader", subject: "warm tea cup", action: "sharing", focalRegion: "center", narration: "In the end, tea is more than a recipe: it is a small act of preparation, welcome, and sharing." },
] as const;

async function getCommons(file: string) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query"); url.searchParams.set("format", "json"); url.searchParams.set("prop", "imageinfo"); url.searchParams.set("iiprop", "url|size|mime|extmetadata"); url.searchParams.set("titles", `File:${file}`); url.searchParams.set("origin", "*");
  const response = await fetch(url, { headers: { "User-Agent": "IbismuhStudio-KB03/1.0" }, signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`${file}: metadata ${response.status}`);
  const json = await response.json() as { query?: { pages?: Record<string, { imageinfo?: Array<{ width?: number; height?: number; url?: string; extmetadata?: Record<string, { value?: string }> }> }> } };
  const info = Object.values(json.query?.pages ?? {})[0]?.imageinfo?.[0];
  const license = (info?.extmetadata?.LicenseShortName?.value ?? "").toLowerCase();
  const creator = (info?.extmetadata?.Artist?.value ?? info?.extmetadata?.Credit?.value ?? "").trim();
  if (!info?.url || !info.width || !info.height || !creator || !(license.includes("cc0") || license.includes("public domain") || license.includes("pdm"))) throw new Error(`${file}: current rights metadata is not admissible`);
  return { width: info.width, height: info.height, creator, license, source: info.extmetadata?.Source?.value ?? info.url };
}

const validated = [] as Array<typeof rows[number] & { localPath: string; width: number; height: number; checksum: string; creator: string; license: string; currentSource: string }>;
for (const row of rows) {
  console.log(`validating ${row.file}`);
  const current = await getCommons(row.file);
  const response = await fetch(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(row.file)}?width=1600`, { headers: { "User-Agent": "IbismuhStudio-KB03/1.0" }, signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${row.file}: image download ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const meta = await sharp(bytes, { failOn: "error" }).metadata();
  if (!meta.width || !meta.height) throw new Error(`${row.file}: image dimensions missing`);
  const localPath = path.join(workDir, `${validated.length + 1}.jpg`);
  await writeFile(localPath, bytes);
  validated.push({ ...row, localPath, width: meta.width, height: meta.height, checksum: createHash("sha256").update(bytes).digest("hex"), creator: current.creator, license: current.license, currentSource: current.source });
}

const durationMs = 8_000;
const narrationText = path.join(outDir, "kb03-factual-tea-narration.txt");
await writeFile(narrationText, validated.map((row) => row.narration).join(" "), "utf8");
const parts: string[] = [];
for (const [index, row] of validated.entries()) {
  const text = path.join(workDir, `${index + 1}.txt`); const wav = path.join(workDir, `${index + 1}.wav`);
  await writeFile(text, row.narration, "utf8");
  await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", `flite=textfile=${text}`, "-af", "apad", "-t", "8", "-ar", "48000", "-ac", "1", wav]);
  parts.push(wav);
}
const concat = path.join(workDir, "concat.txt");
await writeFile(concat, parts.map((file) => `file '${file}'`).join("\n") + "\n", "utf8");
const narrationWav = path.join(workDir, "narration.wav");
await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", concat, "-c", "copy", narrationWav]);

const composeScenes: ComposeSceneInput[] = validated.map((row, index) => {
  const camera = cameraForResolvedStoryAsset({ existingCamera: { start: { x: 0, y: 0, w: 1, h: 1 }, end: { x: 0, y: 0, w: 1, h: 1 }, easing: "smooth" }, sceneIndex: index, shotBrief: `${row.subject} ${row.action} ${row.narration}`, focalRegion: row.focalRegion, sourceWidth: row.width, sourceHeight: row.height, outputAspect: 16 / 9 });
  return { sceneRef: `s${index + 1}`, durationMs, imagePath: row.localPath, camera };
});
const ctx = { jobId: `kb03-factual-${Date.now()}`, width: 1920, height: 1080, fps: 24, scenes: composeScenes, narrationPath: narrationWav, checkCancelled: async () => undefined, onSceneDone: async () => undefined };
const prepared = prepareCompose(ctx); await renderStudioScenes(ctx, prepared.scratch, prepared.dims, prepared.fps); const audioPath = await mixStudioAudio(ctx, prepared.scratch, prepared.totalMs); const result = await finalizeStudioArtifact(ctx, prepared.scratch, prepared.dims, prepared.fps, prepared.totalMs, audioPath);
const clean = path.join(outDir, "kb03-factual-tea-documentary.mp4"); await exec("cp", [result.finalPath, clean]);
let cueNumber = 0;
const srt = validated.map((row, index) => {
  const chunks = splitReadableCaptions(row.narration);
  const words = row.narration.trim().split(/\s+/).length;
  let offset = 0;
  return chunks.map((chunk) => {
    const count = chunk.text.replace(/\n/g, " ").split(/\s+/).filter(Boolean).length;
    const start = index * 8 + (offset / words) * 8;
    const end = index * 8 + ((offset + count) / words) * 8;
    offset += count; cueNumber += 1;
    const time = (seconds: number) => { const totalMs = Math.max(0, Math.round(seconds * 1000)); const minutes = Math.floor(totalMs / 60_000); const whole = Math.floor((totalMs % 60_000) / 1000); const ms = totalMs % 1000; return `00:${String(minutes).padStart(2, "0")}:${String(whole).padStart(2, "0")},${String(ms).padStart(3, "0")}`; };
    return `${cueNumber}\n${time(start)} --> ${time(Math.min(index * 8 + 7.95, end))}\n${chunk.text}\n`;
  }).join("\n");
}).join("\n");
const srtPath = path.join(outDir, "kb03-factual-tea-documentary.srt"); await writeFile(srtPath, srt, "utf8");
const burned = path.join(outDir, "kb03-factual-tea-documentary-burned.mp4"); await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", clean, "-vf", `subtitles=${srtPath}:force_style='FontName=DejaVu Sans,FontSize=24,Outline=2,Shadow=1,MarginV=48,Alignment=2'`, "-c:v", "libx264", "-crf", "20", "-preset", "medium", "-c:a", "copy", burned]);
const contact = path.join(outDir, "kb03-factual-tea-contact-sheet.jpg"); await exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", burned, "-vf", "fps=1/8,scale=480:-1,tile=4x2:padding=8:margin=8", "-frames:v", "1", contact]);
const manifest = { workflow: "existing KB-02 catalog entries → Studio compositor", providerCalls: 0, source: "Wikimedia Commons current metadata and verified bytes", durationMs: prepared.totalMs, assets: validated.map((row) => ({ file: row.file, sourcePage: row.sourcePage, creator: row.creator, license: row.license, currentSource: row.currentSource, checksum: row.checksum, width: row.width, height: row.height, focalRegion: row.focalRegion })), scenes: validated.map((row, index) => ({ sceneId: `s${index + 1}`, asset: row.file, narration: row.narration, camera: composeScenes[index].camera })), outputs: { mp4: path.basename(clean), burnedCaptions: path.basename(burned), srt: path.basename(srtPath), contactSheet: path.basename(contact) } };
await writeFile(path.join(outDir, "kb03-factual-tea-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8"); await writeFile(path.join(outDir, "kb03-factual-tea-receipt.json"), JSON.stringify({ ...result, output: clean, burnedOutput: burned, contactSheet: contact, manifest: "kb03-factual-tea-manifest.json" }, null, 2) + "\n", "utf8");
console.log(JSON.stringify({ output: clean, burned, contact, durationMs: prepared.totalMs, sha256: result.sha256 }, null, 2));
