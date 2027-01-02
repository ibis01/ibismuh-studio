import { zaiClientFor } from "./zai-client";
import { safeFetch } from "./net-guard";
import { allowPrivateProviderHosts, privateProviderAllowlist } from "./providers/http";
import { selectedCapability } from "./providers/settings";
import { assertSelectionLifecycle } from "./providers/lifecycle";
import { assertProviderSettingsTest, isExplicitLocalTest } from "./providers/test-admission";
import { providerMeta } from "./providers/registry";




// S57/T-57.2 — the module's logger (the old [llm] prefix became a binding).

import {
  admitDispatch,
  emitUsage,
  estimateDispatchMicroUsd,
  MAX_OUTPUT_TOKENS,
  usageFromBody,
  type LLMUsage,
} from "./spend";

export type { LLMUsage };

export type LLMProvider = "zai" | "openai";

export interface LLMSettings {
  /** The TRANSPORT vocabulary — binary by design: "zai" rides the gateway
   *  SDK, "openai" rides any OpenAI-compatible /chat/completions endpoint. */
  provider: LLMProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?:string;
  /** S-NVIDIA — the REAL provider identity for the spend meter (UsageRecord
   *  attribution), when the transport lane is a proxy for a specific
   *  provider (nvidia rides the "openai" transport but must meter as
   *  "nvidia" — PAID gating and per-provider spend rows stay honest).
   *  Undefined = meter as the transport provider (existing behavior). */
  meterProvider?: string;
}

const g = globalThis as typeof globalThis & {
  __ibismuhLLM?: { cache: Map<string, { at: number; cfg: LLMSettings }> };
};
const llmGlobal = (g.__ibismuhLLM ??= { cache: new Map() });

/** Call after saving provider settings so new calls pick them up instantly. */
export function invalidateLLMSettings() {
  llmGlobal.cache.clear();
}

/** Raw saved settings for the ACTING USER (may be an incomplete "openai" config). Cached ~8s. */
async function readLLMSettings(): Promise<LLMSettings> {
  const cap = await selectedCapability("chat");
  const meta = providerMeta("chat", cap.provider);
  if (!meta) throw new Error("Choose a script provider in Settings → AI Providers.");
  return {
    provider: meta.kind === "zai" ? "zai" : "openai",
    meterProvider: cap.provider,
    baseUrl: (cap.baseUrl || meta.defaultBaseUrl).replace(/\/+$/, ""),
    apiKey: cap.apiKey || "",
    model: cap.model || meta.models[0]?.id || "",
    visionModel:cap.visionModel?.trim()||undefined,
  };
}

async function effectiveSettings(): Promise<LLMSettings> {
  const s = await readLLMSettings();
  const meta = providerMeta("chat", s.meterProvider || s.provider);
  if (s.provider !== "zai" && meta?.requiresKey !== false && !s.apiKey)
    throw new Error("Enter the key for " + meta?.label + " in AI Providers.");
  return s;
}

// ---------- Z.ai gateway client (Settings-first, via zai-client) ----------

async function getZai() {
  // T-3.10 law — the acting user's zai key saved in Settings → AI Providers
  // takes priority; the platform .z-ai-config file (and the /etc fallback)
  // is only the fallback. The old module-wide ZAI.create() singleton
  // silently BYPASSED a stored provider key on every call here (shorts,
  // reference-video, packaging-lint, research search) — zaiClientFor
  // resolves the per-user credential (cached per user+key-hash, so this is
  // no slower than the singleton) and throws an honest error when no
  // provider is configured at all.
  if ((await selectedCapability("chat")).provider !== "zai") throw new Error("Z.ai is not selected for chat.");
  return zaiClientFor("chat");
}

/** Whether the Z.ai gateway (from .z-ai-config) is usable — shown in Settings. */
export async function zaiConfigured(): Promise<boolean> {
  try {
    await getZai();
    return true;
  } catch {
    return false;
  }
}

// ---------- OpenAI-compatible transport ----------

export interface LLMMessage {
  role: string;
  content: unknown;
}

export interface LLMChatBody {
  messages: LLMMessage[];
  thinking?: { type?: string };
  temperature?: number;
}

export interface LLMCompletion {
  choices: { message: { content?: string; reasoning_content?: string }; finish_reason?: string | null }[];
  /** S27 — the provider's reported token usage, normalized off the wire
   *  (openai/anthropic/gemini/zai shapes) when the provider sent one.
   *  budget.ts records it into UsageRecord and prices it. */
  usage?: LLMUsage;
}

