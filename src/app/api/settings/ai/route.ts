// Settings → AI Providers: per-capability provider configuration.
//
//   GET  → current config (keys masked) + the provider registry
//   PUT  → save the acting user's shared credentials OR one capability's provider
//   POST → test a capability end-to-end with optional unsaved overrides

import { NextRequest, NextResponse } from "next/server";
import { resetZAIClient } from "@/lib/ibismuh/ai";
import { invalidateLLMSettings } from "@/lib/ibismuh/llm";
import { invalidateZaiClients } from "@/lib/ibismuh/zai-client";
import { keyOptionalFor } from "@/lib/ibismuh/providers/status";
import { createZaiForTest, readZaiCredentials } from "@/lib/ibismuh/zai-config";
import {
  syncZaiConfigFile,
  ZAI_SETTING_KEYS,
} from "@/lib/ibismuh/providers/config";
import { setUserSettings, listProviderCredentials } from "@/lib/ibismuh/settings";
import { requireUser } from "@/lib/ibismuh/tenant";
import {
  getCapability,
  saveCapability,
  publicCapability,
  maskKey,
  readLegacyZai,
  encryptionKeyUsable,
  type CapabilityConfig,
} from "@/lib/ibismuh/providers/settings";
import {
  PROVIDERS_BY_CAPABILITY,
  CAPABILITY_META,
  type CapabilityId,
} from "@/lib/ibismuh/providers/registry";
import {
  DEFAULT_CHAT_MODEL,
  DEFAULT_ZAI_BASE_URL,
} from "@/lib/ibismuh/types";
import { chatComplete } from "@/lib/ibismuh/providers/chat";
import { visionComplete } from "@/lib/ibismuh/providers/vision";
import { asrSupportsWordTimestamps } from "@/lib/ibismuh/providers/asr";
import {
  probeSelfhostHealth,
  ttsSynthesize,
} from "@/lib/ibismuh/providers/tts";
import { imageEdit, imageGenerate } from "@/lib/ibismuh/providers/image";
import { imageTestFreeLane } from "@/lib/ibismuh/providers/registry";
import { errorText } from "@/lib/ibismuh/redact";
import {
  imageToVideo,
  normalizeMagicHourBaseUrl,
} from "@/lib/ibismuh/providers/video";
import {
  providerFetch,
  ProviderHttpError,
  validateProviderBaseUrl,
} from "@/lib/ibismuh/providers/http";
import {
  parseJsonBody,
  parseJsonValue,
  providerSettingsPatchSchema,
  providerTestSchema,
} from "@/lib/ibismuh/api-schemas";

const CAPABILITIES: CapabilityId[] = ["chat", "tts", "asr", "image", "video"];

// Per-user provider config must NEVER be statically cached or served from a
// stale cache — the create-view / settings-view mount reads this on every
// load, and a stale response makes saved provider keys/models vanish on
// reload. force-dynamic + revalidate 0 keeps Next.js from memoizing across
// requests; the Cache-Control header keeps the browser from serving a stale
// pre-save response after a save+reload.
export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Common no-cache headers applied to every response from this route. */
const NO_CACHE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

/** 1x1 transparent PNG — enough bytes to exercise a vision/edit wire call. */
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** S186 — the storage-health probe served with every settings GET. The
 *  settings view renders a banner when durability is compromised, so the
 *  "saved settings revert to default" failure mode is VISIBLE in-app instead
 *  of silently eating the user's provider choices. Booleans only — never env
 *  values. */
