// Hermetic subprocess contract proof. Fixture PCM is artificial, not a real
// model synthesis, and never presented as a voice-quality benchmark.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, chmod } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { access } from "node:fs/promises";
import { auditionDirectVoice, directVoiceAvailability } from "../src/lib/ibismuh/providers/direct-voice";
import { DIRECT_VOICES } from "../src/lib/ibismuh/providers/direct-voice-contract";
import { synthesizeLocalNarrationParts } from "../src/lib/ibismuh/providers/story-local-tts";
import { providerTestSchema } from "../src/lib/ibismuh/api-schemas";

const dir = await mkdtemp(join(tmpdir(), "studio-direct-voice-fixture-"));
const second = await mkdtemp(join(tmpdir(), "studio-direct-voice-other-"));
const envKeys = ["IBISMUH_LOCAL_TTS_PYTHON", "IBISMUH_LOCAL_TTS_MODEL_DIR"] as const;
const prior = envKeys.map(k => process.env[k]);
const voice = DIRECT_VOICES[0];
try {
  delete process.env.IBISMUH_LOCAL_TTS_PYTHON;
  delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  await assert.rejects(auditionDirectVoice(voice), /not configured/);
  await assert.rejects(auditionDirectVoice({ ...voice, voiceId: "af_heart" }), /exact supported/);
  await assert.rejects(auditionDirectVoice({ ...voice, provider: "piper" }), /exact supported/);
  await assert.rejects(auditionDirectVoice({ ...voice, speed: 1.5 }), /native pace/);
  await assert.rejects(auditionDirectVoice({ ...voice, text: "a".repeat(301) }), /300 characters/);
  assert.equal(providerTestSchema.safeParse({ transport: "unknown" }).success, false);
  assert.equal(providerTestSchema.safeParse({ transport: "local-direct", provider: "kokoro", voice: voice.voiceId }).success, true);

  // Deliberate fixture executable: the existing child contract is exercised
  // with a short synthetic PCM WAV; no package/model download or HTTP.
  const fixture = join(dir, "fixture-python");
  await writeFile(fixture, `#!/usr/bin/python3
import sys,json,wave,struct,time
from pathlib import Path
req=json.loads(Path(sys.argv[sys.argv.index("--request")+1]).read_text())
out=Path(sys.argv[sys.argv.index("--out")+1])
if req["texts"][0]=="hold":
    time.sleep(20)
if req["texts"][0]=="bad":
    (out/"error.json").write_text(json.dumps({"phase":"configuration"}))
    sys.exit(1)
rate=24000 if req["voice"]=="kokoro:am_michael" else 22050
frames=rate//10
with wave.open(str(out/"000.wav"),"wb") as f:
    f.setparams((1,2,rate,0,"NONE","not compressed"))
    f.writeframes(struct.pack("<h",1000)*frames)
reported=frames+1 if req["texts"][0]=="mismatch" else frames
(out/"receipt.json").write_text(json.dumps({"voice":req["voice"],"parts":[{"frames":reported,"sampleRate":rate,"wallMs":1}],"modelLoadMs":1,"maxRssKiB":1}))
`);
  await chmod(fixture, 0o700);
  process.env.IBISMUH_LOCAL_TTS_PYTHON = fixture;
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = dir;
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  for (const v of DIRECT_VOICES) for (const file of v.files) await writeFile(join(dir, file), "synthetic presence fixture");
  // A different operator model directory is equally eligible. The directory
  // is server-owned, never derived from user input or a personal home path.
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = second;
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  for (const file of voice.files) await writeFile(join(second, file), "different synthetic model files");
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-configured");
  assert.equal(await directVoiceAvailability(DIRECT_VOICES[1].provider, DIRECT_VOICES[1].voiceId), "local-unavailable");
  assert.equal((await auditionDirectVoice(voice)).part.durationMs, 100);
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = "relative-models";
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  await assert.rejects(auditionDirectVoice(voice), /not configured/);
  // Run the actual pinned Python worker against mismatched fixture files:
  // it must refuse on SHA-256 BEFORE package loading or speech generation.
  await access("/usr/bin/python3");
  process.env.IBISMUH_LOCAL_TTS_PYTHON = "/usr/bin/python3";
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = second;
  await assert.rejects(auditionDirectVoice(voice), /failed model or runtime verification/);
  process.env.IBISMUH_LOCAL_TTS_PYTHON = fixture;
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = dir;
  for (const v of DIRECT_VOICES) {
    assert.equal(await directVoiceAvailability(v.provider, v.voiceId), "local-configured");
    const r = await auditionDirectVoice(v);
    assert.equal(r.identity.sampleRate, v.provider === "kokoro" ? 24000 : 22050);
    assert.equal(r.part.durationMs, 100);
    assert.equal(r.part.wav.byteLength, 44 + r.part.sampleRate / 5);
  }
  await assert.rejects(auditionDirectVoice({ ...voice, text: "bad" }), /failed model or runtime verification/);
  await assert.rejects(auditionDirectVoice({ ...voice, text: "mismatch" }), /did not match decoded PCM/);
  const controller = new AbortController();
  const hold = auditionDirectVoice({ ...voice, text: "hold", signal: controller.signal });
  const observed = assert.rejects(hold, /cancelled/);
  await assert.rejects(synthesizeLocalNarrationParts(["concurrent"], voice.voiceId), /busy/);
  controller.abort();
  await observed;
  assert.equal((await auditionDirectVoice(voice)).part.durationMs, 100);
  console.log("PASS direct voice: exact two identities, unconfigured and presence-only status, verified synthetic WAV, malformed receipt, no fallback, shared lock and cancellation; no real speech or provider calls.");
} finally {
  for (let i=0; i<envKeys.length; i++) {
    if (prior[i] === undefined) delete process.env[envKeys[i]];
    else process.env[envKeys[i]] = prior[i];
  }
  await rm(dir, { recursive: true, force: true });
  await rm(second, { recursive: true, force: true });
}
