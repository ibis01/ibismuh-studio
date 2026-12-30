// Programme V — the unified voice library (Section 3): ONE catalog across
// every provider, with the metadata a narrator choice actually needs —
// provider, voice id, language, locale, gender presentation (only where
// the provider's own metadata or catalog label states it), accent, styles,
// emotion support, availability, commercial restrictions — and auditioning
// BEFORE selection (the audition endpoint synthesizes through the SAME
// ttsSynthesize with per-provider overrides; it never flips the active
// provider).
//
// Laws:
//   - the metadata is the PROVIDER's metadata, mirrored honestly: gender
//     rides only labels the provider itself carries (azure's live Gender
//     field, the catalogs' own "female/male" descriptors); never invented.
//   - commercial notes state the LICENSES THE REGISTRY RECORDS — nothing
//     here calls a provider "free" beyond its recorded tier (principle 8's
//     vocabulary: zero-cost self-hosted / free-tier-limited / paid).
//   - availability is the CREDENTIAL truth (settings), not an assumption.

import { TTS_PROVIDERS, providerMeta } from "./providers/registry";
import { voiceCatalog, listElevenlabsVoices, listPlayhtVoices, listCartesiaVoices, listAzureVoices, type AzureVoiceRow } from "./providers/tts";
import { getProviderCredential } from "./settings";
import { expressionSupport, NARRATION_STYLE_SPECS, NARRATION_STYLES } from "./voice-director";
import { listVoiceProfiles, cloneSynthesisAvailable } from "./voice-clone";
import { VOICE_TIERS } from "./voice-router";
import { DIRECT_VOICES, extraPiperVoice } from "./providers/direct-voice-contract";
import { directVoiceAvailability } from "./providers/direct-voice";
import { getCapability, type CapabilityConfig } from "./providers/settings";

export const VOICE_LIBRARY_VERSION = 1;

export interface VoiceLibraryEntry {
  /** The registry provider id. */
  readonly provider: string;
  /** The provider-facing voice id (what pickers store). */
  readonly voiceId: string;
  readonly label: string;
  /** BCP-47-ish primary language ("en") and full locale ("en-US"). */
  readonly language: string;
  readonly locale: string;
  /** Only where the provider's own metadata or label states it. */
  readonly gender: "female" | "male" | "unknown";
  /** Accent/place descriptor from the provider's own naming (US, British…). */
  readonly accent: string;
  /** Speaking styles the voice carries (azure's StyleList; else []). */
  readonly styles: readonly string[];
  /** Whether the voice's provider can express style/emotion directives. */
  readonly emotionSupport: boolean;
  /** Credential truth for existing lanes; explicit local/HTTP status for installed voice transports. */
  readonly availability: "ready" | "needs-key" | "http-unverified" | "local-configured" | "local-unavailable";
  readonly transport?: "http" | "local-direct";
  /** Additional installed stock voices have no project narration admission. */
  readonly auditionOnly?: boolean;
  /** Which tier the provider rides (the router's cost classes). */
  readonly tier: "zero" | "freetier" | "paid";
  /** The recorded commercial-restriction line — honest, per provider. */
  readonly commercialNote: string;
  /** Live source (the account/region list) vs the static catalog. */
  readonly live: boolean;
  /** Clone profiles carry their row id (audition/delete calls) and consent. */
  readonly profileId?: string;
  readonly consentBasis?: string | null;
}

/** Per-provider commercial-restriction lines — the registry's recorded
 *  licensing truth, never marketing. */
const COMMERCIAL_NOTES: Readonly<Record<string, string>> = Object.freeze({
  zai: "Subject to the Z.ai model terms of service.",
  voicestudio: "Engine-dependent: voxcpm2/cosyvoice/kittentts are Apache-2.0 (commercial-OK); omnivoice weights are CC-BY-NC (non-commercial).",
  zhipu: "Subject to the Zhipu/BigModel terms; cloned voices require the owner's consent (the consent ledger).",
  heygen: "Free API tier — rate-limited and expiry-dated (the registry records the expiry).",
  selfhost: "Chatterbox weights are MIT — commercial use OK on hosts you control.",
  kokoro: "Kokoro-82M weights are Apache-2.0 — commercial use OK.",
  piper: "Piper licenses vary by voice/model version; verify the exact voice model and hosting rights.",
  openai: "Subject to OpenAI's terms of service and usage policies.",
  elevenlabs: "Subject to ElevenLabs' license tiers; the free tier restricts commercial use.",
  gemini: "Subject to Google's Generative AI terms; TTS models may carry separate terms.",
  "google-tts": "Paid per million characters (a monthly free allowance exists — verify the current pricing page; never assume the tier).",
  azure: "Subject to the Microsoft Cognitive Services terms; the Neural Voice customizations carry their own attribution notes.",
  qwen3: "Subject to Alibaba DashScope terms; the free quota is account-granted and time-limited.",
  cartesia: "Subject to Cartesia's terms of service.",
  deepgram: "Subject to Deepgram's terms; new accounts carry $200 trial credits.",
  playht: "Subject to PlayHT's terms of service.",
  edge: "UNOFFICIAL lane — the endpoint carries no API contract and NO stated commercial grant. Subject to service changes without notice; keep a licensed fallback configured.",
  cloudflare: "Workers AI free tier is Neuron-metered daily; commercial use rides the Cloudflare Workers AI terms.",
});

