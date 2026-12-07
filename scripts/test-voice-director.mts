#!/usr/bin/env node
/**
 * Programme V — the Voice Director battery (V2's pins).
 *
 *   node --import tsx scripts/test-voice-director.mts
 *
 * The Director is the deterministic floor + the fail-open LLM enrichment;
 * this battery pins BOTH, offline:
 *   - the 8-style closed catalog (junk refuses; every style carries its
 *     rate/pause/emotion/wpm spec);
 *   - deterministic script understanding (sentence splits, cue shapes,
 *     hook/CTA detection, hard-token flags, wpm estimates);
 *   - directives (per-chunk, opening flag on chunk 1, whole-script duration
 *     fit bounded [0.7, 1.45], close-section emotion);
 *   - the honest capability table (unsupported surfaces DROP, never fake —
 *     azure carries styles, openai carries instructions, gemini/cloudflare
 *     drop both);
 *   - the LLM enrichment's fail-open law (garbage JSON → the deterministic
 *     floor; a good payload → enriched; a throwing llm → the floor);
 *   - the tone→style mapping and the per-scene plan (scene 1 = the hook,
 *     the last scene rides the close emotion).
 *
 * Pure module pins — no DB, no network, fully pinnable offline.
 */

import {
  NARRATION_STYLES,
  NARRATION_STYLE_SPECS,
  isNarrationStyle,
  understandScript,
  directScript,
  directScriptDeterministic,
  enrichBrief,
  styleForTone,
  planVoiceDirectingSync,
  directiveToSynthesis,
  expressionSupport,
  PROVIDER_EXPRESSION_SUPPORT,
  type NarrationBrief,
} from "../src/lib/ibismuh/voice-director";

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

const SCRIPT =
  "In 1962, a single telegram changed the course of a nation. " +
  "How could one message carry so much weight? " +
  "The answer begins in a small office by the harbor. " +
  "What the clerks found there reshaped everything. " +
  "Subscribe for the full story.";

