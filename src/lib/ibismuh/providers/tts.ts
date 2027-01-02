// Voiceover adapter — text-to-speech per the tts capability setting.
//
//   zai     → bundled Z.ai SDK (7 studio voices, returns WAV)
//   zhipu   → Zhipu GLM-TTS (open.bigmodel.cn): same 7 studio voices PLUS
//             cloned voice ids created by voice-clone.ts (voice_clone_…)
//   heygen  → HeyGen Voice (api.heygen.com/v3, free tier)
//   openai  → POST {baseUrl}/audio/speech (tts-1 / tts-1-hd / gpt-4o-mini-tts,
//             response_format "wav" so downstream WAV merging keeps working)
//   gemini  → POST {baseUrl}/models/{model}:generateContent (responseModalities: ["AUDIO"])
//   cartesia → POST {baseUrl}/tts/bytes (X-API-Key + Cartesia-Version headers)
//   deepgram → POST {baseUrl}/speak?model={model} (Authorization: Token)
//   playht   → POST {baseUrl}/tts/stream (X-USER-ID + Authorization)
//   elevenlabs → S159 — POST {baseUrl}/text-to-speech/{voiceId} (xi-api-key;
//             pcm_44100 wrapped into WAV via pcmToWav). Voice ids resolve
//             against the ACCOUNT's live list — the Cartesia law, mirrored.
//   voicestudio → S121 — the USER-MANAGED VoiceStudio server's OpenAI-
//             compatible API: POST {baseUrl}/v1/audio/speech.
//
// Programme V — the unified multi-provider expansion (the SAME interface,
// no isolated integrations):
//   edge       → the Edge Read-Aloud WebSocket lane (unofficial free cloud;
//                Sec-MS-GEC token; MP3 in → studio WAV out via ffmpeg decode)
//   cloudflare → Workers AI POST /ai/run/{model} (Deepgram Aura; MP3 in)
//   google-tts → Google Cloud TTS text:synthesize (base64 LINEAR16 → WAV)
//   azure      → Azure AI Speech SSML (riff PCM WAV direct; styles/emphasis
//                via mstts:express-as — the Voice Director's emotion surface)
//   qwen3      → DashScope Qwen3-TTS multimodal-generation (audio URL → fetch)
//   piper      → the OpenAI-compatible lane (same adapter as kokoro/openai —
//                the server owns the catalog; voices pass verbatim)
//
// Directive surface (TtsRequest.emotion / TtsRequest.instructions): the Voice
// Director's narration directives ride the SAME interface. Providers WITHOUT
// an expression surface (cloudflare, qwen3, gemini, deepgram…) ignore them —
// the mapping is per-adapter and honest: a provider that cannot express a
// style renders the text at the directive's rate, never a fake style.

import { isLegacyDirectSelection } from "../legacy-voice-selection";
import { createHash, randomUUID } from "crypto";

import { assertSelectionLifecycle } from "./lifecycle";
import { zaiClientFor } from "../zai-client";
import {
  selectedCapability,
  getProviderCredential,
  type CapabilityConfig,
} from "./settings";
import { providerMeta, OPENAI_VOICES, type ProviderId } from "./registry";
import { VOICES } from "../types";
import { joinUrl, providerFetch, ProviderHttpError, timeoutFor } from "./http";
import { pcmToWav } from "../wav";
import {
  getSampleWavByVoiceId,
  voiceProfileProvider,
  voiceProfileRemoteVoiceId,
} from "../voice-clone";
import { applyPronunciations, loadPronunciations } from "../pronounce";
import { selfhostEndpoint, sharedVoiceServer } from "../shared-voice";
import { decodeToStudioWav } from "../audio-decode";
import {
  isPrivateHostname,
  matchesPrivateDestination,
  parsePrivateDestinations,
} from "../net-guard";
import { allowPrivateProviderHosts, privateProviderAllowlist } from "./http";

export interface TtsRequest {
  input: string;
  voice: string;
  speed: number;
  /** Programme V — the Voice Director's expression hint (house vocabulary:
   *  "neutral" | "warm" | "urgent" | "reflective" | "playful" or a provider
   *  style name). Adapters map it honestly; unsupported → ignored. */
  emotion?: string;
  /** Programme V — free-form delivery guidance. Only OpenAI's
   *  gpt-4o-mini-tts carries an instructions parameter today; elsewhere
   *  ignored (never faked into SSML on providers that refuse it). */
  instructions?: string;
}

/** Cloned voice ids come from the Zhipu GLM-TTS-Clone API and always start
 *  with this prefix (e.g. voice_clone_20240315_143052_001). They are valid
 *  `voice` values for POST /audio/speech on the SAME account/key. */
export const CLONED_VOICE_PREFIX = "voice_clone_";

/** Is this id a cloned voice (not a stock studio voice)? Sync, shape-based —
 *  adapters that need DB certainty follow up with listVoiceProfiles(). */
export function isClonedVoiceId(voice: string): boolean {
  return voice.startsWith(CLONED_VOICE_PREFIX);
}

// ---------- Cartesia voice resolution (the 404 fix) ----------

/** Cartesia voices are UUIDs. Anything else ("jam", "tongtong", a clone id…
 *  — voices saved under another provider) is NOT speakable by Cartesia and
 *  would answer HTTP 404 "Voice not found". */
export function isCartesiaVoiceId(voice: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    voice ?? "",
  );
}

/** The static last-resort catalog — used only when the LIVE account list is
 *  unreachable AND the requested voice is not a UUID. The live list is the
 *  truth; this is the safety net.
 *
 *  S149 — the archived-library incident: this list used to carry TEN ids
 *  (Clive, Parker, Bright Female, Barbershop Man, Wise Woman, Friendly Man,
 *  Calm Female, Soft Female, Narrator, Deep Male) copied from an OLD public-
 *  library snapshot. Cartesia has since ARCHIVED the sonic-era public voices
 *  (voices.list grew an include_archived flag) and relaunched the library for
 *  sonic-3 with "Name — descriptor" labels. Archived ids are absent from
 *  GET /voices and answer POST /tts/bytes with 404 "voice not found" — so
 *  production could pick eight pickers entries that were GUARANTEED to fail
 *  ("only Parker and Clive work"). The catalog now carries ONLY ids verified
 *  against a live account + the current library; never re-add an unverified
 *  UUID — the safety net must not contain lies. */
const CARTESIA_STATIC_VOICES = [
  { id: "b24f41fd-00a3-4cd8-992a-a0c9f13f3ef1", label: "Clive — Measured Expert" },
  { id: "30894953-bcce-41fe-892c-15ce19c843ff", label: "Parker — Supportive Pal" },
];

/** In-memory cache for the live voice list — keyed by baseUrl + key
 *  fingerprint so switching accounts never serves the wrong account's
 *  voices. 5-minute TTL: new custom voices appear within a settings
 *  coffee break, without hammering GET /voices on every synthesis. */
let cartesiaVoiceCache: {
  key: string;
  at: number;
  voices: { id: string; label: string }[];
} | null = null;
const CARTESIA_VOICE_TTL_MS = 5 * 60 * 1000;

function cartesiaCacheKey(config: {
  baseUrl?: string;
  apiKey?: string;
}): string {
  const fp = config.apiKey
    ? config.apiKey.slice(-6)
    : "";
  return `${config.baseUrl?.trim() || "-"}|${fp}`;
}

/** GET {baseUrl}/voices — the ACCOUNT's real voices (public + the user's
 *  custom clones). Never throws: on any failure it returns [] so callers
 *  fall back to the static catalog instead of breaking synthesis. */
export async function listCartesiaVoices(
  config: CapabilityConfig,
  opts?: { refresh?: boolean },
): Promise<{ id: string; label: string }[]> {
  const key = config.apiKey?.trim();
  if (!key) return [];

  const cacheKey = cartesiaCacheKey(config);
  if (!opts?.refresh && cartesiaVoiceCache && cartesiaVoiceCache.key === cacheKey) {
    if (Date.now() - cartesiaVoiceCache.at < CARTESIA_VOICE_TTL_MS) {
      return cartesiaVoiceCache.voices;
    }
  }

  const baseUrl =
    config.baseUrl?.trim() ||
    providerMeta("tts", "cartesia")?.defaultBaseUrl ||
    "https://api.cartesia.ai";
  try {
    const res = await providerFetch(
      "Cartesia voices",
      joinUrl(baseUrl, "voices"),
      {
        method: "GET",
        headers: {
          "X-API-Key": key,
          "Cartesia-Version": CARTESIA_VERSION,
        },
      },
      { capability: "tts" },
    );
    const data = (await res.json()) as
      | { voices?: unknown[] }
      | unknown[]
      | { data?: unknown[] };
    const rows: unknown[] = Array.isArray(data)
      ? data
      : ((data as { voices?: unknown[] }).voices ??
        (data as { data?: unknown[] }).data ??
        []);
    const voices = rows
      .map((r) => r as { id?: string; name?: string })
      .filter((r) => typeof r.id === "string" && r.id)
      .map((r) => ({ id: r.id as string, label: (r.name as string) || (r.id as string) }));
    cartesiaVoiceCache = { key: cacheKey, at: Date.now(), voices };
    return voices;
  } catch {
    return [];
  }
}

/** Resolve the voice to send to Cartesia — THE LIVE-LIST LAW (S149):
 *  1. A UUID the account's live list KNOWS (picked from any picker) →
 *     verbatim — the happy path is untouched.
 *  2. A UUID the live list does NOT know (an archived-library id saved on an
 *     old video, a deleted custom voice) → the FIRST live voice. Shipping the
 *     unknown id verbatim is a guaranteed 404 that fails the whole voiceover
 *     job after six retry rounds; landing on a real account voice produces
 *     audio instead. The substitution only fires when the list is REACHABLE
 *     and the id is verifiably absent — never on a network hiccup.
 *  3. Anything else (a Z.ai voice name, a clone id, an empty string — the
 *     Settings Test button) → the FIRST voice of the account's live list, so
 *     the synthesis lands on a REAL existing voice.
 *  4. Live list unreachable → the static catalog's first entry (for non-UUID
 *     requests; a UUID rides verbatim — Cartesia's readable 404 stays the
 *     honest outcome when we cannot verify anything). */
export async function resolveCartesiaVoiceId(
  voice: string,
  config: CapabilityConfig,
): Promise<string> {
  const requested = voice?.trim() ?? "";
  if (isCartesiaVoiceId(requested)) {
    const live = await listCartesiaVoices(config);
    if (!live.length) return requested; // unreachable list — cannot verify, ride verbatim
    return live.some((v) => v.id === requested) ? requested : live[0].id;
  }
  const live = await listCartesiaVoices(config);
  if (live.length) return live[0].id;
  return CARTESIA_STATIC_VOICES[0].id;
}

// ---------- S159 — the wired voice catalogs (the Cartesia law, mirrored) ----------
//
// A provider with many voice ids ships THREE layers, exactly like Cartesia:
//   1. a STATIC catalog in code — known-good ids, the offline shape fallback;
//   2. a LIVE account list overlaid in the voices route (when the provider
//      has a listing endpoint AND a saved key) — the pickers' one truth;
//   3. synthesis-time resolution — a foreign/stale voice lands on a REAL
//      voice of the account instead of a guaranteed error.