const GENDER_FROM_LABEL_RE = /\b(female|male|woman|man|girl|boy)\b/i;

function genderFromText(text: string): "female" | "male" | "unknown" {
  const m = GENDER_FROM_LABEL_RE.exec(text.toLowerCase());
  if (!m) return "unknown";
  const w = m[1];
  if (w === "female" || w === "woman" || w === "girl") return "female";
  if (w === "male" || w === "man" || w === "boy") return "male";
  return "unknown";
}

/** The accent descriptor from the voice id's locale (en-US → "US",
 *  en-GB → "British", en-NG → "Nigerian"…). Provider metadata only. */
function accentFromLocale(locale: string): string {
  const region = locale.split("-")[1];
  if (!region) return "";
  const KNOWN: Record<string, string> = {
    US: "American", GB: "British", NG: "Nigerian", AU: "Australian",
    IN: "Indian", FR: "French", ES: "Spanish", DE: "German", BR: "Brazilian",
    EG: "Egyptian", SA: "Saudi", CA: "Canadian", IE: "Irish", NZ: "New Zealand",
    ZA: "South African", KE: "Kenyan", TZ: "Tanzanian", PH: "Filipino",
  };
  return KNOWN[region.toUpperCase()] ?? region.toUpperCase();
}

function localeFromVoiceId(id: string, fallbackLocale = "en-US"): string {
  const m = /^([a-z]{2,3})[-_]([A-Z]{2})\b/.exec(id);
  return m ? `${m[1]}-${m[2]}` : fallbackLocale;
}

/** One row per (provider, voiceId) from a static catalog. */
function staticEntries(
  provider: string,
  voices: readonly { id: string; label: string }[],
  availability: VoiceLibraryEntry["availability"],
  stylesByVoice?: Readonly<Record<string, readonly string[]>>,
): VoiceLibraryEntry[] {
  const support = expressionSupport(provider);
  return voices.map((v) => {
    const locale = localeFromVoiceId(v.id);
    return {
      provider,
      voiceId: v.id,
      label: v.label,
      language: locale.split("-")[0] ?? "en",
      locale,
      gender: genderFromText(v.label),
      accent: accentFromLocale(locale),
      styles: stylesByVoice?.[v.id] ?? [],
      emotionSupport: support.styles,
      availability,
      tier: tierOf(provider),
      commercialNote: COMMERCIAL_NOTES[provider] ?? "Subject to the provider's terms of service.",
      live: false,
    } satisfies VoiceLibraryEntry;
  });
}

function tierOf(providerId: string): VoiceLibraryEntry["tier"] {
  for (const [cls, ids] of Object.entries(VOICE_TIERS)) {
    if ((ids as readonly string[]).includes(providerId)) {
      return cls as VoiceLibraryEntry["tier"];
    }
  }
  return "paid";
}

/** Azure's live rows carry the RICH metadata (gender, styles per voice) —
 *  the one provider whose gender metadata is first-class. */
function azureEntries(rows: readonly AzureVoiceRow[], availability: VoiceLibraryEntry["availability"]): VoiceLibraryEntry[] {
  const support = expressionSupport("azure");
  return rows.map((r) => {
    const id = r.ShortName as string;
    const locale = r.Locale ?? localeFromVoiceId(id);
    const gender = r.Gender?.toLowerCase() === "female" ? "female" : r.Gender?.toLowerCase() === "male" ? "male" : genderFromText(r.LocalName ?? r.DisplayName ?? "");
    return {
      provider: "azure",
      voiceId: id,
      label: `${r.LocalName || r.DisplayName || id}${r.StyleList?.length ? ` — styles: ${r.StyleList.slice(0, 4).join(", ")}` : ""}`,
      language: locale.split("-")[0] ?? "en",
      locale,
      gender,
      accent: accentFromLocale(locale),
      styles: r.StyleList ?? [],
      emotionSupport: support.styles && (r.StyleList?.length ?? 0) > 0,
      availability,
      tier: tierOf("azure"),
      commercialNote: COMMERCIAL_NOTES.azure,
      live: true,
    } satisfies VoiceLibraryEntry;
  });
}

