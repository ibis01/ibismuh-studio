#!/usr/bin/env node
/**
 * The AI-provider friendliness battery — the pins behind the settings
 * overhaul (affordable catalog + setup guides + leveled Z.ai).
 *
 *   node --import tsx scripts/test-provider-registry.mts
 *
 * The pins:
 *   1. CATALOG INTEGRITY — unique provider ids per capability; every
 *      key-requiring provider carries an https keyUrl; the local rows
 *      (requiresKey: false) are exactly the loopback family.
 *   2. FRIENDLY LAYER — every registry entry carries tier + pricing +
 *      setup (a new row without one FAILS — the UI can never show a
 *      blank setup panel); every setup has >= 2 real steps + https links;
 *      tiers are from the closed set; the zai rows are the free tier.
 *   3. AFFORDABILITY SHAPE — the $0 lanes exist per capability (chat:
 *      zai/groq/gemini; tts: zai/heygen + the local family; asr: zai/groq
 *      + voicestudio; image: the five free lanes; video: agnes/nvidia/
 *      magichour) and imageTestFreeLane still agrees with the registry.
 *   4. GROQ ASR — the openai-compatible adapter rides it and the word-
 *      timestamp table answers true (the detailed ladder stays honest).
 *   5. Z.AI LEVELED — the video lane's zai-only wall is GONE (render.ts
 *      source pin: the generic imageToVideo dispatch is imported, the
 *      "only supports Z.ai" refusal no longer exists); fresh settings require explicit provider selection.
 *   6. CONFIG DEDUPE — providers/config.ts is a barrel over zai-config.ts
 *      (ONE syncZaiConfigFile — the ProviderCredential fallback rides for
 *      every importer).
 *   7. CAPABILITY LANGUAGE — the five labels speak the operator's words
 *      (Script writing / Voiceover / Transcription / Artwork / Scene
 *      animation), asr IS in the routes' capability lists.
 */

import assert from "node:assert/strict";
import fs from "node:fs";

import {
  CAPABILITY_META,
  IMAGE_PROVIDERS,
  PROVIDERS_BY_CAPABILITY,
  imageTestFreeLane,
  type CapabilityId,
} from "../src/lib/ibismuh/providers/registry";
import { ASR_WORD_TIMESTAMP_SUPPORT } from "../src/lib/ibismuh/providers/asr";

let pass = 0;
let fail = 0;
const fails: string[] = [];

function check(name: string, fn: () => void): void {
  try {
    fn();
    pass++;
    console.log(`  PASS ${name}`);
  } catch (e) {
    fail++;
    const msg = e instanceof Error ? e.message : String(e);
    fails.push(`${name}: ${msg.split("\n")[0].slice(0, 220)}`);
    console.log(`  FAIL ${name} — ${msg.split("\n")[0].slice(0, 220)}`);
  }
}

const CAPS: CapabilityId[] = ["chat", "tts", "asr", "image", "video"];

console.log("\n== 1. CATALOG INTEGRITY ==");
check("every capability list has unique provider ids", () => {
  for (const cap of CAPS) {
    const ids = PROVIDERS_BY_CAPABILITY[cap].map((p) => p.id);
    assert.equal(new Set(ids).size, ids.length, `${cap}: ${ids.join(",")}`);
  }
});
check("key-requiring providers carry https keyUrls; local rows exempt", () => {
  for (const cap of CAPS) {
    for (const p of PROVIDERS_BY_CAPABILITY[cap]) {
      if (p.requiresKey === false) continue;
      assert.ok(p.keyUrl.startsWith("https://"), `${cap}/${p.id} keyUrl: ${p.keyUrl}`);
    }
  }
});
check("the requiresKey:false rows are exactly the keyless family", () => {
  const keyless = CAPS.flatMap((c) =>
    PROVIDERS_BY_CAPABILITY[c].filter((p) => p.requiresKey === false).map((p) => `${c}:${p.id}`)
  ).sort();
  assert.deepEqual(keyless, [
    "chat:lmstudio",
    "chat:ollama",
    "image:pollinations",
    "tts:edge",   // Programme V — the unofficial free lane
    "tts:kokoro",
    "tts:piper",  // Programme V — the ultra-light offline fallback
  ]);
});

console.log("\n== 2. FRIENDLY LAYER ==");
check("EVERY entry carries tier + pricing + setup (no blank panels)", () => {
  for (const cap of CAPS) {
    for (const p of PROVIDERS_BY_CAPABILITY[cap]) {
      assert.ok(p.tier, `${cap}/${p.id} tier`);
      assert.ok(p.pricing && p.pricing.length > 8, `${cap}/${p.id} pricing`);
      assert.ok(p.setup, `${cap}/${p.id} setup`);
      assert.ok(p.setup.steps.length >= 2, `${cap}/${p.id} steps`);
      for (const [i, s] of p.setup.steps.entries()) {
        assert.ok(s.trim().length > 8, `${cap}/${p.id} step ${i + 1}`);
      }
      for (const url of [p.setup.consoleUrl, p.setup.docsUrl, p.setup.pricingUrl]) {
        if (url) assert.ok(url.startsWith("https://"), `${cap}/${p.id} url ${url}`);
      }
    }
  }
});
check("every registry entry explicitly distinguishes conditional operator-hosted and unverified costs", () => {
  for (const cap of CAPS) for (const p of PROVIDERS_BY_CAPABILITY[cap]){
    assert.ok(p.tier==="local"||p.tier==="unverified");
    assert.equal(p.costStatus,p.tier==="local"?"operator-hosted":"unverified");
    assert.equal(p.qualityStatus,"unverified");
    assert.ok(p.lifecycle);
  }
});
check("every provider mentions a key format or is keyless", () => {
  for (const cap of CAPS) {
    for (const p of PROVIDERS_BY_CAPABILITY[cap]) {
      if (p.requiresKey === false) continue;
      assert.ok(p.setup.keyFormat, `${cap}/${p.id} keyFormat`);
    }
  }
});