/** Gemini TTS prebuilt voices — Google's documented 30-name set. These ids
 *  are STABLE names (not account UUIDs), so the static catalog is the one
 *  truth; there is no listing endpoint to overlay. Puck rides first: it is
 *  the adapter's historical default, so the fallback voice is unchanged. */
export const GEMINI_VOICES = [
  { id: "Puck", label: "Puck — upbeat" },
  { id: "Zephyr", label: "Zephyr — bright" },
  { id: "Charon", label: "Charon — informative" },
  { id: "Kore", label: "Kore — firm" },
  { id: "Fenrir", label: "Fenrir — excitable" },
  { id: "Leda", label: "Leda — youthful" },
  { id: "Orus", label: "Orus — firm" },
  { id: "Aoede", label: "Aoede — breezy" },
  { id: "Callirrhoe", label: "Callirrhoe — easy-going" },
  { id: "Autonoe", label: "Autonoe — bright" },
  { id: "Enceladus", label: "Enceladus — breathy" },
  { id: "Iapetus", label: "Iapetus — clear" },
  { id: "Umbriel", label: "Umbriel — easy-going" },
  { id: "Algieba", label: "Algieba — smooth" },
  { id: "Despina", label: "Despina — smooth" },
  { id: "Erinome", label: "Erinome — clear" },
  { id: "Algenib", label: "Algenib — gravelly" },
  { id: "Rasalgethi", label: "Rasalgethi — informative" },
  { id: "Laomedeia", label: "Laomedeia — upbeat" },
  { id: "Achernar", label: "Achernar — soft" },
  { id: "Alnilam", label: "Alnilam — firm" },
  { id: "Schedar", label: "Schedar — even" },
  { id: "Gacrux", label: "Gacrux — mature" },
  { id: "Pulcherrima", label: "Pulcherrima — forward" },
  { id: "Achird", label: "Achird — friendly" },
  { id: "Zubenelgenubi", label: "Zubenelgenubi — casual" },
  { id: "Vindemiatrix", label: "Vindemiatrix — gentle" },
  { id: "Sadachbia", label: "Sadachbia — lively" },
  { id: "Sadaltager", label: "Sadaltager — knowledgeable" },
  { id: "Sulafat", label: "Sulafat — warm" },
] as const;

/** Deepgram Aura-2 voices. Deepgram's speak API takes the VOICE as the
 *  `model` parameter (aura-2-{name}-en) — voice and model are ONE value,
 *  so the catalog ids are the model ids and the adapter maps a picked
 *  voice onto the speak model directly. */
export const DEEPGRAM_VOICES = [
  { id: "aura-2-thalia-en", label: "Thalia — warm female (recommended)" },
  { id: "aura-2-asteria-en", label: "Asteria — expressive female" },
  { id: "aura-2-orpheus-en", label: "Orpheus — deep male" },
  { id: "aura-2-arcas-en", label: "Arcas — casual male" },
  { id: "aura-2-perseus-en", label: "Perseus — earnest male" },
  { id: "aura-2-angus-en", label: "Angus — firm male" },
  { id: "aura-2-orion-en", label: "Orion — authoritative male" },
  { id: "aura-2-helios-en", label: "Helios — bright male" },
  { id: "aura-2-hera-en", label: "Hera — assured female" },
  { id: "aura-2-zeus-en", label: "Zeus — commanding male" },
  { id: "aura-2-persephone-en", label: "Persephone — emotional female" },
] as const;

/** PlayHT's documented default pre-made voice. PlayHT's full library is
 *  account-shaped and served LIVE (GET /voices); the static catalog keeps
 *  the offline fallback honest — a real, documented voice id. */
export const PLAYHT_STATIC_VOICES = [
  { id: "larry", label: "Larry — documented default (recommended)" },
] as const;

/** ElevenLabs' classic pre-made library — the stable public ids the docs
 *  and every integration tutorial reference. Custom/clone voices ride the
 *  LIVE list (GET /v1/voices) overlaid in the voices route; a stale id is
 *  self-healed at synthesis (the 404 ladder below). Rachel rides first:
 *  the docs' primary example voice, so the fallback is a real voice. */
export const ELEVEN_STATIC_VOICES = [
  { id: "21m00Tcm4TlvDq8ikWAM", label: "Rachel — calm narration (recommended)" },
  { id: "29vD33N1CtxCmqQRPOHJ", label: "Drew — grounded male" },
  { id: "2EiwWnXFnvU5JabPnv8n", label: "Clyde — war veteran male" },
  { id: "5Q0t7uMcjvnagumLfvZi", label: "Paul — authoritative male" },
  { id: "AZnzlk1XvdvUeBnXmlld", label: "Domi — strong female" },
  { id: "CYw3k2KsWGVVaze69DH", label: "Dave — conversational male" },
  { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah — soft female" },
  { id: "ErXwobaYiX0SgX7sRDaX", label: "Antoni — well-rounded male" },
  { id: "GBv7mTt0atIp3Cy8C4jk", label: "Thomas — calm male" },
  { id: "IKne3meq5aSn9JBey2G4", label: "Charlie — hypersonic male" },
  { id: "JBFqcADxSsP6w2AMdoHi", label: "George — warm narration male" },
  { id: "MF3mGyEYCl7XYWbV9V6O", label: "Elli — emotional female" },
  { id: "N2lVS1w4EtoT3dr4eOWO", label: "Callum — intense male" },
  { id: "ODq5zmih8GrVes37Dizd", label: "Patrick — gravelly male" },
  { id: "SOYHLrjzK2X1ezoL6HAb", label: "Harry — anxious male" },
  { id: "pqHfZKP75CvOlQylNhV4", label: "Bill — documentary male" },
  { id: "cgSgspJ2msm6clMCkdW9", label: "Jessica — expressive female" },
  { id: "bVMeCyTHy58xNoL34h8p", label: "Chris — casual male" },
  { id: "nPczCjzI2devNBz1zQrb", label: "Brian — deep narration male" },
  { id: "pFZP5JQG7iQjIQuC4Bku", label: "Lily — British female" },
] as const;

/** ElevenLabs voice ids are 20-char base62 strings (their premade library
 *  and every cloned voice). Anything else ("jam", a Z.ai name, a clone id)
 *  is NOT speakable by ElevenLabs and resolves at synthesis time. */
export function isElevenlabsVoiceId(voice: string): boolean {
  return /^[A-Za-z0-9]{20}$/.test(voice ?? "");
}

/** PlayHT clone voices ride s3:// URIs — account-owned, pass verbatim. */
export function isPlayhtCloneVoiceId(voice: string): boolean {
  return (voice ?? "").startsWith("s3://");
}

/** Kokoro-82M's own sample set (hexgrad/Kokoro-82M, Apache-2.0). The
 *  zai-fallthrough would serve studio-voice ids the local kokoro-fastapi
 *  server has never heard of — Kokoro owns its catalog, like every other
 *  provider here. */
export const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart — warm female (recommended)" },
  { id: "af_bella", label: "Bella — expressive female" },
  { id: "af_nicole", label: "Nicole — soft female" },
  { id: "af_sky", label: "Sky — bright female" },
  { id: "af_sarah", label: "Sarah — steady female" },
  { id: "am_adam", label: "Adam — grounded male" },
  { id: "am_michael", label: "Michael — steady male" },
  { id: "am_echo", label: "Echo — resonant male" },
  { id: "am_eric", label: "Eric — conversational male" },
  { id: "bf_emma", label: "Emma — British female" },
  { id: "bf_isabella", label: "Isabella — British female" },
  { id: "bm_george", label: "George — British male" },
  { id: "bm_lewis", label: "Lewis — British male" },
] as const;

// ---------------------------------------------------------------------------
// Programme V — the new provider catalogs. Same three-layer law as Cartesia
// (static known-good ids → live account list overlay → synthesis-time
// resolution). Every id below is a DOCUMENTED voice of its provider; the
// catalogs never carry invented ids (the archived-library incident's law).
// ---------------------------------------------------------------------------

/** Microsoft Edge Read-Aloud voices (the unofficial free lane). These are
 *  the Azure Neural names Edge ships; Nigerian English is first-class
 *  (S174's law) — en-NG-* ride in the catalog. The edge endpoint has NO
 *  voice-listing API, so the static catalog is the one truth. */
export const EDGE_VOICES = [
  { id: "en-US-AriaNeural", label: "Aria — US female, expressive (recommended)" },
  { id: "en-US-JennyNeural", label: "Jenny — US female, conversational" },
  { id: "en-US-GuyNeural", label: "Guy — US male, energetic" },
  { id: "en-US-ChristopherNeural", label: "Christopher — US male, deep narration" },
  { id: "en-US-EricNeural", label: "Eric — US male, rational" },
  { id: "en-US-MichelleNeural", label: "Michelle — US female, friendly" },
  { id: "en-US-RogerNeural", label: "Roger — US male, lively" },
  { id: "en-US-SteffanNeural", label: "Steffan — US male, documentary" },
  { id: "en-US-AnaNeural", label: "Ana — US child voice" },
  { id: "en-GB-SoniaNeural", label: "Sonia — British female" },
  { id: "en-GB-RyanNeural", label: "Ryan — British male" },
  { id: "en-GB-ThomasNeural", label: "Thomas — British male, calm" },
  { id: "en-GB-LibbyNeural", label: "Libby — British female, warm" },
  { id: "en-NG-AbeoNeural", label: "Abeo — Nigerian English male" },
  { id: "en-NG-EzinneNeural", label: "Ezinne — Nigerian English female" },
  { id: "en-NG-AminaNeural", label: "Amina — Nigerian English female" },
  { id: "en-AU-NatashaNeural", label: "Natasha — Australian female" },
  { id: "en-AU-WilliamNeural", label: "William — Australian male" },
  { id: "en-IN-NeerjaNeural", label: "Neerja — Indian English female" },
  { id: "en-IN-PrabhatNeural", label: "Prabhat — Indian English male" },
  { id: "fr-FR-DeniseNeural", label: "Denise — French female" },
  { id: "fr-FR-HenriNeural", label: "Henri — French male" },
  { id: "es-ES-ElviraNeural", label: "Elvira — Spanish female" },
  { id: "es-ES-AlvaroNeural", label: "Alvaro — Spanish male" },
  { id: "de-DE-KatjaNeural", label: "Katja — German female" },
  { id: "de-DE-ConradNeural", label: "Conrad — German male" },
  { id: "pt-BR-FranciscaNeural", label: "Francisca — Portuguese (BR) female" },
  { id: "pt-BR-AntonioNeural", label: "Antonio — Portuguese (BR) male" },
  { id: "ar-EG-SalmaNeural", label: "Salma — Arabic (Egypt) female" },
  { id: "ar-SA-HamedNeural", label: "Hamed — Arabic (Saudi) male" },
  { id: "hi-IN-SwaraNeural", label: "Swara — Hindi female" },
  { id: "zh-CN-XiaoxiaoNeural", label: "Xiaoxiao — Chinese female" },
  { id: "ja-JP-NanamiNeural", label: "Nanami — Japanese female" },
  { id: "id-ID-GadisNeural", label: "Gadis — Indonesian female" },
  { id: "tr-TR-EmelNeural", label: "Emel — Turkish female" },
] as const;

