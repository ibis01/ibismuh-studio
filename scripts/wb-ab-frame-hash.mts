#!/usr/bin/env node
// The frame-level A/B probe: render the frozen P2-0 16:9 definition and
// print the per-frame sha256 of representative JPEG frames (before any
// ffmpeg pass). Two runs on the SAME machine + browser build isolate a
// frame-plan change from an encoder-version difference.
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildP2BenchmarkProject } from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";

const OUT_DIR = join(process.cwd(), "validation", "wb-ab-frames");
if (existsSync(OUT_DIR)) rmSync(OUT_DIR, { recursive: true });
const result = await renderWhiteboard(buildP2BenchmarkProject("16:9") as never, {
  outDir: OUT_DIR,
  onProgress: () => {},
});
for (const d of readdirSync(OUT_DIR).filter((x) => x.startsWith("scene-") && statSync(join(OUT_DIR, x)).isDirectory()).sort()) {
  const frames = readdirSync(join(OUT_DIR, d)).filter((f) => f.endsWith(".jpg")).sort();
  const picks = [frames[0], frames[Math.floor(frames.length / 2)], frames[frames.length - 1]];
  for (const f of picks) {
    if (f) console.log(`${d} ${f} ${createHash("sha256").update(readFileSync(join(OUT_DIR, d, f))).digest("hex")}`);
  }
}
console.log(`MP4 ${createHash("sha256").update(readFileSync(result.file)).digest("hex")}`);
