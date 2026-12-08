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

// E-contract — the whiteboard caption module (PURE — no db chain behind it).
const {
  captionCuesForScene,
  buildCueSrt,
  parseVttCues,
  validateCaptionCues,
  yieldOverlaps,
  CAPTION_DRIFT_TOL_SEC,
} = await import("../src/lib/ibismuh/whiteboard/captions");
const { srtToVtt } = await import("../src/lib/ibismuh/subtitle-export");
const { parseScenes } = await import("../src/lib/ibismuh/story");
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

  // --- E-contract — the sentence-level caption lane (canonical timeline) ---

  const wbScene = {
    id: "scene-1",
    narration: "This is the van. Its wheels turn. It carries the day's first parcel.",
    background: "#ffffff",
    placements: [
      { assetId: "a1", placement: { x: 100, y: 100, scale: 1, rotateDeg: 0 }, order: 0 },
      { assetId: "a2", placement: { x: 300, y: 100, scale: 1, rotateDeg: 0 }, order: 1 },
    ],
    animations: [],
    camera: [],
  } as Parameters<typeof captionCuesForScene>[0];

  await pin("E: caption cues derive from the canonical sentence windows with stable ids", () => {
    const cues = captionCuesForScene(wbScene, 8000);
    assert.equal(cues.length, 3, `three sentences → three cues (got ${cues.length})`);
    assert.deepEqual(cues.map((c) => c.id), ["cap-scene-1-sentence-1", "cap-scene-1-sentence-2", "cap-scene-1-sentence-3"], "stable ids ride the sentence ladder");
    assert.equal(cues[0].text, "This is the van.");
    assert.ok(cues.every((c) => c.startMs >= 0 && c.endMs > c.startMs), "positive windows");
    assert.ok(cues.every((c) => c.endMs <= 8000), "windows clamp to the scene clock");
    for (let i = 1; i < cues.length; i++) assert.ok(cues[i].startMs >= cues[i - 1].startMs, "monotonic");
    assert.deepEqual(captionCuesForScene(wbScene, 0), [], "a zero clock honestly produces nothing");
  });

  await pin("E: validateCaptionCues fail-closes on overlaps, drift, bounds, non-monotonic", () => {
    const good = [
      { id: "c1", sceneId: "s1", text: "a", startSec: 0.4, durationSec: 2 },
      { id: "c2", sceneId: "s1", text: "b", startSec: 2.5, durationSec: 2 },
    ];
    const okReport = validateCaptionCues(good, { durationSec: 10 });
    assert.ok(okReport.ok && okReport.errors.length === 0, `good cues pass (${okReport.errors.join("; ")})`);
    const overlap = validateCaptionCues([
      { id: "c1", sceneId: "s1", text: "a", startSec: 0, durationSec: 2 },
      { id: "c2", sceneId: "s1", text: "b", startSec: 1, durationSec: 2 },
    ], {});
    assert.ok(!overlap.ok && overlap.stats.overlaps === 1, "an overlap fails closed");
    const nonMono = validateCaptionCues([
      { id: "c1", sceneId: "s1", text: "a", startSec: 3, durationSec: 1 },
      { id: "c2", sceneId: "s1", text: "b", startSec: 1, durationSec: 1 },
    ], {});
    assert.ok(!nonMono.ok && nonMono.errors.some((e) => e.includes("non-monotonic")), "non-monotonic fails closed");
    const past = validateCaptionCues([{ id: "c1", sceneId: "s1", text: "a", startSec: 9, durationSec: 5 }], { durationSec: 10 });
    assert.ok(!past.ok && past.errors.some((e) => e.includes("media bounds")), "past-the-end fails closed");
    const drifted = validateCaptionCues([{ id: "c1", sceneId: "s1", text: "a", startSec: 3, durationSec: 2 }], {
      expectedWindows: [{ startSec: 0, durationSec: 4 }],
    });
    assert.ok(!drifted.ok && drifted.errors.some((e) => e.includes("drift")), `drift > ${CAPTION_DRIFT_TOL_SEC}s fails closed (got ${drifted.errors.join("; ")})`);
    const partial = validateCaptionCues([{ id: "c1", sceneId: "s1", text: "a", startSec: 0.4, durationSec: 1 }], {
      expectedWindows: [{ startSec: 0, durationSec: 4 }, { startSec: 6, durationSec: 4 }],
    });
    assert.ok(partial.ok && partial.stats.coverage !== null && partial.stats.coverage < 0.5, "coverage is honest");
    assert.ok(partial.warnings.some((w) => w.includes("coverage")));
  });

  await pin("E: buildCueSrt → srtToVtt → parseVttCues round-trips the windows (monotonic, positive)", () => {
    const cues = [
      { id: "c1", sceneId: "s1", text: "This is the van.", startSec: 0.4, durationSec: 2 },
      { id: "c2", sceneId: "s1", text: "Its wheels turn.", startSec: 2.5, durationSec: 2.4 },
    ];
    const srt = buildCueSrt(cues);
    assert.ok(srt.includes("1\n00:00:00,400 --> 00:00:02,400\nThis is the van."), "the numbered SRT shape + the , clock");
    const vtt = srtToVtt(srt);
    assert.ok(vtt.startsWith("WEBVTT"), "the VTT header");
    const parsed = parseVttCues(vtt);
    assert.equal(parsed.length, 2);
    assert.ok(Math.abs(parsed[0].startSec - 0.4) < 0.001 && Math.abs(parsed[0].endSec - 2.4) < 0.001, "the windows round-trip");
    const report = validateCaptionCues(
      parsed.map((c, i) => ({ id: `p${i}`, sceneId: "s1", text: c.text, startSec: c.startSec, durationSec: c.endSec - c.startSec })),
      {}
    );
    assert.ok(report.ok, `the round-trip is monotonic + positive (${report.errors.join("; ")})`);
  });

  await pin("E: yieldOverlaps makes the earlier cue yield (the QC captions law, one implementation)", () => {
    const out = yieldOverlaps([
      { startSec: 0, durationSec: 2 },
      { startSec: 1.5, durationSec: 2 },
    ]);
    assert.ok(out[0].startSec + out[0].durationSec <= 1.5, `the earlier cue yields (end ${out[0].startSec + out[0].durationSec})`);
  });

  await pin("E: the evidence parser prefers the manifest's sentence cues (tolerant of junk)", () => {
    const cueManifest = JSON.stringify({
      schema: 1, mode: "whiteboard", entries: [],
      captionWindows: WINDOWS,
      captionCues: [
        { id: "cap-scene-1-beat-1", sceneId: "scene-1", text: "This is the van.", startSec: 0.4, durationSec: 2 },
        { id: "cap-scene-1-beat-2", sceneId: "scene-1", text: "Its wheels turn.", startSec: 2.5, durationSec: 2 },
      ],
    });
    const ev = captionRebuildEvidence(cueManifest, SCENES);
    assert.ok(ev, "evidence parses");
    assert.ok(ev.cues && ev.cues.length === 2, "the cues ride");
    assert.equal(ev.cues[0].text, "This is the van.");
    const junk = JSON.stringify({ schema: 1, entries: [], captionWindows: WINDOWS, captionCues: [{ id: 1 }] });
    const ev2 = captionRebuildEvidence(junk, SCENES);
    assert.ok(ev2 && ev2.cues === undefined, "junk cues degrade honestly");
  });

  await pin("E: the publisher with cues writes the SENTENCE srt (cue text = the sentences)", async () => {
    const vid = "cap-e-sentence-probe";
    const cues = [
      { id: "cap-s1-b1", sceneId: "s1", text: "This is the van.", startSec: 0.4, durationSec: 2 },
      { id: "cap-s1-b2", sceneId: "s1", text: "Its wheels turn.", startSec: 2.5, durationSec: 2.4 },
    ];
    const receipt = await publishSceneCaptions(vid, parseScenes(SCENES), WINDOWS, cues);
    assert.equal(receipt.cueCount, 2, "two sentence cues");
    const body = fs.readFileSync(receipt.file, "utf8");
    assert.ok(body.includes("This is the van.") && body.includes("Its wheels turn."), "the sentence text rides");
    assert.ok(!body.includes("Welcome to the studio"), "the scene-ladder text is replaced");
    assert.ok(body.includes("00:00:02,500 --> 00:00:04,900"), "the sentence window lands verbatim");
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