async function openaiFetch(
  s: LLMSettings,
  path: string,
  payload: Record<string, unknown>,
  timeoutMs: number,
  localPreviewOnly = false
): Promise<LLMCompletion> {
  // safeFetch: destination validated (public hosts unless the operator
  // enabled the restricted self-hosted policy — master switch AND explicit
  // destination allowlist), redirects re-validated, 256 MB response cap,
  // AbortSignal timeout kept.
  const res = await safeFetch(`${s.baseUrl}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!localPreviewOnly ? { Authorization: `Bearer ${s.apiKey}` } : {}),
    },
    body: JSON.stringify(payload),
    timeoutMs,
    maxBytes: localPreviewOnly ? 512 * 1024 : 256 * 1024 * 1024,
    ...(localPreviewOnly ? { maxRedirects: 0 } : {}),
    privateDestinations: allowPrivateProviderHosts()
      ? privateProviderAllowlist()
      : undefined,
  });
  if (!res.ok)
    throw new Error(
      `API request failed with status ${res.status}: ${(await res.text()).slice(0, 300)}`
    );
  const completion = (await res.json()) as LLMCompletion;

  // S27 — capture the provider's reported token usage (openai shape; the
  // normalizer also accepts anthropic/gemini keys for compatibility) and
  // emit it into the request-scoped sink for the metering layer.
  const usage = usageFromBody(completion);
  if (usage) {
    completion.usage = usage;
    emitUsage(usage);
  }

  // Reasoner-style models (e.g. deepseek-reasoner) answer in reasoning_content.
  const msg = completion?.choices?.[0]?.message as
    | { content?: string; reasoning_content?: string }
    | undefined;
  if (!localPreviewOnly && msg && !msg.content && msg.reasoning_content) msg.content = msg.reasoning_content;
  return completion;
}

/** Flatten one message's content for the spend estimator — multimodal
 *  parts JSON-stringify so the estimator's data-URI/base64 rules see them. */
function contentText(content: unknown): string {
  return typeof content === "string" ? content : JSON.stringify(content ?? "");
}

/** S27 — the $5 door on the legacy layer: a paid dispatch reserves its
 *  worst-case USD estimate BEFORE the request leaves and settles after —
 *  at the reported usage when one arrived, else conservatively at the
 *  estimate; a thrown dispatch settles uncertain (the provider may have
 *  billed an accepted request). Zai/local dispatches are ungated (null
 *  hold) but still emit usage for the metering row. */
async function gated<T>(
  s: LLMSettings,
  texts: string[],
  dispatch: () => Promise<T>
): Promise<T> {
  const hold = await admitDispatch({
    provider: s.meterProvider ?? s.provider,
    model: s.model,
    estimatedMicro: estimateDispatchMicroUsd(s.model || "gpt-6.1-terra", texts),
  });
  try {
    const result = await dispatch();
    if (hold) await hold.settleFromSink();
    return result;
  } catch (err) {
    if (hold) await hold.settleUncertain();
    throw err;
  }
}

/** Chat against explicit settings. `thinking` is dropped for OpenAI-compatible providers.
 * S48 — `modelHint` (e.g. the Director's "glm-4.6") applies ONLY when the
 * operator has not pinned an explicit chat model: the operator's Settings
 * pick always wins, the hint just upgrades the platform gateway default
 * for work that has proven to need a director-grade model. */
async function chatWith(s: LLMSettings, body: LLMChatBody, timeoutMs = 300_000, modelHint?: string, localPreviewOnly = false, localPreviewOutputTokens?: 768 | 1536): Promise<LLMCompletion> {
  const model = resolveChatModel(s.model, modelHint);
  assertSelectionLifecycle("chat",{provider:s.meterProvider??s.provider,model,baseUrl:s.baseUrl});
  if (s.provider === "openai") {
    // MAX_OUTPUT_TOKENS clamps the output half of the cost bound — the
    // estimate prices all 8192, so reported usage can never exceed it.
    const payload: Record<string, unknown> = {
      messages: body.messages,
      max_tokens: localPreviewOnly && localPreviewOutputTokens ? localPreviewOutputTokens : MAX_OUTPUT_TOKENS,
    };
    if (model) payload.model = model;
    if (typeof body.temperature === "number") payload.temperature = body.temperature;
    return gated(s, body.messages.map((m) => contentText(m.content)), async () => {
      if(localPreviewOnly && JSON.stringify(await explicitLocalPreviewSettings())!==JSON.stringify(s))
        throw new Error("Local chat settings changed before dispatch; reopen the illustration preview.");
      return openaiFetch(s, "/chat/completions", payload, timeoutMs, localPreviewOnly);
    });
  }
  const zai = await getZai();
  // An explicit chat-model pick (Settings → AI Providers) rides to the
  // gateway; absent = the gateway's own default, exactly as before.
  const completion = (await zai.chat.completions.create(
    (model ? { ...body, model } : body) as never
  )) as LLMCompletion;
  // Ungated (platform gateway) — but the tokens still reach the meter.
  const usage = usageFromBody(completion);
  if (usage) {
    completion.usage = usage;
    emitUsage(usage);
  }
  return completion;
}

/** S48 — the model-resolution precedence, extracted PURE so the unit suite
 * can pin it: operator pick (Settings) > caller hint > gateway default.
 * The S47 director benchmark measured the platform default (glm-4.5-flash)
 * failing the narrative re-run 3/3 — callers with director-grade needs pass
 * a hint instead of silently riding the weakest default. */
export function resolveChatModel(
  settingsModel: string | null | undefined,
  modelHint?: string
): string {
  const pinned = (settingsModel ?? "").trim();
  if (pinned) return pinned;
  return (modelHint ?? "").trim();
}

/** Vision against explicit settings (OpenAI-style multimodal content parts). */
async function visionWith(s: LLMSettings, body: LLMChatBody, timeoutMs = 300_000): Promise<LLMCompletion> {
  if (s.provider === "openai") {
    const payload: Record<string, unknown> = {
      messages: body.messages,
      max_tokens: MAX_OUTPUT_TOKENS,
    };
    if (s.model) payload.model = s.model;
    return gated(s, body.messages.map((m) => contentText(m.content)), () =>
      openaiFetch(s, "/chat/completions", payload, timeoutMs)
    );
  }
  const zai = await getZai();
  const completion = (await zai.chat.completions.createVision((s.visionModel?{...body,model:s.visionModel}:body) as never)) as LLMCompletion;
  const usage = usageFromBody(completion);
  if (usage) {
    completion.usage = usage;
    emitUsage(usage);
  }
  return completion;
}

// ---------- public API used by the pipeline ----------

/** Exact current local selection; never synthesize a model or accept cloud
 * pricing claims. Operator private-provider allowlist remains authoritative. */
export async function explicitLocalPreviewSettings(): Promise<LLMSettings> {
  const cap=await selectedCapability("chat");
  const baseUrl=cap.baseUrl?.trim();
  if(cap.apiKey || !cap.model.trim() || /(?:^|[:/_-])cloud(?:$|[:/_-])/i.test(cap.model) || !baseUrl || !isExplicitLocalTest("chat",cap))
    throw new Error("Choose an explicitly configured no-key loopback Ollama or LM Studio chat model in Settings.");
  const endpoint=new URL(baseUrl);
  if(endpoint.search || endpoint.hash || endpoint.pathname.replace(/\/+$/, "")!=="/v1")
    throw new Error("Local illustration preview needs the configured /v1 loopback endpoint.");
  return {provider:"openai",meterProvider:cap.provider,model:cap.model,baseUrl:baseUrl.replace(/\/+$/, ""),apiKey:""};
}

/** Provider-agnostic chat completion. Drop-in for zai.chat.completions.create.
 * S48: the optional model hint upgrades the gateway default (see
 * resolveChatModel) for director-grade callers — never overrides the
 * operator's Settings pick. */
export async function llmChat(
  body: LLMChatBody,
  opts?: { modelHint?: string; localPreviewOnly?: boolean; expectedLocalPreview?: LLMSettings; localPreviewOutputTokens?: 768 | 1536 }
): Promise<LLMCompletion> {
  if(opts?.localPreviewOutputTokens!==undefined && (!opts.localPreviewOnly || ![768,1536].includes(opts.localPreviewOutputTokens)))
    throw new Error("Invalid local preview token budget.");
  if (opts?.localPreviewOnly) {
    const settings=await explicitLocalPreviewSettings();
    if(!opts.expectedLocalPreview || JSON.stringify(settings)!==JSON.stringify(opts.expectedLocalPreview))
      throw new Error("Local chat settings changed before dispatch; reopen the illustration preview.");
    return chatWith(settings, body, 90_000, undefined, true, opts.localPreviewOutputTokens);
  }
  const settings = await effectiveSettings();
  const provider = settings.meterProvider;
  if (provider === "anthropic" || provider === "gemini") {
    const { chatComplete } = await import("./providers/chat");
    const content = await chatComplete({
      system: body.messages.filter(m => m.role === "system").map(m => contentText(m.content)).join("\n"),
      user: body.messages.filter(m => m.role !== "system").map(m => contentText(m.content)).join("\n"),
    }, { provider });
    return { choices: [{ message: { content } }] };
  }
  return chatWith(settings, body, 300_000, settings.provider === "zai" ? opts?.modelHint : undefined);
}

/** Provider-agnostic vision completion. Drop-in for zai.chat.completions.createVision. */
export async function llmVision(body: LLMChatBody): Promise<LLMCompletion> {
  const settings = await effectiveSettings();
  const model=settings.visionModel||settings.model;
  assertSelectionLifecycle("vision",{provider:settings.meterProvider??settings.provider,model,baseUrl:settings.baseUrl});
  if (settings.meterProvider === "anthropic" || settings.meterProvider === "gemini") {
    const parts = body.messages.flatMap(m => Array.isArray(m.content) ? m.content : []);
    const image = parts.find(p => typeof p?.image_url?.url === "string")?.image_url.url;
    if (!image?.startsWith("data:image/png;base64,")) throw new Error("Supply a PNG image for visual review.");
    const { visionComplete } = await import("./providers/vision");
    const content = await visionComplete({
      system: body.messages.filter(m => m.role === "system").map(m => contentText(m.content)).join("\n"),
      user: parts.filter(p => p.type === "text").map(p => p.text).join("\n"),
      imagePngBase64: image.slice("data:image/png;base64,".length),
    });
    return { choices: [{ message: { content } }] };
  }
  return visionWith({...settings,model}, body);
}

export interface WebSearchResult {
  url: string;
  name: string;
  snippet: string;
  host: string;
}

/**
 * Real web search via the Z.ai gateway's web_search function (Stage 5,
 * module A — research grounding). Z.ai-SDK-only by design, like vision:
 * there is no cross-provider standard for search. Returns [] on ANY failure
 * (no key, gateway down, empty result) — callers treat sources as optional
 * enrichment, never a dependency: a scan without sources is still a scan.
 */
export async function llmWebSearch(query: string, num = 10): Promise<WebSearchResult[]> {
  if (!query.trim()) return [];
  try {
    const zai = await getZai();
    const results = (await zai.functions.invoke("web_search", {
      query: query.trim().slice(0, 400),
      num: Math.min(Math.max(num, 1), 20),
    })) as { url?: string; name?: string; snippet?: string; host_name?: string }[];
    return (Array.isArray(results) ? results : [])
      .filter((r) => typeof r?.url === "string" && /^https?:\/\//.test(r.url))
      .slice(0, 20)
      .map((r) => ({
        url: String(r.url).slice(0, 300),
        name: String(r.name ?? "").slice(0, 160),
        snippet: String(r.snippet ?? "").slice(0, 300),
        host: String(r.host_name ?? "").slice(0, 100),
      }));
  } catch {
    return []; // fail-open — see the doc comment
  }
}

/**
 * One tiny round-trip used by the Settings → "Test connection" button.
 * `override` merges over saved settings so a key can be tested before saving.
 */
export async function testLLM(
  override?: Partial<LLMSettings>
): Promise<{ settings: LLMSettings; reply: string }> {
  const saved = override?.provider ? { provider: override.provider, baseUrl: "", model: "", apiKey: "" } : await readLLMSettings();
  const s: LLMSettings = {
    provider: override?.provider ?? saved.provider,
    baseUrl: (override?.baseUrl ?? saved.baseUrl).trim().replace(/\/+$/, ""),
    apiKey: (override?.apiKey ?? saved.apiKey).trim(),
    model: (override?.model ?? saved.model).trim(),
    meterProvider:override?.meterProvider??("meterProvider" in saved?saved.meterProvider:undefined),
  };
  assertProviderSettingsTest("chat",{provider:s.meterProvider??s.provider,baseUrl:s.baseUrl,model:s.model},false);

  if (s.provider === "openai" && (!s.baseUrl || !s.apiKey))
    throw new Error("Custom LLM selected but base URL / API key is missing");
  if (s.provider === "zai" && !(await zaiConfigured()))
    throw new Error(
      "No AI provider configured — add a Z.ai key in Settings → AI Providers (or provide a .z-ai-config file on the server)"
    );

  const completion = await chatWith(
    s,
    { messages: [{ role: "user", content: "Reply with the single word: pong" }] },
    25_000
  );
  return { settings: s, reply: (completion.choices[0]?.message?.content ?? "").trim().slice(0, 80) };
}
