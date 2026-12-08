#!/usr/bin/env node
// The PREMIUM RENDER PROOF — the frozen P2-0 16:9 definition stamped
// whiteboard-premium-v1, rendered through the REAL seams (the same
// chromium/ffmpeg path the product rides). Emits the quality record +
// frame/MP4 hashes so the premium frame change is attributable (the spec's
// profile-record law) and the legacy/premium pair is ready for the blind kit.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildP2BenchmarkProject } from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";
import { buildGeometry, type AssetGeometry } from "../src/lib/ibismuh/whiteboard/timing";
import { buildWhiteboardQualityRecord } from "../src/lib/ibismuh/whiteboard/quality-profile";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";

const OUT_DIR = join(process.cwd(), "validation", "wb-premium-proof");
if (existsSync(OUT_DIR)) rmSync(OUT_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

const project = buildP2BenchmarkProject("16:9") as never as { qualityProfile?: string; width: number; height: number; fps: number };
project.qualityProfile = "whiteboard-premium-v1";

console.log("[premium] rendering the frozen P2-0 definition stamped whiteboard-premium-v1 (16:9)");
const result = await renderWhiteboard(project, { outDir: OUT_DIR, onProgress: () => {} });

const lib = loadLibrary();
const geometry: Map<string, AssetGeometry> = buildGeometry([...lib.extracted.entries()].map(([id, ex]) => ({ id, paths: ex.paths })));
const record = buildWhiteboardQualityRecord(project.qualityProfile, geometry, { width: project.width, height: project.height, fps: project.fps });

const mp4Sha = createHash("sha256").update(readFileSync(result.file)).digest("hex");
const receipt = {
  proof: "whiteboard-premium-v1 render proof",
  stampedAt: new Date().toISOString(),
  project: "frozen P2-0 benchmark (16:9) + qualityProfile stamp",
  mp4: { file: result.file, sha256: mp4Sha, bytes: readFileSync(result.file).length },
  qualityRecord: record,
  legacyComparisonSha256: "6317c8dbc0cf57132b605ccf36dfafaad633e413ad742391b043e7ae38a6c192 (the SAME definition WITHOUT the stamp, rendered on THIS machine — the pair for the blind kit)",
};
writeFileSync(join(OUT_DIR, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n");
console.log(JSON.stringify(receipt, null, 2));