export interface VoiceLibraryQuery {
  /** BCP-47 language filter ("en") — prefix match on the entry's language. */
  language?: string;
  /** Gender filter — honoured only where entries carry provider metadata. */
  gender?: "female" | "male";
  provider?: string;
  /** Only entries the caller can synthesize NOW (availability ready). */
  readyOnly?: boolean;
  /** Free-text search over label + voice id. */
  query?: string;
}

export function filterVoiceLibrary(
  entries: readonly VoiceLibraryEntry[],
  q: VoiceLibraryQuery,
): VoiceLibraryEntry[] {
  let out = [...entries];
  if (q.language) {
    const lang = q.language.toLowerCase();
    out = out.filter((e) => e.language === lang || e.locale.toLowerCase().startsWith(lang));
  }
  if (q.gender) out = out.filter((e) => e.gender === q.gender);
  if (q.provider) out = out.filter((e) => e.provider === q.provider);
  if (q.readyOnly) out = out.filter((e) => e.availability === "ready");
  if (q.query) {
    const needle = q.query.toLowerCase();
    out = out.filter(
      (e) => e.label.toLowerCase().includes(needle) || e.voiceId.toLowerCase().includes(needle),
    );
  }
  return out;
}

export interface VoiceLibraryResult {
  readonly version: typeof VOICE_LIBRARY_VERSION;
  readonly entries: readonly VoiceLibraryEntry[];
  /** The style catalog (the Director's 8) — the picker's style surface. */
  readonly narrationStyles: readonly { readonly id: string; readonly label: string }[];
}

/** Build the unified library for the CALLING user (availability is
 *  per-user credential truth). Live overlays (azure / cartesia /
 *  elevenlabs / playht) ride their probes' fail-open contracts: an
 *  unreachable list degrades to the static catalog, never an error. */
export async function unifiedVoiceLibrary(): Promise<VoiceLibraryResult> {
  const entries: VoiceLibraryEntry[] = [];

  for (const meta of TTS_PROVIDERS) {
    const provider = meta.id;
    let availability: VoiceLibraryEntry["availability"] = meta.requiresKey === false ? "ready" : "needs-key";
    if (provider === "zai") availability = "ready"; // the gateway default lane
    const config = { provider, baseUrl: "", apiKey: "" } as CapabilityConfig;

    if (meta.requiresKey !== false && provider !== "zai") {
      const cred = await getProviderCredential("tts", provider).catch(() => null);
      if (cred?.apiKey?.trim()) {
        availability = "ready";
        config.apiKey = cred.apiKey;
        config.baseUrl = cred.baseUrl ?? "";
      }
    }

    // Live overlays first (the account/region list is the truth — the
    // Cartesia law); the static catalog is the safety net.
    if (provider === "azure" && availability === "ready") {
      const rows = await listAzureVoices(config).catch(() => [] as AzureVoiceRow[]);
      if (rows.length > 0) {
        entries.push(...azureEntries(rows, availability));
        continue;
      }
    }
    if (provider === "cartesia" && availability === "ready") {
      const live = await listCartesiaVoices(config).catch(() => []);
      if (live.length > 0) {
        entries.push(...staticEntries(provider, live, availability).map((e) => ({ ...e, live: true })));
        continue;
      }
    }
    if (provider === "elevenlabs" && availability === "ready") {
      const live = await listElevenlabsVoices(config).catch(() => []);
      if (live.length > 0) {
        entries.push(...staticEntries(provider, live, availability).map((e) => ({ ...e, live: true })));
        continue;
      }
    }
    if (provider === "playht" && availability === "ready") {
      const live = await listPlayhtVoices(config).catch(() => []);
      if (live.length > 0) {
        entries.push(...staticEntries(provider, live, availability).map((e) => ({ ...e, live: true })));
        continue;
      }
    }

    // The static catalog (per-provider; voiceCatalog knows every provider).
    const catalog = voiceCatalog(provider, meta.models[0]?.id ?? "");
    if (provider === "kokoro" || provider === "piper") {
      entries.push(...staticEntries(provider, catalog, "http-unverified").map(e => ({ ...e, transport: "http" as const })));
    } else entries.push(...staticEntries(provider, catalog, availability));
  }

  // Check presence by exact model file set, never provider alone. A missing
  // Piper extra cannot inherit Joe's or another extra's configured status.
  const localPresence = new Map<string, VoiceLibraryEntry["availability"]>();
  for (const voice of DIRECT_VOICES) {
    const presenceKey=JSON.stringify([voice.provider,...voice.files]);
    const availability = localPresence.get(presenceKey) ?? await directVoiceAvailability(voice.provider, voice.voiceId);
    localPresence.set(presenceKey, availability);
    const extra=extraPiperVoice(voice.voiceId);
    entries.push(...staticEntries(voice.provider, [{ id: voice.voiceId, label: voice.label }], availability).map(e => ({ ...e, language:voice.locale.split("-")[0], locale: voice.locale, accent: voice.locale==="ar-JO"?"Classical Arabic":accentFromLocale(voice.locale), transport: "local-direct" as const, emotionSupport: false, ...(extra ? {commercialNote:extra.licenseNote} : {}), ...(voice.projectNarration ? {} : { auditionOnly: true }) })));
  }

  // The user's clone profiles ride the library too — they are voices, and
  // the library is the ONE catalog (the clone rows carry consent metadata).
  try {
    const profiles = await listVoiceProfiles();
    for (const p of profiles) {
      const dto = p.dto;
      const support = expressionSupport(dto.provider);
      const speakable = await cloneSynthesisAvailable(dto.id).catch(() => false);
      entries.push({
        provider: dto.provider,
        voiceId: dto.providerVoiceId,
        label: `${dto.name} — your clone`,
        language: "en",
        locale: "en",
        gender: "unknown",
        accent: "",
        styles: [],
        emotionSupport: support.styles,
        availability: speakable ? "ready" : "needs-key",
        tier: tierOf(dto.provider),
        commercialNote: COMMERCIAL_NOTES[dto.provider] ?? "Subject to the provider's terms of service.",
        live: false,
        profileId: dto.id,
        consentBasis: dto.consentBasis,
      });
    }
  } catch {
    /* clone lane unavailable (no ctx / no rows) — the library stays honest */
  }

  return {
    version: VOICE_LIBRARY_VERSION,
    entries,
    narrationStyles: NARRATION_STYLES.map((id) => ({ id, label: NARRATION_STYLE_SPECS[id].label })),
  };
}

