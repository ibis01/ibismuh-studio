#!/usr/bin/env node
/**
 * The NVIDIA provider battery — the pins behind the S-NVIDIA integration
 * (hosted NIM API Catalog as a first-class CHAT provider).
 *
 *   node --import tsx scripts/test-nvidia-provider.mts   (also wired into `npm run check`)
 *
 * The pins:
 *   1. REGISTRY INTEGRITY — nvidia is a chat provider with kind "openai",
 *      the EXACT official base URL (https://integrate.api.nvidia.com/v1),
 *      https keyUrl, an offered-model list, and the mandatory enrichment
 *      (tier + pricing + setup — the provider-registry battery's law).
 *      Capability honesty: nvidia IS registered for asr (the hosted omni
 *      chat model accepts audio over /chat/completions — live-verified
 *      2026-12-05 with a real nvapi- key) and still NOT for tts (the
 *      hosted catalog serves NO text-to-speech — advertising it would be
 *      a lie the runtime cannot keep).
 *   2. THE PRICING SYNC LAW (S95, nvidia leg) — every offered nvidia chat
 *      model prices at a REAL MODEL_PRICES row; unknown nvidia models ride
 *      the conservative FALLBACK (over-reserve, never under). nvidia is a
 *      PAID provider (the $5 door covers it).
 *   3. THE ENV CREDENTIAL FALLBACK — NVIDIA_API_KEY fills the key gap when
 *      no stored credential resolves, a stored/override key always wins,
 *      and the fallback is provider-scoped (zai/openai picks never see it).
 *   4. AUTH + WIRE SHAPE — chatComplete over nvidia hits
 *      https://integrate.api.nvidia.com/v1/chat/completions with a Bearer
 *      nvapi-… header, the resolved model id and the output clamp; the
 *      openai wire response parses.
 *   5. ERROR + RATE-LIMIT HANDLING — a missing key fails fast with a
 *      readable message; a 401 is deterministic (exactly ONE attempt, the
 *      raw key never leaks into the error); a 429 with Retry-After retries
 *      and succeeds (the M4 transport law through the nvidia lane).
 *   6. CAPABILITY MAPPING — vision dispatch rides the OpenAI image_url
 *      shape against the nvidia endpoint (VL models), and visionSupported()
 *      includes nvidia at the source level.
 *   7. THE DIRECTOR DOOR — a saved ai.chat row with provider "nvidia"
 *      reaches llmChat (the Director/planner/QC seam) through the
 *      OpenAI-compatible transport with the official endpoint default,
 *      metered as nvidia; a HALF-configured nvidia pick (no key anywhere)
 *      degrades to the Z.ai gateway — never a broken nvidia request.
 *   8. PROVIDER SWITCHING — saveCapability zai→nvidia→zai round trip:
 *      the nvidia pick persists, the key lands in nvidia's OWN credential
 *      row, and switching away never carries the nvapi key into the old
 *      provider (the S159 no-inherit law, pinned for the new provider).
 *   9. REAL API INTEGRATION — when NVIDIA_API_KEY is present in the
 *      environment, a real chat completion is performed against the live
 *      endpoint. Without credentials the battery prints an honest SKIP
 *      (the integration test is NOT VERIFIED, never silently claimed).
 *
 * Offline by construction: every wire assertion rides net-guard's hermetic
 * test transport seam (__installTestTransport) — the same pattern the S95
 * provider batteries use. Only pin 9 touches the real network, and only
 * when the operator supplied a key.
 */

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Hermetic environment — set BEFORE any src import evaluates (the tenant/
// settings lanes bind the DB client at import; the spend gate reads its env
// switch at module load). A throwaway scratch DB keeps the operator's dev
// database untouched.
const SCRATCH_ROOT=fs.mkdtempSync(path.join(os.tmpdir(),"ibismuh-nvidia-battery-"));
const SCRATCH_DB=path.join(SCRATCH_ROOT,"fixture.db");
process.env.DATABASE_URL = `file:${SCRATCH_DB}`;
// The battery's synthetic fixtures — assembled at runtime (the S116/B4 law:
// no secret-shaped LITERAL ever rides a commit; the shapes arrive at runtime
// byte-identical to the old literals, so every pin below still exercises the
// exact nvapi- form it exists to pin). Values are throwaway per-run strings
// against fetch fakes — never real credentials.
const FIXTURE_HERMETIC = ["nvidia", "battery-secret-0123456789"].join("-");
const FIXTURE_FALLBACK = ["nvapi", "env", "secret", "0123456789"].join("-");
const FIXTURE_OVERRIDE = ["nvapi", "user-key"].join("-");
const FIXTURE_WIRE = ["nvapi", "battery", "key", "0123456789", "abcdef"].join("-");
const FIXTURE_DIRECTOR = ["nvapi", "env-director"].join("-");
const FIXTURE_SWITCH = ["nvapi", "switch-key"].join("-");
const FIXTURE_BEARER_HEADER = `Bearer ${FIXTURE_WIRE}`;
process.env.IBISMUH_STUDIO_AUTH_SECRET ||= FIXTURE_HERMETIC;
process.env.IBISMUH_STUDIO_ENCRYPTION_KEY ||=
  "a".repeat(64); // 64 hex chars — the save pre-flight's own bar
// The $5 door stays OFF for the offline wire pins (the same documented
// probe posture test-billing documents); gate membership itself is pinned
// pure in pin 2 via isPaidProvider("nvidia").
process.env.IBISMUH_STUDIO_SPEND_GATE = "0";

const LIVE=process.env.IBISMUH_STUDIO_LIVE_NVIDIA==="1";
const REAL_KEY=LIVE?(process.env.NVIDIA_API_KEY??"").trim():""; // only explicit live probe reads the real key
if(!LIVE)delete process.env.NVIDIA_API_KEY;

let failed = false;
function ok(cond: unknown, msg: string): asserts cond {
  if (cond) {
    console.log(`  ✓ ${msg}`);
  } else {
    failed = true;
    console.error(`  ✗ ${msg}`);
  }
}
function eq<T>(a: T, b: T, msg: string): void {
  try {
    assert.deepStrictEqual(a, b);
    console.log(`  ✓ ${msg}`);
  } catch (err) {
    failed = true;
    console.error(`  ✗ ${msg}\n    ${err instanceof Error ? err.message : String(err)}`);
  }
}
async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  console.log(`\n◆ ${name}`);
  try {
    await fn();
  } catch (err) {
    failed = true;
    console.error(`  ✗ UNCAUGHT: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// Push the scratch schema before the src imports bind the DB client.
assert.equal(fs.existsSync(SCRATCH_DB),false,"Fresh disposable database only");
execFileSync(process.execPath, ["node_modules/prisma/build/index.js","db","push","--schema","prisma/schema.sqlite.prisma"], {
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, DATABASE_URL: `file:${SCRATCH_DB}` },
});

// ---------- hermetic transport seam (the S95 withFetchStub pattern) ----------
const calls: Array<{ url: string; method?: string; headers: Record<string, string>; body: string }> = [];
async function withTransportStub(
  handler: (url: string, init: RequestInit) => Response | Promise<Response>,
  fn: () => Promise<void>,
): Promise<void> {
  calls.length = 0;
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: RequestInfo | URL, init: RequestInit = {}) => {
    return handler(String(url), init);
  }) as typeof fetch;
  const { __installTestTransport } = await import("../src/lib/ibismuh/net-guard.ts");
  __installTestTransport(async (url, init) => {
    calls.push({
      url: String(url),
      method: init?.method,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? init.body : "",
    });
    return handler(String(url), (init ?? {}) as RequestInit);
  });
  try {
    await fn();
  } finally {
    globalThis.fetch = real;
    __installTestTransport(null);
  }
}
const JSON_RES = (obj: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

// ===========================================================================
console.log("\n◆◆ S-NVIDIA — the NVIDIA provider battery");
console.log(`  scratch DB: ${SCRATCH_DB}`);
console.log(`  real API key in this environment: ${REAL_KEY ? "yes (pin 9 will run)" : "no (pin 9 will SKIP — honest NOT VERIFIED)"}`);

// ---------- 1. registry integrity ----------
await test("1. REGISTRY: nvidia is a first-class chat provider with the official endpoint", async () => {
  const reg = await import("../src/lib/ibismuh/providers/registry.ts");
  const meta = reg.PROVIDERS_BY_CAPABILITY.chat.find((p) => p.id === "nvidia");
  ok(meta, "the chat registry has an nvidia row");
  eq(meta?.kind, "openai", "kind \"openai\" — the NIM catalog speaks /chat/completions");
  eq(
    meta?.defaultBaseUrl,
    "https://integrate.api.nvidia.com/v1",
    "defaultBaseUrl is the EXACT official endpoint",
  );
  ok((meta?.keyUrl ?? "").startsWith("https://"), "keyUrl is https (the battery's keyUrl law)");
  ok((meta?.models ?? []).length >= 5, `an offered-model list exists (${meta?.models.length} models)`);
  ok(meta?.models.every((m) => m.id.includes("/")), "every model id is the catalog's vendor-qualified form");
  const enriched = meta as typeof meta & { tier?: string; pricing?: string; setup?: { steps: string[] } };
  ok(Boolean(enriched.tier) && Boolean(enriched.pricing), "tier + pricing enrichment present (no blank setup panel)");
  ok((enriched.setup?.steps.length ?? 0) >= 2, "the setup panel carries real steps");
  ok(
    enriched.setup?.steps.some((s) => s.includes("NVIDIA_API_KEY")),
    "the setup names the operator env-var path",
  );
  // Capability honesty — advertise exactly what the hosted catalog serves.
  eq(
    reg.PROVIDERS_BY_CAPABILITY.tts.some((p) => p.id === "nvidia"),
    false,
    "nvidia is NOT registered for tts (hosted catalog has no text-to-speech — verified 2026-12-05)",
  );
  const asrNvidia = reg.PROVIDERS_BY_CAPABILITY.asr.find(
    (p) => p.id === "nvidia",
  );
  ok(
    asrNvidia,
    "nvidia IS registered for asr (the omni chat model transcribes audio over /chat/completions — live-verified 2026-12-05)",
  );
  eq(
    asrNvidia?.defaultBaseUrl,
    "https://integrate.api.nvidia.com/v1",
    "the asr row targets the official endpoint",
  );
  ok(
    (asrNvidia?.models ?? []).some((m) =>
      m.id.includes("omni"),
    ),
    "the asr row offers the omni audio-understanding model",
  );
  // The image/video rows (the earlier NVIDIA integration) stay intact.
  eq(
    reg.PROVIDERS_BY_CAPABILITY.image.some((p) => p.id === "nvidia"),
    true,
    "the existing image row survives (no disruption of the earlier integration)",
  );
  eq(
    reg.PROVIDERS_BY_CAPABILITY.video.some((p) => p.id === "nvidia"),
    true,
    "the existing video row survives",
  );
});

// ---------- 2. pricing sync law (nvidia leg) ----------
await test("2. PRICING SYNC: every offered nvidia chat model prices at a real row; the gate covers nvidia", async () => {
  const reg = await import("../src/lib/ibismuh/providers/registry.ts");
  const spend = await import("../src/lib/ibismuh/spend.ts");
  ok(spend.isPaidProvider("nvidia"), "nvidia is a PAID provider (the $5 door covers its dispatches)");
  const meta = reg.PROVIDERS_BY_CAPABILITY.chat.find((p) => p.id === "nvidia");
  const unpriced = (meta?.models ?? []).filter((m) => !spend.modelPriced(m.id));
  eq(unpriced, [], "every offered model has a MODEL_PRICES row (the S95 law, nvidia leg)");
  // The conservative direction: the fallback over-reserves vs the cheapest real row.
  const cheapest = Math.min(
    ...(meta?.models ?? []).map((m) => spend.priceForModel(m.id).in),
  );
  ok(
    spend.priceForModel("nvidia/unreleased-future-model").in > cheapest,
    "an unknown nvidia model rides the FALLBACK above every real row (over-reserve only)",
  );
});

// ---------- 3. env credential fallback ----------
await test("3. ENV FALLBACK: NVIDIA_API_KEY fills the gap; stored/override keys win; provider-scoped", async () => {
  const settings = await import("../src/lib/ibismuh/providers/settings.ts");
  const old = process.env.NVIDIA_API_KEY;
  try {
    // (a) no stored key (ctx-less read degrades cleanly) + env set → env key resolves.
    process.env.NVIDIA_API_KEY = FIXTURE_FALLBACK;
    const a = await settings.getCapability("chat", { provider: "nvidia", model: "nvidia/nemotron-3.5-lightning-30b-a3b" });
    eq(a.apiKey, FIXTURE_FALLBACK, "the env var resolves as the key when nothing else exists");

    // (b) an override key ALWAYS wins over the env fallback.
    const b = await settings.getCapability("chat", { provider: "nvidia", apiKey: FIXTURE_OVERRIDE });
    eq(b.apiKey, FIXTURE_OVERRIDE, "a stored/override key outranks the env var (the precedence law)");

    // (c) env unset + nvidia → no key, no crash (the UI asks for one).
    delete process.env.NVIDIA_API_KEY;
    const c = await settings.getCapability("chat", { provider: "nvidia" });
    eq(c.apiKey ?? "", "", "no env var → no key (honest needs-a-key, never a phantom credential)");

    // (d) provider-scoped: other providers never see the env value.
    process.env.NVIDIA_API_KEY = FIXTURE_FALLBACK;
    const d = await settings.getCapability("chat", { provider: "openai", apiKey: "" });
    ok(d.apiKey !== FIXTURE_FALLBACK, "an openai pick never inherits the nvidia env key");
    const e = await settings.getCapability("chat", { provider: "zai" });
    ok(e.apiKey !== FIXTURE_FALLBACK, "the zai default never inherits the nvidia env key");
  } finally {
    if (old === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = old;
  }
});

// ---------- 4. auth + wire shape ----------
await test("4. AUTH + WIRE: chatComplete rides the official endpoint with a Bearer nvapi key", async () => {
  const { chatComplete } = await import("../src/lib/ibismuh/providers/chat.ts");
  const overrides = {
    provider: "nvidia",
    model: "nvidia/nemotron-3.5-lightning-30b-a3b",
    apiKey: FIXTURE_WIRE,
  };
  await withTransportStub(
    () =>
      JSON_RES({
        choices: [{ message: { content: "ok" } }],
        usage: { prompt_tokens: 12, completion_tokens: 1 },
      }),
    async () => {
      const out = await chatComplete({ system: "sys", user: "usr" }, overrides);
      eq(out, "ok", "the openai wire response parses");
      eq(calls.length, 1, "exactly one wire call (gate off, no retry needed)");
      eq(
        calls[0].url,
        "https://integrate.api.nvidia.com/v1/chat/completions",
        "the EXACT official endpoint + /chat/completions",
      );
      eq(calls[0].headers.Authorization, FIXTURE_BEARER_HEADER, "Bearer auth carries the nvapi key");
      const body = JSON.parse(calls[0].body) as { model: string; max_tokens: number };
      eq(body.model, "nvidia/nemotron-3.5-lightning-30b-a3b", "the resolved model id rides verbatim (catalog-exact)");
      ok(body.max_tokens > 0 && body.max_tokens <= 8192, "the output clamp applies (the spend law's bound)");
    },
  );
  // Blank model (a saved row with no model pinned) → the registry's first
  // offered id (model selection default).
  await withTransportStub(
    () => JSON_RES({ choices: [{ message: { content: "ok" } }] }),
    async () => {
      await chatComplete(
        { system: "s", user: "u" },
        { provider: "nvidia", model: "", apiKey: FIXTURE_WIRE },
      );
      const body = JSON.parse(calls[0].body) as { model: string };
      eq(body.model, "nvidia/nemotron-3.5-lightning-30b-a3b", "blank model resolves to the registry default");
    },
  );
});

// ---------- 5. error + rate-limit handling ----------
await test("5. ERRORS: missing key fails fast; 401 is deterministic and never leaks the key; 429 honors Retry-After", async () => {
  const { chatComplete } = await import("../src/lib/ibismuh/providers/chat.ts");
  // (a) missing key → readable error BEFORE any wire call.
  const old = process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_API_KEY;
  try {
    await withTransportStub(
      () => JSON_RES({ choices: [] }),
      async () => {
        let msg = "";
        try {
          await chatComplete({ system: "s", user: "u" }, { provider: "nvidia", apiKey: "" });
        } catch (err) {
          msg = err instanceof Error ? err.message : String(err);
        }
        ok(/NVIDIA/i.test(msg) && /key/i.test(msg), `readable needs-a-key error ("${msg.slice(0, 80)}")`);
        eq(calls.length, 0, "no wire call without a key (fail before dispatch)");
      },
    );
  } finally {
    if (old === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = old;
  }
  // (b) 401 → deterministic: exactly ONE attempt, key never in the message.
  //     The stub body deliberately ECHOES the key — a provider that reflects
  //     your credential back must still produce a leak-free error (the
  //     redaction net's whole point; the nvapi- rule is pinned separately).
  await withTransportStub(
    () => JSON_RES({ error: { message: `bad credential ${FIXTURE_WIRE}` } }, 401),
    async () => {
      let msg = "";
      try {
        await chatComplete({ system: "s", user: "u" }, { provider: "nvidia", apiKey: FIXTURE_WIRE });
      } catch (err) {
        msg = err instanceof Error ? err.message : String(err);
      }
      eq(calls.length, 1, "a 401 never retries (deterministic failure — the M4 law)");
      ok(/HTTP 401/.test(msg), `the error names the status ("${msg.slice(0, 90)}")`);
      ok(!msg.includes(FIXTURE_WIRE), "the raw key NEVER leaks into the error (redaction law)");
    },
  );
  // (c) the redaction net knows the nvapi- shape outright (S-NVIDIA hardening).
  const { redactText } = await import("../src/lib/ibismuh/redact.ts");
  eq(
    redactText("auth failed for nvapi-AbC123xyz456secret"),
    "auth failed for <nvidia-key>",
    "redactText scrubs nvapi- keys by shape (not by luck)",
  );
  // (c) 429 with Retry-After → retried, then success.
  let attempts429 = 0;
  const t0 = Date.now();
  await withTransportStub(
    () => {
      attempts429 += 1;
      if (attempts429 === 1)
        return JSON_RES({ error: "rate limited" }, 429, { "retry-after": "1" });
      return JSON_RES({ choices: [{ message: { content: "after backoff" } }] });
    },
    async () => {
      const out = await chatComplete(
        { system: "s", user: "u" },
        { provider: "nvidia", apiKey: FIXTURE_WIRE },
      );
      eq(out, "after backoff", "the retry lands after the rate-limit window");
      eq(attempts429, 2, "429 → exactly one retry attempt");
      ok(Date.now() - t0 >= 900, "the Retry-After window is honored (bounded 1s here)");
    },
  );
});

// ---------- 6. capability mapping: vision ----------
await test("6. VISION: nvidia VL models ride the OpenAI image_url shape; visionSupported includes nvidia", async () => {
  const { visionComplete } = await import("../src/lib/ibismuh/providers/vision.ts");
  await withTransportStub(
    () => JSON_RES({ choices: [{ message: { content: "saw image" } }] }),
    async () => {
      const out = await visionComplete(
        { system: "sys", user: "usr", imagePngBase64: "QUJD" },
        { provider: "nvidia", model: "nvidia/nemotron-3.5-super-vl-120b-a12b", apiKey: FIXTURE_WIRE },
      );
      eq(out, "saw image", "the vision answer parses");
      eq(
        calls[0].url,
        "https://integrate.api.nvidia.com/v1/chat/completions",
        "vision rides the nvidia endpoint (meta fallback, not openai's)",
      );
      const body = JSON.parse(calls[0].body) as {
        model: string;
        messages: { role: string; content: unknown }[];
      };
      eq(body.model, "nvidia/nemotron-3.5-super-vl-120b-a12b", "the VL model id rides verbatim");
      const parts = body.messages[1].content as { type: string }[];
      ok(Array.isArray(parts) && parts.some((p) => p.type === "image_url"), "the multimodal image_url part is present");
      // The source-level allowlist names nvidia (read the module text — the
      // predicate itself reads saved settings and stays a thin wrapper).
      const src = fs.readFileSync(
        path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "src/lib/ibismuh/providers/vision.ts"),
        "utf8",
      );
      ok(src.includes('providerRouteAvailable("vision",config.provider)'), "visionSupported() uses the same exact lifecycle map as dispatch");
    },
  );
});

// ---------- DB seed helper (UserSetting/ProviderCredential FK onto real rows) ----------
async function seedIdentity(tag: string): Promise<{ userId: string; organizationId: string }> {
  const { rawDatabase } = await import("../src/lib/ibismuh/raw-db/system.ts");
  const org = await rawDatabase.organization.create({
    data: { name: `S-NVIDIA ${tag}`, slug: `s-nvidia-${tag}-${Date.now()}` },
  });
  const user = await rawDatabase.user.create({
    data: {
      email: `s-nvidia-${tag}-${Date.now()}@battery.invalid`,
      passwordHash: "pbkdf2$1$c2FsdA$aGFzaA", // never used — battery account
      name: `S-NVIDIA ${tag}`,
    },
  });
  return { userId: user.id, organizationId: org.id };
}

// ---------- 7. the Director door ----------
await test("7. DIRECTOR DOOR: a saved nvidia pick reaches llmChat; half-configured degrades to Z.ai", async () => {
  const { withCtx } = await import("../src/lib/ibismuh/tenant.ts");
  const { setUserSetting } = await import("../src/lib/ibismuh/settings.ts");
  const { llmChat, invalidateLLMSettings } = await import("../src/lib/ibismuh/llm.ts");
  const ids = await seedIdentity("director");
  const old = process.env.NVIDIA_API_KEY;
  try {
    // (a) fully configured via the env credential → the OpenAI-compatible transport.
    process.env.NVIDIA_API_KEY = FIXTURE_DIRECTOR;
    await withCtx({ userId: ids.userId, organizationId: ids.organizationId, role: "owner" } as never, async () => {
      await setUserSetting(
        "ai.chat",
        JSON.stringify({ provider: "nvidia", model: "nvidia/nemotron-3-ultra-550b-a55b" }),
      );
      invalidateLLMSettings();
      await withTransportStub(
        () => JSON_RES({ choices: [{ message: { content: "plan" } }] }),
        async () => {
          const out = await llmChat({ messages: [{ role: "user", content: "plan a video" }] });
          eq(out.choices[0]?.message?.content, "plan", "the Director door answers through nvidia");
          eq(
            calls[0].url,
            "https://integrate.api.nvidia.com/v1/chat/completions",
            "the Director's request hits the official endpoint (registry-default base URL fallback)",
          );
          eq(calls[0].headers.Authorization, `Bearer ${FIXTURE_DIRECTOR}`, "the env credential rides the Director lane");
          const body = JSON.parse(calls[0].body) as { model: string };
          eq(body.model, "nvidia/nemotron-3-ultra-550b-a55b", "the pinned model rides to the Director pass");
        },
      );

      // (b) HALF-configured (env unset, no stored credential) → degrade to the
      // Z.ai gateway. Honest degradation: NO request may reach the nvidia host.
      delete process.env.NVIDIA_API_KEY;
      invalidateLLMSettings();
      await withTransportStub(
        () => JSON_RES({ choices: [{ message: { content: "gateway" } }] }),
        async () => {
          try {
            await llmChat({ messages: [{ role: "user", content: "plan a video" }] });
            // The gateway may answer (the SDK rides globalThis.fetch → stub) or
            // fail on missing config — BOTH are acceptable; what must NEVER
            // happen is an nvidia-host request.
          } catch {
            /* the honest needs-config failure */
          }
          const nvidiaCalls = calls.filter((c) => c.url.includes("integrate.api.nvidia.com"));
          eq(nvidiaCalls.length, 0, "a half-configured nvidia pick NEVER sends a broken nvidia request");
        },
      );
      await setUserSetting("ai.chat", JSON.stringify({ provider: "zai", model: "" }));
      invalidateLLMSettings();
    });
  } finally {
    if (old === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = old;
  }
});

// ---------- 8. provider switching ----------
await test("8. PROVIDER SWITCHING: zai→nvidia→zai round trip; the nvapi key never inherits across providers", async () => {
  const { withCtx } = await import("../src/lib/ibismuh/tenant.ts");
  const { saveCapability, getCapability } = await import("../src/lib/ibismuh/providers/settings.ts");
  const ids = await seedIdentity("switch");
  const old = process.env.NVIDIA_API_KEY;
  delete process.env.NVIDIA_API_KEY; // keep the switching pins credential-pure
  try {
    await withCtx({ userId: ids.userId, organizationId: ids.organizationId, role: "owner" } as never, async () => {
      // zai → nvidia (with a key)
      await saveCapability("chat", {
        provider: "nvidia",
        model: "z-ai/glm-5.3-flash",
        apiKey: FIXTURE_SWITCH,
      });
      const nv = await getCapability("chat");
      eq(nv.provider, "nvidia", "the switch persists");
      eq(nv.model, "z-ai/glm-5.3-flash", "the model persists");
      eq(nv.apiKey, FIXTURE_SWITCH, "the key lands in nvidia's OWN credential row");
      eq(nv.baseUrl ?? "", "", "no baseUrl stored → the adapter's registry default applies at dispatch");
      // nvidia → zai with a BLANK key field (the UI's keep-nothing path)
      await saveCapability("chat", { provider: "zai", apiKey: "" });
      const z = await getCapability("chat");
      eq(z.provider, "zai", "the switch back persists");
      ok(z.apiKey !== FIXTURE_SWITCH, "the nvapi key NEVER rides into the zai row (S159 no-inherit)");
      // And back once more — the saved nvidia credential is restored, not lost.
      await saveCapability("chat", { provider: "nvidia" });
      const back = await getCapability("chat");
      eq(back.apiKey, FIXTURE_SWITCH, "A→B→A restores nvidia's saved key (the badge law)");
    });
  } finally {
    if (old === undefined) delete process.env.NVIDIA_API_KEY;
    else process.env.NVIDIA_API_KEY = old;
  }
});

await test("Provider tests isolate credentials and models across every registry entry", async () => {
  const { withCtx } = await import("../src/lib/ibismuh/tenant.ts");
  const { saveCapability, getCapability } = await import("../src/lib/ibismuh/providers/settings.ts");
  const { PROVIDERS_BY_CAPABILITY } = await import("../src/lib/ibismuh/providers/registry.ts");
  const ids = await seedIdentity("isolation");
  await withCtx({ ...ids, role: "owner" } as never, async () => {
    for (const task of ["chat", "tts", "asr", "image", "video"] as const) {
      await saveCapability(task, {
        provider: "zai", apiKey: FIXTURE_SWITCH, baseUrl: "https://fixture.invalid",
        model: "saved-model", visionModel: "saved-vision",
      });
      for (const target of PROVIDERS_BY_CAPABILITY[task]) {
        const cfg = await getCapability(task, { provider: target.id });
        const same = target.id === "zai";
        eq(cfg.apiKey === FIXTURE_SWITCH, same, task + " key isolation for " + target.id);
        eq(cfg.model, same ? "saved-model" : "", task + " model isolation for " + target.id);
        eq(cfg.baseUrl ?? "", same ? "https://fixture.invalid" : "", task + " endpoint " + target.id);
      }
      const {selectionLifecycle}=await import("../src/lib/ibismuh/providers/lifecycle.ts");
      const alternative = PROVIDERS_BY_CAPABILITY[task].find(p => p.id !== "zai"&&selectionLifecycle(task,{provider:p.id,model:""}).state!=="unavailable");
      if (!alternative) throw new Error("Missing alternative provider for " + task);
      const changed = await saveCapability(task, { provider: alternative.id });
      eq(changed.model, "", "switch drops old model");
      eq(changed.baseUrl ?? "", "", "switch drops old URL");
      const restored = await getCapability(task, { provider: "zai" });
      eq(restored.apiKey, FIXTURE_SWITCH, "test retrieves target's own key");
    }
  });
});

// ---------- 9. real API integration (credentials-conditional) ----------
await test("9. REAL API: a live chat completion when NVIDIA_API_KEY exists (honest skip otherwise)", async () => {
  const key=REAL_KEY;
  if (!LIVE||!key) {
    console.log("  ⚠ SKIP — no explicit approved live NVIDIA run. The real-API");
    console.log("    integration test is NOT VERIFIED here (never silently claimed).");
    console.log("    Explicit operator-approved live flag and key required to exercise the live endpoint.");
    return;
  }
  const res = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: "nvidia/nemotron-3.5-lightning-30b-a3b",
      messages: [{ role: "user", content: "Reply with exactly: ok" }],
      // Belt and braces against the reasoning starvation flake: the current
      // nemotron generation REASONS by default, so the pin DISABLES thinking
      // (chat_template_kwargs) to exercise the CONTENT path it exists to
      // pin, AND the 16→512 cap keeps the answer landing even if the model
      // default ever flips (reasoning_content consumed the budget and
      // content returned null — live-verified 2026-12-05).
      chat_template_kwargs: { thinking: false },
      max_tokens: 512,
    }),
  });
  ok(res.ok, `the live endpoint accepted the dispatch (HTTP ${res.status})`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  ok(typeof body.choices?.[0]?.message?.content === "string", "the live answer parses on the openai wire shape");
});

// ---------- 10. live catalog probe (network-optional) ----------
await test("10. CATALOG REACHABILITY: integrate.api.nvidia.com serves /v1/models (soft probe)", async () => {
  if(!LIVE){console.log("  ⚠ SKIP — no explicit approved live probe; offline catalog not live verified.");return;}
  try {
    const res = await fetch("https://integrate.api.nvidia.com/v1/models", {
      signal: AbortSignal.timeout(15_000),
    });
    ok(res.ok, `the official endpoint is reachable (HTTP ${res.status})`);
    const body = (await res.json()) as { data?: { id: string }[] };
    const ids = (body.data ?? []).map((m) => m.id);
    const offered = [
      "nvidia/nemotron-3.5-lightning-30b-a3b",
      "nvidia/nemotron-3-ultra-550b-a55b",
      "nvidia/nemotron-3.5-super-vl-120b-a12b",
      "z-ai/glm-5.3-flash",
      "google/gemma-3-12b-it",
    ];
    const missing = offered.filter((id) => !ids.includes(id));
    eq(
      missing,
      [],
      missing.length
        ? `registry offers ids the live catalog does NOT list: ${missing.join(", ")} — reconcile the registry`
        : "every pinned registry id exists in the LIVE catalog (exact-identifier law)",
    );
  } catch (err) {
    console.log(
      `  ⚠ SKIP — the live catalog is unreachable from this environment (${err instanceof Error ? err.message : String(err)}); the exact-identifier law was verified at integration time (2026-12-04 UTC) and re-probes on the next battery run with network access.`,
    );
  }
});

// ---------- 11. the image body shapes (the 422 pin) ----------
await test("11. IMAGE BODIES: FLUX.1 never sends seed; klein honors it; sizes snap to the legal set", async () => {
  const { buildNvidiaImageBody } = await import(
    "../src/lib/ibismuh/providers/image.ts"
  );
  // flux.1-dev — the EXACT 422 the user hit: body.seed was extra_forbidden.
  const dev = buildNvidiaImageBody(
    "black-forest-labs/flux.1-dev",
    { prompt: "p", seed: 42 },
    1344,
    768,
  );
  ok(!("seed" in dev), "flux.1-dev NEVER sends body.seed (the 422 extra_forbidden fix)");
  eq(dev.mode, "base", "flux.1-dev keeps the guided mode");
  eq(dev.cfg_scale, 7, "flux.1-dev keeps cfg_scale");
  eq(dev.width, 1344, "legal landscape width rides verbatim");
  eq(dev.height, 768, "legal landscape height rides verbatim");
  // Portrait 1024x1792 snaps 1792 → 1344 (1792 was illegal — another 422).
  const portrait = buildNvidiaImageBody(
    "black-forest-labs/flux.1-dev",
    { prompt: "p" },
    1024,
    1792,
  );
  eq(portrait.height, 1344, "illegal height snaps into the FLUX size set");
  // schnell — minimal body, 4 steps, no cfg_scale (schema demands ≤0).
  const schnell = buildNvidiaImageBody(
    "black-forest-labs/flux.1-schnell",
    { prompt: "p", seed: 7 },
    512,
    512,
  );
  ok(!("seed" in schnell), "schnell drops seed");
  ok(!("cfg_scale" in schnell), "schnell omits cfg_scale (schema demands ≤0)");
  eq(schnell.steps, 4, "schnell rides the 4-step distilled schedule");
  eq(schnell.width, 768, "512 snaps up to the nearest legal size");
  // klein — the only seed-honoring NVIDIA image model.
  const klein = buildNvidiaImageBody(
    "black-forest-labs/flux.2-klein-4b",
    { prompt: "p", seed: 42 },
    1344,
    768,
  );
  eq(klein.seed, 42, "klein HONORS the per-character seed pin");
  eq(klein.mode, "Image Generation", "klein rides its required mode");
});

// ---------- 12. the ASR wire shape (audio over chat) ----------
await test("12. ASR WIRE: nvidia transcription rides chat/completions with an input_audio part", async () => {
  const { asrTranscribe } = await import(
    "../src/lib/ibismuh/providers/asr.ts"
  );
  const { withCtx } = await import("../src/lib/ibismuh/tenant.ts");
  const { saveCapability } = await import(
    "../src/lib/ibismuh/providers/settings.ts"
  );
  // S121 — asr FOLLOWS tts until an ai.asr row is saved. Save the row (the
  // documented one-way-out) exactly like the operator's settings write does,
  // so the capability resolves to nvidia for every call below.
  const ids = await seedIdentity("asr");
  const wav = Buffer.alloc(2048, 1); // a small fake WAV — the stub never decodes
  await withCtx(
    { userId: ids.userId, organizationId: ids.organizationId, role: "owner" } as never,
    async () => {
      await saveCapability("asr", { provider: "nvidia" });
      await withTransportStub(
        () => JSON_RES({ choices: [{ message: { content: "hello world" } }] }),
        async () => {
          const out = await asrTranscribe(wav, { apiKey: FIXTURE_WIRE });
          eq(out, "hello world", "the transcript parses from the chat answer");
          eq(
            calls[0].url,
            "https://integrate.api.nvidia.com/v1/chat/completions",
            "the transcription hits the official chat endpoint",
          );
          const body = JSON.parse(calls[0].body) as {
            model: string;
            messages: { content: { type: string }[] }[];
          };
          eq(
            body.model,
            "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
            "the omni model id rides verbatim",
          );
          const parts = body.messages[0].content;
          ok(
            parts.some((p) => p.type === "input_audio"),
            "the input_audio content part is present",
          );
        },
      );
      // Missing key → fail fast BEFORE the wire call (the same law as chat).
      // The env fallback (pin 3's law) must be out of the picture for this
      // pin — clear it, and restore whatever the environment carried.
      const envKey = process.env.NVIDIA_API_KEY;
      delete process.env.NVIDIA_API_KEY;
      try {
        await withTransportStub(
          () => JSON_RES({ choices: [] }),
          async () => {
            let msg = "";
            try {
              await asrTranscribe(wav, { apiKey: "" });
            } catch (err) {
              msg = err instanceof Error ? err.message : String(err);
            }
            ok(/NVIDIA/i.test(msg) && /key/i.test(msg), "readable needs-a-key error");
            eq(calls.length, 0, "no wire call without a key");
          },
        );
      } finally {
        if (envKey !== undefined) process.env.NVIDIA_API_KEY = envKey;
      }
    },
  );
});

// ---------- 13. the NVCF transient-10404 retry (the Artwork 404 law) ----------
// Live-observed 2026-12-05: the routing mesh INSTANTLY answers 404
// {"code":"10404","message":"No route for that URI!"} while a function
// version is redeployed/cold-routed — a routing window, not a dead route.
// The shared transport treats every 404 as deterministic; the image lane
// carries its own narrow retry for THIS shape only, then a readable
// verdict. A NON-10404 404 keeps the deterministic law (exactly one call).
await test("13. NVCF 10404: the transient routing window retries ×3; a real 404 stays one-shot", async () => {
  const { imageGenerate } = await import(
    "../src/lib/ibismuh/providers/image.ts"
  );
  const { withCtx } = await import("../src/lib/ibismuh/tenant.ts");
  const { saveCapability } = await import(
    "../src/lib/ibismuh/providers/settings.ts"
  );
  const ids = await seedIdentity("image");
  // >1KB decoded so the decoder's floor accepts the stub payload.
  const png = Buffer.alloc(2048, 7).toString("base64");
  const NVCF_404 = () =>
    JSON_RES(
      {
        success: false,
        errors: [{ code: "10404", message: "No route for that URI!" }],
        messages: [],
        result: null,
      },
      404,
    );
  const overrides = { apiKey: FIXTURE_WIRE };
  await withCtx(
    { userId: ids.userId, organizationId: ids.organizationId, role: "owner" } as never,
    async () => {
      await saveCapability("image", { provider: "nvidia" });

      // (a) two routing-window 404s, then success → resolved, 3 attempts.
      let window404s = 0;
      const buf = await withTransportStub(
        () => {
          window404s += 1;
          return window404s <= 2 ? NVCF_404() : JSON_RES({ image: png });
        },
        async () => {
          const out = await imageGenerate(
            { prompt: "p", size: "1024x1024" },
            overrides,
          );
          eq(out.length, 2048, "the image resolves through the routing window");
          eq(calls.length, 3, "two transient 10404s then one success = 3 attempts");
          eq(
            calls[0].url,
            "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux.1-dev",
            "the official genai route rides verbatim",
          );
        },
      );
      ok(buf !== null, "the lane survives the window");

      // (b) three routing-window 404s → readable final verdict, 3 attempts.
      await withTransportStub(NVCF_404, async () => {
        let msg = "";
        try {
          await imageGenerate({ prompt: "p", size: "1024x1024" }, overrides);
        } catch (err) {
          msg = err instanceof Error ? err.message : String(err);
        }
        ok(
          /10404/i.test(msg) && /transient routing window/i.test(msg),
          "exhausted retries speak the readable routing-window verdict",
        );
        eq(calls.length, 3, "exactly three attempts before the verdict");
      });

      // (c) a NON-10404 404 keeps the deterministic law — one call, raw error.
      await withTransportStub(
        () => JSON_RES({ error: "gone for good" }, 404),
        async () => {
          let msg = "";
          try {
            await imageGenerate({ prompt: "p", size: "1024x1024" }, overrides);
          } catch (err) {
            msg = err instanceof Error ? err.message : String(err);
          }
          ok(/gone for good/.test(msg), "a real 404 surfaces raw, no retry");
          eq(calls.length, 1, "deterministic 404s never burn a second attempt");
        },
      );
    },
  );
});

console.log(failed ? "\n✗ S-NVIDIA battery FAILED" : "\n✓ S-NVIDIA battery green");
process.exit(failed ? 1 : 0);
