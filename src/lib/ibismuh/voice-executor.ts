// Programme V — the voice executor (Section 5): walk a VoiceRoutePlan and
// produce ONE audio buffer with TRANSPARENT fallback behavior.
//
// The laws, as executed (not just declared):
//   - the plan's order is the attempt order; the FIRST success wins;
//   - a step whose voiceIdentityPreserved is FALSE is the user's narrator
//     being REPLACED — the executor refuses with `needsApproval` unless the
//     caller passes fallbackVoiceChangeApproved EXPLICITLY. Silence can
//     never become a substitution (the task's Section 5, as a control flow);
//   - a paid step already gated by the router's paidFallbackAcknowledged;
//     the executor re-checks it (defense in depth);
//   - every step's outcome lands in the disclosure record — the caller
//     shows it, the logs carry it, no fallback is ever invisible;
//   - synthesis rides ttsSynthesize with per-step overrides built from the
//     user's OWN credentials (settings.ts) — never a shared key store.
//
// The budget integration rides aiCall (the same pacing/429/recording lane
// every other TTS call uses).

import { ttsSynthesize, type TtsRequest } from "./providers/tts";
import { getProviderCredential, type CapabilityConfig } from "./providers/settings";
import { TTS_PROVIDERS } from "./providers/registry";
import { aiCall } from "./budget";
import type { VoiceRoutePlan, VoiceRouteStep } from "./voice-router";

export const VOICE_EXECUTOR_VERSION = 1;

export interface VoiceExecutorRequest {
  readonly tts: Omit<TtsRequest, "input"> & { input: string };
  readonly plan: VoiceRoutePlan;
  /** EXPLICIT user approval to let a fallback CHANGE the narrator's
   *  identity. Absent → an identity-changing step is refused with
   *  needsApproval (never executed, never silent). */
  readonly fallbackVoiceChangeApproved?: boolean;
  /** Attempts per step (the aiCall retry lane; default 2 — a fallback
   *  chain that hammers a dead provider for 6 rounds delays every other
   *  step; the ROUTER owns move-on semantics). */
  readonly attemptsPerStep?: number;
  /** Progress observer (the disclosure surface). */
  readonly onStep?: (event: VoiceExecutorStepEvent) => void;
}

export type VoiceExecutorStepEvent =
  | { readonly step: string; readonly phase: "start" }
  | { readonly step: string; readonly phase: "done"; readonly bytes: number }
  | { readonly step: string; readonly phase: "failed"; readonly error: string }
  | { readonly step: string; readonly phase: "skipped-identity"; readonly reason: string };

export type VoiceExecutorOutcome =
  | {
      readonly ok: true;
      readonly audio: Buffer;
      /** The provider that ACTUALLY produced the audio (the disclosure). */
      readonly provider: string;
      /** True when the producing step was NOT identity-preserving (the
       *  user approved the change; the caller must surface it). */
      readonly voiceIdentityChanged: boolean;
      /** The full transparent record: every step, in order, with outcomes. */
      readonly disclosure: readonly VoiceExecutorStepEvent[];
    }
  | {
      readonly ok: false;
      readonly reason: string;
      /** True when the refusal is the identity gate — the caller asks the
       *  user, then re-runs with fallbackVoiceChangeApproved. */
      readonly needsVoiceApproval: boolean;
      readonly disclosure: readonly VoiceExecutorStepEvent[];
    };

/** Build a per-step CapabilityConfig from the user's OWN credentials.
 *  Keyless providers (the registry's requiresKey:false) ride without a
 *  key; everything else needs its saved credential or the step fails
 *  honestly (a missing key is a failed step, not a silent skip). */
async function configForStep(step: VoiceRouteStep): Promise<CapabilityConfig> {
  const provider = step.providerId;
  const meta = TTS_PROVIDERS.find((p) => p.id === provider);
  const config: CapabilityConfig = { provider, baseUrl: "", apiKey: "", model: meta?.models[0]?.id ?? "" };
  // zai rides the gateway default (its credential is the shared Z.ai key —
  // getProviderCredential returns it when saved; absence is fine, the
  // adapter errors honestly).
  const cred = await getProviderCredential("tts", provider).catch(() => null);
  config.apiKey = cred?.apiKey ?? "";
  config.baseUrl = cred?.baseUrl ?? "";
  return config;
}

/** Execute ONE route plan. Never throws — every terminal state is a
 *  structured outcome (a throw from a provider becomes a failed step). */
export async function executeVoicePlan(req: VoiceExecutorRequest): Promise<VoiceExecutorOutcome> {
  const disclosure: VoiceExecutorStepEvent[] = [];
  const steps: VoiceRouteStep[] = [req.plan.primary, ...req.plan.fallbacks];
  const attempts = Math.max(1, req.attemptsPerStep ?? 2);

  for (const step of steps) {
    // The identity gate FIRST — before any credential read or network call.
    // A step that would replace the narrator runs ONLY with explicit
    // approval; otherwise the executor stops and reports WHY, with the
    // steps it did try.
    if (!step.voiceIdentityPreserved && req.fallbackVoiceChangeApproved !== true) {
      const event: VoiceExecutorStepEvent = {
        step: step.providerId,
        phase: "skipped-identity",
        reason:
          "this fallback would speak a DIFFERENT voice than the one selected — approve the voice change to allow it (never a silent substitution)",
      };
      disclosure.push(event);
      req.onStep?.(event);
      return {
        ok: false,
        reason:
          `The ${step.providerId} fallback would change the narrator's voice. ` +
          `Approve the voice change (fallbackVoiceChangeApproved) to allow it, or configure a fallback that carries the same voice.`,
        needsVoiceApproval: true,
        disclosure,
      };
    }
    // The paid gate (defense in depth — the router already refused, but the
    // executor re-checks so a future router regression cannot silently bill).
    if (step.requiresAcknowledgement && req.plan.paidStepsUnacknowledged !== 0) {
      const event: VoiceExecutorStepEvent = {
        step: step.providerId,
        phase: "skipped-identity",
        reason: "unacknowledged paid step — the router's refusal stands",
      };
      disclosure.push(event);
      req.onStep?.(event);
      return {
        ok: false,
        reason: `The chain reaches a paid provider (${step.providerId}) without the caller's acknowledgement — set paidFallbackAcknowledged to run it.`,
        needsVoiceApproval: false,
        disclosure,
      };
    }

    const start: VoiceExecutorStepEvent = { step: step.providerId, phase: "start" };
    disclosure.push(start);
    req.onStep?.(start);

    try {
      const config = await configForStep(step);
      const audio = await aiCall(
        "tts",
        `voice-executor(${step.providerId})`,
        () => ttsSynthesize(req.tts, config),
        { attempts, baseDelayMs: 4000 },
      );
      const done: VoiceExecutorStepEvent = {
        step: step.providerId,
        phase: "done",
        bytes: audio.length,
      };
      disclosure.push(done);
      req.onStep?.(done);
      return {
        ok: true,
        audio,
        provider: step.providerId,
        voiceIdentityChanged: !step.voiceIdentityPreserved,
        disclosure,
      };
    } catch (err) {
      const failed: VoiceExecutorStepEvent = {
        step: step.providerId,
        phase: "failed",
        error: (err instanceof Error ? err.message : String(err)).slice(0, 240),
      };
      disclosure.push(failed);
      req.onStep?.(failed);
      // move to the next step — the transparency record carries the failure
    }
  }

  return {
    ok: false,
    reason: `Every step of the route failed (${steps.map((s) => s.providerId).join(" → ")}). Check the disclosure for each provider's error.`,
    needsVoiceApproval: false,
    disclosure,
  };
}