/** The audition request — synthesis through the SAME ttsSynthesize with
 *  per-provider overrides, never switching the user's active provider. */
export async function auditionVoice(opts: {
  provider: string;
  voiceId: string;
  text?: string;
  speed?: number;
}): Promise<Buffer> {
  const meta = providerMeta("tts", opts.provider);
  if (!meta) throw new Error(`Unknown voice provider "${opts.provider}"`);
  const config: CapabilityConfig = {
    provider: opts.provider,
    baseUrl: "",
    apiKey: "",
    model: meta.models[0]?.id ?? "",
  };
  if (meta.requiresKey !== false && opts.provider !== "zai") {
    const cred = await getProviderCredential("tts", opts.provider);
    if (!cred?.apiKey?.trim()) {
      throw new Error(
        `"${meta.label}" is not configured yet — save its API key in Settings → AI Providers → Voiceover, then audition`,
      );
    }
    config.apiKey = cred.apiKey;
    config.baseUrl = cred.baseUrl ?? "";
  }
  if (opts.provider === "kokoro" || opts.provider === "piper") {
    // Keyless URL can live in the active capability setting, not a credential row.
    const saved = await getCapability("tts", { provider: opts.provider });
    config.baseUrl = saved.baseUrl ?? "";
    config.apiKey = saved.apiKey ?? "";
    config.model = saved.model || config.model;
    const { assertProviderSettingsTest } = await import("./providers/test-admission");
    assertProviderSettingsTest("tts", config, false);
  }
  // sanitizeVoice maps a foreign/stale id onto the provider's own catalog —
  // the audition is an honest sample of what THIS provider would speak.
  const { sanitizeVoice, ttsSynthesize } = await import("./providers/tts");
  const model = opts.provider === "openai" ? config.model || "gpt-4o-mini-tts" : config.model;
  const voice = sanitizeVoice(opts.provider, opts.voiceId, model);
  const speed = Math.min(2, Math.max(0.5, opts.speed && opts.speed > 0 ? opts.speed : 1));
  return ttsSynthesize({ input: opts.text?.trim() || VOICE_LIBRARY_AUDITION_TEXT, voice, speed }, config);
}

export const VOICE_LIBRARY_AUDITION_TEXT =
  "This is how I would narrate your story — clear, steady, and easy to follow.";