function storageHealth(): {
  durable: boolean;
  database: "postgres" | "sqlite" | "unset";
  onVercel: boolean;
  encryption: boolean;
  warning: string | null;
} {
  const url = (process.env.DATABASE_URL ?? "").trim();
  const onVercel = process.env.VERCEL === "1" || Boolean(process.env.VERCEL_ENV);
  const database = url.startsWith("file:")
    ? "sqlite"
    : /^postgres(ql)?:/.test(url)
      ? "postgres"
      : url
        ? "sqlite"
        : "unset";
  const encryption = encryptionKeyUsable();
  const durable = database === "postgres" || (!onVercel && database === "sqlite");
  let warning: string | null = null;
  if (onVercel && database !== "postgres") {
    warning =
      "This deployment has no durable database — settings, projects and accounts are stored on Vercel's EPHEMERAL filesystem and vanish on restart/redeploy. Fix: set DATABASE_URL to a Postgres connection string (free tiers: Neon, Vercel Postgres, Supabase) in Vercel → Project → Settings → Environment Variables, then redeploy.";
  } else if (!encryption) {
    warning =
      "IBISMUH_STUDIO_ENCRYPTION_KEY (or legacy IBISMUH_STUDIO_ENCRYPTION_KEY) is not set — provider API keys cannot be stored securely. Set it (openssl rand -hex 32) in your hosting environment variables, then redeploy. Keep it STABLE: rotating it makes every saved key unreadable.";
  }
  return { durable, database, onVercel, encryption, warning };
}

export async function GET(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  const caps: Record<string, ReturnType<typeof publicCapability> & {
    keys: Record<string, { hasKey: boolean; maskedKey: string; baseUrl: string }>;
  }> = {};
  const unreadableKeys: string[] = [];
  for (const cap of CAPABILITIES) {
    const config = await getCapability(cap);
    // S159 — EVERY provider's saved-key state for this capability, not just
    // the active one. The UI reads this map on provider switches so going
    // A → B → A restores A's saved key badge (the row still exists; the
    // switch must never read as "the key disappeared").
    // S186 — an unreadable (decrypt-failed) row degrades to "no key shown"
    // for THAT provider only; it never 500s the GET or resets the selection.
    const saved = await listProviderCredentials(cap);
    if (saved.unreadable.length) unreadableKeys.push(...saved.unreadable);
    const keys: Record<string, { hasKey: boolean; maskedKey: string; baseUrl: string }> = {};
    for (const p of PROVIDERS_BY_CAPABILITY[cap] ?? []) {
      const cred = saved.get(p.id);
      if (cred?.apiKey) {
        keys[p.id] = {
          hasKey: true,
          maskedKey: maskKey(cred.apiKey),
          baseUrl: cred.baseUrl ?? "",
        };
      }
    }
    caps[cap] = { ...publicCapability(config), keys };
  }

  const legacy = await readLegacyZai();

  return NextResponse.json({
    zai: {
      provider: legacy.provider || "zai",
      baseUrl: legacy.baseUrl || DEFAULT_ZAI_BASE_URL,
      baseUrlSaved: Boolean(legacy.baseUrl),
      hasKey: Boolean(legacy.apiKey),
      maskedKey: maskKey(legacy.apiKey),
    },
    capabilities: caps,
    meta: CAPABILITY_META,
    providers: PROVIDERS_BY_CAPABILITY,
    defaults: {
      chatModel: DEFAULT_CHAT_MODEL,
      zaiBaseUrl: DEFAULT_ZAI_BASE_URL,
    },
    storage: storageHealth(),
    ...(unreadableKeys.length
      ? {
          unreadableKeys: Array.from(new Set(unreadableKeys)),
          unreadableKeysWarning:
            "Some saved provider keys could not be decrypted (the server's IBISMUH_STUDIO_ENCRYPTION_KEY changed or is missing). Re-enter those keys — your provider selections are intact.",
        }
      : {}),
  }, { headers: NO_CACHE_HEADERS });
}