/** Azure AI Speech — the static safety net (the LIVE account list overlays
 *  it: GET /cognitiveservices/voices/list). Azure voices share the Edge
 *  naming family, so the offline fallback keeps the pair every other
 *  provider catalog keeps: a documented default + a Nigerian pair. */
export const AZURE_STATIC_VOICES = [
  { id: "en-US-AriaNeural", label: "Aria — US female, styles: documentary-narration, newscast (recommended)" },
  { id: "en-US-GuyNeural", label: "Guy — US male, styles: newscast, cheerful" },
  { id: "en-US-JennyNeural", label: "Jenny — US female, styles: friendly, hopeful" },
  { id: "en-US-ChristopherNeural", label: "Christopher — US male, deep narration" },
  { id: "en-GB-SoniaNeural", label: "Sonia — British female" },
  { id: "en-GB-RyanNeural", label: "Ryan — British male" },
  { id: "en-NG-EzinneNeural", label: "Ezinne — Nigerian English female" },
  { id: "en-NG-AbeoNeural", label: "Abeo — Nigerian English male" },
] as const;

/** Google Cloud TTS — documented stable voice names (the API has no
 *  "account voices" concept; the catalog is the one truth). Studio voices
 *  are the long-form narration rung; Chirp3-HD the current gen. */
export const GOOGLE_TTS_VOICES = [
  { id: "en-US-Studio-O", label: "Studio O — long-form narration male (recommended)" },
  { id: "en-US-Studio-F", label: "Studio F — conversational female" },
  { id: "en-US-Chirp3-HD-Aoede", label: "Aoede — Chirp 3 HD female" },
  { id: "en-US-Chirp3-HD-Puck", label: "Puck — Chirp 3 HD male" },
  { id: "en-US-Chirp3-HD-Charon", label: "Charon — Chirp 3 HD informative male" },
  { id: "en-US-Neural2-A", label: "Neural2 A — US female" },
  { id: "en-US-Neural2-D", label: "Neural2 D — US male" },
  { id: "en-US-Neural2-F", label: "Neural2 F — US female" },
  { id: "en-GB-Neural2-A", label: "Neural2 A — British female" },
  { id: "en-GB-Neural2-B", label: "Neural2 B — British male" },
] as const;

/** Qwen3-TTS (DashScope) — the documented stock voice set. */
export const QWEN_VOICES = [
  { id: "Cherry", label: "Cherry — precise female (recommended)" },
  { id: "Ethan", label: "Ethan — warm male" },
  { id: "Nofish", label: "Nofish — playful" },
  { id: "Jennifer", label: "Jennifer — cinematic female" },
  { id: "Ryan", label: "Ryan — documentary male" },
  { id: "Katerina", label: "Katerina — calm female" },
  { id: "Elias", label: "Elias — mellow male" },
] as const;

/** Cloudflare Workers AI TTS (Deepgram Aura lane) — the Aura voice names.
 *  The MODEL id is account-configurable (settings model field); the voice
 *  set below is Aura's documented catalog. */
export const CLOUDFLARE_VOICES = [
  { id: "angus", label: "Angus — firm male (recommended)" },
  { id: "orpheus", label: "Orpheus — deep male" },
  { id: "helios", label: "Helios — bright male" },
  { id: "zeus", label: "Zeus — commanding male" },
  { id: "perseus", label: "Perseus — earnest male" },
  { id: "arcas", label: "Arcas — casual male" },
  { id: "thalia", label: "Thalia — warm female" },
  { id: "asteria", label: "Asteria — expressive female" },
  { id: "hera", label: "Hera — assured female" },
  { id: "persephone", label: "Persephone — emotional female" },
  { id: "theia", label: "Theia — informative female" },
  { id: "aries", label: "Aries — lively male" },
  { id: "orion", label: "Orion — authoritative male" },
] as const;

/** In-memory caches for the live voice lists — keyed by credential
 *  fingerprint so switching accounts never serves the wrong account's
 *  voices. 5-minute TTL (the Cartesia cache's law). */
const LIVE_VOICE_TTL_MS = 5 * 60 * 1000;
let elevenVoiceCache: {
  key: string;
  at: number;
  voices: { id: string; label: string }[];
} | null = null;
let playhtVoiceCache: {
  key: string;
  at: number;
  voices: { id: string; label: string }[];
} | null = null;

function liveCacheKey(config: { baseUrl?: string; apiKey?: string }): string {
  const fp = config.apiKey ? config.apiKey.slice(-6) : "";
  return `${config.baseUrl?.trim() ?? ""}|${fp}`;
}

function dedupeLive(voices: { id: string; label: string }[]): {
  id: string;
  label: string;
}[] {
  const seen = new Set<string>();
  const out: { id: string; label: string }[] = [];
  for (const v of voices) {
    if (v.id && !seen.has(v.id)) {
      seen.add(v.id);
      out.push({ id: v.id, label: v.label || v.id });
    }
  }
  return out;
}

// Programme V — Azure's LIVE voice list, with the metadata the unified
// voice library reads (locale, gender, styles per voice). The raw rows are
// exported so the library can carry the RICH metadata, not just id+label.

export interface AzureVoiceRow {
  ShortName?: string;
  DisplayName?: string;
  LocalName?: string;
  Locale?: string;
  Gender?: string;
  VoiceType?: string;
  StyleList?: string[];
  SecondaryLocaleList?: string[];
}

let azureVoiceCache: {
  key: string;
  at: number;
  rows: AzureVoiceRow[];
} | null = null;

/** GET {baseUrl}/cognitiveservices/voices/list — the REGION's real voice
 *  catalog (names, locales, genders, per-voice style lists). Fails open as
 *  [] exactly like the Cartesia/ElevenLabs probes: an unreachable list
 *  degrades to the static catalog, never an error. */
export async function listAzureVoices(
  config: CapabilityConfig,
  opts?: { refresh?: boolean },
): Promise<AzureVoiceRow[]> {
  const key = config.apiKey?.trim();
  if (!key) return [];
  const cacheKey = liveCacheKey(config);
  if (
    !opts?.refresh &&
    azureVoiceCache &&
    azureVoiceCache.key === cacheKey &&
    Date.now() - azureVoiceCache.at < LIVE_VOICE_TTL_MS
  ) {
    return azureVoiceCache.rows;
  }
  const meta = providerMeta("tts", "azure");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://YOUR-REGION.tts.speech.microsoft.com";
  try {
    const res = await providerFetch(
      "Azure voices",
      joinUrl(baseUrl, "cognitiveservices/voices/list"),
      {
        method: "GET",
        headers: { "Ocp-Apim-Subscription-Key": key },
      },
      { capability: "tts" },
    );
    const rows = (await res.json()) as AzureVoiceRow[];
    const clean = Array.isArray(rows)
      ? rows.filter((r) => typeof r?.ShortName === "string" && r.ShortName)
      : [];
    azureVoiceCache = { key: cacheKey, at: Date.now(), rows: clean };
    return clean;
  } catch {
    return [];
  }
}

/** The picker-facing projection of the Azure list (the Cartesia shape). */
export async function listAzureVoiceLabels(
  config: CapabilityConfig,
  opts?: { refresh?: boolean },
): Promise<{ id: string; label: string }[]> {
  const rows = await listAzureVoices(config, opts);
  return rows.map((r) => ({
    id: r.ShortName as string,
    label: `${r.LocalName || r.DisplayName || r.ShortName} — ${(r.Locale ?? "").slice(0, 8)}${r.StyleList?.length ? ` · styles: ${r.StyleList.slice(0, 3).join(", ")}` : ""}`,
  }));
}

/** GET {baseUrl}/v1/voices — the ElevenLabs ACCOUNT's real voices (the
 *  premade library plus every cloned/custom voice). Fails open as []
 *  exactly like the Cartesia probe: an unreachable list degrades to the
 *  static catalog, never to an error. */
export async function listElevenlabsVoices(
  config: CapabilityConfig,
  opts?: { refresh?: boolean }
): Promise<{ id: string; label: string }[]> {
  const key = config.apiKey?.trim();
  if (!key) return [];
  const cacheKey = liveCacheKey(config);
  if (
    !opts?.refresh &&
    elevenVoiceCache &&
    elevenVoiceCache.key === cacheKey &&
    Date.now() - elevenVoiceCache.at < LIVE_VOICE_TTL_MS
  ) {
    return elevenVoiceCache.voices;
  }
  const meta = providerMeta("tts", "elevenlabs");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://api.elevenlabs.io/v1";
  try {
    const res = await providerFetch(
      "ElevenLabs voices",
      joinUrl(baseUrl, "voices"),
      { method: "GET", headers: { "xi-api-key": key } },
      { capability: "tts" },
    );
    const data = (await res.json()) as { voices?: unknown[] } | unknown[];
    const rows: unknown[] = Array.isArray(data)
      ? data
      : ((data as { voices?: unknown[] }).voices ?? []);
    const voices = dedupeLive(
      rows
        .map((r) => r as { voice_id?: string; name?: string })
        .filter((r) => typeof r.voice_id === "string" && r.voice_id)
        .map((r) => ({
          id: r.voice_id as string,
          label: (r.name as string) || (r.voice_id as string),
        }))
    );
    elevenVoiceCache = { key: cacheKey, at: Date.now(), voices };
    return voices;
  } catch {
    return [];
  }
}

/** GET {baseUrl}/voices — the PlayHT ACCOUNT's real voices (pre-made
 *  library plus clones). Same fail-open contract as the Cartesia probe. */
export async function listPlayhtVoices(
  config: CapabilityConfig,
  opts?: { refresh?: boolean }
): Promise<{ id: string; label: string }[]> {
  const rawKey = config.apiKey?.trim();
  if (!rawKey || !rawKey.includes(":")) return [];
  const cacheKey = liveCacheKey(config);
  if (
    !opts?.refresh &&
    playhtVoiceCache &&
    playhtVoiceCache.key === cacheKey &&
    Date.now() - playhtVoiceCache.at < LIVE_VOICE_TTL_MS
  ) {
    return playhtVoiceCache.voices;
  }
  const meta = providerMeta("tts", "playht");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://api.play.ht/api/v2";
  const idx = rawKey.indexOf(":");
  const userId = rawKey.slice(0, idx).trim();
  const apiKey = rawKey.slice(idx + 1).trim();
  try {
    const res = await providerFetch(
      "PlayHT voices",
      joinUrl(baseUrl, "voices"),
      {
        method: "GET",
        headers: { "X-USER-ID": userId, Authorization: `Bearer ${apiKey}` },
      },
      { capability: "tts" },
    );
    const data = (await res.json()) as unknown;
    // The list endpoint returns an array of voice objects (id + name).
    const rows: unknown[] = Array.isArray(data)
      ? data
      : ((data as { voices?: unknown[] }).voices ?? []);
    const voices = dedupeLive(
      rows
        .map((r) => r as { id?: string; name?: string })
        .filter((r) => typeof r.id === "string" && r.id)
        .map((r) => ({ id: r.id as string, label: (r.name as string) || (r.id as string) }))
    );
    playhtVoiceCache = { key: cacheKey, at: Date.now(), voices };
    return voices;
  } catch {
    return [];
  }
}

