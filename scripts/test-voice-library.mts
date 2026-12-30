#!/usr/bin/env node
/**
 * Programme V — the unified voice library battery (V3's pins).
 *
 *   node --import tsx scripts/test-voice-library.mts
 *
 * Offline pins:
 *   - filterVoiceLibrary (language / gender / provider / readyOnly / query);
 *   - metadata derivation is the PROVIDER's truth: locale from the voice
 *     id, accent from the region, gender ONLY from the provider's own
 *     labels (never invented); azure's live rows map Gender/StyleList;
 *   - the commercial-note pin: EVERY registry provider carries a recorded
 *     restriction line — the library never leaves a provider uncharacterized
 *     (principle 8's vocabulary: no "unlimited", no unstated "free");
 *   - unifiedVoiceLibrary offline (no tenant ctx → credentials degrade to
 *     needs-key; keyless lanes stay ready; every provider contributes rows).
 *
 * The LIVE overlays (azure voices/list, cartesia, elevenlabs, playht) and
 * the clone-profile rows need a tenant context / live accounts — the same
 * defer-gate posture the S121 battery pinned.
 */

import {
  filterVoiceLibrary,
  unifiedVoiceLibrary,
  type VoiceLibraryEntry,
} from "../src/lib/ibismuh/voice-library";
import { groupVoiceLibrary, chooseVoiceRoute, matchesVoiceGroup, voiceIdentity } from "../src/lib/ibismuh/voice-library-presentation";
import { TTS_PROVIDERS, providerMeta } from "../src/lib/ibismuh/providers/registry";
import { voiceCatalog } from "../src/lib/ibismuh/providers/tts";
import { DIRECT_VOICES, extraPiperVoice } from "../src/lib/ibismuh/providers/direct-voice-contract";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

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

const SAMPLE: VoiceLibraryEntry[] = [
  {
    provider: "edge", voiceId: "en-US-AriaNeural", label: "Aria — US female, expressive",
    language: "en", locale: "en-US", gender: "female", accent: "American",
    styles: [], emotionSupport: true, availability: "ready", tier: "freetier",
    commercialNote: "unofficial", live: false,
  },
  {
    provider: "edge", voiceId: "en-NG-EzinneNeural", label: "Ezinne — Nigerian English female",
    language: "en", locale: "en-NG", gender: "female", accent: "Nigerian",
    styles: [], emotionSupport: true, availability: "ready", tier: "freetier",
    commercialNote: "unofficial", live: false,
  },
  {
    provider: "azure", voiceId: "fr-FR-DeniseNeural", label: "Denise — French female",
    language: "fr", locale: "fr-FR", gender: "female", accent: "French",
    styles: ["cheerful", "sad"], emotionSupport: true, availability: "needs-key", tier: "paid",
    commercialNote: "MS terms", live: true,
  },
  {
    provider: "kokoro", voiceId: "af_heart", label: "Heart — warm female",
    language: "en", locale: "en-US", gender: "female", accent: "American",
    styles: [], emotionSupport: false, availability: "ready", tier: "zero",
    commercialNote: "Apache-2.0", live: false,
  },
  {
    provider: "qwen3", voiceId: "Ryan", label: "Ryan — documentary male",
    language: "en", locale: "en-US", gender: "male", accent: "American",
    styles: [], emotionSupport: false, availability: "needs-key", tier: "paid",
    commercialNote: "DashScope terms", live: false,
  },
];