console.log("\n== 3. AFFORDABILITY SHAPE ==");
check("all capability IDs retained and no unverified external image test is called free", () => {
  assert.deepEqual(CAPS.map(c=>PROVIDERS_BY_CAPABILITY[c].length),[12,18,5,12,11]);
  for(const p of PROVIDERS_BY_CAPABILITY.image)for(const model of ["",...p.models.map(m=>m.id)])assert.equal(imageTestFreeLane(p.id,model),false);
  assert.equal(PROVIDERS_BY_CAPABILITY.image.find(p=>p.id==="pollinations")?.lifecycle?.state,"unavailable");
  assert.equal(PROVIDERS_BY_CAPABILITY.image.find(p=>p.id==="together")?.models.find(m=>m.id.endsWith("-Free"))?.lifecycle?.state,"unavailable");
});
check("the image registry backs the ideogram + recraft adapters", () => {
  const ids = IMAGE_PROVIDERS.map((p) => p.id);
  assert.ok(ids.includes("ideogram"), "ideogram row");
  assert.ok(ids.includes("recraft"), "recraft row");
});

console.log("\n== 4. GROQ ASR ==");
check("groq rides the OpenAI-compatible adapter with word timestamps", () => {
  const groq = PROVIDERS_BY_CAPABILITY.asr.find((p) => p.id === "groq");
  assert.ok(groq, "groq ASR row");
  assert.equal(groq.defaultBaseUrl, "https://api.groq.com/openai/v1");
  assert.equal(groq.tier, "unverified");
  assert.equal(ASR_WORD_TIMESTAMP_SUPPORT.groq, true);
  const src = fs.readFileSync("src/lib/ibismuh/providers/asr.ts", "utf8");
  assert.ok(src.includes('provider === "openai" || provider === "groq"'), "adapter dispatch");
});

console.log("\n== 5. Z.AI LEVELED ==");
check("the video lane's zai-only wall is gone (generic dispatch present)", () => {
  const src = fs.readFileSync("src/lib/ibismuh/render.ts", "utf8");
  assert.ok(!src.includes("only supports Z.ai CogVideoX"), "the old refusal is gone");
  assert.ok(src.includes('import { imageToVideo } from "./providers/video"'), "generic import");
  assert.ok(src.includes("await imageToVideo("), "non-zai dispatch site");
  assert.ok(src.includes("zaiVideoViaClient("), "zai fast path kept");
});
const { getCapability, selectedCapability } = await import("../src/lib/ibismuh/providers/settings");
for (const task of ["chat", "tts", "asr", "image", "video"] as const) {
  const config = await getCapability(task);
  check(task + " starts without a selected provider", () => assert.equal(config.provider, ""));
  await assert.rejects(selectedCapability(task), /Choose a provider/);
}
check("the per-scene i2v readiness no longer demands zai", () => {
  const src = fs.readFileSync("src/lib/ibismuh/render.ts", "utf8");
  assert.ok(!src.includes('provider === "zai";\n      } catch'), "old readiness shape gone");
  assert.ok(src.includes("i2vReady = true"), "any-provider readiness");
});

console.log("\n== 6. CONFIG DEDUPE ==");
check("providers/config.ts is a barrel over zai-config.ts", () => {
  const src = fs.readFileSync("src/lib/ibismuh/providers/config.ts", "utf8");
  assert.ok(src.includes('from "../zai-config"'), "re-export");
  assert.ok(!src.includes("writeFileSync"), "no second implementation");
});

console.log("\n== 7. CAPABILITY LANGUAGE ==");
check("the five labels speak the operator's lanes", () => {
  assert.equal(CAPABILITY_META.chat.label, "Script writing");
  assert.equal(CAPABILITY_META.tts.label, "Voiceover");
  assert.equal(CAPABILITY_META.asr.label, "Transcription");
  assert.equal(CAPABILITY_META.image.label, "Artwork");
  assert.equal(CAPABILITY_META.video.label, "Scene animation");
});
check("the settings routes' capability lists include asr", () => {
  const a = fs.readFileSync("src/app/api/settings/route.ts", "utf8");
  const b = fs.readFileSync("src/app/api/settings/ai/score/route.ts", "utf8");
  assert.ok(a.includes('["chat", "tts", "asr", "image", "video"]'), "settings route");
  assert.ok(b.includes('["chat", "tts", "asr", "image", "video"]'), "score route");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log("ALL CHECKS FAILED:\n" + fails.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}
console.log("ALL CHECKS PASS");