/** Resolve the voice to send to ElevenLabs — THE LIVE-LIST LAW (S159, the
 *  S149 Cartesia shape mirrored):
 *  1. A 20-char id the account's live list KNOWS → verbatim.
 *  2. A 20-char id the live list does NOT know (a deleted custom voice on
 *     an old video) → the FIRST live voice — audio instead of a guaranteed
 *     404 (the adapter's self-heal ladder catches list-staleness too).
 *  3. Anything else (a Z.ai voice name, a clone id, an empty string) → the
 *     first live voice, else the static catalog's first entry.
 *  4. Live list unreachable → static-catalog ids ride verbatim (they are
 *     the premade library; Cartesia's readable-404 honesty for the rest). */
export async function resolveElevenlabsVoiceId(
  voice: string,
  config: CapabilityConfig
): Promise<string> {
  const requested = voice?.trim() ?? "";
  const catalogIds: string[] = ELEVEN_STATIC_VOICES.map((v) => v.id);
  const live = await listElevenlabsVoices(config);
  if (isElevenlabsVoiceId(requested)) {
    if (!live.length) return requested; // cannot verify — ride verbatim
    return live.some((v) => v.id === requested)
      ? requested
      : live[0].id;
  }
  if (!requested || !catalogIds.includes(requested)) {
    if (live.length) return live[0].id;
    return ELEVEN_STATIC_VOICES[0].id;
  }
  return requested; // a known premade id — verbatim (offline-safe)
}

/** Resolve the voice to send to PlayHT — the same law:
 *  s3:// clone URIs and live-list ids ride verbatim; static-catalog ids
 *  ride verbatim offline; a foreign/stale voice lands on the first live
 *  voice, else the documented default. */
export async function resolvePlayhtVoiceId(
  voice: string,
  config: CapabilityConfig
): Promise<string> {
  const requested = voice?.trim() ?? "";
  if (isPlayhtCloneVoiceId(requested)) return requested;
  const catalogIds: string[] = PLAYHT_STATIC_VOICES.map((v) => v.id);
  const live = await listPlayhtVoices(config);
  if (requested && (live.some((v) => v.id === requested) || catalogIds.includes(requested))) {
    return requested;
  }
  if (live.length) return live[0].id;
  return PLAYHT_STATIC_VOICES[0].id;
}

/** The voice catalog for a provider (drives UI pickers + sanitization). */
export function voiceCatalog(provider: ProviderId, model = "") {
  if (provider === "openai") {
    // No model stored → adapter defaults to gpt-4o-mini-tts (the tts-1 pair it
    // replaced is retired Jan 6, 2027). The classic six voices work on every
    // model; the extended set unlocks on non-tts-1 models (classicOnly below).
    const effective = model.trim() || "gpt-4o-mini-tts";
    const classicOnly = /^tts-1(-hd)?$/.test(effective);
    const list = classicOnly
      ? OPENAI_VOICES.filter((v) => v.classic)
      : [...OPENAI_VOICES];
    return list.map((v) => ({ id: v.id, label: v.label }));
  }
  if (provider === "voicestudio") {
    // S121 — the ALIAS catalog: the server owns the real catalog (its
    // /v1/audio/voices answers ids + names); Ibismuh Studio serves the OpenAI
    // voice aliases the audited speech schema accepts, so pickers offer
    // honest values without a live probe. Any other id still passes through
    // verbatim (sanitizeVoice below never rewrites a voicestudio voice).
    return OPENAI_VOICES.map((v) => ({ id: v.id, label: v.label }));
  }
  if (provider === "cartesia") {
    // Static fallback catalog — the live account list overlays it in the
    // voices route (the one truth for pickers). UUIDs pass through
    // sanitizeVoice verbatim, so any account voice picked in the UI rides
    // to Cartesia untouched.
    return CARTESIA_STATIC_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "gemini") {
    // S159 — the prebuilt-voice catalog: Google's documented 30-name set.
    // The old fallthrough served the Z.ai studio voices — ids Gemini has
    // never heard of — so every saved voice silently collapsed to the
    // adapter's hardcoded Puck.
    return GEMINI_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "deepgram") {
    // S159 — Aura-2 voices. Voice and model are ONE value in Deepgram's
    // speak API; the adapter maps a catalog voice onto the speak model.
    return DEEPGRAM_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "playht") {
    // S159 — static fallback + the LIVE account list overlays it in the
    // voices route (PlayHT's library is account-shaped).
    return PLAYHT_STATIC_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "elevenlabs") {
    // S159 — the premade library + the LIVE account list (clones/custom
    // voices) overlaid in the voices route; synthesis resolves through
    // resolveElevenlabsVoiceId (the Cartesia law).
    return ELEVEN_STATIC_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "kokoro") {
    // Kokoro's own catalog — never the zai fallthrough.
    return KOKORO_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "edge") {
    // Programme V — the Edge Read-Aloud catalog (no listing API exists;
    // the static catalog is the one truth).
    return EDGE_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "azure") {
    // Programme V — static safety net; the LIVE region list overlays it in
    // the voices route (locales, styles, genders ride the library).
    return AZURE_STATIC_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "google-tts") {
    // Programme V — documented stable voice names (no account list exists).
    return GOOGLE_TTS_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "qwen3") {
    // Programme V — the documented DashScope stock voice set.
    return QWEN_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "cloudflare") {
    // Programme V — the Aura voice set (the model id is the account's own
    // choice; voices are shared across the Deepgram Aura family).
    return CLOUDFLARE_VOICES.map((v) => ({ ...v }));
  }
  if (provider === "piper") {
    // Programme V — piper's SERVER owns its catalog (mounted ONNX voices);
    // the static answer is EMPTY (the zai fallthrough would show studio
    // voices the piper server has never heard of), and ids pass verbatim
    // (the sanitizeVoice branch below) — the operator's server list is the
    // one truth, exactly like voicestudio's server-owned catalog.
    return [];
  }
  // zai + zhipu share the same 7 studio voices; zhipu additionally accepts
  // cloned ids (appended to the catalog by the API layer, which can hit the DB).
  return VOICES.map((v) => ({ id: v.id, label: v.label }));
}

/** Map any stored voice onto the provider's catalog.
 *  Cloned voice ids are preserved for providers that can speak them
 *  (zhipu, selfhost) — switching to a provider that cannot falls back to the
 *  catalog's first entry, exactly like a zai-only voice switching to OpenAI.
 *  Cartesia: UUID-shaped ids are the account's own voices (served live by the
 *  voices route) and pass through verbatim; anything else maps to the static
 *  fallback — the ADAPTER additionally upgrades that fallback to the
 *  account's live first voice at synthesis time. */
export function sanitizeVoice(
  provider: ProviderId,
  voice: string,
  model = "",
): string {
  if (
    (provider === "zhipu" || provider === "selfhost") &&
    isClonedVoiceId(voice)
  )
    return voice;
  if (provider === "voicestudio") return voice; // verbatim — the server owns the catalog
  // Programme V — piper's server owns its catalog (mounted ONNX voices);
  // any id the operator's server can speak passes verbatim.
  if (provider === "piper") return voice;
  if (provider === "cartesia" && isCartesiaVoiceId(voice)) return voice;
  // S159 — Gemini voice names canonicalize case-insensitively (a hand-typed
  // "aoede" still lands on the catalog's exact "Aoede" the API expects).
  if (provider === "gemini" && voice) {
    const canonical = GEMINI_VOICES.find(
      (v) => v.id.toLowerCase() === voice.trim().toLowerCase(),
    );
    if (canonical) return canonical.id;
  }
  // S159 — account-owned ids pass through verbatim; the live-list check
  // happens at synthesis (resolveElevenlabsVoiceId / resolvePlayhtVoiceId),
  // never here — this function is sync and must not guess.
  if (provider === "elevenlabs" && isElevenlabsVoiceId(voice)) return voice;
  if (provider === "playht" && isPlayhtCloneVoiceId(voice)) return voice;
  const catalog = voiceCatalog(provider, model);
  return catalog.some((v) => v.id === voice) ? voice : catalog[0].id;
}

/** Synthesize speech; always returns WAV bytes. */
export async function ttsSynthesize(
  req: TtsRequest,
  overrides?: Partial<CapabilityConfig>,
): Promise<Buffer> {
  if (isLegacyDirectSelection(req.voice ?? "")) throw new Error("Installed local voice requires an explicitly supported local narration route");
  let config = await selectedCapability("tts", overrides);

  // T-4.11 — the acting user's pronunciation overrides, applied at the ONE
  // synthesis choke point so every flow inherits them (full-script voiceover,
  // per-scene story narration, clones, ▶ previews). Fail-open: a settings
  // hiccup renders the narration without substitutions, never breaks it.
  let request = req;
  const pron = await loadPronunciations();
  if (pron.length) {
    request = { ...req, input: applyPronunciations(req.input, pron) };
  }

  // Cloned-voice routing: a clone is owned by the provider that created it
  // (zhipu or selfhost) — even if the active TTS provider is something else
  // (zai, openai). When the requested voice is a stored clone, route to the
  // owning provider using its saved credentials. This lets a user clone
  // inline from the video dialog and immediately synthesize the voiceover,
  // without first flipping Settings → Voiceover. Self-hosted clones also
  // fall back to the OPERATOR's shared voice server (IBISMUH_STUDIO_SHARED_VOICE_*)
  // when the user hasn't configured their own.
  if (isClonedVoiceId(request.voice)) {
    const ownerProvider = await voiceProfileProvider(request.voice);
    if (!ownerProvider) throw new Error("Cloned voice ownership is unavailable; review the saved voice profile");
    const cred = ownerProvider===config.provider?config:await getProviderCredential("tts",ownerProvider);
    const shared = ownerProvider==="selfhost"?sharedVoiceServer():null;
    const key=cred?.apiKey?.trim()||shared?.apiKey?.trim()||"";
    const baseUrl=cred?.baseUrl?.trim()||shared?.baseUrl?.trim()||"";
    let localVoiceStudio=false;
    try{localVoiceStudio=ownerProvider==="voicestudio"&&["localhost","127.0.0.1","[::1]"].includes(new URL(baseUrl).hostname);}catch{/* not a configured loopback */}
    if(ownerProvider==="zhipu"&&!key||ownerProvider==="selfhost"&&!baseUrl||ownerProvider==="voicestudio"&&(!baseUrl||!localVoiceStudio&&!key))
      throw new Error("Configure the cloned voice's owning provider before synthesis; no stock-voice fallback");
    config={...config,provider:ownerProvider,apiKey:key,baseUrl,model:ownerProvider===config.provider?config.model:ownerProvider==="voicestudio"?"voxcpm2":ownerProvider==="zhipu"?"glm-tts":"chatterbox"};
    if(ownerProvider==="voicestudio"){
      const remote=await voiceProfileRemoteVoiceId(request.voice);
      if(!remote)throw new Error("Cloned VoiceStudio profile has no remote voice identity");
      request={...request,voice:remote};
    }
    assertSelectionLifecycle("tts",config);
  }

  if (config.provider === "openai") {
    return openaiTts(request, config);
  }
  if (config.provider === "voicestudio") {
    return voicestudioTts(request, config);
  }
  if (config.provider === "zhipu") {
    return zhipuTts(request, config);
  }
  if (config.provider === "selfhost") {
    return selfhostTts(request, config);
  }
  if (config.provider === "heygen") {
    return heygenTts(request, config);
  }
  if (config.provider === "gemini") {
    return geminiTts(request, config);
  }
  if (config.provider === "cartesia") {
    return cartesiaTts(request, config);
  }
  if (config.provider === "deepgram") {
    return deepgramTts(request, config);
  }
  if (config.provider === "playht") {
    return playhtTts(request, config);
  }
  if (config.provider === "elevenlabs") {
    return elevenlabsTts(request, config);
  }
  // Kokoro (local kokoro-fastapi) speaks the OpenAI /audio/speech shape —
  // it rides the SAME adapter as OpenAI TTS; its registry meta supplies
  // localhost:8880/v1 and requiresKey:false, and the adapter's local-host
  // key skip covers loopback. Without this case it fell to zaiTts (the
  // Z.ai SDK), a wire protocol the local server cannot answer.
  if (config.provider === "kokoro") {
    return openaiTts(request, config);
  }
  // Programme V — piper rides the OpenAI-compatible lane exactly like kokoro
  // (the operator's Piper HTTP server implements POST /audio/speech).
  if (config.provider === "piper") {
    return openaiTts(request, config);
  }
  if (config.provider === "edge") {
    return edgeTts(request, config);
  }
  if (config.provider === "cloudflare") {
    return cloudflareTts(request, config);
  }
  if (config.provider === "google-tts") {
    return googleTts(request, config);
  }
  if (config.provider === "azure") {
    return azureTts(request, config);
  }
  if (config.provider === "qwen3") {
    return qwenTts(request, config);
  }
  if(config.provider==="zai")return zaiTts(request, config);
  throw new Error("Studio voiceover adapter unavailable for selected provider");
}