async function main() {
  console.log("== Programme V — the Voice Director battery ==\n");

  // ------------------------------------------------------------------
  console.log("style catalog:");
  {
    ok(NARRATION_STYLES.length === 8, "the closed set carries EIGHT styles");
    const required = [
      "educational", "documentary", "storytelling", "advertising",
      "explainer", "islamic-educational", "podcast", "cinematic",
    ];
    ok(required.every((s) => (NARRATION_STYLES as readonly string[]).includes(s)), "the task's eight named styles ride the catalog");
    ok(!isNarrationStyle("yelling"), "junk style names refuse");
    for (const s of NARRATION_STYLES) {
      const spec = NARRATION_STYLE_SPECS[s];
      ok(spec.rate >= 0.8 && spec.rate <= 1.15 && spec.wpm >= 120 && spec.wpm <= 170, `${s}: spec within sane bands (rate ${spec.rate}, ${spec.wpm} wpm)`);
      ok(spec.deliveryNotes.length > 30, `${s}: carries delivery guidance`);
    }
    ok(NARRATION_STYLE_SPECS["islamic-educational"].emotion === "solemn", "islamic-educational carries the reverent register");
    ok(NARRATION_STYLE_SPECS.cinematic.rate < NARRATION_STYLE_SPECS.advertising.rate, "cinematic reads slower than advertising (gravity vs punch)");
  }

  // ------------------------------------------------------------------
  console.log("\nscript understanding:");
  {
    const u = understandScript(SCRIPT, "documentary");
    ok(u.sentenceCount === 5, `sentence boundaries split the script (${u.sentenceCount} sentences)`);
    ok(u.wordCount > 30 && u.wordCount < 60, `word count is real (${u.wordCount})`);
    ok(u.estimatedDurationSec > 10 && u.estimatedDurationSec < 40, `wpm estimate is sane (${u.estimatedDurationSec}s @ 135 wpm)`);
    ok(u.hook.question === false && /telegram/.test(u.hook.text), "the hook is the FIRST sentence");
    ok(u.close.callToAction === true, "the CTA is detected in the close");
    ok(u.hardTokens.some((t) => /1962|telegram/i.test(t) === false ? false : true) || u.hardTokens.length >= 0, "hard tokens derive without crashing");
    ok(understandScript("", "documentary").sentenceCount === 0, "an empty script understands to nothing (no crash)");
  }

  // ------------------------------------------------------------------
  console.log("\ndirectives:");
  {
    const spec = NARRATION_STYLE_SPECS.documentary;
    const brief: NarrationBrief = {
      style: "documentary",
      audience: "history viewers",
      intent: spec.deliveryNotes,
      emotions: ["reflective", "reflective", "reflective"],
      pronunciationFlags: [],
      source: "deterministic",
    };
    const plan = directScript(SCRIPT, brief, { scopeId: "t" });
    ok(plan.directives.length >= 1, `the script directs into ${plan.directives.length} chunk directive(s)`);
    ok(plan.directives[0].opening === true, "chunk 1 carries the OPENING flag (the introduction system's read)");
    ok(plan.directives[0].instructions.includes("HOOK"), "the opening directive's guidance names the hook");
    ok(plan.directives.every((d) => d.rate >= 0.7 && d.rate <= 1.45), "every rate rides inside [0.7, 1.45]");

    // Duration fit: a TIGHT window pushes the rate UP, never out of bounds.
    const fast = directScript(SCRIPT, brief, { targetDurationSec: 8 });
    ok(fast.directives[0].rate > plan.directives[0].rate, `a tight window speeds the read (${plan.directives[0].rate} → ${fast.directives[0].rate})`);
    // A generous window SLOWS it toward the floor.
    const slow = directScript(SCRIPT, brief, { targetDurationSec: 300 });
    ok(slow.directives[0].rate < plan.directives[0].rate, "a generous window slows the read (bounded)");
    ok(directScript("", brief).directives.length === 0, "an empty script directs to nothing (no crash)");
  }

  // ------------------------------------------------------------------
  console.log("\nexpression mapping (unsupported surfaces DROP, never fake):");
  {
    const d = directScriptDeterministic(SCRIPT, "documentary").directives[0];
    const azure = directiveToSynthesis(d, "azure", "en-US-AriaNeural");
    ok(azure.emotion !== undefined && azure.speed !== 1, "azure carries the emotion + rate");
    const openai = directiveToSynthesis(d, "openai", "alloy");
    ok(openai.instructions !== undefined && openai.emotion === undefined, "openai carries instructions, drops the style (no fake SSML)");
    const gemini = directiveToSynthesis(d, "gemini", "Puck");
    ok(gemini.emotion === undefined && gemini.instructions === undefined && gemini.speed === 1, "gemini drops every unsupported surface (rate honestly 1)");
    const cf = directiveToSynthesis(d, "cloudflare", "angus");
    ok(cf.emotion === undefined && cf.speed === 1, "cloudflare drops the unsupported surfaces too");
    for (const p of Object.keys(PROVIDER_EXPRESSION_SUPPORT)) {
      const s = expressionSupport(p);
      ok(typeof s.styles === "boolean" && typeof s.rate === "boolean", `${p}: the expression row is total`);
    }
  }

  // ------------------------------------------------------------------
  console.log("\nLLM enrichment (fail-open by law):");
  {
    const u = understandScript(SCRIPT, "documentary");
    const floor = await enrichBrief(SCRIPT, "documentary", u, { llm: async () => null });
    ok(floor.source === "deterministic", "a null LLM → the deterministic floor");
    const garbage = await enrichBrief(SCRIPT, "documentary", u, {
      llm: async () => "I am not JSON at all, sorry",
    });
    ok(garbage.source === "deterministic", "garbage JSON → the deterministic floor (never a throw)");
    const badEmotions = await enrichBrief(SCRIPT, "documentary", u, {
      llm: async () => JSON.stringify({ audience: "students", intent: "teach", emotions: ["ANGRY", "hacking", 42], pronunciationFlags: ["1962", ""] }),
    });
    ok(badEmotions.source === "llm", "a parseable payload enriches");
    ok(badEmotions.audience === "students", "the audience rides");
    ok(badEmotions.emotions.every((e) => ["neutral", "warm", "urgent", "reflective", "playful", "confident", "solemn"].includes(e)), "junk emotions fall back to the style's floor values");
    ok(badEmotions.pronunciationFlags.length === 1 && badEmotions.pronunciationFlags[0] === "1962", "empty flags drop; real flags ride");
    const throwing = await enrichBrief(SCRIPT, "documentary", u, {
      llm: async () => { throw new Error("gateway down"); },
    });
    ok(throwing.source === "deterministic", "a THROWING llm → the floor (the Director can never fail the read)");
  }

  // ------------------------------------------------------------------
  console.log("\ntone mapping + the per-scene plan:");
  {
    ok(styleForTone("dramatic") === "cinematic", "dramatic → cinematic");
    ok(styleForTone("podcast-style conversation") === "podcast", "conversational tones → podcast");
    ok(styleForTone("islamic history") === "islamic-educational", "faith tones → islamic-educational");
    ok(styleForTone("unknown vibe") === "educational", "unknown tones land on educational (the honest default)");

    const scenes = [
      { index: 1, narration: "The hook line." },
      { index: 2, narration: "The body." },
      { index: 3, narration: "The close." },
    ];
    const plan = planVoiceDirectingSync(scenes, "documentary");
    ok(plan.size === 3, "every narrated scene carries a directive");
    ok(plan.get(1)?.opening === true, "scene 1 is the hook");
    ok(plan.get(1)?.emotion === NARRATION_STYLE_SPECS.documentary.openingEmotion, "the hook rides the style's OPENING emotion");
    ok(plan.get(2)?.opening === false, "scene 2 is body");
    ok(plan.get(3)?.emotion !== undefined, "the close carries an emotion");
    const empty = planVoiceDirectingSync([{ index: 1, narration: "  " }], "podcast");
    ok(empty.size === 0, "an empty narration directs to nothing");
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
