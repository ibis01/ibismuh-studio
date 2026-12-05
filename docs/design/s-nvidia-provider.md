# S-NVIDIA — NVIDIA as a first-class chat provider

**Status:** shipped · **Date:** 2026-12-04 · **Battery:** `npm run test:nvidia`

## What this is

NVIDIA's hosted NIM API Catalog (`https://integrate.api.nvidia.com/v1` — the
official endpoint from build.nvidia.com) is now a first-class **chat**
provider in Ibismuh Studio, riding the existing provider architecture with
zero new abstractions:

| Surface | File | Change |
|---|---|---|
| Registry row | `src/lib/ibismuh/providers/registry.ts` | `CHAT_PROVIDERS` entry (kind `"openai"`, 8 catalog-exact model ids) + `"chat:nvidia"` enrichment (tier/pricing/setup) |
| Chat dispatch | `src/lib/ibismuh/providers/chat.ts` | `"nvidia"` joins `OPENAI_COMPATIBLE` — the generic OpenAI-compatible handler covers it |
| Vision dispatch | `src/lib/ibismuh/providers/vision.ts` | `nvidia` rides the OpenAI `image_url` lane (VL models); `visionSupported()` includes nvidia |
| Credentials | `src/lib/ibismuh/providers/settings.ts` | `NVIDIA_API_KEY` env fallback in `getCapability` — applied AFTER the merge, stored user keys always win, provider-scoped (nvidia only) |
| Redaction | `src/lib/ibismuh/redact.ts` | explicit `nvapi-…` scrub rule (never leaks by luck of the ≥48-char generic rule) |
| Spend gate | `src/lib/ibismuh/spend.ts` | `nvidia` in `PAID_PROVIDERS`; 8 conservative `MODEL_PRICES` rows + a `PRICING_SOURCES` citation |
| Routing priors | `src/lib/ibismuh/provider-score.ts` | `CHAT_PRIORS.nvidia` (the `priorsComplete` sync law) |
| Director door | `src/lib/ibismuh/llm.ts` | a saved `ai.chat` row with provider `nvidia` joins the `"openai"` transport lane (Director, planners, QC all ride `llmChat`/`llmVision`); metered honestly as `nvidia` via the new `meterProvider` field; the base URL falls back to the registry default |
| Battery | `scripts/test-nvidia-provider.mts` | 12 pins, wired into `npm run check` as `npm run test:nvidia` |

## Capability honesty (what is and is NOT advertised)

The hosted NIM catalog serves **text generation, reasoning, structured-JSON
answers (prompt-driven, same as every other provider here) and
vision-language** models. For speech the split is (re-verified live on
2026-12-05 with a real nvapi- key):

- **asr — registered.** The hosted catalog has no dedicated ASR endpoint
  (Parakeet/Canary NIMs are GPU containers), BUT the omni chat model
  `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning` accepts raw audio via an
  OpenAI-shaped `input_audio` content part on `/chat/completions` and answers
  with the transcript (HTTP 200 live-verified). The Transcription lane rides
  that — text only, no word timestamps.
- **tts — still NOT registered.** The hosted catalog serves NO text-to-speech
  (Magpie/Chatterbox NIMs are containers too). Advertising a hosted NVIDIA
  voiceover lane would be a lie the runtime cannot keep — the battery pins
  that absence.

Translation rides the text models like every other provider (prompt-driven).
The image row (FLUX NIMs) keeps the hosted catalog; the video row was
re-homed: NVIDIA's hosted catalog has NO image-to-video route a free account
can call (`/v1/videos/generations` is a plain 404, `wan2.2-animate-2-14b`
ships only as a container and additionally requires a driving video, and the
legacy SVD route answers NVCF "function not found for account"), so the video
row now targets a SELF-HOSTED Visual GenAI NIM container (default base URL
`http://localhost:8000`, tier `local`).

## Model identifiers

The 8 offered ids were verified **live** against
`https://integrate.api.nvidia.com/v1/models` (200 OK, unauthenticated) on
2026-12-04 UTC:

- `nvidia/nemotron-3.5-lightning-30b-a3b` (recommended default — fast general)
- `nvidia/nemotron-3-ultra-550b-a55b` (flagship deep reasoning)
- `nvidia/nemotron-3.5-super-vl-120b-a12b` (vision-language)
- `z-ai/glm-5.3-flash` · `moonshotai/kimi-k3.1-pro` ·
  `mistralai/mistral-large-4-1t-a52b` · `google/gemma-3-12b-it` (multimodal) ·
  `minimaxai/minimax-m3.1-flash`

The model field stays free-text — any id the catalog publishes works. The
battery's pin 10 re-probes the live catalog and fails loudly if a pinned id
disappears (the exact-identifier law).

## Pricing (the S95 law)

NVIDIA prices the hosted catalog in **credits** with no stable per-model
per-token price page, so every row is a **conservative upper bound by model
class** (flagship $3/$15, mid $1/$5, small $0.20/$0.60 per 1M tokens) — the
estimate can only over-reserve, never under. The `PRICING_SOURCES` entry
documents the basis and the reconcile duty. `nvidia` is in `PAID_PROVIDERS`,
so the $5 experiment ceiling and the meter cover every NVIDIA dispatch.

## Credentials (the precedence law)

1. A stored (AES-256-GCM encrypted) per-user key — **always wins**.
2. `NVIDIA_API_KEY` in the server environment — fills the gap when no stored
   credential resolves, covering every user at once (self-hosted operators).

The env value never leaves the server process except as a Bearer header to
`integrate.api.nvidia.com`; the settings API only ever exposes `hasKey` +
a mask; and `redactText` scrubs the `nvapi-` shape from any error body.

## The Director door

`src/lib/ibismuh/llm.ts` speaks a binary transport vocabulary
(`zai` gateway SDK vs `"openai"` = any OpenAI-compatible `/chat/completions`).
A saved NVIDIA pick now maps onto the openai transport **for nvidia only**
(groq/deepseek/etc. keep their exact current behavior) — which is what puts
NVIDIA models inside the AI Director, the graphics/whiteboard planners, hook
scoring, publish suggestions and the vision QC lanes. Spend attribution stays
honest via `meterProvider` (the row says `nvidia`, not the transport name).

## Workflow reach

AI Director · Scriptwriting · Storyboard generation · Scene planning ·
Visual asset analysis (vision lane, VL models) · Caption generation ·
Translation (text models) — all ride the two doors above. NVIDIA is **not**
made the default anywhere: a fresh account still defaults to Z.ai, provider
choice stays with the user, and the scorer treats NVIDIA as a paid lane with
starting priors that the org's own observations refine.

## Real-API acceptance status

- Battery pins 1–8, 10: green offline (hermetic transport seam).
- Pin 10 (live catalog reachability + exact-identifier re-probe): **green
  with real network** (2026-12-04 UTC, HTTP 200, all pinned ids listed).
- Pin 9 (real authenticated chat completion): **NOT VERIFIED** in the
  integration environment — no `NVIDIA_API_KEY` credential was available.
  The battery prints an honest SKIP and the test runs live the first time an
  operator supplies a key (`NVIDIA_API_KEY=nvapi-… npm run test:nvidia`).