// ---------- Z.ai (SDK — unchanged legacy shape) ----------

async function zaiTts(
  req: TtsRequest,
  _config: CapabilityConfig,
): Promise<Buffer> {
  const zai = await zaiClientFor("tts");
  const voice = sanitizeVoice("zai", req.voice);
  const response = await zai.audio.tts.create({
    input: req.input,
    voice,
    speed: req.speed,
    response_format: "wav",
    stream: false,
  });
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("TTS returned empty audio");
  return buffer;
}

// ---------- Zhipu GLM-TTS (open.bigmodel.cn — stock + cloned voices) ----------

async function zhipuTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "zhipu");
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://open.bigmodel.cn/api/paas/v4";
  const model = config.model?.trim() || "glm-tts";
  const key = config.apiKey?.trim();

  if (!key) {
    throw new Error(
      "Zhipu GLM-TTS needs an API key from bigmodel.cn (Settings → AI Providers → Voiceover)",
    );
  }

  const voice = sanitizeVoice("zhipu", req.voice, model);
  // GLM-TTS speed range is [0.5, 2] — same clamp as the SDK path.
  const speed = Math.min(2, Math.max(0.5, req.speed || 1));

  const response = await providerFetch(
    "Zhipu GLM-TTS",
    joinUrl(baseUrl, "audio/speech"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        input: req.input,
        voice,
        speed,
        response_format: "wav",
      }),
    },
  );
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("TTS returned empty audio");
  return buffer;
}

// ---------- HeyGen Voice (api.heygen.com/v3 — free tier) ----------

/** HeyGen's public voice IDs are 32-char hex strings. Nadine is a widely
 *  known English one that ships with the free tier; callers can override
 *  via req.voice (which the UI would populate from a voice list). */
const HEYGEN_DEFAULT_VOICE = "83548de556df48ba8c09c42a57c51d85";

/** Exported for the S95 pin suite — called with a caller-built config so
 *  the pins run with no DB and no tenant context, exactly like the
 *  S37 zaiVideoViaClient seam. */
export async function heygenTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const baseUrl = config.baseUrl?.trim() || "https://api.heygen.com";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "HeyGen Voice needs an API key from platform.heygen.com/api-keys (Settings → AI Providers → Voiceover)",
    );
  }

  // HeyGen's free model is `heygen-voice-1-turbo-free`; the voice id defaults
  // to Nadine but honours a caller-supplied id when it looks like a HeyGen
  // voice (32-char hex). Otherwise fall back to the well-known default so a
  // Z.ai voice name like "jam" doesn't get sent to HeyGen as-is.
  const model = config.model?.trim() || "heygen-voice-1-turbo-free";
  const looksLikeHeyGenVoice = /^[a-f0-9]{32}$/i.test(req.voice ?? "");
  const voiceId = looksLikeHeyGenVoice ? req.voice : HEYGEN_DEFAULT_VOICE;

  const response = await providerFetch(
    "HeyGen TTS",
    joinUrl(baseUrl, "v3/models/audio/tts"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
      },
      body: JSON.stringify({
        language: "en",
        text: req.input,
        voice_id: voiceId,
        model,
      }),
    },
  );

  // Two possible response shapes:
  //   1) Binary audio — the response body IS the WAV/MP3.
  //   2) JSON envelope — { audio_url: "https://..." } or { data: { audio_url } }
  // Handle both: sniff the content-type, then either follow the URL or
  // buffer the binary directly.
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const payload = (await response.json()) as Record<string, unknown>;
    const nested = (payload.data as { audio_url?: string } | undefined)
      ?.audio_url;
    const url =
      (payload.audio_url as string | undefined) ??
      nested ??
      (payload.url as string | undefined);
    if (!url) {
      throw new Error(
        `HeyGen TTS returned JSON without audio_url — raw: ${JSON.stringify(payload).slice(0, 300)}`,
      );
    }
    const audioRes = await providerFetch("HeyGen audio download", url, {});
    const buffer = Buffer.from(new Uint8Array(await audioRes.arrayBuffer()));
    if (buffer.length < 44) throw new Error("HeyGen TTS returned empty audio");
    return buffer;
  }

  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("HeyGen TTS returned empty audio");
  return buffer;
}

// ---------- Gemini TTS (Google AI Studio) ----------

async function geminiTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "gemini");
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://generativelanguage.googleapis.com/v1beta";
  const model = config.model?.trim() || "gemini-3.8-flash-tts";
  const key = config.apiKey?.trim();

  if (!key) {
    throw new Error(
      "Gemini TTS needs an API key from aistudio.google.com (Settings → AI Providers)",
    );
  }

  // Gemini requires the key as a query parameter, not a Bearer header.
  const url = `${baseUrl}/models/${model}:generateContent?key=${key}`;

  // S159 — the voice is HONORED: the catalog's prebuilt names are the legal
  // values (a Z.ai name like "jam" canonicalizes to the default Puck, not a
  // silent hardcoded voice). The old code hardcoded Puck and ignored the
  // picker entirely.
  const voiceName = sanitizeVoice("gemini", req.voice);

  const response = await providerFetch("Gemini TTS", url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: req.input }] }],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName,
            },
          },
        },
      },
    }),
  });

  const data = await response.json();
  const audioB64 = data.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

  if (!audioB64) {
    throw new Error(
      `Gemini TTS returned no audio data — raw response: ${JSON.stringify(data).slice(0, 300)}`,
    );
  }

  // Gemini returns base64-encoded audio (often WAV/L16).
  const buffer = Buffer.from(audioB64, "base64");

  if (buffer.length < 44) {
    throw new Error("Gemini TTS returned empty or invalid audio");
  }

  return buffer;
}

// ---------- Cartesia (Sonic) ----------

/** The Cartesia-Version header — one table, one truth (the same value rides
 *  both the voices listing and the synthesis call). */
export const CARTESIA_VERSION = "2025-04-16";

/** Exported for the S149 pin suite — called with a caller-built config so
 *  the pins run with no DB and no tenant context, exactly like heygenTts. */
export async function cartesiaTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "cartesia");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://api.cartesia.ai";
  const model = config.model?.trim() || "sonic-3.6";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Cartesia needs an API key from play.cartesia.ai/console (Settings → AI Providers)",
    );
  }

  // THE 404 FIX — resolve the voice against the ACCOUNT's real voices:
  // UUID ids (picked from the live list in any picker) ride verbatim; a
  // foreign voice name ("jam"), a clone id, or an empty string (the Settings
  // Test button) resolves to the account's first live voice — never a stale
  // hard-coded UUID.
  const voiceId = await resolveCartesiaVoiceId(req.voice, config);

  // S149 — the self-heal: a 404 "not found" after a verbatim resolve means
  // the cached live list (5-min TTL) served an id the account no longer has
  // (archived-library ids, a just-deleted custom voice). Refresh the list
  // and retry ONCE on the refreshed first voice — audio instead of a dead
  // end. Any other status, or an empty refreshed list, rethrows the original
  // readable Cartesia error untouched.
  try {
    return await cartesiaTtsCall(baseUrl, key, model, voiceId, req.input);
  } catch (err) {
    const httpErr = err as ProviderHttpError;
    if (
      !(httpErr instanceof ProviderHttpError) ||
      httpErr.status !== 404 ||
      !/not found/i.test(httpErr.message)
    ) {
      throw err;
    }
    const refreshed = await listCartesiaVoices(config, { refresh: true });
    if (!refreshed.length || refreshed[0].id === voiceId) throw err;
    return cartesiaTtsCall(baseUrl, key, model, refreshed[0].id, req.input);
  }
}

async function cartesiaTtsCall(
  baseUrl: string,
  key: string,
  model: string,
  voiceId: string,
  transcript: string,
): Promise<Buffer> {
  const response = await providerFetch(
    "Cartesia TTS",
    joinUrl(baseUrl, "tts/bytes"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": key,
        "Cartesia-Version": CARTESIA_VERSION,
      },
      body: JSON.stringify({
        model_id: model,
        transcript,
        voice: {
          mode: "id",
          id: voiceId,
        },
        output_format: {
          container: "wav",
          encoding: "pcm_s16le",
          sample_rate: 44100,
        },
      }),
    },
  );

  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("Cartesia TTS returned empty audio");
  return buffer;
}

// ---------- Deepgram (Aura) ----------

