#!/usr/bin/env node
// WB-SPRINT-01B-R6 — the evidence assembler: before/after contact sheets
// (R5 vs R6 solar), hand close-up comparison frames, full-resolution
// representative frames, and mobile-preview frames.
// Run: node --import tsx scripts/wb-r6-assemble-evidence.mts
// (requires the four rendered productions under docs/demos/wb-r6/ + the
// R5 solar benchmark render under docs/demos/wbsprint01b-solar-benchmark/)

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const R6 = "docs/demos/wb-r6";
const R5 = "docs/demos/wbsprint01b-solar-benchmark";
const EV = path.join(R6, "evidence");
fs.mkdirSync(EV, { recursive: true });

const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: "pipe" });

/** A 2×3 grid contact sheet from a video at the given timestamps. */
function contactSheet(mp4: string, stamps: number[], out: string, label: string): void {
  const frames = stamps.map((t, i) => {
    const p = path.join(EV, `_sheet_${i}.png`);
    run("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(t), "-i", mp4, "-frames:v", "1", p]);
    return p;
  });
  // 2 cols × 3 rows of 640×360 tiles composed with xstack.
  const filter = frames
    .map((_, i) => `[${i}:v]scale=640:360[v${i}]`)
    .join(";") +
    ";" +
    `[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|640_0|0_360|640_360|0_720|640_720[out]`;
  const args: string[] = ["-y", "-loglevel", "error"];
  for (const f of frames) args.push("-i", f);
  args.push("-filter_complex", filter, "-map", "[out]", out);
  run("ffmpeg", args);
  for (const f of frames) fs.rmSync(f, { force: true });
  console.log("sheet:", out, `(${label})`);
}

// 1 · BEFORE (R5) and AFTER (R6) contact sheets — matched beats.
contactSheet(
  path.join(R5, "final.mp4"),
  [4, 14, 26, 38, 50, 62],
  path.join(EV, "contact-sheet-before-r5.png"),
  "the delivered R5 solar output"
);
contactSheet(
  path.join(R6, "solar", "final.mp4"),
  [4, 14, 26, 38, 50, 62],
  path.join(EV, "contact-sheet-after-r6.png"),
  "the delivered R6 solar output"
);

// 2 · Hand close-up comparison: the same crop region (right half, the hand
// zone) at matched draw moments — the R5 ribbon vs the R6 sleeve.
function handCrop(mp4: string, t: string, out: string): void {
  run("ffmpeg", ["-y", "-loglevel", "error", "-ss", t, "-i", mp4, "-frames:v", "1", "-vf", "crop=960:540:960:540,scale=720:405", out]);
}
handCrop(path.join(R5, "final.mp4"), "8", path.join(EV, "hand-closeup-before-r5.png"));
handCrop(path.join(R6, "solar", "final.mp4"), "8", path.join(EV, "hand-closeup-after-r6.png"));
handCrop(path.join(R6, "solar", "final.mp4"), "30", path.join(EV, "hand-closeup-r6-panel.png"));
handCrop(path.join(R6, "handwriting", "final.mp4"), "40", path.join(EV, "hand-closeup-r6-pen-hand.png"));

// 3 · Full-resolution representative frames (the delivery resolution).
const fullRes: Array<[string, string, string]> = [
  [path.join(R6, "solar", "final.mp4"), "8", "frame-solar-s1.png"],
  [path.join(R6, "solar", "final.mp4"), "30", "frame-solar-s2.png"],
  [path.join(R6, "solar", "final.mp4"), "55", "frame-solar-s4-math-x.png"],
  [path.join(R6, "solar", "final.mp4"), "74", "frame-solar-s6-loop.png"],
  [path.join(R6, "handwriting", "final.mp4"), "40", "frame-handwriting-alphabet.png"],
  [path.join(R6, "handwriting", "final.mp4"), "105", "frame-handwriting-math.png"],
  [path.join(R6, "water-cycle", "final.mp4"), "14", "frame-water-cloud.png"],
  [path.join(R6, "circuit", "final.mp4"), "12", "frame-circuit.png"],
];
for (const [mp4, t, name] of fullRes) {
  run("ffmpeg", ["-y", "-loglevel", "error", "-ss", t, "-i", mp4, "-frames:v", "1", path.join(EV, name)]);
}
console.log("full-res frames:", fullRes.length);

// 4 · Mobile preview frames: a 540×304 re-frame of the solar hero beat
// (the mobile readability lane) plus the 720p re-encode.
run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "8", "-i", path.join(R6, "solar", "final.mp4"), "-frames:v", "1", "-vf", "scale=540:304", path.join(EV, "frame-mobile-540.png")]);
run("ffmpeg", ["-y", "-loglevel", "error", "-ss", "30", "-i", path.join(R6, "solar", "final.mp4"), "-frames:v", "1", "-vf", "scale=540:304", path.join(EV, "frame-mobile-540-s2.png")]);
run("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(R6, "solar", "final.mp4"), "-vf", "scale=1280:720", "-c:v", "libx264", "-preset", "medium", "-crf", "26", "-an", path.join(R6, "solar", "final-720p.mp4")]);
console.log("mobile frames + 720p re-encode done");

// 5 · The audio/AV measurement of the delivered solar MP4 (the R5 receipt's
// own loudness law, re-measured on R6).
function measureAudio(mp4: string): { lufs: number; duration: number; avDelta: number } {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", mp4, "-af", "loudnorm=print_format=json", "-f", "null", "-"], { encoding: "utf8" });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const m = /"input_i"\s*:\s*"([-.\d]+)"/.exec(out);
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,duration", "-of", "json", mp4], { encoding: "utf8" }));
  const total = Number(probe.format.duration);
  const a = (probe.streams as Array<{ codec_type: string; duration?: string }>).find((s) => s.codec_type === "audio");
  return {
    lufs: m ? Math.round(Number(m[1]) * 10) / 10 : 0,
    duration: Math.round(total * 1000) / 1000,
    avDelta: a?.duration ? Math.round((total - Number(a.duration)) * 1000) / 1000 : 0,
  };
}
const audio = measureAudio(path.join(R6, "solar", "final.mp4"));
fs.writeFileSync(path.join(EV, "audio-measurement.json"), JSON.stringify({ ...audio, note: "loudnorm input_i on the delivered MP4; the A/V delta is the container-vs-audio duration difference" }, null, 2));
console.log("audio:", JSON.stringify(audio));
