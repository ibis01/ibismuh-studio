// Local receipt-producing preparation for an independently licensed stock clip.
// No network/provider calls, no DB mutation, no audio output. The caller verifies
// the creator/source/license and only then registers this derivative in MediaAsset.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { runProcess } from "../src/lib/ibismuh/proc";
import { STORY_VIDEO_MAX_BYTES, STORY_VIDEO_MAX_DURATION_MS } from "../src/lib/ibismuh/story-asset-catalog";
const [source, destination, startArg = "0", secondsArg = "30"] = process.argv.slice(2);
assert.ok(source && destination && /\.mp4$/i.test(destination) && path.resolve(source) !== path.resolve(destination), "usage: tsx scripts/kb04-prepare-stock-video.mts INPUT OUTPUT.mp4 [startSec] [durationSec]");
const start = Number(startArg), seconds = Number(secondsArg);
assert.ok(Number.isFinite(start) && start >= 0 && Number.isFinite(seconds) && seconds >= 1 && seconds <= STORY_VIDEO_MAX_DURATION_MS / 1000, "invalid trim interval");
const localSource = path.resolve(source), output = path.resolve(destination);
const srcStat = await fs.stat(localSource); assert.ok(srcStat.isFile() && srcStat.size > 0 && srcStat.size <= 512 * 1024 * 1024, "source must be a bounded local regular file");
const input = await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", localSource], { timeoutMs: 30_000 });
const info = JSON.parse(input.stdout); const video = info.streams?.find((stream: { codec_type?: string }) => stream.codec_type === "video");
const sourceSeconds = Number(video?.duration ?? info.format?.duration);
assert.ok(video && video.width && video.height && video.width <= 7680 && video.height <= 7680 && Number.isFinite(sourceSeconds) && sourceSeconds >= start + seconds, "source video must cover requested trim duration");
assert.ok(["1:1", "N/A", undefined].includes(video.sample_aspect_ratio), "prepare square-pixel source before importing");
await runProcess("ffmpeg", ["-y", "-ss", String(start), "-i", localSource, "-map", "0:v:0", "-vf", "scale=1920:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1,fps=30,format=yuv420p", "-frames:v", String(Math.floor(seconds * 30)), "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-an", "-sn", "-dn", "-movflags", "+faststart", output], { timeoutMs: 300_000, label: "stock clip rights-cleared silent derivative" });
const proof = await runProcess("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", output], { timeoutMs: 30_000 });
const decoded = JSON.parse(proof.stdout); const stream = decoded.streams?.[0]; const bytes = await fs.readFile(output);
const frames = Number(stream?.nb_frames);
assert.ok(decoded.streams?.length === 1 && stream.codec_type === "video" && stream.codec_name === "h264" && stream.r_frame_rate === "30/1" && frames === Math.floor(seconds * 30) && bytes.length <= STORY_VIDEO_MAX_BYTES, "derivative failed verified silent length/format/size contract");
console.log(JSON.stringify({ source: localSource, derivative: output, trimStartSec: start, sourceDurationSec: sourceSeconds, sourceSHA256: createHash("sha256").update(await fs.readFile(localSource)).digest("hex"), width: stream.width, height: stream.height, durationMs: Math.floor(frames * 1000 / 30), fps: 30, frames, bytes: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex"), verificationStatus: "pass", verificationJson: { audioStreams: 0, videoStreams: 1, codec: "h264", fps: 30, frames }, requestJson: { storyMutedVideo: true }, sourceRights: "Caller must supply independently verified source and license metadata; this receipt verifies media bytes only." }, null, 2));