async function main() {
  console.log("== Programme V — the unified voice library battery ==\n");

  // ------------------------------------------------------------------
  console.log("filters:");
  {
    ok(filterVoiceLibrary(SAMPLE, {}).length === 5, "no filters → every entry");
    ok(filterVoiceLibrary(SAMPLE, { language: "fr" }).length === 1, "language filter (fr)");
    ok(filterVoiceLibrary(SAMPLE, { gender: "male" }).length === 1, "gender filter honours provider metadata");
    ok(filterVoiceLibrary(SAMPLE, { provider: "edge" }).length === 2, "provider filter");
    ok(filterVoiceLibrary(SAMPLE, { readyOnly: true }).length === 3, "readyOnly drops needs-key rows");
    ok(filterVoiceLibrary(SAMPLE, { query: "aria" }).length === 1, "query matches label (case-insensitive)");
    ok(filterVoiceLibrary(SAMPLE, { query: "ezinne" }).length === 1, "query matches the voice id too");
    ok(filterVoiceLibrary(SAMPLE, { language: "en", provider: "kokoro" }).length === 1, "filters compose");
  }

  // ------------------------------------------------------------------
  console.log("\nmetadata honesty (the provider's truth, never invented):");
  {
    const lib = await unifiedVoiceLibrary();
    ok(lib.version === 1, "the library carries its version");
    ok(lib.narrationStyles.length === 8, "the Director's 8 styles ride the response");
    const providers = new Set(lib.entries.map((e) => e.provider));
    // Piper HTTP is not guessed; only seven exact direct stock identities contribute.
    ok(providers.size === TTS_PROVIDERS.length, `every provider contributes rows including explicit direct Piper (${providers.size}/${TTS_PROVIDERS.length})`);
    const edgeRows = lib.entries.filter((e) => e.provider === "edge");
    ok(edgeRows.length === voiceCatalog("edge").length, "edge's rows are its static catalog (no listing API exists)");
    ok(edgeRows.every((e) => e.availability === "ready"), "keyless lanes are honestly READY (no credential gate)");
    const azureStatic = lib.entries.filter((e) => e.provider === "azure");
    ok(azureStatic.every((e) => e.availability === "needs-key"), "keyed lanes without credentials are NEEDS-KEY (no assumption)");
    ok(azureStatic.every((e) => e.emotionSupport === true), "azure rows carry the express-as emotion surface");
    const piper = lib.entries.filter((e) => e.provider === "piper");
    const piperIds=DIRECT_VOICES.filter(v=>v.provider==="piper").map(v=>v.voiceId).sort();
    ok(piper.length===7&&piper.every(v=>v.transport==="local-direct")&&piper.map(v=>v.voiceId).sort().join("|")===piperIds.join("|"),"Seven exact Piper identities; no invented HTTP catalog");
    ok(piper.some(v=>v.voiceId==="piper:ar_JO-clartts-medium"&&v.language==="ar"&&v.locale==="ar-JO"&&v.accent==="Classical Arabic"),"Arabic general-speech locale metadata stays Arabic");
    ok(groupVoiceLibrary(piper).length===7,"No duplicate Piper route or identity");
    const root=await mkdtemp(join(tmpdir(),"piper-presence-fixture-"));
    const keys=["IBISMUH_LOCAL_TTS_PYTHON","IBISMUH_LOCAL_TTS_MODEL_DIR","IBISMUH_PIPER_EXTRA_MODEL_DIR"] as const;
    const previous=keys.map(k=>process.env[k]);
    try{
      const extra=DIRECT_VOICES.find(v=>v.voiceId==="piper:en_US-mike-medium");ok(extra&&extraPiperVoice(extra.voiceId),"exact extra fixture voice");
      const extraRoot=join(root,"extras"),legacyRoot=join(root,"legacy");
      await mkdir(legacyRoot);
      for(const file of extra.files){const target=join(extraRoot,file);await mkdir(dirname(target),{recursive:true});await writeFile(target,"synthetic presence only");}
      process.env.IBISMUH_LOCAL_TTS_PYTHON="/usr/bin/python3";process.env.IBISMUH_LOCAL_TTS_MODEL_DIR=legacyRoot;process.env.IBISMUH_PIPER_EXTRA_MODEL_DIR=extraRoot;
      const installed=(await unifiedVoiceLibrary()).entries.filter(e=>e.provider==="piper");
      ok(installed.filter(e=>e.availability==="local-configured").length===1&&installed.find(e=>e.availability==="local-configured")?.voiceId===extra.voiceId,"One installed extra cannot mark other Piper files configured");
    }finally{for(let i=0;i<keys.length;i++){if(previous[i]===undefined)delete process.env[keys[i]];else process.env[keys[i]]=previous[i];}await rm(root,{recursive:true,force:true});}
    const kokoro = lib.entries.filter(e => e.provider === "kokoro");
    ok(kokoro.filter(e => e.transport === "http").every(e => e.availability === "http-unverified"), "Kokoro HTTP catalog never claims readiness without a test");
    const directKokoro = kokoro.filter(e => e.transport === "local-direct");
    ok(directKokoro.length === 13 && directKokoro.every(e => !e.auditionOnly), "Kokoro direct 13 exact stock voices, all eligible stock project narrators");
    ok(directKokoro.filter(e=>e.locale === "en-GB" && e.accent === "British").length === 4 && directKokoro.filter(e=>e.locale === "en-US" && e.accent === "American").length === 9, "Kokoro direct locale metadata matches stock ID dialect");
    const grouped = groupVoiceLibrary(kokoro);
    ok(grouped.length === 13 && grouped.every(g => g.routes.length === 2), "26 Kokoro transport rows become 13 stock identities, each preserving both routes");
    const emma = grouped.find(g => g.routes.some(e => e.voiceId === "kokoro:bf_emma"));
    ok(emma, "Emma stock identity exists");
    const http = emma.routes.find(e => e.transport === "http");
    const direct = emma.routes.find(e => e.transport === "local-direct");
    ok(http && direct, "Emma has both exact transport entries");
    const configured = groupVoiceLibrary([http, {...direct, availability:"local-configured"}])[0];
    const unavailable = groupVoiceLibrary([http, {...direct, availability:"local-unavailable"}])[0];
    ok(chooseVoiceRoute(configured).transport === "local-direct", "configured local files prefer direct audition without marking it ready");
    ok(chooseVoiceRoute(configured, "http") === http && http.voiceId === "bf_emma" && chooseVoiceRoute(configured, "local-direct").voiceId === "kokoro:bf_emma" && chooseVoiceRoute(configured, "local-direct").auditionOnly !== true, "explicit HTTP/direct route preserves exact entry and stock project eligibility");
    ok(chooseVoiceRoute(unavailable) === http && chooseVoiceRoute(unavailable, "local-direct").availability === "local-unavailable", "unavailable direct remains selectable and truthful; HTTP is only a presented default");
    ok(matchesVoiceGroup(emma, "British female") && matchesVoiceGroup(emma, "local Kokoro") && !matchesVoiceGroup(emma,"unmatched"), "search across either transport retains the entire stock identity");
    const clone1 = {...http, profileId:"clone-one"};
    const clone2 = {...http, profileId:"clone-two"};
    const otherProvider = {...http, provider:"another"};
    ok(groupVoiceLibrary([{...http,voiceId:"unknown"},{...direct,voiceId:"kokoro:unknown"}]).length===2,"unregistered aliases are not guessed");
    ok(groupVoiceLibrary([http,direct,clone1,clone2,otherProvider]).length === 4 && voiceIdentity(clone1) !== voiceIdentity(clone2), "stock duplicates group only within provider/voice identity, distinct clone IDs remain separate");
    ok(lib.entries.filter(e => e.transport === "local-direct").every(e => e.availability === "local-configured" || e.availability === "local-unavailable"), "installed files alone never prove readiness");
    const qwen = lib.entries.filter((e) => e.provider === "qwen3");
    ok(qwen.every((e) => e.gender === "male" || e.gender === "female" || e.gender === "unknown"), "qwen genders derive from the catalog's own labels only");
    ok(qwen.some((e) => e.gender === "male") && qwen.some((e) => e.gender === "female"), "qwen's labeled voices carry their stated presentation");
    // The commercial-note pin — the honesty law.
    for (const meta of TTS_PROVIDERS) {
      const row = lib.entries.find((e) => e.provider === meta.id);
      ok(row !== undefined && row.commercialNote.length > 10, `${meta.id}: carries a recorded commercial note`);
    }
    const unlim = lib.entries.filter((e) => /unlimited/i.test(e.commercialNote));
    ok(unlim.length === 0, "NO provider is described as unlimited (principle 8)");
    const tiers = new Set(lib.entries.map((e) => e.tier));
    ok(tiers.size === 3, "the router's tier vocabulary rides the rows");
  }

  // ------------------------------------------------------------------
  console.log("\nregistry coherence:");
  {
    for (const meta of TTS_PROVIDERS) {
      ok(providerMeta("tts", meta.id) !== undefined, `${meta.id}: the registry lookup resolves`);
    }
    const azure = providerMeta("tts", "azure");
    ok(azure?.defaultBaseUrl.includes("YOUR-REGION"), "azure's default base URL keeps the region placeholder (the adapter refuses until configured)");
    const cf = providerMeta("tts", "cloudflare");
    ok(cf?.defaultBaseUrl.includes("YOUR_ACCOUNT_ID"), "cloudflare's default keeps the account placeholder");
    const piperMeta = providerMeta("tts", "piper");
    ok(piperMeta?.requiresKey === false, "piper is keyless (the self-hosted contract)");
  }

  // ------------------------------------------------------------------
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
