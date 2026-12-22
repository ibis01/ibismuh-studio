#!/usr/bin/env node
// WB-SPRINT-01B-R6 — the hand composite probe: renders ONE short scene with
// a given hand style (marker | photo | pen) drawing a simple stroke, then
// extracts representative frames as PNGs for visual inspection.
// Run: node --import tsx scripts/wb-r6-hand-probe.mts --style marker --out /tmp/handprobe
// (NOTE on a pre-patch tree: the "pen" style falls back to "marker" — the
// v2 pen hand ships with hand-engine.patch.)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { validateWhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import type { WhiteboardProject } from "../src/lib/ibismuh/whiteboard/storyboard";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const args = process.argv.slice(2);
const get = (k: string, d: string) => {
  const i = args.indexOf(k);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};
const style = get("--style", "marker") as "marker" | "photo" | "pen";
const scale = Number(get("--scale", "1.5"));
const outDir = get("--out", `/tmp/handprobe-${style}`);

const project = {
  width: 1920,
  height: 1080,
  fps: 24,
  hand: { style, scale, side: "right" as const },
  scenes: [
    {
      id: "probe",
      narration: "The hand probe draws one gentle stroke.",
      durationMs: 6000,
      background: "#ffffff" as const,
      placements: [
        { assetId: "open-book", placementId: "probe-book-p", placement: { x: 760, y: 380, scale: 2.4, rotateDeg: 0 }, order: 0 },
      ],
      animations: [],
      camera: [],
    },
  ],
};

const lib = await loadLibrary();
const validated = validateWhiteboardProject(project as unknown as WhiteboardProject, lib.libraryIndex);
if (!validated.project) {
  console.error("VALIDATION FAILED:", validated.errors);
  process.exit(1);
}

const result = await renderWhiteboard(validated.project, {
  outDir,
  deliveryProfile: "web-1080p",
});
console.log("render:", JSON.stringify({ mp4: result.file, frames: result.scenes?.length }));

// extract frames at 1s, 2.5s, 4.5s
fs.mkdirSync(outDir, { recursive: true });
for (const t of [1, 2.5, 4.5]) {
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", String(t), "-i", result.file, "-frames:v", "1", path.join(outDir, `frame-t${t}.png`)]);
}
console.log("frames extracted to", outDir);