export async function PUT(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  try {
    // Shared Zod admission (Phase 5): lengths, capability ids and enum
    // walls before any credential is touched.
    const parsedBody = await parseJsonBody(req, providerSettingsPatchSchema);
    if (!parsedBody.ok)
      return NextResponse.json({ error: parsedBody.error }, { status: 400 });
    const body = parsedBody.data as Record<string, unknown>;

    // ---- Scope 1: shared credentials (per-user zai.* preference rows) ----
    if (body.scope === "zai" || (!body.scope && !body.capability)) {
      const updates: Record<string, string> = {};

      const provider = String(body.provider ?? "zai").trim();
      if (provider) {
        const previous = await readLegacyZai();
        if (previous.provider !== provider) {
          updates[ZAI_SETTING_KEYS.apiKey] = "";
          updates[ZAI_SETTING_KEYS.baseUrl] = "";
        }
        updates["zai.provider"] = provider;
      }

      const baseUrl = String(body.baseUrl ?? "").trim();
      if (baseUrl) {
        try {
          updates[ZAI_SETTING_KEYS.baseUrl] = validateProviderBaseUrl(baseUrl);
        } catch (err) {
          return NextResponse.json(
            { error: err instanceof Error ? err.message : "Invalid base URL" },
            { status: 400 },
          );
        }
      }

      const apiKey = String(body.apiKey ?? "").trim();
      if (apiKey) updates[ZAI_SETTING_KEYS.apiKey] = apiKey;

      if (Object.keys(updates).length === 0) {
        return NextResponse.json({ error: "Nothing to save" }, { status: 400 });
      }

      await setUserSettings(updates);
      await syncZaiConfigFile();
      resetZAIClient();
      invalidateZaiClients();
      // The llm.ts settings cache rides the same 8s TTL as the zai clients —
      // a provider switch must take effect on the NEXT call, not whenever
      // the cache happens to expire (the E2E metering probe exposed the
      // asymmetry: the zai caches were invalidated here, the LLM settings
      // cache never was, so the probe's first post-PUT call rode the STALE
      // provider).
      invalidateLLMSettings();

      const legacy = await readLegacyZai();
      return NextResponse.json({
        zai: {
          provider: legacy.provider || "zai",
          baseUrl: legacy.baseUrl || DEFAULT_ZAI_BASE_URL,
          hasKey: Boolean(legacy.apiKey),
          maskedKey: maskKey(legacy.apiKey),
        },
      });
    }

    // ---- Scope 2: one capability's provider ----
    const capability = String(body.capability ?? "") as CapabilityId;
    if (!CAPABILITIES.includes(capability)) {
      return NextResponse.json(
        { error: "Unknown capability" },
        { status: 400 },
      );
    }
    const patch: Partial<CapabilityConfig> = {};
    if (body.provider !== undefined) {
      const provider = String(body.provider).trim();
      const allowed: string[] = PROVIDERS_BY_CAPABILITY[capability].map(
        (p) => p.id,
      );
      if (!allowed.includes(provider)) {
        return NextResponse.json(
          { error: `Provider "${provider}" can't handle ${capability}` },
          { status: 400 },
        );
      }
      patch.provider = provider as CapabilityConfig["provider"];
    }
    if (body.model !== undefined) patch.model = String(body.model).trim();
    if (body.visionModel !== undefined)
      patch.visionModel = String(body.visionModel).trim();
    if (body.baseUrl !== undefined) {
      try {
        patch.baseUrl = validateProviderBaseUrl(String(body.baseUrl));
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Invalid base URL" },
          { status: 400 },
        );
      }
    }
    // Empty key = keep the saved one (masked field stays blank in the UI).
    if (body.apiKey !== undefined) patch.apiKey = String(body.apiKey).trim();

    if (body.copyCredsFrom) {
      const source = await getCapability(
        String(body.copyCredsFrom) as CapabilityId,
      );
      if (!PROVIDERS_BY_CAPABILITY[capability].some(p => p.id === source.provider)) {
        return NextResponse.json({ error: "The selected provider does not support " + capability }, { status: 400 });
      }
      if (!source.apiKey) {
        return NextResponse.json(
          { error: "The script provider has no saved key yet — save it first" },
          { status: 400 },
        );
      }
      patch.provider = source.provider;
      patch.baseUrl = source.baseUrl ?? "";
      patch.apiKey = source.apiKey;
    }

    const saved = await saveCapability(capability, patch);
    await syncZaiConfigFile();
    resetZAIClient();
    invalidateZaiClients();
    // Same law as the shared-credentials branch above: the LLM settings
    // cache (provider/baseUrl resolution for every llmChat call) must
    // never outlive the write that changes it.
    invalidateLLMSettings();
    return NextResponse.json({ capability, config: publicCapability(saved) });
  } catch (err) {
    const message = errorText(err, "Invalid request");
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

/** Test a capability end-to-end. Overrides are never saved. */
export async function POST(req: NextRequest) {
  const auth = await requireUser(req);
  if (!auth.ok)
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  auth.enter(); // tenant scope: handler + spawned job closures

  // Shared Zod admission (Phase 5) — an empty body still means "test saved
  // chat settings"; anything present must be well-formed.
  let body: Record<string, string | boolean | undefined> = {};
  try {
    const raw = await req.json();
    const parsed = parseJsonValue(raw ?? {}, providerTestSchema, "Invalid test request");
    if (!parsed.ok)
      return NextResponse.json({ ok: false, error: parsed.error }, { status: 200 });
    body = parsed.data as Record<string, string | boolean | undefined>;
  } catch {
    /* empty body = test saved chat settings */
  }

  const capability = String(body.capability ?? "chat");
  const task = capability === "vision" ? "chat" : capability === "imageEdit" ? "image" : capability;
  if (!Object.hasOwn(PROVIDERS_BY_CAPABILITY, task)) {
    return NextResponse.json({ ok: false, error: "Unknown provider task" });
  }
  const registry = PROVIDERS_BY_CAPABILITY[task as CapabilityId];
  let provider = String(body.provider ?? "").trim();
  const overrides: Partial<CapabilityConfig> = {};
  if (provider) overrides.provider = provider as CapabilityConfig["provider"];
  if (body.baseUrl !== undefined) {
    // Unsaved test overrides are still network destinations the server will
    // contact with credentials — validate them exactly like saved ones.
    try {
      overrides.baseUrl = validateProviderBaseUrl(String(body.baseUrl));
    } catch (err) {
      return NextResponse.json(
        { ok: false, error: err instanceof Error ? err.message : "Invalid base URL" },
        { status: 200 },
      );
    }
  }
  if (body.model !== undefined) overrides.model = String(body.model).trim();
  if (body.visionModel !== undefined)
    overrides.visionModel = String(body.visionModel).trim();
  const apiKeyOverride = String(body.apiKey ?? "").trim();
  if (apiKeyOverride) overrides.apiKey = apiKeyOverride;

  const started = Date.now();
  try {
    if (provider && !registry.some(p => p.id === provider)) {
      return NextResponse.json({ ok: false, error: "Choose a provider that supports " + capability });
    }
    const selected = await getCapability(task as CapabilityId, overrides);
    provider = selected.provider;
    const target = registry.find(p => p.id === provider);
    if (!target) return NextResponse.json({ ok: false, error: "Choose a provider that supports " + capability });
    if (provider === "zai" && capability !== "chat" && apiKeyOverride) {
      return NextResponse.json({ ok: false, error: "Save the Z.ai key before testing this task. The SDK uses saved credentials." });
    }
    if (provider === "zai" && capability === "chat" && apiKeyOverride) {
      const zai = await createZaiForTest({
        baseUrl: overrides.baseUrl,
        apiKey: apiKeyOverride,
      });

      const model =
        overrides.model?.trim() ||
        selected.model?.trim() ||
        DEFAULT_CHAT_MODEL;
      const completion = await zai.chat.completions.create({
        model,
        messages: [{ role: "user", content: "Reply with exactly: ok" }],
        thinking: { type: "disabled" },
      });
      const reply =
        (completion as { choices?: { message?: { content?: string } }[] })
          ?.choices?.[0]?.message?.content ?? "(empty response)";
      return NextResponse.json({
        ok: true,
        capability,
        model,
        reply: reply.slice(0, 120),
        latencyMs: Date.now() - started,
      });
    }

    switch (capability) {
      case "vision": {
        const raw = await visionComplete(
          {
            system: "You are a connection tester. Answer in plain text.",
            user: "Reply with exactly: ok",
            imagePngBase64: TINY_PNG_BASE64,
          },
          overrides,
        );
        return NextResponse.json({
          ok: true,
          capability,
          reply: (raw || "(empty response)").slice(0, 120),
          latencyMs: Date.now() - started,
        });
      }
      case "tts": {
        if (body.health === true) {
          const cfg = await getCapability("tts", overrides);
          if (cfg.provider === "selfhost") {
            const probe = await probeSelfhostHealth(overrides);
            return NextResponse.json({
              ok: probe.up,
              capability,
              reply: probe.up
                ? `${probe.detail} · ${probe.latencyMs} ms`
                : probe.detail,
              ...(probe.up ? { health: probe.health } : {}),
              latencyMs: probe.latencyMs,
            });
          }
        }
        const voice = String(body.voice ?? "").trim();
        const buffer = await ttsSynthesize(
          { input: "Connection test.", voice, speed: 1 },
          overrides,
        );
        return NextResponse.json({
          ok: true,
          capability,
          bytes: buffer.length,
          reply: `Spoke ${(buffer.length / 1024).toFixed(0)} KB of WAV`,
          latencyMs: Date.now() - started,
        });
      }
      case "asr": {
        // S121 — the transcription probe is an AUTH probe, not a synthesis:
        // a real test would need audio to transcribe (and could bill). The
        // wire-capable providers answer GET /models with the same key the
        // detailed pass carries — a 200 certifies the credential + base URL.
        const cfg = selected;
        if (cfg.provider === "zai") {
          const configured = !!(cfg.apiKey?.trim() || (await readZaiCredentials()).apiKey?.trim());
          return NextResponse.json({
            ok: false,
            capability,
            error: configured
              ? "Shared Z.ai credentials found. Transcribe a recording to verify speech recognition."
              : "Save the shared Z.ai key before testing speech recognition.",
            latencyMs: Date.now() - started,
          });
        }
        const providerLabel = target.label;
        const baseUrl = cfg.baseUrl?.trim() || target.defaultBaseUrl;
        const key = cfg.apiKey?.trim();
        if (!key && !keyOptionalFor(target, baseUrl)) {
          return NextResponse.json({ ok: false, capability, error: "Enter a key for " + providerLabel });
        }
        const probeUrl = cfg.provider === "voicestudio"
          ? `${baseUrl.replace(/\/+$/, "")}/v1/models`
          : `${baseUrl.replace(/\/+$/, "")}/models`;
        const headers: Record<string, string> = {};
        if (key) headers.Authorization = `Bearer ${key}`;
        try {
          // Guarded transport: the probe URL derives from a user-configured
          // base URL — it gets the full SSRF policy (and never sends the key
          // to a rejected destination).
          await providerFetch(
            `${providerLabel} probe`,
            probeUrl,
            { headers },
            { capability: "asr", timeoutMs: 10_000 },
          );
          return NextResponse.json({
            ok: true,
            capability: "asr",
            reply: `Transcription credential accepted by ${providerLabel}${
              asrSupportsWordTimestamps(cfg.provider)
                ? " — word timestamps ride the detailed pass"
                : " — no word timestamps; the silence ladder covers timing"
            }`,
            latencyMs: Date.now() - started,
          });
        } catch (err) {
          const detail =
            err instanceof ProviderHttpError
              ? `Transcription probe failed (HTTP ${err.status}): ${err.message.slice(0, 160)}`
              : err instanceof Error
                ? err.message
                : String(err);
          return NextResponse.json(
            {
              ok: false,
              capability: "asr",
              error: detail,
            },
            { status: 200 },
          );
        }
      }
      case "image":
      case "imageEdit": {
        const imageTestModel = selected.model || target.models[0]?.id || "";
        if (!imageTestFreeLane(provider, imageTestModel) && !body.confirmCost) {
          return NextResponse.json({
            ok: false,
            needsConfirm: true,
            error:
              "Image tests generate real art and may cost money — confirm to run it",
          });
        }
        if (capability === "imageEdit") {
          const buffer = await imageEdit(
            {
              prompt: "Make the background light blue.",
              imagePngBase64: TINY_PNG_BASE64,
              size: "1024x1024",
            },
            overrides,
          );
          if (!buffer) {
            return NextResponse.json({
              ok: true,
              capability,
              reply:
                "Connected — but this model can't edit images (falls back to fresh generation)",
              latencyMs: Date.now() - started,
            });
          }
          return NextResponse.json({
            ok: true,
            capability,
            reply: `Edited image returned (${(buffer.length / 1024).toFixed(0)} KB)`,
            latencyMs: Date.now() - started,
          });
        }
        const buffer = await imageGenerate(
          {
            // Cloudflare's NSFW filter false-positives on "solid teal circle".
            // A detailed landscape prompt passes the filter reliably.
            prompt:
              "A serene mountain landscape at sunrise, with soft golden light illuminating the peaks, a calm lake in the foreground reflecting the sky, and a clear blue atmosphere.",
            size: "1344x768",
          },
          overrides,
        );
        return NextResponse.json({
          ok: true,
          capability,
          reply: `Generated ${(buffer.length / 1024).toFixed(0)} KB PNG`,
          latencyMs: Date.now() - started,
        });
      }
      case "video": {
        // Magic Hour's video generation needs a real image (its processor
        // rejects 1x1 placeholder PNGs). The Settings Test button is an
        // auth-probe instead: hit /video-projects to verify the key is
        // valid, without burning a credit.
        if (provider === "magichour") {
          // Users often paste the bare host (no /v1) — normalize so the
          // probe targets the real route instead of 404-ing.
          const baseUrl = normalizeMagicHourBaseUrl(overrides.baseUrl);
          const cfg = await getCapability("video", overrides);
          const key = apiKeyOverride || cfg.apiKey || "";
          if (!key) {
            return NextResponse.json(
              {
                ok: false,
                capability: "video",
                error:
                  "Magic Hour needs an API key (get one at magichour.ai/developer)",
              },
              { status: 200 },
            );
          }
          try {
            // Guarded transport (SSRF policy + byte cap) — the base URL is
            // user-configured, the key rides the request.
            const res = await providerFetch(
              "Magic Hour",
              `${baseUrl}/video-projects?limit=1`,
              { headers: { Authorization: `Bearer ${key}` } },
              { capability: "youtube-api", timeoutMs: 30_000 },
            );
            const data = (await res.json()) as { projects?: unknown[] };
            return NextResponse.json({
              ok: true,
              capability: "video",
              reply: `Magic Hour key is valid · ${data.projects?.length ?? 0} recent project(s) found`,
              latencyMs: Date.now() - started,
            });
          } catch (err) {
            const detail =
              err instanceof ProviderHttpError
                ? `Magic Hour auth failed (HTTP ${err.status}): ${err.message.slice(0, 200)}` +
                  (err.status === 404
                    ? " — 404 means the base URL path is wrong; it should look like https://api.magichour.ai/v1"
                    : "")
                : err instanceof Error
                  ? err.message
                  : String(err);
            return NextResponse.json(
              {
                ok: false,
                capability: "video",
                error: detail,
              },
              { status: 200 },
            );
          }
        }

        // NVIDIA's i2v lane is self-hosted-container-only (the hosted catalog
        // has no route a free account can call — verified live 2026-12-05), so
        // the Test button probes the container's NIM health endpoint instead
        // of burning a render on a guaranteed failure.
        if (provider === "nvidia") {
          const cfg = await getCapability("video", overrides);
          const meta = PROVIDERS_BY_CAPABILITY.video.find(
            (p) => p.id === "nvidia",
          );
          const baseUrl = (
            cfg.baseUrl?.trim() ||
            meta?.defaultBaseUrl ||
            "http://localhost:8000"
          ).replace(/\/+$/, "");
          const key = apiKeyOverride || cfg.apiKey || "";
          const headers: Record<string, string> = {};
          if (key) headers.Authorization = `Bearer ${key}`;
          try {
            const res = await providerFetch(
              "NVIDIA NIM health",
              `${baseUrl}/v1/health/ready`,
              { headers },
              { capability: "youtube-api", timeoutMs: 10_000 },
            );
            return NextResponse.json({
              ok: true,
              capability: "video",
              reply: `NVIDIA NIM container is ready at ${baseUrl} (HTTP ${res.status}) — render a scene to produce a clip`,
              latencyMs: Date.now() - started,
            });
          } catch (err) {
            const is404 =
              err instanceof ProviderHttpError && err.status === 404;
            return NextResponse.json(
              {
                ok: false,
                capability: "video",
                error: is404
                  ? `${baseUrl}/v1/health/ready answered 404 — that base URL is the hosted catalog, which has NO image-to-video route for free accounts. Deploy the Visual GenAI NIM container (docker run nvcr.io/nim/…) on an NVIDIA-GPU machine and point Base URL at it.`
                  : err instanceof ProviderHttpError
                    ? `NVIDIA NIM health probe failed (HTTP ${err.status}): ${err.message.slice(0, 200)}`
                    : `No NVIDIA NIM container answered at ${baseUrl} — deploy the Visual GenAI NIM container (docker run nvcr.io/nim/…) on an NVIDIA-GPU machine, point Base URL at it, and allow the private host (IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS=1 + allowlist).`,
              },
              { status: 200 },
            );
          }
        }

        // Other video providers generate a real clip. The free tier
        // providers (zai, huggingface, agnes) skip the confirm.
        const freeVideoProviders = ["zai", "huggingface", "agnes"];
        const isFree = freeVideoProviders.includes(provider);
        if (!isFree && !body.confirmCost) {
          return NextResponse.json({
            ok: false,
            needsConfirm: true,
            error:
              "Video tests generate real clips and may cost money — confirm to run it",
          });
        }
        const buffer = await imageToVideo(
          {
            prompt: "A slow cinematic camera pan",
            imagePngBase64: TINY_PNG_BASE64,
          },
          overrides,
        );
        return NextResponse.json({
          ok: true,
          capability,
          bytes: buffer.length,
          reply: `Generated video clip (${(buffer.length / 1024).toFixed(0)} KB)`,
          latencyMs: Date.now() - started,
        });
      }
      case "chat":
      default: {
        const raw = await chatComplete(
          {
            system: "You are a connection tester. Answer in plain text.",
            user: "Reply with exactly: ok",
          },
          overrides,
        );
        const model =
          overrides.model?.trim() ||
          selected.model?.trim() || target.models[0]?.id ||
          DEFAULT_CHAT_MODEL;
        return NextResponse.json({
          ok: true,
          capability: "chat",
          model,
          reply: (raw || "(empty response)").slice(0, 120),
          latencyMs: Date.now() - started,
        });
      }
    }
  } catch (err) {
    const message = errorText(err, "Connection failed");
    return NextResponse.json(
      { ok: false, error: message.slice(0, 400) },
      { status: 200 },
    );
  } finally {
    resetZAIClient();
    invalidateZaiClients();
    await syncZaiConfigFile();
  }
}
