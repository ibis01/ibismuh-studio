#!/usr/bin/env node
/**
 * Slice 3 — the captions state battery (independent completion + retry).
 *
 *   node --import tsx scripts/test-captions-state.mts
 *
 * Before this slice the caption publish was non-fatal AND SILENT: no state
 * anywhere, a missed SRT surfaced only as a 404 on the captions endpoint or
 * a ZIP quietly missing the file, and the only remedy was a full re-render.
 * The slice gives the lane an independent completion state (the row's
 * `captionsState`), a manifest-borne rebuild evidence (the additive
 * captionWindows), and a one-click retry endpoint. This battery pins:
 *
 *   1.  EVIDENCE — captionRebuildEvidence parses the delivered manifest
 *       windows + scene captions into publisher inputs.
 *   2.  EVIDENCE — corrupt manifest / missing windows / empty scenes /
 *       non-numeric windows all answer null (the honesty law: no evidence,
 *       no fabricated timings).
 *   3.  PUBLISHER — publishSceneCaptions writes a real, valid SRT (cue
 *       numbering, the `-->` clock, caption text) into the video's storage
 *       folder and reports the cue count.
 *   4.  PUBLISHER — overlapping delivered windows never overlap in the
 *       produced cues (the earlier cue yields — the QC captions law).
 *   5.  PUBLISHER — empty evidence throws (never a vacuous publish).
 *   6.  SOURCE PINS — the whiteboard render writes the manifest windows
 *       BEFORE the row update, publishes through the ONE builder, and
 *       records ok/failed state; the retry endpoint exists with its 409
 *       honesty path; the DTO carries the state.
 *   7.  SCHEMA PINS — both schema mirrors carry captionsState; the UI chip
 *       reads the STATE (the old `ok: video.hasVideo` lie is dead) and the
 *       retry button exists.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
// Type-only import — erased at runtime, the db-bearing chain stays behind
// the guarded dynamic import below.
import type { CaptionWindow } from "../src/lib/ibismuh/captions-publish";

// The db-bearing import chain (captions-publish → ai → tenant-db) needs the
// datasource env the dev server gets from .env — the same "env first, then
// .env" law resolveDatabaseUrl enforces. Bare `node --import tsx` does not
// load .env, so this prelude fills the gap, THEN the chain imports.
if (!process.env.DATABASE_URL) {
  try {
    const envText = fs.readFileSync(".env", "utf8");
    const m = envText.match(/^DATABASE_URL=(.*)$/m);
    if (m) process.env.DATABASE_URL = m[1].trim().replace(/^["']|["']$/g, "");
  } catch { /* no .env — CI injects the URL itself */ }
}

const { captionRebuildEvidence, publishSceneCaptions } = await import(
  "../src/lib/ibismuh/captions-publish"
);

const SCENES = JSON.stringify([
  // Real story scenes carry narration + visual — parseScenes drops any
  // scene lacking both (the battery's fixture must be production-shaped).
  { title: "Opening", narration: "Welcome to the studio tour.", visual: "whiteboard intro", caption: "Welcome to the studio" },
  { title: "Deep dive", narration: "Here is how the clock works.", visual: "diagram", caption: "Here is how the clock works" },
  { title: "Closing", narration: "Now go build something.", visual: "outro", caption: "Now go build" },
]);

const WINDOWS: CaptionWindow[] = [
  { startSec: 0, durationSec: 4 },
  { startSec: 4, durationSec: 3.5 },
  { startSec: 7.5, durationSec: 3 },
];

function manifestWithWindows(windows: CaptionWindow[]) {
  return JSON.stringify({ schema: 1, mode: "whiteboard", entries: [], captionWindows: windows });
}

