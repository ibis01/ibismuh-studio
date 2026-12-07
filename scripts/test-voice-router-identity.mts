#!/usr/bin/env node
/**
 * Programme V — the router's voice-identity laws + the executor's gates.
 *
 *   node --import tsx scripts/test-voice-router-identity.mts
 *
 * The task's Section 5, as pins:
 *   - "Never silently replace a selected voice with a different voice":
 *     every plan step carries voiceIdentityPreserved; a foreign provider
 *     only preserves the identity when the live catalog map KNOWS the id,
 *     and an ABSENT map is an honest NOT-guaranteed (false).
 *   - "If a fallback would change the voice identity ... the system must
 *     request user approval": the executor REFUSES with needsVoiceApproval
 *     before any credential read or network call; with the explicit flag
 *     it proceeds; the disclosure records every step.
 *   - the paid-acknowledgement gate re-checked (defense in depth).
 *   - the tier laws stay intact (free mode refuses paid; structural tier
 *     order; Programme V tiers: piper zero, edge/cloudflare free-tier).
 *
 * The executor's SYNTHESIS path (a real step producing audio) needs a
 * tenant context + a reachable provider — the live-service defer gate the
 * S121 battery pinned; the identity/paid gates here run BEFORE any of it,
 * so they pin offline honestly.
 */

import {
  routeVoiceGeneration,
  preservesVoiceIdentity,
  VOICE_TIERS,
  VOICE_ROUTER_VERSION,
} from "../src/lib/ibismuh/voice-router";
import { executeVoicePlan } from "../src/lib/ibismuh/voice-executor";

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

const identity = {
  voiceId: "en-US-AriaNeural",
  voiceProviderId: "edge",
  voicesByProvider: {
    edge: ["en-US-AriaNeural", "en-NG-EzinneNeural"],
    azure: ["en-US-AriaNeural", "en-US-GuyNeural"], // the SAME voice family
    kokoro: ["af_heart"],
  },
};

async function main() {
  console.log("== Programme V — router identity + executor gates ==\n");

  // ------------------------------------------------------------------
  console.log("identity verdicts (pure):");
  {
    ok(preservesVoiceIdentity("edge", identity) === true, "the voice's OWN provider: trivially preserved");
    ok(preservesVoiceIdentity("azure", identity) === true, "a foreign provider whose catalog KNOWS the id: preserved");
    ok(preservesVoiceIdentity("kokoro", identity) === false, "a foreign provider without the id: NOT preserved");
    ok(preservesVoiceIdentity("zai", identity) === false, "an ABSENT catalog map: honestly NOT guaranteed (never assumed)");
    ok(preservesVoiceIdentity("edge", { ...identity, voiceId: undefined }) === true, "no voice requested: a provider-level default, always preserved");
  }

  // ------------------------------------------------------------------
  console.log("\nroute plans carry the verdicts:");
  {
    const verdict = routeVoiceGeneration({
      mode: "standard",
      availableProviderIds: ["edge", "azure", "kokoro", "zai"],
      voiceId: identity.voiceId,
      voiceProviderId: identity.voiceProviderId,
      voicesByProvider: identity.voicesByProvider,
      paidFallbackAcknowledged: false,
    });
    ok(verdict.ok === false, "an unacknowledged paid step refuses (the S176 law stands)");
    if (!verdict.ok) {
      const steps = verdict.wouldUse;
      ok(steps.every((s) => typeof s.voiceIdentityPreserved === "boolean"), "even the refused chain's steps carry identity verdicts");
      const edge = steps.find((s) => s.providerId === "edge");
      const zai = steps.find((s) => s.providerId === "zai");
      ok(edge?.voiceIdentityPreserved === true, "edge's verdict rides the chain");
      ok(zai?.voiceIdentityPreserved === false, "zai's verdict is NOT-preserved (no catalog map)");
    }

    const ok2 = routeVoiceGeneration({
      mode: "standard",
      availableProviderIds: ["edge", "kokoro"],
      voiceId: identity.voiceId,
      voiceProviderId: identity.voiceProviderId,
      voicesByProvider: identity.voicesByProvider,
    });
    ok(ok2.ok === true, "a zero/free chain routes");
    if (ok2.ok) {
      // The tier law puts the ZERO-cost lane first: kokoro is the primary —
      // and its verdict is honestly NOT-preserved (its catalog lacks the id).
      ok(ok2.plan.primary.providerId === "kokoro", "the zero-cost lane leads (the structural tier order)");
      ok(ok2.plan.primary.voiceIdentityPreserved === false, "the primary's identity verdict is honest (kokoro lacks the id)");
      ok(ok2.plan.fallbacks.every((f) => f.providerId === "edge" && f.voiceIdentityPreserved === true), "the edge fallback IS identity-preserving (its catalog knows the id)");
      ok(ok2.plan.version === VOICE_ROUTER_VERSION, `the plan carries the router version (${VOICE_ROUTER_VERSION})`);
    }
  }

  // ------------------------------------------------------------------
  console.log("\ntier laws (Programme V rows):");
  {
    const free = routeVoiceGeneration({
      mode: "free",
      availableProviderIds: ["edge", "kokoro", "piper"],
    });
    ok(free.ok === true, "the free mode routes to zero-cost providers");
    if (free.ok) {
      ok(free.plan.fallbacks.every((f) => f.costClass === "zero"), "no free-mode fallback leaves tier 1");
      ok(free.plan.primary.providerId === "piper" || free.plan.primary.providerId === "kokoro", "the primary is a zero-cost lane");
    }
    ok((VOICE_TIERS.freetier as readonly string[]).includes("edge"), "edge rides free-tier (unofficial — never sold as unlimited)");
    ok((VOICE_TIERS.freetier as readonly string[]).includes("cloudflare"), "cloudflare rides free-tier (Neuron-metered)");
  }

  // ------------------------------------------------------------------
  console.log("\nexecutor gates (offline — the gates run BEFORE any credential read):");
  {
    const plan = routeVoiceGeneration({
      mode: "standard",
      availableProviderIds: ["kokoro"],
    });
    ok(plan.ok === true, "a kokoro-only chain routes");
    if (!plan.ok) process.exit(1);
    const notPreserved = {
      ...plan.plan,
      primary: { ...plan.plan.primary, voiceIdentityPreserved: false },
    };
    const outcome = await executeVoicePlan({
      tts: { input: "hello", voice: "af_heart", speed: 1 },
      plan: notPreserved,
    });
    ok(outcome.ok === false && outcome.needsVoiceApproval === true, "an identity-changing step REFUSES with needsVoiceApproval (never silent)");
    if (!outcome.ok) {
      ok(outcome.disclosure.some((e) => e.phase === "skipped-identity"), "the disclosure records the skipped step");
      ok(/DIFFERENT voice|voice change/.test(outcome.reason), "the refusal names the voice change");
    }

    const paidGate = {
      ...plan.plan,
      primary: { ...plan.plan.primary, requiresAcknowledgement: true },
      paidStepsUnacknowledged: 1,
    };
    const paid = await executeVoicePlan({
      tts: { input: "hello", voice: "af_heart", speed: 1 },
      plan: paidGate,
    });
    ok(paid.ok === false && paid.needsVoiceApproval === false, "the unacknowledged paid gate refuses (defense in depth)");
    ok(paid.ok === false && !paid.needsVoiceApproval, "the paid refusal is NOT a voice-approval case");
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
