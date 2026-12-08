/**
 * wb-baseline-manifest.mts — the versioned baseline manifest (the milestone
 * plan's Phase 0 evidence requirement).
 *
 * Freezes the benchmark authoring + the tool identity behind machine-readable
 * hashes so every later receipt can cite its inputs:
 *  - the W1 corpus's built project JSON, hashed per aspect (the real bytes);
 *  - the WB-G authoring script + the authoring-defining sources, hashed as
 *    source bytes (the five projects are defined inline in the benchmark
 *    script; its bytes ARE the freeze);
 *  - the library asset SVG hash + the glyph-table (font) hash;
 *  - runtime/renderer/FFmpeg/ffprobe versions, aspect dimensions, FPS,
 *    and the export/style profile rosters.
 *
 * Deterministic: no timestamps, no locale-dependent formatting — the same
 * checkout produces the same manifest bytes. Output:
 *   docs/baselines/wb-milestone-baseline.json  (committed)
 *
 * Run: node --import tsx scripts/wb-baseline-manifest.mts [--check]
 *   --check re-derives the manifest and exits 1 if the committed file
 *   diverges (the freeze tripwire for CI).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

const sha256 = (buf: Buffer | string): string => createHash("sha256").update(buf).digest("hex");

import { buildBenchmarkProject } from "../src/lib/ibismuh/whiteboard/benchmark-scenarios";
import { loadLibrary } from "../src/lib/ibismuh/whiteboard/assets";
import { GLYPH_TABLE_SHA256 } from "../src/lib/ibismuh/whiteboard/glyphs";
import { WHITEBOARD_PROFILE_IDS } from "../src/lib/ibismuh/whiteboard/profiles";
import { W1_ASPECTS } from "../src/lib/ibismuh/whiteboard/benchmark-scenarios";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs", "baselines", "wb-milestone-baseline.json");

/** The authoring-defining sources whose bytes freeze the corpora. */
const AUTHORING_SOURCES = [
  "scripts/wb-g-product-benchmark.mts",
  "scripts/w1-whiteboard-benchmark.mts",
  "src/lib/ibismuh/whiteboard/benchmark-scenarios.ts",
  "src/lib/ibismuh/whiteboard/whiteboard-planner.ts",
  "src/lib/ibismuh/whiteboard/scene-recipes.ts",
  "src/lib/ibismuh/whiteboard/assets.ts",
];

function ffmpegVersion(bin: string): string | null {
  try {
    const out = execFileSync(bin, ["-version"], { encoding: "utf8" });
    return out.split("\n")[0].trim();
  } catch {
    return null;
  }
}

async function main() {
  const authoring: Record<string, string> = {};
  for (const rel of AUTHORING_SOURCES) {
    authoring[rel] = sha256(fs.readFileSync(path.join(ROOT, rel)));
  }

  // The W1 corpus's built project JSON per aspect — the real authoring bytes.
  const w1Projects: Record<string, string> = {};
  for (const aspectId of Object.keys(W1_ASPECTS)) {
    const proj = buildBenchmarkProject(aspectId as keyof typeof W1_ASPECTS);
    w1Projects[aspectId] = sha256(JSON.stringify(proj));
  }

  const lib = await loadLibrary();
  const libraryAssets = [...lib.assets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, a]) => `${id}\n${a.svg}`);
  const libraryHash = sha256(libraryAssets.join("\u0000"));

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));

  const manifest = {
    manifestVersion: 1,
    gitHead: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    runtime: {
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      package: `${pkg.name}@${pkg.version}`,
    },
    renderer: {
      ffmpeg: ffmpegVersion("ffmpeg"),
      ffprobe: ffmpegVersion("ffprobe"),
      playwrightPinned: (pkg.devDependencies?.playwright ?? pkg.dependencies?.playwright ?? null),
    },
    font: { glyphTableSha256: GLYPH_TABLE_SHA256 },
    video: {
      fps: 24,
      aspects: W1_ASPECTS,
      whiteboardStyleProfiles: [...WHITEBOARD_PROFILE_IDS],
    },
    library: { assetCount: lib.assets.size, svgSha256: libraryHash },
    authoringSources: authoring,
    w1CorpusProjectSha256: w1Projects,
  };

  const bytes = JSON.stringify(manifest, null, 2) + "\n";

  const checkIdx = process.argv.indexOf("--check");
  if (checkIdx >= 0) {
    const committed = fs.readFileSync(OUT, "utf8");
    // The manifest carries gitHead, which moves with every commit — the
    // freeze law compares everything EXCEPT the head field.
    const strip = (s: string) => {
      const o = JSON.parse(s) as Record<string, unknown>;
      delete o.gitHead;
      return JSON.stringify(o, null, 2) + "\n";
    };
    if (strip(committed) !== strip(bytes)) {
      console.error("BASELINE MANIFEST DIVERGED — the frozen authoring moved without a manifest refresh");
      process.exit(1);
    }
    console.log("baseline manifest freeze: MATCH");
    return;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, bytes);
  console.log(`baseline manifest written: ${path.relative(ROOT, OUT)}`);
  console.log(`  library assets: ${lib.assets.size} (sha256 ${libraryHash.slice(0, 12)}…)`);
  console.log(`  w1 corpus aspects hashed: ${Object.keys(w1Projects).join(", ")}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
