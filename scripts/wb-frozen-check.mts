#!/usr/bin/env node
/**
 * WB frozen-check — the P2-0 baseline definition re-rendered exactly as it
 * shipped, byte-compared against the committed baseline sha256. The
 * regression gate every engine-touching slice must clear: the frozen
 * scenes reference the same asset ids, so any change in the render is a
 * regression, loudly. (The narrative lanes are PLANNER-side: hand-authored
 * docs like this one are untouched by construction — this check PROVES it
 * on the delivered bytes.)
 *
 *   node --import tsx scripts/wb-frozen-check.mts
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { renderWhiteboard } from "../src/lib/ibismuh/whiteboard/render";
import { buildP2BenchmarkProject } from "../src/lib/ibismuh/whiteboard/p2-benchmark-scenarios";

const BASELINE_SHA = "19b3eb8182bf2694312eaceaa10d5243f3e9707f09d56e50634f4ad1bb6cd68b";
const OUT_DIR = join(process.cwd(), "validation", "wb-frozen-check");
if (existsSync(OUT_DIR)) rmSync(OUT_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

console.log("[frozen] re-rendering the frozen P2-0 definition (16:9)");
const result = await renderWhiteboard(buildP2BenchmarkProject("16:9") as never, {
  outDir: OUT_DIR,
  onProgress: () => {},
});
const sha = createHash("sha256").update(readFileSync(result.file)).digest("hex");
console.log(`  re-render sha256 = ${sha}`);
console.log(`  committed base   = ${BASELINE_SHA}`);
const ok = sha === BASELINE_SHA;
writeFileSync(
  join(OUT_DIR, "receipt.json"),
  JSON.stringify(
    {
      schema: 1,
      check: "frozen-p2-0",
      reRenderSha256: sha,
      baselineSha256: BASELINE_SHA,
      identical: ok,
      progressiveShare: result.scenes.map((s, i) => ({
        sceneId: s.sceneId,
        progressiveShare: result.genuineness[i]?.progressiveShare ?? null,
      })),
    },
    null,
    2
  )
);
console.log(ok ? "\nVERDICT: IDENTICAL — the frozen baseline survives the slice (zero regression)"
  : "\nVERDICT: DIVERGED — A REGRESSION, FIX BEFORE PROCEEDING");
process.exit(ok ? 0 : 1);
