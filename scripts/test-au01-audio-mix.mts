// AU-01 focused audio-only proof with pure non-musical test tones. No stock
// audio, protected music, remote providers, DB writes or media generation.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { renderStudioMusicMix } from "../src/lib/ibismuh/studio-audio-mix";
import { runProcess } from "../src/lib/ibismuh/proc";

const scratch = await fs.mkdtemp(path.join(os.tmpdir(), "au01-mix-test-"));
const narrationPath = path.join(scratch, "narration-test-tone.wav");
const bedPath = path.join(scratch, "bed-test-tone.wav");
const totalMs = 6000;
const ffmpeg = (args: string[]) => runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { timeoutMs: 30_000, label: "AU01 test tone" });
async function pcm(audio: string): Promise<Buffer> {
  const res = await runProcess("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", audio, "-map", "0:a:0", "-f", "f32le", "-ac", "1", "-ar", "48000", "-"], { timeoutMs: 30_000 });
  return res.stdoutBuf;
}
// A matched-frequency projection over exact whole tone cycles distinguishes
// the constant bed (220 Hz) and gated narration test tone (880 Hz).
function amplitude(data: Buffer, Hz: number, start: number, end: number): number {
  const lo = Math.floor(start * 48000), hi = Math.floor(end * 48000);
  assert(data.length >= hi * 4);
  let re = 0, im = 0;
  for (let i = lo; i < hi; i++) {
    const amp = data.readFloatLE(i * 4);
    const theta = 2 * Math.PI * Hz * i / 48000;
    re += Math.cos(theta) * amp;
    im += Math.sin(theta) * amp;
  }
  return 2 * Math.hypot(re, im) / (hi - lo);
}
try {
  // Voice stand-in has 1.5s tone, 2s silence to test release, then 2.5s tone.
  await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.30*sin(2*PI*880*t)*if(between(t\\,1.5\\,3.5)\\,0\\,1):s=48000:d=6", "-c:a", "pcm_s16le", narrationPath]);
  // Bed stand-in is deliberately shorter than timeline; must loop safely.
  await ffmpeg(["-f", "lavfi", "-i", "aevalsrc=0.25*sin(2*PI*220*t):s=48000:d=1", "-c:a", "pcm_s16le", bedPath]);
  const common = { narrationPath, bedPath, totalMs, scratch };
  const off = await renderStudioMusicMix({ ...common, mix: { gain: 0.3, fadeInSec: 0, fadeOutSec: 0, duckIntensity: "off" } });
  const strong = await renderStudioMusicMix({ ...common, mix: { gain: 0.3, fadeInSec: 0, fadeOutSec: 0, duckIntensity: "strong" } });
  const faded = await renderStudioMusicMix({ ...common, mix: { gain: 0.3, fadeInSec: 1, fadeOutSec: 1, duckIntensity: "off" } });
  const muted = await renderStudioMusicMix({ ...common, mix: { gain: 0, fadeInSec: 1, fadeOutSec: 1, duckIntensity: "off" } });
  for (const result of [off, strong, faded, muted]) {
    assert(Math.abs(result.measurement.integratedLUFS + 16) <= 2);
    assert(result.measurement.truePeakDBTP <= -1);
    assert((await fs.stat(result.audioPath)).size > 0);
    const { stdout } = await runProcess("ffprobe", ["-v", "error", "-show_streams", "-of", "json", result.audioPath], { timeoutMs: 30_000 });
    const { streams } = JSON.parse(stdout);
    assert.equal(streams.length, 1);
    const s = streams[0];
    assert.equal(s.codec_name, "aac");
    assert.equal(s.sample_rate, "48000");
    assert.equal(s.channels, 2);
    assert.equal(Number(s.duration_ts), totalMs * 48);
  }
  const offPcm = await pcm(off.audioPath);
  const strongPcm = await pcm(strong.audioPath);
  const fadedPcm = await pcm(faded.audioPath);
  const mutedPcm = await pcm(muted.audioPath);
  const bedOffSpeaking = amplitude(offPcm, 220, 0.8, 1.2);
  const bedOffQuiet = amplitude(offPcm, 220, 2.8, 3.2);
  const bedStrongSpeaking = amplitude(strongPcm, 220, 0.8, 1.2);
  const bedStrongQuiet = amplitude(strongPcm, 220, 2.8, 3.2);
  assert(bedOffSpeaking > 0.005 && bedOffQuiet > 0.005);
  assert(Math.abs(bedOffSpeaking / bedOffQuiet - 1) < 0.15, "bed stays constant when duck disabled");
  assert(bedStrongSpeaking / bedStrongQuiet < 0.45, "strong duck must reduce bed only when voice active");
  assert(bedStrongQuiet / bedOffQuiet > 0.65, "bed must recover in narration gap");
  assert(amplitude(strongPcm, 880, 0.8, 1.2) / amplitude(offPcm, 880, 0.8, 1.2) > 0.8, "dry voice stays present");
  assert(amplitude(fadedPcm, 220, 0.08, 0.2) < amplitude(fadedPcm, 220, 1.1, 1.4) * 0.4);
  assert(amplitude(fadedPcm, 220, 5.8, 5.9) < amplitude(fadedPcm, 220, 4.6, 4.9) * 0.4);
  assert(amplitude(mutedPcm, 220, 2.8, 3.2) < bedOffQuiet * 0.02, "zero gain does not leak bed");
  const same = await renderStudioMusicMix({ ...common, mix: { gain: 0.3, fadeInSec: 0, fadeOutSec: 0, duckIntensity: "strong" } });
  const digest = (buf: Buffer) => createHash("sha256").update(buf).digest("hex");
  const samePcm = await pcm(same.audioPath);
  // AAC re-encoding can produce non-identical samples. Require exact decoded
  // length and numerical parity of the same complete signal rather than
  // implying a byte-identical preview across independent encode invocations.
  assert.equal(samePcm.length, strongPcm.length);
  let cross = 0, energyA = 0, energyB = 0, squareDelta = 0, maxDelta = 0;
  for (let i = 0; i < samePcm.length; i += 4) {
    const a = samePcm.readFloatLE(i), b = strongPcm.readFloatLE(i);
    cross += a * b; energyA += a * a; energyB += b * b;
    squareDelta += (a - b) ** 2; maxDelta = Math.max(maxDelta, Math.abs(a - b));
  }
  const correlation = cross / Math.sqrt(energyA * energyB);
  const rmse = Math.sqrt(squareDelta / (samePcm.length / 4));
  const repeatEvidence = { samples: samePcm.length / 4, correlation, rmse, maxDelta, decodedBitIdentical: digest(samePcm) === digest(strongPcm), encodedBitIdentical: digest(await fs.readFile(strong.audioPath)) === digest(await fs.readFile(same.audioPath)), original: strong.measurement, repeat: same.measurement, rawOriginal: strong.sourceMeasurement, rawRepeat: same.sourceMeasurement };
  console.log("repeat measurements", JSON.stringify(repeatEvidence));
  assert(correlation >= 0.999, "repeat mix correlation must exceed 0.999");
  assert(rmse <= 0.005 && maxDelta <= 0.05, "repeat mix error must stay below 0.005 RMS / 0.05 absolute full scale");
  console.log(`✓ four real 6s 48k stereo AAC mixes have exact sample duration, loudness and true peak; pure-tone bed/voice separation, loop, fade, mute and repeat signal parity (${JSON.stringify({ off: off.measurement, strong: strong.measurement })})`);

  const mix = { gain: 0.3, fadeInSec: 1, fadeOutSec: 1, duckIntensity: "standard" as const };
  await assert.rejects(renderStudioMusicMix({ ...common, mix: { ...mix, gain: Infinity } }), /Invalid Story music mix settings/);
  await assert.rejects(renderStudioMusicMix({ ...common, mix, totalMs: 1000 }), /truncate narration/);
  await assert.rejects(renderStudioMusicMix({ ...common, mix, bedPath: path.join(scratch, "not-there.wav") }));
  let checks = 0;
  const before = (await fs.readdir(scratch)).sort();
  await assert.rejects(renderStudioMusicMix({ ...common, mix, checkCancelled: async () => { if (++checks === 3) throw new Error("cancelled-test"); } }), /cancelled-test/);
  assert.deepEqual((await fs.readdir(scratch)).sort(), before, "cancellation removes partial mix files");
  console.log("✓ invalid mix, materially truncated narration, missing bed and cancellation fail closed");
} finally {
  await fs.rm(scratch, { recursive: true, force: true });
}
