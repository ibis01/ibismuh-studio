#!/usr/bin/env node
/**
 * Slice 2 — the whiteboard proc battery (zombie-aware seams + tolerant shutdown).
 *
 *   node --import tsx scripts/test-whiteboard-proc.mts
 *
 * The whiteboard lane was the last engine seam riding a bare execFile
 * promise — and it is the lane that launches Playwright's Chromium
 * in-process, the exact post-mortem setup where the runtime intermittently
 * stops reaping exec'd children (a finished ffmpeg becomes a zombie, the
 * close/exit events never fire, the promise hangs forever, the render
 * stalls silently). This battery pins, in order:
 *
 *   1.  TOLERANT CLOSE — a graceful close resolves with NO kill attempted.
 *   2.  TOLERANT CLOSE — a rejecting close resolves, hard-kills the child,
 *       and leaves a named breadcrumb (never silent, never throws).
 *   3.  TOLERANT CLOSE — a hung close resolves at the deadline (the helper
 *       never hangs past it) and hard-kills the child.
 *   4.  TOLERANT CLOSE — process() itself throwing cannot break the helper.
 *   5.  TOLERANT CLOSE — null/undefined browser is a no-op.
 *   6.  RUNNER — the SIGKILL-on-timeout path the whiteboard seams now ride:
 *       a wedged child dies at the deadline with a named error.
 *   7.  RUNNER — a real ffmpeg child completes in THIS process (exit event
 *       or zombie-poll; both are completion).
 *   8.  PROBE — probeDurationSec on a missing file stays fail-closed (null).
 *   9.  PROBE — probeDurationSec on a real 1s wav (built through
 *       runProcess) reads ~1.0s — the runProcess stdout contract works.
 *  10.  SOURCE PINS — the lane's seams: runProcess("ffmpeg"), runProcess(
 *       "ffprobe"), no execFile survives, both browser shutdowns ride the
 *       tolerant close, the encode deadline is 10 minutes.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { closeBrowserTolerantly } from "../src/lib/ibismuh/whiteboard/render";
import { runProcess } from "../src/lib/ibismuh/proc";

type FakeChild = import("child_process").ChildProcess & { killedBy?: string | null };

/** A minimal structural fake of the surface closeBrowserTolerantly uses. */
function makeFakeBrowser(opts: {
  close: () => Promise<void>;
  processResult?: FakeChild | null;
  processThrows?: boolean;
}): { browser: Parameters<typeof closeBrowserTolerantly>[0]; killed: () => string | null; processCalled: () => boolean } {
  let killedBy: string | null = null;
  let processCalled = false;
  const fakeChild = {
    killedBy: null,
    kill(sig: string) {
      killedBy = sig;
      return true;
    },
  } as unknown as FakeChild;
  const browser = {
    close: opts.close,
    process() {
      processCalled = true;
      if (opts.processThrows) throw new Error("process() exploded");
      return opts.processResult === undefined ? fakeChild : opts.processResult;
    },
  } as Parameters<typeof closeBrowserTolerantly>[0];
  return { browser, killed: () => killedBy, processCalled: () => processCalled };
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
  console.log("Slice 2 — the whiteboard proc battery (zombie-aware seams + tolerant shutdown)\n");

  // 1 — a graceful close resolves with no kill attempted.
  await pin("tolerant close: graceful close resolves, no kill, no throw", async () => {
    let closeCalls = 0;
    const fake = makeFakeBrowser({ close: async () => { closeCalls++; } });
    const t0 = Date.now();
    await closeBrowserTolerantly(fake.browser, { timeoutMs: 500, label: "battery" });
    assert.equal(closeCalls, 1, "close() must be attempted exactly once");
    assert.equal(fake.killed(), null, "a graceful close must NOT hard-kill the child");
    assert.ok(Date.now() - t0 < 5_000, "the helper must return promptly");
  });

  // 2 — a rejecting close: resolves, kills, warns (named, never silent —
  // the structured log line carries the lane label on stderr).
  await pin("tolerant close: rejecting close resolves + SIGKILLs + names the lane", async () => {
    const fake = makeFakeBrowser({ close: async () => { throw new Error("Target closed"); } });
    const lines: string[] = [];
    const origWrite = process.stderr.write.bind(process.stderr);
    (process.stderr as unknown as { write: (chunk: string | Uint8Array) => boolean }).write = (
      chunk: string | Uint8Array,
    ) => {
      lines.push(String(chunk));
      return true;
    };
    try {
      await closeBrowserTolerantly(fake.browser, { timeoutMs: 500, label: "whiteboard-render" });
    } finally {
      process.stderr.write = origWrite;
    }
    assert.equal(fake.killed(), "SIGKILL", "a rejecting close must hard-kill the child");
    assert.ok(
      lines.some((l) => l.includes("hard-killed") && l.includes("whiteboard-render")),
      `the degradation breadcrumb must name the lane on stderr, got: ${lines.join(" | ").slice(-400)}`
    );
  });

  // 3 — a hung close: resolves AT the deadline (never hangs past it) + kills.
  await pin("tolerant close: hung close resolves at the deadline + SIGKILLs", async () => {
    const fake = makeFakeBrowser({
      close: () => new Promise<void>(() => { /* wedged forever */ }),
    });
    const t0 = Date.now();
    await closeBrowserTolerantly(fake.browser, { timeoutMs: 150, label: "battery-hang" });
    const elapsed = Date.now() - t0;
    assert.ok(elapsed >= 120, `must wait out the deadline (took ${elapsed}ms)`);
    assert.ok(elapsed < 5_000, `must never hang past the deadline (took ${elapsed}ms)`);
    assert.equal(fake.killed(), "SIGKILL", "a wedged close must hard-kill the child");
  });

  // 4 — process() throwing cannot break the helper.
  await pin("tolerant close: process() throwing cannot break the helper", async () => {
    const fake = makeFakeBrowser({
      close: () => new Promise<void>(() => { /* wedged */ }),
      processThrows: true,
    });
    await closeBrowserTolerantly(fake.browser, { timeoutMs: 100, label: "battery-throw" });
    assert.ok(true, "resolved without throwing");
  });

  // 5 — null browser is a no-op.
  await pin("tolerant close: null/undefined browser is a no-op", async () => {
    await closeBrowserTolerantly(null, { timeoutMs: 50 });
    await closeBrowserTolerantly(undefined, { timeoutMs: 50 });
    assert.ok(true, "resolved without throwing");
  });

  // 6 — the SIGKILL-on-timeout path the whiteboard seams now ride.
  await pin("runner: a wedged child dies at the deadline with a named error", async () => {
    const t0 = Date.now();
    await assert.rejects(
      runProcess("sleep", ["60"], { timeoutMs: 300, label: "battery-timeout" }),
      /timed out/,
      "the deadline must reject with the timeout signature"
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed >= 250 && elapsed < 5_000, `the deadline must be honored (took ${elapsed}ms)`);
  });

  // 7 — a real ffmpeg child completes in this process (exit or zombie-poll).
  await pin("runner: a real ffmpeg child completes (exit or zombie-poll)", async () => {
    const res = await runProcess("ffmpeg", ["-version"], { timeoutMs: 30_000, label: "battery-favicon" });
    assert.ok(res.stdout.includes("ffmpeg version"), `stdout must carry the version banner, got: ${res.stdout.slice(0, 80)}`);
    assert.ok(["exit", "zombie-poll"].includes(res.via), `completion via ${res.via} is valid`);
  });

  // 8 — the probe stays fail-closed on a missing file.
  const { probeDurationSec } = await import("../src/lib/ibismuh/whiteboard/render");
  await pin("probe: a missing file stays fail-closed (null)", async () => {
    const d = await probeDurationSec(path.join(os.tmpdir(), `wb-proc-missing-${Date.now()}.wav`));
    assert.equal(d, null, "a missing file must read as null, never throw");
  });

  // 9 — the probe reads a real wav through the runProcess stdout contract.
  await pin("probe: a real 1s wav (built via runProcess) reads ~1.0s", async () => {
    const wavPath = path.join(os.tmpdir(), `wb-proc-sine-${Date.now()}.wav`);
    await runProcess(
      "ffmpeg",
      ["-f", "lavfi", "-i", "sine=frequency=440:duration=1", "-ar", "48000", "-ac", "2", "-y", wavPath],
      { timeoutMs: 30_000, label: "battery-sine" },
    );
    assert.ok(fs.existsSync(wavPath), "the sine wav must exist");
    try {
      const d = await probeDurationSec(wavPath);
      assert.ok(d !== null && Math.abs(d - 1.0) <= 0.25, `duration ${d}s must be ~1.0s`);
    } finally {
      fs.rmSync(wavPath, { force: true });
    }
  });

  // Actual normalized WAV exceeds the fixed frame-quantized scene slot.
  // No Chromium or MP4 is needed to prove this refusal is permanent.
  await pin("audio slot: actual renderer refuses overlong measured narration before launch",async()=>{
    const {renderWhiteboard}=await import("../src/lib/ibismuh/whiteboard/render");
    const {scaffoldWhiteboardProject}=await import("../src/lib/ibismuh/whiteboard/whiteboard-planner");
    const {WhiteboardAudioClockError,measuredAudioSlots}=await import("../src/lib/ibismuh/whiteboard/audio-slot-clock");
    const {isPermanentFailure}=await import("../src/lib/ibismuh/permanent-failure");
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),"wb-proc-audio-slot-"));
    try{
      const project=scaffoldWhiteboardProject({topic:"Diagnostic fixture",scenes:[{index:1,title:"Fixture",narration:"A fictional short statement."}]});
      project.scenes[0].durationMs=2100;project.scenes[0].pauseBeforeNextMs=200;
      const wav=path.join(dir,"fixture.wav");
      await runProcess("ffmpeg",["-f","lavfi","-i","sine=frequency=400:duration=4","-ar","24000","-ac","1","-y",wav],{timeoutMs:30000,label:"battery-measured-slot"});
      const sceneId=project.scenes[0].id,expected=measuredAudioSlots(project,new Map([[sceneId,4000]]))[0];
      await assert.rejects(renderWhiteboard(project,{outDir:dir,voFiles:new Map([[sceneId,wav]])}),e=>{
        assert.ok(e instanceof WhiteboardAudioClockError);
        assert.equal(e.code,"wb_scene_audio_exceeds_clock");assert.equal(e.sceneId,sceneId);
        assert.equal(e.slotMs,expected.deliveredMs);assert.ok(Math.abs(e.measuredMs-4000)<10);
        assert.ok(isPermanentFailure(e));return true;
      });
      assert.ok(!fs.readdirSync(dir).some(f=>f.endsWith(".mp4")||f.startsWith("frames")));
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
  });

  // 10 — the source pins (the seams cannot silently regress).
  await pin("source pins: every whiteboard ffmpeg/ffprobe seam rides runProcess + the tolerant close", async () => {
    const src = await fs.promises.readFile("src/lib/ibismuh/whiteboard/render.ts", "utf8");
    assert.ok(src.includes('runProcess("ffmpeg"'), "the encode seam must use runProcess");
    assert.ok(/runProcess\(\s*"ffprobe"/.test(src), "the probe seam must use runProcess");
    assert.ok(!src.includes("execFileP("), "no execFile call may survive in the lane");
    assert.ok(src.includes("closeBrowserTolerantly(browser"), "the render finally must ride the tolerant close");
    assert.ok(src.includes("closeBrowserTolerantly(holder.browser"), "the raster-probe finally must ride the tolerant close");
    assert.ok(src.includes("timeoutMs: 10 * 60 * 1000, label: \"whiteboard-encode\""), "the encode deadline must stay 10 minutes");
    assert.ok(src.includes('label: "whiteboard-probe"'), "the probe seam must be labeled");
    // Slice A moved normalizeVoSlot to the neutral kernel (render-kernel/
    // audio.ts) with an engine-label parameter whose DEFAULT keeps this
    // lane's label byte-identical — the pin reads the ONE home.
    const voSrc = await fs.promises.readFile("src/lib/ibismuh/render-kernel/audio.ts", "utf8");
    assert.ok(voSrc.includes("label: `${engine}-vo-norm`"), "the VO normalize seam must be labeled (the engine-parameterized label; the whiteboard default renders 'whiteboard-vo-norm')");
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