const failures: string[] = [];
async function pin(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    console.log(`  PASS ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`  FAIL ${name}`);
    console.error(err);
  }
}

async function main() {
  console.log("Slice 3 — the captions state battery (independent completion + retry)\n");

  // 1 — the evidence parser happy path.
  await pin("evidence: delivered manifest windows + scenes parse into publisher inputs", () => {
    const ev = captionRebuildEvidence(manifestWithWindows(WINDOWS), SCENES);
    assert.ok(ev, "evidence must parse");
    assert.equal(ev.scenes.length, 3);
    assert.equal(ev.windows.length, 3);
    assert.equal(ev.windows[1].startSec, 4);
    assert.equal(ev.scenes[0].caption, "Welcome to the studio");
  });

  // 2 — the honesty law: every evidence-less shape answers null.
  await pin("evidence: corrupt manifest / missing windows / empty scenes / non-numeric → null", () => {
    assert.equal(captionRebuildEvidence("{corrupt", SCENES), null, "corrupt JSON must be null");
    assert.equal(
      captionRebuildEvidence(JSON.stringify({ schema: 1, entries: [] }), SCENES),
      null,
      "a manifest without captionWindows must be null"
    );
    assert.equal(captionRebuildEvidence(manifestWithWindows(WINDOWS), "[]"), null, "no scenes must be null");
    assert.equal(
      captionRebuildEvidence(
        JSON.stringify({ captionWindows: [{ startSec: "x", durationSec: 2 }] }),
        SCENES,
      ),
      null,
      "non-numeric windows must be null"
    );
    assert.equal(captionRebuildEvidence(null, SCENES), null, "null manifest must be null");
    assert.equal(captionRebuildEvidence(manifestWithWindows(WINDOWS), null), null, "null scenes must be null");
  });

  // 3 — the publisher writes a real, valid SRT.
  const probeId = `captions-battery-${Date.now()}`;
  await pin("publisher: a real SRT lands in the video's storage folder (numbered cues, --> clock)", async () => {
    const receipt = await publishSceneCaptions(probeId, JSON.parse(SCENES), WINDOWS);
    assert.equal(receipt.cueCount, 3, "three windows → three cues");
    const srt = fs.readFileSync(receipt.file, "utf8");
    assert.ok(srt.includes("1\n"), "cue numbering must start at 1");
    assert.ok(srt.includes("-->"), "the cue clock must ride -->");
    assert.ok(srt.includes("Welcome to the studio"), "the scene caption text must ride the cue");
    assert.ok(srt.includes("Now go build"), "the last scene must appear");
    assert.ok(/00:00:00,000 --> /.test(srt), "the first cue starts at zero, SRT comma style");
    // cleanup — the battery owns its scratch tree
    fs.rmSync(path.dirname(receipt.file), { recursive: true, force: true });
  });

  // 4 — overlapping windows never overlap in the produced cues.
  await pin("publisher: overlapping delivered windows yield non-overlapping cues", async () => {
    const overlap: CaptionWindow[] = [
      { startSec: 0, durationSec: 6 },
      { startSec: 5, durationSec: 6 },
      { startSec: 10, durationSec: 6 },
    ];
    const receipt = await publishSceneCaptions(`${probeId}-overlap`, JSON.parse(SCENES), overlap);
    const srt = fs.readFileSync(receipt.file, "utf8");
    const cues = [...srt.matchAll(/(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})/g)].map(
      (m) => [m[1], m[2]] as const,
    );
    assert.equal(cues.length, 3, "three cues produced");
    for (let i = 1; i < cues.length; i++) {
      assert.ok(
        cues[i][0] >= cues[i - 1][1],
        `cue ${i + 1} start (${cues[i][0]}) must not precede cue ${i} end (${cues[i - 1][1]})`
      );
    }
    fs.rmSync(path.dirname(receipt.file), { recursive: true, force: true });
  });

  // 5 — empty evidence throws (never a vacuous publish).
  await pin("publisher: empty evidence throws, never publishes a vacuous file", async () => {
    await assert.rejects(
      publishSceneCaptions(probeId, [], WINDOWS),
      /no caption evidence/,
    );
    await assert.rejects(
      publishSceneCaptions(probeId, JSON.parse(SCENES), []),
      /no caption evidence/,
    );
  });

  // 6 — the source pins: the render seam, the retry endpoint, the DTO.
  await pin("source pins: manifest windows before the row update + ONE publisher + state writes", async () => {
    const vj = await fs.promises.readFile("src/lib/ibismuh/video-jobs.ts", "utf8");
    const updateIdx = vj.indexOf("renderManifest: JSON.stringify(wbManifest)");
    const windowsIdx = vj.indexOf("wbManifest.captionWindows = result.plan.scenes.map");
    assert.ok(windowsIdx > -1, "the manifest must carry the delivered caption windows");
    assert.ok(updateIdx > windowsIdx, "the windows must be written BEFORE the row update");
    assert.ok(vj.includes("publishSceneCaptions(videoId, capScenes"), "the render must ride the ONE publisher");
    assert.ok(vj.includes('captionsState: "ok"'), "success must record the ok state");
    assert.ok(vj.includes('captionsState: "failed"'), "failure must record the failed state (never silent)");
    const route = await fs.promises.readFile("src/app/api/videos/[id]/captions/route.ts", "utf8");
    assert.ok(route.includes("export async function POST"), "the retry endpoint must exist");
    assert.ok(route.includes("captionRebuildEvidence"), "the retry must parse the delivered evidence");
    assert.ok(route.includes("{ status: 409 }"), "no evidence must answer 409 (never fabricated timings)");
    assert.ok(route.includes("captions-publish"), "the retry rides the one publisher module");
    const ser = await fs.promises.readFile("src/lib/ibismuh/serialize.ts", "utf8");
    assert.ok(ser.includes("captionsState: true"), "the list select must carry the state");
    assert.ok(ser.includes("captionsState: v.captionsState ?? null"), "the DTO must map the state");
    const types = await fs.promises.readFile("src/lib/ibismuh/types.ts", "utf8");
    assert.ok(types.includes("captionsState: string | null;"), "the VideoDTO must declare the state");
  });

  // 7 — the schema + UI pins.
  await pin("schema + UI pins: captionsState on both mirrors; the chip reads STATE (the old lie is dead)", async () => {
    const pg = await fs.promises.readFile("prisma/schema.prisma", "utf8");
    const lite = await fs.promises.readFile("prisma/schema.sqlite.prisma", "utf8");
    assert.ok(pg.includes("captionsState String?"), "the postgres schema must carry captionsState");
    assert.ok(lite.includes("captionsState String?"), "the sqlite mirror must carry captionsState");
    const ui = await fs.promises.readFile("src/components/ibismuh/production-workspace.tsx", "utf8");
    assert.ok(!ui.includes('ok: video.hasVideo, label: "Subtitles SRT"'), "the old hasVideo lie must be gone");
    assert.ok(ui.includes('video.captionsState === "ok"'), "the chip must read the ok state");
    assert.ok(ui.includes('video.captionsState === "failed"'), "the chip must read the failed state");
    assert.ok(ui.includes("retryCaptions"), "the retry button must be wired");
  });

  console.log("");
  if (failures.length > 0) {
    console.error(`${failures.length} failed: ${failures.join(" | ")}`);
    process.exit(1);
  }
  console.log("ALL CHECKS PASS");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