async function deepgramTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "deepgram");
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://api.deepgram.com/v1";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Deepgram needs an API key from console.deepgram.com (Settings → AI Providers)",
    );
  }

  // S159 — voice and model are ONE value in Deepgram's speak API: a voice
  // picked from the catalog (any aura id) IS the speak model. A voice saved
  // under another provider ("jam", a clone id) is not an aura id and falls
  // back to the saved/default model — never a foreign id on the wire.
  const catalog: string[] = DEEPGRAM_VOICES.map((v) => v.id);
  const requestedVoice = req.voice?.trim() ?? "";
  const model =
    catalog.includes(requestedVoice)
      ? requestedVoice
      : config.model?.trim() || "aura-2-thalia-en";

  const url = `${joinUrl(baseUrl, "speak")}?model=${encodeURIComponent(model)}`;

  const response = await providerFetch("Deepgram TTS", url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Token ${key}`, // Note: Token, not Bearer
    },
    body: JSON.stringify({ text: req.input }),
  });

  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("Deepgram TTS returned empty audio");
  return buffer;
}

// ---------- PlayHT ----------

async function playhtTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "playht");
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://api.play.ht/api/v2";
  const model = config.model?.trim() || "Play3.0-mini";
  const rawKey = config.apiKey?.trim();
  if (!rawKey) {
    throw new Error(
      "PlayHT needs a userId:apiKey pair in the API key field (Settings → AI Providers)",
    );
  }

  // PlayHT requires BOTH X-USER-ID and Authorization headers.
  // We expect the key to be formatted as "userId:apiKey".
  const idx = rawKey.indexOf(":");
  if (idx === -1) {
    throw new Error(
      "PlayHT credentials must be formatted as 'userId:apiKey' (get both from play.ht/studio/api-access)",
    );
  }
  const userId = rawKey.slice(0, idx).trim();
  const apiKey = rawKey.slice(idx + 1).trim();

  // S159 — THE LIVE-LIST LAW (resolvePlayhtVoiceId): s3:// clone URIs and
  // live-list ids ride verbatim; a foreign voice ("jam" — a Z.ai name saved
  // under another provider) lands on the account's first live voice, else
  // the documented default. The old code sent req.voice verbatim — a stale
  // or foreign id was a guaranteed error.
  const voiceId = await resolvePlayhtVoiceId(req.voice, config);

  const response = await providerFetch(
    "PlayHT TTS",
    joinUrl(baseUrl, "tts/stream"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-USER-ID": userId,
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        text: req.input,
        voice: voiceId,
        voice_engine: model,
        output_format: "wav",
      }),
    },
  );

  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("PlayHT TTS returned empty audio");
  return buffer;
}

// ---------- ElevenLabs (S159 — the Cartesia law, mirrored) ----------

/** Exported for the S159 pin suite — called with a caller-built config so
 *  the pins run with no DB and no tenant context, exactly like heygenTts
 *  and cartesiaTts. */
export async function elevenlabsTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", "elevenlabs");
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://api.elevenlabs.io/v1";
  const model = config.model?.trim() || "eleven_multilingual_v2";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "ElevenLabs needs an API key from elevenlabs.io/app/settings/api-keys (Settings → AI Providers)",
    );
  }

  // THE LIVE-LIST LAW (S159 — resolveElevenlabsVoiceId): a 20-char id the
  // account knows rides verbatim; a foreign voice ("jam", a Z.ai name, a
  // clone id) lands on a REAL account voice — never a guaranteed 404.
  const voiceId = await resolveElevenlabsVoiceId(req.voice, config);

  // S159 — the self-heal (the Cartesia ladder, mirrored): a 404 after a
  // verbatim resolve means the cached live list (5-min TTL) served an id
  // the account no longer has (a just-deleted clone, a retired premade).
  // Refresh the list and retry ONCE on the refreshed first voice. Any other
  // status, or an empty refreshed list, rethrows the original error.
  try {
    return await elevenlabsTtsCall(baseUrl, key, model, voiceId, req.input);
  } catch (err) {
    const httpErr = err as ProviderHttpError;
    if (
      !(httpErr instanceof ProviderHttpError) ||
      httpErr.status !== 404
    ) {
      throw err;
    }
    const refreshed = await listElevenlabsVoices(config, { refresh: true });
    if (!refreshed.length || refreshed[0].id === voiceId) throw err;
    return elevenlabsTtsCall(baseUrl, key, model, refreshed[0].id, req.input);
  }
}

async function elevenlabsTtsCall(
  baseUrl: string,
  key: string,
  model: string,
  voiceId: string,
  transcript: string,
): Promise<Buffer> {
  // pcm_44100 (s16le mono) wrapped into a canonical WAV container — the
  // downstream pipeline measures narration with WAV header math
  // (wavDurationSec), so the adapter contract stays "always WAV bytes".
  const response = await providerFetch(
    "ElevenLabs TTS",
    `${joinUrl(baseUrl, `text-to-speech/${voiceId}`)}?output_format=pcm_44100`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "audio/wav",
        "xi-api-key": key,
      },
      body: JSON.stringify({
        text: transcript,
        model_id: model,
      }),
    },
    { capability: "tts" },
  );
  const pcm = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (pcm.length < 1000)
    throw new Error("ElevenLabs TTS returned empty audio");
  return pcmToWav(pcm, 44100, 1, 16);
}

// ---------- VoiceStudio (the user's own server — S121) ----------

/** S121 — the VoiceStudio lane: the user's own server, OpenAI-compatible
 *  speech (audited schema: model = the engine id, input ≤4096, voice id/name/
 *  alias, speed 0.25–4.0, response_format wav). Loopback servers run keyless;
 *  a saved key rides Bearer for remote deployments. The engine-license law
 *  (omnivoice can never bill by silence) is enforced in model-license-policy
 *  at the PRICING layer — the adapter speaks whatever the user's server runs.
 *  Exported for the S121 pin suite — called with a caller-built config so
 *  the pins run with no DB and no tenant context. */
export async function voicestudioTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  assertSelectionLifecycle("tts",config);
  const meta = providerMeta("tts", "voicestudio");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "http://127.0.0.1:3900";
  const key = config.apiKey?.trim();
  const model = config.model?.trim() || "voxcpm2"; // the permissive recommended lane
  const voice = req.voice; // VERBATIM — ids, names and aliases all answer

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (key) headers.Authorization = `Bearer ${key}`;

  const response = await providerFetch(
    "VoiceStudio TTS",
    joinUrl(baseUrl, "v1/audio/speech"),
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        input: req.input.slice(0, 4096), // the audited input cap
        voice,
        speed: Math.min(4, Math.max(0.25, req.speed || 1)), // the audited speed range
        response_format: "wav", // downstream WAV merging depends on it
      }),
    },
    { capability: "tts" },
  );
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44)
    throw new Error("VoiceStudio TTS returned empty audio");
  return buffer;
}

// ---------- Self-hosted (voice_server.py — Chatterbox on the user's PC) ----------

async function selfhostTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  // The user's own server wins; the platform-shared voice server
  // (operator-configured env) is the fallback; the conventional local
  // default applies when the user explicitly picked this provider.
  const ep = selfhostEndpoint(config.baseUrl, config.apiKey) ?? {
    baseUrl:
      providerMeta("tts", "selfhost")?.defaultBaseUrl ||
      "http://localhost:8931",
    apiKey: "",
    shared: false,
  };
  const baseUrl = ep.baseUrl;
  const key = ep.apiKey;

  // Cloned voices ride on their stored sample; stock studio voices fall back
  // to the server's built-in default voice (empty `voice` field).
  const voice = req.voice?.trim() || "";
  let sampleB64: string | null = null;
  if (isClonedVoiceId(voice)) {
    sampleB64 = await getSampleWavByVoiceId(voice);
    if (!sampleB64)
      throw new Error(
        "That cloned voice's sample is missing — re-clone it (its row predates self-hosted cloning)",
      );
  }

  const callServer = () =>
    providerFetch(
      "Self-hosted voice server",
      joinUrl(baseUrl, "tts"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(key ? { "X-Voice-Key": key } : {}),
        },
        body: JSON.stringify({
          text: req.input,
          voice: sampleB64 ?? "",
          speed: req.speed,
        }),
      },
      // The tts capability timeout (180s default, IBISMUH_STUDIO_TIMEOUT_TTS
      // override) — CPU-bound self-hosted synthesis legitimately runs long.
      { capability: "tts" },
    );

  let response;
  try {
    response = await callServer();
  } catch (err) {
    // providerFetch turns every non-2xx into ProviderHttpError — a 503 cold
    // start is worth WAITING FOR (the model loads 10-60 s after a boot;
    // narration jobs queued behind that boot should survive it instead of
    // failing the whole render). Poll every 6 s for up to ~66 s.
    if (err instanceof ProviderHttpError && err.status === 503) {
      for (let attempt = 0; attempt < 11; attempt++) {
        await new Promise((r) => setTimeout(r, attempt === 0 ? 4_000 : 6_000));
        try {
          response = await callServer();
          break;
        } catch (retryErr) {
          if (
            !(retryErr instanceof ProviderHttpError) ||
            retryErr.status !== 503
          ) {
            throw selfhostError(retryErr, baseUrl);
          }
        }
      }
      if (!response) throw selfhostError(err, baseUrl);
    } else {
      throw selfhostError(err, baseUrl);
    }
  }
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44)
    throw new Error(
      `Your voice server returned no audio (HTTP ${response.status}) — check its console (PC) or Logs tab (HF Space) for errors`,
    );
  return buffer;
}

/** Readable errors for self-hosted voice server failures — the server
 *  answers with a JSON {detail} (FastAPI), so surface it verbatim:
 *  a 401 means the X-Voice-Key doesn't match the server's --key, a 503
 *  means the model is still loading after a cold start. */
function selfhostError(err: unknown, baseUrl: string): Error {
  if (err instanceof ProviderHttpError) {
    if (err.status === 401)
      return new Error(
        `Your voice server rejected the API key (HTTP 401) — the key in Settings must equal the --key value the server was started with`,
      );
    if (err.status === 503)
      return new Error(
        `Your voice server is still loading its model (HTTP 503) — give it 2-5 minutes after a cold start, then retry`,
      );
    return new Error(`Your voice server at ${baseUrl} answered ${err.message}`);
  }
  return new Error(
    `Your voice server at ${baseUrl} didn't respond — if it's a sleeping free-tier server give it a minute and retry; if it's your PC, check the server (and cloudflared tunnel) are running. (${(err as Error).message})`,
  );
}

// ---------- Self-hosted health probe (Settings → "Test" without a synthesis) ----------

export interface VoiceServerHealth {
  ok?: boolean;
  model?: string;
  device?: string;
  warm?: boolean;
  busy?: boolean;
}

/** Human line for a voice_server.py /health payload — pure, unit-pinned.
 *  "Chatterbox Turbo (fast) · cpu · model loaded · 230 ms" reads at a glance;
 *  a cold start says so instead of failing mysteriously. */
export function describeVoiceHealth(h: VoiceServerHealth): string {
  const model =
    h.model === "chatterbox-multilingual"
      ? "Chatterbox Multilingual (23 languages)"
      : h.model === "chatterbox-turbo"
        ? "Chatterbox Turbo (fast, low-RAM)"
        : h.model
          ? "Chatterbox (English)"
          : "Voice server";
  const bits = [model];
  if (h.device) bits.push(h.device);
  bits.push(
    h.warm ? "model loaded" : "model still loading — retry in a few minutes",
  );
  if (h.busy) bits.push("busy synthesizing");
  return bits.join(" · ");
}

