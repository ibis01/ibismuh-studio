// KB-04 regression battery 3/3 — the studio audio delivery targets.
//
// Demonstrated gap (KB-04): the studio compositor muxed raw flite narration
// straight into the AAC encode (−21.8 LUFS measured), far off the declared
// AUDIO_TARGETS (−16 LUFS integrated, ≤ −1 dBTP true peak). The fix applies
// the shared linear two-pass loudnorm from the audio engine inside
// mixStudioAudio. This battery synthesizes a real local flite narration
// (no provider), runs the REAL mixStudioAudio, and measures the encoded
// result against the targets.
process.env.IBISMUH_STUDIO_TTS_PROVIDER = "flite";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { measureLoudness, MIX_TARGETS, LUFS_PASS_WINDOW } from "../src/lib/ibismuh/audiomix";
import { AUDIO_TARGETS } from "../src/lib/ibismuh/kenburns-quality";
import { mixStudioAudio, type ComposeContext } from "../src/lib/ibismuh/studio-compositor";
import { synthesizeWav } from "../src/lib/ibismuh/providers/zai-tts";

const pass = (name: string, fn: () => Promise<void>) => fn().then(() => console.log(`✓ ${name}`));

async function writeNarration(lines: string[], scratch: string): Promise<string> {
  const parts = [];
  for (const line of lines) {
    const result = await synthesizeWav(line, "tongtong");
    if (!result) throw new Error("flite synthesis failed");
    parts.push(result);
  }
  // concat payloads under the first header (pipeline mergeWavs semantics)
  const first = parts[0];
  const payloadOf = (bytes: Uint8Array): Uint8Array => bytes.subarray(44);
  const payloads = parts.map((p) => payloadOf(p.wav));
  const total = payloads.reduce((sum, p) => sum + p.length, 0);
  const merged = new Uint8Array(44 + total);
  merged.set(first.wav.subarray(0, 44), 0);
  let offset = 44;
  for (const payload of payloads) { merged.set(payload, offset); offset += payload.length; }
  const bytesPerFrame = first.sampleRate * first.channels * 2;
  const durationMs = Math.round((total / bytesPerFrame) * 1000);
  const out = path.join(scratch, "narration.wav");
  await fs.writeFile(out, merged);
  void durationMs;
  return out;
}

const scratchRoot = await fs.mkdtemp(path.join(os.tmpdir(), "kb04-audio-"));

await pass("the studio mix lands on the declared audio targets", async () => {
  const scratch = path.join(scratchRoot, "mix");
  await fs.mkdir(scratch, { recursive: true });
  const narration = await writeNarration([
    "Look at almost any city on Earth and you will find a kettle, a glass, a shared pause in the middle of a busy day.",
    "Tea is the second most consumed drink in the world, after water.",
    "This is the story of how one quiet leaf connected continents.",
  ], scratch);
  const before = await measureLoudness(narration);
  assert.ok(before, "flite narration is measurable");
  assert.ok(before.integratedLUFS < AUDIO_TARGETS.integratedLUFS - 2, `raw flite is too quiet (${before.integratedLUFS} LUFS) — the normalization is doing real work`);

  const ctx: ComposeContext = {
    jobId: "kb04-audio-test",
    width: 1920, height: 1080, fps: 24,
    scenes: [{ sceneRef: "s1", durationMs: 4000, imagePath: null, camera: null }],
    narrationPath: narration,
    checkCancelled: async () => undefined,
    onSceneDone: async () => undefined,
  };
  const mixed = await mixStudioAudio(ctx, scratch, 4000);
  const after = await measureLoudness(mixed);
  assert.ok(after, "the mixed AAC is measurable");
  const [lo, hi] = LUFS_PASS_WINDOW;
  assert.ok(after.integratedLUFS >= lo && after.integratedLUFS <= hi, `integrated ${after.integratedLUFS} LUFS inside the delivery window [${lo}, ${hi}]`);
  assert.ok(Math.abs(after.integratedLUFS - MIX_TARGETS.integratedLUFS) <= 1.5, `integrated ${after.integratedLUFS} lands on the −16 LUFS target (±1.5)`);
  assert.ok(after.truePeakDBTP <= MIX_TARGETS.truePeakDBTP + 0.05, `true peak ${after.truePeakDBTP} dBTP ≤ −1 dBTP target`);
});

await pass("the flite pace env scales narration duration (default unchanged)", async () => {
  const line = "Tea is the second most consumed drink in the world, after water.";
  const fast = await synthesizeWav(line, "tongtong");
  assert.ok(fast);
  const previous = process.env.IBISMUH_STUDIO_FLITE_PACE;
  process.env.IBISMUH_STUDIO_FLITE_PACE = "0.5";
  try {
    const slow = await synthesizeWav(line, "tongtong");
    assert.ok(slow);
    const ratio = slow.durationMs / fast.durationMs;
    assert.ok(ratio > 1.85 && ratio < 2.15, `pace 0.5 doubles the duration (ratio ${ratio.toFixed(3)})`);
  } finally {
    if (previous === undefined) delete process.env.IBISMUH_STUDIO_FLITE_PACE;
    else process.env.IBISMUH_STUDIO_FLITE_PACE = previous;
  }
});
console.log("KB-04 studio audio targets: 2 passed");
