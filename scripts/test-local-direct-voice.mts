// Hermetic subprocess contract proof. Fixture PCM is artificial, not a real
// model synthesis, and never presented as a voice-quality benchmark.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, chmod, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { access } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { auditionDirectVoice, directVoiceAvailability } from "../src/lib/ibismuh/providers/direct-voice";
import { DIRECT_VOICES, extraPiperVoice } from "../src/lib/ibismuh/providers/direct-voice-contract";
import { synthesizeLocalNarrationParts, localNarrationIdentity, LocalNarrationError } from "../src/lib/ibismuh/providers/story-local-tts";
import { isLocalNarrationVoiceId } from "../src/lib/ibismuh/studio-catalogs";
import { KOKORO_VOICES } from "../src/lib/ibismuh/providers/tts";
import { providerTestSchema } from "../src/lib/ibismuh/api-schemas";

const dir = await mkdtemp(join(tmpdir(), "studio-direct-voice-fixture-"));
const second = await mkdtemp(join(tmpdir(), "studio-direct-voice-other-"));
const extraRoot=join(dir,"extra-piper-root");
const envKeys = ["IBISMUH_LOCAL_TTS_PYTHON", "IBISMUH_LOCAL_TTS_MODEL_DIR", "IBISMUH_PIPER_EXTRA_MODEL_DIR"] as const;
const prior = envKeys.map(k => process.env[k]);
const voice = DIRECT_VOICES[0];
const newVoices = DIRECT_VOICES.filter(v => !v.classicNarration);
const kokoro = DIRECT_VOICES.filter(v => v.provider === "kokoro");
const extraVoices=DIRECT_VOICES.filter(v=>extraPiperVoice(v.voiceId)!==null);
const legacyVoices=DIRECT_VOICES.filter(v=>extraPiperVoice(v.voiceId)===null);
assert.equal(newVoices.length,18);
assert.equal(extraVoices.length,6);
assert.equal(kokoro.length,13);
assert.equal(DIRECT_VOICES.length,20);
const proofs=Object.fromEntries(extraVoices.map(v=>{
  const p=extraPiperVoice(v.voiceId);assert.ok(p);return [v.voiceId,{model:p.model,revision:p.revision,sha256:p.sha256}];
}));
execFileSync("/usr/bin/python3",["-B","scripts/test-piper-extra-worker.py"],{stdio:"inherit"});
assert.deepEqual(kokoro.map(v=>v.voiceId).sort(), KOKORO_VOICES.map(v=>`kokoro:${v.id}`).sort());
assert.equal(DIRECT_VOICES[0].model,"Kokoro-82M-v1.0/am_michael");
assert.equal(DIRECT_VOICES[1].model,"Piper/en_US-joe-medium@6992629");
// Actual Python request + model selection code, only a fake model (no speech,
// packages or weights loaded). Verify exact TS↔Python stock identity/locale.
const pythonProof = execFileSync("/usr/bin/python3", ["-B", "-c", `
import json,runpy,tempfile
from pathlib import Path
m=runpy.run_path('scripts/story-local-tts.py')
class Fake:
    def create(self,text,**kwargs):
        return kwargs
out={}
class Bank:
    def __init__(self, files, shape):
        self.files=files
        self.shape=shape
    def __getitem__(self, name):
        assert name in self.files
        return type('Shape', (), {'shape':self.shape})()
m['validate_stock_bank'](Bank(['af_heart'], (510,1,256)), 'af_heart')
for bank in [Bank([], (510,1,256)), Bank(['af_heart'], (1,256))]:
    try: m['validate_stock_bank'](bank,'af_heart')
    except ValueError: pass
    else: raise AssertionError('invalid bank entry accepted')
with tempfile.TemporaryDirectory() as d:
    p=Path(d)/'request.json'
    for stock,lang in m['KOKORO_AUDITION_LANG'].items():
        voice='kokoro:'+stock
        p.write_text(json.dumps({'voice':voice,'texts':['test'],'purpose':'audition'}))
        assert m['checked_request'](p)==(voice,['test'],'audition')
        out[voice]=m['create_kokoro_audio'](Fake(),'test',voice)
        if voice!='kokoro:am_michael':
            p.write_text(json.dumps({'voice':voice,'texts':['test']}))
            try: m['checked_request'](p)
            except ValueError: pass
            else: raise AssertionError('new voice admitted without explicit purpose')
            p.write_text(json.dumps({'voice':voice,'texts':['test','second'],'purpose':'project'}))
            assert m['checked_request'](p)==(voice,['test','second'],'project')
    for req in [{'voice':'kokoro:unknown','texts':['test'],'purpose':'audition'}, {'voice':'kokoro:af_heart','texts':['a','b'],'purpose':'audition'}, {'voice':'kokoro:af_heart','texts':['a'*301],'purpose':'audition'}, {'voice':'kokoro:am_michael','texts':['test'],'purpose':'invalid'}]:
        p.write_text(json.dumps(req))
        try: m['checked_request'](p)
        except ValueError: pass
        else: raise AssertionError('invalid request admitted')
print(json.dumps(out))
`], { encoding: "utf8" });
const selections = JSON.parse(pythonProof);
for (const v of kokoro) assert.deepEqual(selections[v.voiceId], {voice:v.voiceId.slice(7),speed:1,lang:v.locale.toLowerCase()});
assert.equal(Object.keys(selections).length, kokoro.length);
try {
  delete process.env.IBISMUH_LOCAL_TTS_PYTHON;
  delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
  delete process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR;
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  await assert.rejects(auditionDirectVoice(voice), /not configured/);
  await assert.rejects(auditionDirectVoice({ ...voice, voiceId: "af_heart" }), /exact supported/);
  await assert.rejects(auditionDirectVoice({ ...voice, voiceId: "kokoro:af_unknown" }), /exact supported/);
  for (const v of newVoices) {
    assert.deepEqual(localNarrationIdentity(v.voiceId),{provider:`${v.provider}-local`,model:v.model,sampleRate:v.sampleRate});
    assert.equal(isLocalNarrationVoiceId(v.voiceId), true);
    await assert.rejects(auditionDirectVoice(v), (error) => error instanceof LocalNarrationError && error.status === 503 && /not configured/.test(error.message));
    await assert.rejects(synthesizeLocalNarrationParts(["explicit project voice"], v.voiceId), (error)=>error instanceof LocalNarrationError&&error.status===503);
    await assert.rejects(synthesizeLocalNarrationParts(["first", "second"], v.voiceId, { audition:true }), /not configured|limited/);
  }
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
proofs=json.loads(${JSON.stringify(JSON.stringify(proofs))})
proof=proofs.get(req["voice"])
if proof and req["texts"][0]=="wrong-card": proof["sha256"]["card"]="0"*64
if proof and req["texts"][0]=="wrong-model": proof["model"]="wrong"
if req["texts"][0]=="missing-proof": proof=None
rate=24000 if req["voice"].startswith("kokoro:") else 22050
frames=rate//10
with wave.open(str(out/"000.wav"),"wb") as f:
    f.setparams((1,2,rate,0,"NONE","not compressed"))
    f.writeframes(struct.pack("<h",1000)*frames)
reported=frames+1 if req["texts"][0]=="mismatch" else frames
(out/"receipt.json").write_text(json.dumps({"voice":("wrong" if req["texts"][0]=="wrong-voice" else req["voice"]),"purpose":("wrong" if req["texts"][0]=="wrong-purpose" else req.get("purpose")),"parts":[{"frames":reported,"sampleRate":rate,"wallMs":1}],"modelLoadMs":1,"maxRssKiB":1,**({"extraModel":proof} if proof is not None else {})}))
`);
  await chmod(fixture, 0o700);
  process.env.IBISMUH_LOCAL_TTS_PYTHON = fixture;
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = dir;
  assert.equal(await directVoiceAvailability(voice.provider, voice.voiceId), "local-unavailable");
  for (const v of legacyVoices) for (const file of v.files) await writeFile(join(dir, file), "synthetic presence fixture");
  process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR=extraRoot;
  const firstExtra=extraVoices[0];
  for(const file of firstExtra.files){await mkdir(dirname(join(extraRoot,file)),{recursive:true});await writeFile(join(extraRoot,file),"synthetic presence fixture");}
  assert.equal(await directVoiceAvailability(firstExtra.provider,firstExtra.voiceId),"local-configured");
  for(const v of extraVoices.slice(1))assert.equal(await directVoiceAvailability(v.provider,v.voiceId),"local-unavailable");
  for(const v of extraVoices.slice(1))for(const file of v.files){await mkdir(dirname(join(extraRoot,file)),{recursive:true});await writeFile(join(extraRoot,file),"synthetic presence fixture");}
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
  await assert.rejects(auditionDirectVoice(firstExtra), /failed model or runtime verification/);
  process.env.IBISMUH_LOCAL_TTS_PYTHON = fixture;
  process.env.IBISMUH_LOCAL_TTS_MODEL_DIR = dir;
  for (const v of DIRECT_VOICES) {
    assert.equal(await directVoiceAvailability(v.provider, v.voiceId), "local-configured");
    const r = await auditionDirectVoice(v);
    assert.equal(r.identity.sampleRate, v.provider === "kokoro" ? 24000 : 22050);
    assert.equal(r.identity.model, v.model);
    assert.equal(r.identity.provider, `${v.provider}-local`);
    assert.equal(r.part.durationMs, 100);
    assert.equal(r.part.wav.byteLength, 44 + r.part.sampleRate / 5);
  }
  for(const failure of ["wrong-card","wrong-model","missing-proof"])await assert.rejects(auditionDirectVoice({...firstExtra,text:failure}),/invalid pinned model evidence/);
  const savedExtraRoot=process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR;
  process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR="relative-extra-root";
  assert.equal(await directVoiceAvailability(firstExtra.provider,firstExtra.voiceId),"local-unavailable");
  await assert.rejects(auditionDirectVoice(firstExtra),/not configured/);
  process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR=savedExtraRoot;
  await assert.rejects(auditionDirectVoice({ ...voice, text: "bad" }), /failed model or runtime verification/);
  await assert.rejects(auditionDirectVoice({ ...voice, text: "mismatch" }), /did not match decoded PCM/);
  await assert.rejects(auditionDirectVoice({ ...newVoices[0], text: "wrong-voice" }), /invalid measurement/);
  await assert.rejects(auditionDirectVoice({ ...newVoices[0], text: "wrong-purpose" }), /invalid measurement/);
  await assert.rejects(synthesizeLocalNarrationParts(["first", "second"], newVoices[0].voiceId, {audition:true}), /limited/);
  const controller = new AbortController();
  const hold = auditionDirectVoice({ ...voice, text: "hold", signal: controller.signal });
  const observed = assert.rejects(hold, /cancelled/);
  await assert.rejects(synthesizeLocalNarrationParts(["concurrent"], voice.voiceId), /busy/);
  controller.abort();
  await observed;
  assert.equal((await auditionDirectVoice(voice)).part.durationMs, 100);
  // Direct invocation of the real authenticated API in the disposable CI
  // database, no web-server 5xx log and no external provider transport.
  const oldSecret = process.env.IBISMUH_STUDIO_AUTH_SECRET;
  const secret = randomBytes(32).toString("hex"), mark="localvoice"+randomBytes(4).toString("hex");
  process.env.IBISMUH_STUDIO_AUTH_SECRET=secret;
  const {createPrisma}=await import("../src/lib/ibismuh/prisma-factory.mjs"), db=createPrisma();
  const {signToken}=await import("../src/lib/ibismuh/auth-token");
  const {POST}=await import("../src/app/api/voices/library/audition/route");
  const {__installTestTransport}=await import("../src/lib/ibismuh/net-guard");
  let orgId="", userId="", outbound=0;
  const savedFetch=globalThis.fetch;
  const refuseNetwork=()=>{outbound++;throw Error("No outbound voice fixture request");};
  globalThis.fetch=async()=>refuseNetwork();__installTestTransport(refuseNetwork);
  try {
    orgId=(await db.organization.create({data:{name:mark,slug:mark}})).id;
    userId=(await db.user.create({data:{email:mark+"@fixture.test",name:"Fictional",passwordHash:"fixture"}})).id;
    await db.membership.create({data:{organizationId:orgId,userId,role:"owner"}});
    const api=await db.apiToken.create({data:{userId,organizationId:orgId,jti:mark,name:"fixture",expiresAt:new Date(Date.now()+3600000)}});
    const token=await signToken({s:"api",exp:Math.floor(Date.now()/1000)+3600,jti:api.jti,uid:userId},secret);
    const call=(data:unknown)=>POST(new NextRequest("http://localhost/api/voices/library/audition",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify(data)}));
    const selected={provider:"kokoro",voiceId:"kokoro:bf_emma",transport:"local-direct"};
    delete process.env.IBISMUH_LOCAL_TTS_MODEL_DIR;
    const unavailable=await call(selected);
    assert.equal(unavailable.status,503);assert.match((await unavailable.json()).error,/not configured/);
    assert.equal((await call({...selected,provider:"piper"})).status,400);
    assert.equal((await call({...selected,transport:undefined})).status,400);
    process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=dir;
    const output=await call(selected);
    assert.equal(output.status,200);assert.equal(output.headers.get("X-Studio-Voice-Transport"),"local-direct");
    assert.equal(output.headers.get("Cache-Control"),"no-store");
    const bytes=Buffer.from(await output.arrayBuffer());assert.equal(bytes.toString("ascii",0,4),"RIFF");assert.equal(bytes.readUInt32LE(24),24000);assert.equal(bytes.length,44+4800);
    const extraSelected={provider:"piper",voiceId:firstExtra.voiceId,transport:"local-direct"};
    const extraOutput=await call(extraSelected);assert.equal(extraOutput.status,200);assert.equal(extraOutput.headers.get("X-Studio-Voice-Transport"),"local-direct");
    assert.equal(Buffer.from(await extraOutput.arrayBuffer()).readUInt32LE(24),22050);
    for(const voiceId of [" "+firstExtra.voiceId,firstExtra.voiceId.toUpperCase()]){
      assert.equal((await call({...extraSelected,voiceId})).status,400);
      assert.equal((await call({...extraSelected,voiceId,transport:undefined})).status,400);
    }
    assert.equal((await call({...extraSelected,transport:undefined})).status,400);
    assert.equal(await db.usageRecord.count({where:{organizationId:orgId}}),0);assert.equal(outbound,0);
    console.log("PASS authenticated synthetic direct audition API: explicit 503, mismatch/HTTP refusal, selected British stock PCM and zero provider usage");
  } finally {
    __installTestTransport(null);globalThis.fetch=savedFetch;
    if(userId)await db.rateLimitCounter.deleteMany({where:{key:"vl-audition:"+userId}});
    if(orgId)await db.organization.deleteMany({where:{id:orgId}});
    if(userId)await db.user.deleteMany({where:{id:userId}});
    await db.$disconnect();
    if(oldSecret===undefined)delete process.env.IBISMUH_STUDIO_AUTH_SECRET;else process.env.IBISMUH_STUDIO_AUTH_SECRET=oldSecret;
  }
  console.log("PASS direct voice: 13 Kokoro plus 7 Piper identities, exact project stock identities, Classic unchanged, unconfigured and presence-only status, verified synthetic WAV, malformed receipt, no fallback, shared lock and cancellation; no real speech or provider calls.");
} finally {
  for (let i=0; i<envKeys.length; i++) {
    if (prior[i] === undefined) delete process.env[envKeys[i]];
    else process.env[envKeys[i]] = prior[i];
  }
  await rm(dir, { recursive: true, force: true });
  await rm(second, { recursive: true, force: true });
}