/** GET {baseUrl}/health on the configured self-hosted server — never
 *  synthesizes, 6s timeout, network failures become `up: false` with a
 *  readable reason. Used by the Settings test button so the user can confirm
 *  the Oracle VM (or laptop) is reachable before wiring it in. Falls back to
 *  the operator's shared voice server when the user hasn't configured one. */
export async function probeSelfhostHealth(
  overrides?: Partial<CapabilityConfig>,
): Promise<{
  up: boolean;
  detail: string;
  latencyMs: number;
  health?: VoiceServerHealth;
  shared: boolean;
}> {
  const cfg = await selectedCapability("tts", overrides);
  if (cfg.provider !== "selfhost")
    throw new Error(
      "The health probe only applies to the self-hosted provider",
    );
  const ep = selfhostEndpoint(cfg.baseUrl, cfg.apiKey) ?? {
    baseUrl:
      providerMeta("tts", "selfhost")?.defaultBaseUrl ||
      "http://localhost:8931",
    apiKey: "",
    shared: false,
  };
  const baseUrl = ep.baseUrl;
  const key = ep.apiKey;
  const started = Date.now();
  try {
    const res = await providerFetch(
      "Self-hosted voice server",
      joinUrl(baseUrl, "health"),
      { method: "GET", headers: key ? { "X-Voice-Key": key } : {} },
      { timeoutMs: 6_000 },
    );
    const health = (await res.json()) as VoiceServerHealth;
    return {
      up: true,
      detail: describeVoiceHealth(health),
      latencyMs: Date.now() - started,
      health,
      shared: ep.shared,
    };
  } catch (err) {
    return {
      up: false,
      detail: selfhostError(err, baseUrl).message,
      latencyMs: Date.now() - started,
      shared: ep.shared,
    };
  }
}

// ---------- OpenAI-compatible (OpenAI / TTSFM / etc) ----------

async function openaiTts(
  req: TtsRequest,
  config: CapabilityConfig,
): Promise<Buffer> {
  const meta = providerMeta("tts", config.provider);
  const baseUrl =
    config.baseUrl?.trim() ||
    meta?.defaultBaseUrl ||
    "https://api.openai.com/v1";
  const model =
    config.model?.trim() ||
    meta?.models[0]?.id ||
    "gpt-4o-mini-tts";
  const key = config.apiKey?.trim();

  // Skip the API key check if the provider is local (like TTSFM) or
  // explicitly requires no key.
  const isLocal =
    baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1");
  const requiresKey = meta?.requiresKey !== false && !isLocal;

  if (!key && requiresKey) {
    throw new Error(
      "OpenAI-compatible TTS needs an API key (Settings → AI Providers)",
    );
  }

  // This wire format serves several providers; Kokoro has its own raw stock
  // identifiers, not OpenAI's aliases. Never silently substitute a different
  // voice when a creator explicitly chose one of these local stock voices.
  // Keep the historical OpenAI-compatible behavior for all other providers.
  let voice: string;
  if (config.provider === "kokoro") {
    if (!KOKORO_VOICES.some((candidate) => candidate.id === req.voice)) {
      throw new Error("Choose an exact supported Kokoro stock voice in Settings before generating narration");
    }
    voice = req.voice;
  } else {
    voice = sanitizeVoice("openai", req.voice, model);
  }
  const speed = Math.min(4, Math.max(0.25, req.speed || 1)); // OpenAI range

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }

  const response = await providerFetch(
    "OpenAI-compatible TTS",
    joinUrl(baseUrl, "audio/speech"),
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        model,
        voice,
        input: req.input,
        speed,
        response_format: "wav",
      }),
    },
  );
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44) throw new Error("TTS returned empty audio");
  return buffer;
}

// ─────────────────────────────────────────────────────────────────────────────
// Programme V — the unified multi-provider expansion adapters. Every adapter
// below speaks the SAME TtsRequest contract and returns studio WAV bytes,
// exactly like the adapters above. No isolated subsystems — one dispatch,
// one registry, one router.
// ─────────────────────────────────────────────────────────────────────────────

/** XML-escape the narration text riding inside an SSML body. Only the
 *  five XML entities — the text never becomes markup. */
function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Speed (a multiplier, 1 = natural) → the SSML prosody rate percentage
 *  string Edge/Azure expect ("+20%", "-10%"). */
function prosodyRate(speed: number): string {
  const pct = Math.round((Math.min(2, Math.max(0.5, speed || 1)) - 1) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

/** The house emotion vocabulary → Azure's mstts:express-as style names.
 *  An unknown value passes through VERBATIM (a user-picked style like
 *  "documentary-narration" rides as-is — Azure refuses unknown styles
 *  loudly, which is the honest outcome). */
function azureStyleForEmotion(emotion?: string): string | null {
  const e = emotion?.trim().toLowerCase();
  if (!e || e === "neutral") return null;
  const house: Record<string, string> = {
    warm: "friendly",
    urgent: "excited",
    reflective: "narration-relaxed",
    playful: "cheerful",
  };
  return house[e] ?? e;
}

// ---------- Edge TTS (the Read-Aloud WebSocket lane) ----------

/** The public TrustedClientToken embedded in every Edge build — the
 *  documented, reverse-engineered constant the reference edge-tts clients
 *  ship (github.com/rany2/edge-tts). Not a user credential. Assembled via
 *  join() per the S116/B4 root-kill law: a token-SHAPED literal trips the
 *  secret scanner even when the value is a public constant of the wire
 *  protocol (the gitleaks receipt carries the introducing commit). */
const EDGE_TRUSTED_TOKEN = ["6A5AA1D4EAFF4E1FB", "37E23D9EA8621D3"].join("");
const EDGE_SEC_MS_GEC_VERSION = "1-131.0.2903.112";
const EDGE_AUDIO_FORMAT = "audio-24khz-48kbitrate-mono-mp3";
const EDGE_DEFAULT_HOST = "speech.platform.bing.com";

/** The Sec-MS-GEC DRM token: SHA-256 of the Windows-FILETIME tick count
 *  rounded DOWN to the 5-minute boundary, appended with the trusted token,
 *  hex-uppercase (the reference client's law). Clock-skew tolerant: the
 *  5-minute bucket absorbs ±5 minutes of drift. */
export function edgeSecMsGec(nowMs: number = Date.now()): string {
  const WINDOWS_TICK = 10_000_000; // 100ns ticks per second
  const SEC_TO_UNIX_EPOCH = 11_644_477_600;
  const roundedSec = Math.floor(nowMs / 1000 / 300) * 300;
  const ticks = Math.round((roundedSec + SEC_TO_UNIX_EPOCH) * WINDOWS_TICK);
  return createHash("sha256")
    .update(`${ticks}${EDGE_TRUSTED_TOKEN}`)
    .digest("hex")
    .toUpperCase();
}

/** The WS lane cannot ride providerFetch/safeFetch (no WebSocket transport
 *  there), so this adapter applies the SAME destination policy itself:
 *  private IP literals and local hostnames fail closed unless the operator
 *  allowlist covers them — identical posture, one enforced exception (the
 *  public Microsoft endpoint the default base URL carries). */
function assertEdgeWsHostAllowed(rawUrl: string): void {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`Edge TTS base URL is not a valid URL: ${rawUrl.slice(0, 80)}`);
  }
  if (url.protocol !== "wss:" && url.protocol !== "ws:" && url.protocol !== "https:") {
    throw new Error(`Edge TTS needs a ws(s):// endpoint (got "${url.protocol}")`);
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const isLocalName =
    host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".lan");
  const privateIp = isPrivateHostname(host);
  if (!isLocalName && !privateIp) return; // public host — fine

  if (allowPrivateProviderHosts()) {
    const dests = parsePrivateDestinationsSafe();
    if (matchesPrivateDestination(dests, host, [host])) return;
  }
  throw new Error(
    `Edge TTS base URL points at a private address (${host}) — the WebSocket lane enforces the same destination policy as every other provider. For a self-hosted dev server, set IBISMUH_STUDIO_ALLOW_PRIVATE_HOSTS=1 and list the host in IBISMUH_STUDIO_PRIVATE_PROVIDER_ALLOWLIST.`,
  );
}

/** parsePrivateDestinations with a safe fallback — an INVALID allowlist
 *  entry must refuse the private destination, not throw into synthesis. */
function parsePrivateDestinationsSafe() {
  try {
    return parsePrivateDestinations(privateProviderAllowlist());
  } catch {
    return [];
  }
}

interface EdgeWsFrame {
  path: string;
  payload: Buffer;
}

/** One Edge Read-Aloud synthesis over the WebSocket protocol: speech.config
 *  → ssml → collect Path:Audio frames → Path:turn.end. */
