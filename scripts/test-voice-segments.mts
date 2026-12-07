#!/usr/bin/env node
/**
 * Programme V — the segment receipts battery (the sentence-to-audio
 * mapping, the timeline edit's currency).
 *
 *   node --import tsx scripts/test-voice-segments.mts
 *
 * Pins (offline, local storage driver):
 *   - the write/read roundtrip through the storage driver;
 *   - per-scene views and the OPENING segment (scene 1's first chunk);
 *   - the honest unknown: a missing/corrupt manifest reads as null, never
 *     a fabricated empty set;
 *   - the executor's aggregation fields (the manifest's totals).
 *
 * The receipt PRODUCTION (story.ts's measured chunk durations) runs inside
 * the voiceover job — its live acceptance rides the render pipeline's own
 * batteries; here the CONTRACT is pinned: what the executor writes is what
 * the timeline reads.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
  writeSegmentReceipts,
  readSegmentReceipts,
  segmentsForScene,
  openingSegment,
  voiceSegmentsKey,
  VOICE_SEGMENTS_VERSION,
  type VoiceSegmentReceipt,
} from "../src/lib/ibismuh/voice-segments";

process.env.IBISMUH_STUDIO_UPLOAD_ROOT ??= fs.mkdtempSync(path.join(os.tmpdir(), "tf-segments-"));

let passed = 0;
let failed = 0;
const failures: string[] = [];

function ok(cond: unknown, msg: string): asserts cond {
  if (cond) {
    passed += 1;
    console.log(`  ✓ ${msg}`);
  } else {
    failed += 1;
    failures.push(msg);
    console.log(`  ✗ ${msg}`);
  }
}

const SEGMENTS: VoiceSegmentReceipt[] = [
  {
    sceneIndex: 1, chunkIndex: 0, chunkId: "chunk-scene-01-000",
    text: "In 1962, a single telegram changed everything.",
    charRange: [0, 45], wavFile: "scene-01.wav",
    durationSec: 2.31, sceneDurationSec: 4.1,
    voice: "en-US-AriaNeural", speed: 0.96,
    style: "documentary", emotion: "reflective", directiveRate: 0.95,
    opening: true,
  },
  {
    sceneIndex: 1, chunkIndex: 1, chunkId: "chunk-scene-01-001",
    text: "How could one message carry so much weight?",
    charRange: [46, 89], wavFile: "scene-01.wav",
    durationSec: 1.79, sceneDurationSec: 4.1,
    voice: "en-US-AriaNeural", speed: 0.96,
    style: "documentary", emotion: "reflective", directiveRate: 0.95,
    opening: false,
  },
  {
    sceneIndex: 2, chunkIndex: 0, chunkId: "chunk-scene-02-000",
    text: "The answer begins by the harbor.",
    charRange: [0, 32], wavFile: "scene-02.wav",
    durationSec: 1.42, sceneDurationSec: 1.42,
    voice: "en-US-AriaNeural", speed: 0.94,
    style: "documentary", emotion: "reflective", directiveRate: 0.94,
    opening: false,
  },
];

async function main() {
  console.log("== Programme V — the segment receipts battery ==\n");

  console.log("the roundtrip:");
  {
    const written = await writeSegmentReceipts("vid_receipts_1", SEGMENTS);
    ok(written.ok === true, "the receipts publish through the storage driver");
    const manifest = await readSegmentReceipts("vid_receipts_1");
    ok(manifest !== null, "the receipts read back");
    ok(manifest?.version === VOICE_SEGMENTS_VERSION, `the manifest carries its version (${VOICE_SEGMENTS_VERSION})`);
    ok(manifest?.segments.length === 3, "every chunk receipt rides");
    ok(manifest?.segments[0].durationSec === 2.31, "the MEASURED chunk duration rides (the timeline's currency)");
    ok(manifest?.segments[0].charRange[0] === 0, "the char range rides (the text↔audio mapping)");
    ok(Math.abs((manifest?.totalDurationSec ?? 0) - 5.52) < 0.01, `the manifest total aggregates scene durations (${manifest?.totalDurationSec})`);
  }

  console.log("\nthe views:");
  {
    const manifest = await readSegmentReceipts("vid_receipts_1");
    const scene1 = segmentsForScene(manifest, 1);
    ok(scene1.length === 2, "per-scene view: scene 1 carries its two chunks in order");
    ok(scene1[0].chunkIndex === 0 && scene1[1].chunkIndex === 1, "chunk order preserved");
    const opening = openingSegment(manifest);
    ok(opening?.chunkId === "chunk-scene-01-000" && opening?.opening === true, "the OPENING segment is scene 1's first chunk");
    ok(opening?.style === "documentary" && opening?.emotion === "reflective", "the directive fields ride the opening segment");
    ok(segmentsForScene(manifest, 99).length === 0, "an unknown scene → an honest empty view");
    ok(openingSegment(null) === null, "no manifest → no fabricated opening");
  }

  console.log("\nthe honest unknown:");
  {
    const missing = await readSegmentReceipts("vid_never_generated");
    ok(missing === null, "a missing manifest reads as NULL (never a fabricated empty set)");
    const corrupt = await writeSegmentReceipts("vid_receipts_2", SEGMENTS);
    ok(corrupt.ok === true, "a second manifest writes");
    const key = voiceSegmentsKey("vid_receipts_2");
    // Corrupt the stored manifest — a truncated/foreign body reads as null.
    const { put } = await import("../src/lib/ibismuh/storage");
    await put(key, Buffer.from("this is not json at all"));
    const bad = await readSegmentReceipts("vid_receipts_2");
    ok(bad === null, "a corrupt manifest reads as NULL (the honest unknown)");
  }

  console.log("\n──────────────────────────────");
  console.log(`  ${passed} passed, ${failed} failed`);
  if (failed > 0) {
    console.log("\nFailures:");
    for (const f of failures) console.log(`  ✗ ${f}`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("battery crashed:", err);
  process.exit(1);
});