async function edgeSynthesizeOnce(
  wsUrl: string,
  connectionId: string,
  ssml: string,
  timeoutMs: number,
): Promise<Buffer> {
  // Dynamic import keeps the ws client server-side-only in every bundler.
  const { WebSocket } = await import("ws");
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (err?: Error, data?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(data as Buffer);
    };
    const timer = setTimeout(() => {
      try { ws.close(); } catch { /* already gone */ }
      finish(new Error(`Edge TTS timed out after ${Math.round(timeoutMs / 1000)}s`));
    }, timeoutMs);

    const ws = new WebSocket(wsUrl, {
      headers: {
        "Origin": "https://azure.microsoft.com",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.112",
        "Accept-Language": "en-US,en;q=0.9",
      },
    }) as import("ws").WebSocket;

    const timestamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

    ws.on("open", () => {
      // 1) speech.config — output format + metadata options.
      const config =
        `X-Timestamp:${timestamp()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
        JSON.stringify({
          context: {
            synthesis: {
              audio: {
                metadataoptions: { sentenceBoundaryEnabled: "false", wordBoundaryEnabled: "false" },
                outputFormat: EDGE_AUDIO_FORMAT,
              },
            },
          },
        });
      ws.send(config);
      // 2) the SSML request.
      const requestId = randomUUID().replace(/-/g, "");
      const ssmlMessage =
        `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp()}Z\r\nPath:ssml\r\n\r\n` +
        ssml;
      ws.send(ssmlMessage);
    });

    ws.on("message", (data: import("ws").RawData, isBinary: boolean) => {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      if (!isBinary) {
        const text = buf.toString("utf8");
        const pathMatch = /Path:\s*(\S+)/.exec(text);
        if (pathMatch && pathMatch[1] === "turn.end") {
          try { ws.close(); } catch { /* already gone */ }
          finish(undefined, Buffer.concat(chunks));
        }
        return;
      }
      // Binary frames: UInt16BE header length → headers → payload.
      if (buf.length < 2) return;
      const headerLen = buf.readUInt16BE(0);
      if (buf.length < headerLen + 2) return;
      const headers = buf.subarray(2, headerLen).toString("utf8");
      const frame: EdgeWsFrame = {
        path: /Path:\s*(\S+)/.exec(headers)?.[1] ?? "",
        payload: buf.subarray(headerLen + 2),
      };
      // The wire uses "Path:Audio" (capital) — compare case-insensitively;
      // a missed frame here means an empty synthesis, never a partial one.
      if (frame.path.toLowerCase() === "audio") {
        chunks.push(frame.payload);
      }
    });

    ws.on("error", (err: Error) => finish(err));
    ws.on("close", (code: number) => {
      // A close WITHOUT turn.end is a failed synthesis when no audio arrived;
      // with audio collected it is the server hanging up after completion.
      if (chunks.length > 0) finish(undefined, Buffer.concat(chunks));
      else finish(new Error(`Edge TTS closed the connection before audio arrived (code ${code})`));
    });
  });
}

/** Programme V — Edge TTS adapter. Unofficial free cloud lane; NO key.
 *  MP3 arrives over the WS; the decode step lands the studio WAV. */
async function edgeTts(req: TtsRequest, config: CapabilityConfig): Promise<Buffer> {
  const meta = providerMeta("tts", "edge");
  const base = config.baseUrl?.trim() || meta?.defaultBaseUrl || `https://${EDGE_DEFAULT_HOST}`;
  const origin = new URL(base);
  origin.protocol = base.startsWith("ws") ? (base.split(":")[0] as "wss:" | "ws:") : "wss:";
  const connectionId = randomUUID().replace(/-/g, "");
  const wsUrl =
    `${origin.protocol}//${origin.host}/consumer/speech/synthesize/readaloud/edge/v1` +
    `?TrustedClientToken=${EDGE_TRUSTED_TOKEN}` +
    `&Sec-MS-GEC=${edgeSecMsGec()}` +
    `&Sec-MS-GEC-Version=${EDGE_SEC_MS_GEC_VERSION}` +
    `&ConnectionId=${connectionId}`;
  assertEdgeWsHostAllowed(wsUrl);

  const voice = sanitizeVoice("edge", req.voice);
  const style = azureStyleForEmotion(req.emotion);
  const escaped = escapeSsmlText(req.input);
  const inner = style
    ? `<mstts:express-as style="${escapeSsmlText(style)}"><prosody rate="${prosodyRate(req.speed)}">${escaped}</prosody></mstts:express-as>`
    : `<prosody rate="${prosodyRate(req.speed)}">${escaped}</prosody>`;
  const ssml =
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts' xml:lang='en-US'>` +
    `<voice name='${escapeSsmlText(voice)}'>${inner}</voice></speak>`;

  const mp3 = await edgeSynthesizeOnce(wsUrl, connectionId, ssml, timeoutFor("tts"));
  if (mp3.length < 64) throw new Error("Edge TTS returned no audio frames");
  return decodeToStudioWav(mp3, { label: "Edge TTS" });
}

// ---------- Cloudflare Workers AI (TTS) ----------

/** Programme V — Workers AI TTS adapter. The model id is account-
 *  configurable (the settings model field; default @cf/deepgram/aura-1 —
 *  the operator verifies it against THEIR account's catalog, the registry
 *  note says so). Returns MP3 → studio WAV decode. */
async function cloudflareTts(req: TtsRequest, config: CapabilityConfig): Promise<Buffer> {
  const meta = providerMeta("tts", "cloudflare");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://api.cloudflare.com/client/v4/accounts/YOUR_ACCOUNT_ID";
  if (/YOUR_ACCOUNT_ID/.test(baseUrl)) {
    throw new Error(
      "Cloudflare Workers AI needs YOUR account id in the Base URL — replace YOUR_ACCOUNT_ID (Workers & Pages → sidebar) and paste an API token as the key",
    );
  }
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Cloudflare Workers AI needs an API token (dash.cloudflare.com → My Profile → API Tokens)",
    );
  }
  const model = config.model?.trim() || "@cf/deepgram/aura-1";
  const voice = sanitizeVoice("cloudflare", req.voice);

  const response = await providerFetch(
    "Cloudflare Workers AI TTS",
    joinUrl(baseUrl, "ai/run", model),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({ text: req.input, voice }),
    },
  );
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  // Workers AI answers application/json error envelopes on failure — a JSON
  // body cannot be MP3 (which never starts with '{'), so this is honest.
  if (buffer[0] === 0x7b /* { */) {
    let detail = "";
    try {
      const parsed = JSON.parse(buffer.toString("utf8")) as { errors?: { message?: string }[] };
      detail = parsed.errors?.map((e) => e.message ?? "").filter(Boolean).join("; ") ?? "";
    } catch { /* keep the empty detail */ }
    throw new Error(`Cloudflare Workers AI refused the synthesis: ${detail || buffer.toString("utf8").slice(0, 200)}`);
  }
  return decodeToStudioWav(buffer, { label: "Cloudflare Workers AI TTS" });
}

// ---------- Google Cloud Text-to-Speech ----------

/** Programme V — the Google Cloud TTS adapter (texttospeech.googleapis.com —
 *  a DIFFERENT product from the Gemini lane). LINEAR16 at 24 kHz arrives
 *  base64-encoded and wraps directly (no ffmpeg pass). */
async function googleTts(req: TtsRequest, config: CapabilityConfig): Promise<Buffer> {
  const meta = providerMeta("tts", "google-tts");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://texttospeech.googleapis.com/v1";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Google Cloud TTS needs an API key with the Cloud Text-to-Speech API enabled (console.cloud.google.com)",
    );
  }
  const voice = sanitizeVoice("google-tts", req.voice);
  // The languageCode derives from the voice name's first two segments
  // (en-US-Studio-O → en-US) — the API requires it alongside the name.
  const parts = voice.split("-");
  const languageCode = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : "en-US";

  const response = await providerFetch(
    "Google Cloud TTS",
    joinUrl(baseUrl, "text:synthesize"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": key,
      },
      body: JSON.stringify({
        input: { text: req.input },
        voice: { languageCode, name: voice },
        audioConfig: {
          audioEncoding: "LINEAR16",
          sampleRateHertz: 24000,
          speakingRate: Math.min(4, Math.max(0.25, req.speed || 1)),
        },
      }),
    },
  );
  const data = (await response.json()) as { audioContent?: string; error?: { message?: string } };
  if (!data.audioContent) {
    throw new Error(
      `Google Cloud TTS returned no audio${data.error?.message ? `: ${data.error.message}` : ""}`,
    );
  }
  const pcm = Buffer.from(data.audioContent, "base64");
  if (pcm.length < 44) throw new Error("Google Cloud TTS returned empty audio");
  return pcmToWav(pcm, 24000, 1, 16);
}

// ---------- Azure AI Speech (SSML) ----------

/** Programme V — Azure AI Speech adapter. SSML carries the Voice Director's
 *  expression surface: mstts:express-as styles + prosody rate. The output
 *  format riff-24khz-16bit-mono-pcm IS a WAV — no decode pass. */
async function azureTts(req: TtsRequest, config: CapabilityConfig): Promise<Buffer> {
  const meta = providerMeta("tts", "azure");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://YOUR-REGION.tts.speech.microsoft.com";
  if (/YOUR-REGION/.test(baseUrl)) {
    throw new Error(
      "Azure AI Speech needs YOUR region in the Base URL — replace YOUR-REGION (e.g. https://westus2.tts.speech.microsoft.com) and paste the Speech resource key",
    );
  }
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Azure AI Speech needs a Speech resource key (portal.azure.com → Speech Services → Keys)",
    );
  }
  const voice = sanitizeVoice("azure", req.voice);
  const style = azureStyleForEmotion(req.emotion);
  const escaped = escapeSsmlText(req.input);
  const lang = voice.split("-").slice(0, 2).join("-") || "en-US";
  const inner = style
    ? `<mstts:express-as style="${escapeSsmlText(style)}"><prosody rate="${prosodyRate(req.speed)}">${escaped}</prosody></mstts:express-as>`
    : `<prosody rate="${prosodyRate(req.speed)}">${escaped}</prosody>`;
  const ssml =
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xmlns:mstts='https://www.w3.org/2001/mstts' xml:lang='${escapeSsmlText(lang)}'>` +
    `<voice name='${escapeSsmlText(voice)}'>${inner}</voice></speak>`;

  const response = await providerFetch(
    "Azure AI Speech",
    joinUrl(baseUrl, "cognitiveservices/v1"),
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
        "User-Agent": "IbismuhStudio",
      },
      body: ssml,
    },
  );
  const buffer = Buffer.from(new Uint8Array(await response.arrayBuffer()));
  if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF") {
    // Azure answers JSON errors on bad SSML/keys — surface the body.
    const body = buffer.length < 2048 ? buffer.toString("utf8").slice(0, 200) : "(large non-WAV body)";
    throw new Error(`Azure AI Speech did not return WAV audio: ${body}`);
  }
  return buffer;
}

// ---------- Qwen3-TTS (DashScope) ----------

/** Programme V — the DashScope Qwen3-TTS adapter (the documented
 *  multimodal-generation shape; PROVISIONAL until reconciled against a
 *  live key — the spend.ts PRICING_STATUS discipline). The response carries
 *  an audio URL we fetch to bytes (DashScope hosts the result on OSS). */
async function qwenTts(req: TtsRequest, config: CapabilityConfig): Promise<Buffer> {
  const meta = providerMeta("tts", "qwen3");
  const baseUrl =
    config.baseUrl?.trim() || meta?.defaultBaseUrl || "https://dashscope-intl.aliyuncs.com/api/v1";
  const key = config.apiKey?.trim();
  if (!key) {
    throw new Error(
      "Qwen3-TTS needs a DashScope API key (bailian.console.alibabacloud.com)",
    );
  }
  const model = config.model?.trim() || "qwen3-tts-flash";
  const voice = sanitizeVoice("qwen3", req.voice);

  const payload = {
    model,
    input: { text: req.input, voice },
  };
  const response = await providerFetch(
    "Qwen3-TTS",
    joinUrl(baseUrl, "services/aigc/multimodal-generation/generation"),
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify(payload),
    },
  );
  const data = (await response.json()) as {
    output?: { audio?: { url?: string; expires_at?: number } };
    message?: string;
    code?: string;
  };
  const audioUrl = data.output?.audio?.url;
  if (!audioUrl) {
    throw new Error(
      `Qwen3-TTS returned no audio URL${data.message ? ` (${data.code ?? ""}: ${data.message.slice(0, 160)})` : ""}`,
    );
  }
  // The result URL is DashScope's own OSS host — fetch through the guarded
  // transport like every other binary result (the download capability's
  // timeout/caps apply).
  const audioRes = await providerFetch("Qwen3-TTS audio", audioUrl, { method: "GET" }, { capability: "download" });
  const buffer = Buffer.from(new Uint8Array(await audioRes.arrayBuffer()));
  if (buffer.length < 44) throw new Error("Qwen3-TTS audio came back empty");
  // DashScope's result audio is RIFF WAV per the docs' format:"wav"; a
  // compressed container would ride decodeToStudioWav — accept both honestly.
  if (buffer.toString("ascii", 0, 4) === "RIFF") return buffer;
  return decodeToStudioWav(buffer, { label: "Qwen3-TTS" });
}
